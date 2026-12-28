/** What is added up of the days that are over says what the days themselves do. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { backup, restore } from "../src/flight/backup.ts";
import { decide } from "../src/flight/decide.ts";
import { type AdDid, adsDid, eachDid } from "../src/flight/report.ts";
import { sumUp } from "../src/flight/sums.ts";
import { addDays } from "../src/flight/time.ts";
import { add, everything, NOW, setUp, storage } from "./helpers.ts";

const TODAY = "2027-01-10";

async function counted() {
	const it = await setUp();
	const { db, sqlite, flight, placement, site, sponsor, creative } = it;
	const second = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Northwind",
		desc: "Boots.",
		ctatext: "See",
		url: "https://northwind.example/",
	});
	await add(db, "flights", { more: `${second}:1` }, flight);
	const show = (day: string, served: number, other = 0) => {
		sqlite
			.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, 1)")
			.run(day, placement, flight, site, creative, served, served / 2);
		if (other > 0)
			sqlite
				.prepare("INSERT INTO ad_totals (day, placement_id, flight_id, creative_id, served, seen) VALUES (?, ?, ?, ?, ?, 1)")
				.run(day, placement, flight, second, other);
	};
	const said = async () => ({
		flight: (await everything(db)).flights[0],
		ads: (await adsDid(db, "flight", flight).all<AdDid>()).results.map((one) => ({ ...one })),
		each: [...(await eachDid(db, [creative, second], [site]))].map(([id, one]) => [id, { ...one }]),
	});
	return { ...it, second, show, said };
}

test("numbers are the same before and after days are added up, and each day is added once", async () => {
	const { db, sqlite, show, said, creative, second } = await counted();
	for (let back = 0; back < 10; back++) show(addDays(TODAY, -back), 100, back % 2 ? 30 : 0);
	const before = await said();
	assert.deepEqual([before.flight.served, before.flight.last_day, before.flight.last_served], [1000, TODAY, 100]);
	assert.deepEqual(before.ads, [
		{ creative_id: creative, served: 850, seen: 495, clicks: 10, loads: 0, mail_clicks: 0 },
		{ creative_id: second, served: 150, seen: 5, clicks: 0, loads: 0, mail_clicks: 0 },
	]);
	const until = () => sqlite.prepare("SELECT value FROM meta WHERE key = 'summed'").get()?.value;
	for (const day of [0, 0, 1, 5]) {
		await sumUp(db, NOW + day * 86400);
		assert.equal(until(), addDays(TODAY, day - 3), "a day that something can still be added to is left");
		assert.deepEqual(await said(), before);
	}
	// A clock that goes back adds nothing twice.
	await sumUp(db, NOW);
	assert.deepEqual([until(), await said()], [addDays(TODAY, 2), before]);
	show(addDays(TODAY, 3), 50);
	assert.equal((await said()).flight.served, 1050);
});

test("a goal is reached by what was added up as well", async () => {
	const { db, flight, show } = await counted();
	await add(db, "flights", { goal: "500" }, flight);
	const shows = async () =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW, undefined, () => 0))?.placements[0];
	for (let back = 4; back < 8; back++) show(addDays(TODAY, -back), 100);
	await sumUp(db, NOW);
	assert.ok("fields" in ((await shows()) ?? {}));
	show(addDays(TODAY, -1), 100);
	assert.ok(!("fields" in ((await shows()) ?? {})));
});

test("a server made from a backup adds its days up again", async () => {
	const { db, show, said } = await counted();
	for (let back = 0; back < 10; back++) show(addDays(TODAY, -back), 100);
	await sumUp(db, NOW);
	const { library, bucket } = storage();
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "0.76.0", NOW)).arrayBuffer());
	const { DatabaseSync } = await import("node:sqlite");
	const { d1 } = await import("./helpers.ts");
	const next = d1(new DatabaseSync(":memory:"));
	// The trigger ran on the empty server already.
	await sumUp(next, NOW);
	const shelf = storage();
	await restore(next, shelf.library, shelf.bucket, file, NOW);
	const its = async () => (await everything(next)).flights[0].served;
	assert.equal(await its(), (await said()).flight.served);
	await sumUp(next, NOW);
	assert.equal(await its(), 1000);
});
