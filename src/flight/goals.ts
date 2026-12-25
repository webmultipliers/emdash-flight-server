/**
 * What an operator's own ads can lead to, such as a sign-up: the names they
 * listed, and the mark a house ad's link gets, so that the page behind it can
 * say which ad brought its reader (outcomes.ts). The mark is the same for
 * every reader. Pure.
 */

import type { Fields } from "./creative.ts";
import { allows } from "./sites.ts";

/** What an operator's own ads can lead to: a name for the page's code, and what results call it. */
export interface Goal {
	key: string;
	name: string;
}
const MOST_GOALS = 10;
const GOAL = /^([a-z][a-z0-9-]{0,29})(?:\s+(\S.{0,59}))?$/;

/** Read the goals as they were typed, one on a line, and name the first line that can't be used. Pure. */
export function readGoals(typed: string): { goals: string; bad?: string } {
	const lines = typed
		.split("\n")
		.map((one) => one.trim())
		.filter(Boolean);
	const bad = lines.find((one, at) => !GOAL.test(one) || at >= MOST_GOALS || lines.findIndex((each) => each.split(/\s/)[0] === one.split(/\s/)[0]) !== at);
	return { goals: lines.map((one) => one.replace(/\s+/g, " ")).join("\n"), bad };
}

export const goalsOf = (goals: string): Goal[] =>
	goals
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			const [, key = line, name] = GOAL.exec(line) ?? [];
			return { key, name: name ?? key.charAt(0).toUpperCase() + key.slice(1).replaceAll("-", " ") };
		});

/** What the link of a house ad gets, for the page it leads to. client/flight.js reads it there. */
const FROM = "flight-from";

/** The link of a house ad with which ad it was, where it leads to a page of the same website that can say what came of it. Pure. */
export function traced(url: string, site: { domains: string[]; goals: string }, flight: number, creative: number): string {
	if (site.goals === "" || !URL.canParse(url) || !allows(site, new URL(url).origin)) return url;
	const [address, ...fragment] = url.split("#");
	return [`${address}${address.includes("?") ? "&" : "?"}${FROM}=${flight}-${creative}`, ...fragment].join("#");
}

/** The same for each link of an ad, as a website gets it. */
export const tracedAll = (fields: Fields, ...which: [site: { domains: string[]; goals: string }, flight: number, creative: number]): Fields => ({
	...fields,
	url: traced(fields.url ?? "", ...which),
	...(fields.cards && { cards: fields.cards.map((one) => ({ ...one, url: traced(one.url ?? "", ...which) })) }),
});
