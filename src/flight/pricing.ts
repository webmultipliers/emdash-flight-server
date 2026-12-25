/**
 * What a package costs on some days, part by part, and what a first price could be. Pure.
 *
 * The rules of a package (its bundle, seasons, last free part and early days) make the price a
 * sponsor is quoted, step by step, and each step is said. They are worked out
 * here for the page and again when a request comes in: a price is never taken
 * from a form. A suggestion is only for the operator, comes from what has been
 * counted, and changes nothing.
 */

import { priceIn } from "./orders.ts";
import { parts } from "./pages.ts";
import { about } from "./past.ts";
import { divide } from "./prices.ts";
import { LATELY, type Code, type Lately, type Package } from "./store.ts";
import { addDays, written } from "./time.ts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The most a season adds and takes off, and the most any other rule takes off, in percent. */
export const MOST_MORE = 300;
export const MOST_LESS = 90;
/** The most days ahead that count as early. */
export const MOST_EARLY = 365;

/** A month, from 1 on, and what it adds to the price, in percent. */
export type Season = [month: number, percent: number];

/** Read seasons as they are typed, such as "December +25%, July -20%". Null when some of it makes no sense. */
export function readSeasons(typed: string): Season[] | null {
	const seasons = new Map<number, number>();
	for (const one of typed.split(/[,;\n]/).map((each) => each.trim())) {
		if (one === "") continue;
		const found = /^([a-z]{3,9})\.?\s*:?\s*([+\-−–]?)\s*(\d{1,3})\s*%?$/i.exec(one);
		const month = found ? MONTHS.findIndex((name) => name.toLowerCase().startsWith(found[1].toLowerCase())) + 1 : 0;
		const percent = found ? Number(found[3]) * (found[2] === "" || found[2] === "+" ? 1 : -1) : 0;
		if (month === 0 || seasons.has(month) || percent > MOST_MORE || percent < -MOST_LESS) return null;
		if (percent !== 0) seasons.set(month, percent);
	}
	return [...seasons].sort(([a], [b]) => a - b);
}

/** The same as they are kept. */
export const writeSeasons = (seasons: Season[]): string =>
	seasons.map(([month, percent]) => `${MONTHS[month - 1]} ${percent > 0 ? "+" : ""}${percent}%`).join(", ");

/** The last part that is free on a day, in percent, and what it adds to the price. */
export type Rise = [last: number, percent: number];

/** Read what the last free part of a day costs, as it is typed, such as "last 50% +10%, last 25% +20%". Null when some of it makes no sense. */
export function readRises(typed: string): Rise[] | null {
	const rises = new Map<number, number>();
	for (const one of typed.split(/[,;\n]/).map((each) => each.trim())) {
		if (one === "") continue;
		const found = /^(?:last\s*)?(\d{1,2})\s*%?\s*:?\s*\+\s*(\d{1,3})\s*%?$/i.exec(one);
		const [last, percent] = found ? [Number(found[1]), Number(found[2])] : [0, 0];
		if (last === 0 || rises.has(last) || percent > MOST_MORE) return null;
		if (percent > 0) rises.set(last, percent);
	}
	return [...rises].sort(([a], [b]) => b - a);
}

/** The same as they are kept. */
export const writeRises = (rises: Rise[]): string => rises.map(([last, percent]) => `last ${last}% +${percent}%`).join(", ");

const change = (percent: number): string => `${Math.abs(percent)}% ${percent > 0 ? "more" : "less"}`;

export type Priced = Pick<
	Package,
	| "amount"
	| "currency"
	| "days"
	| "placements"
	| "newsletter_id"
	| "post"
	| "post_price"
	| "issues_price"
	| "bundle"
	| "seasons"
	| "rises"
	| "early_days"
	| "early_percent"
>;

/** What the price is for taking all of it together, or 0: one thing alone is no bundle. */
const bundled = (one: Priced): number => (parts(one.placements).length + (one.newsletter_id ? 1 : 0) + (one.post ? 1 : 0) > 1 ? one.bundle : 0);

/** What each part of a package costs, in the currency's smallest unit: its ad space, its spots in a newsletter, and its post or episode. */
export type Share = Record<"ads" | "issues" | "post", number>;

/** The same, or null where the package has one price for everything. What nobody typed is the rest. */
export function pricesOf(one: Pick<Priced, "amount" | "placements" | "newsletter_id" | "post" | "post_price" | "issues_price">): Share | null {
	const [placed, mailed, posted] = [one.placements !== "", one.newsletter_id > 0, one.post !== ""];
	if (one.amount === null || Number(placed) + Number(mailed) + Number(posted) < 2) return null;
	const post = posted ? one.post_price : 0;
	const issues = !mailed ? 0 : placed ? one.issues_price : one.amount - (post ?? 0);
	if (post === null || issues === null) return null;
	const ads = placed ? one.amount - post - issues : 0;
	return Math.min(ads, issues) < 0 ? null : { ads, issues, post };
}

/** What a post or an episode is called to sponsors. */
export const POSTS: Record<string, string> = { post: "Sponsored post", episode: "Podcast episode" };

/** The parts of a price in words, each with its amount. */
const sayShares = ({ ads, issues, post }: Share, one: Pick<Priced, "placements" | "newsletter_id" | "post">): [string, number][] => [
	...(one.post ? [[POSTS[one.post], post] as [string, number]] : []),
	...(one.newsletter_id ? [["Newsletter", issues] as [string, number]] : []),
	...(one.placements ? [["Ad space", ads] as [string, number]] : []),
];

/** What a discount code takes off: a percentage, or an amount in its currency. */
export type Discount = Pick<Code, "code" | "percent" | "amount" | "currency"> & Partial<Pick<Code, "wide">>;

/** Whether a code takes something off a package today. Why not is never said to a sponsor. */
export const works = (code: Code, one: Package, today: string): boolean =>
	code.enabled === 1 &&
	code.site_id === one.site_id &&
	(code.packages === "" || parts(code.packages).includes(String(one.id))) &&
	(code.ends === "" || code.ends >= today) &&
	(code.uses === 0 || code.used < code.uses) &&
	one.amount !== null &&
	// An offer names its own price.
	one.offers_until === "" &&
	(code.amount === null || code.currency === one.currency) &&
	// With each part priced and none of it for ad space, there is nothing to take off.
	(code.wide === 1 || one.placements === "" || pricesOf(one)?.ads !== 0);

/** What a code takes off, in words. */
export const sayOff = ({ percent, amount, currency }: Omit<Discount, "code">): string => `${amount === null ? `${percent}%` : priceIn(amount, currency)} less`;

/** One step of a price: why, and what it adds, in the currency's smallest unit. */
export interface Step {
	why: string;
	by: number;
}
export interface Quote {
	currency: string;
	base: number;
	steps: Step[];
	total: number;
	/** What each part of the package costs, in words, before those steps. */
	parts?: [string, number][];
	/** What each part comes to with them. It adds up to the total. */
	shares?: Share;
}

/**
 * The price of a package on some days, and how it comes about. A season counts
 * for the days in it, and so does what a day costs once little of it is free. Null where the price is to be agreed on.
 *
 * Where each part has its price, only the one for ad space moves: a post is as
 * much work in July. A code can be for all of them.
 *
 * @param days Every day it runs, or the days of its issues when it has no placement.
 * @param left How much of each of those days is still free, in percent. Only a package whose last part costs more needs it.
 */
export function quote(one: Priced, days: string[], today: string, code?: Discount, left: number[] = []): Quote | null {
	if (one.amount === null) return null;
	const steps: Step[] = [];
	const prices = pricesOf(one);
	const apart = prices !== null && one.placements !== "";
	// What the rules are for: the ad space, or everything where that has no price of its own.
	let total = apart ? prices.ads : one.amount;
	const only = apart ? " on the ad space" : "";
	const add = (why: string, by: number) => {
		if (by === 0) return;
		steps.push({ why, by });
		total += by;
	};
	const together = bundled(one);
	if (together > 0) add(`Taking all of it together, ${change(-together)}${only}`, -Math.round((total * together) / 100));
	const start = total;
	const some = (why: string, percent: number, its: number) => {
		if (its === 0) return;
		const which = its < days.length ? ` for ${its} of ${days.length} ${one.placements === "" ? "issues" : "days"}` : "";
		add(`${why}${only}${which}`, Math.round((start * percent * its) / (100 * days.length)));
	};
	for (const [month, percent] of readSeasons(one.seasons) ?? []) {
		some(`${MONTHS[month - 1]}, ${change(percent)}`, percent, days.filter((day) => Number(day.slice(5, 7)) === month).length);
	}
	// A day counts for the smallest part it fits in.
	const rises = readRises(one.rises) ?? [];
	for (const [at, [last, percent]] of rises.entries()) {
		const next = rises[at + 1]?.[0] ?? -1;
		some(`${last}% or less still free, ${change(percent)}`, percent, left.filter((free) => free <= last && free > next).length);
	}
	if (one.early_percent > 0 && days.length > 0 && addDays(today, one.early_days) <= days[0])
		add(`Asking ${one.early_days} days ahead or more, ${change(-one.early_percent)}${only}`, -Math.round((total * one.early_percent) / 100));
	const off = (from: number) => (code ? (code.amount === null ? Math.round((from * code.percent) / 100) : Math.min(from, code.amount)) : 0);
	const others = apart ? prices.issues + prices.post : 0;
	const wide = code?.wide === 1;
	if (code && !wide) add(`Code ${code.code}, ${sayOff(code)}${only}`, -off(total));
	const before = total + others;
	const all = before - (wide ? off(before) : 0);
	if (code && all < before) steps.push({ why: `Code ${code.code}, ${sayOff(code)}`, by: all - before });
	const its = { currency: one.currency, base: one.amount, steps, total: all };
	if (!prices) return its;
	const by = apart ? [total, prices.issues, prices.post] : [0, prices.issues, prices.post];
	// Divided anew only where something was taken off everything, so that a part nothing touched stays to the last unit.
	const [ads, issues, post] = apart && all === before ? by : divided(all, by);
	return { ...its, parts: sayShares(prices, one), shares: { ads, issues, post } };
}

/** divide(), which never gives something to a part that costs nothing. */
function divided(amount: number, by: number[]): number[] {
	const some = by.filter((one) => one > 0);
	const given = divide(amount, some);
	return by.map((one) => (one > 0 ? (given.shift() as number) : 0));
}

/** What a package is offered for before anyone chose a day. */
export const askingPrice = (one: Priced): { amount: number | null; currency: string } => ({
	amount: quote(one, [], "")?.total ?? null,
	currency: one.currency,
});

/** Whether the price depends on the days. */
export const isMoving = (one: Priced): boolean =>
	one.amount !== null && (one.early_percent > 0 || (readSeasons(one.seasons) ?? []).length > 0 || isRising(one));

/** Whether it depends on how much of them is free. */
export const isRising = (one: Priced): boolean => one.amount !== null && (readRises(one.rises) ?? []).length > 0;

const signed = (by: number, currency: string): string => `${by > 0 ? "+" : "−"}${priceIn(Math.abs(by), currency)}`;

/** Each step of a price in words, from the price of the package on, or of each of its parts. Empty when it has one price and no rule changed it. */
export const sayQuote = ({ base, steps, currency, parts }: Quote): string[] =>
	steps.length === 0 && !parts
		? []
		: [
				...(parts ? parts.map(([what, amount]) => `${what}: ${priceIn(amount, currency)}`) : [`Package: ${priceIn(base, currency)}`]),
				...steps.map(({ why, by }) => `${why}: ${signed(by, currency)}`),
			];

/** What a package's rules are, for a sponsor who hasn't chosen a day yet. */
export function sayRules(one: Priced): string {
	if (one.amount === null) return "";
	const seasons = (readSeasons(one.seasons) ?? []).map(([month, percent]) => `${change(percent)} in ${MONTHS[month - 1]}`);
	const prices = pricesOf(one);
	const apart = prices !== null && one.placements !== "";
	const it = apart ? "the ad space" : "it";
	return [
		prices
			? `${sayShares(prices, one)
					.map(([what, amount]) => `${what}: ${priceIn(amount, one.currency)}`)
					.join(". ")}.`
			: "",
		bundled(one) > 0
			? apart
				? `Taking all of it together makes the ad space ${change(-bundled(one))}.`
				: `This is ${change(-bundled(one))} than ${priceIn(one.amount, one.currency)}, for taking all of it together.`
			: "",
		seasons.length > 0 ? `${apart ? "The ad space" : "It"} costs ${seasons.join(", ")}.` : "",
		...(readRises(one.rises) ?? []).map(
			([last, percent]) =>
				`${apart ? "Ad space on days" : one.placements === "" ? "Issues" : "Days"} with ${last}% or less still free ${apart ? "costs" : "cost"} ${change(percent)}.`,
		),
		one.early_percent > 0 ? `Ask ${one.early_days} days ahead or more, and ${it} is ${change(-one.early_percent)}.` : "",
	]
		.filter(Boolean)
		.join(" ");
}

/** A first price and how it comes about, or why there can't be one. */
export interface Suggestion {
	steps: { what: string; is: string }[];
	/** In the currency's smallest unit. */
	price: number | null;
	/** What the package's own price comes to for 1,000 times seen. */
	comes: number | null;
	/** What is missing. */
	missing: string;
}

/**
 * What a package's price could be: how often a page asked in the last 30 days,
 * the share it sells, its days, how many of the ads served there were seen, and
 * the rate the operator names. It says what has been, and promises nothing.
 */
export function suggested(
	one: Pick<Package, "placements" | "voice" | "pages" | "choose" | "days" | "rate" | "amount" | "currency">,
	did: Map<number, Lately>,
): Suggestion {
	const none = (missing: string): Suggestion => ({ steps: [], price: null, comes: null, missing });
	const ids = parts(one.placements).map(Number);
	const some = ids.flatMap((id) => did.get(id) ?? []);
	if (ids.length === 0) return none("Only what placements did is counted, so there is no number to start from for a spot in a newsletter.");
	if (one.voice <= 0) return none("It needs a share of voice. Without one, nobody can say how much of the views it gets.");
	if (one.pages !== "" || one.choose) return none("It is for some pages only, and views are counted by placement, not by page.");
	if (some.length < ids.length)
		return none(`Nothing asked for an ad in ${ids.length === 1 ? "its placement" : "one of its placements"} yet. It takes ${LATELY} days of numbers.`);
	const young = some.filter((each) => !each.whole).map((each) => each.since);
	if (young.length > 0) {
		const since = young.sort().at(-1) as string;
		return none(
			`It takes ${LATELY} days of numbers. The newest of its placements started on ${written(since)}, so look again on ${written(addDays(since, LATELY))}.`,
		);
	}
	if (some.some((each) => each.served === 0))
		return none("No ad was served in one of its placements lately, so nobody knows how many are seen there. Let a house ad run there.");
	const asked = some.reduce((so, each) => so + each.requests, 0);
	const seen = some.reduce((so, each) => so + (each.requests * each.seen) / each.served, 0);
	const its = (seen * one.voice * one.days) / (100 * LATELY);
	if (its < 1) return none("Too few people saw an ad there in the last 30 days to work out a price.");
	const steps = [
		{ what: "Times a page asked for an ad", is: asked.toLocaleString("en-US") },
		{ what: `Its share of that, ${one.voice}%`, is: about((asked * one.voice) / 100) },
		{ what: `For ${one.days === 1 ? "1 day" : `${one.days} days`} instead of ${LATELY}`, is: about((asked * one.voice * one.days) / (100 * LATELY)) },
		{ what: `Of the ads served there, ${Math.round((seen / asked) * 100)}% were seen`, is: about(its) },
	];
	const price = one.rate === null ? null : rounded((its * one.rate) / 1000);
	if (one.rate !== null)
		steps.push({
			what: `At your rate of ${priceIn(one.rate, one.currency)} for 1,000 seen, to two digits`,
			is: priceIn(price as number, one.currency),
		});
	return { steps, price, comes: one.amount === null ? null : rounded((one.amount / its) * 1000), missing: "" };
}

/** To two digits, as everything else that is worked out from the past. */
function rounded(units: number): number {
	const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, units))) - 1);
	return Math.round(units / step) * step;
}
