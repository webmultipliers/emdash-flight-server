/**
 * What a placement shows when nobody bought it: the steps it takes, in the
 * operator's order, in words. explain() (engine.ts) takes them, and thanked()
 * (named.ts) says whom a thank-you names. Pure.
 */

import { type Fills, stepsOf } from "./engine.ts";

/** Each step, as the operator chooses it, and how it is counted. */
export const STEP_NAMES: Record<string, string> = {
	house: "House ads",
	affiliate: "An affiliate’s ad",
	network: "Another company’s tag",
	thanks: "A thank-you to sponsors",
};
export const STEP_COUNTS: Record<string, string> = {
	house: "Served, seen and clicked, like any ad. Reports has it as house ads.",
	affiliate: "Served, seen and clicked here. What you earn is in the affiliate program’s own reports.",
	network: "Served, seen and clicked here, apart from everything else. What you earn, and how it counts, is in that company’s own reports.",
	thanks: "Only how often it was the answer. Nothing is counted as seen or clicked, and it is no ad of anyone’s.",
};

/** The steps in a line: House ads, then a thank-you to sponsors. */
export function saySteps(placement: Fills): string {
	const names = stepsOf(placement).map((one, at) => (at === 0 ? STEP_NAMES[one] : (STEP_NAMES[one] ?? one).replace(/^./, (first) => first.toLowerCase())));
	return names.length === 0 ? "Nothing" : names.join(", then ");
}

/** What the thank-you says before the names, unless its placement has other words. */
export const THANK_WORDS = "Thanks to our sponsors";
/** The longest those words can be. */
export const MOST_WORDS = 60;
