/**
 * Whether a website still asks for ads as it usually does. Every hour keeps
 * how often each placement was asked for, for eight days, so a placement is
 * compared with itself at the same hours of the last seven days.
 *
 * It is only called quiet when the same hours always had plenty, so a night,
 * a weekend or a site with few readers is no alarm. watch.ts tells the operator.
 */

import { ready } from "./schema.ts";
import { addDays } from "./time.ts";

/** The days a placement is compared with. */
const DAYS = 7;
/** How many requests the same hours had on every one of those days, before none at all means something. */
const PLENTY = 20;
/** The shortest silence worth a word, in hours, so a short outage is none. */
const SHORTEST = 2;
/** The longest it looks back, in hours. A longer silence is found by the day (watch.ts). */
const LONGEST = 24;

type Hour = { hour: number; placement_id: number; asked: number };
type Counted = { day: string; placement_id: number; requests: number };

export interface Pulse {
	/** How many hours some placements, taken together, have been quiet, or 0. */
	quiet(placements: number[]): number;
	/** Whether a page asked for one of them since the last look. */
	asked(placements: number[]): boolean;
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

/** Keep what was asked for since the last hour, and say what is quiet. Asked twice in an hour, it adds up. */
export async function takePulse(db: D1Database, now: number): Promise<Pulse> {
	await ready(db);
	const hour = Math.floor(now / 3600);
	// Days are the sites' own, and a day in any time zone is over within two days.
	const since = addDays(new Date(now * 1000).toISOString().slice(0, 10), -2);
	const [counted, last] = await db.batch([
		db.prepare("SELECT day, placement_id, requests FROM requests WHERE day >= ? AND requests > 0").bind(since),
		db.prepare("SELECT value FROM meta WHERE key = 'pulse'"),
	]);
	const before = JSON.parse((last.results as { value: string }[])[0]?.value ?? "null") as Record<string, number> | null;
	const current = Object.fromEntries((counted.results as Counted[]).map((one) => [`${one.placement_id} ${one.day}`, one.requests]));
	const more = new Map<number, number>();
	// The first look only learns where the counts are.
	if (before)
		for (const [key, requests] of Object.entries(current)) {
			const id = Number(key.split(" ")[0]);
			const added = requests - (before[key] ?? 0);
			if (added > 0) more.set(id, (more.get(id) ?? 0) + added);
		}
	const [, , , kept] = await db.batch([
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('pulse', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(JSON.stringify(current)),
		db
			.prepare(
				"INSERT INTO pulse (hour, placement_id, asked) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2) WHERE true ON CONFLICT DO UPDATE SET asked = asked + excluded.asked",
			)
			.bind(hour, JSON.stringify([...more])),
		db.prepare("DELETE FROM pulse WHERE hour < ?").bind(hour - (DAYS + 1) * 24),
		db.prepare("SELECT hour, placement_id, asked FROM pulse"),
	]);
	const hours = new Map((kept.results as Hour[]).map((one) => [`${one.placement_id} ${one.hour}`, one.asked]));
	return {
		quiet: (placements) => quietFor((each) => placements.reduce((so, id) => so + (hours.get(`${id} ${each}`) ?? 0), 0), hour),
		asked: (placements) => placements.some((id) => more.has(id)),
	};
}
