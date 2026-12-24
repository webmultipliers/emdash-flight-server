/**
 * What the last 30 days say about a price: how a placement did beside the usual
 * one of its site, and what a package's share of them came to. Pure. It only
 * tells what has been: nothing here says anything about days to come.
 */

import { parts } from "./pages.ts";
import { LATELY, type Lately, type Package, type Placement } from "./store.ts";
import { addDays, span } from "./time.ts";

/** How many placements a site needs before one of them can be called usual. */
const ENOUGH = 3;

export const period = (today: string) => span(addDays(today, 1 - LATELY), today);

/** One number of a placement and of the usual one. Shares are in percent, and null where nothing was served. */
export interface Beside {
	what: "asked" | "served" | "seen" | "clicked";
	its: number | null;
	usual: number | null;
}
export interface Compared {
	rows: Beside[];
	/** How many placements the usual one is from, this one too. */
	from: number;
	/** The days, in words. */
	days: string;
}

/** The one in the middle, or halfway between the two there. */
function median(numbers: number[]): number | null {
	if (numbers.length === 0) return null;
	const sorted = [...numbers].sort((a, b) => a - b);
	const half = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

const FACTS: Record<Beside["what"], (did: Lately) => number | null> = {
	asked: (did) => did.requests,
	served: (did) => did.served,
	seen: (did) => (did.served > 0 ? (did.seen / did.served) * 100 : null),
	clicked: (did) => (did.served > 0 ? (did.clicks / did.served) * 100 : null),
};

/** A placement beside its site's median one, each number by itself. Null when there is too little to compare. */
export function compared(placement: Placement, placements: Placement[], did: Map<number, Lately>, today: string): Compared | null {
	const its = did.get(placement.id);
	const some = placements.filter((one) => one.site_id === placement.site_id).flatMap((one) => did.get(one.id) ?? []);
	const long = some.filter((one) => one.whole);
	if (!its?.whole || long.length < ENOUGH) return null;
	return {
		rows: (Object.keys(FACTS) as Beside["what"][]).map((what) => ({
			what,
			its: FACTS[what](its),
			usual: median(long.map(FACTS[what]).filter((one) => one !== null)),
		})),
		from: long.length,
		days: period(today),
	};
}

/** To two digits, because the exact number would say more than anyone knows. */
export const about = (many: number): string => {
	const step = 10 ** Math.max(0, Math.floor(Math.log10(many)) - 1);
	return (Math.round(many / step) * step).toLocaleString("en-US");
};

/**
 * What a package's share of the last 30 days came to, in one sentence with those
 * days. Empty where it can't be known: without a share of its own, for some pages
 * only, because requests are counted by placement, or without 30 days to look at.
 */
export function sayShare(
	one: Pick<Package, "voice" | "pages" | "choose" | "placements" | "days">,
	did: Map<number, Lately>,
	today: string,
	only?: number,
): string {
	const ids = only === undefined ? parts(one.placements).map(Number) : [only];
	const some = ids.map((id) => did.get(id));
	if (one.voice <= 0 || one.pages !== "" || one.choose || some.length === 0 || some.some((each) => !each?.whole)) return "";
	const asked = some.reduce((so, each) => so + (each?.requests ?? 0), 0);
	const part = Math.round((asked * one.voice) / 100);
	if (part === 0) return "";
	return `From ${period(today)}, ${one.voice}% would have been about ${about(part)} of the ${asked.toLocaleString("en-US")} times a page asked for an ad.${
		one.days === LATELY ? "" : ` That is for all ${LATELY} days, and this package has ${one.days}.`
	}`;
}
