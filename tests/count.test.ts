/** Counting, as the public address does it: what adds up, once, and what is refused. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { count, purge } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";

async function counting() {
	const { db, sqlite, shows } = await setUp();
	const token = ((await shows()) as { token: string }).token;
	const send = (events: string[], after = 2, more: { token?: string; origin?: string } = {}) =>
		count(db, { v: 1, token: more.token ?? token, events }, more.origin ?? ORIGIN, NOW + after);
	const totals = () => ({ ...(sqlite.prepare("SELECT SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM totals").get() as object) });
	const refused = () =>
		Object.fromEntries(
			(sqlite.prepare("SELECT reason, SUM(refused) AS refused FROM refused GROUP BY reason").all() as { reason: string; refused: number }[]).map((one) => [
				one.reason,
				one.refused,
			]),
		);
	const days = () =>
		sqlite
			.prepare("SELECT day, served, seen, clicks FROM totals ORDER BY day")
			.all()
			.map((one) => ({ ...one }));
	return { db, sqlite, send, totals, refused, shows, days };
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
	const { sqlite, send, totals, refused, shows } = await counting();
	sqlite.exec("UPDATE sites SET ceiling = 2");
	for (let turn = 0; turn < 3; turn++) await send(["served"], 2, { token: ((await shows()) as { token: string }).token });
	assert.deepEqual(totals(), { served: 2, seen: 0, clicks: 0 });
	assert.deepEqual(refused(), { ceiling: 1 });
});

test("a click after midnight counts on the day of its showing", async () => {
	const { db, days } = await counting();
	// Ten seconds before midnight in New York.
	const late = Date.parse("2027-01-11T04:59:50Z") / 1000;
	const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, ORIGIN, late);
	const { token } = answer?.placements[0] as { token: string };
	await count(db, { v: 1, token, events: ["served"] }, ORIGIN, late + 2);
	await count(db, { v: 1, token, events: ["served", "seen", "click"] }, ORIGIN, late + 60);
	assert.deepEqual(days(), [{ day: "2027-01-10", served: 1, seen: 1, clicks: 1 }]);
});

test("a token is remembered for as long as it can count, then forgotten, whatever its key looks like", async () => {
	const { db, sqlite, send } = await counting();
	await send(["served"]);
	// As a version before 0.7.0 kept them.
	sqlite.prepare("INSERT INTO used_tokens (hash, issued, served) VALUES ('0a', ?, 1), ('ff', ?, 1)").run(NOW - 100000, NOW);
	const kept = () => (sqlite.prepare("SELECT COUNT(*) AS n FROM used_tokens").get() as { n: number }).n;
	await purge(db, NOW + 86400);
	assert.equal(kept(), 2);
	await purge(db, NOW + 86400 + 3601);
	assert.equal(kept(), 0);
});

test("a flight that ended is no longer read for a request, and one that ends today is", async () => {
	const { db, sqlite, shows } = await setUp();
	const ends = (day: string) => sqlite.prepare("UPDATE flights SET ends = ?").run(day);
	ends("2027-01-10");
	assert.ok("token" in ((await shows()) as object));
	ends("2027-01-09");
	assert.ok(!("token" in ((await shows()) as object)));
	// In a time zone behind UTC, it can still be the day before there.
	ends("2027-01-10");
	const late = Date.parse("2027-01-11T04:00:00Z") / 1000;
	assert.ok("token" in ((await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, ORIGIN, late))?.placements[0] ?? {}));
});
