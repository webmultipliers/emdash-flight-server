/** How the screens look: that they are drawn with the installed EmDash's own parts, and that the lists stay short and readable. */

import assert from "node:assert/strict";
import { existsSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";

import { nextSort, partOf, placeOf, readChosen, shownOf, sortRows, toneOf, wordsOf } from "../src/admin/table.ts";
import { adminPages, PAGES } from "../src/flight/places.ts";
import { chart, counts, open, progress, table, timing } from "../src/flight/screens/shared.ts";

test("the admin's table is made of the same Kumo as the installed EmDash", () => {
	const mine = createRequire(import.meta.url);
	const theirs = createRequire(createRequire(mine.resolve("emdash")).resolve("@emdash-cms/admin"));
	// Two copies would each keep their own menus and messages.
	const from = (its: NodeJS.Require, name: string) =>
		(its.resolve.paths(name) ?? []).map((path) => join(path, name)).flatMap((path) => (existsSync(path) ? [realpathSync(path)] : []))[0];
	for (const name of ["@cloudflare/kumo", "react"]) {
		assert.ok(from(mine, name), name);
		assert.equal(from(mine, name), from(theirs, name), `${name}: use EmDash's version in package.json`);
	}
});

test("each page in the menu has its address in the admin", () => {
	assert.deepEqual(
		adminPages().map((one) => one.path),
		PAGES.map((one) => `/${one.view}`),
	);
});

test("a list leaves out a column nothing is in, and a long name is cut", () => {
	const columns = [
		{ key: "open", label: "Name" },
		{ key: "goal", label: "Goal" },
		{ key: "seen", label: "Seen" },
	];
	const labels = (rows: Record<string, unknown>[]) => (table(columns, rows, "None.") as { columns: { label: string }[] }).columns.map((one) => one.label);
	assert.deepEqual(labels([{ open: "a", goal: "", seen: 0 }]), ["Name", "Seen"]);
	assert.deepEqual(labels([]), ["Name", "Goal", "Seen"]);
	const { label } = open("orders", 7, "#7 ".concat("word ".repeat(40))) as { label: string };
	assert.match(label, /^#7 word .*wo…$/);
	assert.ok(label.length < 60);
});

test("a chart needs two days, and has them in order", () => {
	assert.deepEqual(chart([{ day: "2027-01-01", served: 5, seen: 3, clicks: 1 }]), []);
	const drawn = chart([
		{ day: "2027-01-02", served: 6, seen: 4, clicks: 1 },
		{ day: "2027-01-01", served: 5, seen: 3, clicks: 1 },
	])[1] as unknown as { config: { series: { data: [number, number][] }[] } };
	assert.deepEqual(
		drawn.config.series.map((one) => one.data.map(([, value]) => value)),
		[
			[5, 6],
			[3, 4],
		],
	);
});

test("a row has one fact in a cell, and sorts by the days and not their words", () => {
	assert.deepEqual(counts({ served: 1200, seen: 600, clicks: 0 }), { served: 1200, seen: 600, seen_rate: "50%", clicks: 0, click_rate: "0%" });
	assert.deepEqual(counts({ served: 0, seen: 0, clicks: 0 }), { served: 0, seen: 0, seen_rate: "", clicks: 0, click_rate: "" });
	assert.deepEqual(timing("2027-03-14", "2028-01-02", "2027-03-10").by, { dates: "2027-03-14", left: "2028-01-02" });
	assert.equal(progress({ starts: "2027-03-01", ends: "2027-03-10", goal: 1000, served: 125 }, "2027-03-05"), "12% of its goal");
	assert.equal(progress({ starts: "2027-03-01", ends: "2027-03-10" }, "2027-03-05"), "50% of its days");
	assert.equal(progress({ starts: "2027-03-01", ends: "2027-03-10" }, "2027-04-05"), "100% of its days");
	assert.equal(progress({ starts: "2027-03-01", ends: "" }, "2027-03-05"), "No end");
	assert.equal(progress({ starts: "2027-03-06", ends: "" }, "2027-03-05"), "Not started");
});

test("days say how long is left, and their year only where it is another one", () => {
	const on = (starts: string, ends: string) => {
		const { dates, left } = timing(starts, ends, "2027-03-10");
		return [dates.replaceAll("\u00a0", " "), left];
	};
	assert.deepEqual(on("2027-03-01", "2027-03-11"), ["Mar 1 to Mar 11", "1 day left"]);
	assert.deepEqual(on("2027-03-01", "2027-03-10"), ["Mar 1 to Mar 10", "Ends today"]);
	assert.deepEqual(on("2027-03-01", "2027-03-07"), ["Mar 1 to Mar 7", "Ended 3 days ago"]);
	assert.deepEqual(on("2027-03-14", "2028-01-02"), ["Mar 14 to Jan 2, 2028", "Starts in 4 days"]);
	assert.deepEqual(on("2027-03-01", ""), ["From Mar 1", "No end"]);
});

test("columns show as the list has them, but for those someone chose themselves", () => {
	const columns = [
		{ key: "open", label: "Name", off: true as const },
		{ key: "served", label: "Served", format: "number" as const },
		{ key: "seen", label: "Seen", off: true as const },
	];
	const keys = (stored: string | null) => shownOf(columns, readChosen(stored)).map((one) => one.key);
	assert.deepEqual(keys(null), ["open", "served"]);
	assert.deepEqual(keys('{"seen":true,"served":false,"open":false}'), ["open", "seen"]);
	for (const broken of ["{", "null", '"x"', '{"seen":1}']) assert.deepEqual(keys(broken), ["open", "served"], broken);
});

test("rows sort by what they mean, with the empty ones last", () => {
	const rows = [
		{ open: { label: "#2 beta" }, amount: "$9.00", by: { amount: 900 }, served: 10, rate: "1.2%" },
		{ open: { label: "#1 Gamma" }, amount: "$1,000.00", by: { amount: 100000 }, served: 9, rate: "" },
		{ open: { label: "#10 Alpha" }, amount: "", by: { amount: 0 }, served: 1200, rate: "1.12%" },
	];
	const order = (sort: string) => sortRows(rows, sort).map((one) => wordsOf(one.open).replace(/ .*/, ""));
	assert.deepEqual(order("open"), ["#10", "#2", "#1"]);
	assert.deepEqual(order("-amount"), ["#1", "#2", "#10"]);
	assert.deepEqual(order("-served"), ["#10", "#2", "#1"]);
	assert.deepEqual(
		[order("rate"), order("-rate")],
		[
			["#10", "#2", "#1"],
			["#2", "#10", "#1"],
		],
	);
	assert.deepEqual(order(""), ["#2", "#1", "#10"]);
	assert.deepEqual(
		["", "-served", "served"].map((sort) => nextSort(sort, { key: "served", label: "", format: "number" })),
		["-served", "served", ""],
	);
	assert.deepEqual(
		["", "open", "-open"].map((sort) => nextSort(sort, { key: "open", label: "" })),
		["open", "-open", ""],
	);
	assert.deepEqual([partOf("42% of its days"), partOf("130% of its goal"), partOf("No end")], [42, 100, null]);
	assert.deepEqual(["Live", "Overdue", "Ended"].map(toneOf), ["success", "error", "secondary"]);
	assert.deepEqual(["Works", "Check its code", "Not loaded yet", "Shows to 50% of readers"].map(toneOf), ["success", "warning", "secondary", "success"]);
});

test("a change to a list goes to its first page and keeps the rest", () => {
	const list = {
		view: "flights" as const,
		page: 3,
		size: 50,
		total: 200,
		search: "acme",
		show: "live",
		sort: "-served",
		sorts: ["served"],
		site: 2,
		shows: [],
		sites: [],
		tag: "",
		tags: [],
	};
	assert.deepEqual(placeOf(list, { sort: "" }), { view: "flights", given: { search: "acme", show: "live", site: "2" } });
	assert.deepEqual(placeOf(list, { page: 4 }).given, { search: "acme", show: "live", sort: "-served", site: "2", page: "4" });
});
