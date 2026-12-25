/**
 * An order's two private links, for its sponsor.
 *
 * - Results: how the ad is doing, and nothing that can be changed. A sponsor
 *   can pass it on.
 * - Order: where the booking stands, for the sponsor alone. An order that a
 *   sponsor asked for keeps the link they already have.
 *
 * A link is a random key and names nothing. Every order has both from the
 * first time someone looks for them, and one that is turned off has no key.
 */

import { ready } from "./schema.ts";
import { type Actor, Problem } from "./store.ts";

export type LinkKind = "results" | "order";
export const LINK_KINDS: LinkKind[] = ["results", "order"];
const NAMES: Record<LinkKind, string> = { results: "Results link", order: "Order link" };

/** Each link's key, or null while it is off. */
export type Links = Record<LinkKind, string | null>;

export const isLinkKind = (value: unknown): value is LinkKind => LINK_KINDS.includes(value as LinkKind);

/** Where a link leads. */
export const linkAddress = (server: string, kind: LinkKind, key: string): string => `${server}/${kind}/${key}`;

/** A private page's address: whoever has it can act as the sponsor, or read what is theirs. A page anyone may read, such as a political ad's notice, is none. */
const PRIVATE = /https?:\/\/[^\s"'<>]+\/(?:sponsor|order|results|proposal|invoice|stop|data)\/[a-f0-9]{32}[^\s"'<>]*/g;
/** A text without such addresses, for whoever may read it but not act on it. */
export const withoutLinks = (text: string): string => text.replace(PRIVATE, "(a private link, which your job here doesn’t show)");

export function newKey(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

type Kept = { kind: LinkKind; key: string | null };

/** An order's links. The first time, they are made. */
export async function linksOf(db: D1Database, order: number): Promise<Links> {
	await ready(db);
	const read = async () => (await db.prepare("SELECT kind, key FROM order_links WHERE order_id = ?").bind(order).all<Kept>()).results;
	let kept = await read();
	if (kept.length < LINK_KINDS.length) {
		// Two may look at the same moment: the first one's keys stay.
		await db.batch([
			db.prepare("INSERT INTO order_links (order_id, kind, key) VALUES (?, 'results', ?) ON CONFLICT DO NOTHING").bind(order, newKey()),
			db
				.prepare(
					"INSERT INTO order_links (order_id, kind, key) VALUES (?1, 'order', COALESCE((SELECT key FROM sponsor_requests WHERE order_id = ?1 AND key NOT IN (SELECT key FROM order_links WHERE key IS NOT NULL)), ?2)) ON CONFLICT DO NOTHING",
				)
				.bind(order, newKey()),
		]);
		kept = await read();
	}
	const key = (kind: LinkKind) => kept.find((one) => one.kind === kind)?.key ?? null;
	return { results: key("results"), order: key("order") };
}

/** Give an order a new link, so that the one before stops working, or turn it off. */
export async function setLink(db: D1Database, order: number, kind: LinkKind, on: boolean, actor: Actor, now: number): Promise<Links> {
	const before = await linksOf(db, order);
	const what = `${NAMES[kind]} ${on ? (before[kind] ? "replaced" : "turned on") : "turned off"}`;
	const [changed] = await db.batch([
		db
			.prepare("UPDATE order_links SET key = ?1 WHERE order_id = ?2 AND kind = ?3 AND key IS NOT ?1 AND EXISTS (SELECT 1 FROM orders WHERE id = ?2)")
			.bind(on ? newKey() : null, order, kind),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, order, what),
	]);
	if (changed.meta.changes === 0) throw new Problem("Nothing changed: that order is gone, or its link is already off.");
	return linksOf(db, order);
}

/** The order a link opens, or null. */
export async function orderAt(db: D1Database, kind: LinkKind, key: string): Promise<number | null> {
	await ready(db);
	const found = await db
		.prepare("SELECT l.order_id FROM order_links l JOIN orders o ON o.id = l.order_id WHERE l.key = ? AND l.kind = ?")
		.bind(key, kind)
		.first<{ order_id: number }>();
	return found?.order_id ?? null;
}
