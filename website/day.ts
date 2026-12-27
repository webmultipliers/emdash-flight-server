/**
 * The day on the home page: a thousand made-up readers, and which ad each one
 * saw. The server's own rules decided it as this website was built, from the
 * same records as the playground's, so nothing on the page is drawn by hand.
 */

import { saySold, sayGot, VERDICTS } from "../src/flight/audit.ts";
import type { Reason } from "../src/flight/engine.ts";
import { priceIn } from "../src/flight/orders.ts";
import { percent } from "../src/flight/report.ts";
import { WHY } from "../src/flight/screens/test.ts";
import { auditOf, countDay, decided, FIRST, PACKAGES, PAGES, priceOf, READERS, readersOf, storyOf, YOU } from "../playground/story.ts";

const story = storyOf(FIRST);
const [day] = story.days;
export const NAMES = story.sponsors.map(({ name }) => name);
/** The ads, by the number a reader's square has. */
const ads = story.sponsors.flatMap(({ ads }) => ads);
/** Every split of the chances there was, in words: most readers share one with many others. */
const splits: { part: string; why: string }[][] = [];
const known = new Map<string, number>();

/** For each reader: whose ad, which one, the minute, the page, the device and the split. As few characters as it takes. */
const readers = readersOf(day).map((reader) => {
	const { winner, creative, chances, reasons } = decided(story, reader, day);
	const split = story.sponsors.map(({ id }) => ({
		part: percent(chances.get(id) ?? 0, 1) || "0%",
		why: chances.get(id) ? "" : WHY[reasons.get(id) as Reason],
	}));
	const key = JSON.stringify(split);
	if (!known.has(key)) known.set(key, splits.push(split) - 1);
	return [
		winner,
		ads.findIndex((one) => one.creative === creative),
		reader.minute,
		reader.page === "recipes" ? 0 : 1,
		reader.device === "phone" ? 0 : 1,
		known.get(key) as number,
	];
});

/** The sponsors in the order of the squares, by how much they bought. */
export const ORDER = [2, 1, 3, 4, 5];
/** What the page's script gets. */
export const DAY = {
	readers,
	splits,
	order: ORDER,
	names: NAMES,
	ads: ads.map(({ words }) => words),
	pages: Object.values(PAGES).map(({ title, says }) => ({ title, says })),
};

/** How many of the thousand opened a recipe. */
const RECIPES = readers.filter(([, , , page]) => page === 0).length;
/** What each bought, and what they got of it. Someone who bought a part of some pages got a part of those. */
const everyone = story.sponsors.map(({ id, name }, at) => {
	const mine = readers.filter(([winner]) => winner === id).length;
	const recipes = story.flights[at].pages !== "";
	const of = recipes ? RECIPES : READERS;
	return {
		id,
		name,
		mine,
		bought: ["25% of all views", "40% of all views", "20% of the views on recipe pages", "What is left, 7:00 to 19:00", "Nothing: the website’s own ad"][at],
		got: recipes ? `${percent(mine, of)} of the ${of} on recipe pages` : `${percent(mine, of)} of all views`,
	};
});
export const rows = ORDER.map((id) => everyone[id - 1]);
/** One reader as the page says it before its script runs: what they saw, and what each sponsor's chance was. */
export function reader(number: number) {
	const [winner, ad, minute, page, device, split] = readers[number - 1];
	return {
		winner,
		sponsor: NAMES[winner - 1],
		words: ads[ad].words,
		title: Object.values(PAGES)[page].title,
		when: `at ${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}, on a ${device ? "computer" : "phone"}`,
		part: splits[split][winner - 1].part,
		chances: ORDER.map((id) => ({ id, name: NAMES[id - 1], ...splits[split][id - 1] })),
	};
}

const price = priceOf(FIRST);
/** The visitor's booking, as the page for sponsors says it. */
export const booking = {
	packs: PACKAGES.map(({ name, voice, price: { amount, currency } }, at) => ({
		name,
		voice,
		price: priceIn(amount ?? 0, currency),
		chosen: at === FIRST.pack,
	})),
	total: priceIn(price.total, price.currency),
	words: FIRST.words,
};

const week = story.days.map((one) => countDay(story, one));
const audit = auditOf(story, week);
const all = (of: (one: (typeof week)[number]) => number) => week.reduce((sum, one) => sum + of(one), 0);
/** What came of it, as the server's own check of a booking says it. */
export const result = {
	verdict: VERDICTS[audit.verdict],
	sold: saySold(audit),
	got: sayGot(audit),
	asked: audit.asked.toLocaleString("en-US"),
	served: audit.served.toLocaleString("en-US"),
	seen: all((one) => one.seen).toLocaleString("en-US"),
	clicks: all((one) => one.clicks).toLocaleString("en-US"),
	days: week.map((one) => ({
		day: new Date(`${one.day}T00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
		served: one.served.get(YOU) ?? 0,
		seen: one.seen,
	})),
};
