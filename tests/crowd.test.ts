/** Telling a placement's own readers from a program, by what is usual there and nothing else. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { type Hour, isOdd, judge, LEARNS, learn, lesson, lnChi, lnShare, noSums, tally, WAYS, wayOf } from "../src/flight/crowd.ts";

/** Numbers that look drawn and are the same each time. */
function dice(seed: number) {
	let at = seed;
	return () => {
		at = (at + 0x6d2b79f5) | 0;
		let one = Math.imul(at ^ (at >>> 15), 1 | at);
		one = (one + Math.imul(one ^ (one >>> 7), 61 | one)) ^ one;
		return ((one ^ (one >>> 14)) >>> 0) / 4294967296;
	};
}

const HOST = 16509;
const isHost = (network: number) => network === HOST || network === 14061;
/** How readers' showings go: counted within seconds, half of them seen, a few clicked. */
const READERS = [wayOf(1, true, false), wayOf(1, false, false), wayOf(3, true, false), wayOf(6, true, false), wayOf(6, false, false), wayOf(20, true, false)];
/** What a program does that says each of its showings was clicked. */
const PROGRAM = wayOf(2, true, true);

/** A placement whose readers come from thirty networks, with a night and a day. */
function placement(seed: number, perHour: number) {
	const roll = dice(seed);
	const hourOf = (hour: number, { times = 1, more = [] as { network: number; many: number; way: () => number }[] } = {}): Hour => {
		const crowd: Hour = new Map();
		const put = (network: number, way: number) => {
			const its = crowd.get(network) ?? new Array(WAYS).fill(0);
			its[way]++;
			crowd.set(network, its);
		};
		const many = Math.round(perHour * times * (1 + 0.8 * Math.sin((hour / 24) * 2 * Math.PI)) * (0.7 + 0.6 * roll()));
		for (let at = 0; at < many; at++)
			put(1000 + Math.floor(30 * roll() ** 2), roll() < 0.01 ? wayOf(6, true, true) : READERS[Math.floor(READERS.length * roll())]);
		for (const one of more) for (let at = 0; at < one.many; at++) put(one.network, one.way());
		return crowd;
	};
	return { roll, hourOf, before: Array.from({ length: 2 * LEARNS }, (_, hour) => hourOf(hour)) };
}

test("the two chances are what tables of them say", () => {
	const near = (is: number, should: number) => assert.ok(Math.abs(is - should) < 1e-3 * Math.max(1, Math.abs(should)), `${is} is not ${should}`);
	near(lnChi(3.841, 1), Math.log(0.05));
	near(lnChi(18.307, 10), Math.log(0.05));
	near(lnChi(100, 4), Math.log(51 * Math.exp(-50)));
	// With parts that stray evenly over everything, each number from 0 to 9 is as likely as the others.
	near(lnShare(7, 9, 0.5, 1 / 3), Math.log(0.3));
	assert.ok(lnShare(0, 9, 0.5, 1 / 3) > -1e-6);
});

test("a placement's own readers are left alone, also in the hour a story is read everywhere", () => {
	const { hourOf, before } = placement(1, 40);
	for (let hour = 0; hour < 48; hour++) assert.deepEqual(judge(hourOf(hour), before, isHost), []);
	for (const times of [5, 25, 100]) assert.deepEqual(judge(hourOf(6, { times }), before, isHost), [], `${times} times as many`);
});

test("readers who come from one new place are counted when they do what readers do", () => {
	const { roll, hourOf, before } = placement(2, 40);
	const way = () => READERS[Math.floor(READERS.length * roll())];
	assert.deepEqual(judge(hourOf(12, { more: [{ network: 7777, many: 400, way }] }), before, isHost), []);
});

test("a program is told from the readers beside it, on a host's network and on a reader's own", () => {
	const { hourOf, before } = placement(3, 40);
	for (const network of [HOST, 1000]) {
		const own = hourOf(6);
		const hour = hourOf(6, { more: [{ network, many: 500, way: () => PROGRAM }] });
		const [found, ...others] = judge(hour, before, isHost);
		assert.deepEqual([found.networks, others], [[network], []]);
		const aside = found.aside.get(network) as number[];
		// Nearly all of the program's, and next to nothing of the readers' on that network.
		assert.ok(aside[PROGRAM] > 480, `${aside[PROGRAM]} of 500`);
		const readers = aside.reduce((so, many) => so + many, 0) - aside[PROGRAM];
		assert.ok(readers <= 0.5 * (own.get(network) ?? []).reduce((so, many) => so + many, 0) + 5, `${readers} readers with them`);
	}
});

test("the networks of hosting companies are looked at together", () => {
	const { hourOf, before } = placement(4, 40);
	const way = () => PROGRAM;
	const found = judge(
		hourOf(6, {
			more: [
				{ network: HOST, many: 200, way },
				{ network: 14061, many: 200, way },
			],
		}),
		before,
		isHost,
	);
	const aside = found.flatMap((one) => [...one.aside.values()].flat()).reduce((so, many) => so + many, 0);
	assert.ok(aside > 380, `${aside} of 400`);
});

test("what happened there before is usual, and what never did isn't", () => {
	const { hourOf, before } = placement(5, 40);
	const program = { more: [{ network: HOST, many: 300, way: () => PROGRAM }] };
	assert.equal(judge(hourOf(6, program), before, isHost).length, 1);
	// The operator put some hours like it back.
	const taught = before.map((hour, at) => (at % 24 === 6 ? hourOf(at, program) : hour));
	assert.deepEqual(judge(hourOf(6, program), taught, isHost), []);
});

test("nothing is judged without anything to go by", () => {
	const { hourOf } = placement(6, 40);
	assert.deepEqual(judge(hourOf(6), [], isHost), []);
	assert.deepEqual(judge(new Map(), [hourOf(6)], isHost), []);
	assert.ok(Number.isFinite(learn(tally(noSums(), hourOf(6))).degrees));
});

test("hours that leave the sums leave nothing behind", () => {
	const { hourOf, before } = placement(7, 40);
	const sums = [...before.slice(100), ...before.slice(0, 100)].reduce((so, one) => tally(so, one), noSums());
	for (const one of before.slice(0, 100)) tally(sums, one, -1);
	const [moved, anew] = [learn(sums), learn(before.slice(100).reduce((so, one) => tally(so, one), noSums()))];
	for (const what of ["all", "partStrays", "waysStray", "stranger", "scale", "degrees"] as const)
		assert.ok(Math.abs(moved[what] / anew[what] - 1) < 1e-9, `${what}: ${moved[what]} is not ${anew[what]}`);
	assert.equal(isOdd(hourOf(6), sums, isHost), false);
	assert.equal(isOdd(hourOf(6, { more: [{ network: HOST, many: 300, way: () => PROGRAM }] }), sums, isHost), true);
});

test("a flood from hundreds of networks is told from a crowd of readers as large", () => {
	const { roll, hourOf, before } = placement(8, 40);
	const from = (way: () => number) => ({ more: Array.from({ length: 400 }, (_, at) => ({ network: 5000 + at, many: 3, way })) });
	for (const ways of [[PROGRAM], [wayOf(0, false, false)], [wayOf(1, true, false)]]) {
		const own = hourOf(6);
		const [found, ...others] = judge(
			hourOf(
				6,
				from(() => ways[0]),
			),
			before,
			isHost,
		);
		assert.equal(others.length, 0, "one flood is told once");
		assert.ok(found.networks.length === 0 || found.networks.length > 200, `${found.networks.length} networks`);
		const aside = [...found.aside.values()].flat().reduce((so, many) => so + many, 0);
		assert.ok(aside > 1100 && aside <= 1200 + own.size * 2, `${aside} of 1,200`);
	}
	// Readers who see less than usual, stay longer or click more still each do something else.
	const others = [
		wayOf(1, false, false),
		wayOf(3, false, false),
		wayOf(6, false, false),
		wayOf(6, true, false),
		wayOf(20, false, false),
		wayOf(40, true, true),
	];
	assert.deepEqual(
		judge(
			hourOf(
				6,
				from(() => others[Math.floor(others.length * roll())]),
			),
			before,
			isHost,
		),
		[],
	);
});

test("a flood that nobody noticed doesn't hide the next one", () => {
	const { hourOf, before } = placement(9, 40);
	const flood = () => hourOf(6, { more: Array.from({ length: 400 }, (_, at) => ({ network: 5000 + at, many: 3, way: () => PROGRAM })) });
	const cameIn = (hour: Hour) => [...hour.values()].flat().reduce((so, many) => so + many, 0);
	const most = Math.max(...before.map(cameIn));
	const taught = lesson(flood(), most);
	assert.ok(cameIn(taught) <= 2 * most && cameIn(taught) > 1.8 * most, `${cameIn(taught)}, where the most was ${most}`);
	const found = (after: Hour[]) => judge(flood(), after, isHost).length;
	assert.deepEqual([found(before), found([...before.slice(1), flood()]), found([...before.slice(1), taught])], [1, 0, 1]);
	// An hour as any other teaches all it had, and so does the first there is.
	const usual = hourOf(6);
	assert.equal(lesson(usual, most), usual);
	assert.equal(lesson(usual, 0), usual);
});

test("a program on one network in the hour of a flood is told with it, once", () => {
	const { hourOf, before } = placement(11, 40);
	const program = (network: number, many: number) => ({ network, many, way: () => PROGRAM });
	const hour = hourOf(6, { more: [program(9001, 400), ...Array.from({ length: 400 }, (_, at) => program(5000 + at, 3))] });
	const [flood, ...others] = judge(hour, before, isHost);
	const all = [...hour.values()].flat().reduce((so, many) => so + many, 0);
	assert.deepEqual([flood.networks, flood.came, others], [[], all, []]);
	assert.ok((flood.aside.get(9001) ?? []).reduce((so, many) => so + many, 0) >= 390, "the one network's are in it too");
	assert.ok(flood.usual < 200, `${flood.usual} are usual`);
});
