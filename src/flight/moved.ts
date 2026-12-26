/**
 * What changed, as data beside the sentence of the change log. People read the
 * sentence. What an order earned (earned.ts) and what a booking was on a day
 * that is over (audit.ts) are worked out from this. Lines from before 0.99.13
 * have only their sentence, and are still read by that. Pure.
 */

import { AIMS } from "./pages.ts";

/** What is kept of each kind of record: only what one of those two needs, so nothing about a person. */
const KEPT: Record<string, string[]> = {
	order: ["kind", "status", "starts", "ends", "whole", "amount", "currency"],
	flight: ["placement_id", "tier", "voice", "share", "goal", "starts", "ends", "enabled", ...AIMS],
	placement: ["enabled", "fill_1", "fill_2", "fill_3"],
	site: ["enabled", "holds"],
};

/** The value before and the one after, by the name of the column. */
export type Moved = Record<string, [unknown, unknown]>;

/** What of a change is kept, as it is stored. Empty when it is nothing of that. */
export function movedIn(record: string, old: object, row: object): string {
	const [from, to] = [old as Record<string, unknown>, row as Record<string, unknown>];
	const names = (KEPT[record] ?? []).filter((name) => name in to && to[name] !== from[name]);
	return names.length === 0 ? "" : JSON.stringify(Object.fromEntries(names.map((name) => [name, [from[name] ?? null, to[name]]])));
}

/** On an order's line, when a change to its flights or posts moved what they cost or when. */
export const PRICES_MOVED = JSON.stringify({ prices: [null, null] });

/** On an order's line, when money or credit came in for it or went back. What a cancelled one earned ends at that. */
export const CAME_IN = JSON.stringify({ came: [null, null] });

/** In SQL: a line of the log that has one of these in it. */
export const movedSql = (...names: string[]): string => names.map((name) => `moved LIKE '%"${name}":%'`).join(" OR ");
