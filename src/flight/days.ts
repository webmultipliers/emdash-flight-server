/**
 * An ad that says something else from a day on, and one that counts down to a
 * day. Both are worked out from the ad and a day where the site is, so nobody
 * has to change an ad at midnight. Pure.
 */

import type { Ad } from "./creative.ts";
import { formatOf, type Written } from "./formats.ts";
import { cuesOf, minutes } from "./film.ts";
import { answersOf, cardsOf, type Piece, piecesIn } from "./inside.ts";
import { LIMITS } from "./limits.ts";
import { addDays, brief, isDay, written } from "./time.ts";

/** What stands in an ad's words for the days that are left. */
export const LEFT = "{countdown}";

/** The columns that only these ads fill in. */
export const BY_DAY = ["stretches", "counts_to", "after"] as const;

type Daily = Pick<Ad, "format"> & Partial<Ad>;

/** What it says from each day on, the first day first. One without a day never comes. */
export const stretchesOf = (ad: Partial<Ad>): Piece[] =>
	piecesIn(ad.stretches)
		.filter((one) => isDay(one.from ?? ""))
		.sort((one, other) => one.from.localeCompare(other.from));

const changes = (ad: Daily): Piece[] => (formatOf(ad.format).days ? stretchesOf(ad) : []);

/** The day since which it says what it says on a day, or empty while that is what it said first. */
export const versionOn = (ad: Daily, day: string): string => changes(ad).findLast((one) => one.from <= day)?.from ?? "";

/** An ad as it is on a day, with its countdown still to be filled in. What a change leaves empty stays as it was. */
export function onDay<One extends Daily>(ad: One, day: string): One {
	const said = changes(ad)
		.filter((one) => one.from <= day)
		.map(({ from: _, ...one }) => ({
			...Object.fromEntries(Object.entries(one).filter(([, value]) => value)),
			// Another picture brings its own description, and its own one for dark pages or none.
			...(one.img && { alt: one.alt ?? "", dark: one.dark ?? "" }),
		}));
	return Object.assign({}, ad, ...said);
}

/** Which of its words have the countdown in them. */
const counting = (ad: Daily): Written[] => (Object.keys(formatOf(ad.format).words) as Written[]).filter((name) => ad[name]?.includes(LEFT));

/** The words that count down on a day and how many days are left, or null. Below 0 the day is over. */
export function countdown(ad: Daily, day: string): { field: Written; days: number } | null {
	const [field] = counting(ad);
	if (!field || !formatOf(ad.format).days || !isDay(ad.counts_to ?? "")) return null;
	return { field, days: Math.round((Date.parse(ad.counts_to as string) - Date.parse(day)) / 86400000) };
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** An ad as it is read on a day. In what stays as it is, such as an email, the day itself is named, because nobody knows when it is read. */
export function asRead<One extends Daily>(ad: One, day: string, stays = false): One {
	const now = onDay(ad, day);
	const its = countdown(now, day);
	if (!its) return now;
	const left = stays ? `on ${brief(ad.counts_to as string)}` : relative.format(its.days, "day");
	return { ...now, [its.field]: its.days < 0 ? (now.after ?? "") : String(now[its.field]).replaceAll(LEFT, left) };
}

/** Every day on which it changes, the first day it is like now left out: for whoever wants to see all of it before it runs. */
export function turnsOf(ad: Daily): string[] {
	const days = changes(ad).map((one) => one.from);
	const counts = [ad, ...days.map((day) => onDay(ad, day))].some((one) => countdown(one, "2000-01-01"));
	return [...new Set([...days, ...(counts ? [ad.counts_to as string, addDays(ad.counts_to as string, 1)] : [])])].sort();
}

/** What is wrong with its days, besides what its words on each of them lack. */
export function dayProblems(ad: Daily): string[] {
	if (!formatOf(ad.format).days) return [];
	const all = piecesIn(ad.stretches);
	const days = all.map((one) => one.from ?? "");
	const each = [ad, ...changes(ad).map((one) => onDay(ad, one.from))];
	const counts = each.some((one) => counting(one).length > 0);
	return [
		days.some((day) => !isDay(day)) && "One of its changes doesn’t say from which day.",
		new Set(days).size < days.length && "Two of its changes begin on the same day.",
		each.some((one) => counting(one).length > 1) && `Only one of its texts can have ${LEFT} in it.`,
		counts && !isDay(ad.counts_to ?? "") && "It counts down, but not to which day.",
		counts && !ad.after && "It doesn’t say what it shows once its countdown is over.",
		counts && [...(ad.after ?? "")].length > Math.min(...each.flatMap(counting).map((name) => LIMITS[name])) && "What it says after its countdown is too long.",
		!counts && Boolean(ad.counts_to) && `It has a day to count down to, but none of its texts has ${LEFT} in it.`,
	].filter((problem): problem is string => Boolean(problem));
}

/** What an ad holds besides its own words and first picture, in words for whoever looks at it. */
export function insideOf(ad: Ad): { name: string; says: string }[] {
	if (ad.format === "coupon" && ad.coupon)
		return [{ name: "Code", says: `${ad.coupon}${ad.coupon_ends ? `, until ${written(ad.coupon_ends)}` : ""}` }, ...laterIn(ad)];
	if (ad.format === "video") {
		const says = cuesOf(ad.captions)
			.map(([, , one]) => one)
			.join(" ");
		return [{ name: "Said in it", says: says || "Nothing" }];
	}
	if (ad.format === "audio") return [{ name: `Said in it${Number(ad.seconds) > 0 ? ` (${minutes(Number(ad.seconds))})` : ""}`, says: ad.spoken ?? "" }];
	if (ad.format === "poll") return answersOf(ad).map((one, at) => ({ name: `Answer ${at + 1}`, says: `${one.says}${one.right ? " (the right one)" : ""}` }));
	return ad.format === "cards"
		? cardsOf(ad)
				.slice(1)
				.map((one, at) => ({ name: `Card ${at + 2}`, says: [one.title, one.url].filter(Boolean).join(", opens ") }))
		: laterIn(ad);
}

/** What it says later, and what it counts down to. */
const laterIn = (ad: Ad): { name: string; says: string }[] => [
	...changes(ad).map((one) => ({
		name: `From ${written(one.from)}`,
		says: [one.title, one.desc, one.ctatext, one.img && "another image"].filter(Boolean).join(" · "),
	})),
	...(isDay(ad.counts_to ?? "") ? [{ name: "Countdown", says: `to ${written(ad.counts_to as string)}, and then “${ad.after ?? ""}”` }] : []),
];

/** What keeps an ad from showing on a day, though nothing is wrong with it: a code that no longer works. */
export const overOn = (ad: Ad, day: string): string[] =>
	ad.format === "coupon" && ad.coupon_ends && ad.coupon_ends < day ? [`Its code ended on ${written(ad.coupon_ends)}.`] : [];
