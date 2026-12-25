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

import { decide } from "../src/flight/decide.ts";
import { importing, importNow, readImport, undoImport } from "../src/flight/import.ts";
import { codeOf } from "../src/flight/key.ts";
import { load, wantOf } from "../src/flight/load.ts";
import { DECIMALS, decimals, priceIn, toUnits } from "../src/flight/orders.ts";
import { TALLIED } from "../src/flight/sites.ts";
import { remove, type Table } from "../src/flight/store.ts";
import { ACTOR, add, fill, NOW, storage } from "./helpers.ts";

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
	const site = await add(db, "sites", { name: "Large", key: "large", domains: "large.example", time_zone: "UTC", why: true, ceiling: "1000" });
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

	await db.batch([db.prepare("UPDATE requests SET requests = ?").bind(1000 * TALLIED), db.prepare("UPDATE hidden_totals SET times = 1000000000")]);
	await ask();
	assert.deepEqual(await all(tallied), [{ rows: 20, least: 5000, most: 5000 }]);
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
	const newsletter = await add(db, "newsletters", { site_id: site, name: "Gone", spots: 3 });
	const made: [Table, number][] = [
		["flights", flight],
		["orders", order],
		["creatives", creative],
		["sponsors", Number(sponsor)],
		["placements", placement],
		["newsletters", newsletter],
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

test("no currency has other decimals than Cloudflare's runtime says", async () => {
	const there = (await (await server.fetch("/")).json()) as Record<string, number>;
	assert.deepEqual(Object.fromEntries(DECIMALS), there, "Amounts are stored in the smallest unit: changing a currency here moves every amount stored in it.");
	// Node says 2 for the Serbian dinar, as the standard does.
	assert.equal(decimals("RSD"), 0);
	assert.deepEqual([toUnits("1,250", "RSD"), toUnits("12.50", "RSD"), priceIn(1250, "RSD").replace(/\s/g, " ")], [1250, null, "RSD 1,250"]);
});
