/**
 * Previews: a link that shows one creative in place, on a real page of a
 * site, before it goes live. Nothing on it is counted.
 *
 * The link's token rides after the #, which browsers send to no server. It
 * names the creative and when it ends, and is signed. A creative has one link
 * at a time: its token works only while the creative still holds the same end,
 * and until the key that signed it is dropped (key.ts).
 */

import { HOLDS } from "./ads.ts";
import { type Ad, type Fields, served } from "./creative.ts";
import { keyOf, ours } from "./key.ts";
import { allows, KEY, type SiteRow, toSite } from "./sites.ts";
import { sign } from "./tokens.ts";
import { campaignOf, tagged } from "./utm.ts";

export const PREVIEW_DAYS = 14;
export const FRAGMENT = "flight-preview";

export async function previewToken(db: D1Database, creative: number, ends: number): Promise<string> {
	const body = `preview.${creative}.${ends}`;
	return `${creative}.${ends}.${await sign(body, await keyOf(db))}`;
}

/** The creative a link shows on this site, or null when the link or the asker isn't good. */
export async function preview(db: D1Database, body: unknown, origin: string | null, now: number): Promise<{ ok: true; format: string; fields: Fields } | null> {
	if (typeof body !== "object" || body === null) return null;
	const { v, site: key, token } = body as Record<string, unknown>;
	const found = typeof token === "string" ? /^(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64})$/.exec(token) : null;
	if (v !== 1 || typeof key !== "string" || !KEY.test(key) || !found) return null;
	const [creative, ends] = [Number(found[1]), Number(found[2])];
	if (ends <= now || !(await ours(db, `preview.${creative}.${ends}`, found[3]))) return null;

	const [sites, ads, flights] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		db.prepare("SELECT * FROM creatives WHERE id = ? AND preview_ends = ?").bind(creative, ends),
		// Where it is booked on this site, for its link's tags.
		db
			.prepare(
				`SELECT p.key AS placement, o.id, o.campaign FROM flights f JOIN placements p ON p.id = f.placement_id JOIN orders o ON o.id = f.order_id
				WHERE f.order_id IN (SELECT id FROM orders WHERE sponsor_id = (SELECT sponsor_id FROM creatives WHERE id = ?1)) AND ${HOLDS("?1")} AND p.site_id = (SELECT id FROM sites WHERE key = ?2)
				ORDER BY f.id DESC LIMIT 1`,
			)
			.bind(creative, key),
	]);
	const [row, ad] = [(sites.results as SiteRow[])[0], (ads.results as (Ad & { tags: number })[])[0]];
	const booked = (flights.results as { placement: string; id: number; campaign: string }[])[0];
	if (!row || !ad || !allows(toSite(row), origin)) return null;
	const filling = { site: row.key, placement: booked?.placement ?? "preview", order: booked ? campaignOf(booked) : "preview" };
	return { ok: true, format: ad.format, fields: { ...served(ad), url: tagged(ad.url, ad.tags ? row.utm : "", filling) } };
}
