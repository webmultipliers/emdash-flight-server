/**
 * What orders earned in each month. A price is spread evenly over its order's
 * days, whatever day it was paid. Where its lines have prices that add up
 * (prices.ts), a flight's is spread over its own days, and a mention's is
 * earned on its day.
 *
 * A month is closed once it is over everywhere, and what it says then is
 * written down, order by order, and never changes. When an order from a closed
 * month changes later, the difference goes into the month that is open, as a
 * line that names the change. So a total that was read once is there again.
 */

import { movedSql } from "./moved.ts";
import { COUNTS, CREDITED, LEFT_OF, partOf } from "./orders.ts";
import { addsUp, earnedBy, flightDays, mentionDay, type Piece } from "./prices.ts";
import { ready } from "./schema.ts";
import { FOR_SITE, within } from "./scope.ts";
import { type Due, duesOf } from "./shares.ts";
import type { Order } from "./store.ts";
import { addDays, dayIn } from "./time.ts";

/** What an order earned in one month, or what a later change took from it or added. */
export interface Line {
	order_id: number;
	/** The month it is told in, such as 2027-01. */
	month: string;
	/** The month it is about. Another one than that for a correction. */
	of: string;
	/** In the currency's smallest unit. */
	amount: number;
	currency: string;
	/** For a correction: what was changed. */
	why: string;
	/** What each priced flight earned in all of the month it is about, for whom that is due (shares.ts). */
	flights?: Worth[];
	/** Whether what others are due of a month is worked out again, and not moved by the same part. */
	again?: boolean;
}

/** What a flight earned, and the days it did. */
export interface Worth extends Pick<Piece, "placement" | "starts" | "ends"> {
	amount: number;
}

/** An order, with what only this file asks about it. */
interface Known extends Pick<Order, "id" | "kind" | "status" | "starts" | "ends" | "amount" | "currency"> {
	/** The day it was cancelled, or empty. */
	cancelled: string;
	/** The most it can earn, for one that was cancelled: what came in for it. Null where nothing limits it. */
	most: number | null;
	/** The first month that counts here, for an order from another ad server. */
	since: string;
	/** What was changed on it since the last month was closed. */
	why: string;
	/** Its lines, where they have prices that add up to its own. */
	pieces: Piece[] | null;
	/** Whether any line has a price, whatever they add up to. */
	priced: boolean;
	/** Whether what its lines cost was changed since the last month was closed. */
	repriced: boolean;
}

const monthOf = (day: string): string => day.slice(0, 7);
const nextMonth = (month: string): string => monthOf(addDays(`${month}-28`, 4));
const lastDay = (month: string): string => addDays(`${nextMonth(month)}-01`, -1);
function* monthsFrom(first: string, last: string): Generator<string> {
	for (let month = first; month <= last; month = nextMonth(month)) yield month;
}

/** The month that is still open, once the one before is over in every time zone. */
export const openMonth = (now: number): string => monthOf(dayIn(now - 12 * 3600, "UTC"));

/**
 * What an order earned in a month, as it is now. A draft earned nothing. One
 * that was cancelled earned the days before that, up to what came in for it:
 * nobody is asked for the rest any more (owing() in orders.ts). Its first
 * months have that before the later ones.
 */
export function earnedIn(order: Known, month: string): number {
	const whole = worthOf(order, month);
	if (order.most === null || whole === 0) return whole;
	let before = 0;
	for (const one of monthsFrom(spanOf(order)[0], month)) if (one !== month) before += worthOf(order, one);
	return Math.min(before + whole, order.most) - Math.min(before, order.most);
}

/** What its days in a month cost, whatever came in for it. */
function worthOf(order: Known, month: string): number {
	const days = daysIn(order, month);
	return !days ? 0 : order.pieces ? earnedBy(order.pieces, days) : (partOf(order, days) ?? 0);
}

/** The days of a month that count for an order, or null when it earned nothing then. */
function daysIn(order: Known, month: string): { starts: string; ends: string } | null {
	if (order.kind !== "paid" || order.status === "draft" || month < order.since) return null;
	if (order.status === "cancelled" && order.cancelled === "") return null;
	const [starts, last] = [`${month}-01`, lastDay(month)];
	const ends = order.status === "cancelled" && order.cancelled <= last ? addDays(order.cancelled, -1) : last;
	return ends < starts ? null : { starts, ends };
}

/** What each priced flight of an order earned in a month. */
function worthIn(order: Known, month: string): Worth[] {
	const days = daysIn(order, month);
	const whole = worthOf(order, month);
	const part = whole === 0 ? 1 : earnedIn(order, month) / whole;
	return (order.pieces ?? []).flatMap((one) => {
		const amount = days && one.flight !== 0 ? Math.round(earnedBy([one], days) * part) : 0;
		if (!days || amount === 0) return [];
		const [starts, ends] = [one.starts > days.starts ? one.starts : days.starts, one.ends < days.ends ? one.ends : days.ends];
		return [{ placement: one.placement, amount, starts, ends }];
	});
}

/** The first and the last month an order can earn something in. */
function spanOf(order: Known): [string, string] {
	const days = [order.starts, order.ends, ...(order.pieces ?? []).flatMap((one) => [one.starts, one.ends])].sort();
	return [monthOf(days[0]), monthOf(days[days.length - 1])];
}

/**
 * What an order adds to a month: its own part, and what changed about months
 * that were closed. A priced order that changed has a line for each of them,
 * also one of 0, because what it earned can have moved between its lines. Pure.
 */
export function linesOf(id: number, order: Known | undefined, booked: Line[], month: string): Line[] {
	const key = (of: string, currency: string) => `${of} ${currency}`;
	const sums = new Map<string, number>();
	const add = (of: string, currency: string, amount: number) => sums.set(key(of, currency), (sums.get(key(of, currency)) ?? 0) + amount);
	for (const one of booked) add(one.of, one.currency, -one.amount);
	// Without a price or a last day there is nothing to spread.
	if (order && order.amount !== null && order.ends !== "") {
		const [first, last] = spanOf(order);
		for (const of of monthsFrom(first, last < month ? last : month)) add(of, order.currency, earnedIn(order, of));
	}
	const lines = order && (order.priced || order.repriced);
	return [...sums]
		.map(([its, amount]): Line => {
			const [of, currency] = its.split(" ");
			const line = { order_id: id, month, of, amount, currency, why: of === month ? "" : (order?.why ?? "") || (order ? "Changed" : "Deleted") };
			if (!lines || currency !== order.currency) return line;
			return { ...line, ...(order.pieces && { flights: worthIn(order, of) }), ...(of !== month && order.why !== "" && { again: true }) };
		})
		.filter((one) => one.amount !== 0 || one.again)
		.sort((a, b) => a.of.localeCompare(b.of));
}

/** How a change of what lines cost begins in an order's log (store.ts, billing.ts). */
export const PRICED = "Line prices";
const CHANGE = "record = 'order' AND record_id = o.id";
/** In SQL: a change that can move what an order earned, by what it moved, or by its words where it is older than that. */
const MOVES = `${movedSql("amount", "starts", "ends", "status", "kind", "currency", "prices")} OR ${[
	"%amount from %",
	"%day from %",
	"%status from %",
	"%kind from %",
	"%currency from %",
	"Authorized%",
	"Added%",
	"Made as%",
	`${PRICED}%`,
]
	.map((one) => `what LIKE '${one}'`)
	.join(" OR ")}`;
/** In SQL: a change to what came in, which moves what a cancelled order earned. The same way. */
const CAME = `${movedSql("came")} OR ${[
	"Payment recorded%",
	"Refund recorded%",
	"A recorded payment was removed%",
	"Paid through%",
	"Refunded through%",
	"Credit used%",
	"Credit put back%",
]
	.map((one) => `what LIKE '${one}'`)
	.join(" OR ")}`;
/** In SQL: orders as they are read here. ?1 is the newest change there was when the last month was closed. */
const KNOWN = `SELECT o.id, o.kind, o.status, o.starts, o.ends, o.amount, o.currency, ${FOR_SITE("time_zone")} AS zone,
	CASE WHEN o.status = 'cancelled' AND o.payment <> 'paid' THEN MAX(0, ${LEFT_OF("o.id")} + ${CREDITED("o.id")}) END AS most,
	(SELECT at FROM changes WHERE o.status = 'cancelled' AND ${CHANGE} AND (moved LIKE '%"status":[%,"cancelled"]%' OR what LIKE '%status from “%” to “cancelled”%') ORDER BY id DESC LIMIT 1) AS stopped,
	COALESCE((SELECT substr(GROUP_CONCAT(what, '. '), 1, 500) FROM (SELECT what FROM changes WHERE ${CHANGE} AND id > ?1 AND (${MOVES} OR (o.status = 'cancelled' AND (${CAME}))) ORDER BY id)), '') AS why,
	EXISTS (SELECT 1 FROM changes WHERE ${CHANGE} AND id > ?1 AND (${movedSql("prices")} OR what LIKE '${PRICED}%')) AS repriced,
	COALESCE((SELECT MAX(i.done) FROM imports i, json_each(NULLIF(i.made, ''), '$.orders') m WHERE i.done > 0 AND m.value = o.id), 0) AS brought,
	(SELECT json_group_array(json_array(price, id, placement_id, starts, ends)) FROM flights WHERE order_id = o.id AND pays = '' AND price IS NOT NULL) AS flights,
	(SELECT json_group_array(json_array(m.price, m.day)) FROM mentions m WHERE m.order_id = o.id AND m.pays = '' AND m.price IS NOT NULL) AS mentions
	FROM orders o`;
type Read = Omit<Known, "cancelled" | "since" | "pieces" | "priced" | "repriced"> & {
	repriced: number;
	zone: string | null;
	stopped: number | null;
	brought: number;
	flights: string;
	mentions: string;
};
function known({ repriced, zone, stopped, brought, flights, mentions, ...one }: Read): Known {
	const pieces: Piece[] = [
		...(JSON.parse(flights) as [number, number, number, string, string][]).map(([amount, flight, placement, starts, ends]) => ({
			...{ amount, flight, placement },
			...flightDays({ starts, ends }, one),
		})),
		...(JSON.parse(mentions) as [number, string][]).map(([amount, day]) => ({ amount, flight: 0, placement: 0, ...mentionDay(day, one) })),
	];
	return {
		...one,
		cancelled: stopped ? dayIn(stopped, zone ?? "UTC") : "",
		since: brought > 0 ? monthOf(dayIn(brought, "UTC")) : "",
		pieces: one.ends !== "" && addsUp(one, pieces) ? pieces : null,
		priced: pieces.length > 0,
		repriced: repriced > 0,
	};
}

/** In SQL: orders with a priced mention on some days, which can be before or after their own. */
export const PRICED_IN = (from: string, to: string) =>
	`SELECT m.order_id FROM mentions m WHERE m.pays = '' AND m.price IS NOT NULL AND m.day BETWEEN ${from} AND ${to}`;

export interface Closed {
	month: string;
	/** The newest change there was then, so that what came later is known. */
	change: number;
}
const lastClosed = (db: D1Database) => db.prepare("SELECT month, change_id AS change FROM months ORDER BY month DESC LIMIT 1").first<Closed>();

/** What a month that follows the last closed one holds: orders with a day in it, and those that changed since. */
async function linesIn(db: D1Database, month: string, closed: Closed, sites?: number[]): Promise<Line[]> {
	const mine = (id: string) => (sites ? `AND ${id} IN (${within("orders", sites)})` : "");
	const some = `SELECT id FROM orders WHERE kind = 'paid' AND status <> 'draft' AND starts <= ?2 AND (ends = '' OR ends >= ?3) UNION SELECT record_id FROM changes WHERE +record = 'order' AND id > ?1 UNION ${PRICED_IN("?3", "?2")}`;
	const about = [closed.change, lastDay(month), `${month}-01`];
	const [orders, booked] = await db.batch([
		db.prepare(`${KNOWN} WHERE o.id IN (${some}) ${mine("o.id")}`).bind(...about),
		db
			.prepare(
				`SELECT order_id, '' AS month, of_month AS "of", SUM(amount) AS amount, currency, '' AS why FROM earned WHERE order_id IN (${some}) ${mine("order_id")} GROUP BY order_id, of_month, currency`,
			)
			.bind(...about),
	]);
	const before = new Map<number, Line[]>();
	for (const one of booked.results as Line[]) before.set(one.order_id, [...(before.get(one.order_id) ?? []), one]);
	const now = new Map((orders.results as Read[]).map((one) => [one.id, known(one)]));
	return [...new Set([...now.keys(), ...before.keys()])].flatMap((id) => linesOf(id, now.get(id), before.get(id) ?? [], month));
}

/** How many lines go into one statement. */
const LINES = 2000;

/** Write down the months that are over since the last look. The first time, every month there was. It says which one is the last. */
export async function closeMonths(db: D1Database, now: number): Promise<Closed | null> {
	await ready(db);
	const open = openMonth(now);
	const over = monthOf(addDays(`${open}-01`, -1));
	const newest = async () => (await db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM changes").first<{ id: number }>())?.id ?? 0;
	const keep = async (all: Line[], month: string, change: number) => {
		const steps = [];
		const dues = await duesOf(db, all);
		const lines = all.filter((one) => one.amount !== 0);
		for (let at = 0; at < dues.length; at += LINES)
			steps.push(
				db
					.prepare(
						`INSERT INTO dues (order_id, payee_id, month, of_month, amount, currency)
						SELECT value->>'order_id', value->>'payee_id', value->>'month', value->>'of', value->>'amount', value->>'currency' FROM json_each(?1)
						WHERE NOT EXISTS (SELECT 1 FROM months WHERE month >= ?2)`,
					)
					.bind(JSON.stringify(dues.slice(at, at + LINES)), month),
			);
		for (let at = 0; at < lines.length; at += LINES)
			steps.push(
				db
					.prepare(
						`INSERT INTO earned (order_id, month, of_month, amount, currency, why, at)
						SELECT value->>'order_id', value->>'month', value->>'of', value->>'amount', value->>'currency', value->>'why', ?2 FROM json_each(?1)
						WHERE NOT EXISTS (SELECT 1 FROM months WHERE month >= ?3)`,
					)
					.bind(JSON.stringify(lines.slice(at, at + LINES)), now, month),
			);
		// The month goes last, so that two at once can't both write it.
		await db.batch([...steps, db.prepare("INSERT INTO months (month, change_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(month, change, now)]);
	};
	let closed = await lastClosed(db);
	if (closed && closed.month >= over) return closed;
	// Read first: what is changed in the meantime is looked at again next time.
	const change = await newest();
	if (!closed) {
		const { results } = await db
			.prepare(
				`${KNOWN} WHERE o.kind = 'paid' AND o.status <> 'draft' AND o.amount IS NOT NULL AND o.ends <> '' AND (o.starts < ?2 OR o.id IN (${PRICED_IN("''", "?2")}))`,
			)
			.bind(change, `${open}-01`)
			.all<Read>();
		// Nothing was closed before, so each month is told as its own.
		const lines = results.flatMap((one) => linesOf(one.id, known(one), [], over).map((line) => ({ ...line, month: line.of, why: "" })));
		await keep(lines, over, change);
		return lastClosed(db);
	}
	while (closed.month < over) {
		const month = nextMonth(closed.month);
		await keep(await linesIn(db, month, closed), month, change);
		closed = { month, change };
	}
	// Someone else can have closed one of them at the same moment.
	return lastClosed(db);
}

/** One month, in one currency. */
export interface Month {
	month: string;
	currency: string;
	/** What its days earned, and what later changes to earlier months came to. */
	own: number;
	changed: number;
	/** Money that came in during it, and what was given back. */
	came: number;
	back: number;
	/** How much of both together is for changes of orders that aren't made. */
	apart: number;
	/** Credit used on orders during it, which is no money. */
	credit: number;
}

export interface Earned {
	/** The newest first. The first can still be open. */
	months: Month[];
	open: string;
	corrections: (Line & { sponsor: string })[];
	/** What others are due of it, order by order. Only for administrators. */
	dues: Due[];
}

/** How many months are shown. */
export const MONTHS = 12;

/** Every line of some months, order by order. One still open is worked out as it is now. */
export const earnedLines = async (...asked: Parameters<typeof everyLine>): Promise<Line[]> => (await everyLine(...asked)).filter((one) => one.amount !== 0);

/** The same, with the lines of 0 that only what others are due is worked out from. */
async function everyLine(db: D1Database, first: string, last: string, now: number, sites?: number[], limit = 100_000): Promise<Line[]> {
	const closed = (await closeMonths(db, now)) as Closed;
	const open = openMonth(now);
	const { results } = await db
		.prepare(
			`SELECT order_id, month, of_month AS "of", amount, currency, why FROM earned WHERE month BETWEEN ?1 AND ?2 ${sites ? `AND order_id IN (${within("orders", sites)})` : ""} ORDER BY month, order_id, of_month LIMIT ?3`,
		)
		.bind(first, last, limit)
		.all<Line>();
	return first <= open && open <= last ? [...results, ...(await linesIn(db, open, closed, sites))] : results;
}

/** What others are due of some lines: as it was written down, or as it is now for a month that is open. */
async function duesIn(db: D1Database, lines: Line[], first: string, last: string, open: string): Promise<Due[]> {
	const { results } = await db
		.prepare(`SELECT order_id, payee_id, month, of_month AS "of", amount, currency FROM dues WHERE month BETWEEN ? AND ?`)
		.bind(first, last)
		.all<Due>();
	const its = new Set(lines.map((one) => one.order_id));
	const still = lines.filter((one) => one.month === open);
	return [...results.filter((one) => its.has(one.order_id)), ...(await duesOf(db, still))];
}

/** What was earned month by month, beside the money that came in. */
export async function earned(db: D1Database, { sponsor, to }: { sponsor: number; to: string }, now: number, sites?: number[]): Promise<Earned> {
	const open = openMonth(now);
	const last = monthOf(to) < open ? monthOf(to) : open;
	const [year, month] = last.split("-").map(Number);
	const first = new Date(Date.UTC(year, month - MONTHS, 1)).toISOString().slice(0, 7);
	const lines = await everyLine(db, first, last, now, sites);
	const which = `${sponsor ? "AND o.sponsor_id = ?3" : "AND ?3 = 0"} ${sites ? `AND o.id IN (${within("orders", sites)})` : ""}`;
	const days = [`${first}-01`, lastDay(last), sponsor];
	const ids = [...new Set(lines.map((one) => one.order_id))];
	const [money, credit, owners] = await db.batch([
		db
			.prepare(
				`SELECT substr(p.day, 1, 7) AS month, o.currency, SUM(MAX(p.amount, 0)) AS came, SUM(MIN(p.amount, 0)) AS back, SUM(CASE WHEN ${COUNTS("p")} THEN 0 ELSE p.amount END) AS apart FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.day BETWEEN ?1 AND ?2 ${which} GROUP BY 1, 2`,
			)
			.bind(...days),
		db
			.prepare(
				`SELECT substr(c.day, 1, 7) AS month, c.currency, -SUM(c.amount) AS credit FROM credits c JOIN orders o ON o.id = c.order_id WHERE c.kind IN ('used', 'back') AND c.day BETWEEN ?1 AND ?2 ${which} GROUP BY 1, 2`,
			)
			.bind(...days),
		db
			.prepare("SELECT o.id, o.sponsor_id, s.name FROM orders o JOIN sponsors s ON s.id = o.sponsor_id WHERE o.id IN (SELECT value FROM json_each(?))")
			.bind(JSON.stringify(ids)),
	]);
	const whose = new Map((owners.results as { id: number; sponsor_id: number; name: string }[]).map((one) => [one.id, one]));
	const months = new Map<string, Month>();
	const at = (month: string, currency: string): Month => {
		const key = `${month} ${currency}`;
		const found = months.get(key) ?? { month, currency, own: 0, changed: 0, came: 0, back: 0, apart: 0, credit: 0 };
		months.set(key, found);
		return found;
	};
	const its = lines.filter((one) => sponsor === 0 || whose.get(one.order_id)?.sponsor_id === sponsor);
	for (const one of its) if (one.amount !== 0) at(one.month, one.currency)[one.of === one.month ? "own" : "changed"] += one.amount;
	for (const one of money.results as Month[]) Object.assign(at(one.month, one.currency), { came: one.came, back: one.back, apart: one.apart });
	for (const one of credit.results as Month[]) at(one.month, one.currency).credit = one.credit;
	return {
		dues: await duesIn(db, its, first, last, open),
		months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month) || a.currency.localeCompare(b.currency)),
		open,
		corrections: its
			.filter((one) => one.of !== one.month && one.amount !== 0)
			.map((one) => ({ ...one, sponsor: whose.get(one.order_id)?.name ?? "" }))
			.reverse(),
	};
}
