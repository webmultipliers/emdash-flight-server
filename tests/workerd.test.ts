/**
 * What only Cloudflare's own runtime can say: its D1 refuses what SQLite takes,
 * and its currencies aren't Node's. It runs here, on this computer, as a part of
 * the tools that deploy the server. Everything else is tested without it,
 * because it is slower.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { createTestHarness } from "wrangler";

import { count, purge as forgetAll } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { exampleOf, KINDS_OF_AD } from "../src/flight/formats.ts";
import { importing, importNow, readImport, undoImport } from "../src/flight/import.ts";
import { codeOf } from "../src/flight/key.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { load, wantOf } from "../src/flight/load.ts";
import { forgetKept, KEPT, picture, pressed, write as writeMail } from "../src/flight/mail.ts";
import { DECIMALS, decimals, priceIn, toUnits } from "../src/flight/orders.ts";
import { PAGES } from "../src/flight/places.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { sumUp } from "../src/flight/sums.ts";
import { addDays } from "../src/flight/time.ts";
import { summarize } from "../src/flight/summary.ts";
import { watch } from "../src/flight/watch.ts";
import { takeUsage, usage } from "../src/flight/usage.ts";
import { remove, type Table, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, fill, NOW, r2, storage, emailOf } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const { handleFlight } = await import("../src/flight/router.ts");
const { showOrder } = await import("../src/flight/sponsor.ts");

const server = createTestHarness({ workers: [{ configPath: fileURLToPath(new URL("./workerd/wrangler.json", import.meta.url)) }] });
let db: D1Database;
let its: Awaited<ReturnType<typeof fill>>;

before(async () => {
	await server.listen();
	({ DB: db } = await server.getWorker<{ DB: D1Database }>().getEnv());
	its = await fill(db);
});
after(() => server.close());

const all = async (sql: string) => (await db.prepare(sql).all()).results;

test("a list can be searched for a whole link", async () => {
	const url = `https://northwind.example/${"Boots/".repeat(40)}`;
	const id = await add(db, "creatives", { sponsor_id: String(its.sponsor), sponsored: "Northwind", desc: "Boots.", ctatext: "See", url });
	const found = async (search: string) => (await load(db, wantOf({ view: "creatives", given: { search } }, NOW))).part?.ids;
	assert.deepEqual(await found(url), [id]);
	assert.deepEqual(await found("boots/BOOTS"), [id]);
	assert.deepEqual(await found(`${url}x`), []);
	assert.deepEqual(await found("100%"), []);
});

test("a page full of placements and flights is tallied, up to the most a day has", async () => {
	const site = await add(db, "sites", { name: "Large", key: "large", domains: "large.example", time_zone: "UTC", why: true });
	const spots: number[] = [];
	for (let one = 1; one <= 20; one++) spots.push(await add(db, "placements", { site_id: String(site), name: `Spot ${one}`, key: `spot-${one}` }));
	const order = await add(db, "orders", its.orderValues);
	for (let one = 0; one < 40; one++) await add(db, "flights", { ...its.flightValues, order_id: order, placement_id: spots[one % 20] });

	let wrote: D1Response[] = [];
	const ask = async () => {
		const work: Promise<unknown>[] = [];
		const body = { v: 1, site: "large", placements: spots.map((_, at) => ({ id: `spot-${at + 1}` })), hidden: [await codeOf(db, its.sponsor)] };
		const said = await decide(db, body, "https://large.example", NOW, (one) => work.push(one));
		assert.equal(said?.placements.length, 20);
		wrote = (await Promise.all(work)).flat() as D1Response[];
	};
	await ask();
	assert.deepEqual(await all("SELECT COUNT(*) AS rows, SUM(times) AS times FROM hidden_totals"), [{ rows: 40, times: 40 }]);
	const tallied = "SELECT COUNT(*) AS rows, MIN(requests) AS least, MAX(requests) AS most FROM requests";
	assert.deepEqual(await all(tallied), [{ rows: 20, least: 1, most: 1 }]);

	// So far that one in ten million is written.
	const FAR = 1e12;
	await db.batch([db.prepare("UPDATE requests SET requests = ?").bind(FAR), db.prepare("UPDATE hidden_totals SET times = ?").bind(FAR)]);
	await ask();
	assert.deepEqual(await all(tallied), [{ rows: 20, least: FAR, most: FAR }]);
	assert.deepEqual(
		wrote.map((one) => one.meta.rows_written),
		wrote.map(() => 0),
	);
});

test("a record of every kind can be deleted, and one in use can't", async () => {
	await assert.rejects(remove(db, "orders", its.order, ACTOR, NOW), /in use/);
	const site = String(await add(db, "sites", { name: "Gone", key: "gone", domains: "gone.example", time_zone: "UTC" }));
	const sponsor = String(await add(db, "sponsors", { name: "Gone" }));
	const creative = await add(db, "creatives", { sponsor_id: sponsor, sponsored: "Gone", desc: "x", ctatext: "x", url: "https://gone.example/" });
	const order = await add(db, "orders", { ...its.orderValues, sponsor_id: sponsor });
	const placement = await add(db, "placements", { site_id: site, name: "Gone", key: "gone" });
	const flight = await add(db, "flights", { ...its.flightValues, order_id: order, creative_id: creative, placement_id: placement });
	const made: [Table, number][] = [
		["flights", flight],
		["orders", order],
		["creatives", creative],
		["sponsors", Number(sponsor)],
		["placements", placement],
		["sites", Number(site)],
	];
	for (const [table, id] of made) {
		await remove(db, table, id, ACTOR, NOW);
		assert.deepEqual(await all(`SELECT id FROM ${table} WHERE id = ${id}`), [], table);
	}
});

test("an import can be undone, and what is in use is named", async () => {
	const bring = async () => {
		await readImport(db, new Uint8Array(readFileSync(new URL("./fixtures/revive.sql", import.meta.url))), ACTOR, NOW);
		const { waiting } = await importing(db, NOW);
		assert.ok(waiting);
		await importNow(db, waiting.id, ACTOR, NOW);
		return waiting.id;
	};
	const before = await all("SELECT COUNT(*) AS n FROM flights");
	const id = await bring();
	assert.notDeepEqual(await all("SELECT COUNT(*) AS n FROM flights"), before);
	const [order] = (await all("SELECT id FROM orders ORDER BY id DESC LIMIT 1")) as { id: number }[];
	await db.prepare("INSERT INTO payments (order_id, amount, day) VALUES (?, 100, '2026-12-01')").bind(order.id).run();
	await assert.rejects(undoImport(db, storage(), id, ACTOR, NOW), new RegExp(`in use: order #${order.id} has a payment`));
	await db.prepare("DELETE FROM payments WHERE order_id = ?").bind(order.id).run();
	await undoImport(db, storage(), id, ACTOR, NOW);
	assert.deepEqual(await all("SELECT COUNT(*) AS n FROM flights"), before);
});

/** The same database as a Worker that just started finds it, with how often it is asked and how many rows that reads. */
function counting(real: D1Database) {
	const did = { trips: 0, rows: 0, wrote: 0 };
	const trip = async <T>(asking: Promise<T>): Promise<T> => {
		did.trips++;
		const answer = await asking;
		for (const one of [answer].flat() as D1Result[]) {
			did.rows += one.meta.rows_read;
			did.wrote += one.meta.rows_written;
		}
		return answer;
	};
	const wrap = (statement: D1PreparedStatement): object => ({
		statement,
		bind: (...values: unknown[]) => wrap(statement.bind(...values)),
		all: () => trip(statement.all()),
		run: () => trip(statement.run()),
		first: async () => (await trip(statement.all())).results[0] ?? null,
	});
	const watched = {
		prepare: (text: string) => wrap(real.prepare(text)),
		batch: (all: { statement: D1PreparedStatement }[]) => trip(real.batch(all.map((one) => one.statement))),
	} as unknown as D1Database;
	return { db: watched, did };
}

test("the first ad of a Worker that just started waits for two trips to the database, and the next for one", async () => {
	const { db: cold, did } = counting(db);
	// How many trips there were when the answer was ready: what is counted goes to the database after it.
	const waited = async () => {
		const [before, after] = [did.trips, [] as Promise<unknown>[]];
		const answer = await decide(cold, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW, (work) => after.push(work));
		assert.ok(answer?.placements[0]);
		await Promise.all(after);
		return did.trips - before - after.length;
	};
	assert.equal(await waited(), 2);
	assert.equal(await waited(), 1);
});

test("no kind of ad writes more rows for a showing than it says", async () => {
	const { db: watched, did } = counting(db);
	const site = await add(db, "sites", { name: "Kinds", key: "kinds", domains: "kinds.example", time_zone: "UTC" });
	const order = String(await add(db, "orders", its.orderValues));
	const origin = "https://kinds.example";
	/** One showing that is seen. Forgetting it a day later is a part of a row more, which the next test counts. */
	const showing = async (key: string, now: number) => {
		did.wrote = 0;
		const work: Promise<unknown>[] = [];
		const answer = await decide(watched, { v: 1, site: "kinds", placements: [{ id: key, sizes: ["300x250"] }] }, origin, now, (one) => work.push(one));
		const { token } = (answer?.placements[0] ?? {}) as { token?: string };
		assert.ok(token, `${key} shows`);
		await Promise.all(work);
		await count(watched, { v: 1, token, events: ["served", "seen"] }, origin, now + 2);
		return did.wrote;
	};
	for (const [format, { most }] of Object.entries(KINDS_OF_AD)) {
		const placement = await add(db, "placements", { site_id: String(site), name: format, key: format, formats: [format], sizes: ["300x250"] });
		const creative = await add(db, "creatives", { ...exampleOf(format), sponsor_id: String(its.sponsor) } as unknown as Values);
		await add(db, "flights", { ...its.flightValues, order_id: order, creative_id: String(creative), placement_id: String(placement) });
		// The first of a day also starts the day's rows.
		await showing(format, NOW);
		assert.equal(await showing(format, NOW + 1), most.rows, format);
	}
});

test("showings that are told twice, some of them at once, count once, and write little over three rows each", async () => {
	const { db: watched, did } = counting(db);
	const site = await add(db, "sites", { name: "Many", key: "many", domains: "many.example", time_zone: "UTC" });
	const placement = await add(db, "placements", { site_id: String(site), name: "Top", key: "top" });
	const order = String(await add(db, "orders", its.orderValues));
	const flight = await add(db, "flights", { ...its.flightValues, order_id: order, placement_id: String(placement) });
	const origin = "https://many.example";
	// Long after the others, so that forgetting these forgets nothing else.
	const [now, many] = [NOW + 3 * 86400, 250];
	await forgetAll(db, now);
	did.wrote = 0;
	for (let at = 0; at < many; at += 10)
		await Promise.all(
			Array.from({ length: 10 }, async () => {
				const work: Promise<unknown>[] = [];
				const answer = await decide(watched, { v: 1, site: "many", placements: [{ id: "top" }] }, origin, now + at, (one) => work.push(one));
				const { token } = answer?.placements[0] as { token: string };
				await Promise.all(work);
				const tell = () => count(watched, { v: 1, token, events: ["served", "seen"] }, origin, now + at + 3);
				await Promise.all([tell(), tell()]);
			}),
		);
	const counted = await db.prepare("SELECT SUM(served) AS served, SUM(seen) AS seen FROM totals WHERE flight_id = ?").bind(flight).first();
	assert.deepEqual(counted, { served: many, seen: many });
	// That each came twice is tallied as well, in a row for each.
	const repeats = many;
	await forgetAll(watched, now + 2 * 86400);
	assert.ok(did.wrote - repeats <= many * 3.2, `${did.wrote - repeats} rows for ${many} showings`);
	assert.equal((await db.prepare("SELECT COUNT(*) AS left FROM used_together").first<{ left: number }>())?.left, 0);
});

test("a day of traffic is estimated within a tenth of the rows the database says", async () => {
	const { db: watched, did } = counting(db);
	const site = await add(db, "sites", { name: "Day", key: "day", domains: "day.example", time_zone: "UTC", pages: "/a A\n/b B" });
	const order = String(await add(db, "orders", its.orderValues));
	for (const [key, flights] of [
		["one", 1],
		["three", 3],
		["none", 0],
	] as const) {
		const placement = String(await add(db, "placements", { site_id: String(site), name: key, key, fill_1: "" }));
		for (let at = 0; at < flights; at++) await add(db, "flights", { ...its.flightValues, order_id: order, placement_id: placement });
	}
	const now = Math.floor(NOW / 86400) * 86400 + 8 * 3600;
	await takeUsage(db, now);
	const before = (await usage(db, now)).used.ads;
	const origin = "https://day.example";
	Object.assign(did, { rows: 0, wrote: 0 });
	let requests = 0;
	for (let reader = 0; reader < 150; reader++) {
		const at = now + reader * 60;
		const work: Promise<unknown>[] = [];
		const page = reader % 5 === 0 ? ["one", "three", "none"] : [reader % 3 === 0 ? "one" : reader % 3 === 1 ? "three" : "none"];
		const answer = await decide(
			watched,
			{ v: 1, site: "day", keys: reader % 2 === 0 ? ["/a", "/b"] : ["/c"], placements: page.map((id) => ({ id })) },
			origin,
			at,
			(one) => work.push(one),
		);
		requests += 2;
		await Promise.all(work);
		for (const { token } of (answer?.placements ?? []) as { token?: string }[]) {
			if (!token) continue;
			// Some are never seen, some only later, and a few are clicked or told twice.
			const messages = reader % 7 === 0 ? [["served"], ["seen"]] : reader % 11 === 0 ? [["served"]] : [["served", "seen"]];
			if (reader % 20 === 0) messages.push(["click"], ["click"]);
			for (const events of messages) {
				await count(watched, { v: 1, token, events }, origin, at + 3);
				requests++;
			}
		}
	}
	const { ads } = (await usage(db, now + 86000 / 2)).used;
	const close = (guess: number, is: number, what: string) => assert.ok(Math.abs(guess - is) <= is / 10, `${what}: ${guess} and not ${is}`);
	close(ads.written - before.written, did.wrote, "rows written");
	close(ads.read - before.read, did.rows, "rows read");
	close(ads.requests - before.requests, requests, "requests");
});

test("with a year of counts for 60 flights, an order's screen and a results page read a few of them", async () => {
	const now = Math.floor(Date.now() / 1000);
	const [today, began] = [addDays(new Date().toISOString().slice(0, 10), 0), addDays(new Date().toISOString().slice(0, 10), -364)];
	const site = await add(db, "sites", { name: "Busy", key: "busy", domains: "busy.example", time_zone: "UTC" });
	for (let one = 1; one <= 20; one++) await add(db, "placements", { site_id: String(site), name: `Busy ${one}`, key: `busy-${one}` });
	const n = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60)";
	const days = `WITH RECURSIVE d(day) AS (SELECT '${began}' UNION ALL SELECT date(day, '+1 day') FROM d WHERE day < '${today}')`;
	const spot = `(SELECT id FROM placements WHERE key = 'busy-' || (1 + i % 20))`;
	for (const text of [
		`${n} INSERT INTO sponsors (id, name) SELECT 1000 + i, 'Busy ' || i FROM n`,
		`${n} INSERT INTO creatives (id, sponsor_id, format, sponsored, "desc", ctatext, url) SELECT 1000 + i, 1000 + i, 'text', 'S', 'M', 'Go', 'https://example.com/' FROM n`,
		`${n} INSERT INTO orders (id, sponsor_id, name, kind, status, starts, ends) SELECT 1000 + i, 1000 + i, 'C', 'paid', 'authorized', '${began}', '' FROM n`,
		`${n} INSERT INTO flights (id, order_id, creative_id, placement_id, tier, starts, ends) SELECT 1000 + i, 1000 + i, 1000 + i, ${spot}, 'paid', '${began}', '' FROM n`,
		`${days} INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) SELECT day, placement_id, id, ${site}, creative_id, 100, 60, 1 FROM d, flights WHERE id > 1000`,
		`${days} INSERT INTO requests (day, placement_id, requests, filled) SELECT day, id, 300, 300 FROM d, placements WHERE site_id = ${site}`,
		`${days} INSERT INTO refused (day, site_id, flight_id, reason, refused) SELECT day, ${site}, id, 'bot', 3 FROM d, flights WHERE id > 1000`,
	])
		await db.prepare(text).run();
	const { db: watched, did } = counting(db);
	const shelf = storage();
	Object.assign(env, { FLIGHT_DB: watched, DB: shelf.library, MEDIA: shelf.bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ blocks: object[] }> };
	const visit = async (view: string, id?: number) =>
		JSON.stringify(
			await route.handler({
				input: { type: "block_action", action_id: `go:${view}`, value: { view, id } },
				user: { id: "ada", role: 50, email: "ada@example.com" },
				request: new Request("https://ads.example/"),
			}),
		);
	const results = async () => (await showOrder(new Request("https://ads.example/results/x"), watched, "results", 1005, now, async () => new Response())).text();
	const reads = async <T>(look: () => Promise<T>): Promise<[T, number]> => {
		did.rows = 0;
		return [await look(), did.rows];
	};

	const before = [await visit("orders", 1005), await visit("flights", 1005), await results(), (await everything(db)).flights];
	await sumUp(db, now);
	const [order, many] = await reads(() => visit("orders", 1005));
	const [page, few] = await reads(results);
	assert.ok(many < 10_000 && few < 10_000, `${many} and ${few} rows`);
	assert.match(page, /36,500/);
	assert.deepEqual([order, await visit("flights", 1005), page, (await everything(db)).flights], before, "and say what they said before");
});

test("three years of counts cost a screen, a public address or a job hardly more than one", async () => {
	const [now, today] = [Math.floor(Date.now() / 1000), new Date().toISOString().slice(0, 10)];
	const [site] = (await all("SELECT id FROM sites WHERE key = 'busy'")) as { id: number }[];
	await add(db, "sites", { selling: true, listing: true, timing: true, why: true, topics: "cooking" }, site.id);
	await db.prepare("UPDATE flights SET goal = 1000000000 WHERE id = 1007").run();
	const own = await linksOf(db, 1005);
	const { db: watched, did } = counting(db);
	const shelf = storage();
	Object.assign(env, { FLIGHT_DB: watched, DB: shelf.library, MEDIA: shelf.bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ blocks: object[] }> };
	const visit = (view: string, id?: number, given?: object) =>
		route.handler({
			input: { type: "block_action", action_id: `go:${view}`, value: { view, id, given } },
			user: { id: "ada", role: 50, email: "ada@example.com" },
			request: new Request("https://ads.example/"),
		});
	const open = { limit: async () => ({ success: true }) };
	const its = { FLIGHT_DB: watched, FLIGHT_LIMIT: open, FLIGHT_CROWD: open, SETUP_LIMIT: open, MEDIA: shelf.bucket } as unknown as FlightEnv;
	const ask = async (path: string, body?: object) => {
		const sent = body && { method: "POST", headers: { Origin: "https://busy.example" }, body: JSON.stringify(body) };
		const answer = (await handleFlight(new Request(`https://ads.example${path}`, sent), its)) as Response;
		assert.equal(answer.status, 200, path);
		await answer.text();
	};
	const looks: Record<string, () => Promise<unknown>> = {
		...Object.fromEntries(PAGES.map(({ view }) => [view, () => visit(view)])),
		...Object.fromEntries((["sponsors", "creatives", "orders", "flights"] as const).map((view) => [`one of ${view}`, () => visit(view, 1005)])),
		"one of sites": () => visit("sites", site.id),
		"one of placements": async () => visit("placements", ((await all("SELECT id FROM placements WHERE key = 'busy-6'")) as { id: number }[])[0].id),
		"a decision": () => ask("/v1/decide", { v: 1, site: "busy", placements: Array.from({ length: 20 }, (_, at) => ({ id: `busy-${at + 1}` })) }),
		"a script": () => ask("/busy/flight.js"),
		"a page for sponsors": () => ask("/busy/sponsor"),
		"a page for readers": () => ask("/busy/sponsors"),
		"an order's page": () => ask(`/order/${own.order}`),
		"its results": () => ask(`/results/${own.results}`),
		"the hourly watch": () => watch(watched, now),
		"the weekly email": () => summarize(watched, now),
		"emails to sponsors": () => correspond(watched, now),
		"what is used": () => takeUsage(watched, now),
		forgetting: () => forgetAll(watched, now),
	};
	const measure = async () => {
		const rows: Record<string, number> = {};
		for (const [name, look] of Object.entries(looks)) {
			await look();
			did.rows = 0;
			await look();
			rows[name] = did.rows;
		}
		return rows;
	};
	const one = await measure();
	await db.batch([db.prepare("DELETE FROM sums"), db.prepare("DELETE FROM meta WHERE key = 'summed'")]);
	for (let year = 1; year < 3; year++)
		for (const text of [
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) SELECT date(day, '-${year * 365} days'), placement_id, flight_id, site_id, creative_id, served, seen, clicks FROM totals WHERE flight_id > 1000 AND day > '${addDays(today, -365)}'`,
			`INSERT INTO requests (day, placement_id, requests, filled) SELECT date(day, '-${year * 365} days'), placement_id, requests, filled FROM requests WHERE placement_id IN (SELECT id FROM placements WHERE site_id = ${site.id}) AND day > '${addDays(today, -365)}'`,
			`INSERT INTO refused (day, site_id, flight_id, reason, refused) SELECT date(day, '-${year * 365} days'), site_id, flight_id, reason, refused FROM refused WHERE flight_id > 1000 AND day > '${addDays(today, -365)}'`,
		])
			await db.prepare(text).run();
	await sumUp(db, now);
	const three = await measure();
	// A flight's own page holds each of its days, three rows for each. Nothing else grows. The reports open on this month, so they read the most on its last day.
	const most = 2 * 365 * 3 + 100;
	const grew = Object.keys(one).filter((name) => three[name] - one[name] > most || three[name] > 60_000);
	assert.deepEqual(Object.fromEntries(grew.map((name) => [name, [one[name], three[name]]])), {}, "rows read with one year of counts, and with three");
});

test("no currency has other decimals than Cloudflare's runtime says", async () => {
	const there = (await (await server.fetch("/")).json()) as Record<string, number>;
	assert.deepEqual(Object.fromEntries(DECIMALS), there, "Amounts are stored in the smallest unit: changing a currency here moves every amount stored in it.");
	// Node says 2 for the Serbian dinar, as the standard does.
	assert.equal(decimals("RSD"), 0);
	assert.deepEqual([toUnits("1,250", "RSD"), toUnits("12.50", "RSD"), priceIn(1250, "RSD").replace(/\s/g, " ")], [1250, null, "RSD 1,250"]);
});

test("an email to 2,000 readers costs a request for each picture and hardly a row, also when an ad stops while they open it", async () => {
	const { db: watched, did } = counting(db);
	const { bucket } = r2();
	const site = await add(db, "sites", { name: "Letters", key: "letters", domains: "letters.example", time_zone: "UTC" });
	const spot = await add(db, "placements", { site_id: String(await emailOf(db, site)), name: "Letter", key: "letter", sizes: ["600x100"] });
	const flights: number[] = [];
	for (const [letter, tier] of [
		["A", "paid"],
		["B", "paid"],
		["H", "house"],
	]) {
		const img = `${letter.repeat(26)}.png`;
		await bucket.put(img, new TextEncoder().encode(letter));
		const ad = await add(db, "creatives", {
			sponsor_id: String(its.sponsor),
			format: "banner",
			img,
			img_width: 600,
			img_height: 100,
			alt: "An ad",
			url: "https://example.com/",
		});
		const order = await add(db, "orders", { ...its.orderValues, kind: tier, amount: tier === "house" ? "" : "100" });
		flights.push(
			await add(db, "flights", {
				order_id: String(order),
				creative_id: String(ad),
				placement_id: String(spot),
				tier,
				voice: tier === "house" ? 0 : 50,
				starts: "2027-01-01",
			}),
		);
	}
	const sender = { bot: false, ahead: false, hosted: false, flood: false, only: false };
	const work: Promise<unknown>[] = [];
	const asks = (reader: number) => ({ site: "letters", placement: "letter", email: "issue-1", reader: `reader-${reader}` });
	let now = NOW;
	/** Readers come 50 at once, a second apart, as a mail service loads pictures for many at a time. */
	const burst = async (from: number, to: number, ask: (reader: number) => Promise<unknown>) => {
		for (let at = from; at < to; at += 50) {
			await Promise.all(Array.from({ length: Math.min(50, to - at) }, (_, one) => ask(at + one)));
			await Promise.all(work.splice(0));
			now += 1;
		}
	};
	const open = (reader: number) => picture(watched, bucket, asks(reader), now, sender, (one) => work.push(one), 5);
	forgetKept(watched, bucket);
	[did.trips, did.wrote, did.rows] = [0, 0, 0];
	await burst(0, 2000, open);
	await writeMail(watched);
	const calm = { ...did };
	// 2,000 loads: a few rows for the email, and one write of the counts for each burst.
	assert.ok(calm.wrote <= 2000 * 0.15, `${calm.wrote} rows written for 2,000 loads`);
	assert.ok(calm.trips <= 2000 * 0.06, `${calm.trips} trips for 2,000 loads`);
	assert.deepEqual(await db.prepare("SELECT SUM(served) AS served FROM totals WHERE placement_id = ?").bind(spot).first(), { served: 2000 });
	assert.deepEqual(await db.prepare("SELECT COUNT(*) AS n FROM email_marks").first(), { n: 0 });

	// One sponsor's flight is turned off, and half of the readers open the email again: those who had its ad get a mark.
	await add(db, "flights", { enabled: false }, flights[0]);
	now += KEPT + 1;
	[did.trips, did.wrote, did.rows] = [0, 0, 0];
	await burst(0, 1000, open);
	await writeMail(watched);
	const { n: marks } = (await db.prepare("SELECT COUNT(*) AS n FROM email_marks").first<{ n: number }>()) ?? { n: 0 };
	assert.ok(marks > 350 && marks < 650, `${marks} marks`);
	// A row for each reader who changed, and little more.
	assert.ok(did.wrote <= marks + 1000 * 0.2, `${did.wrote} rows written for 1,000 loads with ${marks} marks`);
	[did.trips, did.wrote, did.rows] = [0, 0, 0];
	await burst(0, 200, (reader) => pressed(watched, asks(reader), now, sender, (one) => work.push(one), 5));
	await writeMail(watched);
	assert.ok(did.wrote <= 200 * 0.2, `${did.wrote} rows written for 200 clicks`);
	assert.ok(did.rows <= 200 * 3, `${did.rows} rows read for 200 clicks`);
	console.log(`An email: ${calm.wrote} rows written and ${calm.trips} trips for 2,000 loads; ${did.wrote} rows written and ${did.rows} read for 200 clicks`);
});

test("a flight without a last day of its own costs a decision two rows once its order is over", async () => {
	const { db: watched, did } = counting(db);
	const site = String(await add(db, "sites", { name: "Old", key: "old", domains: "old.example", time_zone: "UTC" }));
	const live = String(await add(db, "orders", its.orderValues));
	const over = String(await add(db, "orders", { ...its.orderValues, starts: "2026-01-01", ends: "2026-01-31" }));
	const reads = async (key: string, order: string, many: number, more: Values = {}) => {
		const placement = String(await add(db, "placements", { site_id: site, name: key, key }));
		await add(db, "flights", { ...its.flightValues, order_id: live, placement_id: placement });
		const one = await add(db, "flights", { ...its.flightValues, starts: "2026-01-01", ends: "", order_id: order, placement_id: placement, ...more });
		const columns = "order_id, creative_id, placement_id, tier, starts, ends";
		const n = `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${many - 1})`;
		await db.prepare(`${n} INSERT INTO flights (${columns}) SELECT ${columns} FROM flights, n WHERE id = ?`).bind(one).run();
		did.rows = 0;
		const work: Promise<unknown>[] = [];
		const answer = await decide(watched, { v: 1, site: "old", placements: [{ id: key }] }, "https://old.example", NOW, (one) => work.push(one));
		await Promise.all(work);
		assert.ok("token" in (answer?.placements[0] ?? {}), `${key} shows the one that runs`);
		return did.rows;
	};
	await reads("warm", over, 2);
	const [few, own, theirs, running] = [
		await reads("few", over, 2),
		await reads("own", over, 500, { ends: "2026-01-31" }),
		await reads("theirs", over, 500),
		await reads("running", live, 25),
	];
	const said = `${few} rows with 2 that are over, ${own} with 500 that have a last day, ${theirs} with 500 that have none, ${running} with 25 that run`;
	assert.ok(own <= few, said);
	assert.ok(theirs <= few + 2 * 500, said);
	assert.ok(running <= few + 5 * 25, said);
});
