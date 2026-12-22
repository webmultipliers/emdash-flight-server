/**
 * The deciding rules: which flight a placement shows, and why.
 *
 * Everything here is pure. tests/fixtures/explain.json has cases for it.
 */

import { ruledOut, type Rules, type Visit } from "./pages.ts";

/** From the one that wins first. */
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
 * when the day began, spread over the days it has left. Without a goal, or
 * without a last day to spread it to, there is nothing to pace.
 */
export function spentBy({ goal, served, last_day, last_served }: Delivery, ends: string, today: string): Spent {
	if (goal <= 0) return null;
	if (served >= goal) return "goal";
	if (ends === "" || ends < today) return null;
	const now = last_day === today ? last_served : 0;
	const days = Math.round((Date.parse(ends) - Date.parse(today)) / 86400000) + 1;
	return now >= Math.ceil((goal - served + now) / days) ? "pace" : null;
}

export interface Candidate {
	id: number;
	order: number;
	creative: number;
	tier: string;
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

export type Reason = "invalid" | "not-started" | "ended" | "goal" | "pace" | "except" | "page" | "device" | "size" | "lower-tier" | "any-page" | "smaller" | "shown" | "in";

/** Why a flight is out before tiers are weighed, or null when it may run today for this visit. */
export function outBy(flight: Candidate, today: string, visit: Visit): Reason | null {
	if (!TIERS.includes(flight.tier) || flight.share <= 0 || flight.problems.length > 0) return "invalid";
	if (flight.starts > today) return "not-started";
	if (flight.ends !== "" && flight.ends < today) return "ended";
	return flight.spent ?? ruledOut(flight.rules, visit);
}

export interface Explanation {
	reasons: Map<number, Reason>;
	pool: Candidate[];
}

/**
 * Every flight considered and why it is in or out. The pool is the highest
 * tier that has any; within it, those aimed at this page when there are any,
 * otherwise the ones that run anywhere; of one order's banners, the widest there
 * is room for; and creatives the page doesn't show
 * yet while any remain.
 */
export function explain(flights: Candidate[], today: string, visit: Visit, shown: number[] = []): Explanation {
	const reasons = new Map<number, Reason>();
	const live = flights.filter((flight) => {
		const reason = outBy(flight, today, visit);
		if (reason) reasons.set(flight.id, reason);
		return !reason;
	});

	const tier = TIERS.find((one) => live.some((flight) => flight.tier === one));
	let pool = live.filter((flight) => flight.tier === tier || !reasons.set(flight.id, "lower-tier"));

	const aimed = pool.filter((flight) => flight.rules.pages.length > 0);
	if (aimed.length > 0) {
		pool.filter((flight) => !aimed.includes(flight)).forEach((flight) => reasons.set(flight.id, "any-page"));
		pool = aimed;
	}

	const width = (flight: Candidate) => Number(flight.rules.size.split("x")[0]);
	const smaller = pool.filter((flight) => flight.rules.size !== "" && pool.some((other) => other.order === flight.order && width(other) > width(flight)));
	smaller.forEach((flight) => reasons.set(flight.id, "smaller"));
	pool = pool.filter((flight) => !smaller.includes(flight));

	const unseen = pool.filter((flight) => !shown.includes(flight.creative));
	if (unseen.length > 0) {
		pool.filter((flight) => !unseen.includes(flight)).forEach((flight) => reasons.set(flight.id, "shown"));
		pool = unseen;
	}
	pool.forEach((flight) => reasons.set(flight.id, "in"));

	return { reasons, pool };
}

/**
 * One weighted draw.
 *
 * @param random A whole number from 1 to the total, both included.
 */
export function pick(pool: Candidate[], random: (total: number) => number): Candidate | null {
	const total = pool.reduce((sum, flight) => sum + flight.share, 0);
	if (total < 1) return null;
	let mark = random(total);
	for (const flight of pool) {
		mark -= flight.share;
		if (mark <= 0) return flight;
	}
	return null;
}

/** A fair whole number from 1 to the total. */
export function draw(total: number): number {
	const limit = Math.floor(0x1_0000_0000 / total) * total;
	const number = new Uint32Array(1);
	do crypto.getRandomValues(number);
	while (number[0] >= limit);
	return (number[0] % total) + 1;
}
