/**
 * Previews: a link that shows one creative in place, on a real page of a
 * site, before it goes live. Nothing on it is counted.
 *
 * The link's token rides after the #, which browsers send to no server. It
 * names the creative and when it ends, and is signed. A creative has one link
 * at a time: its token works only while the creative still holds the same end.
 */

import { type Ad, type Fields, served } from "./creative.ts";
import { ready } from "./schema.ts";
import { allows, KEY, type SiteRow, toSite } from "./sites.ts";
import { sign, signed } from "./tokens.ts";

export const PREVIEW_DAYS = 14;
export const FRAGMENT = "flight-preview";

export async function previewToken(db: D1Database, creative: number, ends: number): Promise<string> {
	const body = `preview.${creative}.${ends}`;
	return `${creative}.${ends}.${await sign(body, await ready(db))}`;
}

/** The creative a link shows on this site, or null when the link or the asker isn't good. */
export async function preview(db: D1Database, body: unknown, origin: string | null, now: number): Promise<{ ok: true; format: string; fields: Fields } | null> {
	if (typeof body !== "object" || body === null) return null;
	const { v, site: key, token } = body as Record<string, unknown>;
	const found = typeof token === "string" ? /^(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64})$/.exec(token) : null;
	if (v !== 1 || typeof key !== "string" || !KEY.test(key) || !found) return null;
	const [creative, ends] = [Number(found[1]), Number(found[2])];
	if (ends <= now || !(await signed(`preview.${creative}.${ends}`, found[3], await ready(db)))) return null;

	const [sites, ads] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		db.prepare("SELECT * FROM creatives WHERE id = ? AND preview_ends = ?").bind(creative, ends),
	]);
	const [row, ad] = [(sites.results as SiteRow[])[0], (ads.results as Ad[])[0]];
	return row && ad && allows(toSite(row), origin) ? { ok: true, format: ad.format, fields: served(ad) } : null;
}
