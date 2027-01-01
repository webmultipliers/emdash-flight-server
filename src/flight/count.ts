/**
 * Count: served, seen and clicked, each once for each token.
 *
 * Each row written is billed, and a free Cloudflare plan stops at 100,000 a
 * day. A message writes two: the one its token is remembered in, with up to 24
 * others, and the day's total.
 *
 * What a reader did in the ad besides, such as pressing its second card, is a
 * third row, and only where it was done (acts.ts).
 *
 * A message lists every event so far for its token, and only the ones not yet
 * counted are added. The token's row and the totals change in one D1
 * transaction, so copies arriving together, or out of order, count once. They
 * all count on the day the showing was decided.
 */

import { forgetVisits } from "./visits.ts";
import { forgetAsked } from "./asked.ts";
import { forgetFailed } from "./failed.ts";
import { forgetDrawn, minuteOf } from "./drawn.ts";
import { tidyNotes } from "./notes.ts";
import { tidyTemplates } from "./templates.ts";
import { ACT, markOf } from "./acts.ts";
import { THANKS_ID } from "./engine.ts";
import { forgetFollowed } from "./follow.ts";
import { forgetTold } from "./outcomes.ts";
import { dropOldKeys, prove } from "./key.ts";
import { KEPT_YEARS } from "./political.ts";
import { forgetProposals } from "./proposals.ts";
import { forgetProspects } from "./prospects.ts";
import { forgetReported } from "./reports.ts";
import { FORGET } from "./requests.ts";
import { ready } from "./schema.ts";
import { allows, type Site, type SiteRow, toSite } from "./sites.ts";
import { counts, REFUSED_EXACT, steps } from "./tally.ts";
import { addDays, dayIn } from "./time.ts";
import { aboutIt, forgetCrowds } from "./judged.ts";
import { isHost } from "./networks.ts";
import { barred, readRules, type Rules, RULES_OF, type Sender } from "./rules.ts";
import { forgetMail } from "./mail.ts";
import { forgetWaiting } from "./waiting.ts";
import { LIFE, OPEN, rowOf, SERVED_WITHIN, type Showing } from "./tokens.ts";

/** The seconds a message is in view before it counts as seen. A click is no sooner. */
const SEEN_AFTER = 1;

/** One more refusal, for a reason and flight on a day. */
const ONE_MORE = `ON CONFLICT DO UPDATE SET refused = refused + ${steps("refused", REFUSED_EXACT)} WHERE ${counts("refused", REFUSED_EXACT)}`;

/** How long a token's row is kept: longer than any token can count. */
const REMEMBER = LIFE + 3600;

/**
 * What was counted for a token, as `u` in a statement: whether there is
 * anything, whether it was seen and clicked, and whether what else was done
 * is there already. Its row holds a short piece of text for each thing that
 * was counted, so only pieces are ever added:
 * `<mark>;` for served, then `<mark>s;`, `<mark>c;` and one such as `<mark>.card:2;`.
 * Behind the first comes `<mark>@…;`, which says what it was and where it came from, for the look at it an hour later (judged.ts).
 */
const TOGETHER = `(SELECT 1 AS found, instr(tokens, ?4 || 's;') > 0 AS seen, instr(tokens, ?4 || 'c;') > 0 AS clicks, instr(tokens, ?13) > 0 AS did, instr(tokens, ?4 || 'x;') > 0 AS out
	FROM used_together WHERE name = ?14 AND instr(tokens, ?4) > 0)`;
const REMEMBERED = `INSERT INTO used_together (name, tokens)
	SELECT ?14, ?4 || ';' || ?8 || iif(?5, ?4 || 's;', '') || iif(?6, ?4 || 'c;', '') || ?13
	WHERE (?11 OR EXISTS (SELECT 1 FROM used_together WHERE name = ?14 AND instr(tokens, ?4) > 0))
	ON CONFLICT DO UPDATE SET tokens = tokens || iif(instr(tokens, ?4) = 0, ?4 || ';' || ?8, '') || iif(?5 AND instr(tokens, ?4 || 's;') = 0, ?4 || 's;', '')
		|| iif(?6 AND instr(tokens, ?4 || 'c;') = 0, ?4 || 'c;', '') || iif(instr(tokens, ?13) = 0, ?13, '')
	WHERE instr(tokens, ?4) = 0 OR (?5 AND instr(tokens, ?4 || 's;') = 0) OR (?6 AND instr(tokens, ?4 || 'c;') = 0) OR instr(tokens, ?13) = 0`;

const EVENTS = ["served", "seen", "click"];

/** The most seconds in view that one showing counts. What is longer says little more, and one tab left open would outweigh a day. */
export const MOST_TIME = 10;

/**
 * What a message says happened, or null when it can't be read. A click was
 * seen, and anything seen was served, whatever the message left out. Pure.
 */
export function read(body: unknown): { token: string; seen: boolean; click: boolean; time: number; act: string; automated: boolean } | null {
	if (typeof body !== "object" || body === null) return null;
	const { v, token, events, time, act = "", automated } = body as Record<string, unknown>;
	if (v !== 1 || typeof token !== "string" || !Array.isArray(events) || events.length === 0 || events.length > EVENTS.length) return null;
	if (!events.every((event) => EVENTS.includes(event as string))) return null;
	if (typeof act !== "string" || (act !== "" && !ACT.test(act))) return null;
	const click = events.includes("click");
	// Nobody does anything in an ad they don't see.
	const seen = click || act !== "" || events.includes("seen");
	// Whole seconds in view, for what was seen. Anything else says nothing, and the showing counts as before.
	const timed = seen && typeof time === "number" && Number.isInteger(time) && time >= SEEN_AFTER;
	return { token, seen, click, time: timed ? Math.min(time, MOST_TIME) : 0, act, automated: automated === true };
}

/** Whether this message's time counts: it comes with the showing's seen, which counts once, so its time does too. */
const TIMED = "(?12 > 0 AND COALESCE(u.seen, 0) < ?5)";

/** Count a message, or count why it was refused. `network` is the number of the one it came from, such as a phone company's: how each network's showings went is looked at an hour later (judged.ts). */
export async function count(
	db: D1Database,
	body: unknown,
	origin: string | null,
	now: number,
	bot = false,
	network = 0,
	from: Omit<Sender, "network" | "automated"> = {},
): Promise<void> {
	await ready(db);
	const message = read(body);
	const showing = message && (await prove(db, message.token));
	const kept = showing && rowOf(message.token, showing.issued);
	if (!message || !showing || !kept) {
		await refuse(db, now, null, null, message ? "bad-token" : "unreadable");
		return;
	}

	// A thank-you names no flight, and nothing about it is counted.
	if (showing.flight === THANKS_ID) return;

	const site = await siteOf(db, showing.site, now);
	const age = now - showing.issued;
	if (!site || !allows(site, origin)) return refuse(db, now, site, showing, "another-site");
	if (bot) return refuse(db, now, site, showing, "bot");
	const { rules } = site;
	const out = barred(rules, { ...from, network, automated: message.automated }, isHost);
	if (out) return refuse(db, now, site, showing, out.reason);
	if (age > LIFE) return refuse(db, now, site, showing, "expired");

	// The day it was decided on, so what is seen or clicked after midnight stays with its showing.
	const day = dayIn(showing.issued, site.time_zone);
	// Sooner than any reader could: only the showing itself counts.
	const early = message.seen && age < SEEN_AFTER;
	if (early) await refuse(db, now, site, showing, "too-soon");
	const seen = Number(message.seen && !early);
	// Sooner than the operator lets a click count. What it shows stays counted.
	const quick = message.click && !early && age < rules.click_after;
	if (quick) await refuse(db, now, site, showing, "quick-click");
	const click = Number(message.click && !early && !quick);
	// Only where the site times its ads, and never longer than the showing is old.
	const time = site.timing && seen ? Math.min(message.time, Math.floor(age)) : 0;
	const act = early ? "" : message.act;
	/** How its row says that it was done. */
	const mark = act && `${kept.mark}.${markOf(act)};`;
	const values = [
		day,
		site.id,
		showing.flight,
		kept.mark,
		seen,
		click,
		showing.placement,
		aboutIt(kept.row, kept.mark, showing, network, age),
		showing.creative,
		showing.issued,
		Number(age <= SERVED_WITHIN),
		time,
		mark,
		kept.row,
		Number(isHost(network)),
		act,
		minuteOf(showing.issued),
		rules.day_most,
	] as const;
	/** A statement with the values it names, from ?1 to its last one. */
	const asking = (sql: string) => db.prepare(sql).bind(...values.slice(0, Math.max(...Array.from(sql.matchAll(/\?(\d+)/g), ([, at]) => Number(at)))));

	// ?1 day, ?2 site, ?3 flight, ?4 token, ?5 seen, ?6 click, ?7 placement, ?8 what it was, for the look at it later, ?9 creative, ?10 issued, ?11 in time to be served, ?12 seconds in view, ?13 what else was done, as its row says it, ?14 the row's name, ?15 from a hosting company, ?16 what else was done, ?17 the minute it was decided in, where a flight with a goal waits to hear of it, ?18 the most views a day, where there is a limit.
	// A token without a row has counted nothing yet. Too late to be served, it never will.
	const before = `(SELECT 1) LEFT JOIN ${TOGETHER} u ON 1 LEFT JOIN totals t ON t.day = ?1 AND t.placement_id = ?7 AND t.flight_id = ?3`;
	const waiting = asking(`UPDATE drawn SET so = so - 1 WHERE flight_id = ?3 AND minute = ?17 AND so > 0 AND ?11 AND (SELECT u.found FROM ${before}) IS NULL`);
	await db.batch([
		waiting,
		// One over the day's limit is remembered as that, so nothing about it counts later, and it is said once.
		...(rules.day_most > 0
			? [
					asking(
						`INSERT INTO used_together (name, tokens) SELECT ?14, ?4 || ';' || ?4 || 'x;' FROM ${before} WHERE u.found IS NULL AND ?11 AND t.served >= ?18
						ON CONFLICT DO UPDATE SET tokens = tokens || excluded.tokens`,
					),
					asking(`INSERT INTO refused (day, site_id, flight_id, reason, refused) SELECT ?1, ?2, ?3, 'ceiling', 1 WHERE changes() > 0 ${ONE_MORE}`),
				]
			: []),
		asking(
			`INSERT INTO refused (day, site_id, flight_id, reason, refused)
			SELECT ?1, ?2, ?3, reason, 1 FROM (
				SELECT CASE
					WHEN u.out THEN NULL
					WHEN u.found IS NULL AND NOT ?11 THEN 'expired'
					WHEN u.seen >= ?5 AND u.clicks >= ?6 AND u.did THEN 'repeat'
				END AS reason
				FROM ${before}
			) WHERE reason IS NOT NULL
			${ONE_MORE}`,
		),
		// The day's row names the first ad the flight counted. Another one is also counted apart, so results can be told for each.
		asking(
			`INSERT INTO ad_totals (day, placement_id, flight_id, creative_id, served, seen, clicks, seconds, timed)
			SELECT ?1, ?7, ?3, ?9,
				u.found IS NULL,
				COALESCE(u.seen, 0) < ?5,
				COALESCE(u.clicks, 0) < ?6,
				${TIMED} * ?12,
				${TIMED}
			FROM ${before}
			WHERE t.creative_id <> ?9 AND CASE WHEN u.found IS NULL THEN ?11 WHEN u.out THEN 0 ELSE u.seen < ?5 OR u.clicks < ?6 END
			ON CONFLICT DO UPDATE SET served = served + excluded.served, seen = seen + excluded.seen, clicks = clicks + excluded.clicks,
				seconds = seconds + excluded.seconds, timed = timed + excluded.timed`,
		),
		asking(
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks, seconds, timed, messages, hosted)
			SELECT ?1, ?7, ?3, ?2, ?9,
				u.found IS NULL,
				COALESCE(u.seen, 0) < ?5,
				COALESCE(u.clicks, 0) < ?6,
				${TIMED} * ?12,
				${TIMED},
				1,
				(u.found IS NULL) * ?15
			FROM ${before}
			WHERE CASE WHEN u.found IS NULL THEN ?11 WHEN u.out THEN 0 ELSE u.seen < ?5 OR u.clicks < ?6 END
			ON CONFLICT DO UPDATE SET served = served + excluded.served, seen = seen + excluded.seen, clicks = clicks + excluded.clicks,
				seconds = seconds + excluded.seconds, timed = timed + excluded.timed, messages = messages + 1, hosted = hosted + excluded.hosted`,
		),
		...(act
			? [
					asking(
						`INSERT INTO acts (creative_id, flight_id, act, day, today, times)
						SELECT ?9, ?3, ?16, ?1, 1, 1 FROM ${before} WHERE CASE WHEN u.found IS NULL THEN ?11 WHEN u.out THEN 0 ELSE NOT u.did END
						ON CONFLICT DO UPDATE SET times = times + 1, today = CASE WHEN excluded.day > day THEN 1 ELSE today + 1 END, day = MAX(day, excluded.day)`,
					),
				]
			: []),
		// The last, because the others ask what was there before it.
		asking(REMEMBERED),
	]);
}

/** Tally a refusal. Its site and flight are named only by a token of ours, so a sender can't make rows up. */
async function refuse(db: D1Database, now: number, site: Site | null, showing: Showing | null, reason: string): Promise<void> {
	await db
		.prepare(
			`INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES (?, ?, ?, ?, 1)
			${ONE_MORE}`,
		)
		.bind(dayIn(now, site?.time_zone ?? "UTC"), site?.id ?? 0, showing?.flight ?? 0, reason)
		.run();
}

type Ruled = Site & { rules: Rules };
const sites = new WeakMap<D1Database, Map<number, { site: Ruled | null; at: number }>>();

/** A site's domains, time zone and rules, kept for a minute: counting needs nothing fresher. */
async function siteOf(db: D1Database, id: number, now: number): Promise<Ruled | null> {
	const kept = sites.get(db) ?? new Map<number, { site: Ruled | null; at: number }>();
	sites.set(db, kept);
	const found = kept.get(id);
	if (found && now - found.at < 60) return found.site;
	const row = await db.prepare(`SELECT s.*, ${RULES_OF} FROM sites s WHERE s.id = ?`).bind(id).first<SiteRow & { rules: string | null }>();
	const site = row ? { ...toSite(row), rules: readRules(row.rules) } : null;
	kept.set(id, { site, at: now });
	return site;
}

/** Forget tokens too old to come back, a bounded batch at a time. */
export async function purge(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const steps: Record<string, () => Promise<unknown>> = {
		"old keys": () => dropOldKeys(db, now),
		"reported ads": () => forgetReported(db, now),
		"senders of requests": () =>
			db
				.prepare("DELETE FROM request_senders WHERE day < ?")
				.bind(new Date(now * 1000).toISOString().slice(0, 10))
				.run(),
		// Someone who was turned down isn't kept for good. One declined before 0.12.0 has only the day it was sent.
		"declined requests": () =>
			db
				.prepare("DELETE FROM sponsor_requests WHERE status = 'declined' AND MAX(answered, at) < ?")
				.bind(now - FORGET * 86400)
				.run(),
		"the waiting list": () => forgetWaiting(db, now),
		proposals: () => forgetProposals(db, now),
		"visits of the pages for sponsors": () => forgetVisits(db, now),
		prospects: () => forgetProspects(db, now),
		"emails about deleted requests": () =>
			db.prepare("DELETE FROM letters WHERE request_id <> 0 AND request_id NOT IN (SELECT id FROM sponsor_requests)").run(),
		"notices of political ads": () =>
			db
				.prepare("UPDATE orders SET notice = '' WHERE notice <> '' AND ends <> '' AND ends < ?")
				.bind(addDays(new Date(now * 1000).toISOString().slice(0, 10), -Math.ceil(KEPT_YEARS * 365.25)))
				.run(),
		notes: () => tidyNotes(db),
		templates: () => tidyTemplates(db, now),
		"messages about sales": () => forgetTold(db, now),
		"checked links": () => forgetFollowed(db, now),
		"readers of emails": () => forgetMail(db, now),
		"what was decided and never served": () => forgetDrawn(db, now),
		"which networks readers came from": () => forgetCrowds(db, now),
		"used tokens": () => forgetTokens(db, now),
		"failed answers": () => forgetFailed(db, now),
		"what AI apps asked for": () => forgetAsked(db, now),
	};
	// One that fails stops no other, and is said once all of them had their turn.
	const failed: string[] = [];
	for (const [what, step] of Object.entries(steps))
		await step().catch((error) => failed.push(`Not deleted: ${what}. ${error instanceof Error ? error.message : error}`));
	if (failed.length > 0) throw new Error(failed.join(" "));
}

/** Rows are found by their name, which begins with when they took their first token. They go in bounded batches. */
async function forgetTokens(db: D1Database, now: number): Promise<void> {
	const until = (now - REMEMBER - OPEN).toString(16).padStart(8, "0");
	for (let turn = 0; turn < 20; turn++) {
		const { meta } = await db.prepare("DELETE FROM used_together WHERE name IN (SELECT name FROM used_together WHERE name < ? LIMIT 5000)").bind(until).run();
		if (meta.changes < 5000) return;
	}
}
