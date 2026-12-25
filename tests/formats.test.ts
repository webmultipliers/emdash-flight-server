/**
 * Every kind of ad against the one list of what a kind is (formats.ts): its
 * words, what it needs so that everyone can use it, and the most it may cost. tests/workerd.test.ts writes each
 * down in Cloudflare's own database and counts the rows.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { shownAd, wordsOf } from "../src/flight/approvals.ts";
import { type Ad, creativeProblems, isSized, saying, served, slotSize } from "../src/flight/creative.ts";
import { costTable, exampleOf, type Format, formatOf, KINDS_OF_AD } from "../src/flight/formats.ts";
import { weakSpots } from "../src/flight/spots.ts";
import { longest } from "./helpers.ts";

const kinds = Object.entries(KINDS_OF_AD as Record<string, Format>);

test("the kinds there were before the list are what they were, letter by letter", () => {
	const before = JSON.parse(readFileSync(new URL("./fixtures/formats.json", import.meta.url), "utf8")) as Record<string, { ad: Ad }>;
	for (const [name, { ad, ...was }] of Object.entries(before)) {
		const is = {
			...{ served: JSON.stringify(served(ad)), sized: JSON.stringify(served(ad, "300x250")), problems: creativeProblems(ad), saying: saying(ad) },
			...{ slot: slotSize(ad, ["300x250"]), isSized: isSized(ad), shown: shownAd(ad), words: wordsOf(ad), spots: weakSpots(ad) },
		};
		assert.deepEqual(is, was, name);
	}
});

/** What is wrong with a kind itself. Everything a new one has to have is asked here. */
function lacking(format: Format): string[] {
	const wrong: string[] = [];
	if (format.picture !== "none" && !Object.keys(format.access ?? {}).length) wrong.push("it has a picture that nothing has to describe");
	if (!format.keyboard) wrong.push("nobody said where the keyboard goes");
	if (format.dark !== true && !format.dark) wrong.push("nobody said how it looks on a dark page");
	if (!format.most?.requests || !format.most.rows || !format.most.bytes) wrong.push("nobody said what it costs");
	return wrong;
}

for (const [name, format] of kinds)
	test(`${format.name}: whole, and usable by everyone`, () => {
		const ad = exampleOf(name);
		assert.deepEqual(lacking(format), []);
		assert.deepEqual(creativeProblems(ad), []);
		for (const [field, says] of Object.entries(format.access)) assert.ok(creativeProblems({ ...ad, [field]: "" }).includes(says), field);
		for (const [field, need] of Object.entries(format.words)) assert.equal(creativeProblems({ ...ad, [field]: "" }).length, need === "must" ? 1 : 0, field);
		assert.notEqual(saying(ad), "", "a report can name it");
		for (const field of Object.keys(served(ad))) assert.ok([...format.fields, "size", "dark"].includes(field), `${field} isn’t told to websites`);
		assert.equal("dark" in served({ ...ad, dark: "x" }), format.dark === true);
	});

test("a kind that lacks a part is found", () => {
	assert.equal(lacking({ ...formatOf("banner"), access: {}, keyboard: "", dark: "", most: { requests: 1, rows: 0, bytes: 1 } }).length, 4);
});

test("the answer about an ad is never longer than its kind may be, with every word as long as it can be", () => {
	for (const [name, { most }] of kinds) {
		const answer = JSON.stringify({
			token: "0".repeat(90),
			format: name,
			sponsor: "0".repeat(16),
			fields: served(longest(name), "", { day: "2027-01-05", left: 86400 }),
		});
		const bytes = new TextEncoder().encode(answer).length;
		assert.ok(bytes <= most.bytes, `${name}: ${bytes} bytes, and ${most.bytes} is the most`);
	}
});

test("the script draws every kind", () => {
	const script = readFileSync(new URL("../src/flight/client/flight.js", import.meta.url), "utf8");
	const more = readFileSync(new URL("../src/flight/client/kinds.js", import.meta.url), "utf8");
	const drawn = `${/const DRAWN = \{([^}]*)\}/.exec(script)?.[1]} ${/currentScript\.kinds = \{([^}]*)\}/.exec(more)?.[1]}`;
	for (const [name] of kinds) assert.match(drawn, new RegExp(`\\b${name}\\b`), name);
});

test("docs/costs.md has the cost of each kind, as the list says it", () => {
	const costs = readFileSync(new URL("../docs/costs.md", import.meta.url), "utf8");
	assert.ok(costs.includes(costTable()), `Put this table in docs/costs.md:\n\n${costTable()}`);
});
