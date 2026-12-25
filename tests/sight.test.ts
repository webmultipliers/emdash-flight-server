/** Whether readers still see the ads of a placement: one that falls is told once, and a handful of showings says nothing. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { type Day, unseenIn } from "../src/flight/sight.ts";
import { addDays } from "../src/flight/time.ts";
import { watch } from "../src/flight/watch.ts";
import { NOW, setUp } from "./helpers.ts";

const DAY = 86400;
/** Some days, the latest first, each as what was served and the percent of it that was seen. */
const days = (...some: [number, number][]): Day[] =>
	some.map(([served, percent], at) => ({ day: addDays("2027-01-31", -at), served, seen: Math.round((served * percent) / 100) }));
const times = <T>(many: number, one: T): T[] => Array.from({ length: many }, () => one);

test("a placement is only compared with itself, and only when there is enough of both", () => {
	const usual = times<[number, number]>(20, [300, 60]);
	assert.deepEqual(unseenIn(days([300, 4], ...usual)), { since: "2027-01-31", was: 0.6, now: 0.04 });
	// It is no news that a day is a little worse, or that a slot at the end of the page is seldom seen.
	assert.equal(unseenIn(days([300, 40], ...usual)), null);
	assert.equal(unseenIn(days([300, 1], ...times<[number, number]>(20, [300, 6]))), null);
	// A handful, today or before, or a placement of this week.
	assert.equal(unseenIn(days(...times<[number, number]>(3, [60, 0]), ...usual)), null);
	assert.equal(unseenIn(days([300, 0], ...times<[number, number]>(20, [5, 60]))), null);
	assert.equal(unseenIn(days([300, 0], ...times<[number, number]>(6, [300, 60]))), null);
	// A quiet website needs up to three days, and is told since when.
	assert.deepEqual(unseenIn(days(...times<[number, number]>(3, [80, 5]), ...times<[number, number]>(20, [80, 60])))?.since, "2027-01-29");
});

test("what was usual stays that for as long as nobody sees the ads", () => {
	const before = { since: "2027-01-01", was: 0.6, now: 0.04 };
	assert.deepEqual(unseenIn(days(...times<[number, number]>(28, [300, 5])), before), { ...before, now: 0.05 });
	assert.deepEqual(unseenIn(days([300, 35]), before)?.since, "2027-01-01");
	assert.equal(unseenIn(days([300, 55], ...times<[number, number]>(20, [300, 5])), before), null);
	assert.deepEqual(unseenIn(days([10, 100]), before), before);
});

test("counts that fall from 60% seen to 4% are told once, and once more when they are right again", async () => {
	const { db, sqlite, site, placement, flight, creative } = await setUp();
	const other = Number(
		sqlite
			.prepare(
				"INSERT INTO placements (site_id, key, name, selector, position, formats, sizes, enabled) SELECT site_id, 'side', 'Side', selector, position, formats, sizes, 1 FROM placements WHERE id = ? RETURNING id",
			)
			.get(placement)?.id,
	);
	const put = sqlite.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, 0)");
	const told: [string, string][] = [];
	const first = NOW - 20 * DAY;
	for (let at = 0; at < 45; at++) {
		const now = first + at * DAY;
		const day = new Date(now * 1000).toISOString().slice(0, 10);
		const hidden = at >= 20 && at < 30;
		put.run(day, site, placement, flight, creative, 1000, hidden ? 40 : 600);
		put.run(day, site, other, flight, creative, 6, at === 25 ? 0 : 5);
		for (const hour of [1, 2, 9, 15, 23]) await watch(db, now + hour * 3600);
		const { results } = await db.prepare("SELECT subject, text FROM alerts WHERE subject LIKE '%hardly see%'").all<{ subject: string; text: string }>();
		await db.prepare("DELETE FROM alerts").run();
		told.push(...results.map((one): [string, string] => [day, `${one.subject}\n${one.text}`]));
	}
	assert.equal(told.length, 2);
	const [[when, says], [, fixed]] = told;
	// The hour after that day is over everywhere, 22 hours into this one.
	assert.equal(when, "2027-01-10");
	assert.match(
		says,
		/^Readers hardly see the ads in Top on Shop any more\nSince January 10, 2027, 4% of the ads served there were seen\. In the weeks before it was 60%\./,
	);
	assert.match(says, /hidden or covered/);
	assert.match(says, /hosting companies/);
	assert.match(fixed, /^Fixed: Readers hardly see/);
});
