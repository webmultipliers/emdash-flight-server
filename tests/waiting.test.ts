/** The waiting list: who can join it, whose turn it is when days come free, and that nobody stays on it for good. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { forget, type Package, remove, type Values } from "../src/flight/store.ts";
import { summary } from "../src/flight/summary.ts";
import { offered, turns, unlist } from "../src/flight/waiting.ts";
import { watchWaiting } from "../src/flight/watch.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const DAY = 86400;
const HOUR = 3600;

/** A site with one package that needs everything, and a booking that has all of January. */
async function shop(more: Values = {}) {
	const records = await setUp();
	const { db, sqlite, site, placement, flight, order } = records;
	await add(db, "sites", { selling: true }, site);
	await add(db, "flights", { voice: 100 }, flight);
	const pack = await add(db, "packages", {
		...{ site_id: String(site), name: "Top <b>", placements: [String(placement)], days: 7, voice: 100, amount: "300", currency: "usd" },
		...more,
	});
	let from = 0;
	const ask = (path: string, body?: Record<string, string>, sender = `sender ${from++}`, now = NOW, origin = SERVER) =>
		sponsorPage(
			new Request(
				SERVER + path,
				body && {
					method: "POST",
					headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams(body).toString(),
				},
			),
			db,
			"shop",
			undefined,
			async () => sender,
			async () => false,
			now,
			r2().bucket,
		);
	const join = (its: Record<string, string> = {}, sender?: string) =>
		ask("/shop/sponsor", { wanted: String(pack), from: "2027-01-18", address: "ada@contoso.example", fax: "", ...its }, sender);
	const list = async () => (await everything(db)).waiting;
	const look = async (now: number) => {
		sqlite.prepare("DELETE FROM alerts").run();
		await watchWaiting(db, now);
		return (sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[]).map((one) => `${one.subject}: ${one.text}`);
	};
	const free = async () => (await list()).filter((one) => one.freed > 0).map((one) => one.email);
	const end = (status: string) => add(db, "orders", { status }, order);
	return { ...records, pack, ask, join, list, look, free, end };
}

test("someone joins the list for days that are taken, and only for those", async () => {
	const { ask, join, list, pack, end } = await shop();
	const page = await (await ask("/shop/sponsor")).text();
	assert.ok(page.includes("Join the waiting list") && page.includes("Top &#60;b&#62;") && !page.includes("Top <b>"));

	const refused = async (its: Record<string, string>, says: string) => {
		const answer = await join(its);
		assert.equal(answer.status, 422, says);
		const text = await answer.text();
		assert.ok(text.includes(says), says);
		assert.ok(text.includes('<details class="waiting" open>'));
	};
	await refused({ from: "2027-02-01" }, "It is free from that day.");
	await refused({ from: "2027-01-10" }, "Choose a day from tomorrow");
	await refused({ from: "2027-02-31" }, "Choose a day from tomorrow");
	await refused({ address: 'ada"><script>' }, "Use an email address");
	await refused({ wanted: "99" }, "Choose what you want.");
	await refused({ wanted: `${pack} topic:x` }, "Choose what you want.");
	await refused({ fax: "x" }, "That couldn’t be sent.");
	assert.equal(
		(await ask("/shop/sponsor", { wanted: String(pack), from: "2027-01-18", address: "a@b.example" }, "x", NOW, "https://evil.example")).status,
		400,
	);
	assert.deepEqual(await list(), []);

	const answer = await join();
	assert.equal(answer.status, 303);
	assert.equal(answer.headers.get("Location"), "/shop/sponsor?listed");
	assert.ok((await (await ask("/shop/sponsor?listed")).text()).includes("You’re on the list"));
	const [one] = await list();
	assert.deepEqual([one.starts, one.ends, one.email, one.freed, one.offered], ["2027-01-18", "2027-01-24", "ada@contoso.example", 0, 0]);

	await end("cancelled");
	assert.ok(!(await (await ask("/shop/sponsor")).text()).includes("waiting list"), "every day is free");
});

test("the list holds one of each, and a sender or a site can't fill it", async () => {
	const { join, list, sqlite, site, pack } = await shop();
	assert.equal((await join()).status, 303);
	assert.equal((await join({ address: "Ada@Contoso.example" })).status, 303, "it says the same to someone who is on it");
	assert.equal((await list()).length, 1);
	for (let at = 0; at < 10; at++) assert.equal((await join({ address: `a${at}@example.com` }, "one")).status, 303);
	assert.equal((await join({ address: "more@example.com" }, "one")).status, 429);
	assert.equal((await list()).length, 11);
	const put = sqlite.prepare("INSERT INTO waitlist (site_id, package_id, starts, ends, email, at) VALUES (?, ?, '2027-01-18', '2027-01-24', ?, 1)");
	for (let at = 0; at < 489; at++) put.run(site, pack, `b${at}@example.com`);
	assert.equal((await join({ address: "last@example.com" })).status, 429);
});

test("days that come free are one task, once, for whoever asked first", async () => {
	const { db, join, look, free, end, list } = await shop();
	await join({ address: "first@example.com" });
	await join({ address: "second@example.com", from: "2027-01-20" });
	await join({ address: "later@example.com", from: "2027-01-28" });
	assert.deepEqual(await look(NOW + HOUR), []);

	await end("cancelled");
	const told = await look(NOW + 2 * HOUR);
	assert.equal(told.length, 2);
	assert.match(told[0], /^Someone waits for days that are free now on Shop: They wanted “Top <b>” for January 18/);
	assert.ok(
		told.every((one) => !one.includes("@")),
		"a stranger typed the address",
	);
	assert.deepEqual(await free(), ["first@example.com", "later@example.com"], "other days are nobody else's turn");
	assert.deepEqual(await look(NOW + 3 * HOUR), []);

	const all = await everything(db);
	const said = JSON.stringify(screen({ view: "requests" }, all, { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.match(said, /Write to first@example.com and send them https:\/\/ads.example\/shop\/sponsor/);
	assert.match(
		JSON.stringify(screen({ view: "overview" }, all, { changes: [], days: [], images: [] }, SERVER, NOW)),
		/Days that 2 on your waiting list wanted are free/,
	);
	assert.match(summary(all, "2027-01-10", NOW)?.text ?? "", /Days that came free for someone on your waiting list\n- Top <b>/);

	// Taken again, it is nobody's turn, and free once more it is a new task.
	await end("authorized");
	assert.deepEqual(await look(NOW + 4 * HOUR), []);
	assert.deepEqual(await free(), []);
	await end("cancelled");
	assert.equal((await look(NOW + 5 * HOUR)).length, 2);

	// The next one gets a turn once the first had time to answer.
	await offered(db, (await list())[0].id, ACTOR, NOW + 6 * HOUR);
	await assert.rejects(offered(db, (await list())[0].id, ACTOR, NOW + 6 * HOUR), /gone/);
	assert.deepEqual(await look(NOW + 7 * HOUR), []);
	assert.deepEqual(await look(NOW + 2 * DAY), []);
	assert.equal((await look(NOW + 4 * DAY)).length, 1);
	assert.deepEqual(
		(await list()).filter((one) => one.freed > 0 && one.offered === 0).map((one) => one.email),
		["second@example.com", "later@example.com"],
	);
});

test("whoever has a turn keeps it when someone who asked earlier could have one too", () => {
	const pack = { id: 1, placements: "1", newsletter_id: 0, pages: "", choose: 0 } as unknown as Package;
	const one = { site_id: 1, package_id: 1, page: "", starts: "2027-01-18", ends: "2027-01-24", email: "", at: 0, freed: 0, offered: 0 };
	const list = [
		{ ...one, id: 1 },
		{ ...one, id: 2, freed: 5 },
	];
	const open = () => [{ starts: "2027-01-11", ends: "2028-01-10" }];
	assert.deepEqual([...turns(list, [pack], open, "2027-01-10", NOW)], [2]);
	assert.deepEqual([...turns([list[0], { ...list[1], freed: 0 }], [pack], open, "2027-01-10", NOW)], [1]);
});

test("a hold that runs out frees its days", async () => {
	const { db, order, join, look } = await shop();
	await add(db, "orders", { status: "draft", held_until: "2027-01-11" }, order);
	await join();
	assert.deepEqual(await look(NOW + HOUR), []);
	assert.equal((await look(NOW + 2 * DAY)).length, 1);
});

test("someone whose first day passed gets no turn", async () => {
	const { join, look, end } = await shop();
	await join({ from: "2027-01-12" });
	await end("cancelled");
	assert.deepEqual(await look(NOW + 3 * DAY), []);
});

test("a package for one page waits for that page", async () => {
	const { db, site, flight, pack, join, look, end } = await shop();
	await add(db, "sites", { pages: "topic:a A\ntopic:b B" }, site);
	await add(db, "packages", { pages: ["topic:a", "topic:b"], choose: true }, pack);
	const wanted = (page: string) => ({ wanted: `${pack} topic:${page}`, address: `${page}@example.com` });
	assert.equal((await join({ wanted: String(pack) })).status, 422);
	assert.equal((await join(wanted("a"))).status, 303);
	assert.equal((await join(wanted("b"))).status, 303);
	await add(db, "flights", { pages: ["topic:a"] }, flight);
	assert.equal((await look(NOW + HOUR)).length, 1);
	await end("cancelled");
	assert.equal((await look(NOW + 2 * HOUR)).length, 1, "two pages are in nobody's way");
});

test("an address goes when it is over, when it is removed and with its sponsor's details", async () => {
	const { db, sponsor, pack, join, list, look, end } = await shop();
	await join();
	await assert.rejects(remove(db, "packages", pack, ACTOR, NOW), /in use/);
	await purge(db, NOW + 97 * DAY);
	assert.equal((await list()).length, 1);
	await purge(db, NOW + 99 * DAY);
	assert.deepEqual(await list(), []);

	await join();
	await end("cancelled");
	await look(NOW + HOUR);
	await offered(db, (await list())[0].id, ACTOR, NOW + HOUR);
	await purge(db, NOW + 89 * DAY);
	assert.equal((await list()).length, 1);
	await purge(db, NOW + 91 * DAY);
	assert.deepEqual(await list(), []);

	await end("authorized");
	await join();
	await assert.rejects(unlist(db, [], ACTOR, NOW), /Choose who/);
	assert.equal(await unlist(db, [(await list())[0].id], ACTOR, NOW), 1);
	await join();
	await join({ address: "other@example.com" });
	await add(db, "sponsors", { contact: "Ada <ADA@contoso.example>" }, sponsor);
	await forget(db, sponsor, ACTOR, NOW);
	assert.deepEqual(
		(await list()).map((one) => one.email),
		["other@example.com"],
	);
	assert.doesNotMatch(JSON.stringify((await db.prepare("SELECT what FROM changes WHERE record = 'waiting'").all()).results), /@/);
});
