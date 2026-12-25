/**
 * Previews: a link that shows one creative in place, on a real page of a
 * site, before it goes live. Nothing on it is counted.
 *
 * The link's token rides after the #, which browsers send to no server. It
 * names the creative and when it ends, and is signed. A creative has one link
 * at a time: its token works only while the creative still holds the same end,
 * and until the key that signed it is dropped (key.ts). A day behind the token
 * shows the ad as it is on that day. It isn't signed, because every day is part
 * of the ad that the link shows.
 */

import { HOLDS } from "./ads.ts";
import { type Ad, type Fields, served } from "./creative.ts";
import { keyOf, ours } from "./key.ts";
import { marked, POLITICAL } from "./decide.ts";
import { isAddress, keysAt } from "./pages.ts";
import { isAimed } from "./political.ts";
import { allows, homeOf, KEY, type Site, type SiteRow, toSite } from "./sites.ts";
import { sign } from "./tokens.ts";
import { dayIn, isDay, leftToday } from "./time.ts";
import { campaignOf, linked } from "./utm.ts";

export const PREVIEW_DAYS = 14;
export const FRAGMENT = "flight-preview";

export async function previewToken(db: D1Database, creative: number, ends: number): Promise<string> {
	const body = `preview.${creative}.${ends}`;
	return `${creative}.${ends}.${await sign(body, await keyOf(db))}`;
}

/**
 * Links for whoever answers a sponsor's change, which only last a day: "a" shows
 * a version that waits, and "c" the creative as it is, whether or not it has a
 * link of its own.
 */
export const LOOK_DAYS = 1;
export async function lookToken(db: D1Database, kind: "a" | "c", id: number, ends: number): Promise<string> {
	return `${kind}${id}.${ends}.${await sign(`look.${kind}.${id}.${ends}`, await keyOf(db))}`;
}

/**
 * A link for an ad that is still being typed ("d"). It names only the site: the
 * words and the picture stay in the sponsor's browser, whose own window hands
 * them to the page (client/try.js, client/draft.js). So it shows nothing to
 * anyone else, and there is nothing of it here to keep.
 */
export const DRAFT_MINUTES = 30;
export async function draftLink(db: D1Database, site: Site, keys: string[], now: number): Promise<string> {
	const ends = now + DRAFT_MINUTES * 60;
	return `${tryPage(site, keys)}#${FRAGMENT}=d${site.id}.${ends}.${await sign(`draft.${site.id}.${ends}`, await keyOf(db))}`;
}

/** The page a sponsor sees it on: the site's own choice, unless the ad is for other pages, and else the home page. */
export function tryPage(site: Pick<Site, "domains" | "pages" | "try_page">, keys: string[]): string {
	const addresses = keys.filter(isAddress);
	const chosen = site.try_page;
	if (chosen && (addresses.length === 0 || keysAt(site.pages, chosen).some((key) => addresses.includes(key)))) return chosen;
	// "/blog/*" is the blog's own page too. Any other star could be anything.
	const plain = addresses.map((key) => key.replace(/\/\*$/, "") || "/").find((key) => !key.includes("*"));
	return plain ? `https://${site.domains[0]}${plain}` : chosen || `https://${site.domains[0]}/`;
}

/** Whether such a link is good on this site. The page then asks the window that opened it for the ad. */
export async function drafting(db: D1Database, body: unknown, origin: string | null, now: number): Promise<{ ok: true; draft: true; from: string[] } | null> {
	const { v, site: key, token } = (body ?? {}) as Record<string, unknown>;
	const [, id, ends, sign] = (typeof token === "string" && /^d(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64})$/.exec(token)) || [];
	if (v !== 1 || typeof key !== "string" || !KEY.test(key) || !sign) return null;
	if (Number(ends) <= now || !(await ours(db, `draft.${id}.${ends}`, sign))) return null;
	const row = await db.prepare("SELECT * FROM sites WHERE id = ? AND key = ?").bind(Number(id), key).first<SiteRow>();
	const site = row && toSite(row);
	if (!site?.enabled || !site.selling || !site.tries || !allows(site, origin)) return null;
	// The form can be at another address of this server than the script came from.
	const { results } = await db.prepare("SELECT DISTINCT value FROM meta WHERE key IN ('main', 'server')").all<{ value: string }>();
	return { ok: true, draft: true, from: [...(site.address ? [homeOf(site, "")] : []), ...results.map((one) => one.value)] };
}

/** The creative a link shows on this site, or null when the link or the asker isn't good. */
export async function preview(db: D1Database, body: unknown, origin: string | null, now: number): Promise<{ ok: true; format: string; fields: Fields } | null> {
	if (typeof body !== "object" || body === null) return null;
	const { v, site: key, token } = body as Record<string, unknown>;
	const found = typeof token === "string" ? /^([ac]?)(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64})(?:\.(\d{4}-\d{2}-\d{2}))?$/.exec(token) : null;
	if (v !== 1 || typeof key !== "string" || !KEY.test(key) || !found) return null;
	const [named, ends] = [Number(found[2]), Number(found[3])];
	const kind = found[1];
	if (ends <= now || !(await ours(db, `${kind ? `look.${kind}` : "preview"}.${named}.${ends}`, found[4]))) return null;

	const wanted =
		kind === "a"
			? await db.prepare("SELECT creative_id, ad FROM ad_answers WHERE id = ? AND status = 'new'").bind(named).first<{ creative_id: number; ad: string }>()
			: null;
	if (kind === "a" && !wanted) return null;
	const creative = wanted?.creative_id ?? named;

	const [sites, ads, flights] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		kind
			? db.prepare("SELECT * FROM creatives WHERE id = ?").bind(creative)
			: db.prepare("SELECT * FROM creatives WHERE id = ? AND preview_ends = ?").bind(creative, ends),
		// Where it is booked on this site, for its link's tags.
		db
			.prepare(
				`SELECT p.key AS placement, o.id, o.campaign, ${POLITICAL} AS political, ${["countries", "regions", "cities", "clock"].map((one) => `f.${one}`).join(", ")} FROM flights f JOIN placements p ON p.id = f.placement_id JOIN orders o ON o.id = f.order_id
				WHERE f.order_id IN (SELECT id FROM orders WHERE sponsor_id = (SELECT sponsor_id FROM creatives WHERE id = ?1)) AND ${HOLDS("?1")} AND p.site_id = (SELECT id FROM sites WHERE key = ?2)
				ORDER BY f.id DESC LIMIT 1`,
			)
			.bind(creative, key),
	]);
	const row = (sites.results as SiteRow[])[0];
	const its = (ads.results as (Ad & { tags: number })[])[0];
	const ad = its && wanted ? { ...its, ...(JSON.parse(wanted.ad) as Partial<Ad>) } : its;
	const booked = (flights.results as (Parameters<typeof isAimed>[0] & { placement: string; id: number; campaign: string; political: string | null })[])[0];
	if (!row || !ad || !allows(toSite(row), origin)) return null;
	const clock = { day: found[5] && isDay(found[5]) ? found[5] : dayIn(now, row.time_zone), left: leftToday(now, row.time_zone) };
	const filling = { site: row.key, placement: booked?.placement ?? "preview", order: booked ? campaignOf(booked) : "preview" };
	const fields = linked(served(ad, "", clock), ad.tags ? row.utm : "", filling);
	return { ok: true, format: ad.format, fields: { ...fields, ...(booked?.political && (await marked(booked.political, isAimed(booked), row))) } };
}
