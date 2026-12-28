/** Ten thousand of each record: all of them can be found, opened and changed, and a screen reads only its own. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { activity, readLooking } from "../src/flight/activity.ts";
import { correspond } from "../src/flight/letters.ts";
import { load, PAGE, wantOf } from "../src/flight/load.ts";
import { report } from "../src/flight/report.ts";
import { ready } from "../src/flight/schema.ts";
import { screen } from "../src/flight/screens.ts";
import { archiveOld, book, type Records, save, setArchived } from "../src/flight/store.ts";
import { addDays } from "../src/flight/time.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, d1, everything, NOW, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

const MANY = 10_000;
/** How many orders still run. */
const LIVE = 150;
const REAL = Math.floor(Date.now() / 1000);
const TODAY = new Date(REAL * 1000).toISOString().slice(0, 10);
const RECORDS = ["sponsors", "creatives", "orders", "flights", "mentions", "requests", "letters", "prospects"] as const;

/** A server with 10,000 sponsors, each with an ad, an order, a flight, a mention, a request, an email and a prospect. The first ones still run. */
async function crowded() {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	await ready(db);
	const site = await add(db, "sites", { name: "Shop", key: "shop", domains: "shop.example", time_zone: "UTC" });
	for (let one = 1; one <= 40; one++) await add(db, "placements", { site_id: String(site), name: `Spot ${one}`, key: `spot-${one}` });
	const n = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MANY})`;
	const ends = `CASE WHEN i <= ${LIVE} THEN '${addDays(TODAY, 20)}' ELSE date('${addDays(TODAY, -60)}', '-' || (i / 10) || ' days') END`;
	sqlite.exec(`
		${n} INSERT INTO sponsors (id, name, contact) SELECT i, 'Sponsor ' || printf('%05d', i), 'ada' || i || '@example.com' FROM n;
		${n} INSERT INTO creatives (id, sponsor_id, format, sponsored, "desc", ctatext, url) SELECT i, i, 'text', 'Sponsor ' || i, 'Message ' || i, 'Go', 'https://example.com/' || i FROM n;
		${n} INSERT INTO orders (id, sponsor_id, name, kind, status, starts, ends, currency) SELECT i, i, 'Campaign ' || i, 'paid', 'authorized', '2020-01-01', ${ends}, 'USD' FROM n;
		${n} INSERT INTO flights (id, order_id, creative_id, placement_id, tier, starts, ends) SELECT i, i, i, 1 + i % 40, 'paid', '2020-01-01', '' FROM n;
		${n} INSERT INTO mentions (id, order_id, creative_id, kind, site_id, name, day, key) SELECT i, i, i, 'post', ${site}, 'Post ' || i, date('${TODAY}', '-' || i || ' days'), 'key-' || i FROM n;
		${n} INSERT INTO sponsor_requests (id, key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status, order_id)
			SELECT i, 'k' || i, ${site}, 1, 'Week', '1', '', 0, '2020-01-01', '2020-01-07', 'USD', 'Asker ' || i, '', 'a' || i || '@example.com', 'x', 'x', 'https://example.com/', '', CASE WHEN i > ${MANY - 3} THEN 'new' ELSE 'declined' END, NULL FROM n;
		${n} INSERT INTO letters (id, key, kind, order_id, site_id, at, address, subject, text, status, next) SELECT i, 'l' || i, 'live', i, ${site}, 1, 'ada' || i || '@example.com', 'Subject ' || i, 'x', 'sent', 0 FROM n;
		${n} INSERT INTO prospects (id, site_id, name, next, at) SELECT i, ${site}, 'Prospect ' || i, date('${TODAY}', (i - 100) || ' days'), 1 FROM n;
		${n} INSERT INTO changes (at, actor, via, record, record_id, what) SELECT i, CASE i WHEN 7 THEN 'rare@example.com' ELSE 'p' || (i % 9) || '@example.com' END, 'screen', 'order', i, 'Changed' FROM n;
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) SELECT '${addDays(TODAY, -90)}', placement_id, id, ${site}, creative_id, 10 FROM flights;
	`);
	return { sqlite, db };
}

test("with 10,000 of each, every one is found, opened and changed, and no screen reads them all", async () => {
	const { sqlite, db } = await crowded();
	sqlite.exec(`
		CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT);
		CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);
	`);
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string; message: string } }>;
	};
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	const visit = async (view: string, id?: number, given?: object) =>
		JSON.stringify((await send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } })).blocks);

	const old = MANY - 4000;
	for (const view of ["sponsors", "creatives", "orders", "flights", "mentions", "requests", "letters", "prospects"] as const) {
		const { [view]: rows, part, ...others } = await load(db, wantOf({ view }, REAL));
		assert.equal(part?.total, MANY, view);
		assert.ok(rows.length <= PAGE && RECORDS.every((one) => one === view || (others as unknown as Records)[one].length <= PAGE), view);
		const found = await load(db, wantOf({ view, given: { search: `#${old}` } }, REAL));
		assert.ok(found.part?.ids.includes(old), view);
		assert.match(await visit(view), /"page":1,"total":10000,/, view);
		assert.doesNotMatch(await visit(view, old), /"total":10000|Overview/, view);
		// Every order and view of a list can be read, and the most come first where that is asked for.
		for (const sort of [...(part?.sorts ?? [])].flatMap((one) => [one, `-${one}`])) {
			const began = performance.now();
			const its = await load(db, wantOf({ view, given: { sort } }, REAL));
			assert.deepEqual([its.part?.sort, its.part?.ids.length], [sort, PAGE], `${view} by ${sort}`);
			assert.ok(performance.now() - began < 1500, `${view} by ${sort} took ${performance.now() - began} ms`);
		}
		for (const [show, many] of Object.entries(part?.shows ?? {}))
			if (show !== "all") assert.equal((await load(db, wantOf({ view, given: { show } }, REAL))).part?.total, many, `${view}: ${show}`);
		const one = await load(db, wantOf({ view, id: old }, REAL));
		assert.ok(
			RECORDS.every((each) => one[each].length < 1000),
			`${view}: ${RECORDS.map((each) => `${each} ${one[each].length}`)}`,
		);
	}
	assert.match(await visit("sponsors", undefined, { search: "sponsor 06000" }), /"#6000 /);
	assert.match(await visit("orders", undefined, { page: "400" }), /"#1 .*"page":400/);
	const flights = async (given: object) => {
		const { list, rows } = (
			JSON.parse(await visit("flights", undefined, given)) as { list?: { total: number; shows: { key: string; many: number }[] }; rows: object[] }[]
		).find((one) => one.list) as { list: { total: number; shows: { key: string; many: number }[] }; rows: { state: string }[] };
		return {
			total: list.total,
			shows: Object.fromEntries(list.shows.map((one) => [one.key || "all", one.many])),
			states: [...new Set(rows.map((one) => one.state))],
		};
	};
	const live = await flights({ show: "live" });
	assert.deepEqual([live.total, live.states, live.shows.live, live.shows.ended, live.shows.all], [LIVE, ["Live"], LIVE, MANY - LIVE, MANY]);
	assert.deepEqual((await flights({ show: "ended", site: "1" })).states, ["Ended"]);
	assert.equal((await flights({ show: "live", site: "9" })).total, 0);
	assert.equal((await flights({ show: "nonsense", sort: "id; DROP TABLE flights" })).total, MANY);
	// The Overview's lists are short, and say how many there are.
	const lists = (JSON.parse(await visit("overview")) as { type: string; rows?: object[] }[]).filter((one) => one.type === "table");
	assert.ok(lists.length > 0 && lists.every((one) => (one.rows ?? []).length <= 6));
	const seen = await visit("overview");
	assert.match(seen, /"All \d+"/);
	const { live: running, attention } = live.shows;
	assert.deepEqual(
		["Live now", "Need attention"].map((label) => Number(seen.match(new RegExp(`"${label}","value":"?(\\d+)`))?.[1])),
		[running, attention],
		"the Overview counts what the views of Flights hold",
	);
	for (const view of ["overview", "deals", "availability", "test", "reports", "finances", "activity"]) {
		const began = performance.now();
		const drawn = await visit(view);
		assert.ok(drawn.length < 400_000, `${view} is ${drawn.length} long`);
		assert.ok(performance.now() - began < 3000, `${view} took ${performance.now() - began} ms`);
	}
	for (const sites of [undefined, [1]]) {
		const team = await activity(db, readLooking({ who: "rare@example.com" }), { sites, all: !sites });
		assert.deepEqual([team.lines.length, team.older, team.people.length], [1, 0, sites ? 1 : 11]);
	}
	const now = await load(db, { now: REAL, current: true });
	assert.equal(now.orders.length, LIVE);
	for (const view of RECORDS) {
		const began = performance.now();
		const theirs = await load(db, { ...wantOf({ view }, REAL), sites: [1] });
		assert.equal(theirs.part?.total, MANY, `${view}, for someone of one site`);
		assert.ok(performance.now() - began < 1500, `${view} took ${performance.now() - began} ms for someone of one site`);
	}

	await save(db, "sponsors", old, { website: "https://changed.example/" }, ACTOR, REAL);
	const { id } = await book(db, { creative_id: String(old), kind: "paid", share: 1, starts: TODAY, placements: ["3"] }, ACTOR, REAL);
	assert.equal(id, MANY + 1);
	const listed = (await run("list", { db, actor: ACTOR, now: REAL } as never, { kind: "orders", search: "Campaign 6000" })) as {
		total: number;
		records: { id: number }[];
	};
	assert.deepEqual([listed.total, listed.records[0].id], [1, old]);

	const many = await archiveOld(db, ACTOR, REAL);
	const [{ orders, creatives, sponsors }] = sqlite
		.prepare(
			"SELECT (SELECT COUNT(*) FROM orders WHERE archived) AS orders, (SELECT COUNT(*) FROM creatives WHERE archived) AS creatives, (SELECT COUNT(*) FROM sponsors WHERE archived) AS sponsors",
		)
		.all() as { orders: number; creatives: number; sponsors: number }[];
	assert.ok(many > 6000 && many < 7500, String(many));
	// The creative that was booked again stays.
	assert.deepEqual([orders, creatives, sponsors], [many, many - 1, 0]);
	const left = await load(db, wantOf({ view: "orders" }, REAL));
	assert.equal(left.part?.total, MANY + 1 - many);
	assert.equal((await load(db, wantOf({ view: "orders", given: { archived: "1" } }, REAL))).part?.total, many);
});

test("a screen says the same from what it reads as from everything", async () => {
	const { db, order, orderValues, sponsor, flightValues, placement, creative, site } = await setUp();
	const other = await add(db, "sponsors", { name: "Contoso", categories: "web hosting" });
	await add(db, "sponsors", { name: "Northwind", categories: "web hosting" }, sponsor);
	const theirs = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Hi.", ctatext: "Go", url: "https://contoso.example/" });
	const second = await add(db, "orders", { ...orderValues, sponsor_id: String(other), whole: true });
	const under = await add(db, "placements", { site_id: String(site), name: "Under", key: "under" });
	for (const [spot, voice] of [
		[placement, 100],
		[under, 40],
	])
		await add(db, "flights", { ...flightValues, order_id: String(second), creative_id: String(theirs), placement_id: String(spot), voice });
	for (const [one, ad] of [
		[order, creative],
		[second, theirs],
	])
		await add(db, "mentions", { order_id: String(one), kind: "post", site_id: String(site), name: "A post", day: "2027-01-15", creative_id: String(ad) });
	await add(db, "orders", { ...orderValues, name: "Later", status: "draft", starts: "2027-02-01", ends: "2027-02-20" });

	const all = await everything(db);
	const details = { changes: [], days: [], images: [] };
	const drawn = (place: Parameters<typeof screen>[0], records: Records) => screen(place, records, details, "https://ads.example", NOW);
	for (const view of ["sponsors", "creatives", "orders", "flights", "placements", "sites", "mentions"] as const) {
		for (const { id } of all[view]) assert.deepEqual(drawn({ view, id }, await load(db, wantOf({ view, id }, NOW))), drawn({ view, id }, all), `${view} ${id}`);
	}
	for (const view of ["overview", "deals", "availability"] as const)
		assert.deepEqual(drawn({ view }, await load(db, { now: NOW, current: true })), drawn({ view }, all), view);
	assert.match(
		JSON.stringify(drawn({ view: "orders", id: order }, await load(db, wantOf({ view: "orders", id: order }, NOW)))),
		/Sold more than there is.*Contoso/,
	);
});

test("only the Overview adds up what was left out of the counts, and only of the last month", async () => {
	const { db, sqlite, site, flight } = await setUp();
	sqlite.exec(
		`INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES ('${addDays(TODAY, -40)}', ${site}, ${flight}, 'bot', 900), ('${addDays(TODAY, -3)}', ${site}, ${flight}, 'bot', 7)`,
	);
	const read: string[] = [];
	const prepare = (text: string) => {
		read.push(text);
		return db.prepare(text);
	};
	const watched = { ...db, prepare } as D1Database;
	const adds = () => read.splice(0).filter((one) => /FROM refused/.test(one));
	for (const view of [...RECORDS, "sites", "placements", "packages"] as const) {
		await load(watched, wantOf({ view }, REAL));
		await load(watched, wantOf({ view, id: 1 }, REAL));
	}
	assert.deepEqual(adds(), []);
	const { refused } = await load(watched, { now: REAL, current: true, refused: true });
	assert.deepEqual(
		refused.map((one) => ({ ...one })),
		[{ reason: "bot", refused: 7 }],
	);
	const plan = sqlite
		.prepare(`EXPLAIN QUERY PLAN ${adds()[0]}`)
		.all("2027-01-01")
		.map((one) => one.detail);
	assert.match(String(plan[0]), /SEARCH refused USING PRIMARY KEY \(day>/);
});

test("what is over is archived, stays in reports and can be brought back", async () => {
	const { sqlite, db, sponsor, creative, order, orderValues, flight, flightValues, site, placement } = await setUp();
	const asked = { sponsor, from: "2027-01-01", to: "2027-01-31" };
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-09', ${placement}, ${flight}, ${site}, ${creative}, 7)`,
	);
	const listed = async (view: "orders" | "sponsors" | "creatives", archived = "") => (await load(db, wantOf({ view, given: { archived } }, NOW))).part?.ids;

	await assert.rejects(setArchived(db, "orders", order, true, ACTOR, NOW), /isn’t over/);
	await assert.rejects(setArchived(db, "creatives", creative, true, ACTOR, NOW), /has an order that isn’t over/);
	await assert.rejects(setArchived(db, "sponsors", sponsor, true, ACTOR, NOW), /has an order that isn’t over/);
	await add(db, "orders", { ...orderValues, status: "completed" }, order);
	const before = await report(db, asked);
	await setArchived(db, "sponsors", sponsor, true, ACTOR, NOW);
	for (const view of ["orders", "sponsors", "creatives"] as const) assert.deepEqual([await listed(view), (await listed(view, "1"))?.length], [[], 1], view);
	assert.deepEqual(await report(db, asked), before);
	assert.equal((await load(db, { now: NOW, during: asked })).orders.length, 1, "its money is in the reports");

	await assert.rejects(add(db, "orders", { name: "New name" }, order), /archived/);
	await assert.rejects(add(db, "orders", orderValues), /sponsor is archived/);
	await assert.rejects(add(db, "flights", flightValues), /order is archived/);

	await setArchived(db, "orders", order, false, ACTOR, NOW);
	assert.deepEqual([await listed("orders"), await listed("sponsors"), await listed("creatives")], [[order], [sponsor], []], "with its sponsor");
	await setArchived(db, "creatives", creative, false, ACTOR, NOW);
	await setArchived(db, "orders", order, false, ACTOR, NOW);
	assert.deepEqual(
		sqlite.prepare("SELECT what FROM changes WHERE record = 'order' ORDER BY id DESC LIMIT 1").get(),
		Object.assign(Object.create(null), { what: "Brought back" }),
	);

	await setArchived(db, "sponsors", sponsor, true, ACTOR, NOW);
	await book(
		db,
		{
			sponsored: "Northwind",
			desc: "Again",
			ctatext: "Go",
			url: "https://northwind.example/",
			kind: "paid",
			share: 1,
			starts: "2027-02-01",
			placements: [String(placement)],
		},
		ACTOR,
		NOW,
	);
	assert.deepEqual(await listed("sponsors"), [sponsor], "a new booking brings its sponsor back");
});

test("with 600 live orders a pause is quick, and asks the database about as often as with one", async () => {
	const trips = [];
	for (const many of [1, 600]) {
		const sqlite = new DatabaseSync(":memory:");
		const db = d1(sqlite);
		await ready(db);
		await add(db, "sites", { name: "Shop", key: "shop", domains: "shop.example", time_zone: "UTC" });
		await add(db, "placements", { site_id: "1", name: "Top", key: "top" });
		const n = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${many})`;
		sqlite.exec(`
			CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);
			UPDATE sites SET letters = 'ask';
			INSERT INTO meta (key, value) VALUES ('server', 'https://ads.example') ON CONFLICT DO NOTHING;
			${n} INSERT INTO sponsors (id, name, contact) SELECT i, 'Sponsor ' || i, 'ada' || i || '@example.com' FROM n;
			${n} INSERT INTO creatives (id, sponsor_id, format, sponsored, "desc", ctatext, url) SELECT i, i, 'text', 'Sponsor ' || i, 'Message', 'Go', 'https://example.com/' FROM n;
			${n} INSERT INTO orders (id, sponsor_id, kind, status, starts, ends, currency) SELECT i, i, 'paid', 'authorized', '${TODAY}', '${addDays(TODAY, 20)}', 'USD' FROM n;
			${n} INSERT INTO flights (id, order_id, creative_id, placement_id, tier, starts, ends) SELECT i, i, i, 1, 'paid', '${TODAY}', '' FROM n;
		`);
		await correspond(db, REAL);
		let count = 0;
		const watched = (one: D1PreparedStatement): D1PreparedStatement =>
			new Proxy(one, {
				get(its, name) {
					const value = its[name as keyof D1PreparedStatement] as (...values: unknown[]) => unknown;
					if (name === "bind") return (...values: unknown[]) => watched(value.apply(its, values) as D1PreparedStatement);
					if (["run", "all", "first"].includes(String(name))) count++;
					return value;
				},
			});
		const watchedBatch = (some: D1PreparedStatement[]) => {
			count++;
			return db.batch(some);
		};
		const counted = { prepare: (text: string) => watched(db.prepare(text)), batch: watchedBatch };
		Object.assign(env, { FLIGHT_DB: counted, DB: db });
		const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ toast?: { type: string; message: string } }> };
		const { toast } = await route.handler({
			input: { type: "block_action", action_id: "pause", value: 1, page: "/orders" },
			user: { id: "ada", role: 50, email: "ada@example.com" },
			request: new Request("https://ads.example/_emdash/api"),
		});
		assert.equal(toast?.type, "success", toast?.message);
		assert.equal(sqlite.prepare("SELECT status FROM orders WHERE id = 1").get()?.status, "paused");
		trips.push(count);
		const from = performance.now();
		await correspond(db, REAL, true);
		// It took 4 seconds when the work grew with the square of the orders, and takes 0.05.
		assert.ok(performance.now() - from < 1000, `${performance.now() - from} ms`);
	}
	// A few more only because long lists go in pieces.
	assert.ok(trips[1] - trips[0] <= 4, trips.join(" and "));
	assert.ok(trips[0] <= 40, `${trips[0]} trips`);
});

test("the calendar draws 10,000 bookings that are all still to come", async () => {
	const { db, site } = await setUp();
	for (let one = 2; one <= 40; one++) await add(db, "placements", { site_id: String(site), name: `Spot ${one}`, key: `spot-${one}` });
	const n = `WITH RECURSIVE n(i) AS (SELECT 100 UNION ALL SELECT i + 1 FROM n WHERE i < ${MANY + 99})`;
	const day = (from: string) => `date('${from}', '+' || (i / 12) || ' days')`;
	for (const insert of [
		`INSERT INTO orders (id, sponsor_id, name, kind, status, starts, ends, currency) SELECT i, 1, 'Campaign ' || i, 'paid', 'authorized', ${day("2027-01-10")}, ${day("2027-01-17")}, 'USD' FROM n`,
		"INSERT INTO flights (id, order_id, creative_id, placement_id, tier, voice, starts, ends) SELECT i, i, 1, 1 + i % 40, 'sponsorship', CASE WHEN i % 3 THEN 20 ELSE 0 END, '2027-01-01', '' FROM n",
	])
		await db.prepare(`${n} ${insert}`).run();
	const all = await load(db, { now: NOW, current: true });
	assert.ok(all.flights.length >= MANY);
	for (const given of [{}, { by: "quarter", from: "2027-04-01", day: "2027-05-05" }] as Record<string, string>[]) {
		const began = performance.now();
		const drawn = JSON.stringify(screen({ view: "availability", given }, all, { changes: [], days: [], images: [] }, "https://ads.example", NOW));
		assert.ok(drawn.length < 400_000, `it is ${drawn.length} long`);
		assert.ok(performance.now() - began < 5000, `it took ${performance.now() - began} ms`);
	}
});
