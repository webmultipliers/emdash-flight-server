/** How the screens look: that EmDash's blocks can still be dressed, and that the lists stay short and readable. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { dressed } from "../scripts/look.mjs";
import { chart, counts, lines, open, table, timing } from "../src/flight/screens/shared.ts";

test("the installed EmDash's blocks can be given Flight's look", () => {
	const require = createRequire(createRequire(import.meta.url).resolve("emdash"));
	const code = dressed(readFileSync(join(dirname(require.resolve("@emdash-cms/blocks")), "index.js"), "utf8"));
	assert.ok(code, "EmDash's blocks are written differently now: see scripts/look.mjs");
	for (const mark of [
		"flight-screen",
		'"data-block"',
		'"data-name"',
		'"data-format"',
		'"data-label"',
		'"data-value"',
		'"data-style"',
		"flightLines(",
		"flight-more",
		"aria-level",
	])
		assert.ok(code.includes(mark), mark);
	assert.equal(dressed("function BlockRenderer() {}"), null);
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
	assert.deepEqual(chart([{ day: "2027-01-01", served: 5, seen: 3 }]), []);
	const drawn = chart([
		{ day: "2027-01-02", served: 6, seen: 4 },
		{ day: "2027-01-01", served: 5, seen: 3 },
	])[1] as unknown as { config: { series: { data: [number, number][] }[] } };
	assert.deepEqual(
		drawn.config.series.map((one) => one.data.map(([, value]) => value)),
		[
			[5, 6],
			[3, 4],
		],
	);
});

test("a cell says the main thing first, and what explains it below", () => {
	assert.equal(lines("Sidebar", "", undefined, "Phone only"), "Sidebar\nPhone only");
	assert.deepEqual(counts({ served: 1200, seen: 600, clicks: 0 }, "12% of 10,000"), { served: "1,200\n12% of 10,000", seen: "600\n50%", clicks: "0" });
	const { label } = open("flights", 3, "#3 Acme", "Order #2") as { label: string };
	assert.equal(label, "#3 Acme\nOrder #2");
});

test("days say how long is left, and their year only where it is another one", () => {
	const on = (starts: string, ends: string) => timing(starts, ends, "2027-03-10").replaceAll("\u00a0", " ");
	assert.equal(on("2027-03-01", "2027-03-11"), "Mar 1 to Mar 11\n1 day left");
	assert.equal(on("2027-03-01", "2027-03-10"), "Mar 1 to Mar 10\nEnds today");
	assert.equal(on("2027-03-01", "2027-03-07"), "Mar 1 to Mar 7\nEnded 3 days ago");
	assert.equal(on("2027-03-14", "2028-01-02"), "Mar 14 to Jan 2, 2028\nStarts in 4 days");
	assert.match(on("2027-03-01", ""), /\nNo end$/);
});
