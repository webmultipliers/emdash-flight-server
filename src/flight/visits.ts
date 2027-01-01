/**
 * How often a site's page for sponsors and its media kit are opened, and how
 * often somebody begins the form: totals of a day, UTC, and nothing else.
 * Nobody is told apart, so one person who comes twice counts twice. Requests
 * aren't counted here, because each is a record.
 */

import { isBot } from "./bots.ts";
import { ready } from "./schema.ts";
import { addDays, dayIn } from "./time.ts";

/** The pages, by the name in the table. */
export type Visited = "offer" | "kit";

/** What came of a site's pages for sponsors. */
export interface Visits {
	/** How often its page for sponsors was opened, and its media kit. */
	offer: number;
	kit: number;
	/** How often somebody began to fill in the form, and how many sent it. */
	begun: number;
	sent: number;
}

/** For how many days it is said, and for how many it is kept. */
export const VISITED_DAYS = 30;
const KEPT_DAYS = 400;

/** Whether somebody opened a page, as far as a request says: no program that names itself, and no browser that loads a page ahead. */
export const isVisit = (request: Request): boolean =>
	request.method === "GET" && !isBot(request.headers.get("User-Agent")) && !/prefetch|prerender/.test(request.headers.get("Sec-Purpose") ?? "");

/** Whether a request to a page for sponsors opens the page itself. What the page asks for while it is open, and the word that someone is on the list, are no visits. */
export const opensOffer = (request: Request): boolean => {
	const { searchParams } = new URL(request.url);
	return isVisit(request) && !["price", "try", "listed"].some((one) => searchParams.has(one));
};

/** Add one. A site whose page for sponsors is off has none. */
export async function addVisit(db: D1Database, key: string, page: Visited, what: "opened" | "begun", now: number): Promise<void> {
	await ready(db);
	await db
		.prepare(
			`INSERT INTO page_visits (site_id, page, day, ${what}) SELECT id, ?2, ?3, 1 FROM sites WHERE key = ?1 AND enabled = 1 AND selling = 1
			ON CONFLICT (site_id, page, day) DO UPDATE SET ${what} = ${what} + 1`,
		)
		.bind(key, page, dayIn(now, "UTC"))
		.run();
}

/** What came of a site's pages lately. A request made from a proposal didn't come through them. */
export async function visitsOf(db: D1Database, site: number, now: number): Promise<Visits> {
	await ready(db);
	const since = addDays(dayIn(now, "UTC"), 1 - VISITED_DAYS);
	const found = await db
		.prepare(
			`SELECT COALESCE(SUM(CASE page WHEN 'offer' THEN opened END), 0) AS offer, COALESCE(SUM(CASE page WHEN 'kit' THEN opened END), 0) AS kit,
				COALESCE(SUM(begun), 0) AS begun,
				(SELECT COUNT(*) FROM sponsor_requests WHERE site_id = ?1 AND at >= unixepoch(?2) AND agreed NOT LIKE '%"proposal":true%') AS sent
			FROM page_visits WHERE site_id = ?1 AND day >= ?2`,
		)
		.bind(site, since)
		.first<Visits>();
	return found as Visits;
}

/** Forget the days nobody asks about any more. */
export const forgetVisits = (db: D1Database, now: number): Promise<unknown> =>
	db
		.prepare("DELETE FROM page_visits WHERE day < ?")
		.bind(addDays(dayIn(now, "UTC"), -KEPT_DAYS))
		.run();
