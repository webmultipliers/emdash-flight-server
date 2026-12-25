/**
 * Shares: what the operator owes other people of what orders earned, such as
 * whoever writes for a site or sold a package. A share is a percent of one
 * placement or one package, from a day on. Paying it happens elsewhere.
 *
 * A share is never changed: another percent is another line with a later day,
 * and 0 ends it. None can start in a month that is closed, and what each
 * person is due is written down as a month closes (earned.ts), so what was
 * read once is there again.
 */

import type { Line } from "./earned.ts";
import { ready } from "./schema.ts";
import { type Actor, Outdated, Problem, type Values } from "./store.ts";
import { addDays, dayIn, isDay, written } from "./time.ts";

export interface Payee {
	id: number;
	/** Empty once it was removed. */
	name: string;
}

/** What a share is of. */
export type Of = "placement" | "package";

export interface Share {
	id: number;
	payee_id: number;
	record: Of;
	record_id: number;
	/** In hundredths of a percent, so that 12.5% is 1250. 0 ends it. */
	part: number;
	/** The first day it holds. */
	starts: string;
}

/** What one person is due of what an order earned. */
export interface Due {
	payee_id: number;
	order_id: number;
	month: string;
	of: string;
	amount: number;
	currency: string;
}

const WHOLE = 10_000;
const LONGEST = 100;

export const sayPart = (part: number): string => `${part / 100}%`;
export const payeeName = (one: Payee | undefined): string => one?.name || `Person #${one?.id ?? 0}`;

/** What each person has of something on a day: the newest line that has started. */
function heldOn(lines: Share[], day: string): Map<number, number> {
	const held = new Map<number, Share>();
	for (const one of lines) {
		const before = held.get(one.payee_id);
		if (one.starts <= day && (!before || one.starts > before.starts || (one.starts === before.starts && one.id > before.id))) held.set(one.payee_id, one);
	}
	return new Map([...held].filter(([, one]) => one.part > 0).map(([id, one]) => [id, one.part]));
}

/** Each day's parts of something, added up over some days, by person. `instead` is what holds in its place: on a day with a share of that, this has none. */
function heldOver(lines: Share[], from: string, to: string, instead: Share[] = []): Map<number, number> {
	const sums = new Map<number, number>();
	for (let day = from; day <= to; day = addDays(day, 1))
		if (heldOn(instead, day).size === 0) for (const [id, part] of heldOn(lines, day)) sums.set(id, (sums.get(id) ?? 0) + part);
	return sums;
}

/** The day with the most given away from a day on, when that is over all of it, or empty. */
export function overOn(lines: Share[], from: string): string {
	const days = [from, ...lines.map((one) => one.starts).filter((day) => day > from)].sort();
	return days.find((day) => [...heldOn(lines, day).values()].reduce((sum, one) => sum + one, 0) > WHOLE) ?? "";
}

/** An order, as its shares are worked out. */
export interface Placed {
	id: number;
	starts: string;
	ends: string;
	/** The package it was booked from, or 0. */
	package_id: number;
	/** The placement of each of its flights that is paid for. */
	placements: number[];
	/** How many posts and episodes it pays for. */
	mentions: number;
}

/**
 * Split what orders earned. The shares of the package an order was booked from
 * come first, on the days they hold. On any other day, each flight's part goes
 * by its placement: what its own price earned, or else a like part for each
 * flight and mention. Never more than all of it, and what doesn't divide stays
 * with the operator. Pure.
 */
export function splitUp(lines: Line[], shares: Share[], orders: Map<number, Placed>): Due[] {
	const of = new Map<string, Share[]>();
	for (const one of shares) of.set(`${one.record} ${one.record_id}`, [...(of.get(`${one.record} ${one.record_id}`) ?? []), one]);
	const over = new Map<string, Map<number, number>>();
	const held = (key: string, from: string, to: string, instead = "") => {
		const about = `${key} ${from} ${to} ${instead}`;
		const found = over.get(about) ?? heldOver(of.get(key) ?? [], from, to, of.get(instead));
		over.set(about, found);
		return found;
	};
	const many = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
	return lines.flatMap((line): Due[] => {
		const order = orders.get(line.order_id);
		if (!order) return [];
		const pack = `package ${order.package_id}`;
		const due = (sums: Map<number, number>) =>
			[...sums]
				.map(([payee, amount]) => ({
					...{ payee_id: payee, order_id: line.order_id, month: line.month, of: line.of, currency: line.currency },
					// A sum of parts can be a hair under a whole unit.
					amount: Math.trunc(Number(amount.toFixed(6))),
				}))
				.filter((one) => one.amount !== 0);
		const sums = new Map<number, number>();
		const add = (amount: number, days: number, parts: Map<number, number>) => {
			for (const [id, part] of parts) sums.set(id, (sums.get(id) ?? 0) + (amount * part) / (days * WHOLE));
		};
		const last = addDays(`${addDays(`${line.of}-28`, 4).slice(0, 7)}-01`, -1);
		const from = order.starts > `${line.of}-01` ? order.starts : `${line.of}-01`;
		const to = order.ends !== "" && order.ends < last ? order.ends : last;
		// An order whose days moved away from a month is corrected by what held in all of it.
		const [first, end] = from <= to ? [from, to] : [`${line.of}-01`, last];
		const days = many(first, end);
		add(line.amount, days, held(pack, first, end));
		if (line.flights)
			for (const { placement, amount, starts, ends } of line.flights) add(amount, many(starts, ends), held(`placement ${placement}`, starts, ends, pack));
		else for (const id of order.placements) add(line.amount / (order.placements.length + order.mentions), days, held(`placement ${id}`, first, end, pack));
		return due(sums);
	});
}

/**
 * A correction changes what people are due the way it changes what was earned:
 * an order that is gone takes back exactly what was written down. Pure.
 */
export function corrected(line: Line, was: number, dues: Due[]): Due[] {
	return dues
		.map((one) => ({ ...one, month: line.month, amount: Math.trunc((one.amount * (was + line.amount)) / was) - one.amount }))
		.filter((one) => one.amount !== 0);
}

/**
 * What changes for people where an order's lines have prices, or had: what they
 * are due of all of that month now, without what was written down. Pure.
 */
function anew(line: Line, was: number, dues: Due[], shares: Share[], orders: Map<number, Placed>): Due[] {
	const now = new Map(splitUp([{ ...line, amount: was + line.amount }], shares, orders).map((one) => [one.payee_id, one.amount]));
	const gave = new Map(dues.map((one) => [one.payee_id, one.amount]));
	return [...new Set([...now.keys(), ...gave.keys()])]
		.map((payee) => ({
			...{ payee_id: payee, order_id: line.order_id, month: line.month, of: line.of, currency: line.currency },
			amount: (now.get(payee) ?? 0) - (gave.get(payee) ?? 0),
		}))
		.filter((one) => one.amount !== 0);
}

/** What people are due of some lines, as the shares are now. */
export async function duesOf(db: D1Database, lines: Line[]): Promise<Due[]> {
	const { results: shares } = await db.prepare("SELECT id, payee_id, record, record_id, part, starts FROM shares").all<Share>();
	if (shares.length === 0 || lines.length === 0) return [];
	const late = JSON.stringify([...new Set(lines.filter((one) => one.of !== one.month).map((one) => one.order_id))]);
	const [earned, due] = await db.batch([
		db
			.prepare(
				`SELECT order_id, of_month AS "of", currency, SUM(amount) AS amount FROM earned WHERE order_id IN (SELECT value FROM json_each(?)) GROUP BY 1, 2, 3 HAVING SUM(amount) <> 0`,
			)
			.bind(late),
		db
			.prepare(
				`SELECT order_id, payee_id, '' AS month, of_month AS "of", currency, SUM(amount) AS amount FROM dues WHERE order_id IN (SELECT value FROM json_each(?)) GROUP BY 1, 2, 4, 5`,
			)
			.bind(late),
	]);
	const keyed = (one: Pick<Line, "order_id" | "of" | "currency">) => `${one.order_id} ${one.of} ${one.currency}`;
	const was = new Map((earned.results as Line[]).map((one) => [keyed(one), one.amount]));
	const gave = Map.groupBy(due.results as Due[], keyed);
	const { results } = await db
		.prepare(
			`SELECT o.id, o.starts, o.ends, o.package_id,
			(SELECT GROUP_CONCAT(placement_id) FROM flights WHERE order_id = o.id AND pays = '') AS placements, (SELECT COUNT(*) FROM mentions WHERE order_id = o.id AND pays = '') AS mentions
			FROM orders o WHERE o.id IN (SELECT value FROM json_each(?))`,
		)
		.bind(JSON.stringify([...new Set(lines.map((one) => one.order_id))]))
		.all<Omit<Placed, "placements"> & { placements: string | null }>();
	const fresh = lines.filter((one) => one.of === one.month || !was.has(keyed(one)));
	const changed = lines.filter((one) => one.of !== one.month && was.has(keyed(one)));
	const placed = new Map(results.map((one) => [one.id, { ...one, placements: (one.placements ?? "").split(",").filter(Boolean).map(Number) }]));
	return [
		...splitUp(fresh, shares, placed),
		...changed.flatMap((one) => {
			const [before, given] = [was.get(keyed(one)) ?? 0, gave.get(keyed(one)) ?? []];
			return one.again ? anew(one, before, given, shares, placed) : corrected(one, before, given);
		}),
	];
}

export interface Sharing {
	payees: Payee[];
	shares: Share[];
	/** The first day a share can start. */
	open: string;
	today: string;
}

/** Everyone who gets a share, and every line of who gets what. `month` is the one that is open. */
export async function sharing(db: D1Database, month: string, now: number): Promise<Sharing> {
	await ready(db);
	const [payees, shares] = await db.batch([
		db.prepare("SELECT id, name FROM payees ORDER BY name COLLATE NOCASE, id"),
		db.prepare("SELECT id, payee_id, record, record_id, part, starts FROM shares ORDER BY starts, id"),
	]);
	return { payees: payees.results as Payee[], shares: shares.results as Share[], open: `${month}-01`, today: dayIn(now, "UTC") };
}

/** What a percent is as it is typed, in hundredths, or null. */
const readPart = (typed: string): number | null => {
	const part = /^\d{1,3}([.,]\d{1,2})?%?$/.test(typed) ? Math.round(Number(typed.replace(",", ".").replace("%", "")) * 100) : null;
	return part !== null && part <= WHOLE ? part : null;
};

/** Give somebody a share from a day on, or another one than they had. 0 ends it. */
export async function setShare(db: D1Database, values: Values, month: string, actor: Actor, now: number): Promise<string> {
	const text = (name: string) => String(values[name] ?? "").trim();
	const { payees, shares, open } = await sharing(db, month, now);
	const [record, id] = text("of").split(":") as [Of, string];
	const place =
		["placement", "package"].includes(record) &&
		(await db
			.prepare(`SELECT 1 FROM ${record === "package" ? "packages" : "placements"} WHERE id = ?`)
			.bind(Number(id))
			.first());
	if (!place) throw new Problem("Choose the placement or the package it is a share of.");
	const name = text("name");
	const chosen =
		payees.find((one) => String(one.id) === text("payee")) ?? payees.find((one) => one.name !== "" && one.name.toLowerCase() === name.toLowerCase());
	if (!chosen && (name === "" || name.length > LONGEST)) throw new Problem(`Write who gets it, in up to ${LONGEST} characters.`);
	const part = readPart(text("percent"));
	if (part === null) throw new Problem("Write the share as a percent from 0 to 100, such as 20 or 12.5.");
	const starts = text("starts");
	if (!isDay(starts)) throw new Problem("Choose the first day it holds.");
	if (starts < open) throw new Problem(`The months before are closed, so it can start on ${written(open)} at the earliest.`);
	const its = shares.filter((one) => one.record === record && one.record_id === Number(id));
	if (part === 0 && (!chosen || !its.some((one) => one.payee_id === chosen.id))) throw new Problem("They have no share of that to end.");
	const next: Share = { id: Number.MAX_SAFE_INTEGER, payee_id: chosen?.id ?? 0, record, record_id: Number(id), part, starts };
	const day = overOn([...its, next], starts);
	if (day) throw new Problem(`That would give away more than 100% of it on ${written(day)}. Lower another share first.`);
	const newest = shares.reduce((most, one) => Math.max(most, one.id), 0);
	const unchanged = "COALESCE((SELECT MAX(id) FROM shares), 0) = ?";
	const [, made] = await db.batch([
		chosen ? db.prepare("SELECT 1") : db.prepare(`INSERT INTO payees (name, at) SELECT ?, ? WHERE ${unchanged}`).bind(name, now, newest),
		db
			.prepare(
				`INSERT INTO shares (payee_id, record, record_id, part, starts, at, actor) SELECT COALESCE(NULLIF(?1, 0), (SELECT MAX(id) FROM payees)), ?2, ?3, ?4, ?5, ?6, ?7 WHERE COALESCE((SELECT MAX(id) FROM shares), 0) = ?8`,
			)
			.bind(chosen?.id ?? 0, record, Number(id), part, starts, now, actor.name, newest),
	]);
	if (made.meta.changes === 0) throw new Outdated("Somebody else changed a share meanwhile, so nothing was saved. Look at them again.");
	return part === 0 ? "Ended." : "Saved.";
}

/** Take a person's name away. What they were due stays, under a number. */
export async function forgetPayee(db: D1Database, id: number): Promise<void> {
	await ready(db);
	const done = await db.prepare("UPDATE payees SET name = '' WHERE id = ? AND name <> ''").bind(id).run();
	if (done.meta.changes === 0) throw new Problem("That name is gone already.");
}
