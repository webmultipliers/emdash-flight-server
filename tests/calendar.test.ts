/** The calendar on the Availability screen: what is free, what is booked on a day, and what ends before then. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { dayPlace, runsOf } from "../src/admin/table.ts";
import { bookedIn, calendar, cellsOf, headOf, lined, orderDays, sayFree, shownIn } from "../src/flight/calendar.ts";
import { load } from "../src/flight/load.ts";
import { screen } from "../src/flight/screens.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";

const plain = (words: string) => words.replaceAll("\u00a0", " ");

test("a month shows its days and a quarter its weeks, and never one that is over", () => {
	const month = shownIn({ from: "2027-03-16" }, "2027-01-10");
	assert.deepEqual([month.starts, month.ends, cellsOf(month, "2027-01-10").length], ["2027-03-01", "2027-03-31", 31]);
	const quarter = shownIn({ from: "2027-05-16", by: "quarter" }, "2027-01-10");
	assert.deepEqual([quarter.starts, quarter.ends], ["2027-04-01", "2027-06-30"]);
	for (const given of [{}, { from: "2026-01-01" }, { from: "nonsense" }, { from: "9999-12-31" }, { page: "-4", site: "x" }] as Record<string, string>[])
		assert.deepEqual([shownIn(given, "2027-01-10").starts, shownIn(given, "2027-01-10").page], ["2027-01-01", 1], JSON.stringify(given));
	assert.equal(shownIn({ from: "2027-03-01", day: "2027-04-02" }, "2027-01-10").day, "", "a day of another month isn't chosen");
	// Every quarter's weeks hold each of its days once, and none is too short to press.
	for (const from of ["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01", "2028-01-01", "2028-04-01"]) {
		const its = shownIn({ from, by: "quarter" }, "2027-01-01");
		const cells = cellsOf(its, "2027-01-01");
		const days = (Date.parse(its.ends) - Date.parse(its.starts)) / 86400000 + 1;
		assert.equal(
			cells.reduce((sum, one) => sum + one.days, 0),
			days,
		);
		assert.ok(cells.every((one) => one.days >= 4 && one.days <= 10) && cells.at(-1)?.ends === its.ends, from);
	}
});

test("what is free is said in a few words, however often it changes", () => {
	const day = (at: number, free: number) => ({ starts: `2027-03-0${at}`, ends: `2027-03-0${at}`, sold: 100 - free, drafts: 0, free, splitting: 0 });
	assert.equal(sayFree([]), "");
	assert.equal(sayFree([day(1, 100), day(2, 100)]), "All of it is free");
	assert.equal(sayFree([day(1, 0)]), "Nothing is free");
	assert.equal(sayFree([day(1, 100), day(2, 40), day(3, 40), day(4, 0)]), "Free: all of it Mar 1; 40% Mar 2 to Mar 3; nothing Mar 4");
	assert.equal(sayFree([10, 0, 60, 20, 60, 30, 20].map((free, at) => day(at + 1, free))), "Free: from nothing to 60%, the most Mar 3 and Mar 5");
});

test("a row says at a glance how much is free, and draws days that are the same as one", () => {
	assert.deepEqual(headOf([]), { says: "", is: "none" });
	assert.deepEqual(headOf([0, 0]), { says: "Sold out", is: "out" });
	assert.deepEqual(headOf([100, 100]), { says: "All free", is: "free" });
	assert.deepEqual(headOf([40, 40]), { says: "40% free", is: "part" });
	assert.deepEqual(headOf([0, 100]), { says: "0% to 100% free", is: "part" });
	const mark = (free: number, held = 0) => ({ sold: 100 - free - held, held, free, says: "", mark: "", long: `${free} free` });
	// What is over is one block too, and a hold starts another.
	assert.deepEqual(
		runsOf([null, null, mark(50), mark(50), mark(50, 10), mark(0)], true).map((one) => [one.from, one.to, one.is]),
		[
			[0, 1, "over"],
			[2, 3, "part"],
			[4, 4, "part"],
			[5, 5, "out"],
		],
	);
	// An issue is something of its own: two beside each other stay two, and a week without one is left out.
	assert.deepEqual(
		runsOf([mark(100), mark(100), null, { ...mark(-1), long: "3 planned" }], false).map((one) => [one.from, one.to, one.is, one.short]),
		[
			[0, 0, "free", "100"],
			[1, 1, "free", "100"],
			[3, 3, "plan", "3"],
		],
	);
	assert.equal(cellsOf(shownIn({ from: "2027-03-01" }, "2027-01-10"), "2027-01-10")[7].first, true);
	assert.equal(cellsOf(shownIn({ from: "2027-03-01" }, "2027-01-10"), "2027-01-10")[7].letter, "M");
});

test("no bar covers another", () => {
	const some = [
		{ starts: "2027-03-10", ends: "2027-03-20" },
		{ starts: "2027-03-01", ends: "2027-03-12" },
		{ starts: "2027-03-21", ends: "2027-03-25" },
		{ starts: "2027-03-13", ends: "2027-03-31" },
	];
	assert.deepEqual(
		lined(some).map((one) => one.line),
		[1, 2, 1, 2],
	);
});

test("one screen says what is free in a month, who has a day, and what ends before then", async () => {
	const { db, order, orderValues, sponsor, flight, flightValues, creative, placement, site } = await setUp();
	await add(db, "orders", { ...orderValues, status: "authorized", starts: "2027-01-01", ends: "2027-02-10" }, order);
	await add(db, "flights", { ...flightValues, starts: "2027-01-01", ends: "", voice: 40 }, flight);
	const march = await add(db, "orders", {
		...orderValues,
		name: "Spring",
		status: "draft",
		starts: "2027-03-10",
		ends: "2027-04-04",
		held_until: "2027-01-31",
	});
	await add(db, "flights", { ...flightValues, order_id: String(march), starts: "2027-01-01", ends: "", voice: 70 });
	const newsletter = await add(db, "newsletters", { site_id: String(site), name: "The Letter", spots: 2 });
	const issue = await add(db, "issues", { newsletter_id: String(newsletter), day: "2027-03-16", spots: 2 });
	await add(db, "issues", { newsletter_id: String(newsletter), day: "2027-01-02", spots: 2 });
	await add(db, "mentions", { order_id: String(march), kind: "issue", issue_id: String(issue), creative_id: String(creative) });
	await add(db, "mentions", {
		order_id: String(march),
		kind: "post",
		site_id: String(site),
		name: "Ten tools",
		day: "2027-03-20",
		creative_id: String(creative),
	});
	const all = await everything(db);
	const at = (given: Record<string, string>) => calendar(all, bookedIn(all, NOW), given, NOW);

	const { title, lanes, after, before } = at({ from: "2027-03-01" });
	assert.deepEqual([title, before, after], ["March 2027", "2027-02-01", "2027-04-01"]);
	const spot = lanes.find((one) => one.key === `placements-${placement}`);
	assert.equal(spot?.free, "Free: all of it Mar 1 to Mar 9; 30% Mar 10 to Mar 31");
	assert.deepEqual(
		[spot?.cells[0]?.mark, spot?.cells[1]?.mark, spot?.cells[9]],
		["100%", "", { sold: 0, held: 70, free: 30, mark: "30%", long: "30% free", says: "30% is free, 0% sold, 70% on hold" }],
	);
	assert.deepEqual(
		spot?.bars.map((one) => [one.from, one.to, one.held, one.part, one.began, one.goes]),
		[[10, 31, true, "70%", undefined, true]],
	);
	// At a glance: the least and the most, and days that are the same as one block.
	assert.deepEqual(spot?.head, { says: "30% to 100% free", is: "part" });
	assert.deepEqual(
		runsOf(spot?.cells ?? [], true).map((one) => [one.from, one.to, one.is, one.short]),
		[
			[0, 8, "free", "100%"],
			[9, 30, "part", "30%"],
		],
	);
	// The hold runs out on a day that is shown or not, and today isn't in March.
	assert.equal(typeof spot?.bars[0].until, "number");
	assert.deepEqual([at({ from: "2027-03-01" }).today, at({}).today > 0, at({}).months], [0, true, []]);
	assert.deepEqual(at({ from: "2027-04-01", by: "quarter" }).months, [
		{ name: "April", from: 1, to: 30 },
		{ name: "May", from: 31, to: 61 },
		{ name: "June", from: 62, to: 91 },
	]);
	assert.equal(lanes.find((one) => one.key.startsWith("newsletters"))?.free, "Spots free: Mar 16 (1)");
	assert.equal(lanes.find((one) => one.key.startsWith("mentions"))?.free, "One is planned");

	// Its first month starts today, and what is over is neither free nor sold.
	const january = at({}).lanes[0];
	assert.deepEqual([january.free, january.cells[8], january.cells[9]?.mark], ["60% is free", null, "60%"]);

	const quarter = at({ from: "2027-03-01", by: "quarter" });
	assert.equal(quarter.title, "January to March 2027");
	assert.equal(
		quarter.lanes[0].cells[quarter.cells.findIndex((one) => one.starts === "2027-03-08")]?.says,
		"30% is free on its fullest day, 0% sold, 70% on hold",
	);

	const said = (given: Record<string, string>) => at(given).chosen?.rows.map((one) => plain(one.says)) ?? [];
	const held = `Northwind, 70%, Mar 10 to Apr 4, 2027. On hold until Jan 31, 2027`;
	assert.deepEqual(said({ from: "2027-03-01", day: "2027-03-16", lane: `placements-${placement}` }), [held]);
	assert.deepEqual(said({ from: "2027-03-01", day: "2027-03-05", lane: `placements-${placement}` }), []);
	const everywhere = said({ from: "2027-03-01", day: "2027-03-16" });
	assert.equal(everywhere.length, 3, "the placement, the issue and who is in it");
	assert.match(everywhere[1], /^The Letter\. 1 of 2 spots free, 0 sold, 1 on hold$/);
	assert.match(said({ from: "2027-02-01", day: "2027-02-10" })[0], /Ends on this day$/);
	assert.deepEqual(said({ day: "2027-01-05" }), [], "a day that is over is in the reports");

	const drawn = (from: string) =>
		JSON.stringify(screen({ view: "availability", given: { from } }, all, { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.match(drawn("2027-03-01"), /Ends by Mar 31, 2027: 1".*Feb 10, 2027/);
	assert.match(drawn("2027-01-01"), /Nothing ends from today to Jan 31, 2027/);

	// Someone who works on another site only sees nothing of this one.
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	const theirs = await load(db, { now: NOW, current: true, ahead: true, sites: [other] });
	const seen = JSON.stringify(
		screen({ view: "availability", given: { from: "2027-03-01", day: "2027-03-16" } }, theirs, { changes: [], days: [], images: [] }, "", NOW),
	);
	for (const word of ["Northwind", "The Letter", "Ten tools", "Spring"]) assert.ok(!seen.includes(word), word);
	assert.ok(sponsor > 0);
});

test("the calendar goes to one place, and forgets a row without a day", () => {
	const shown = { ...shownIn({ from: "2027-03-01", by: "quarter" }, "2027-01-10"), site: 2, day: "2027-03-16", lane: "placements-1", page: 3 };
	assert.deepEqual(dayPlace(shown, { day: "" }), { view: "availability", given: { by: "quarter", from: "2027-01-01", site: "2", page: "3" } });
	assert.deepEqual(dayPlace(shown, { site: 0, page: 1 }).given, { by: "quarter", from: "2027-01-01", day: "2027-03-16", lane: "placements-1" });
});

test("an order's days go along with its flight's: the same ones where it ran on them, and otherwise only what it lacks", () => {
	const order = { starts: "2027-01-10", ends: "2027-01-20" };
	// The usual booking: the order and its flight have the same days, with or without the flight naming them.
	assert.deepEqual(orderDays(order, order, { starts: "2027-01-08", ends: "2027-01-18" }), { starts: "2027-01-08", ends: "2027-01-18" });
	assert.deepEqual(orderDays(order, { starts: "", ends: "" }, { starts: "2027-01-12", ends: "2027-01-15" }), { starts: "2027-01-12", ends: "2027-01-15" });
	assert.equal(orderDays(order, order, order), undefined);
	// A flight on a part of its order moves inside it, and the order grows only where the flight leaves it.
	const part = { starts: "2027-01-12", ends: "2027-01-14" };
	assert.equal(orderDays(order, part, { starts: "2027-01-15", ends: "2027-01-17" }), undefined);
	assert.deepEqual(orderDays(order, part, { starts: "2027-01-18", ends: "2027-01-22" }), { starts: "2027-01-10", ends: "2027-01-22" });
	assert.deepEqual(orderDays(order, part, { starts: "2027-01-05", ends: "" }), { starts: "2027-01-05", ends: "" });
	// An order without a last day has room for any.
	assert.equal(orderDays({ starts: "2027-01-10", ends: "" }, part, { starts: "2027-01-18", ends: "2027-03-01" }), undefined);
});
