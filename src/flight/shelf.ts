/**
 * What a sponsor can use again in another order: their pictures and logos, and
 * the words of the ads they ran. The pictures are kept here, as private as
 * those of a request (pictures.ts). The words are read from the ads themselves,
 * so nothing is kept twice. Whoever has the private page of one of a sponsor's
 * orders reaches both, or an account that opens it, and nobody else.
 */

import { accountPage, opens } from "./accounts.ts";
import { adsOf } from "./ads.ts";
import { keyOf, ours } from "./key.ts";
import { orderAt } from "./links.ts";
import { type Cut, keepPicture, type Picture, readPrivate, samePicture } from "./pictures.ts";
import { ready } from "./schema.ts";
import type { Session } from "./signin.ts";
import type { Creative } from "./store.ts";
import { sign } from "./tokens.ts";

/** The most pictures one sponsor keeps. */
export const MOST_KEPT = 30;
/** The most of their ads whose words are offered again, the latest first. */
const LATEST = 8;
const LONGEST_NAME = 80;

export interface Own extends Cut {
	id: number;
	sponsor_id: number;
	at: number;
	/** What the sponsor calls it, or empty. */
	name: string;
}

export async function picturesOf(db: D1Database, sponsor: number): Promise<Own[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM sponsor_pictures WHERE sponsor_id = ? ORDER BY id DESC").bind(sponsor).all<Own>()).results;
}

/** A sponsor as someone with the private page of one of their orders sees them. */
export interface Theirs {
	/** The key of that page, or a pass that works as one for a while. */
	key: string;
	/** Its address on this server, which shows their pictures. */
	page: string;
	sponsor: { id: number; name: string; website: string };
	pictures: Own[];
	/** Ads of theirs that ran, for their words. */
	ads: Creative[];
}

/** How long a pass to use something again works, in seconds: long enough to fill in the form. */
const PASS = 3 * 3600;

/**
 * What someone who is signed in uses instead of a private page's key, which
 * would go on working when their account no longer does (accounts.ts).
 */
export async function passFor(db: D1Database, session: Session, order: number, now: number): Promise<string> {
	const body = `${session.account.id}.${order}.${now + PASS}.${session.hash}`;
	return `${body}.${await sign(`again.${body}`, await keyOf(db))}`;
}

/** The order a pass is for, while it, the session it was made in and the account's link to the sponsor hold. */
async function passed(db: D1Database, pass: string, now: number): Promise<number | null> {
	const [, body, account, order, ends, session, signature] = /^((\d{1,15})\.(\d{1,15})\.(\d{1,12})\.([a-f0-9]{64}))\.([a-f0-9]{64})$/.exec(pass) ?? [];
	if (!body || Number(ends) <= now || !(await ours(db, `again.${body}`, signature))) return null;
	const open = await db.prepare("SELECT 1 FROM account_sessions WHERE hash = ? AND account_id = ? AND ends > ?").bind(session, Number(account), now).first();
	return open && (await opens(db, Number(account), Number(order), "order")) ? Number(order) : null;
}

/** Whose private page a key is of, with what they can use again, or null. */
export async function theirsBy(db: D1Database, key: string, now: number): Promise<Theirs | null> {
	const linked = /^[a-f0-9]{32}$/.test(key) ? await orderAt(db, "order", key) : null;
	const order = linked ?? (await passed(db, key, now));
	if (order === null) return null;
	const WHOSE = "(SELECT sponsor_id FROM orders WHERE id = ?)";
	const [sponsors, ads, held] = await db.batch([
		db.prepare(`SELECT id, name, website FROM sponsors WHERE id = ${WHOSE}`).bind(order),
		db.prepare(`SELECT * FROM creatives WHERE sponsor_id = ${WHOSE} AND format <> 'html' ORDER BY id DESC LIMIT 100`).bind(order),
		// A draft can hold what the operator is still writing.
		db
			.prepare(`SELECT f.creative_id, f.turns, f.more FROM flights f JOIN orders o ON o.id = f.order_id WHERE o.sponsor_id = ${WHOSE} AND o.status <> 'draft'`)
			.bind(order),
	]);
	const [sponsor] = sponsors.results as Theirs["sponsor"][];
	if (!sponsor) return null;
	const ran = new Set((held.results as { creative_id: number; turns: number; more: string }[]).flatMap((one) => adsOf(one).map((ad) => ad.creative)));
	const said = new Set<string>();
	// The sizes of one ad say the same.
	const fresh = (ad: Creative) => {
		const words = JSON.stringify([ad.format, ad.title, ad.desc, ad.ctatext, ad.url, ad.alt]);
		return !said.has(words) && Boolean(said.add(words));
	};
	return {
		key,
		page: linked === null ? accountPage("order", order) : `/order/${key}`,
		sponsor,
		pictures: await picturesOf(db, sponsor.id),
		ads: (ads.results as Creative[]).filter((ad) => ran.has(ad.id) && fresh(ad)).slice(0, LATEST),
	};
}

const INSERT = (sponsor: string) =>
	`INSERT INTO sponsor_pictures (sponsor_id, at, name, img, img_width, img_height) SELECT ${sponsor}, ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM sponsor_pictures WHERE sponsor_id = ${sponsor}) < ${MOST_KEPT}`;

/** Keep a picture for a sponsor. False when there is no more room. One they already have is kept once. */
export async function addPicture(db: D1Database, bucket: R2Bucket, sponsor: number, picture: Picture, name: string, now: number): Promise<boolean> {
	const has = await picturesOf(db, sponsor);
	if (has.length >= MOST_KEPT) return false;
	const img = await keepPicture(bucket, picture, "sponsors/");
	const same = has.some((one) => samePicture(one.img, img));
	const { meta } = same
		? { meta: { changes: 0 } }
		: await db.prepare(INSERT("?6")).bind(now, name.trim().slice(0, LONGEST_NAME), img, picture.width, picture.height, sponsor).run();
	if (meta.changes === 0) await bucket.delete(img);
	return same || meta.changes > 0;
}

/** Forget one of a sponsor's pictures. The ads made with it stay. */
export async function dropPicture(db: D1Database, bucket: R2Bucket, sponsor: number, id: number): Promise<void> {
	await ready(db);
	const one = await db.prepare("SELECT img FROM sponsor_pictures WHERE id = ? AND sponsor_id = ?").bind(id, sponsor).first<{ img: string }>();
	if (!one) return;
	await db.prepare("DELETE FROM sponsor_pictures WHERE id = ? AND sponsor_id = ?").bind(id, sponsor).run();
	await bucket.delete(one.img);
}

/**
 * Copy a request's pictures to where its sponsor keeps theirs. It returns the
 * names of the copies, to delete when the booking isn't made, and what writes
 * them down with it.
 *
 * @param sponsor In SQL: whose they are, once the booking is made.
 * @param has What a sponsor who was here before keeps already.
 */
export async function shelve(
	db: D1Database,
	bucket: R2Bucket,
	pictures: Pick<Cut, "img">[],
	sponsor: string,
	has: Own[],
	now: number,
): Promise<{ made: string[]; steps: D1PreparedStatement[] }> {
	const made: string[] = [];
	const steps: D1PreparedStatement[] = [];
	for (const one of pictures) {
		if (has.some((each) => samePicture(each.img, one.img))) continue;
		const picture = await readPrivate(bucket, one.img);
		if (!picture) continue;
		const img = await keepPicture(bucket, picture, "sponsors/");
		made.push(img);
		steps.push(db.prepare(INSERT(sponsor)).bind(now, "", img, picture.width, picture.height));
	}
	return { made, steps };
}
