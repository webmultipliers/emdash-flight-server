/**
 * Credit: what you owe a sponsor for a booking that fell short, as a balance
 * they use on another one. It is never money: nothing is paid out, and no sum
 * of what came in holds it.
 *
 * Every line stays. A credit that was given has its own, and each part of it
 * that was used, returned or ended has another, so a balance is always the sum
 * of lines that say why.
 */

import type { Audited } from "./audit.ts";
import { authorizing, fromTool, TWICE } from "./billing.ts";
import { load } from "./load.ts";
import { CAME_IN } from "./moved.ts";
import { CREDITED, decimals, fromUnits, owing, partOf, priceIn, RECEIVED, toUnits } from "./orders.ts";
import { isPaid, type Lines, pricedLines } from "./prices.ts";
import { closePages } from "./pay.ts";
import { ready } from "./schema.ts";
import { beyond } from "./scope.ts";
import { type Actor, type Order, Outdated, Problem, type Records, type Values } from "./store.ts";
import { dayIn, isDay } from "./time.ts";
import { todayIn } from "./today.ts";

export interface Credit {
	id: number;
	sponsor_id: number;
	/** The order a given one makes up for, or the one it was used on. 0 is none. */
	order_id: number;
	/** The given credit that this line takes from, or puts back into. 0 for a given one itself. */
	of_id: number;
	kind: "given" | "used" | "back" | "ended";
	/** In the currency's smallest unit, and below 0 where it takes away. */
	amount: number;
	currency: string;
	/** Why, in words the sponsor reads. */
	why: string;
	/** The last day a given one can be used, or empty. */
	ends: string;
	day: string;
	at: number;
	actor: string;
}

/** A credit that was given, and what is left of it. */
export interface Given extends Credit {
	rest: number;
}

/** What is left of what a sponsor was given, by currency. */
export interface Balance {
	currency: string;
	amount: number;
}

const WHY = 200;

/** Every line about a sponsor's credit, the newest first. */
export async function creditsOf(db: D1Database, sponsor: number): Promise<Credit[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM credits WHERE sponsor_id = ? ORDER BY id DESC").bind(sponsor).all<Credit>()).results;
}

/** The credit that can be used on a day, the one that ends first before the others. */
export function usable(lines: Credit[], today: string): Given[] {
	return lines
		.filter((one) => one.kind === "given" && (one.ends === "" || one.ends >= today))
		.map((one) => ({ ...one, rest: lines.reduce((sum, each) => sum + (each.of_id === one.id ? each.amount : 0), one.amount) }))
		.filter((one) => one.rest > 0)
		.sort((a, b) => (a.ends || "9").localeCompare(b.ends || "9") || a.id - b.id);
}

export function balances(lines: Credit[], today: string): Balance[] {
	const sums = new Map<string, number>();
	for (const one of usable(lines, today)) sums.set(one.currency, (sums.get(one.currency) ?? 0) + one.rest);
	return [...sums].map(([currency, amount]) => ({ currency, amount }));
}

/** A balance as people read it. Two currencies are never one sum. */
export const sayBalance = (some: Balance[]): string => some.map((one) => priceIn(one.amount, one.currency)).join(" and ");

/** What an order can still be given of its sponsor's credit. */
export const fitsOn = (order: Order, lines: Credit[], today: string): number =>
	order.kind !== "paid" || order.archived
		? 0
		: Math.min(owing(order, today).owed, balances(lines, today).find((one) => one.currency === order.currency)?.amount ?? 0);

/**
 * What a booking that got less than it was sold fell short by, as a part of its
 * price. A proposal for the operator, who gives it or doesn't. A flight that is
 * traded or given free counts for nothing here. Null where the
 * price has no days to be spread over, nothing fell short, or a mention is in
 * the same price and nobody said how much of it that is.
 */
export function shortfall(order: Order, audited: Audited[], lines: Credit[], all: Lines): number | null {
	const aside = new Set(all.flights.filter((one) => !isPaid(order, one)).map((one) => one.id));
	const found = audited.filter((one) => !aside.has(one.flight));
	if (order.kind !== "paid" || found.length === 0 || unknownPart(order, all)) return null;
	const priced = pricedLines(order, all);
	const lost = found.reduce((sum, one) => {
		const its = priced ? priced.find((each) => each.flight === one.flight) : order;
		const part = its ? partOf(its, { starts: one.from, ends: one.to }) : 0;
		return part === null || one.verdict !== "less" || one.due <= 0 ? sum : sum + part * (1 - one.got / one.due);
	}, 0);
	const given = lines.reduce((sum, one) => sum + (one.kind === "given" && one.order_id === order.id && one.currency === order.currency ? one.amount : 0), 0);
	// Without prices of their own, its flights have a like part of the order's.
	const units = Math.round(priced ? lost : lost / found.length) - given;
	return units > 0 ? units : null;
}

/** Whether an order's price is also for a post or an episode, and nothing says how much of it. */
export const unknownPart = (order: Order, all: Lines): boolean =>
	order.kind === "paid" &&
	order.amount !== null &&
	all.mentions.some((one) => one.order_id === order.id && isPaid(order, one)) &&
	pricedLines(order, all) === null;

/** Whoever works on some sites only can't change a balance that is also another site's. */
async function allowed(db: D1Database, { sites }: Actor, sponsor: number): Promise<void> {
	if (!sites) return;
	const elsewhere = await db
		.prepare(`SELECT 1 FROM sponsors WHERE id = ? AND id IN (${beyond("sponsors", sites)})`)
		.bind(sponsor)
		.first();
	if (elsewhere) throw new Problem("This sponsor also books on a site you don’t work on, so their credit is for an administrator.");
}

/** A line of the change log, when the statement before it changed something. */
const logged = (db: D1Database, record: "order" | "sponsor", id: number, what: string, actor: Actor, now: number, moved = "") =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, record, id, what, moved);

/** In SQL: whether a record is still as it was when its form was drawn, so that a form sent twice counts once. */
const UNCHANGED = (record: "order" | "sponsor", id: string, seen: string) =>
	`NOT EXISTS (SELECT 1 FROM changes WHERE record = '${record}' AND record_id = ${id} AND id > ${seen})`;

const todayOf = (all: Records, now: number, order?: Order): string => (order ? todayIn(all, now).order(order.id) : todayIn(all, now).any);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** What a form or a tool wrote as an amount. */
function read(values: Values, currency: string): number {
	const units = toUnits(text(values.amount), currency);
	if (!units) throw new Problem("Write the amount as a number, such as 50.00.");
	return units;
}

/**
 * Give a sponsor credit, for an order that fell short or for no order.
 *
 * @param seen The newest change there was when the form was drawn.
 */
export async function giveCredit(
	db: D1Database,
	about: { sponsor: number } | { order: number },
	values: Values,
	actor: Actor,
	now: number,
	seen?: number,
): Promise<number> {
	const all = await load(db, { now, sites: actor.sites, ids: "order" in about ? { orders: [about.order] } : { sponsors: [about.sponsor] } });
	const order = "order" in about ? all.orders.find((one) => one.id === about.order) : undefined;
	if ("order" in about && !order) throw new Problem("That order is gone.");
	const sponsor = all.sponsors.find((one) => one.id === ("order" in about ? order?.sponsor_id : about.sponsor));
	if (!sponsor) throw new Problem("That sponsor is gone.");
	if (sponsor.archived) throw new Problem("This sponsor is archived. Bring them back on their own screen first.");
	await allowed(db, actor, sponsor.id);
	const currency = (text(values.currency) || order?.currency || "").toUpperCase();
	if (decimals(currency) === null) throw new Problem("Write the currency as three letters, such as USD.");
	const amount = read(values, currency);
	const [why, ends, today] = [text(values.why), text(values.ends), todayOf(all, now, order)];
	if (why === "") throw new Problem("Say why, in words the sponsor can read.");
	if (why.length > WHY) throw new Problem(`Say why in up to ${WHY} characters.`);
	if (ends !== "" && !isDay(ends)) throw new Problem("The last day isn’t a date.");
	if (ends !== "" && ends < today) throw new Problem("The last day is over already.");
	const [record, id] = order ? (["order", order.id] as const) : (["sponsor", sponsor.id] as const);
	const said = `${fromUnits(amount, currency)} ${currency}`;
	// A tool has no form that says what it saw, so there the same credit within minutes is one that was sent twice.
	const same = `EXISTS (SELECT 1 FROM credits WHERE sponsor_id = ?1 AND order_id = ?2 AND kind = 'given' AND amount = ?3 AND currency = ?4 AND why = ?5 AND at > ?12)`;
	const since = fromTool(actor) ? now - TWICE : Number.MAX_SAFE_INTEGER;
	const [made] = await db.batch([
		db
			.prepare(
				`INSERT INTO credits (sponsor_id, order_id, kind, amount, currency, why, ends, day, at, actor)
				SELECT ?1, ?2, 'given', ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${UNCHANGED(record, "?10", "?11")} AND NOT ${same}`,
			)
			.bind(sponsor.id, order?.id ?? 0, amount, currency, why, ends, today, now, actor.name, id, Math.min(seen ?? all.version, all.version), since),
		logged(db, "sponsor", sponsor.id, `Credit given: ${said}${order ? `, for order #${order.id}` : ""}`, actor, now),
		...(order ? [logged(db, "order", order.id, `Credit given to its sponsor: ${said}`, actor, now)] : []),
	]);
	if (made.meta.changes === 0 && fromTool(actor)) {
		const lines = await creditsOf(db, sponsor.id);
		if (lines.some((one) => one.kind === "given" && one.order_id === (order?.id ?? 0) && one.amount === amount && one.why === why && one.at > since))
			throw new Problem(`${said} was given a moment ago with the same reason, so it wasn’t given again. If this is another credit, say another reason.`);
	}
	if (made.meta.changes === 0) throw new Outdated(`This ${record} was changed since you opened it, so no credit was given. Look at it again.`);
	return sponsor.id;
}

/** In SQL: what is left of each credit that can be used, as g, for the sponsor ?1, the currency ?2 and the day ?3. */
const RESTS = `SELECT g.id, g.ends, (SELECT SUM(amount) FROM credits WHERE id = g.id OR of_id = g.id) AS rest FROM credits g
	WHERE g.sponsor_id = ?1 AND g.currency = ?2 AND g.kind = 'given' AND (g.ends = '' OR g.ends >= ?3)`;

/**
 * Use a sponsor's credit on an order. All of it is there and still owed as it is
 * written, or nothing is: two at once can't use the same credit.
 *
 * @param seen The newest change there was when the form was drawn.
 */
export async function useCredit(db: D1Database, id: number, typed: string, actor: Actor, now: number, seen?: number, send?: typeof fetch): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	if (order.kind !== "paid") throw new Problem("Only a paid order can use credit.");
	if (order.archived) throw new Problem("This order is archived. Bring it back first.");
	await allowed(db, actor, order.sponsor_id);
	const amount = read({ amount: typed }, order.currency);
	const today = todayOf(all, now, order);
	if (amount > owing(order, today).owed) throw new Problem("That is more than the order still owes.");
	if (
		fromTool(actor) &&
		(await db
			.prepare("SELECT 1 FROM credits WHERE order_id = ? AND kind = 'used' AND at > ? GROUP BY at HAVING SUM(amount) = ?")
			.bind(id, now - TWICE, -amount)
			.first())
	)
		throw new Problem(`${priceIn(amount, order.currency)} of credit was used on this order a moment ago, so it wasn’t used again. Look at the order first.`);
	// A page that is open asks for the whole of it, so it goes first.
	if (!(await closePages(db, id, now, send)))
		throw new Problem("A payment for this order is on its way, or its payment page can’t be closed now. Try again once that is settled.");
	const [used] = await db.batch([
		db
			.prepare(
				`WITH given AS (${RESTS}),
				lined AS (SELECT id, rest, SUM(rest) OVER (ORDER BY ends = '', ends, id) - rest AS before, SUM(rest) OVER () AS whole FROM given WHERE rest > 0)
				INSERT INTO credits (sponsor_id, order_id, of_id, kind, amount, currency, why, day, at, actor)
				SELECT ?1, ?4, id, 'used', -MIN(rest, ?5 - before), ?2, ?6, ?3, ?7, ?8 FROM lined
				WHERE whole >= ?5 AND before < ?5 AND ${UNCHANGED("order", "?4", "?9")}
				AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ?4 AND o.sponsor_id = ?1 AND o.currency = ?2 AND o.kind = 'paid' AND o.status <> 'cancelled' AND o.payment <> 'paid'
					AND o.amount - ${RECEIVED("o.id")} - ${CREDITED("o.id")} >= ?5)`,
			)
			.bind(order.sponsor_id, order.currency, today, id, amount, `Used on order #${id}`, now, actor.name, Math.min(seen ?? all.version, all.version)),
		logged(db, "order", id, `Credit used: ${fromUnits(amount, order.currency)} ${order.currency}`, actor, now, CAME_IN),
		...authorizing(db, id, today, actor, now),
	]);
	if (used.meta.changes > 0) return;
	const left = balances(await creditsOf(db, order.sponsor_id), today).find((one) => one.currency === order.currency)?.amount ?? 0;
	if (left < amount) throw new Problem(`Their credit is ${priceIn(left, order.currency)} now, so nothing was used.`);
	throw new Outdated("This order was changed since you opened it, so no credit was used. This is how it is now.");
}

/**
 * Put what an order used of credit back into the balance. It ends when it would
 * have. Where that day is over already, nobody could use it any more, so it is
 * given again without a last day.
 */
export async function returnCredit(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	await allowed(db, actor, order.sponsor_id);
	const [why, today] = [`Back from order #${id}`, todayOf(all, now, order)];
	/** What the order still uses of credit whose last day is over. Asked before it is put back. */
	const over = "FROM credits u JOIN credits g ON g.id = u.of_id WHERE u.order_id = ?1 AND u.kind IN ('used', 'back') AND g.ends <> '' AND g.ends < ?3";
	const [, , back] = await db.batch([
		db
			.prepare(
				`INSERT INTO credits (sponsor_id, kind, amount, currency, why, day, at, actor)
				SELECT u.sponsor_id, 'given', -SUM(u.amount), u.currency, ?2, ?3, ?4, ?5 ${over} GROUP BY u.sponsor_id, u.currency HAVING SUM(u.amount) < 0`,
			)
			.bind(id, why, today, now, actor.name),
		db
			.prepare(
				`INSERT INTO credits (sponsor_id, of_id, kind, amount, currency, why, day, at, actor)
				SELECT u.sponsor_id, u.of_id, 'ended', SUM(u.amount), u.currency, ?2, ?3, ?4, ?5 ${over} GROUP BY u.of_id HAVING SUM(u.amount) < 0`,
			)
			.bind(id, "Its last day passed, so it was given again", today, now, actor.name),
		db
			.prepare(
				`INSERT INTO credits (sponsor_id, order_id, of_id, kind, amount, currency, why, day, at, actor)
				SELECT sponsor_id, order_id, of_id, 'back', -SUM(amount), currency, ?2, ?3, ?4, ?5 FROM credits WHERE order_id = ?1 AND kind IN ('used', 'back') GROUP BY of_id HAVING SUM(amount) < 0`,
			)
			.bind(id, why, today, now, actor.name),
		logged(db, "order", id, `Credit put back: ${fromUnits(order.credited, order.currency)} ${order.currency}`, actor, now, CAME_IN),
	]);
	if (back.meta.changes === 0) throw new Problem("This order uses no credit any more.");
}

/** End what is left of a credit before its day, or one that was given by mistake. */
export async function endCredit(db: D1Database, sponsor: number, id: number, actor: Actor, now: number): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, ids: { sponsors: [sponsor] } });
	if (!all.sponsors.some((one) => one.id === sponsor)) throw new Problem("That sponsor is gone.");
	await allowed(db, actor, sponsor);
	const [ended] = await db.batch(ending(db, sponsor, id, "Ended by hand", todayOf(all, now), actor, now));
	if (ended.meta.changes === 0) throw new Problem("Nothing is left of that credit.");
}

/** Take away what is left of a credit, with a line that says why. */
const ending = (db: D1Database, sponsor: number, id: number, why: string, today: string, actor: Actor, now: number): D1PreparedStatement[] => [
	db
		.prepare(
			`INSERT INTO credits (sponsor_id, of_id, kind, amount, currency, why, day, at, actor)
			SELECT g.sponsor_id, g.id, 'ended', -(SELECT SUM(amount) FROM credits WHERE id = g.id OR of_id = g.id), g.currency, ?3, ?4, ?5, ?6 FROM credits g
			WHERE g.id = ?2 AND g.sponsor_id = ?1 AND g.kind = 'given' AND (SELECT SUM(amount) FROM credits WHERE id = g.id OR of_id = g.id) > 0`,
		)
		.bind(sponsor, id, why, today, now, actor.name),
	logged(db, "sponsor", sponsor, `Credit ended: ${why.charAt(0).toLowerCase()}${why.slice(1)}`, actor, now),
];

/** Write down which credit ended with its last day. Asked every hour. Nothing could use it since, whether that is written yet or not. */
export async function endCredits(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const { results: zones } = await db.prepare("SELECT DISTINCT time_zone FROM sites").all<{ time_zone: string }>();
	// It can be used on any site, so its last day is over once it is on all of them.
	const today = [...zones.map((one) => dayIn(now, one.time_zone)), ...(zones.length === 0 ? [dayIn(now, "UTC")] : [])].sort()[0];
	const { results } = await db
		.prepare(
			`SELECT g.id, g.sponsor_id FROM credits g WHERE g.kind = 'given' AND g.ends <> '' AND g.ends < ?1
			AND (SELECT SUM(amount) FROM credits WHERE id = g.id OR of_id = g.id) > 0 ORDER BY g.id LIMIT 20`,
		)
		.bind(today)
		.all<{ id: number; sponsor_id: number }>();
	const actor: Actor = { name: "Flight", via: "screen" };
	if (results.length > 0) await db.batch(results.flatMap((one) => ending(db, one.sponsor_id, one.id, "Its last day passed", today, actor, now)));
}
