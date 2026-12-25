/**
 * What readers report about an ad. A report is one of a few fixed reasons for
 * a showing this server decided, so it names its flight by a token of ours and
 * holds no words a reader typed. Only totals are kept: how often an ad was
 * reported for a reason on a day. Nothing says who reported.
 */

import { alerting } from "./alerts.ts";
import { THANKS_ID } from "./engine.ts";
import { prove } from "./key.ts";
import { ready } from "./schema.ts";
import { allows, type SiteRow, toSite } from "./sites.ts";
import { dayIn } from "./time.ts";
import { hash, LIFE } from "./tokens.ts";

/** What a reader can say is wrong, in the words they press and the ones the operator reads. They only grow: websites and old scripts send them. */
export const REASONS: Record<string, string> = {
	misleading: "It is misleading",
	offensive: "It is offensive",
	broken: "It doesn’t work",
	unsuitable: "It doesn’t belong here",
};

/** The most reports one flight's ad takes in a day for one reason. More says nothing new. */
export const MOST_REPORTS = 1000;

/** How long a reported showing is remembered: as long as its token could come again. */
const REMEMBER = LIFE + 3600;

/** What a report says, or null when it can't be read. Pure. */
export function readReport(body: unknown): { token: string; reason: string } | null {
	if (typeof body !== "object" || body === null) return null;
	const { v, token, reason } = body as Record<string, unknown>;
	if (v !== 1 || typeof token !== "string" || typeof reason !== "string" || !Object.hasOwn(REASONS, reason)) return null;
	return { token, reason };
}

/**
 * Keep a report, once for each showing, and tell the operator about the first one a flight gets in a day.
 * Says whether it was kept, for the tests: a sender is answered the same either way.
 */
export async function report(db: D1Database, body: unknown, origin: string | null, now: number, server: string, bot = false): Promise<boolean> {
	await ready(db);
	const sent = readReport(body);
	const showing = sent && (await prove(db, sent.token));
	if (!sent || !showing || showing.flight === THANKS_ID || bot || now - showing.issued > LIFE) return false;
	const row = await db.prepare("SELECT * FROM sites WHERE id = ?").bind(showing.site).first<SiteRow>();
	const site = row && toSite(row);
	if (!site?.enabled || !site.why || !allows(site, origin)) return false;

	const day = dayIn(showing.issued, site.time_zone);
	const [, kept] = await db.batch([
		db.prepare("INSERT INTO reported_tokens (hash, issued) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(await hash(sent.token), showing.issued),
		db
			.prepare(
				`INSERT INTO reader_reports (day, site_id, placement_id, flight_id, creative_id, reason, reports)
				SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1 WHERE changes() > 0
				ON CONFLICT DO UPDATE SET reports = reports + 1 WHERE reports < ${MOST_REPORTS}`,
			)
			.bind(day, site.id, showing.placement, showing.flight, showing.creative, sent.reason),
		// Once a day for a flight: the admin has the count.
		alerting(
			db,
			{
				subject: `A reader reported an ad on ${site.name}`,
				text: `A reader of ${site.name} reported the ad of flight #${showing.flight}: ${REASONS[sent.reason].toLowerCase()}.\n\nNothing was changed. Look at it, and at what else was reported today: ${server}/_emdash/admin/plugins/flight/flights?id=${showing.flight}`,
			},
			now,
			{ sql: "(SELECT SUM(reports) FROM reader_reports WHERE day = ?4 AND flight_id = ?5) = 1", values: [day, showing.flight] },
		),
	]);
	return kept.meta.changes > 0;
}

/** Forget the showings that can't be reported again. */
export async function forgetReported(db: D1Database, now: number): Promise<void> {
	await db
		.prepare("DELETE FROM reported_tokens WHERE issued < ?")
		.bind(now - REMEMBER)
		.run();
}

/** What readers reported about a flight's ads: a reason, how often, and the last day. */
export interface Reported {
	flight_id: number;
	reason: string;
	reports: number;
	last: string;
}

/** How far back the admin shows reports, in days. */
export const REPORTED_DAYS = 30;

/** What was reported since a day, about one flight or on some sites (all of them without), the latest first. */
export async function reported(db: D1Database, since: string, of: { flight: number } | { sites?: number[] }): Promise<Reported[]> {
	const where = "flight" in of ? "flight_id = ?2" : of.sites ? "site_id IN (SELECT value FROM json_each(?2))" : "?2 IS NULL";
	const { results } = await db
		.prepare(
			`SELECT flight_id, reason, SUM(reports) AS reports, MAX(day) AS last FROM reader_reports WHERE day >= ?1 AND ${where}
			GROUP BY flight_id, reason ORDER BY last DESC, reports DESC LIMIT 200`,
		)
		.bind(since, "flight" in of ? of.flight : of.sites ? JSON.stringify(of.sites) : null)
		.all<Reported>();
	return results;
}

/** The reasons and how often, in words: "it is misleading (3), it doesn’t work (1)". Pure. */
export const sayReported = (some: Pick<Reported, "reason" | "reports">[]): string =>
	some.map((one) => `${(REASONS[one.reason] ?? one.reason).toLowerCase()} (${one.reports.toLocaleString("en-US")})`).join(", ");
