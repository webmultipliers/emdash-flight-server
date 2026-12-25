/** The draw of an email's ad: always the same for one reader, as often as the split says, and moving as few readers as can be. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { type Candidate, type Part, partsOf, scramble, settle } from "../src/flight/engine.ts";

const VISIT = { keys: [], device: "", sizes: ["600x100"] };
const flight = (id: number, tier: string, voice: number, more: Partial<Candidate> = {}): Candidate => ({
	id,
	order: id,
	creative: id * 10,
	tier,
	voice,
	share: 1,
	starts: "",
	ends: "",
	rules: { pages: [], except: [], devices: [], size: "" } as unknown as Candidate["rules"],
	spent: null,
	problems: [],
	...more,
});
const A = flight(1, "paid", 50);
const B = flight(2, "paid", 30);
const HOUSE = flight(3, "house", 0);
const READERS = 50_000;
/** Seeds as a keyed hash gives them: nothing alike in two that follow each other. */
const seeds = Array.from({ length: READERS }, (_, reader) => Math.floor(scramble(reader, { flight: 7, creative: 7 }, 7) * 0x1_0000_0000));
const key = (one: Part | null) => (one ? `${one.flight}:${one.creative}` : "");
const drawAll = (start: Part[], now: Part[]) => seeds.map((seed) => key(settle(start, now, seed)));
const partOf = (drawn: string[], which: string) => drawn.filter((one) => one === which).length / drawn.length;
const moved = (before: string[], after: string[]) => before.filter((one, reader) => one !== after[reader]).length / before.length;
const near = (got: number, wanted: number, by = 0.01) => assert.ok(Math.abs(got - wanted) < by, `${got} is not near ${wanted}`);

test("a flight's part is split between its ads by their turns", () => {
	const two = flight(1, "paid", 50, {
		ads: [
			{ creative: 10, turns: 3, size: "", problems: [] },
			{ creative: 11, turns: 1, size: "", problems: [] },
			{ creative: 12, turns: 1, size: "", problems: ["Broken."] },
		],
	});
	assert.deepEqual(partsOf([two, HOUSE], "2027-01-10", VISIT), [
		{ flight: 1, creative: 10, part: 0.375 },
		{ flight: 1, creative: 11, part: 0.125 },
		{ flight: 3, creative: 30, part: 0.5 },
	]);
	assert.deepEqual(partsOf([], "2027-01-10", VISIT), []);
});

test("a reader always gets the same ad, and each ad its part of the readers", () => {
	const split = partsOf([A, B, HOUSE], "2027-01-10", VISIT);
	const first = drawAll(split, split);
	assert.deepEqual(first, drawAll(split, split));
	near(partOf(first, "1:10"), 0.5);
	near(partOf(first, "2:20"), 0.3);
	near(partOf(first, "3:30"), 0.2);
	assert.equal(settle([], [], 1), null);
});

test("when an ad ends, only its readers get another, and each ad that is left its part", () => {
	const start = partsOf([A, B, HOUSE], "2027-01-10", VISIT);
	const before = drawAll(start, start);
	for (const [gone, part] of [
		[A, 0.5],
		[B, 0.3],
	] as const) {
		const now = partsOf(
			[A, B, HOUSE].filter((one) => one !== gone),
			"2027-01-10",
			VISIT,
		);
		const after = drawAll(start, now);
		near(moved(before, after), part);
		// Nobody who had an ad that stays got another.
		for (const [reader, had] of before.entries()) if (had !== key({ flight: gone.id, creative: gone.creative, part: 0 })) assert.equal(after[reader], had);
		for (const one of now) near(partOf(after, key(one)), one.part);
	}
});

test("when an ad comes, only as many readers as it needs get it", () => {
	const start = partsOf([A, B, HOUSE], "2027-01-10", VISIT);
	const now = partsOf([A, B, flight(4, "paid", 20), HOUSE], "2027-01-10", VISIT);
	const [before, after] = [drawAll(start, start), drawAll(start, now)];
	// The house had 20% and has nothing: those readers are all who change.
	near(moved(before, after), 0.2);
	for (const one of now) near(partOf(after, key(one)), one.part);
	assert.equal(partOf(after, "3:30"), 0);
});

test("when the split goes back to what it was, so does every reader", () => {
	const start = partsOf([A, B, HOUSE], "2027-01-10", VISIT);
	const between = partsOf([B, HOUSE], "2027-01-10", VISIT);
	assert.notDeepEqual(drawAll(start, between), drawAll(start, start));
	assert.deepEqual(drawAll(start, partsOf([A, B, HOUSE], "2027-01-10", VISIT)), drawAll(start, start));
});

test("an email first opened when nothing ran gets what runs now", () => {
	const now = partsOf([A, HOUSE], "2027-01-10", VISIT);
	const drawn = drawAll([], now);
	near(partOf(drawn, "1:10"), 0.5);
	assert.equal(settle(now, [], 5), null);
});
