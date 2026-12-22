/**
 * Count: served, seen and clicked, each once for each token.
 *
 * A message lists every event so far for its token, and only the ones not yet
 * counted are added. The token's row and the totals change in one D1
 * transaction, so copies arriving together, or out of order, count once. They
 * all count on the day the showing was decided.
 */

import { ready } from "./schema.ts";
import { allows, type Site, type SiteRow, toSite } from "./sites.ts";
import { dayIn } from "./time.ts";
import { hash, LIFE, open, SERVED_WITHIN, type Showing } from "./tokens.ts";

/** The most of one kind a flight counts in a day: far above a real day, so it only stops a flood. */
export const CEILING = 20000;

/** The seconds a message is in view before it counts as seen. A click is no sooner. */
const SEEN_AFTER = 1;

/** The most refusals tallied in a day for one reason and flight. */
const REFUSED_TALLY = 100000;

/** How long a token's row is kept: longer than any token can count. */
const REMEMBER = LIFE + 3600;

const EVENTS = ["served", "seen", "click"];

/**
 * What a message says happened, or null when it can't be read. A click was
 * seen, and anything seen was served, whatever the message left out. Pure.
 */
export function read(body: unknown): { token: string; seen: boolean; click: boolean } | null {
	if (typeof body !== "object" || body === null) return null;
	const { v, token, events } = body as Record<string, unknown>;
	if (v !== 1 || typeof token !== "string" || !Array.isArray(events) || events.length === 0 || events.length > EVENTS.length) return null;
	if (!events.every((event) => EVENTS.includes(event as string))) return null;
	const click = events.includes("click");
	return { token, seen: click || events.includes("seen"), click };
}

/** Count a message, or count why it was refused. */
export async function count(db: D1Database, body: unknown, origin: string | null, now: number, ceiling = CEILING): Promise<void> {
	const secret = await ready(db);
	const message = read(body);
	const showing = message && (await open(message.token, secret));
	if (!message || !showing) {
		await refuse(db, now, null, null, message ? "bad-token" : "unreadable");
		return;
	}

	const site = await siteOf(db, showing.site, now);
	const age = now - showing.issued;
	if (!site || !allows(site, origin)) return refuse(db, now, site, showing, "another-site");
	if (age > LIFE) return refuse(db, now, site, showing, "expired");

	// The day it was decided on, so what is seen or clicked after midnight stays with its showing.
	const day = dayIn(showing.issued, site.time_zone);
	const token = await hash(message.token);
	// Sooner than any reader could: only the showing itself counts.
	const early = message.seen && age < SEEN_AFTER;
	if (early) await refuse(db, now, site, showing, "too-soon");
	const seen = Number(message.seen && !early);
	const click = Number(message.click && !early);
	const today = [day, showing.placement, showing.flight] as const;

	await db.batch([
		// Too late to be served, a token without a row counts nothing.
		db.prepare("INSERT INTO used_tokens (hash, issued) SELECT ?, ? WHERE ? ON CONFLICT DO NOTHING").bind(token, showing.issued, Number(age <= SERVED_WITHIN)),
		db
			.prepare(
				`INSERT INTO refused (day, site_id, flight_id, reason, refused)
				SELECT ?1, ?2, ?3, reason, 1 FROM (
					SELECT CASE
						WHEN u.hash IS NULL THEN 'expired'
						WHEN u.served = 1 AND u.seen >= ?5 AND u.clicks >= ?6 THEN 'repeat'
						WHEN (u.served = 0 AND t.served >= ?8) OR (u.seen < ?5 AND t.seen >= ?8) OR (u.clicks < ?6 AND t.clicks >= ?8) THEN 'ceiling'
					END AS reason
					FROM (SELECT 1) LEFT JOIN used_tokens u ON u.hash = ?4
					LEFT JOIN totals t ON t.day = ?1 AND t.placement_id = ?7 AND t.flight_id = ?3
				) WHERE reason IS NOT NULL
				ON CONFLICT DO UPDATE SET refused = refused + 1 WHERE refused < ${REFUSED_TALLY}`,
			)
			.bind(day, site.id, showing.flight, token, seen, click, showing.placement, ceiling),
		db
			.prepare(
				`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks)
				SELECT ?1, ?2, ?3, ?4, ?5,
					u.served = 0 AND COALESCE(t.served, 0) < ?9,
					u.seen < ?7 AND COALESCE(t.seen, 0) < ?9,
					u.clicks < ?8 AND COALESCE(t.clicks, 0) < ?9
				FROM used_tokens u LEFT JOIN totals t ON t.day = ?1 AND t.placement_id = ?2 AND t.flight_id = ?3
				WHERE u.hash = ?6 AND (u.served = 0 OR u.seen < ?7 OR u.clicks < ?8)
				ON CONFLICT DO UPDATE SET served = served + excluded.served, seen = seen + excluded.seen, clicks = clicks + excluded.clicks`,
			)
			.bind(...today, site.id, showing.creative, token, seen, click, ceiling),
		db
			.prepare("UPDATE used_tokens SET served = 1, seen = MAX(seen, ?2), clicks = MAX(clicks, ?3) WHERE hash = ?1 AND (served = 0 OR seen < ?2 OR clicks < ?3)")
			.bind(token, seen, click),
	]);
}

/** Tally a refusal. Its site and flight are named only by a token of ours, so a sender can't make rows up. */
async function refuse(db: D1Database, now: number, site: Site | null, showing: Showing | null, reason: string): Promise<void> {
	await db
		.prepare(
			`INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES (?, ?, ?, ?, 1)
			ON CONFLICT DO UPDATE SET refused = refused + 1 WHERE refused < ${REFUSED_TALLY}`,
		)
		.bind(dayIn(now, site?.time_zone ?? "UTC"), site?.id ?? 0, showing?.flight ?? 0, reason)
		.run();
}

const sites = new WeakMap<D1Database, Map<number, { site: Site | null; at: number }>>();

/** A site's domains and time zone, kept for a minute: counting needs nothing fresher. */
async function siteOf(db: D1Database, id: number, now: number): Promise<Site | null> {
	const kept = sites.get(db) ?? new Map<number, { site: Site | null; at: number }>();
	sites.set(db, kept);
	const found = kept.get(id);
	if (found && now - found.at < 60) return found.site;
	const row = await db.prepare("SELECT * FROM sites WHERE id = ?").bind(id).first<SiteRow>();
	const site = row ? toSite(row) : null;
	kept.set(id, { site, at: now });
	return site;
}

/** Forget tokens too old to come back, a bounded batch at a time. */
export async function purge(db: D1Database, now: number): Promise<void> {
	await ready(db);
	await db.prepare("DELETE FROM request_senders WHERE day < ?").bind(new Date(now * 1000).toISOString().slice(0, 10)).run();
	for (let turn = 0; turn < 20; turn++) {
		const { meta } = await db
			.prepare("DELETE FROM used_tokens WHERE hash IN (SELECT hash FROM used_tokens WHERE issued < ? LIMIT 5000)")
			.bind(now - REMEMBER)
			.run();
		if (meta.changes < 5000) return;
	}
}
