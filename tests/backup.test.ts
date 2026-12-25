/** Everything in one file, and the same server again from it. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { backup, KEPT, LEFT_OUT, restore, sizeOf } from "../src/flight/backup.ts";
import { recordPayment, renew } from "../src/flight/billing.ts";
import { linksOf } from "../src/flight/links.ts";
import { ready } from "../src/flight/schema.ts";
import { backups } from "../src/flight/screens/backup.ts";
import { remove } from "../src/flight/store.ts";
import { unzip, zip } from "../src/flight/zip.ts";
import { everything, ACTOR, add, d1, NOW, setUp, storage } from "./helpers.ts";

const KEY = `${"A".repeat(26)}.png`;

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
	const { library, bucket, files, sqlite: shelved } = storage();
	shelved
		.prepare(
			"INSERT INTO media (id, filename, mime_type, size, width, height, storage_key, author_id) VALUES ('m1', 'sun.png', 'image/png', 3, 10, 10, ?, 'someone')",
		)
		.run(KEY);
	await bucket.put(KEY, new Uint8Array([1, 2, 255]));
	await add(db, "creatives", { format: "image", img: KEY, title: "Früh “quoted”\n☀" }, creative);
	await recordPayment(db, order, { amount: "10", day: "2027-01-02" }, ACTOR, NOW);
	await linksOf(db, order);
	// More days than one file holds.
	sqlite.exec(`WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 5200)
		INSERT INTO totals SELECT date('2010-01-01', '+' || i || ' days'), 1, 1, 1, 1, i, 1, 0, 3, 1, i, 1 FROM n`);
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

	const [fresh, shelf] = [new DatabaseSync(":memory:"), storage()];
	const next = d1(fresh);
	await ready(next);
	const made = await restore(next, shelf.library, shelf.bucket, file, NOW);
	assert.deepEqual([made.pictures, made.missing], [1, 0]);
	assert.deepEqual(dump(fresh, "WHERE record <> 'server'"), dump(old));
	assert.deepEqual(shelf.files.get(KEY)?.data, new Uint8Array([1, 2, 255]));
	assert.equal(shelf.sqlite.prepare("SELECT filename FROM media").get()?.filename, "sun.png");
	const all = await everything(next);
	assert.equal(all.orders[0].received, 1000);
	await add(next, "sponsors", { name: "After" });
	await assert.rejects(restore(next, shelf.library, shelf.bucket, file, NOW), /has records already/);
});

test("the size of the last backup is kept, and one too big to restore is said before it is needed", async () => {
	const { db, library, bucket, sqlite } = await full();
	const said = async () => JSON.stringify(backups(await everything(db), "https://ads.example", undefined, await sizeOf(db, library, bucket)));
	assert.match(await said(), /up to 50 MB\. The pictures and files here are 0\.1 MB of it/);
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));
	assert.deepEqual((await sizeOf(db, library, bucket)).last, { size: file.length, at: NOW });
	assert.match(await said(), /The last one, from January 10, 2027, was [\d.]+ MB\./);
	assert.doesNotMatch(await said(), /too big/);

	// Three pictures of 20 MB, of which only one is in memory at a time.
	const large = new Uint8Array(20_000_000);
	for (const name of ["one", "two", "three"]) await bucket.put(`requests/${name}.png`, large);
	assert.match(await said(), /too big to make a server from.*the pictures and files here are 60\.1 MB/);
	sqlite.prepare("UPDATE meta SET value = ? WHERE key = 'backup'").run(JSON.stringify({ size: 61_000_000, at: NOW }));
	for (const name of ["one", "two", "three"]) await bucket.delete(`requests/${name}.png`);
	assert.match(await said(), /too big to make a server from.*the last one, from January 10, 2027, was 61 MB/);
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
	for (const flight of (await everything(db)).flights.filter((one) => one.order_id === gone.id)) await remove(db, "flights", flight.id, ACTOR, NOW);
	await remove(db, "orders", gone.id, ACTOR, NOW);
	await remove(db, "creatives", other, ACTOR, NOW);
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));

	const [next, shelf] = [d1(new DatabaseSync(":memory:")), storage()];
	await restore(next, shelf.library, shelf.bucket, file, NOW);
	assert.equal((await everything(next)).requests[0].order_id, null);
	const made = await renew(next, order, { starts: "2029-01-01" }, ACTOR, NOW);
	assert.ok(made.id > gone.id);
	assert.notEqual((await linksOf(next, made.id)).order, "c".repeat(32));
	assert.ok((await add(next, "creatives", { sponsor_id: String(sponsor), desc: "New", sponsored: "A", ctatext: "Go", url: "https://a.example/" })) > other);
	assert.ok(other > creative);
});

test("a file that isn't a whole backup changes nothing", async () => {
	const { db, library, bucket } = await full();
	const file = await bytes(await backup(db, library, bucket, "0.12.0", NOW));
	const [fresh, shelf] = [d1(new DatabaseSync(":memory:")), storage()];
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
	assert.equal((await everything(fresh)).sites.length, 0, "all of the records, or none");
	assert.ok((await attempt(file)).records > 5000, "and then it still works");
});
