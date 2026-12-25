/**
 * Whether readers still see the ads of a placement. A new theme can push a
 * slot far down, hide it or cover it: its ads are still served, and nobody
 * sees them. So once a day the part of a placement's ads that was seen is
 * compared with the same placement's last weeks. watch.ts tells the operator.
 *
 * Fake traffic looks the same, many served and few seen, and nothing here can
 * tell the two apart. Nothing is paused.
 */

import { ready } from "./schema.ts";
import { addDays } from "./time.ts";

/** How many days it looks back. */
const DAYS = 28;
/** How many served ads the latest days need, and how many days are put together to have them. */
const ENOUGH = 200;
const TOGETHER = 3;
/** What the days before need, so that they say what is usual: served ads, days, and the part of them that was seen. */
const USUAL = { served: 500, days: 7, part: 0.1 };
/** Below which part of the usual it is far below, and from which part on it is right again. */
const FAR = 0.5;
const RIGHT = 0.7;
/** Hours after a day began in UTC until it is over everywhere, with time for its last ads to be seen. */
const SETTLED = 38;

/** What one placement served and what was seen of it on one day. */
export interface Day {
	day: string;
	served: number;
	seen: number;
}
/** A placement whose ads are hardly seen: since which day, and the part that was seen before and is now, from 0 to 1. */
export interface Unseen {
	since: string;
	was: number;
	now: number;
}

const partOf = (days: Day[]): number => days.reduce((so, one) => so + one.seen, 0) / Math.max(1, servedIn(days));
const servedIn = (days: Day[]): number => days.reduce((so, one) => so + one.served, 0);

/**
 * Whether a placement's ads are seen far less than usual. Pure.
 *
 * @param days Its days, the latest first.
 * @param before What was found the last time. What was usual then stays that, or a slot that is hidden for weeks would become usual.
 */
export function unseenIn(days: Day[], before?: Unseen): Unseen | null {
	const many = [1, 2, 3].slice(0, TOGETHER).find((some) => servedIn(days.slice(0, some)) >= ENOUGH);
	// Too few to tell, so whatever was said last stays.
	if (!many) return before ?? null;
	const now = partOf(days.slice(0, many));
	if (before) return now < before.was * RIGHT ? { ...before, now } : null;
	const rest = days.slice(many);
	const was = partOf(rest);
	if (rest.length < USUAL.days || servedIn(rest) < USUAL.served || was < USUAL.part || now >= was * FAR) return null;
	// The day it began is the first of the days in a row that are far below.
	let last = many - 1;
	while (last + 1 < days.length && partOf([days[last + 1]]) < was * FAR) last++;
	while (last > 0 && partOf([days[last]]) >= was * FAR) last--;
	return { since: days[last].day, was, now };
}

/** The placements whose ads are hardly seen, by their IDs. The days are read once each day, and kept until the next. */
export async function takeSight(db: D1Database, now: number): Promise<Map<number, Unseen>> {
	await ready(db);
	const kept = await db.prepare("SELECT value FROM meta WHERE key = 'sight'").first<{ value: string }>();
	const { day = "", low = {} } = JSON.parse(kept?.value ?? "{}") as { day?: string; low?: Record<string, Unseen> };
	const latest = new Date((now - SETTLED * 3600) * 1000).toISOString().slice(0, 10);
	const toMap = (some: Record<string, Unseen>) => new Map(Object.entries(some).map(([id, one]) => [Number(id), one]));
	if (day >= latest) return toMap(low);
	const { results } = await db
		.prepare(
			"SELECT placement_id AS id, day, SUM(served) AS served, SUM(seen) AS seen FROM totals WHERE day > ?1 AND day <= ?2 AND served > 0 GROUP BY placement_id, day ORDER BY day DESC",
		)
		.bind(addDays(latest, -DAYS), latest)
		.all<Day & { id: number }>();
	const found: Record<string, Unseen> = {};
	for (const [id, days] of Map.groupBy(results, (one) => one.id)) {
		const its = unseenIn(days, low[id]);
		if (its) found[id] = its;
	}
	await db
		.prepare("INSERT INTO meta (key, value) VALUES ('sight', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
		.bind(JSON.stringify({ day: latest, low: found }))
		.run();
	return toMap(found);
}
