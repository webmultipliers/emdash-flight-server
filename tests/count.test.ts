/** Counting, as the public address does it: what adds up, once, and what is refused. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { count } from "../src/flight/count.ts";
import { NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";

async function counting() {
	const { db, sqlite, shows } = await setUp();
	const token = (await shows() as { token: string }).token;
	const send = (events: string[], after = 2, more: { token?: string; origin?: string; ceiling?: number } = {}) =>
		count(db, { v: 1, token: more.token ?? token, events }, more.origin ?? ORIGIN, NOW + after, more.ceiling);
	const totals = () => ({ ...(sqlite.prepare("SELECT SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM totals").get() as object) });
	const refused = () => Object.fromEntries((sqlite.prepare("SELECT reason, SUM(refused) AS refused FROM refused GROUP BY reason").all() as { reason: string; refused: number }[]).map((one) => [one.reason, one.refused]));
	return { send, totals, refused, shows };
}

test("repeats and events out of order count once", async () => {
	const { send, totals, refused } = await counting();
	await send(["served", "seen", "click"]);
	await send(["served"]);
	await send(["served", "seen"]);
	assert.deepEqual(totals(), { served: 1, seen: 1, clicks: 1 });
	assert.deepEqual(refused(), { repeat: 2 });
});

test("seen or clicked within a second of the answer counts only as served, and later still can", async () => {
	const { send, totals, refused } = await counting();
	await send(["served", "seen", "click"], 0);
	assert.deepEqual(totals(), { served: 1, seen: 0, clicks: 0 });
	assert.equal(refused()["too-soon"], 1);
	await send(["served", "seen"], 1);
	assert.deepEqual(totals(), { served: 1, seen: 1, clicks: 0 });
});

test("a made-up token, another website and an old token count nothing", async () => {
	const { send, totals, refused } = await counting();
	await send(["served"], 2, { token: "1.1.1.1.1.forged" });
	await send(["served"], 2, { origin: "https://other.example" });
	await send(["served"], 301);
	await send(["served"], 86401);
	assert.deepEqual(totals(), { served: null, seen: null, clicks: null });
	assert.deepEqual(refused(), { "another-site": 1, "bad-token": 1, expired: 2 });
});

test("one served in time is still seen and clicked later", async () => {
	const { send, totals } = await counting();
	await send(["served"]);
	await send(["served", "seen", "click"], 3600);
	assert.deepEqual(totals(), { served: 1, seen: 1, clicks: 1 });
});

test("a flood stops at the day's ceiling", async () => {
	const { send, totals, refused, shows } = await counting();
	for (let turn = 0; turn < 3; turn++) await send(["served"], 2, { token: (await shows() as { token: string }).token, ceiling: 2 });
	assert.deepEqual(totals(), { served: 2, seen: 0, clicks: 0 });
	assert.deepEqual(refused(), { ceiling: 1 });
});
