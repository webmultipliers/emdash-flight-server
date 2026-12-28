/**
 * What each ad of a flight did on all the days that are over, as one row. So
 * a screen, or a decision about a flight with a goal, adds up a few days and
 * not a year of them, because each row that is read is billed.
 *
 * It only repeats `totals` and `ad_totals`: the days up to the one kept in
 * `meta` are in it, and the later ones are read as they are. Without it, or
 * after an older version ran for a while, every number is the same.
 */

import { ready } from "./schema.ts";
import { addDays } from "./time.ts";

/** What each ad did itself, by day. In `totals` a flight's day names its first ad and holds all of them. */
export const BY_AD = `(
	SELECT day, site_id, placement_id, flight_id, creative_id, served, seen, clicks, seconds, timed FROM totals
	UNION ALL SELECT a.day, t.site_id, a.placement_id, a.flight_id, a.creative_id, a.served, a.seen, a.clicks, a.seconds, a.timed
		FROM ad_totals a JOIN totals t ON t.day = a.day AND t.placement_id = a.placement_id AND t.flight_id = a.flight_id
	UNION ALL SELECT a.day, t.site_id, a.placement_id, a.flight_id, t.creative_id, -a.served, -a.seen, -a.clicks, -a.seconds, -a.timed
		FROM ad_totals a JOIN totals t ON t.day = a.day AND t.placement_id = a.placement_id AND t.flight_id = a.flight_id
)`;

/** How long ago a day has to be before nothing is added to it. An ad counts for a day after it was shown, and a day is over within two anywhere. */
const SETTLED = 3;

/** In SQL: the last day that is added up. */
export const SUMMED = "(SELECT COALESCE(MAX(value), '') FROM meta WHERE key = 'summed')";

/** In SQL: all that some flights ever counted of served, seen or clicks. Which ones is `= f.id`, or `IN (...)`. */
export const TOTAL = (what: "served" | "seen" | "clicks", flights: string): string =>
	`((SELECT COALESCE(SUM(${what}), 0) FROM sums WHERE flight_id ${flights}) + (SELECT COALESCE(SUM(${what}), 0) FROM totals WHERE flight_id ${flights} AND day > ${SUMMED}))`;

/** In SQL: what each ad did in some flights, in one or more parts. */
export const DID = (flights: string): string => `(
	SELECT flight_id, site_id, creative_id, served, seen, clicks FROM sums WHERE flight_id ${flights}
	UNION ALL SELECT flight_id, site_id, creative_id, served, seen, clicks FROM ${BY_AD} WHERE flight_id ${flights} AND day > ${SUMMED}
)`;

/** Add up the days that are settled since the last time, all of them or none. Once a day there are some. */
export async function sumUp(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const until = addDays(new Date(now * 1000).toISOString().slice(0, 10), -SETTLED);
	const before = await db.prepare(`SELECT ${SUMMED} AS day`).first<{ day: string }>();
	if (before && before.day >= until) return;
	await db.batch([
		db
			.prepare(
				`INSERT INTO sums (flight_id, creative_id, site_id, served, seen, clicks)
				SELECT flight_id, creative_id, site_id, SUM(served), SUM(seen), SUM(clicks) FROM ${BY_AD} WHERE day > ${SUMMED} AND day <= ?1 GROUP BY flight_id, creative_id, site_id
				ON CONFLICT DO UPDATE SET served = served + excluded.served, seen = seen + excluded.seen, clicks = clicks + excluded.clicks`,
			)
			.bind(until),
		db.prepare("INSERT INTO meta (key, value) VALUES ('summed', ?1) ON CONFLICT (key) DO UPDATE SET value = MAX(value, excluded.value)").bind(until),
	]);
}
