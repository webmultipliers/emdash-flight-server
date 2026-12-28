/** The playground: its made-up week is decided as a server decides it, and its page can ask nobody for anything. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { auditOf, countDay, decided, FIRST, PACKAGES, PAGES, priceOf, type Reader, readersOf, STARTS, storyOf, YOU } from "../playground/story.ts";
import { auditsOf, daysOf, FROM, HARD, happened, SPOTS, toldOf, verdictOf } from "../playground/hard.ts";
import { kindsOn, PLACES } from "../playground/kinds.ts";
import { decide } from "../src/flight/decide.ts";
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
	test(`the page ${name} may load only its own files, and the script that counts visits`, () => {
		const page = readFileSync(new URL(`../playground/${name}.html`, import.meta.url), "utf8");
		const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(page)?.[1] ?? "";
		for (const rule of ["default-src 'none'", "connect-src https://cdn.usefathom.com;", "form-action 'none'", "img-src data: https://cdn.usefathom.com;"])
			assert.ok(policy.includes(rule), rule);
		assert.doesNotMatch(policy.replaceAll("https://cdn.usefathom.com", ""), /https?:|\*/);
		// The canonical address only names the page. A browser never loads it.
		const loads = page.replace(/<link rel="canonical"[^>]*>/, "").replace('src="https://cdn.usefathom.com/script.js"', "");
		for (const [, address] of loads.matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)) assert.match(address, /^(?:\.\/|data:)/);
	});

const hardOf = (key: string) => HARD.find((one) => one.key === key) as (typeof HARD)[number];

test("a server with a harder day's records shows every reader's page the same ads, drawn with the same numbers", async () => {
	for (const hard of [hardOf("rivals"), hardOf("whole")]) {
		const db = d1(new DatabaseSync(":memory:"));
		await ready(db);
		const site = String(await add(db, "sites", { name: "The Daily Loaf", key: "loaf", domains: "loaf.example", time_zone: "UTC" }));
		const placements = new Map<string, string>();
		// The article was there first, as its number says.
		for (const spot of [...hard.spots].sort((one, other) => SPOTS[one].id - SPOTS[other].id))
			placements.set(
				spot,
				String(await add(db, "placements", { site_id: site, name: SPOTS[spot].name, key: spot, selector: "", fill_1: "house", fill_2: "", fill_3: "" })),
			);
		const sponsors = new Map<number, string>();
		const orders = new Map<string, string>();
		for (const one of hard.booked) {
			if (!sponsors.has(one.sponsor))
				sponsors.set(one.sponsor, String(await add(db, "sponsors", { name: one.name, website: "https://example.com/", categories: one.category ?? "" })));
			const sponsor = sponsors.get(one.sponsor) as string;
			const ad = String(await add(db, "creatives", { sponsor_id: sponsor, ...one.words, url: "https://example.com/" }));
			const house = one.sponsor === 9;
			const key = one.whole ? `whole ${one.sponsor}` : `${one.id}`;
			if (!orders.has(key)) {
				const values = {
					sponsor_id: sponsor,
					kind: house ? "house" : "paid",
					status: "authorized",
					payment: "",
					starts: FROM,
					ends: FROM,
					amount: "",
					currency: "usd",
				};
				orders.set(key, String(await add(db, "orders", { ...values, ...(one.whole && { whole: true }) })));
			}
			const flight = { order_id: orders.get(key) as string, creative_id: ad, placement_id: placements.get(one.spot) as string, tier: house ? "house" : "paid" };
			await add(db, "flights", { ...flight, voice: one.voice, share: 1, starts: FROM, ends: FROM });
		}
		const [{ seen }] = daysOf(hard);
		const told = [...seen.filter((one) => happened(hard, one)).slice(0, 25), ...seen.filter((one) => !happened(hard, one)).slice(0, 25)];
		assert.equal(told.length, 50);
		for (const { reader, spots } of told) {
			const draws = spots.map((one) => one.draw);
			const body = { v: 1, site: "loaf", placements: hard.spots.map((id) => ({ id })), targeting: PAGES[reader.page].key };
			const now = Date.parse(`${FROM}T00:00:00Z`) / 1000 + reader.minute * 60;
			const answer = await decide(
				db,
				body,
				"https://loaf.example",
				now,
				() => {},
				() => draws.shift() ?? 0,
			);
			const there = (answer?.placements as { fields?: { sponsored?: string } }[]).map((one) => one.fields?.sponsored);
			const here = hard.spots.map((spot) => hard.booked.find((one) => one.id === spots.find((each) => each.spot === spot)?.winner)?.name);
			assert.deepEqual(there, here, `${hard.key}, at ${reader.minute}`);
		}
	}
});

test("each harder day comes out as its rule says, and the audit names that rule", () => {
	const says = (key: string) => {
		const hard = hardOf(key);
		const days = daysOf(hard);
		return { hard, days, audits: auditsOf(hard, days), served: (id: number) => days.reduce((sum, one) => sum + (one.served.get(id) ?? 0), 0) };
	};
	// Two competitors are on no page together, and the one that chooses second pays for it.
	const rivals = says("rivals");
	assert.ok(rivals.days[0].seen.every(({ spots }) => !(spots.some((one) => one.winner === 1) && spots.some((one) => one.winner === 3))));
	assert.ok(Math.abs(rivals.served(1) - 400) < 30 && Math.abs(rivals.served(3) - 120) < 30);
	assert.equal(rivals.audits[0].verdict, "less");
	assert.match(verdictOf(rivals.audits[0]).website, /Rye & Sons/);
	assert.doesNotMatch(verdictOf(rivals.audits[0]).sponsor, /Rye/);
	// A whole page has every spot or none, for its share of the readers.
	const whole = says("whole");
	assert.ok(whole.days[0].seen.every(({ spots }) => spots.some((one) => one.winner === 1) === spots.some((one) => one.winner === 2)));
	assert.equal(whole.served(1), whole.served(2));
	assert.ok(Math.abs(whole.served(1) - 250) < 30);
	assert.deepEqual(
		whole.audits.map((one) => one.verdict),
		["as", "as"],
	);
	// A goal is spread over its days, and reached exactly.
	const goal = says("goal");
	assert.deepEqual(
		goal.days.map((one) => one.served.get(1)),
		Array(7).fill(200),
	);
	assert.match(verdictOf(goal.audits[0]).website, /goal/);
	// An ad with another company's code shows only to readers who agreed.
	const consent = says("consent");
	const [{ seen }] = consent.days;
	assert.ok(seen.every(({ asked, spots }) => spots[0].winner !== 1 || (asked.said === "any" && !asked.gpc)));
	assert.ok(consent.served(1) > 100 && consent.served(1) < 250);
	assert.match(verdictOf(consent.audits[0]).website, /agree/);
	for (const { hard, days } of [rivals, whole, goal, consent]) {
		assert.ok(days.every((one) => one.seen.every(({ spots }) => spots.every(({ winner }) => winner !== 0))));
		assert.match(toldOf(hard, days), /\d/);
		assert.ok(days[0].seen.some((one) => happened(hard, one)) && days[0].seen.some((one) => !happened(hard, one)));
	}
});
