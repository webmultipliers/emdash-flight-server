/**
 * How much of a placement's traffic each listed page, topic and word had.
 * It is counted from the questions pages ask anyway: all of them while a
 * placement is asked little on a day, and one in ten after that, which counts
 * for ten. So it is an estimate, it costs an ad next to nothing, and it is only
 * a day's totals: nothing says which reader was on which page.
 *
 * It says what was, never what will be.
 */

import type { Page } from "./pages.ts";
import { listOf } from "./scope.ts";
import { addDays, dayIn } from "./time.ts";

/** How many of a placement's questions on a day are all looked at, and one in how many after that. */
export const COUNT_ALL = 200;
export const ONE_IN = 10;
/** The most listed pages one question counts for. */
const MOST = 20;
/** With fewer questions than this, a part of them says nothing. */
export const ENOUGH = 100;

/** A placement that was asked: its number, how often so far today, and what fits the page each time it was asked now. */
export interface Asked {
	placement: number;
	so: number;
	/** How many questions this one stands for, once only some are written (tally.ts). */
	each?: number;
	pages: string[][];
}

/** Which rows a question adds, and how much. Pure. */
export function sampled(asked: Asked[], listed: Set<string>, random: () => number): [placement: number, page: string, times: number][] {
	const rows = new Map<string, [number, string, number]>();
	for (const { placement, so, each = 1, pages } of asked)
		for (const keys of pages) {
			const weight = so <= COUNT_ALL ? 1 : random() < 1 / ONE_IN ? ONE_IN : 0;
			if (weight === 0) continue;
			for (const page of [...new Set(keys)].filter((key) => listed.has(key)).slice(0, MOST)) {
				const row = rows.get(`${placement} ${page}`) ?? [placement, page, 0];
				row[2] += weight * each;
				rows.set(`${placement} ${page}`, row);
			}
		}
	return [...rows.values()];
}

/** The days and pages of every site, joined to what was counted. A page counts from the day after it was listed, which is the first whole one. */
const COUNTED = `sites s CROSS JOIN json_each(s.pages) j CROSS JOIN placements p ON p.site_id = s.id
	CROSS JOIN page_totals t ON t.placement_id = p.id AND t.page = json_extract(j.value, '$.key')`;

/** How many rows that wrote on the last days, for usage.ts. */
export const PAGE_ROWS = `SELECT t.day, SUM(MIN(t.times, ${COUNT_ALL}) + MAX(0, t.times - ${COUNT_ALL}) / ${ONE_IN}) AS many FROM ${COUNTED} WHERE t.day >= ? GROUP BY t.day`;

/** What one page had of a placement's traffic: about how often it was asked for an ad there, of how often in all, from a day on. */
export interface Part {
	times: number;
	asked: number;
	since: string;
}

/**
 * That for each placement and each page its site lists, over some days.
 *
 * @param pages The ones that are wanted, or none for all.
 */
export async function partsOn(
	db: D1Database,
	{ from, to }: { from: string; to: string },
	{ site = 0, sites, pages }: { site?: number; sites?: number[]; pages?: string[] } = {},
): Promise<Map<number, Map<string, Part>>> {
	const its = `(?3 = 0 OR s.id = ?3) AND ${sites ? `s.id IN ${listOf(sites)}` : "1 = 1"} AND s.pages <> '[]'`;
	const wanted = pages ? JSON.stringify(pages) : null;
	const [listed, asked] = await db.batch([
		db
			.prepare(
				`SELECT p.id, json_extract(j.value, '$.key') AS page, json_extract(j.value, '$.since') AS since,
					(SELECT SUM(times) FROM page_totals t WHERE t.placement_id = p.id AND t.page = json_extract(j.value, '$.key') AND t.day > MAX(json_extract(j.value, '$.since'), ?1) AND t.day <= ?2) AS times
				FROM sites s CROSS JOIN json_each(s.pages) j CROSS JOIN placements p ON p.site_id = s.id
				WHERE ${its} AND json_extract(j.value, '$.since') < ?2 AND (?4 IS NULL OR json_extract(j.value, '$.key') IN (SELECT value FROM json_each(?4)))`,
			)
			.bind(addDays(from, -1), to, site, wanted),
		db
			.prepare(
				`SELECT placement_id AS id, day, requests FROM requests
				WHERE day BETWEEN ?1 AND ?2 AND requests > 0 AND placement_id IN (SELECT p.id FROM placements p JOIN sites s ON s.id = p.site_id WHERE ${its})`,
			)
			.bind(from, to, site),
	]);
	const days = Map.groupBy(asked.results as { id: number; day: string; requests: number }[], (one) => one.id);
	const found = new Map<number, Map<string, Part>>();
	for (const { id, page, since, times } of listed.results as { id: number; page: string; since: string; times: number | null }[]) {
		const first = since >= from ? addDays(since, 1) : from;
		const all = (days.get(id) ?? []).reduce((so, one) => so + (one.day >= first ? one.requests : 0), 0);
		if (all === 0) continue;
		// One in ten can come to a little more than there was.
		const its = found.get(id) ?? new Map<string, Part>();
		found.set(id, its.set(page, { times: Math.min(times ?? 0, all), asked: all, since: first }));
	}
	return found;
}

/** The same page in several placements. */
export const inAll = (some: Part[]): Part =>
	some.reduce((so, one) => ({ times: so.times + one.times, asked: so.asked + one.asked, since: one.since > so.since ? one.since : so.since }), {
		times: 0,
		asked: 0,
		since: "",
	});

/** A part in words, such as "about 12%". Empty where there were too few questions to say. */
export function sayPart({ times, asked }: Pick<Part, "times" | "asked">): string {
	if (asked < ENOUGH) return "";
	const part = (times / asked) * 100;
	return times === 0 ? "none" : part < 1 ? "under 1%" : `about ${Math.round(part)}%`;
}

/** Say since when the pages on a site's list are counted: those that were there already, and the new ones from today on. */
export const dated = (pages: Page[], before: Page[], today: string): Page[] =>
	pages.map(({ key, name }) => ({ key, name, since: before.find((one) => one.key === key)?.since ?? today }));

/** The same for every page that nothing says it of. */
export const sinceNow = (db: D1Database, now: number): D1PreparedStatement =>
	db
		.prepare(
			`UPDATE sites SET pages = (SELECT json_group_array(json_set(value, '$.since', COALESCE(json_extract(value, '$.since'), ?))) FROM json_each(sites.pages))
			WHERE EXISTS (SELECT 1 FROM json_each(sites.pages) WHERE json_extract(value, '$.since') IS NULL)`,
		)
		.bind(dayIn(now, "UTC"));
