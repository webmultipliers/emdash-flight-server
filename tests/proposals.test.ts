/** Proposals: what one says stays as it was sent, whoever has no link to it sees nothing, and none is kept for good. */

import "./platform.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { type Doing, proposalPage, proposalsFrom, proposalsOn, propose, setProposal, type Source } from "../src/flight/proposals.ts";
import { screen } from "../src/flight/screens.ts";
import { forget, remove, type Values } from "../src/flight/store.ts";
import { deals } from "../src/flight/deals.ts";
import { bookRequest, termsMark } from "../src/flight/requests.ts";
import { ACTOR, add, always, everything, NOW, setUp, storage } from "./helpers.ts";

const SERVER = "https://ads.example";
const DAY = 86400;

async function desk(more: Values = {}) {
	const records = await setUp();
	const { db, sqlite, site, placement, order, orderValues } = records;
	await add(db, "sites", { reply_to: "ads@shop.example", terms: "Be <kind>." }, site);
	const values = { site_id: String(site), name: "Top <b>", placements: [String(placement)], days: 7, voice: 50, amount: "300", currency: "usd" };
	const pack = await add(db, "packages", { ...values, ...more });
	const make = (view: Source, id: number, its: Values = {}, now = NOW) =>
		propose(db, view, id, { sponsor: "Contoso", starts: "2027-02-01", ends: "2027-01-24", note: "", price: "", past: false, ...its }, ACTOR, now);
	const newest = async (view: Source = "packages", id = pack) => (await proposalsFrom(db, view, id))[0];
	const read = async (key: string | null, now = NOW, method = "GET") => {
		const answer = await proposalPage(new Request(`${SERVER}/proposal/${key}`, { method }), db, String(key), async () => false, now);
		return { status: answer.status, text: await answer.text() };
	};
	const set = async (what: Doing, view: Source = "packages", id = pack) => setProposal(db, view, id, (await newest(view, id)).id, what, ACTOR, NOW);
	const draft = (its: Values = {}) => add(db, "orders", { ...orderValues, status: "draft", ...its }, order);
	return { ...records, sqlite, pack, packed: values, make, newest, read, set, draft };
}

test("one from a package says what it is, for those days, and escapes what was typed", async () => {
	const { pack, make, newest, read, db } = await desk({ seasons: "February +10%", prepaid: true });
	assert.equal(await make("packages", pack, { sponsor: "Contoso <i>", note: "Hello <u>\n\nSecond" }), "The proposal is ready to send.");
	const { status, text } = await read((await newest()).key);
	assert.equal(status, 200);
	for (const said of [
		"Contoso &#60;i&#62;",
		"Top &#60;b&#62;",
		"February 1, 2027 to February 7, 2027",
		"50% of the views",
		"$330.00",
		"February, 10% more: +$30.00",
	])
		assert.ok(text.includes(said), said);
	for (const said of ["Before the ad runs", "January 24, 2027", "Be &#60;kind&#62;.", "ads@shop.example", "<p>Second</p>", "aren’t held for you"])
		assert.ok(text.includes(said), said);
	assert.ok(!text.includes("<i>") && !text.includes("Northwind"));
	// The past is told only where the operator says so.
	assert.ok(!text.includes("What these places did"));
	await make("packages", pack, { past: true });
	assert.match((await read((await newest()).key)).text, /What these places did.*No history yet/s);
	assert.equal((await everything(db)).orders.length, 1);
});

test("an old one stays as it was sent", async () => {
	const { db, site, pack, packed, make, newest, read } = await desk();
	await make("packages", pack);
	const { key } = await newest();
	const before = (await read(key)).text;
	await add(db, "packages", { ...packed, name: "Other", amount: "900", voice: 100, days: 30 }, pack);
	await add(db, "sites", { terms: "New terms", reply_to: "other@shop.example" }, site);
	assert.equal((await read(key)).text, before);
	// Once it is over it says so, and shows the same.
	const late = await read(key, NOW + 30 * DAY);
	assert.match(late.text, /This proposal ended on January 24, 2027/);
	assert.ok(late.text.includes("$300.00") && !late.text.includes("It holds until"));
});

test("a price of one's own takes the place of the package's, without its steps", async () => {
	const { pack, make, newest, read } = await desk({ seasons: "February +10%" });
	await make("packages", pack, { price: "250.50" });
	const { text } = await read((await newest()).key);
	assert.ok(text.includes("$250.50") && !text.includes("$330.00") && !text.includes("10% more"));
	await assert.rejects(make("packages", pack, { price: "cheap" }), /number in USD/);
});

test("what can't be offered is refused, and days that are taken are warned about", async () => {
	const { db, site, flight, pack, make, newest, draft, order, sqlite } = await desk({ voice: 100 });
	await assert.rejects(make("packages", pack, { sponsor: " " }), /who it is for/);
	await assert.rejects(make("packages", pack, { starts: "2027-01-01" }), /first day/);
	await assert.rejects(make("packages", pack, { ends: "2027-01-01" }), /until when/);
	await assert.rejects(make("orders", order), /Only a draft/);
	await assert.rejects(make("packages", 99), /gone/);
	assert.equal(await newest(), undefined);
	await add(db, "flights", { voice: 100 }, flight);
	assert.match(await make("packages", pack, { starts: "2027-01-12" }), /aren’t free/);
	await draft({ kind: "house" });
	await assert.rejects(make("orders", order), /Only a draft/);
	await draft();
	sqlite.prepare("DELETE FROM flights").run();
	await assert.rejects(make("orders", order), /nothing in this order/);
	const posted = { site_id: String(site), name: "Post", placements: [], days: 1, post: "post", amount: "", currency: "usd" };
	const post = await add(db, "packages", posted);
	await make("packages", post);
	assert.equal((await newest("packages", post)).price, "To be agreed");
});

test("one from a draft order says what is in it, and none of the operator's own words", async () => {
	const { order, make, newest, read, draft } = await desk();
	await draft({ name: "Secret plan", reference: "PO-77", held_until: "2027-01-20" });
	assert.equal(await make("orders", order), "The proposal is ready to send.");
	const { text } = await read((await newest("orders", order)).key);
	for (const said of ["January 1, 2027 to January 31, 2027", "<dt>Top</dt>", "Every page", "$1,250.50", "kept for you until January 20, 2027"])
		assert.ok(text.includes(said), said);
	assert.ok(!/Secret|PO-77|Northwind/.test(text));
});

test("a link is replaced, turned off and deleted, and only through the record it belongs to", async () => {
	const { db, sqlite, order, pack, make, newest, read, set } = await desk();
	await make("packages", pack);
	const first = (await newest()).key;
	await set("new");
	const second = (await newest()).key;
	assert.equal((await read(first)).status, 404);
	assert.equal((await read(second)).status, 200);
	assert.equal((await read(second, NOW, "PUT")).status, 405);
	await assert.rejects(setProposal(db, "orders", order, (await newest()).id, "off", ACTOR, NOW), /gone/);
	await set("off");
	assert.equal((await read(second)).status, 404);
	assert.equal((await read("null")).status, 404);
	await set("drop");
	assert.equal(await newest(), undefined);
	const log = (sqlite.prepare("SELECT what FROM changes WHERE record = 'package' ORDER BY id").all() as { what: string }[]).map((one) => one.what);
	assert.deepEqual(log.slice(-4), ["Proposal made", "Proposal link replaced", "Proposal link turned off", "Proposal deleted"]);
});

test("none is kept for good, and one goes with its sponsor's details or its order", async () => {
	const { db, order, flight, sponsor, pack, make, newest, draft } = await desk();
	await draft();
	await make("packages", pack);
	await make("packages", pack, { sponsor: "northwind" });
	await make("orders", order);
	await assert.rejects(remove(db, "packages", pack, ACTOR, NOW), /in use/);
	await forget(db, sponsor, ACTOR, NOW);
	assert.deepEqual(
		(await proposalsOn(db)).map((one) => one.sponsor),
		["Contoso"],
	);
	await make("orders", order);
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	assert.equal(await newest("orders", order), undefined);
	await purge(db, NOW + 300 * DAY);
	assert.equal((await proposalsOn(db)).length, 1);
	await purge(db, NOW + 400 * DAY);
	assert.equal((await proposalsOn(db)).length, 0);
});

test("the screens have the form and the link, and the list of all of them has no link", async () => {
	const { db, site, order, pack, make, newest, draft } = await desk();
	const draw = async (view: "packages" | "orders" | "deals", id?: number, proposals = [] as Awaited<ReturnType<typeof proposalsOn>>) =>
		JSON.stringify(screen({ view, id }, await everything(db), { changes: [], days: [], images: [], proposals }, SERVER, NOW));
	assert.ok(!(await draw("orders", order)).includes("Proposals"));
	await draft();
	assert.ok((await draw("orders", order)).includes(`propose:orders:${order}`));
	await make("packages", pack);
	const one = await newest();
	const shown = await draw("packages", pack, [one]);
	assert.ok(shown.includes(`${SERVER}/proposal/${one.key}`) && shown.includes(`propose:packages:${pack}`));
	const all = await proposalsOn(db, [site]);
	const deals = await draw("deals", undefined, all);
	assert.ok(deals.includes("Contoso") && deals.includes("Open") && !deals.includes(one.key as string));
	assert.deepEqual(await proposalsOn(db, [site + 1]), []);
});

test("one that holds until today can still be sent, and a draft says for how long its days are kept", async () => {
	const { pack, order, make, newest, read, draft } = await desk();
	await make("packages", pack, { ends: "2027-01-10" });
	assert.match((await read((await newest()).key)).text, /January 10, 2027/);
	const says = async (held_until: string) => {
		await draft({ held_until });
		await make("orders", order);
		return (await read((await newest("orders", order)).key)).text;
	};
	assert.match(await says("2027-01-20"), /These days are kept for you until January 20, 2027/);
	for (const none of ["", "2027-01-09"]) assert.doesNotMatch(await says(none), /are kept for you/);
});

/** Say yes as a sponsor's browser does. */
async function answering() {
	const its = await desk();
	const { db, newest } = its;
	const { bucket } = storage();
	const send = async (key: string | null, body: Record<string, string> | null, { path = "", now = NOW, origin = SERVER } = {}) => {
		const request = new Request(`${SERVER}/proposal/${key}${path}`, {
			...(body && {
				method: "POST",
				headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams(body).toString(),
			}),
		});
		const answer = await proposalPage(request, db, String(key), async () => false, now, { bucket, sender: async () => "one", cutter: "" });
		return { status: answer.status, to: answer.headers.get("Location"), text: await answer.text() };
	};
	const agree = await termsMark("Be <kind>.");
	const ad = {
		...{ form: "0123456789abcdef0123456789abcdef", agree, sponsored: "Contoso", website: "https://contoso.example/", email: "ada@contoso.example" },
		...{ desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start" },
	};
	const alerts = () => (its.sqlite.prepare("SELECT subject FROM alerts").all() as { subject: string }[]).map((one) => one.subject);
	return { ...its, send, ad, agree, alerts, key: async (view: Source = "packages", id = its.pack) => (await newest(view, id)).key };
}

test("a yes to a package is a request for exactly what was offered, once, and books as a draft at that price", async () => {
	const { db, site, pack, packed, make, key, send, ad, alerts, newest } = await answering();
	await make("packages", pack, { price: "250" });
	const its = await key();
	// What changes later changes nothing in it: not the price, not the days, and the page for sponsors can be off.
	await add(db, "packages", { ...packed, name: "Other", amount: "900", days: 30, enabled: false }, pack);
	await add(db, "sites", { terms: "New terms", selling: false }, site);
	assert.match((await send(its, null)).text, /class="button" href="[^"]*\?yes">Say yes/);
	const form = (await send(its, null, { path: "?yes" })).text;
	for (const said of ["Say yes to Shop", "$250.00", "February 1, 2027 to February 7, 2027", "Be &#60;kind&#62;."]) assert.ok(form.includes(said), said);
	assert.ok(!/New terms|900|discount/i.test(form));

	const wrong = await send(its, { ...ad, email: "nobody" });
	assert.ok(wrong.status === 422 && wrong.text.includes("Fast hosting."));
	assert.equal((await send(its, { ...ad, agree: "" })).status, 422);
	assert.equal((await send(its, ad, { origin: "https://evil.example" })).status, 400);
	assert.equal((await everything(db)).requests.length, 0);

	// Other days or another package in the form are not what was offered.
	const yes = await send(its, { ...ad, starts: "2027-03-01", package: "99" });
	assert.ok(yes.status === 303 && /^\/shop\/sponsor\/[a-f0-9]{32}$/.test(yes.to as string), yes.text);
	assert.equal((await send(its, ad)).to, yes.to, "pressed twice");
	assert.equal((await send(its, { ...ad, form: "f".repeat(32) })).to, `/proposal/${its}`, "somebody else, later");
	const after = (await send(its, null)).text;
	assert.ok(after.includes("Accepted on January 10, 2027") && !after.includes(yes.to as string) && !after.includes("Say yes"));
	assert.deepEqual(alerts(), ["Contoso said yes to your proposal for Shop"]);
	assert.equal((await newest()).accepted, NOW);

	const { requests } = await everything(db);
	assert.deepEqual([requests.length, requests[0].starts, requests[0].ends, requests[0].amount], [1, "2027-02-01", "2027-02-07", 25000]);
	assert.deepEqual([JSON.parse(requests[0].agreed).terms, JSON.parse(requests[0].agreed).proposal], ["Be <kind>.", true]);
	const order = await bookRequest(db, requests[0].id, null, "", ACTOR, NOW);
	const booked = (await everything(db)).orders.find((one) => one.id === order)!;
	assert.deepEqual([booked.status, booked.amount, booked.name], ["draft", 25000, "Top <b>"]);
});

test("a package whose days were taken since, or whose price is still to be agreed, can’t be accepted", async () => {
	const { db, site, flight, order, orderValues, pack, make, key, send, ad } = await answering();
	await make("packages", pack);
	const its = await key();
	await add(db, "orders", { ...orderValues, ends: "2027-02-20" }, order);
	await add(db, "flights", { voice: 80 }, flight);
	const page = (await send(its, null)).text;
	assert.ok(page.includes("can’t be accepted as it is any more") && !page.includes("?yes"));
	assert.equal((await send(its, ad)).status, 409);
	assert.equal((await everything(db)).requests.length, 0);
	const open = await add(db, "packages", { site_id: String(site), name: "Post", placements: [], days: 1, post: "post", amount: "", currency: "usd" });
	await make("packages", open);
	assert.match((await send(await key("packages", open), null)).text, /To say yes or to ask something/);
	// One that is over, or from before a yes could be kept.
	assert.equal((await send(its, ad, { now: NOW + 30 * DAY })).status, 409);
	await db.prepare("UPDATE proposals SET offer = ''").run();
	assert.match((await send(its, null)).text, /To say yes or to ask something/);
});

test("a yes to a draft order leads to its private page, once, and only while it is what was offered", async () => {
	const { db, sqlite, order, make, key, send, agree, alerts, draft } = await answering();
	await draft({ amount: "500" });
	await make("orders", order);
	const its = await key("orders", order);
	assert.match((await send(its, null)).text, /<button>Say yes/);
	const unread = await send(its, {});
	assert.ok(unread.status === 422 && unread.text.includes("Accept the terms first."));
	await draft({ amount: "600" });
	assert.equal((await send(its, { agree })).status, 409, "another price than they read");
	await draft({ amount: "500" });
	const yes = await send(its, { agree });
	const opened = sqlite.prepare("SELECT key FROM order_links WHERE kind = 'order' AND order_id = ?").get(order) as { key: string };
	assert.deepEqual([yes.status, yes.to], [303, `/order/${opened.key}`]);
	assert.equal((await send(its, { agree })).to, yes.to, "pressed twice");
	assert.equal((await send(its, { agree }, { now: NOW + 3600 })).to, `/proposal/${its}`);
	assert.ok(!(await send(its, null)).text.includes(opened.key));
	assert.equal(alerts().length, 1);
	const all = await everything(db);
	assert.equal(all.orders.find((one) => one.id === order)?.status, "draft");
	assert.match(deals(all, always("2027-01-10")).find((one) => one.order?.id === order)?.waits ?? "", /said yes/);
	const log = (sqlite.prepare("SELECT actor, what FROM changes ORDER BY id DESC LIMIT 1").get() ?? {}) as { actor: string; what: string };
	assert.deepEqual([log.actor, log.what], ["The sponsor", "Proposal accepted"]);
});
