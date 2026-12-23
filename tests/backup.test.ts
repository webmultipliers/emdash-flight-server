/** Everything in one file, and the same server again from it. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { backup, KEPT, LEFT_OUT, restore } from "../src/flight/backup.ts";
import { recordPayment, renew } from "../src/flight/billing.ts";
import { linksOf } from "../src/flight/links.ts";
import { ready } from "../src/flight/schema.ts";
import { load, remove } from "../src/flight/store.ts";
import { unzip, zip } from "../src/flight/zip.ts";
import { ACTOR, add, d1, NOW, setUp } from "./helpers.ts";

const KEY = `${"A".repeat(26)}.png`;

function media() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(
		"CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size INTEGER, width INTEGER, height INTEGER, alt TEXT, caption TEXT, storage_key TEXT NOT NULL, content_hash TEXT, created_at TEXT, author_id TEXT, status TEXT NOT NULL DEFAULT 'ready')",
	);
	const files = new Map<string, Uint8Array>();
	const bucket = {
		get: async (key: string) => (files.has(key) ? { arrayBuffer: async () => files.get(key)?.slice().buffer } : null),
		put: async (key: string, data: Uint8Array) => files.set(key, data.slice()),
	} as unknown as R2Bucket;
	return { sqlite, library: d1(sqlite), bucket, files };
}

const bytes = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());
const dump = (sqlite: DatabaseSync, without = "") =>
	Object.fromEntries(
		Object.entries(KEPT).map(([table, keys]) => [
			table,
			sqlite.prepare(`SELECT * FROM ${table} ${table === "changes" ? without : ""} ORDER BY ${keys.join(", ")}`).all(),
		]),
	);

async function full() {
	const records = await setUp();
	const { db, sqlite, order, creative } = records;
	const { library, bucket, files, sqlite: shelf } = media();
	shelf
		.prepare(
			"INSERT INTO media (id, filename, mime_type, size, width, height, storage_key, author_id) VALUES ('m1', 'sun.png', 'image/png', 3, 10, 10, ?, 'someone')",
		)
		.run(KEY);
	files.set(KEY, new Uint8Array([1, 2, 255]));
	await add(db, "creatives", { format: "image", img: KEY, title: "Früh “quoted”\n☀" }, creative);
	await recordPayment(db, order, { amount: "10", day: "2027-01-02" }, ACTOR, NOW);
	await linksOf(db, order);
	// More days than one file holds.
	sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 5200)
		INSERT INTO totals SELECT date('2010-01-01', '+' || i || ' days'), 1, 1, 1, 1, i, 1, 0 FROM n`);
	return { ...records, library, bucket, files };
}

test("every table is in a backup, or left out on purpose", async () => {
	const { sqlite } = await setUp();
	const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
	assert.deepEqual(tables.map((one) => one.name).sort(), [...Object.keys(KEPT), ...LEFT_OUT].sort());
});

test("a server is the same again from its backup", async () => {
	const { db, sqlite, library, bucket, sqlite: old } = await full();
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));
	const files = unzip(file)!;
	assert.ok(files.has("data/totals-1.json") && files.has("data/totals-2.json") && files.has(`pictures/${KEY}`));
	const secret = (sqlite.prepare("SELECT value FROM meta WHERE key = 'secret'").get() as { value: string }).value;
	assert.equal(new TextDecoder().decode(file).includes(secret), false, "what proves an ad is ours stays here");

	const [fresh, shelf] = [new DatabaseSync(":memory:"), media()];
	const next = d1(fresh);
	await ready(next);
	const made = await restore(next, shelf.library, shelf.bucket, file, NOW);
	assert.deepEqual([made.pictures, made.missing], [1, 0]);
	assert.deepEqual(dump(fresh, "WHERE record <> 'server'"), dump(old));
	assert.deepEqual(shelf.files.get(KEY), new Uint8Array([1, 2, 255]));
	assert.equal(shelf.sqlite.prepare("SELECT filename FROM media").get()?.filename, "sun.png");
	const all = await load(next);
	assert.equal(all.orders[0].received, 1000);
	await add(next, "sponsors", { name: "After" });
	await assert.rejects(restore(next, shelf.library, shelf.bucket, file, NOW), /has records already/);
});

test("a deleted record's number is never given out again, here or after a restore", async () => {
	const { db, order, creative, sponsor, library, bucket } = await full();
	const gone = await renew(db, order, { starts: "2028-01-01" }, ACTOR, NOW);
	await db
		.prepare(
			"INSERT INTO sponsor_requests (key, site_id, at, package, placements, starts, ends, currency, sponsored, website, email, desc, ctatext, url, note, status, order_id) VALUES (?, 1, 1, 'P', '1', '2027-01-12', '2027-01-13', 'USD', 'A', '', 'a@a.example', '', '', '', '', 'booked', ?)",
		)
		.bind("c".repeat(32), gone.id)
		.run();
	const other = await add(db, "creatives", { sponsor_id: String(sponsor), desc: "Old", sponsored: "A", ctatext: "Go", url: "https://a.example/" });
	for (const flight of (await load(db)).flights.filter((one) => one.order_id === gone.id)) await remove(db, "flights", flight.id, ACTOR, NOW);
	await remove(db, "orders", gone.id, ACTOR, NOW);
	await remove(db, "creatives", other, ACTOR, NOW);
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));

	const [next, shelf] = [d1(new DatabaseSync(":memory:")), media()];
	await restore(next, shelf.library, shelf.bucket, file, NOW);
	assert.equal((await load(next)).requests[0].order_id, null);
	const made = await renew(next, order, { starts: "2029-01-01" }, ACTOR, NOW);
	assert.ok(made.id > gone.id);
	assert.notEqual((await linksOf(next, made.id)).order, "c".repeat(32));
	assert.ok((await add(next, "creatives", { sponsor_id: String(sponsor), desc: "New", sponsored: "A", ctatext: "Go", url: "https://a.example/" })) > other);
	assert.ok(other > creative);
});

test("a file that isn't a whole backup changes nothing", async () => {
	const { db, library, bucket } = await full();
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));
	const [fresh, shelf] = [d1(new DatabaseSync(":memory:")), media()];
	const attempt = (data: Uint8Array) => restore(fresh, shelf.library, shelf.bucket, data, NOW);
	await assert.rejects(attempt(new Uint8Array()), /isn’t a backup/);
	await assert.rejects(attempt(new TextEncoder().encode("PK, not really, but long enough to look at")), /isn’t a backup/);
	await assert.rejects(attempt(file.slice(0, file.length - 100)), /isn’t a backup/);
	const spoiled = file.slice();
	spoiled[400] ^= 1;
	await assert.rejects(attempt(spoiled), /isn’t a backup/);

	const change = async (name: string, data: string) =>
		bytes(
			zip(
				(async function* () {
					for (const [one, was] of unzip(file)!) yield { name: one, data: one === name ? new TextEncoder().encode(data) : was };
				})(),
			),
		);
	await assert.rejects(attempt(await change("flight.json", JSON.stringify({ format: 1, schema: 999, version: "9.0.0" }))), /newer version, 9.0.0/);
	await assert.rejects(attempt(await change("flight.json", "null")), /was changed/);
	await assert.rejects(
		attempt(await change("flight.json", JSON.stringify({ format: 1, schema: 1, version: "0.12.0", highest: { orders: "x" } }))),
		/was changed/,
	);
	await assert.rejects(attempt(await change("data/orders-1.json", '[{"id":1,"pay_url":"javascript:alert(1)"}]')), /payment link/);
	await assert.rejects(attempt(await change("data/sites-1.json", "[{")), /was changed/);
	await assert.rejects(attempt(await change("data/orders-1.json", '[{"id":1,"sponsor_id":null}]')));
	assert.equal((await load(fresh)).sites.length, 0, "all of the records, or none");
	assert.ok((await attempt(file)).records > 5000, "and then it still works");
});
