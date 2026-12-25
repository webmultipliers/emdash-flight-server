/** The playground: its made-up week is decided as a server decides it, and its page can ask nobody for anything. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { auditOf, countDay, decided, FIRST, PACKAGES, PAGES, priceOf, type Reader, readersOf, STARTS, storyOf, YOU } from "../playground/story.ts";
import { kindsOn, PLACES } from "../playground/kinds.ts";
import { KINDS_OF_AD } from "../src/flight/formats.ts";
import { isAlone, isBeside, isEmail, places } from "../src/flight/positions.ts";
import { creativeProblems } from "../src/flight/creative.ts";
import { inspect } from "../src/flight/inspect.ts";
import { ready } from "../src/flight/schema.ts";
import { weakSpots } from "../src/flight/spots.ts";
import { add, d1, everything } from "./helpers.ts";

const BOOKINGS = PACKAGES.flatMap((_, pack) => STARTS.map((starts) => ({ ...FIRST, pack, starts })));

test("a server with the playground's records gives every reader the same chances, for the same reasons", async () => {
	const story = storyOf(FIRST);
	const db = d1(new DatabaseSync(":memory:"));
	await ready(db);
	const site = String(await add(db, "sites", { name: "The Daily Loaf", key: "loaf", domains: "loaf.example", time_zone: "UTC" }));
	const placement = String(await add(db, "placements", { site_id: site, name: "In the article", key: "article", selector: "" }));
	const ours = new Map<number, number>();
	for (const { id, name, ads } of story.sponsors) {
		const sponsor = String(await add(db, "sponsors", { name, website: "https://example.com/" }));
		const made: number[] = [];
		for (const { words } of ads) made.push(await add(db, "creatives", { sponsor_id: sponsor, ...words, url: "https://example.com/" }));
		const { kind, status, starts, ends } = story.orders[id - 1];
		const order = String(await add(db, "orders", { sponsor_id: sponsor, kind, status, payment: "", starts, ends, amount: "", currency: "usd" }));
		const { tier, voice, share, pages, hours } = story.flights[id - 1];
		const values = { order_id: order, creative_id: String(made[0]), placement_id: placement, tier, voice, share, pages, starts, ends };
		ours.set(id, await add(db, "flights", { ...values, ...(hours ? { hours } : {}) }));
	}
	const all = await everything(db);
	for (const page of Object.keys(PAGES) as (keyof typeof PAGES)[])
		for (const hour of [3, 7, 12, 18, 19]) {
			const reader: Reader = { minute: hour * 60, page, device: "phone", draw: 0, turn: 0, sees: true, presses: false };
			const here = decided(story, reader, story.days[0]);
			const now = Date.parse(`${story.days[0]}T${String(hour).padStart(2, "0")}:00:00Z`) / 1000;
			const there = await inspect(db, all, { placement, targeting: PAGES[page].key, device: "phone" }, now);
			for (const [id, flight] of ours) {
				const found = there?.flights.find((one) => one.id === flight);
				assert.equal(found?.chance, here.chances.get(id) ?? 0, `${page} at ${hour}: chance of ${id}`);
				assert.equal(found?.reason, here.reasons.get(id) ?? null, `${page} at ${hour}: reason of ${id}`);
			}
		}
});

test("whatever is booked, every reader gets an ad, and the week comes out as it was sold", () => {
	for (const booking of BOOKINGS) {
		const story = storyOf(booking);
		const week = story.days.map((day) => countDay(story, day));
		for (const { served } of week)
			assert.equal(
				[...served.values()].reduce((sum, one) => sum + one, 0),
				1000,
			);
		const audit = auditOf(story, week);
		assert.equal(audit.verdict, "as");
		assert.ok(Math.abs((audit.got ?? 0) - PACKAGES[booking.pack].voice / 100) < 0.02, `${audit.got}`);
		assert.ok(week.every((one) => (one.served.get(YOU) ?? 0) >= one.seen && one.seen >= one.clicks));
	}
});

test("the price is the server's: less for asking early, and only then", () => {
	assert.deepEqual(
		BOOKINGS.map((one) => priceOf(one).total),
		[7000, 6300, 15000, 13500, 22000, 19800],
	);
});

test("the same day has the same readers each time, from morning to night", () => {
	const readers = readersOf(STARTS[0]);
	assert.deepEqual(readers, readersOf(STARTS[0]));
	assert.notDeepEqual(readers, readersOf(STARTS[1]));
	assert.ok(readers.every((one, index) => one.minute < 1440 && (index === 0 || one.minute >= readers[index - 1].minute)));
});

test("no ad on it has a problem or a weak spot", () => {
	for (const { ads } of storyOf(FIRST).sponsors)
		for (const { words } of ads) {
			const ad = { format: "text", title: "", ...words, url: "https://example.com/", img: "", img_width: 0, img_height: 0, alt: "", icon: "" };
			assert.deepEqual([...creativeProblems(ad), ...weakSpots(ad).spots], []);
		}
});

test("every kind of ad and every place without a slot can be seen, each with an ad that would run", () => {
	const kinds = kindsOn("2027-03-01");
	for (const key of Object.keys(KINDS_OF_AD))
		assert.ok(
			kinds.some((one) => one.key === key && one.good !== ""),
			key,
		);
	for (const { name, ad } of kinds) assert.deepEqual(creativeProblems(ad), [], name);
	// An email is no place on a page.
	for (const position of Object.keys(places("")).filter((one) => isAlone(one) && !isEmail(one)))
		assert.ok(
			PLACES.some((one) => one.position === position),
			position,
		);
	for (const { position, kind } of PLACES) {
		assert.ok(isAlone(position) || isBeside(position), position);
		assert.ok(
			kinds.some(({ key }) => key === kind),
			kind,
		);
	}
});

for (const name of ["index", "gallery"])
	test(`the page ${name} may load only its own files, and says that it is made up`, () => {
		const page = readFileSync(new URL(`../playground/${name}.html`, import.meta.url), "utf8");
		const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(page)?.[1] ?? "";
		for (const rule of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "img-src data:"]) assert.ok(policy.includes(rule), rule);
		assert.doesNotMatch(policy, /https?:|\*/);
		for (const [, address] of page.matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)) assert.match(address, /^(?:\.\/|data:)/);
		assert.match(page, /Everything here is made up/);
	});
