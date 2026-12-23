/**
 * Reports: what was served, seen and clicked, by day, placement and message,
 * and the file a sponsor is sent. The file never holds money, a tier, a share
 * or another sponsor. Money has a table of its own, and its kinds are never
 * added together.
 */

import { fromUnits, KINDS, shared } from "./orders.ts";
import { ready } from "./schema.ts";
import type { Order } from "./store.ts";
import { isDay } from "./time.ts";

/** What a report is about: one sponsor, or 0 for all of them, from one day to another. */
export interface Asked {
	sponsor: number;
	from: string;
	to: string;
}

export interface Row {
	day: string;
	site: string;
	placement: string;
	sponsor: string;
	/** What readers see, not the name in the operator's own lists. */
	message: string;
	served: number;
	seen: number;
	clicks: number;
}

export interface Report extends Asked {
	rows: Row[];
	/** Whether there was more than a report holds. */
	more: boolean;
	refused: { reason: string; refused: number }[];
	/** Each placement from request to click. Requests belong to no sponsor. */
	path: Path[];
}

export interface Path {
	site: string;
	placement: string;
	requests: number;
	filled: number;
	served: number;
	seen: number;
	clicks: number;
}

const MOST_ROWS = 5000;

export const NOTE =
	"Served: the message was drawn. Seen: at least half of it was in view for one second. Repeats and requests that couldn't be verified are left out. Readers who block ads aren't counted. The numbers are a guide and aren't independently accredited.";

/** The report asked for. Without good dates, this month so far. */
export function readAsked(values: Record<string, unknown>, today: string): Asked {
	const [from, to] = [values.from, values.to].map((day) => (typeof day === "string" && isDay(day) ? day : ""));
	const good = from !== "" && to !== "" && from <= to;
	return { sponsor: Math.max(0, Math.trunc(Number(values.sponsor)) || 0), from: good ? from : `${today.slice(0, 8)}01`, to: good ? to : today };
}

export async function report(db: D1Database, { sponsor, from, to }: Asked): Promise<Report> {
	await ready(db);
	const [rows, refused, path] = await db.batch([
		db
			.prepare(
				`SELECT t.day, s.name AS site, p.name AS placement, o.name AS sponsor, CASE c.format WHEN 'image' THEN c.title WHEN 'banner' THEN c.alt ELSE c.desc END AS message,
					SUM(t.served) AS served, SUM(t.seen) AS seen, SUM(t.clicks) AS clicks
				FROM totals t JOIN sites s ON s.id = t.site_id JOIN placements p ON p.id = t.placement_id
				JOIN creatives c ON c.id = t.creative_id JOIN sponsors o ON o.id = c.sponsor_id
				WHERE t.day BETWEEN ?1 AND ?2 AND (?3 = 0 OR o.id = ?3)
				GROUP BY t.day, t.placement_id, t.creative_id ORDER BY t.day DESC, s.name, p.name LIMIT ${MOST_ROWS + 1}`,
			)
			.bind(from, to, sponsor),
		db
			.prepare(
				`SELECT reason, SUM(refused) AS refused FROM refused r
				WHERE day BETWEEN ?1 AND ?2 AND (?3 = 0 OR flight_id IN (SELECT f.id FROM flights f JOIN orders o ON o.id = f.order_id WHERE o.sponsor_id = ?3))
				GROUP BY reason ORDER BY refused DESC`,
			)
			.bind(from, to, sponsor),
		db
			.prepare(
				`SELECT s.name AS site, p.name AS placement, COALESCE(r.requests, 0) AS requests, COALESCE(r.filled, 0) AS filled, COALESCE(t.served, 0) AS served, COALESCE(t.seen, 0) AS seen, COALESCE(t.clicks, 0) AS clicks
				FROM placements p JOIN sites s ON s.id = p.site_id
				LEFT JOIN (SELECT placement_id, SUM(requests) AS requests, SUM(filled) AS filled FROM requests WHERE day BETWEEN ?1 AND ?2 GROUP BY placement_id) r ON r.placement_id = p.id
				LEFT JOIN (SELECT placement_id, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM totals WHERE day BETWEEN ?1 AND ?2 GROUP BY placement_id) t ON t.placement_id = p.id
				WHERE r.requests > 0 OR t.served > 0 ORDER BY s.name, p.name`,
			)
			.bind(from, to),
	]);
	const all = rows.results as Row[];
	return {
		sponsor,
		from,
		to,
		rows: all.slice(0, MOST_ROWS),
		more: all.length > MOST_ROWS,
		refused: refused.results as Report["refused"],
		path: path.results as Path[],
	};
}

/** A share of a whole, such as 12.5%. */
export const percent = (part: number, whole: number): string => (whole === 0 ? "" : `${Math.round((part / whole) * 1000) / 10}%`);

export function sum(rows: Pick<Row, "served" | "seen" | "clicks">[]): { served: number; seen: number; clicks: number } {
	return rows.reduce((so, one) => ({ served: so.served + one.served, seen: so.seen + one.seen, clicks: so.clicks + one.clicks }), {
		served: 0,
		seen: 0,
		clicks: 0,
	});
}

/** One cell. A spreadsheet reads it as text, never as a formula. */
function cell(value: string | number): string {
	const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The file for one sponsor. */
export function csv(name: string, { from, to, rows, more, refused }: Report): string {
	const all = sum(rows);
	const numbers = (one: Pick<Row, "served" | "seen" | "clicks">) => [
		one.served,
		one.seen,
		percent(one.seen, one.served),
		one.clicks,
		percent(one.clicks, one.served),
	];
	const lines: (string | number)[][] = [
		["Sponsor", name],
		["Dates", `${from} to ${to}`],
		["How it is counted", NOTE],
		["Left out", refused.length === 0 ? "Nothing" : refused.map((one) => `${one.reason} ${one.refused}`).join(", ")],
		...(more ? [["Note", `This file holds the latest ${MOST_ROWS} rows. Choose fewer days to get the rest.`]] : []),
		[],
		["Day", "Website", "Placement", "Message", "Served", "Seen", "Seen rate", "Clicks", "Click rate"],
		...[...rows].reverse().map((one) => [one.day, one.site, one.placement, one.message, ...numbers(one)]),
		["Total", "", "", "", ...numbers(all)],
	];
	// The mark at the start tells Excel that the file is UTF-8.
	return `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** What the orders that run in these days are worth, each kind and currency apart. A draft or a cancelled order isn't worth anything yet. */
export function money(orders: Order[], { sponsor, from, to }: Asked): { kind: string; orders: number; amount: string; paid: string }[] {
	const groups = new Map<string, { kind: string; currency: string; orders: number; amount: number; paid: number }>();
	for (const one of orders) {
		const days = shared(one, { starts: from, ends: to });
		if (
			(sponsor !== 0 && one.sponsor_id !== sponsor) ||
			!["authorized", "paused", "completed"].includes(one.status) ||
			one.amount === null ||
			days.starts > days.ends
		)
			continue;
		const group = groups.get(`${one.kind} ${one.currency}`) ?? { kind: one.kind, currency: one.currency, orders: 0, amount: 0, paid: 0 };
		groups.set(`${one.kind} ${one.currency}`, {
			...group,
			orders: group.orders + 1,
			amount: group.amount + one.amount,
			paid: group.paid + (one.payment === "paid" ? one.amount : 0),
		});
	}
	return [...groups.values()].map(({ kind, currency, orders: count, amount, paid }) => ({
		kind: KINDS[kind] ?? kind,
		orders: count,
		amount: `${fromUnits(amount, currency)} ${currency}`,
		paid: kind === "paid" ? `${fromUnits(paid, currency)} ${currency}` : "",
	}));
}

/** What an order's flat price came to so far, in its currency's smallest unit. Null where there is nothing to divide by. */
export interface Rates {
	/** The price of the days that are over, today included. */
	earned: number;
	day: number;
	served: number | null;
	seen: number | null;
	click: number | null;
}

/**
 * The effective rates of a paid or bartered order: for a thousand times served,
 * for a thousand seen, and for a click. Its price is spread evenly over its days,
 * so one that is still running isn't judged by days to come. Null without a
 * price or a last day, or before it starts.
 */
export function rates(order: Order, counts: { served: number; seen: number; clicks: number }, today: string): Rates | null {
	if (
		order.amount === null ||
		order.kind === "house" ||
		!["authorized", "paused", "completed"].includes(order.status) ||
		order.ends === "" ||
		order.starts > today
	)
		return null;
	const days = (to: string) => Math.round((Date.parse(to) - Date.parse(order.starts)) / 86400000) + 1;
	const day = order.amount / days(order.ends);
	const earned = day * days(order.ends < today ? order.ends : today);
	const each = (count: number, by = 1) => (count > 0 ? Math.round((earned / count) * by) : null);
	return { earned: Math.round(earned), day: Math.round(day), served: each(counts.served, 1000), seen: each(counts.seen, 1000), click: each(counts.clicks) };
}
