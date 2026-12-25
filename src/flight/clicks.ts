/**
 * Tracked links: for a sponsored post or a podcast episode, where Flight draws
 * nothing and can only count who comes.
 *
 * Programs open links before people do, and often look like a browser. No one
 * sign tells them apart, so several do: a burst from one place, and a bot that
 * says what it is. What looks automatic is counted apart, and the rest is
 * called an estimate everywhere it is said.

 *
 * To see those signs, a visit is kept for some minutes, with its sender
 * scrambled for that day. settle() then adds it to the day's totals and
 * deletes it.
 */

import { isBot } from "./bots.ts";
import { isWebAddress } from "./creative.ts";
import { within } from "./scope.ts";
import { ready } from "./schema.ts";
import { TALLIED } from "./sites.ts";
import { addDays, dayIn } from "./time.ts";
import { campaignOf, tagged } from "./utm.ts";
import { asWords } from "./words.ts";

/** What a mention can be. */
export const PLACES: Record<string, string> = { post: "A sponsored post", episode: "A podcast episode" };

/** The last part of a tracked link: made by the server, or a word someone can say in a podcast. */
export const LINK_KEY = /^(?!sponsor$)[a-z0-9][a-z0-9-]{2,39}$/;
/** Where a tracked link is. */
export const goAddress = (server: string, key: string): string => `${server}/go/${key}`;

/** How long one sender's visits are looked at together, in seconds. */
const TOGETHER = 600;
/** This many visits by one sender in this many seconds are a burst. */
const BURST = 3;
const BURST_WITHIN = 10;
/** The longest a visit waits for its sender to be quiet, in seconds. */
const LONGEST_WAIT = 7200;
const MOST_VISITS = 20000;

export const CLICKS_NOTE = asWords(
	"Clicks on these links are an estimate. Programs open links before people do, so clicks that look automatic are shown apart: they came in a burst, from a known bot. The same reader again within ten minutes counts once. What was reached is as the publisher’s own tool says.",
);

/** What a link's address is made from. */
export interface Leads {
	kind: string;
	/** The post's or episode's own title. */
	name: string;
	day: string;
	/** Where it goes when it has no ad. */
	link: string;
	/** Its ad's link, and whether it gets the site's tags. */
	url: string | null;
	tags: number | null;
	site: string;
	utm: string;
	order: number;
	campaign: string;
}

/** The address a tracked link opens, with its site's UTM tags, or empty when there is none yet. */
export function leadsTo({ kind, name, day, link, url, tags, site, utm, order, campaign }: Leads): string {
	const to = url || link;
	if (!isWebAddress(to)) return "";
	const slug = [name || kind, day]
		.join(" ")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return tagged(to, url && !tags ? "" : utm, { site, placement: slug, order: campaignOf({ id: order, campaign }) });
}

/** In SQL: a mention with what its address is made from, and where and when it is out. */
const LINKED = `SELECT m.id, m.kind, m.name, m.day, m.link, c.url, c.tags,
	COALESCE(s.key, '') AS site, COALESCE(s.utm, '') AS utm, COALESCE(s.time_zone, 'UTC') AS time_zone, COALESCE(s.ceiling, 20000) AS ceiling, o.id AS "order", o.campaign
	FROM mentions m JOIN orders o ON o.id = m.order_id LEFT JOIN creatives c ON c.id = m.creative_id
	LEFT JOIN sites s ON s.id = m.site_id`;

export interface Followed {
	to: string;
	/** Keep the visit. Null when it isn't to be counted. */
	keep: ((sender: string, browser: string) => Promise<unknown>) | null;
}

/**
 * Find where a tracked link goes, and whether following it counts. It goes
 * there whatever became of the order: the link is out where people find it.
 */
export async function follow(db: D1Database, key: string, request: Request, now: number): Promise<Followed | null> {
	await ready(db);
	const one = await db.prepare(`${LINKED} WHERE m.key = ?`).bind(key).first<Leads & { id: number; time_zone: string; ceiling: number }>();
	const to = one ? leadsTo(one) : "";
	if (!one || to === "") return null;
	const today = dayIn(now, one.time_zone);
	// Before it is out, only the people who make it follow it. It can be out a day early.
	const early = today < addDays(one.day || today, -1);
	if (request.method !== "GET" || early) return { to, keep: null };
	const headers = request.headers;
	const fetched = /prefetch|prerender/.test(`${headers.get("Sec-Purpose") ?? ""} ${headers.get("Purpose") ?? ""}`);
	const sign = fetched || isBot(headers.get("User-Agent")) ? "bot" : "";
	return {
		to,
		keep: (sender, browser) =>
			db
				.prepare(
					// A flood has an end: for one link in a day, and for all that wait to be added up.
					`INSERT INTO link_visits (mention_id, issue_id, day, at, sender, browser, sign) SELECT ?1, 0, ?2, ?3, ?4, ?5, ?6
					WHERE COALESCE((SELECT clicks + automatic + repeats FROM link_totals WHERE mention_id = ?1 AND day = ?2), 0) < ?7
					AND COALESCE((SELECT MAX(id) FROM link_visits) - (SELECT MIN(id) FROM link_visits), 0) < ${MOST_VISITS}`,
				)
				.bind(one.id, today, now, sender, browser, sign, one.ceiling * TALLIED)
				.run(),
	};
}

/** One time a tracked link was followed. */
export interface Visit {
	id: number;
	mention_id: number;
	day: string;
	at: number;
	sender: string;
	browser: string;
	/** What was known when it came: "bot" says it is one. */
	sign: string;
}

export type Verdict = "click" | "automatic" | "repeat";

/** What each visit was. Pure. */
export function judge(visits: Visit[]): Map<number, Verdict> {
	const verdicts = new Map<number, Verdict>();
	for (const its of Map.groupBy(visits, (one) => `${one.sender} ${one.mention_id}`).values()) {
		its.sort((a, b) => a.at - b.at);
		const last = new Map<string, number>();
		for (const [at, one] of its.entries()) {
			const automatic =
				one.sign !== "" ||
				// It is one of three in a row that came within ten seconds.
				its.slice(Math.max(0, at - BURST + 1), at + 1).some((first, back) => {
					const end = its[Math.max(0, at - BURST + 1) + back + BURST - 1];
					return end !== undefined && end.at - first.at <= BURST_WITHIN;
				});
			if (automatic) {
				verdicts.set(one.id, "automatic");
				continue;
			}
			const reader = `${one.browser} ${one.mention_id}`;
			const before = last.get(reader);
			last.set(reader, before !== undefined && one.at - before <= TOGETHER ? before : one.at);
			verdicts.set(one.id, before !== undefined && one.at - before <= TOGETHER ? "repeat" : "click");
		}
	}
	return verdicts;
}

/** Add the visits whose senders are quiet to the totals, and forget them. */
export async function settle(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const { results } = await db.prepare(`SELECT * FROM link_visits ORDER BY id LIMIT ${MOST_VISITS}`).all<Visit>();
	if (results.length === 0) return;
	const over = now - TOGETHER;
	const done = [...Map.groupBy(results, (one) => one.sender).values()].flatMap((its) => {
		const [first, last] = [Math.min(...its.map((one) => one.at)), Math.max(...its.map((one) => one.at))];
		if (last < over) return its;
		// One that is never quiet, such as an office, isn't waited for.
		return first < now - LONGEST_WAIT ? its.filter((one) => one.at < over) : [];
	});
	if (done.length === 0) return;
	const verdicts = judge(done);
	const totals = [...Map.groupBy(done, (one) => `${one.mention_id} ${one.day}`).values()].flatMap((its) => {
		const many = (what: Verdict) => its.filter((one) => verdicts.get(one.id) === what).length;
		const row = { mention_id: its[0].mention_id, day: its[0].day, clicks: many("click"), automatic: many("automatic"), repeats: many("repeat") };
		return row.clicks + row.automatic + row.repeats > 0 ? [row] : [];
	});
	const ids = JSON.stringify(done.map((one) => one.id));
	await db.batch([
		// Two at the same moment add them once: the second finds none left.
		...totals.map((one) =>
			db
				.prepare(
					`INSERT INTO link_totals (mention_id, day, clicks, automatic, repeats) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM link_visits WHERE id = ?6)
					ON CONFLICT DO UPDATE SET clicks = clicks + excluded.clicks, automatic = automatic + excluded.automatic, repeats = repeats + excluded.repeats`,
				)
				.bind(one.mention_id, one.day, one.clicks, one.automatic, one.repeats, done[0].id),
		),
		db.prepare("DELETE FROM link_visits WHERE id IN (SELECT value FROM json_each(?))").bind(ids),
	]);
}

/** What a tracked link did. */
export interface Clicked {
	clicks: number;
	automatic: number;
}

/** A mention in a report: where it was, and what came of it. */
export interface Tracked extends Clicked {
	mention_id: number;
	sponsor: string;
	kind: string;
	/** The post's or episode's title. */
	name: string;
	/** The day it was out. */
	day: string;
	/** A post's or an episode's own address, or empty. */
	url: string;
	/** What the operator's own tool says, or 0 when they haven't said. */
	reach: number;
}

/** What the mentions of one order, one sponsor or everyone did in some days: each one that was out or clicked by then. */
export async function tracked(db: D1Database, of: { order?: number; sponsor?: number; sites?: number[] }, from: string, to: string): Promise<Tracked[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT * FROM (
				SELECT m.id AS mention_id, p.name AS sponsor, m.kind, m.name, m.day, m.url, m.reach,
					(SELECT COALESCE(SUM(clicks), 0) FROM link_totals WHERE mention_id = m.id AND day BETWEEN ?1 AND ?2) AS clicks,
					(SELECT COALESCE(SUM(automatic), 0) FROM link_totals WHERE mention_id = m.id AND day BETWEEN ?1 AND ?2) AS automatic
				FROM mentions m JOIN orders o ON o.id = m.order_id JOIN sponsors p ON p.id = o.sponsor_id
				WHERE (?3 = 0 OR m.order_id = ?3) AND (?4 = 0 OR o.sponsor_id = ?4) AND o.status NOT IN ('draft', 'cancelled')${of.sites ? ` AND m.id IN (${within("mentions", of.sites)})` : ""}
			) WHERE day BETWEEN ?1 AND ?2 OR clicks + automatic > 0 ORDER BY day DESC, mention_id LIMIT 1000`,
		)
		.bind(from, to, of.order ?? 0, of.sponsor ?? 0)
		.all<Tracked>();
	return results;
}

/** What every mention did so far, for the screens. */
export async function clicksSoFar(db: D1Database, mentions: number[]): Promise<Map<number, Clicked>> {
	await ready(db);
	const { results } = await db
		.prepare(
			"SELECT mention_id AS id, SUM(clicks) AS clicks, SUM(automatic) AS automatic FROM link_totals WHERE mention_id IN (SELECT value FROM json_each(?)) GROUP BY mention_id",
		)
		.bind(JSON.stringify(mentions))
		.all<Clicked & { id: number }>();
	return new Map(results.map(({ id, ...one }) => [id, one]));
}

export interface ClickDay extends Clicked {
	day: string;
	repeats: number;
}

/** One mention's days with anything counted, the latest first. */
export async function clickDays(db: D1Database, mention: number): Promise<ClickDay[]> {
	const { results } = await db
		.prepare("SELECT day, clicks, automatic, repeats FROM link_totals WHERE mention_id = ? ORDER BY day DESC LIMIT 366")
		.bind(mention)
		.all<ClickDay>();
	return results;
}
