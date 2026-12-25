/** An ad readers click far less than at first: it is named, and one with a handful of clicks never is. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { addDays, dayIn } from "../src/flight/time.ts";
import { sayWorn, wornIn, wornOf } from "../src/flight/worn.ts";
import { add, NOW, setUp } from "./helpers.ts";

const DAY = 86400;
const one = (seen: number, clicks: number, placement = 1) => ({ placement, seen, clicks });

test("only a fall that is hardly chance is one", () => {
	assert.deepEqual(wornIn([one(10_000, 200)], [one(10_000, 100)]), { was: 0.02, now: 0.01 });
	// Fewer readers, with as many clicks each.
	assert.equal(wornIn([one(10_000, 200)], [one(2500, 48)]), null);
	assert.equal(wornIn([one(10_000, 200)], [one(10_000, 150)]), null);
	// A handful, then or now, also when it is no click at all.
	assert.equal(wornIn([one(500, 8)], [one(500, 2)]), null);
	assert.equal(wornIn([one(10_000, 200)], [one(500, 0)]), null);
	assert.equal(wornIn([one(1000, 41)], [one(1000, 24)]), null);
	assert.equal(wornIn([], [one(10_000, 1)]), null);
});

test("an ad that is only shown in a worse place now isn’t worn", () => {
	// It was at the top and at the end of the page, and is only at the end now, where it is clicked as before.
	assert.equal(wornIn([one(5000, 200, 1), one(5000, 50, 2)], [one(10_000, 100, 2)]), null);
	assert.equal(wornIn([one(5000, 200, 1)], [one(10_000, 50, 2)]), null);
});

test("an ad whose clicks halved over a month is named with both numbers, until its words are new", async () => {
	const { db, sqlite, site, placement, sponsor, creative, flight } = await setUp();
	const other = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Northwind",
		desc: "More.",
		ctatext: "Go",
		url: "https://northwind.example/",
	});
	await add(db, "flights", { more: `${other}:1` }, flight);
	const total = sqlite.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
	const part = sqlite.prepare("INSERT INTO ad_totals (day, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?)");
	const today = dayIn(NOW, "UTC");
	for (let back = 40; back > 0; back--) {
		const day = addDays(today, -back);
		const mine = back > 26 ? 20 : back > 14 ? 14 : 10;
		// The other one is clicked as before. Each day names whichever was counted first, and holds both.
		const swapped = back % 2 === 0;
		total.run(day, site, placement, flight, swapped ? other : creative, 2100, 2000, mine + 30);
		part.run(day, placement, flight, swapped ? creative : other, 1050, 1000, swapped ? mine : 30);
	}
	const worn = await wornOf(db, creative, NOW);
	assert.ok(worn);
	assert.deepEqual([worn.was, worn.now, worn.from], [0.02, 0.01, addDays(today, -40)]);
	assert.match(sayWorn(worn), /^From Dec 1.* to Dec 14.*, 2\.0% .* it was 1\.0%, in the same places\./);
	assert.equal(await wornOf(db, other, NOW), null);
	assert.equal(await wornOf(db, creative, NOW, [site + 1]), null);
	await add(db, "creatives", { desc: "Something new." }, creative);
	assert.equal(await wornOf(db, creative, NOW + DAY), null);
	assert.equal(await wornOf(db, 999, NOW), null);
});
