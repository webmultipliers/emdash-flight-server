/**
 * The decision: which flight a placement shows, and why.
 *
 * A request goes to the flights that may run for it, in one draw. A sponsor who
 * was sold a share of voice has that part of the traffic there is. The rest is
 * split among the other paid flights by their shares, and house flights have it
 * when there are none. Bookings are checked by the same split (availability.ts).
 *
 * Everything here is pure. tests/fixtures/explain.json has cases for it.
 */

import { parts, ruledOut, type Rules, type Visit, WEEKDAYS } from "./pages.ts";
import { addDays, weekday } from "./time.ts";

/** Exclusive is Paid with all of the voice, as it was sold before voices had a number. */
export const TIERS = ["exclusive", "paid", "house"];

export type Spent = "goal" | "pace" | null;

/** How much of a flight has been served: ever, and on the latest day anything was. */
export interface Delivery {
	goal: number;
	served: number;
	last_day: string;
	last_served: number;
}

/**
 * Whether a flight has served its goal, or today's part of it: what was left
 * when the day began, spread over the days it has left, of the weekdays it is for. Without a goal, or
 * without a last day to spread it to, there is nothing to pace.
 */
export function spentBy({ goal, served, last_day, last_served }: Delivery, ends: string, today: string, weekdays = ""): Spent {
	if (goal <= 0) return null;
	if (served >= goal) return "goal";
	if (ends === "" || ends < today) return null;
	const now = last_day === today ? last_served : 0;
	const days = daysOn(weekdays, today, ends);
	return now >= Math.ceil((goal - served + now) / Math.max(1, days)) ? "pace" : null;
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

export interface Candidate {
	id: number;
	order: number;
	creative: number;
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
}

export type Reason =
	"invalid" | "not-started" | "ended" | "goal" | "pace" | "except" | "page" | "device" | "hours" | "size" | "full" | "house" | "smaller" | "shown" | "in";

/** Why a flight is out before the split, or null when it may run today for this visit. */
export function outBy(flight: Candidate, today: string, visit: Visit): Reason | null {
	if (!TIERS.includes(flight.tier) || flight.share <= 0 || flight.problems.length > 0) return "invalid";
	if (flight.starts > today) return "not-started";
	if (flight.ends !== "" && flight.ends < today) return "ended";
	return flight.spent ?? ruledOut(flight.rules, visit);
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
 * proportion. When nothing splits what is left, not even a house flight, the
 * sponsors who were sold a voice have it too: no request stays empty.
 *
 * Of one order's banners, only the widest there is room for counts. What splits
 * the rest steps aside while the page shows its creative and others remain; a
 * voice that was sold doesn't, or it would get less than its part.
 */
export function explain(flights: Candidate[], today: string, visit: Visit, shown: number[] = []): Explanation {
	const reasons = new Map<number, Reason>();
	const live = flights.filter((flight) => {
		const reason = outBy(flight, today, visit);
		if (reason) reasons.set(flight.id, reason);
		return !reason;
	});
	const width = (flight: Candidate) => Number(flight.rules.size.split("x")[0]);
	const widest = live.filter(
		(flight) =>
			flight.rules.size === "" ||
			!live.some((other) => other.order === flight.order && other.rules.size !== "" && width(other) > width(flight)) ||
			!reasons.set(flight.id, "smaller"),
	);

	const sold = widest.filter((flight) => voiceOf(flight) > 0);
	const voices = sold.reduce((sum, flight) => sum + voiceOf(flight), 0);
	const paid = widest.filter((flight) => flight.tier !== "house" && voiceOf(flight) === 0);
	const house = widest.filter((flight) => flight.tier === "house");
	let rest = voices >= 100 ? [] : paid.length > 0 ? paid : house;
	if (rest !== paid) paid.forEach((flight) => reasons.set(flight.id, "full"));
	if (rest !== house) house.forEach((flight) => reasons.set(flight.id, "house"));
	const unseen = rest.filter((flight) => !shown.includes(flight.creative));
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
