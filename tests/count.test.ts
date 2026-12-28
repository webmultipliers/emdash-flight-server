/** Counting, as the public address does it: what adds up, once, and what is refused. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { count, purge } from "../src/flight/count.ts";
import { keyOf } from "../src/flight/key.ts";
import { issue, rowOf, sign } from "../src/flight/tokens.ts";
import { decide } from "../src/flight/decide.ts";
import { csv, inView, report } from "../src/flight/report.ts";
import { add, NOW, setUp } from "./helpers.ts";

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

test("a view that is told in steps adds each once, for the flight and for each of the ads that take turns in it", async () => {
	const { db, sqlite, send, totals, shows } = await counting();
	const creative = Number(sqlite.prepare("SELECT creative_id AS id FROM flights").get()?.id);
	const sponsor = Number(sqlite.prepare("SELECT sponsor_id AS id FROM creatives").get()?.id);
	const steps = async (token?: string) => {
		for (const events of [["served"], ["served", "seen"], ["served", "seen", "click"], ["served", "seen", "click"]]) await send(events, 3, { token });
	};
	await steps();
	assert.deepEqual(totals(), { served: 1, seen: 1, clicks: 1 });
	const other = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "N", desc: "Another.", ctatext: "Go", url: "https://n.example/" });
	sqlite.prepare("UPDATE flights SET creative_id = ?").run(other);
	await steps(((await shows()) as { token: string }).token);
	assert.deepEqual(totals(), { served: 2, seen: 2, clicks: 2 });
	assert.notEqual(other, creative);
	assert.deepEqual(
		sqlite
			.prepare("SELECT creative_id, served, seen, clicks FROM ad_totals")
			.all()
			.map((one) => ({ ...one })),
		[{ creative_id: other, served: 1, seen: 1, clicks: 1 }],
	);
});

test("time in view counts once, with the showing's seen, and only where the site counts it", async () => {
	const { db, sqlite, shows, site } = await setUp();
	const timed = () => ({ ...(sqlite.prepare("SELECT SUM(seen) AS seen, SUM(seconds) AS seconds, SUM(timed) AS timed FROM totals").get() as object) });
	const send = async (events: string[], time: unknown, after = 20, token?: string) => {
		const its = token ?? ((await shows()) as { token: string }).token;
		await count(db, { v: 1, token: its, events, time }, ORIGIN, NOW + after);
		return its;
	};
	// A site that didn't turn it on counts as it always did, whatever a message says.
	await send(["served", "seen"], 7);
	assert.deepEqual(timed(), { seen: 1, seconds: 0, timed: 0 });

	await add(db, "sites", { timing: true }, site);
	// Its settings are kept for a minute by a started Worker.
	const later = 100;
	const one = await send(["served", "seen"], 7, later);
	assert.deepEqual(timed(), { seen: 2, seconds: 7, timed: 1 });
	// The same again, and the click that follows, add no time.
	await send(["served", "seen"], 7, later, one);
	await send(["served", "seen", "click"], 9, later, one);
	assert.deepEqual(timed(), { seen: 2, seconds: 7, timed: 1 });
	// A showing can't have been in view for longer than it is old, a message without a time still counts as seen, and one served says no time.
	await send(["served", "seen"], 10, 3);
	assert.deepEqual(timed(), { seen: 3, seconds: 10, timed: 2 });
	await send(["served", "seen"], undefined, later);
	await send(["served"], 5, later);
	assert.deepEqual(timed(), { seen: 4, seconds: 10, timed: 2 });
	// Seen first without a time, as a script loaded before does: a later time isn't added to it.
	const old = await send(["served", "seen"], undefined, later);
	await send(["served", "seen", "click"], 6, later, old);
	assert.deepEqual(timed(), { seen: 5, seconds: 10, timed: 2 });

	const shown = await report(db, { sponsor: 0, from: "2027-01-01", to: "2027-01-31" });
	assert.deepEqual([shown.total.seconds, shown.total.timed, inView(shown.total), inView({ seconds: 0, timed: 0 })], [10, 2, "5.0 s", ""]);
	const file = csv("Northwind", shown);
	assert.match(file, /Click rate,Time in view\r\n/);
	assert.match(file, /\r\nTotal,,,,6,5,83\.3%,2,33\.3%,5\.0 s\r\n/);
	assert.match(file, /Each showing counts up to 10 seconds\./);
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

test("no view is dropped for being one too many, and what isn't counted is still told", async () => {
	const { sqlite, send, totals, refused, shows } = await counting();
	// A server from before 0.104.0 may still have a number here.
	sqlite.exec("UPDATE sites SET ceiling = 2");
	const old = ((await shows()) as { token: string }).token;
	for (let turn = 0; turn < 60; turn++) await send(["served", "seen", "click"], 2, { token: ((await shows()) as { token: string }).token });
	assert.deepEqual([totals(), refused()], [{ served: 60, seen: 60, clicks: 60 }, {}]);
	sqlite.exec("UPDATE totals SET served = 30000000, seen = 30000000");
	await send(["served", "seen"], 2, { token: old });
	assert.deepEqual(totals(), { served: 30_000_001, seen: 30_000_001, clicks: 60 });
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

test("a token is remembered for as long as it can count, then forgotten", async () => {
	const { db, sqlite, send } = await counting();
	await send(["served"]);
	const kept = () => (sqlite.prepare("SELECT COUNT(*) AS n FROM used_together").get() as { n: number }).n;
	await purge(db, NOW + 86400);
	assert.equal(kept(), 1);
	// A row takes tokens for an hour, so the last of them is an hour younger than its name.
	await purge(db, NOW + 86400 + 7201);
	assert.equal(kept(), 0);
});

test("tokens share a row, up to 25, for an hour at most", async () => {
	const { db, sqlite, shows, totals } = await counting();
	const rows = () => (sqlite.prepare("SELECT COUNT(*) AS n FROM used_together").get() as { n: number }).n;
	const names = new Set<string>();
	for (let at = 0; at < 60; at++) {
		const { token } = (await shows()) as { token: string };
		names.add(rowOf(token, NOW)?.row ?? "");
		const tell = (events: string[]) => count(db, { v: 1, token, events }, ORIGIN, NOW + 2);
		await Promise.all([tell(["served"]), tell(["served", "seen", "click"]), tell(["served", "seen"])]);
	}
	assert.deepEqual(totals(), { served: 60, seen: 60, clicks: 60 });
	assert.ok(rows() <= 4 && rows() === names.size, `${rows()} rows`);
	const showing = { site: 1, placement: 1, flight: 1, creative: 1 };
	const [one, later] = [await issue({ ...showing, issued: NOW }, "secret"), await issue({ ...showing, issued: NOW + 3601 }, "secret")];
	assert.notEqual(rowOf(one, NOW)?.row, rowOf(later, NOW + 3601)?.row);
});

test("a token whose number names no row counts nothing, although it is signed", async () => {
	const { db, sqlite, totals, refused } = await counting();
	const { site_id: site, id: placement } = sqlite.prepare("SELECT id, site_id FROM placements").get() as { id: number; site_id: number };
	const { id: flight, creative_id: creative } = sqlite.prepare("SELECT id, creative_id FROM flights").get() as { id: number; creative_id: number };
	const body = [site, placement, flight, creative, NOW, "f".repeat(32)].join(".");
	await count(db, { v: 1, token: `${body}.${await sign(body, await keyOf(db))}`, events: ["served", "seen", "click"] }, ORIGIN, NOW + 2);
	assert.deepEqual([totals(), refused()], [{ served: null, seen: null, clicks: null }, { "bad-token": 1 }]);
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
