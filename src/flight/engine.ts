/**
 * The decision: which flight a placement shows, and why.
 *
 * A request goes to the flights that may run for it, in one draw. A sponsor who
 * was sold a share of voice has that part of the traffic there is. The rest is
 * split among the other paid flights by their shares. When there are none, what
 * the placement shows instead has it: the first of its steps that has something. Bookings are checked by the same split (availability.ts).
 *
 * Everything here is pure. tests/fixtures/explain.json has cases for it.
 */

import { split, type Turn } from "./ads.ts";
import { type Neighbor, parts, ruledOut, type Rules, type Visit, WEEKDAYS } from "./pages.ts";
import { addDays, weekday } from "./time.ts";

/** Exclusive is Paid with all of the voice, as it was sold before voices had a number. */
export const TIERS = ["exclusive", "paid", "house", "affiliate", "network"];
/** The tiers of the site's own flights. They are never sold, and fill what nobody bought, as steps of their placement. */
export const FILLING = ["house", "affiliate", "network"];
export const isFilling = (tier: string): boolean => FILLING.includes(tier);
/** The thank-you to sponsors is a step too. No flight has it: it is one candidate, with this ID. */
export const THANKS = "thanks";
export const THANKS_ID = 0;
export const thanks = (): Candidate => ({
	...{ id: THANKS_ID, order: 0, creative: 0, tier: THANKS, voice: 0, share: 1, starts: "", ends: "" },
	...{ rules: { pages: [], except: [], devices: [], size: "" }, spent: null, problems: [] },
});

/** What a placement says it shows when nothing is sold. An empty step shows nothing, so none comes after it. */
export interface Fills {
	fill_1: string;
	fill_2: string;
	fill_3: string;
}
export const STEPS = [...FILLING, THANKS];
/** Those steps in their order, each once. */
export function stepsOf({ fill_1, fill_2, fill_3 }: Fills): string[] {
	const all = [fill_1, fill_2, fill_3];
	const end = all.indexOf("");
	return [...new Set(end < 0 ? all : all.slice(0, end))];
}

export type Spent = "goal" | "pace" | null;

/** How much of a flight has been served: ever, and on the latest day anything was. */
export interface Delivery {
	goal: number;
	served: number;
	last_day: string;
	last_served: number;
	/** How many were decided a moment ago, and not heard of since. They may still be served (drawn.ts). */
	drawn?: number;
}

/**
 * Whether a flight has served its goal, or today's part of it: what was left
 * when the day began, spread over the days it has left, of the weekdays it is for. Without a goal, or
 * without a last day to spread it to, there is nothing to pace. What was
 * decided and isn't served yet takes its place in both, until it is or can't
 * be any more: so an ad that waits only for those isn't at its goal.
 */
export function spentBy({ goal, served, last_day, last_served, drawn = 0 }: Delivery, ends: string, today: string, weekdays = ""): Spent {
	if (goal <= 0) return null;
	if (served >= goal) return "goal";
	if (served + drawn >= goal) return "pace";
	if (ends === "" || ends < today) return null;
	const now = last_day === today ? last_served : 0;
	const days = daysOn(weekdays, today, ends);
	return now + drawn >= Math.ceil((goal - served + now) / Math.max(1, days)) ? "pace" : null;
}

/** How many days there are from one to another, both included, or how many of some weekdays. */
export function daysOn(weekdays: string, starts: string, ends: string): number {
	const all = Math.round((Date.parse(ends) - Date.parse(starts)) / 86400000) + 1;
	if (weekdays === "") return all;
	const names = Object.keys(WEEKDAYS);
	const its = parts(weekdays).map((one) => names.indexOf(one));
	const rest = Array.from({ length: Math.max(0, all % 7) }, (_, index) => weekday(addDays(starts, index)));
	return Math.floor(Math.max(0, all) / 7) * its.length + rest.filter((one) => its.includes(one)).length;
}

/** One ad of a flight that has several. */
export interface Contender extends Turn {
	/** The banner size it needs, or empty. */
	size: string;
	/** What keeps this ad out. The flight goes on with its others. */
	problems: string[];
	/** Whether it has another company's code, and this reader didn't let that company in (consent.ts). */
	held?: boolean;
}

export interface Candidate {
	id: number;
	order: number;
	/** Whose it is, when what else the page shows matters. */
	owner?: Neighbor;
	creative: number;
	/** Its ads, when it has several that take turns. The request picks one after it picks the flight. */
	ads?: Contender[];
	tier: string;
	/** The part of the traffic it was sold, in percent, or 0 to split what is left. */
	voice: number;
	/** Its weight against the others that split what is left. */
	share: number;
	/** First and last day, YYYY-MM-DD, in the site's time zone. An empty last day never ends. */
	starts: string;
	ends: string;
	/** Which pages, devices and spaces it is for. */
	rules: Rules;
	/** What it was sold has been served: all of it, or today's part. */
	spent: Spent;
	/** What is wrong with its records. A flight with a problem doesn't run. */
	problems: string[];
	/** Whether the ad it would show waits for the reader's consent. */
	held?: boolean;
}

export type Reason =
	| "invalid"
	| "not-started"
	| "ended"
	| "goal"
	| "pace"
	| NonNullable<ReturnType<typeof ruledOut>>
	| "alone"
	| "rival"
	| "consent"
	| "hidden"
	| "full"
	| "house"
	| "step"
	| "unused"
	| "smaller"
	| "shown"
	| "in";

/** Why a flight is out before the split, or null when it may run today for this visit. */
export function outBy(flight: Candidate, today: string, visit: Visit): Reason | null {
	if (![...TIERS, THANKS].includes(flight.tier) || flight.share <= 0 || flight.problems.length > 0) return "invalid";
	if (flight.starts > today) return "not-started";
	if (flight.ends !== "" && flight.ends < today) return "ended";
	if (flight.spent === "goal") return "goal";
	// Today's part of a goal comes after everything about this visit: an ad that is drawn stays past it, but not past its hours or beside a competitor.
	return (
		ruledOut(flight.rules, visit) ??
		apart(flight.owner, visit.beside) ??
		(flight.held ? "consent" : null) ??
		flight.spent ??
		unwanted(flight.owner, visit.hidden)
	);
}

/** A reader's own choice comes last, so that it is only counted where the ad could have shown. */
const unwanted = (owner?: Neighbor, hidden: number[] = []): Reason | null => (owner !== undefined && hidden.includes(owner.sponsor) ? "hidden" : null);

/** Why a sponsor can't be on a page with the ones who are: one of them has it to themselves, or they compete. */
export function apart(owner?: Neighbor, beside: Neighbor[] = []): Reason | null {
	const others = beside.filter((one) => owner !== undefined && one.sponsor !== owner.sponsor);
	if (others.some((one) => one.whole || owner?.whole)) return "alone";
	return others.some((one) => compete(one, owner)) ? "rival" : null;
}

/** Whether two sponsors have a category in common, so that they are never on one page. */
export const compete = (one: Neighbor, other?: Neighbor): boolean =>
	other !== undefined && one.sponsor !== other.sponsor && one.categories.some((each) => other.categories.includes(each));

/** The ads of a flight, whether it has one or several. */
const contenders = (flight: Candidate): Contender[] => flight.ads ?? [{ creative: flight.creative, turns: 1, size: flight.rules.size, problems: [] }];

const width = (size: string) => Number(size.split("x")[0]);

/**
 * The ads of a flight that a request can show, and take turns in it: the ones
 * without a problem, of its banners only the widest there is room for, and none
 * that the page shows already while others remain.
 */
export function inTurn(flight: Candidate, visit: Visit, shown: number[] = []): Contender[] {
	const fit = contenders(flight).filter((ad) => ad.problems.length === 0 && !ad.held && (ad.size === "" || visit.sizes.includes(ad.size)));
	const widest = Math.max(0, ...fit.map((ad) => width(ad.size)));
	const good = fit.filter((ad) => ad.size === "" || width(ad.size) === widest);
	const unseen = good.filter((ad) => !shown.includes(ad.creative));
	return unseen.length > 0 ? unseen : good;
}

/** A flight as if one of its ads were all it had. */
export const withAd = <T extends Candidate>(flight: T, ad: Contender): T => ({
	...flight,
	creative: ad.creative,
	rules: { ...flight.rules, size: ad.size },
	problems: [...flight.problems, ...ad.problems],
	...(ad.held && { held: true }),
});

/** A flight as a request sees it: with an ad that fits, or one that says why none does. */
function met(flight: Candidate, visit: Visit): Candidate {
	if (!flight.ads) return flight;
	const fit = inTurn(flight, visit);
	return withAd(flight, fit.find((ad) => ad.size !== "") ?? fit[0] ?? flight.ads.find((ad) => ad.problems.length === 0) ?? flight.ads[0]);
}

/** The part of the traffic a flight was sold, in percent, or 0. */
export const voiceOf = ({ tier, voice }: Pick<Candidate, "tier" | "voice">): number => (tier === "exclusive" ? 100 : tier === "paid" ? voice : 0);

export interface Explanation {
	reasons: Map<number, Reason>;
	/** Each flight's chance to show, from 0 to 1. One that isn't here has none. */
	chances: Map<number, number>;
}

/**
 * Every flight considered, why it is in or out, and its chance.
 *
 * Voices that add up to more than 100 are scaled down alike, so each keeps its
 * proportion. When nothing splits what is left, the first step that has something
 * has it. When none has, the sponsors who were sold a voice have it too: no
 * request stays empty.
 *
 * Of one order's banners, only the widest there is room for counts. What splits
 * the rest steps aside while the page shows its ads and others remain; a
 * voice that was sold doesn't, or it would get less than its part.
 *
 * @param steps What fills the placement when nothing is sold, in order (stepsOf).
 */
export function explain(all: Candidate[], today: string, visit: Visit, shown: number[] = [], steps: string[] = ["house"]): Explanation {
	const reasons = new Map<number, Reason>();
	const live = all
		.map((flight) => met(flight, visit))
		.filter((flight) => {
			const reason = outBy(flight, today, visit);
			if (reason) reasons.set(flight.id, reason);
			return !reason;
		});
	const widest = live.filter(
		(flight) =>
			flight.rules.size === "" ||
			!live.some((other) => other.order === flight.order && other.rules.size !== "" && width(other.rules.size) > width(flight.rules.size)) ||
			!reasons.set(flight.id, "smaller"),
	);

	const sold = widest.filter((flight) => voiceOf(flight) > 0);
	const voices = sold.reduce((sum, flight) => sum + voiceOf(flight), 0);
	const paid = widest.filter((flight) => flight.tier !== THANKS && !isFilling(flight.tier) && voiceOf(flight) === 0);
	const fills = widest.filter((flight) => flight.tier === THANKS || isFilling(flight.tier));
	const step = steps.find((one) => fills.some((flight) => flight.tier === one));
	const filled = fills.filter((flight) => flight.tier === step);
	let rest = voices >= 100 ? [] : paid.length > 0 ? paid : filled;
	if (rest !== paid) paid.forEach((flight) => reasons.set(flight.id, "full"));
	for (const flight of fills)
		if (rest !== filled || flight.tier !== step) reasons.set(flight.id, !steps.includes(flight.tier) ? "unused" : rest === filled ? "step" : "house");
	const unseen = rest.filter((flight) => !inTurn(flight, visit, shown).every((ad) => shown.includes(ad.creative)));
	if (unseen.length > 0) {
		rest.filter((flight) => !unseen.includes(flight)).forEach((flight) => reasons.set(flight.id, "shown"));
		rest = unseen;
	}

	const chances = new Map<number, number>();
	const whole = rest.length > 0 ? 100 : voices;
	const shares = rest.reduce((sum, flight) => sum + flight.share, 0);
	for (const flight of sold) chances.set(flight.id, voiceOf(flight) / whole);
	for (const flight of rest) chances.set(flight.id, ((100 - voices) / 100) * (flight.share / shares));
	for (const id of chances.keys()) reasons.set(id, "in");
	return { reasons, chances };
}

/**
 * The order in which a page's placements choose, by their place in the list.
 * What shows in one keeps others out of the next, so the one where someone has
 * the whole page goes first, and then the one where someone was sold the largest
 * share of voice. Alike, they go as they came.
 *
 * So a whole page is drawn once: its order wins the first placement as often as
 * its share says, and then has the others, or loses it and is out of them all.
 */
export function inOrder(placements: { flights: Candidate[]; visit: Visit }[], today: string): number[] {
	const most = placements.map(({ flights, visit }) => {
		const { reasons } = explain(flights, today, visit);
		// More than any share of voice is.
		return Math.max(0, ...flights.filter((one) => reasons.get(one.id) === "in").map((one) => (one.owner?.whole ? 1000 : 0) + voiceOf(one)));
	});
	return placements.map((_, index) => index).sort((a, b) => most[b] - most[a] || a - b);
}

/** The ad a flight shows, once it was drawn: each as often as its turns say. */
export function adOf(flight: Candidate, visit: Visit, shown: number[], random: () => number): number {
	const ads = inTurn(flight, visit, shown);
	return ads.length > 1 ? (pick(new Map(split(ads).map((ad) => [ad.creative, ad.part])), random) as number) : (ads[0]?.creative ?? flight.creative);
}

/**
 * One draw by the chances: the ID of the flight that shows, or null when none can.
 *
 * @param random A number from 0 up to 1, without 1.
 */
export function pick(chances: Map<number, number>, random: () => number): number | null {
	let mark = random();
	let last: number | null = null;
	for (const [id, chance] of chances) {
		last = id;
		mark -= chance;
		if (mark < 0) break;
	}
	return last;
}

/** A fair number from 0 up to 1. */
export const draw = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000;

/** One ad of a flight, and the part of the traffic it has, from 0 to 1. */
export interface Part {
	flight: number;
	creative: number;
	part: number;
}

/** Every ad that can show, with its part of the traffic: each flight's chance, split between its ads by their turns. */
export function partsOf(all: Candidate[], today: string, visit: Visit, steps: string[] = ["house"]): Part[] {
	const { chances } = explain(all, today, visit, [], steps);
	return [...chances].flatMap(([id, chance]) => {
		const flight = all.find((one) => one.id === id);
		if (!flight || chance <= 0) return [];
		const ads = inTurn(flight, visit);
		if (ads.length === 0) return [{ flight: id, creative: flight.creative, part: chance }];
		return split(ads).map((ad) => ({ flight: id, creative: ad.creative, part: chance * ad.part }));
	});
}

const mix = (value: number): number => {
	let h = value;
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return (h ^ (h >>> 16)) >>> 0;
};

/**
 * A number between 0 and 1, without either, that is always the same for the
 * same seed, ad and question. Whoever knows the seed knows the number, so the
 * seed is made with a key (mail.ts).
 */
export const scramble = (seed: number, { flight, creative }: Pick<Part, "flight" | "creative">, question: number): number =>
	(mix(mix(mix(mix(seed) ^ flight) ^ creative) ^ question) + 0.5) / 0x1_0000_0000;

/**
 * One of some ads, each as often as its weight says, and for one seed always
 * the same. Each ad gets a number of its own and the best one wins (weighted
 * rendezvous hashing), so an ad that goes moves only those who had it, and
 * nobody changes between the ads that stay.
 */
function best(parts: Part[], weight: (one: Part) => number, seed: number, question: number): Part | null {
	let winner: Part | null = null;
	let least = Infinity;
	for (const one of parts) {
		const weighs = weight(one);
		if (!(weighs > 0)) continue;
		const mark = -Math.log(scramble(seed, one, question)) / weighs;
		if (mark < least) [winner, least] = [one, mark];
	}
	return winner;
}

const same = (one: Part, other: Part): boolean => one.flight === other.flight && one.creative === other.creative;

/**
 * The ad a seed gets, where nobody can be asked which one they saw: in an
 * email, the picture and the link each ask by themselves, and have to come to
 * the same ad.
 *
 * `start` is how the traffic was split when the email was first opened, and
 * `now` how it is split at this moment. While they are the same, a seed has the
 * ad it first drew. When they differ, every ad still gets exactly its part of
 * now, and as few seeds as can be change theirs: one keeps its ad as far as
 * that ad still has its part, and only the rest are drawn again, among the ads
 * that have more than they had.
 *
 * @returns Null when nothing can show.
 */
export function settle(start: Part[], now: Part[], seed: number): Part | null {
	const first = best(start, (one) => one.part, seed, 0);
	if (!first) return best(now, (one) => one.part, seed, 0);
	const has = now.find((one) => same(one, first))?.part ?? 0;
	// The ad has at least what it had, or this seed is in the part of it that stays.
	if (has >= first.part || scramble(seed, first, 1) < has / first.part) return now.find((one) => same(one, first)) ?? first;
	const had = (one: Part) => start.find((other) => same(other, one))?.part ?? 0;
	return best(now, (one) => one.part - had(one), seed, 2) ?? best(now, (one) => one.part, seed, 2);
}
