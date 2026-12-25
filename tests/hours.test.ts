/** The weekdays and hours a flight is for. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { decide } from "../src/flight/decide.ts";
import { daysOn, spentBy } from "../src/flight/engine.ts";
import { opens, readHours, timesOf } from "../src/flight/pages.ts";
import { held, taken } from "../src/flight/availability.ts";
import { standing } from "../src/flight/store.ts";
import { weekHourIn } from "../src/flight/time.ts";
import { everything, add, NOW, setUp } from "./helpers.ts";

test("hours are read as they are typed, and the whole day is no limit", () => {
	assert.deepEqual(["9-17", " 09 – 17 ", "22-2", "0-24", ""].map(readHours), ["9-17", "9-17", "22-2", "", ""]);
	assert.deepEqual(["9", "9-9", "24-3", "9-25", "9:30-12", "x"].map(readHours), [null, null, null, null, null, null]);
	assert.equal(timesOf({ weekdays: "mon,tue,wed,thu,fri", hours: "9-17" }), "weekdays, 9:00 to 17:00");
	assert.equal(timesOf({ weekdays: "", hours: "" }), "");
});

test("hours past midnight belong to the day they began", () => {
	const at = (day: number, hour: number) => day * 24 + hour;
	const office = { weekdays: "mon,tue,wed,thu,fri", hours: "9-17" };
	assert.deepEqual(
		[at(0, 8), at(0, 9), at(4, 16), at(4, 17), at(5, 12)].map((one) => opens(office, one)),
		[false, true, true, false, false],
	);
	const late = { weekdays: "sun", hours: "22-2" };
	assert.deepEqual(
		[at(6, 21), at(6, 22), at(0, 1), at(0, 2), at(6, 1)].map((one) => opens(late, one)),
		[false, true, true, false, false],
	);
	// Sunday at noon in New York is already Monday in Auckland.
	assert.equal(weekHourIn(NOW, "America/New_York"), at(6, 12));
	assert.equal(weekHourIn(NOW, "Pacific/Auckland"), at(0, 6));
});

test("a goal is spread over the weekdays a flight is for", () => {
	assert.equal(daysOn("mon,tue,wed,thu,fri", "2027-01-08", "2027-01-18"), 7);
	assert.equal(daysOn("sat", "2027-01-11", "2027-01-15"), 0);
	assert.equal(daysOn("", "2027-01-08", "2027-01-18"), 11);
	const delivery = { goal: 70, served: 10, last_day: "2027-01-08", last_served: 10 };
	assert.equal(spentBy(delivery, "2027-01-18", "2027-01-08", "mon,tue,wed,thu,fri"), "pace");
	assert.equal(spentBy({ ...delivery, served: 9, last_served: 9 }, "2027-01-18", "2027-01-08", "mon,tue,wed,thu,fri"), null);
});

test("a flight shows only in its hours, and its state says so", async () => {
	const { db, flight, shows, state } = await setUp();
	const ask = (now: number, token = "") => decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, "https://shop.example", now);
	assert.ok((await shows())?.token);

	await add(db, "flights", { weekdays: ["sun", "mon"], hours: "9-13" }, flight);
	const saved = (await everything(db)).flights[0];
	assert.deepEqual([saved.weekdays, saved.hours], ["mon,sun", "9-13"]);
	const token = (await shows())?.token as string;
	assert.ok(token);
	assert.equal((await state()).state, "Live");
	// It is noon there. Close to its last minute, the page asks again as it ends.
	const late = await ask(NOW + 3500, token);
	assert.deepEqual([late?.placements[0].keep, late?.again], [true, 101]);
	assert.deepEqual((await ask(NOW + 3600, token))?.placements[0], { keep: false });
	assert.equal((await ask(NOW, token))?.again, 300);

	await add(db, "flights", { weekdays: ["sat"] }, flight);
	assert.equal((await shows())?.token, undefined);
	assert.equal((await state()).state, "Waits for its hours");
	await assert.rejects(add(db, "flights", { hours: "9 to 5" }, flight), /such as 9-17/);

	// Days that never come are a problem.
	await add(db, "flights", { starts: "2027-01-10", ends: "2027-01-12" }, flight);
	const all = await everything(db);
	assert.match(standing(all.flights[0], all, NOW).problems.join(), /None of its days/);
});

test("two sponsors can each have all of the voice at other hours", async () => {
	const { db, flight } = await setUp();
	await add(db, "flights", { tier: "paid", voice: 100, hours: "9-17" }, flight);
	const all = await everything(db);
	const bookings = held(all, "2027-01-10");
	const want = { sponsor: 99, placement: all.placements[0].id, tier: "paid", voice: 100, pages: [], except: [], devices: [] };
	const clash = (hours?: string) => taken({ ...want, ...(hours && { times: { weekdays: "", hours } }) }, bookings).length > 0;
	assert.deepEqual([clash(), clash("9-17"), clash("16-20"), clash("17-9")], [true, true, true, false]);
	// Without a share of voice, something is left to split outside those hours.
	assert.equal(taken({ ...want, voice: 0 }, bookings).length, 0);
});

test("an ad that is drawn stays past today's part of its goal, and still goes when its hours end or a competitor is there", async () => {
	const { db, sqlite, site, placement, sponsor, orderValues, flightValues, flight, creative, shows, state } = await setUp();
	await add(db, "flights", { hours: "9-13", goal: 100 }, flight);
	const { token = "" } = (await shows()) ?? {};
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-10', ${placement}, ${flight}, ${site}, ${creative}, 60)`,
	);
	const keeps = async (now: number, shown: string[] = []) =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }], shown }, "https://shop.example", now))?.placements[0].keep;
	assert.equal((await state()).state, "Done for today");
	assert.equal((await shows())?.token, undefined, "nobody new gets it");
	assert.equal(await keeps(NOW + 1800), true);
	// It is one o'clock there.
	assert.equal(await keeps(NOW + 3600), false);
	const all = await everything(db);
	assert.equal(standing(all.flights[0], all, NOW + 3600).state, "Waits for its hours");

	await add(db, "sponsors", { categories: "hosting" }, sponsor);
	const rival = await add(db, "sponsors", { name: "Contoso", categories: "hosting" });
	const theirs = await add(db, "creatives", { sponsor_id: String(rival), sponsored: "Contoso", desc: "x", ctatext: "x", url: "https://contoso.example/" });
	const order = await add(db, "orders", { ...orderValues, sponsor_id: String(rival) });
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	await add(db, "flights", { ...flightValues, order_id: order, creative_id: theirs, placement_id: side });
	const other = await decide(db, { v: 1, site: "shop", placements: [{ id: "side" }] }, "https://shop.example", NOW);
	assert.equal(await keeps(NOW + 1800, [(other?.placements[0] as { token: string }).token]), false);
});
