/**
 * What came of the clicks, as totals of a day. Nothing says who it was, and no
 * total is ever matched to a click.
 *
 * - Sales: a sponsor's own system calls their order's address when something
 *   was sold. This server can't check it, so every table says that the sponsor
 *   reported it.
 * - Goals: a house ad leads to a page of the same website, whose script says
 *   there that a goal was reached. The link says which ad it was, and is the
 *   same for every reader.
 */

import { type Holding, holds } from "./ads.ts";
import { goalsOf } from "./goals.ts";
import { newKey } from "./links.ts";
import { ready } from "./schema.ts";
import { FOR_SITE, listOf } from "./scope.ts";
import { allows, SELLER, type SiteRow, toSite } from "./sites.ts";
import { type Actor, must, Problem } from "./store.ts";
import { BY_AD } from "./sums.ts";
import { counts, REFUSED_EXACT, steps } from "./tally.ts";
import { dayIn } from "./time.ts";
import { hash } from "./tokens.ts";
import { asWords, told } from "./words.ts";

/** What a sponsor's system can report, and what results call it. The names are public, and only grow. */
export const SALES: Record<string, string> = asWords({
	sale: "Sales",
	signup: "Sign-ups",
	trial: "Trials",
	lead: "Leads",
	download: "Downloads",
	other: "Other results",
});
/** The most one message can report, and the most of one kind that counts for an order in a day: it only stops a flood. */
const MOST_AT_ONCE = 1000;
export const MOST_A_DAY = 10_000;
/** For how long a message with an ID is known when it comes again, in days, and how long that ID can be. */
const KNOWN = 7;
const LONGEST_ID = 200;

/** Where an order's sales are reported, and what proves that it is its sponsor. */
export interface Teller {
	address: string;
	secret: string;
}

export const tellerAddress = (server: string, { address }: Teller): string => `${server}/sold/${address}`;

/** An order's address for sales, or null while it is off. */
export async function tellerOf(db: D1Database, order: number): Promise<Teller | null> {
	await ready(db);
	return db.prepare("SELECT address, secret FROM tellers WHERE order_id = ?").bind(order).first<Teller>();
}

/** Turn it on, give it a new address and secret, so that the ones before stop working, or turn it off. */
export async function setTeller(db: D1Database, order: number, on: boolean, actor: Actor, now: number): Promise<void> {
	const before = await tellerOf(db, order);
	const what = `Address for sales ${on ? (before ? "replaced" : "turned on") : "turned off"}`;
	const [changed] = await db.batch([
		on
			? db
					.prepare(
						`INSERT INTO tellers (order_id, address, secret) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?1)
						ON CONFLICT (order_id) DO UPDATE SET address = excluded.address, secret = excluded.secret`,
					)
					.bind(order, newKey(), newKey())
			: db.prepare("DELETE FROM tellers WHERE order_id = ?").bind(order),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, order, what),
	]);
	if (changed.meta.changes === 0) throw new Problem("Nothing changed: that order is gone, or its address is already off.");
}

/** What a message says was sold, and its ID if it has one, or null when it can't be read. Whatever else is in it is left where it is. Pure. */
export function readSale(body: unknown): { what: string; times: number; id?: string } | null {
	const { what = "sale", times = 1, id } = (body ?? {}) as Record<string, unknown>;
	const many = typeof times === "string" ? Number(times) : times;
	if (typeof what !== "string" || !Object.hasOwn(SALES, what)) return null;
	if (typeof many !== "number" || !Number.isInteger(many) || many < 1 || many > MOST_AT_ONCE) return null;
	if (id === undefined || id === null || id === "") return { what, times: many };
	if ((typeof id !== "string" && typeof id !== "number") || String(id).length > LONGEST_ID) return null;
	return { what, times: many, id: String(id) };
}

export type Taken = "counted" | "unknown" | "unreadable" | "full";

/** Count what a sponsor's system reports. An address that isn't there and a wrong secret are the same answer. */
export async function sold(db: D1Database, address: string, secret: string, body: unknown, now: number): Promise<Taken> {
	await ready(db);
	const found = await db
		.prepare(`SELECT o.id, ${FOR_SITE("time_zone")} AS time_zone FROM tellers t JOIN orders o ON o.id = t.order_id WHERE t.address = ?1 AND t.secret = ?2`)
		.bind(address, secret)
		.first<{ id: number; time_zone: string | null }>();
	if (!found) return "unknown";
	const sale = readSale(body);
	if (!sale) return "unreadable";
	const count = db
		.prepare(
			"INSERT INTO sales (order_id, what, day, times) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET times = times + excluded.times WHERE times + excluded.times <= ?",
		)
		.bind(found.id, sale.what, dayIn(now, found.time_zone ?? "UTC"), sale.times, MOST_A_DAY);
	if (sale.id === undefined) return (await count.run()).meta.changes > 0 ? "counted" : "full";
	// An ID can be the number of somebody's order, so only what it scrambles to is kept.
	const mark = await hash(`${address}:${sale.what}:${sale.id}`);
	const known = () => db.prepare("SELECT 1 FROM told_sales WHERE order_id = ? AND mark = ?").bind(found.id, mark).first();
	if (await known()) return "counted";
	try {
		// Both or neither, so one that isn't counted now can be sent again.
		await db.batch([count, must(db), db.prepare("INSERT INTO told_sales (order_id, mark, at) VALUES (?, ?, ?)").bind(found.id, mark, now)]);
		return "counted";
	} catch (error) {
		// The same message twice at one moment: the other one is counted.
		if (await known()) return "counted";
		if (String(error).includes("malformed JSON")) return "full";
		throw error;
	}
}

/** Forget the messages that nobody sends again. */
export const forgetTold = (db: D1Database, now: number): Promise<unknown> =>
	db
		.prepare("DELETE FROM told_sales WHERE at < ?")
		.bind(now - KNOWN * 86400)
		.run();

/** Count a goal that was reached on the page a house ad led to. Anything that doesn't fit counts nothing, and nobody is told. */
export async function reach(db: D1Database, body: unknown, origin: string | null, now: number): Promise<void> {
	const { v, site: key, from, goal } = (body ?? {}) as Record<string, unknown>;
	const [, flight, creative] = typeof from === "string" ? (/^([1-9]\d{0,14})-([1-9]\d{0,14})$/.exec(from)?.map(Number) ?? []) : [];
	if (v !== 1 || typeof key !== "string" || typeof goal !== "string" || !flight || !creative) return;
	await ready(db);
	const row = await db
		.prepare(
			`SELECT s.*, f.creative_id, f.turns, f.more FROM flights f JOIN orders o ON o.id = f.order_id JOIN placements p ON p.id = f.placement_id JOIN sites s ON s.id = ${SELLER("p.site_id")}
			WHERE f.id = ?1 AND s.key = ?2 AND o.kind = 'house'`,
		)
		.bind(flight, key)
		.first<SiteRow & Holding>();
	if (!row || !holds(row, creative)) return;
	const site = toSite(row);
	if (!allows(site, origin) || !goalsOf(site.goals).some((one) => one.key === goal)) return;
	await db
		.prepare(
			`INSERT INTO reached (flight_id, creative_id, goal, day, times) VALUES (?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET times = times + ${steps("times", REFUSED_EXACT)} WHERE ${counts("times", REFUSED_EXACT)}`,
		)
		.bind(flight, creative, goal, dayIn(now, site.time_zone))
		.run();
}

/** One thing that came of the clicks on some days: of an order, as its sponsor reported it, or of a house ad, as its page said. */
export interface Outcome {
	by: "sponsor" | "page";
	/** Which day, where each day is told by itself, or empty. */
	day: string;
	order_id: number;
	/** The house ad, or 0 for an order. */
	creative_id: number;
	sponsor: string;
	/** The order's name, or what the house ad says. */
	about: string;
	/** What results call it. */
	what: string;
	times: number;
	/** The clicks on the website on all of those days, whether anything came of them or not. */
	clicks: number;
}

interface Which {
	order?: number;
	creative?: number;
	sponsor?: number;
	from?: string;
	to?: string;
	sites?: number[];
}

/** What came of the clicks on some days, added up, or for each day by itself with `daily`. The newest day is first. */
export async function outcomes(
	db: D1Database,
	{ order = 0, creative = 0, sponsor = 0, from = "", to = "9999-12-31", sites }: Which,
	{ daily = false, limit = 5000 } = {},
): Promise<Outcome[]> {
	await ready(db);
	const on = (flight: string) =>
		sites ? `${flight} IN (SELECT f.id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE p.site_id IN ${listOf(sites)})` : "1 = 1";
	const days = (its: string) => (daily ? `= ${its}.day` : "BETWEEN ?1 AND ?2");
	const day = (its: string) => (daily ? `${its}.day` : "''");
	const [sales, led] = await db.batch([
		db
			.prepare(
				`SELECT ${day("l")} AS day, l.order_id, n.name AS sponsor, o.name AS about, l.what, SUM(l.times) AS times,
					(SELECT COALESCE(SUM(t.clicks), 0) FROM totals t WHERE t.flight_id IN (SELECT id FROM flights WHERE order_id = l.order_id) AND t.day ${days("l")}) AS clicks
				FROM sales l JOIN orders o ON o.id = l.order_id JOIN sponsors n ON n.id = o.sponsor_id
				WHERE l.day BETWEEN ?1 AND ?2 AND (?3 = 0 OR l.order_id = ?3) AND ?4 = 0 AND (?5 = 0 OR o.sponsor_id = ?5)
					AND ${sites ? `EXISTS (SELECT 1 FROM flights e WHERE e.order_id = l.order_id AND ${on("e.id")})` : "1 = 1"}
				GROUP BY 1, l.order_id, l.what ORDER BY 1 DESC, l.order_id DESC, times DESC LIMIT ${limit}`,
			)
			.bind(from, to, order, creative, sponsor),
		db
			.prepare(
				`SELECT ${day("r")} AS day, f.order_id, r.creative_id, n.name AS sponsor, COALESCE(NULLIF(c.title, ''), NULLIF(c.desc, ''), c.alt) AS about, r.goal, s.goals, SUM(r.times) AS times,
					(SELECT COALESCE(SUM(t.clicks), 0) FROM ${BY_AD} t WHERE t.flight_id IN (SELECT id FROM flights WHERE order_id = f.order_id) AND t.creative_id = r.creative_id AND ${on("t.flight_id")} AND t.day ${days("r")}) AS clicks
				FROM reached r JOIN flights f ON f.id = r.flight_id JOIN orders o ON o.id = f.order_id JOIN placements p ON p.id = f.placement_id JOIN sites s ON s.id = ${SELLER("p.site_id")}
				JOIN creatives c ON c.id = r.creative_id JOIN sponsors n ON n.id = o.sponsor_id
				WHERE r.day BETWEEN ?1 AND ?2 AND (?3 = 0 OR f.order_id = ?3) AND (?4 = 0 OR r.creative_id = ?4) AND (?5 = 0 OR o.sponsor_id = ?5) AND ${on("f.id")}
				GROUP BY 1, f.order_id, r.creative_id, r.goal, s.id ORDER BY 1 DESC, r.creative_id DESC, times DESC LIMIT ${limit}`,
			)
			.bind(from, to, order, creative, sponsor),
	]);
	return [
		...(sales.results as Omit<Outcome, "by" | "creative_id">[]).map(
			(one): Outcome => ({ ...one, by: "sponsor", creative_id: 0, what: told(SALES[one.what]) || one.what }),
		),
		...(led.results as (Omit<Outcome, "by" | "what"> & { goal: string; goals: string })[]).map(
			({ goal, goals, ...one }): Outcome => ({
				...one,
				by: "page",
				what: goalsOf(goals).find((each) => each.key === goal)?.name ?? goal,
			}),
		),
	];
}

/** What to know to read a sponsor's sales, in words for both sides. */
export const SALES_NOTE = asWords(
	"The sponsor’s own system reported these. They are totals of a day, never matched to a click or a reader, so nobody can say which sale came from the ad. This server can’t check them.",
);
/** The same for what house ads led to. */
export const GOALS_NOTE = asWords(
	"The page behind the ad says when something was reached there. It counts only on the page the link opened: whoever comes back later, or goes on to another page first, isn’t in it. Nothing about the reader is sent or kept.",
);
