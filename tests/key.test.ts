/** Replacing the key that signs what is shown: what still counts after it, and what doesn't. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { count } from "../src/flight/count.ts";
import { dropOldKeys, keyOf, replaceKey } from "../src/flight/key.ts";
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
