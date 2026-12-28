/**
 * The public page of an order that is over: what was sold, on how many of its
 * days the ad ran, and whether it got its share. The operator asks, and only
 * the sponsor can agree, on their private page, to exactly the words they were
 * shown. Those are kept and never written again. Either side takes the page
 * down with one press, which deletes them and the name that was typed.
 */

import { alerting } from "./alerts.ts";
import { hashOf } from "./agreements.ts";
import { type Audited, audit, MOST_BACK, sayDue, sayGot, saySold, sayVerdict } from "./audit.ts";
import { daysOn } from "./engine.ts";
import { newKey } from "./links.ts";
import { loadOrder } from "./load.ts";
import { ready } from "./schema.ts";
import { speaking } from "./speaking.ts";
import { type Actor, type Order, Problem, type Records, sayOn, siteOf, spotIn } from "./store.ts";
import { addDays, dayIn, span, written } from "./time.ts";
import { t } from "./words.ts";

/** What such a page says. It has no price, no volume and no name: the sponsor's is added while they are also named to readers. */
export interface Shown {
	site: string;
	days: string;
	/** On how many of its days an ad ran, and how many days were booked. */
	ran: number;
	of: number;
	spots: { spot: string; sold: string; part: string; got: string; verdict: string }[];
	/** Its posts and episodes. */
	posts: string[];
}

/** An order's page: asked for while `at` is 0, and public since then. */
export interface Showcase {
	order_id: number;
	key: string;
	words: string;
	name: string;
	hash: string;
	at: number;
}

export const showcaseAddress = (server: string, { key }: Pick<Showcase, "key">): string => `${server}/shown/${key}`;

export async function showcaseOf(db: D1Database, order: number): Promise<Showcase | null> {
	await ready(db);
	return db.prepare("SELECT * FROM showcases WHERE order_id = ?").bind(order).first<Showcase>();
}

/** Why an order can't have a page by its kind and days alone, or nothing. */
function notYet(order: Order, today: string): string {
	if (order.kind === "house") return "A house order has no sponsor who could agree.";
	if (order.status === "draft" || order.status === "cancelled" || order.ends === "" || order.ends >= today)
		return "An order can have one once its last day is over.";
	return order.starts < addDays(today, -MOST_BACK) ? "This order began more than a year ago, and what each day was like is known for a year." : "";
}

/** What the page of an order would say, or why it can't have one, with the days it served an ad on. Pure. */
export function writeShown(order: Order, all: Records, audited: Audited[], served: string[], today: string): Shown | { why: string } {
	const why = notYet(order, today);
	if (why) return { why };
	if (audited.length === 0) return { why: t`No ad of this order ran on a website, so there is no share to show.` };
	// The days its flights were booked for, also those on which nothing showed.
	const booked = new Set<string>();
	for (const one of all.flights.filter((each) => each.order_id === order.id)) {
		const last = one.ends === "" || one.ends > order.ends ? order.ends : one.ends;
		for (let day = one.starts > order.starts ? one.starts : order.starts; day <= last; day = addDays(day, 1))
			if (daysOn(one.weekdays, day, day) > 0) booked.add(day);
	}
	return {
		site: sayOn(order, all),
		days: span(order.starts, order.ends),
		ran: served.length,
		of: new Set([...booked, ...served]).size,
		spots: audited.map((one) => ({
			spot: spotIn(one.placement, all) ?? t`A spot`,
			sold: saySold(one),
			part: sayDue(one),
			got: sayGot(one),
			verdict: sayVerdict(one),
		})),
		posts: all.mentions
			.filter((one) => one.order_id === order.id)
			.map((one) => `${one.kind === "post" ? t`A sponsored post` : t`A sponsored podcast episode`}, ${written(one.day)}`),
	};
}

/** The same, read from the database, but for what someone has already. An audit reads many rows, so it is made only for an order that is over. */
export async function shownFor(db: D1Database, order: number, now: number, known?: { all: Records; audited: Audited[] }): Promise<Shown | { why: string }> {
	const all = known?.all ?? (await loadOrder(db, order));
	const [one] = all.orders;
	if (!one) return { why: "That order is gone." };
	const today = dayIn(now, siteOf(one, all)?.time_zone ?? "UTC");
	const why = notYet(one, today);
	if (why) return { why };
	const its = await db
		.prepare("SELECT DISTINCT day FROM totals WHERE served > 0 AND flight_id IN (SELECT id FROM flights WHERE order_id = ?)")
		.bind(order)
		.all<{ day: string }>();
	const served = its.results.map((each) => each.day).filter((day) => day >= one.starts && day <= one.ends);
	return speaking(siteOf(one, all), async () => writeShown(one, all, known?.audited ?? (await audit(db, { order }, now)).all, served, today));
}

const noted = (db: D1Database, order: number, what: string, { name, via }: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
		.bind(now, name, via, order, what);
const SPONSOR: Actor = { name: "The sponsor", via: "link" };

/** Ask an order's sponsor for it. Their private page says so from now on. */
export async function askToShow(db: D1Database, order: number, actor: Actor, now: number): Promise<void> {
	const words = await shownFor(db, order, now);
	if ("why" in words) throw new Problem(words.why);
	await db.batch([
		db.prepare("INSERT INTO showcases (order_id, key) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(order, newKey()),
		noted(db, order, "Sponsor asked for a public page of the results", actor, now),
	]);
}

/** Put it up, with exactly the words its sponsor was shown. False when nobody asks for it, or it is up already. */
export async function agreeToShow(db: D1Database, order: number, words: Shown, name: string, server: string, now: number): Promise<boolean> {
	const kept = JSON.stringify(words);
	const [done] = await db.batch([
		db.prepare("UPDATE showcases SET words = ?, name = ?, hash = ?, at = ? WHERE order_id = ? AND at = 0").bind(kept, name, await hashOf(kept), now, order),
		alerting(
			db,
			{
				subject: `The results of order #${order} are public now`,
				text: `Its sponsor read the page and agreed. The link is on the order, under For the sponsor: ${server}/_emdash/admin/plugins/flight/orders?id=${order}`,
			},
			now,
		),
		noted(db, order, "Public page of the results agreed to", SPONSOR, now),
	]);
	return done.meta.changes > 0;
}

/** Take it down, or stop asking for it. Nothing of it is kept, so another one needs another yes. */
export async function takeDown(db: D1Database, order: number, now: number, actor: Actor = SPONSOR, server = ""): Promise<boolean> {
	const before = await showcaseOf(db, order);
	if (!before) return false;
	await db.batch([
		db.prepare("DELETE FROM showcases WHERE order_id = ?").bind(order),
		...(actor === SPONSOR
			? [
					alerting(
						db,
						{
							subject: before.at > 0 ? `The public page of order #${order} was taken down` : `The sponsor of order #${order} doesn’t want a public page`,
							text: `Its sponsor did that on their private page: ${server}/_emdash/admin/plugins/flight/orders?id=${order}`,
						},
						now,
					),
				]
			: []),
		noted(db, order, before.at > 0 ? "Public page of the results taken down" : "Public page of the results: no longer asked for", actor, now),
	]);
	return true;
}

/** The sponsor's name for such a page: only while they are also named to readers. */
export const nameFor = (sponsor: { name: string; listed: number } | null | undefined): string => (sponsor?.listed === 1 ? sponsor.name : "");
export const namedOn = async (db: D1Database, sponsor: number): Promise<string> =>
	nameFor(await db.prepare("SELECT name, listed FROM sponsors WHERE id = ?").bind(sponsor).first<{ name: string; listed: number }>());
