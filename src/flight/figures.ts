/**
 * Numbers an operator adds to an order's results: something this server can't
 * count, such as page views from their own analytics. They are the operator's
 * word, so they are always shown apart, with where they are from, and nothing
 * else reads them: no rate, credit, share or audit.
 */

import { ready } from "./schema.ts";
import { FOR_SITE } from "./scope.ts";
import { type Actor, Problem, type Values } from "./store.ts";
import { brief, dayIn, isDay } from "./time.ts";
import { asWords, locale } from "./words.ts";

/** One number of the operator's. */
export interface Figure {
	id: number;
	order_id: number;
	/** What it is, such as page views. */
	name: string;
	number: number;
	/** The days it is for. */
	starts: string;
	ends: string;
	/** Where it is from, in the operator's words. */
	source: string;
}

/** How long its words can be, and how many an order can have. */
export const LONGEST_FIGURE = { name: 60, source: 100 };
const MOST = 20;

export const sayNumber = (number: number): string => number.toLocaleString(locale(), { maximumFractionDigits: 2 });

/** Read one as it was typed. Pure. */
export function readFigure(values: Values, today: string): Omit<Figure, "id" | "order_id"> {
	const [name, typed, starts, last, source] = ["name", "number", "starts", "ends", "source"].map((one) => String(values[one] ?? "").trim());
	const ends = last || starts;
	const number = Number(typed.replace(/[,\s]/g, "") || Number.NaN);
	if (name === "" || name.length > LONGEST_FIGURE.name) throw new Problem(`Say what the number is, in up to ${LONGEST_FIGURE.name} characters.`);
	if (!/^\d{1,12}(\.\d{1,2})?$/.test(typed.replace(/[,\s]/g, ""))) throw new Problem("Write the number in digits, such as 1200.");
	if (!isDay(starts) || !isDay(ends)) throw new Problem("Choose the days the number is for.");
	if (ends < starts) throw new Problem("The last day is before the first.");
	if (ends > today) throw new Problem("Choose days that have been. A number says what happened, not what will.");
	if (source === "" || source.length > LONGEST_FIGURE.source) throw new Problem(`Say where the number is from, in up to ${LONGEST_FIGURE.source} characters.`);
	return { name, number, starts, ends, source };
}

/** An order's, or those of all orders that begin on some days, the oldest first. */
export async function figuresOf(
	db: D1Database,
	{ order = 0, from = "", to = "9999-12-31" }: { order?: number; from?: string; to?: string },
	limit = 5000,
): Promise<(Figure & { sponsor: string })[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT g.*, n.name AS sponsor FROM order_figures g JOIN orders o ON o.id = g.order_id JOIN sponsors n ON n.id = o.sponsor_id
			WHERE (?1 = 0 OR g.order_id = ?1) AND g.starts BETWEEN ?2 AND ?3
			ORDER BY g.starts, g.id LIMIT ${limit}`,
		)
		.bind(order, from, to)
		.all<Figure & { sponsor: string }>();
	return results;
}

const said = (one: Pick<Figure, "name" | "number" | "starts" | "ends" | "source">): string =>
	`“${one.name}”, ${sayNumber(one.number)}, ${one.starts === one.ends ? brief(one.starts) : `${brief(one.starts)} to ${brief(one.ends)}`}, from ${one.source}`;

const noted = (db: D1Database, order: number, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, order, what);

/** Add a number to an order, or change one of its own. */
export async function keepFigure(db: D1Database, order: number, id: number | null, values: Values, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const its = await db
		.prepare(`SELECT ${FOR_SITE("time_zone")} AS time_zone FROM orders o WHERE o.id = ?`)
		.bind(order)
		.first<{ time_zone: string | null }>();
	if (!its) throw new Problem("That order is gone.");
	const one = readFigure(values, dayIn(now, its.time_zone ?? "UTC"));
	const all = await figuresOf(db, { order });
	const before = all.find((each) => each.id === id);
	if (id !== null && !before) throw new Problem("That number was removed.");
	if (id === null && all.length >= MOST) throw new Problem(`An order can have up to ${MOST} numbers of your own.`);
	const what = before ? `Number of ours changed: ${said(before)}, is now ${said(one)}` : `Number of ours added: ${said(one)}`;
	const told = [one.name, one.number, one.starts, one.ends, one.source];
	await db.batch([
		before
			? db.prepare("UPDATE order_figures SET name = ?, number = ?, starts = ?, ends = ?, source = ? WHERE id = ? AND order_id = ?").bind(...told, id, order)
			: db.prepare("INSERT INTO order_figures (name, number, starts, ends, source, order_id) VALUES (?, ?, ?, ?, ?, ?)").bind(...told, order),
		noted(db, order, what, actor, now),
	]);
}

export async function dropFigure(db: D1Database, order: number, id: number, actor: Actor, now: number): Promise<void> {
	const before = (await figuresOf(db, { order })).find((one) => one.id === id);
	if (!before) throw new Problem("That number was removed already.");
	await db.batch([
		db.prepare("DELETE FROM order_figures WHERE id = ? AND order_id = ?").bind(id, order),
		noted(db, order, `Number of ours removed: ${said(before)}`, actor, now),
	]);
}

/** What to know to read them, for the operator and for a sponsor. */
export const FIGURES_NOTE = asWords("This server didn’t count these and can’t check them. They are in no total, share or price.");
