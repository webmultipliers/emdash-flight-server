/** Replacing the key that signs what is shown: what still counts after it, and what doesn't. */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { count } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { dropOldKeys, keyOf, lastingKey, prove, replaceKey, serverId } from "../src/flight/key.ts";
import { preview, previewToken } from "../src/flight/preview.ts";
import { issue, LIFE } from "../src/flight/tokens.ts";
import { d1, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";

async function showing() {
	const { db, sqlite, shows } = await setUp();
	const show = async () => ((await shows()) as { token: string }).token;
	const seen = (token: string, after = 5, by = db) => count(by, { v: 1, token, events: ["served", "seen"] }, ORIGIN, NOW + after);
	const served = () => (sqlite.prepare("SELECT COALESCE(SUM(served), 0) AS n FROM totals").get() as { n: number }).n;
	return { db, sqlite, show, seen, served };
}

test("what is on pages when the key is replaced still counts, and so does what comes after", async () => {
	const { db, sqlite, show, seen, served } = await showing();
	const before = await show();
	const old = await keyOf(db);
	await replaceKey(db, NOW + 1, true);
	assert.notEqual(await keyOf(db), old);
	await seen(before);
	await seen(await show());
	assert.equal(served(), 2);

	await dropOldKeys(db, NOW + LIFE);
	assert.equal(sqlite.prepare("SELECT value FROM meta WHERE value = ?").all(old).length, 1, "it is kept while a token can still count");
	await dropOldKeys(db, NOW + LIFE + 3600);
	assert.equal(sqlite.prepare("SELECT value FROM meta WHERE value = ?").all(old).length, 0);
});

test("a started Worker that has the old key takes what the new one signs", async () => {
	const { db, sqlite, show, seen, served } = await showing();
	const other = d1(sqlite);
	await keyOf(other);
	await replaceKey(db, NOW + 1, true);
	await seen(await show(), 5, other);
	assert.equal(served(), 1);
	assert.equal(await keyOf(other), await keyOf(db));
});

test("a stolen key signs nothing for later, and nothing at all once it is dropped", async () => {
	const { db, seen, served } = await showing();
	const stolen = await keyOf(db);
	const made = (issued: number) => issue({ site: 1, placement: 1, flight: 1, creative: 1, issued }, stolen);
	await replaceKey(db, NOW, true);
	await seen(await made(NOW + 3600), 3605);
	assert.equal(served(), 0);
	await seen(await made(NOW), 5);
	assert.equal(served(), 1);
	await replaceKey(db, NOW + 10, false);
	await seen(await made(NOW + 10), 15);
	assert.equal(served(), 1);
});

test("a preview link works across a replaced key, until the old one is dropped", async () => {
	const { db, sqlite, creative } = await setUp();
	const ends = NOW + 86400;
	sqlite.prepare("UPDATE creatives SET preview_ends = ? WHERE id = ?").run(ends, creative);
	const shown = async (token: string) => (await preview(db, { v: 1, site: "shop", token }, ORIGIN, NOW))?.ok === true;
	const before = await previewToken(db, creative, ends);
	assert.ok(await shown(before));

	await replaceKey(db, NOW, true);
	const after = await previewToken(db, creative, ends);
	assert.notEqual(after, before, "the new key signs it");
	assert.deepEqual([await shown(before), await shown(after)], [true, true]);

	await replaceKey(db, NOW + 1, false);
	assert.deepEqual([await shown(before), await shown(after)], [false, false], "a dropped key opens nothing");
	assert.ok(await shown(await previewToken(db, creative, ends)));
});

/** A database that says how often it was asked. */
function counted(db: D1Database) {
	const asked = { times: 0 };
	const batch = (all: D1PreparedStatement[]) => {
		asked.times++;
		return db.batch(all);
	};
	const prepare = (sql: string) => {
		asked.times++;
		return db.prepare(sql);
	};
	return { asked, db: { prepare, batch } as unknown as D1Database };
}
const madeUp = () => `1.1.1.1.${NOW}.${randomBytes(16).toString("hex")}.${randomBytes(32).toString("hex")}`;

test("tokens nobody can prove cost one look for a whole request, and a few in a while", async () => {
	const { db: real } = await showing();
	const { db, asked } = counted(real);
	const ask = async (many: number) => {
		const before = asked.times;
		const shown = Array.from({ length: many }, madeUp);
		await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token: madeUp() }], shown }, ORIGIN, NOW);
		return asked.times - before;
	};
	await ask(0);
	const usual = await ask(0);
	assert.ok((await ask(20)) <= usual + 2, "twenty of them ask for the keys once at most");
	for (let turn = 0; turn < 10; turn++) await ask(20);
	assert.ok((await ask(20)) <= usual, "and after a few requests not at all for a while");
	const before = asked.times;
	assert.equal(await prove(db, "not a token"), null);
	assert.equal(asked.times, before);
});

test("another started Worker may sign with the old key for a few minutes more, and that still counts", async () => {
	const { db, seen, served } = await showing();
	const old = await keyOf(db);
	await replaceKey(db, NOW, true);
	const made = (issued: number) => issue({ site: 1, placement: 1, flight: 1, creative: 1, issued }, old);
	await seen(await made(NOW + 280), 285);
	assert.equal(served(), 1);
	await seen(await made(NOW + 700), 705);
	assert.equal(served(), 1);
});

test("a started Worker finds a replaced key by itself after a while, also where nothing was signed with it", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const { db, sqlite } = await showing();
	const other = d1(sqlite);
	const old = await keyOf(other);
	await replaceKey(db, NOW, true);
	assert.equal(await keyOf(other), old);
	t.mock.timers.tick(301_000);
	assert.notEqual(await keyOf(other), old);
	assert.equal(await keyOf(other), await keyOf(db));
});

test("what a server is called, and which ad a reader of an email gets, outlive a replaced key", async () => {
	const { db } = await showing();
	const before = [await serverId(db), await lastingKey(db)];
	assert.match(before[0], /^[0-9a-f]{16}$/);
	await replaceKey(db, NOW, false);
	assert.deepEqual([await serverId(db), await lastingKey(db)], before);
});
