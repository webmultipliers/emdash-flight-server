/**
 * Whether a website still asks for ads as it usually does. Every hour keeps
 * how often each placement was asked for, for eight days, so a placement is
 * compared with itself at the same hours of the last seven days.
 *
 * It is only called quiet when the same hours always had plenty, so a night,
 * a weekend or a site with few readers is no alarm. watch.ts tells the operator.
 *
 * A rush is the other way around: far more requests in an hour than usual. It
 * can be a program that calls itself a browser, or a popular article, and only
 * the operator can tell. The bar is high, because an alarm that goes off on
 * good days is soon ignored.
 */

import { ready } from "./schema.ts";
import { TALLIED } from "./sites.ts";
import { addDays, dayIn } from "./time.ts";

/** The days a placement is compared with. */
const DAYS = 7;
/** How many requests the same hours had on every one of those days, before none at all means something. */
const PLENTY = 20;
/** The shortest silence worth a word, in hours, so a short outage is none. */
const SHORTEST = 2;
/** The longest it looks back, in hours. A longer silence is found by the day (watch.ts). */
const LONGEST = 24;
/** How many times the usual an hour has, and how many requests at least, before it is a rush. */
const FAR = 5;
const RUSH = 500;
/** How many hours without one end a rush, so that one which comes and goes is told once. */
const CALM = 24;

/** Where the hour of the last look is kept, beside the counts it found. */
const LOOKED = "looked";

type Hour = { hour: number; placement_id: number; asked: number };
type Counted = { day: string; placement_id: number; requests: number; full: number; time_zone: string };

export interface Pulse {
	/** How many hours some placements, taken together, have been quiet, or 0. */
	quiet(placements: number[]): number;
	/** Whether a page asked for one of them since the last look. */
	asked(placements: number[]): boolean;
	/** What a rush in the last hour had, and the most such an hour usually has. Null when there is none. */
	rush(placement: number): { asked: number; usual: number } | null;
	/** Whether one that was told isn't over: the last day had such an hour. */
	rushing(placement: number): boolean;
}

/** Whether one is quiet, from what each hour had. Pure. */
export function quietFor(asked: (hour: number) => number, now: number): number {
	const same = Array.from({ length: DAYS }, () => 0);
	for (let back = 0; back < LONGEST; back++) {
		if (asked(now - back) > 0) return 0;
		for (let day = 1; day <= DAYS; day++) same[day - 1] += asked(now - back - day * 24);
		if (back + 1 >= SHORTEST && Math.min(...same) >= PLENTY) return back + 1;
	}
	return 0;
}

/**
 * Whether one hour of a placement had far more requests than usual, from what each hour had. Pure.
 *
 * Usual is the most that the same hour had on the last seven days, or an even
 * part of the busiest of those days, so a few readers at night are no reason.
 */
export function rushIn(asked: (hour: number) => number, hour: number): { asked: number; usual: number } | null {
	const now = asked(hour);
	if (now < RUSH) return null;
	let usual = 0;
	for (let day = 1; day <= DAYS; day++) {
		let whole = 0;
		for (let back = 0; back < 24; back++) whole += asked(hour - (day - 1) * 24 - 1 - back);
		// New, or hardly ever asked for: nothing says what is usual.
		if (whole < PLENTY) return null;
		usual = Math.max(usual, asked(hour - day * 24), Math.ceil(whole / 24));
	}
	return now >= usual * FAR ? { asked: now, usual } : null;
}

/** Keep what was asked for since the last hour, and say what is quiet. Asked twice in an hour, it adds up. */
export async function takePulse(db: D1Database, now: number): Promise<Pulse> {
	await ready(db);
	const hour = Math.floor(now / 3600);
	// Days are the sites' own, and a day in any time zone is over within two days.
	const since = addDays(new Date(now * 1000).toISOString().slice(0, 10), -2);
	const [counted, last] = await db.batch([
		db
			.prepare(
				`SELECT r.day, r.placement_id, r.requests, r.requests >= s.ceiling * ${TALLIED} AS full, s.time_zone
				FROM requests r JOIN placements p ON p.id = r.placement_id JOIN sites s ON s.id = p.site_id WHERE r.day >= ? AND r.requests > 0`,
			)
			.bind(since),
		db.prepare("SELECT value FROM meta WHERE key = 'pulse'"),
	]);
	const before = JSON.parse((last.results as { value: string }[])[0]?.value ?? "null") as Record<string, number> | null;
	const current = Object.fromEntries((counted.results as Counted[]).map((one) => [`${one.placement_id} ${one.day}`, one.requests]));
	const more = new Map<number, number>();
	// After hours without a look, this one's hour would hold what came in all of them.
	const steady = before !== null && hour - (before[LOOKED] ?? 0) <= 1;
	// The first look only learns where the counts are.
	if (before)
		for (const [key, requests] of Object.entries(current)) {
			const id = Number(key.split(" ")[0]);
			const added = requests - (before[key] ?? 0);
			if (added > 0) more.set(id, (more.get(id) ?? 0) + added);
		}
	// Past the most that is tallied in a day, nothing says whether it was asked for. That is no silence.
	for (const one of counted.results as Counted[])
		if (before && one.full && one.day === dayIn(now, one.time_zone) && !more.has(one.placement_id)) more.set(one.placement_id, 1);
	const [, , , kept] = await db.batch([
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('pulse', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(JSON.stringify({ ...current, [LOOKED]: hour })),
		db
			.prepare(
				"INSERT INTO pulse (hour, placement_id, asked) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2) WHERE true ON CONFLICT DO UPDATE SET asked = asked + excluded.asked",
			)
			.bind(hour, JSON.stringify([...more])),
		db.prepare("DELETE FROM pulse WHERE hour < ?").bind(hour - (DAYS + 1) * 24),
		db.prepare("SELECT hour, placement_id, asked FROM pulse"),
	]);
	const hours = new Map((kept.results as Hour[]).map((one) => [`${one.placement_id} ${one.hour}`, one.asked]));
	const of = (id: number) => (each: number) => hours.get(`${id} ${each}`) ?? 0;
	return {
		rush: (id) => (steady ? rushIn(of(id), hour) : null),
		rushing: (id) => Array.from({ length: CALM }, (_, back) => hour - back).some((each) => rushIn(of(id), each)),
		quiet: (placements) => quietFor((each) => placements.reduce((so, id) => so + (hours.get(`${id} ${each}`) ?? 0), 0), hour),
		asked: (placements) => placements.some((id) => more.has(id)),
	};
}
