/** Insertion orders: exactly what was read is what is kept, a changed order asks again, and the records alone prove it. */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { type Agreement, type Ask, askFor, dealOf, papersOf, standsAt, stopAsking, writeWords } from "../src/flight/agreements.ts";
import { linksOf } from "../src/flight/links.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { forget, type Order, remove, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const PARTIES = { publisher: "Shop <News> Ltd\n1 High Street", sponsor: "Northwind Inc.\nJo Doe\n2 Low Street" };

async function desk() {
	const records = await setUp();
	const { db, sqlite, site, order, orderValues } = records;
	await add(db, "sites", { terms: "Cancel <two> weeks ahead." }, site);
	const key = String((await linksOf(db, order)).order);
	const change = (values: Values) => add(db, "orders", { ...orderValues, ...values }, order);
	const its = async () => (await everything(db)).orders.find((one) => one.id === order);
	const ask = async (values: Values = PARTIES) => askFor(db, await its(), await everything(db), values, ACTOR, NOW);
	const open = async (query = "", init?: RequestInit) => {
		const answer = await orderPage(new Request(`${SERVER}/order/${key}${query}`, init), db, "order", key, async () => false, NOW);
		return { status: answer.status, to: answer.headers.get("Location"), text: await answer.text() };
	};
	const markIn = (text: string) => /name="mark" value="(\w+)"><div|name="mark" value="(\w{64})"/.exec(text)?.slice(1).find(Boolean) ?? "";
	const send = (mark: string, name = "Jo Doe", origin = SERVER) =>
		open("", {
			method: "POST",
			headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ do: "accept", mark, name }).toString(),
		});
	const accept = async (name?: string) => send(markIn((await open("?agreement")).text), name);
	const kept = async (): Promise<Agreement[]> => (await papersOf(db, order)).accepted;
	const stands = async () => standsAt(await papersOf(db, order), (await its())!, await everything(db));
	const alerts = () => (sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[]).map((one) => ({ ...one }));
	return { ...records, change, ask, open, markIn, send, accept, kept, stands, alerts };
}

test("a sponsor accepts the words they read, once, and the records alone prove them", async () => {
	const { order, ask, open, accept, kept, stands, alerts } = await desk();
	assert.doesNotMatch((await open()).text, /insertion order/i);
	assert.equal((await open("?agreement")).status, 404);
	await ask();
	assert.equal(await stands(), "waiting");
	assert.match((await open()).text, /asks you to accept an insertion order/);
	const page = await open("?agreement");
	for (const said of [
		"Insertion order 1-1",
		"Shop &#60;News&#62; Ltd<br>1 High Street",
		"$1,250.50",
		"Cancel &#60;two&#62; weeks",
		"<dt>Top</dt>",
		"isn’t a certified signature",
	])
		assert.ok(page.text.includes(said), said);
	const first = await accept();
	assert.equal(first.status, 303);
	assert.equal((await accept()).status, 303);
	const [one, ...more] = await kept();
	assert.equal(more.length, 0);
	assert.equal(one.name, "Jo Doe");
	assert.equal(one.at, NOW);
	const words = (await open(`?agreement=${one.id}&words`)).text;
	assert.equal(words, one.words);
	assert.equal(createHash("sha256").update(words).digest("hex"), one.hash);
	const read = (await open(`?agreement=${one.id}`)).text;
	assert.ok(read.includes("Jo Doe") && read.includes(one.hash) && read.includes("2027-01-10 17:00 UTC") && !read.includes("<form"));
	assert.equal(await stands(), "accepted");
	assert.match((await open()).text, /accepted on January 10, 2027/);
	const [alert] = alerts();
	assert.equal(alert.subject, `A sponsor accepted insertion order ${order}-1`);
	assert.doesNotMatch(alert.text, /Jo Doe/);
});

test("nothing is accepted without a name, from elsewhere, or in words that changed meanwhile", async () => {
	const { change, ask, open, markIn, send, kept } = await desk();
	await ask();
	const mark = markIn((await open("?agreement")).text);
	const empty = await send(mark, "  ");
	assert.equal(empty.status, 422);
	assert.match(empty.text, /Type your name/);
	assert.match((await send(mark, "<b>".repeat(60))).text, /100 characters or fewer/);
	assert.equal((await send(mark, "Jo", "https://elsewhere.example")).status, 400);
	await change({ amount: "900" });
	assert.equal((await send(mark)).status, 409);
	assert.equal((await kept()).length, 0);
});

test("a changed order asks for a new one, the old one stays, and small changes ask for nothing", async () => {
	const { db, site, placement, order, change, ask, open, accept, kept, stands } = await desk();
	await ask();
	await accept();
	const [old] = await kept();
	// Other terms for new sponsors, a name in the operator's lists and a pause are no other deal.
	await add(db, "sites", { terms: "Other terms." }, site);
	await add(db, "placements", { name: "Header" }, placement);
	await change({ name: "Mine", status: "paused" });
	assert.equal(await stands(), "accepted");
	await change({ ends: "2027-02-28" });
	assert.equal(await stands(), "changed");
	assert.match((await open()).text, /changed after you accepted it/);
	assert.match((await open("?agreement")).text, /Insertion order 1-2/);
	await accept("Sam");
	const all = await kept();
	assert.deepEqual(
		all.map((one) => one.name),
		["Sam", "Jo Doe"],
	);
	assert.deepEqual({ ...all[1] }, { ...old });
	await change({ ends: "2027-03-28" });
	await stopAsking(db, order, ACTOR, NOW);
	assert.equal(await stands(), "none");
	assert.equal((await open("?agreement")).status, 404);
	assert.equal((await open(`?agreement=${old.id}`)).status, 200);
	await assert.rejects(stopAsking(db, order, ACTOR, NOW), /Nobody is asked/);
});

test("only an order with something in it, a price and days to come can be accepted", async () => {
	const { sqlite, change, ask, open, stands } = await desk();
	await assert.rejects(ask({ ...PARTIES, publisher: " " }), /name of your business/);
	await assert.rejects(ask({ ...PARTIES, sponsor: "x".repeat(501) }), /500 characters/);
	await change({ amount: "" });
	await assert.rejects(ask(), /price first/);
	await change({ amount: "", kind: "comp" });
	await ask();
	assert.match((await open("?agreement")).text, /<strong>Free<\/strong>/);
	await change({ status: "cancelled" });
	assert.equal(await stands(), "waiting");
	assert.doesNotMatch((await open()).text, /accept an insertion order/);
	assert.equal((await open("?agreement")).status, 404);
	await assert.rejects(ask(), /is over/);
	await change({ kind: "paid" });
	sqlite.prepare("DELETE FROM flights").run();
	await assert.rejects(ask(), /nothing in this order/);
});

test("the name and the business go with a sponsor's details, and an accepted order can't be deleted", async () => {
	const { db, sqlite, order, flight, sponsor, ask, open, accept, kept, stands } = await desk();
	await ask();
	await accept();
	await remove(db, "flights", flight, ACTOR, NOW);
	await assert.rejects(remove(db, "orders", order, ACTOR, NOW), /in use/);
	await forget(db, sponsor, ACTOR, NOW);
	const [one] = await kept();
	const tables = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((each) => each.name);
	for (const table of tables) assert.doesNotMatch(JSON.stringify(sqlite.prepare(`SELECT * FROM "${table}"`).all()), /Jo Doe|Low Street/, table);
	assert.match(one.words, /1,250\.50/);
	assert.match((await open(`?agreement=${one.id}`)).text, /This was accepted.*no longer fits/s);
	assert.equal(await stands(), "changed");
	sqlite.prepare("DELETE FROM agreements").run();
	await remove(db, "orders", order, ACTOR, NOW);
	assert.equal((await papersOf(db, order)).ask, null);
});

test("the order's screen says where it stands, and shows all of an accepted one", async () => {
	const { db, order, change, ask, accept } = await desk();
	const draw = async () => {
		const papers = { ...(await papersOf(db, order)), last: { publisher: "", sponsor: "" } };
		return JSON.stringify(screen({ view: "orders", id: order }, await everything(db), { changes: [], days: [], images: [], papers }, SERVER, NOW));
	};
	assert.match(await draw(), new RegExp(`agree:orders:${order}`));
	await ask();
	assert.match(await draw(), /not accepted yet/);
	await accept();
	const accepted = await draw();
	assert.ok(accepted.includes("Accepted as the order is now") && accepted.includes("Jo Doe") && accepted.includes("2 Low Street"));
	await change({ amount: "10" });
	assert.match(await draw(), /changed after its sponsor accepted it/);
});

test("the words of an agreement name the publisher's terms only where there are some", async () => {
	const { db, site, order } = await desk();
	const said = async (terms: string) => {
		await add(db, "sites", { terms }, site);
		const all = await everything(db);
		return JSON.stringify(writeWords(all.orders.find((one) => one.id === order) as Order, all, all.sites[0], { ...PARTIES } as Ask, 0));
	};
	assert.match(await said("Be kind."), /on the terms written here/);
	assert.doesNotMatch(await said(""), /on the terms written here/);
});

test("what was accepted stays accepted: a deal is written as it always was", async () => {
	const { db, flight } = await setUp();
	const deal = async () => {
		const all = await everything(db);
		return dealOf(all.orders[0], all);
	};
	assert.equal(await deal(), '[[1,"paid","2027-01-01","2027-01-31",125050,"USD",0,0,"",0],[[1,0,"2027-01-01","",0,"","","","",""]],[]]');
	await add(db, "flights", { languages: ["en"], data: "less" }, flight);
	assert.equal(await deal(), '[[1,"paid","2027-01-01","2027-01-31",125050,"USD",0,0,"",0],[[1,0,"2027-01-01","",0,"","","","","",2,"en",4,"less"]],[]]');
});
