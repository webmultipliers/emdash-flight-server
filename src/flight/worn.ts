/**
 * Whether readers click an ad far less than in its own first days. Many have
 * seen it often by then, and the operator can tell the sponsor while there is
 * time for another one. It only says what has been, tells nobody by itself and
 * changes nothing.
 *
 * Most ads get few clicks, and a few more or less mean nothing. So it is said
 * only where chance is no likely reason, and only the places where the ad was
 * shown both then and now are compared.
 */

import { HOLDS } from "./ads.ts";
import { ready } from "./schema.ts";
import { BY_AD } from "./sums.ts";
import { addDays, brief } from "./time.ts";

/** How many days are the first ones, and how many the latest. */
const WINDOW = 14;
/** How many clicks the first days need, and the latest would have had if nothing had changed. */
const ENOUGH = 40;
/** Below which part of the first days' rate it is far below. */
const FAR = 0.6;
/** How many times its usual spread a difference has to be, so that it is hardly chance. */
const SURE = 2.5;

/** What an ad did in one placement in some days. */
export interface Did {
	placement: number;
	seen: number;
	clicks: number;
}
/** The part of its seen showings that was clicked, then and now, from 0 to 1. */
export interface Worn {
	was: number;
	now: number;
}

/** Whether an ad is clicked far less than in its first days. Pure. */
export function wornIn(first: Did[], latest: Did[]): Worn | null {
	const both = latest.flatMap((now) => first.filter((one) => one.placement === now.placement && one.seen > 0 && now.seen > 0).map((was) => ({ was, now })));
	const sum = (each: (one: (typeof both)[number]) => number) => both.reduce((so, one) => so + each(one), 0);
	const seen = sum(({ now }) => now.seen);
	const clicks = sum(({ now }) => now.clicks);
	// The clicks it would have had at the rate each place had at first, and how far off that can be by chance.
	const due = sum(({ was, now }) => (now.seen * was.clicks) / was.seen);
	const spread = Math.sqrt(sum(({ was, now }) => ((now.seen * was.clicks) / was.seen) * (1 + now.seen / was.seen)));
	if (sum(({ was }) => was.clicks) < ENOUGH || due < ENOUGH || clicks > due * FAR || due - clicks < spread * SURE) return null;
	return { was: due / seen, now: clicks / seen };
}

/** That about one ad, with the first days, or null when there is nothing to say. Since its words or picture were changed it is another ad. */
export async function wornOf(db: D1Database, creative: number, now: number, sites?: number[]): Promise<(Worn & { from: string; to: string }) | null> {
	await ready(db);
	const latest = addDays(new Date(now * 1000).toISOString().slice(0, 10), -1);
	const flights = `SELECT id FROM flights WHERE ${HOLDS("?1")}`;
	// Its first day in each flight that has it, wherever that day names it. It stops at the first one, so a long run costs no more.
	const first = (table: string) => `(SELECT day FROM ${table} WHERE flight_id = f.id AND creative_id = ?1 ORDER BY day LIMIT 1)`;
	const began = await db
		.prepare(
			`SELECT MAX(COALESCE(MIN(MIN(COALESCE(${first("totals")}, '9999'), COALESCE(${first("ad_totals")}, '9999'))), '9999'),
				COALESCE((SELECT date(MAX(ended), 'unixepoch', '+1 day') FROM creative_words WHERE creative_id = ?1), '')) AS day FROM flights f WHERE f.id IN (${flights})`,
		)
		.bind(creative)
		.first<{ day: string }>();
	const from = began?.day ?? "9999";
	// The two have no day in common.
	if (from === "9999" || addDays(from, WINDOW * 2) > latest) return null;
	const did = (since: string, until: string) =>
		db
			.prepare(
				`SELECT placement_id AS placement, SUM(seen) AS seen, SUM(clicks) AS clicks FROM ${BY_AD}
				WHERE flight_id IN (${flights}) AND creative_id = ?1 AND day BETWEEN ?2 AND ?3 ${sites ? `AND site_id IN (${sites.map(Number).join(", ")})` : ""} GROUP BY placement_id`,
			)
			.bind(creative, since, until);
	const [then, lately] = await db.batch([did(from, addDays(from, WINDOW - 1)), did(addDays(latest, 1 - WINDOW), latest)]);
	const worn = wornIn(then.results as unknown as Did[], lately.results as unknown as Did[]);
	return worn && { ...worn, from, to: addDays(from, WINDOW - 1) };
}

/** That in words, with both numbers. Pure. */
export function sayWorn({ was, now, from, to }: Worn & { from: string; to: string }): string {
	const percent = (part: number) => `${(part * 100).toFixed(part < 0.1 ? 1 : 0)}%`;
	return `From ${brief(from)} to ${brief(to)}, its first two weeks as it is now, ${percent(was)} of the showings that were seen were clicked. In the last two weeks it was ${percent(now)}, in the same places. Many readers have probably seen it often. Suggest another ad to the sponsor: it can take turns with this one, or take its place.`;
}
