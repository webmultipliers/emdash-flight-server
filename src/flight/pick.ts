/**
 * Choosing a placement's spot by clicking on the website itself. The admin
 * makes a link to a page, good for an hour. The page it opens runs
 * client/pick.js, which sends back the spot that was clicked.
 *
 * The link's token rides after the #, which browsers send to no server. It
 * can do one thing: propose a spot for its placement. Nothing on the website
 * changes until someone approves it in the admin, so whoever finds a link
 * can't move an ad.
 */

import { keyOf, ours } from "./key.ts";
import { isBeside } from "./positions.ts";
import { ready } from "./schema.ts";
import { allows, KEY, type SiteRow, toSite } from "./sites.ts";
import { type Actor, Problem, save } from "./store.ts";
import { sign } from "./tokens.ts";

export const PICK_MINUTES = 60;
export const PICK_FRAGMENT = "flight-pick";
const LONGEST = 300;

/** What a placement's link has brought so far. The selector is empty until something was clicked. */
export interface Pick {
	placement_id: number;
	/** When its link ends, in seconds. */
	ends: number;
	selector: string;
	position: string;
	/** The path of the page it was chosen on. */
	page: string;
}

/** Make a link for a placement, in place of any it had. Returns its token. */
export async function openPick(db: D1Database, placement: number, now: number): Promise<string> {
	await ready(db);
	const ends = now + PICK_MINUTES * 60;
	await db
		.prepare(
			"INSERT INTO picks (placement_id, ends) SELECT id, ? FROM placements WHERE id = ? ON CONFLICT (placement_id) DO UPDATE SET ends = excluded.ends, selector = '', position = '', page = ''",
		)
		.bind(ends, placement)
		.run();
	return token(placement, ends, await keyOf(db));
}

async function token(placement: number, ends: number, secret: string): Promise<string> {
	return `${placement}.${ends}.${await sign(`pick.${placement}.${ends}`, secret)}`;
}

/** What a placement's link brought, and its token while it works. Null when there is nothing to show. */
export async function pickOf(db: D1Database, placement: number, now: number): Promise<(Pick & { token: string }) | null> {
	await ready(db);
	const pick = await db.prepare("SELECT * FROM picks WHERE placement_id = ?").bind(placement).first<Pick>();
	if (!pick || (pick.ends <= now && pick.selector === "")) return null;
	return { ...pick, token: pick.ends > now ? await token(placement, pick.ends, await keyOf(db)) : "" };
}

/** Put the placement where the click was. */
export async function approvePick(db: D1Database, placement: number, seen: string, actor: Actor, now: number): Promise<void> {
	const pick = await pickOf(db, placement, now);
	if (!pick?.selector) throw new Problem("That spot is no longer there. Make a new link and choose again.");
	// The link still works, so another spot may have come since this one was looked at.
	if (`${pick.position} ${pick.selector}` !== seen) throw new Problem("Another spot was chosen since you looked. This is the new one.");
	await save(db, "placements", placement, { selector: pick.selector, position: pick.position }, actor, now);
	await dropPick(db, placement);
}

export async function dropPick(db: D1Database, placement: number): Promise<void> {
	await ready(db);
	await db.prepare("DELETE FROM picks WHERE placement_id = ?").bind(placement).run();
}

const short = (value: unknown): value is string => typeof value === "string" && value.length <= LONGEST && !/\p{Cc}/u.test(value);

/** Answer the page: whose spot it is about, or, with a spot, that it was kept. Null when the link or the asker isn't good. */
export async function pick(db: D1Database, body: unknown, origin: string | null, now: number): Promise<{ ok: true; name: string } | null> {
	if (typeof body !== "object" || body === null) return null;
	const { v, site: key, token: sent, selector, position, page } = body as Record<string, unknown>;
	const found = typeof sent === "string" ? /^(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64})$/.exec(sent) : null;
	if (v !== 1 || typeof key !== "string" || !KEY.test(key) || !found) return null;
	const [placement, ends] = [Number(found[1]), Number(found[2])];
	if (ends <= now || !(await ours(db, `pick.${placement}.${ends}`, found[3]))) return null;

	const [sites, names] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		db.prepare("SELECT p.site_id, p.name FROM placements p JOIN picks k ON k.placement_id = p.id WHERE p.id = ? AND k.ends = ?").bind(placement, ends),
	]);
	const row = (sites.results as SiteRow[])[0];
	const its = (names.results as { site_id: number; name: string }[])[0];
	if (!row || its?.site_id !== row.id || !allows(toSite(row), origin)) return null;
	if (selector === undefined) return { ok: true, name: its.name };

	if (!short(selector) || selector.trim() === "" || !short(page) || typeof position !== "string" || !isBeside(position)) return null;
	const kept = await db
		.prepare("UPDATE picks SET selector = ?, position = ?, page = ? WHERE placement_id = ? AND ends = ?")
		.bind(selector.trim(), position, page, placement, ends)
		.run();
	return kept.meta.changes > 0 ? { ok: true, name: its.name } : null;
}
