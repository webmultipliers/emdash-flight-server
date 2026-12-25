/** What the operator does with an order there already: renew it, and record its payments. What a payment service says goes the same way (pay.ts). */

import { COUNTS, CREDITED, fromUnits, MOST_PARTS, RECEIVED, splitPrice, toUnits, writeParts } from "./orders.ts";
import { openIssues, takers } from "./newsletters.ts";
import { NEW_KEY } from "./schema.ts";
import { PRICED } from "./earned.ts";
import { load } from "./load.ts";
import { divide, isPaid, PAID, PAYS, pricedLines, sumOf } from "./prices.ts";
import { type Actor, type Issue, type Mention, type Order, ORDER, Outdated, Problem, type Records, save, sayChange, siteOf } from "./store.ts";
import { addDays, dayIn, isDay } from "./time.ts";

/** The first day a renewal would have: right after the order it follows, or today when that is over. */
export const renewsOn = (order: Order, today: string): string => (order.ends !== "" && order.ends >= today ? addDays(order.ends, 1) : today);

/** An order's spots in issues again, each in the next issue of its newsletter with a free one. */
function again(order: Order, all: Records, starts: string, now: number): { mention: Mention; issue: Issue }[] {
	const today = dayIn(now, siteOf(order, all)?.time_zone ?? "UTC");
	const left = openIssues(all.newsletters, all.issues, takers(all), today).filter((one) => one.day >= starts);
	const issueOf = (mention: Mention) => all.issues.find((one) => one.id === mention.issue_id);
	return all.mentions
		.filter((one) => one.order_id === order.id && one.kind === "issue")
		.sort((a, b) => (issueOf(a)?.day ?? "").localeCompare(issueOf(b)?.day ?? ""))
		.map((mention) => {
			const newsletter = issueOf(mention)?.newsletter_id;
			const at = left.findIndex((one) => one.newsletter_id === newsletter);
			if (at < 0) {
				const name = all.newsletters.find((one) => one.id === newsletter)?.name ?? "Its newsletter";
				throw new Problem(`${name} has too few issues with a free spot from that day on. Plan more of them on its screen first.`);
			}
			return { mention, issue: left.splice(at, 1)[0] };
		});
}

/**
 * Copy an order to new dates, as a draft: its terms, every flight that is on,
 * each as many days after the first as it was, a spot in as many issues, and its posts and episodes. A free one makes up for a problem.
 * Asked for twice with the same first day, it is made once.
 */
export async function renew(
	db: D1Database,
	id: number,
	{ starts, free = false, until = "" }: { starts: string; free?: boolean; until?: string },
	actor: Actor,
	now: number,
): Promise<{ id: number; again: boolean }> {
	if (!isDay(starts)) throw new Problem("Choose the first day.");
	if (until !== "" && !isDay(until)) throw new Problem("The last day of the hold isn’t a date.");
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] }, ahead: true });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	if (all.sponsors.some((one) => one.id === order.sponsor_id && one.archived))
		throw new Problem("Its sponsor is archived. Bring them back on their own screen first.");
	const name = `${free ? "make-good" : "renewal"} ${id} ${starts}`;
	const find = () => db.prepare("SELECT o.id FROM bookings b JOIN orders o ON o.id = b.order_id WHERE b.name = ?").bind(name).first<{ id: number }>();
	const made = await find();
	if (made) return { id: made.id, again: true };

	const mentions = again(order, all, starts, now);
	const last =
		mentions
			.map(({ issue }) => issue.day)
			.sort()
			.at(-1) ?? "";
	const alone = !all.flights.some((one) => one.order_id === id) && all.mentions.every((one) => one.order_id !== id || one.kind === "issue");
	const later = `${Math.round((Date.parse(starts) - Date.parse(order.starts)) / 86400000)} days`;
	// The price of a flight that was turned off goes to those that are copied, so that the lines still add up.
	const own = all.flights.filter((one) => one.order_id === id).sort((a, b) => a.id - b.id);
	const copied = own.filter((one) => one.enabled);
	const gone = pricedLines(order, all) ? sumOf(own.filter((one) => !one.enabled && isPaid(order, one)).map((one) => ({ amount: one.price ?? 0 }))) : 0;
	const bought = copied.filter((one) => isPaid(order, one));
	const added = divide(
		gone,
		bought.map((one) => one.price ?? 0),
	);
	const more = new Map(bought.map((one, at) => [one.id, added[at]]));
	const prices = JSON.stringify(
		free ? [] : copied.map((one) => [one.id, gone > 0 && more.has(one.id) ? (one.price ?? 0) + (more.get(one.id) ?? 0) : one.price]),
	);
	// What makes up for something is free as a whole.
	const pays = free ? "''" : "pays";
	const moved = (column: string) => `CASE ${column} WHEN '' THEN '' ELSE date(${column}, ?2) END`;
	try {
		await db.batch([
			db
				.prepare(
					`INSERT INTO orders (sponsor_id, name, kind, status, starts, ends, amount, currency, trade, trade_value, campaign, reports, whole, prepaid, shares, renew_days, held_until, follows, package_id)
					SELECT sponsor_id, name, ${free ? "CASE kind WHEN 'house' THEN kind ELSE 'comp' END" : "kind"}, 'draft', ${moved("starts")}, CASE WHEN ends = '' OR ?4 = '' THEN ${moved("ends")} WHEN ?5 = 1 THEN ?4 ELSE MAX(date(ends, ?2), ?4) END, ${free ? "NULL" : "amount"}, currency, ${free ? "'', NULL" : "trade, trade_value"}, campaign, reports, whole, prepaid, shares, renew_days, ?3, id, package_id FROM orders WHERE id = ?1`,
				)
				.bind(id, later, until, last, Number(alone)),
			db
				.prepare(
					`INSERT INTO flights (order_id, creative_id, turns, more, placement_id, tier, voice, share, goal, starts, ends, pages, except_pages, devices, countries, weekdays, hours, pays, price)
					SELECT ${ORDER}, creative_id, turns, more, placement_id, tier, voice, share, goal, ${moved("starts")}, ${moved("ends")}, pages, except_pages, devices, countries, weekdays, hours, ${pays},
					(SELECT value->>1 FROM json_each(?3) WHERE value->>0 = flights.id)
					FROM flights WHERE order_id = ?1 AND enabled = 1 ORDER BY id`,
				)
				.bind(id, later, prices),
			...mentions.map(({ mention, issue }) =>
				db
					.prepare(`INSERT INTO mentions (order_id, creative_id, issue_id, price, pays, key) VALUES (${ORDER}, ?, ?, ?, ?, ${NEW_KEY})`)
					.bind(mention.creative_id, issue.id, free ? null : mention.price, free ? "" : mention.pays),
			),
			// A post or an episode is a new one, as much later.
			db
				.prepare(
					`INSERT INTO mentions (order_id, creative_id, kind, site_id, name, day, link, price, pays, key)
					SELECT ${ORDER}, creative_id, kind, site_id, name, ${moved("day")}, link, ${free ? "NULL" : "price"}, ${pays}, ${NEW_KEY} FROM mentions WHERE order_id = ?1 AND kind <> 'issue' ORDER BY id`,
				)
				.bind(id, later),
			db
				.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'order', ${ORDER}, ?)`)
				.bind(now, actor.name, actor.via, free ? `Made as a draft, to make up for order #${id}` : `Made as a draft, to renew order #${id}`),
			db.prepare("DELETE FROM bookings WHERE name = ? AND order_id NOT IN (SELECT id FROM orders)").bind(name),
			db.prepare(`INSERT INTO bookings (name, order_id) VALUES (?, ${ORDER})`).bind(name),
		]);
	} catch (error) {
		// Pressed twice at the same moment. The other one made it.
		const theirs = String(error).includes("UNIQUE") ? await find() : null;
		if (theirs) return { id: theirs.id, again: true };
		throw error;
	}
	return { id: (await find())?.id as number, again: false };
}

export interface Payment {
	id: number;
	day: string;
	/** Below 0 when it went back. */
	amount: number;
	reference: string;
	/** Which service said so: "stripe", "stripe-test" for one in a sandbox, or empty when it was recorded by hand. */
	source: string;
	/** What that service calls it. */
	external: string;
	/** Its disputes at the sponsor's bank, as their names there and how they stand, such as "dp_1:open,dp_2:won", or empty. */
	disputed: string;
	/** 1 when it was for a change that isn't made, so it doesn't count for the order. */
	apart: number;
}

/** The disputes of a payment, each with how it stands: open, won or lost. */
export const disputesOf = (disputed: string): Map<string, string> =>
	new Map(disputed.split(",").flatMap((one) => (one.includes(":") ? [one.split(":") as [string, string]] : [])));

/** What was recorded for an order, the latest day first. */
export async function payments(db: D1Database, order: number): Promise<Payment[]> {
	const { results } = await db
		.prepare(
			`SELECT id, day, amount, reference, source, external, disputed, NOT ${COUNTS()} AS apart FROM payments WHERE order_id = ? ORDER BY day DESC, id DESC LIMIT 100`,
		)
		.bind(order)
		.all<Payment>();
	return results;
}

/**
 * Authorize an order that goes live once it is paid, when it just was. It goes
 * in the batch of a payment, or of credit that was used, right after it, and does nothing when that kept
 * nothing. Days whose hold ended may be someone else's, so those wait for the
 * operator.
 */
export const authorizing = (db: D1Database, id: number, today: string, actor: Actor, now: number): D1PreparedStatement[] => [
	db
		.prepare(
			`UPDATE orders SET status = 'authorized' WHERE changes() > 0 AND id = ?1 AND status = 'draft' AND prepaid = 1 AND kind = 'paid' AND (held_until = '' OR held_until >= ?2)
			AND CASE WHEN deposit = 1 AND parts <> '' THEN json_extract(parts, '$[0][1]') ELSE amount END <= ${RECEIVED("?1")} + ${CREDITED("?1")}`,
		)
		.bind(id, today),
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, 'Authorized, because it is paid' WHERE changes() > 0")
		.bind(now, actor.name, actor.via, id),
];

/** Split an order's price into parts a month apart. The form of the order changes each of them. */
export async function splitOrder(
	db: D1Database,
	id: number,
	{ first = "", many = "", percent = "" }: { first?: string; many?: string; percent?: string },
	actor: Actor,
	now: number,
	seen?: number,
): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	if (order.kind !== "paid" || !order.amount) throw new Problem("Give the order its price first.");
	if (!isDay(first)) throw new Problem("Choose the day the first part is due.");
	const [parts, deposit] = [Number(many), Number(percent || 0)];
	if (!Number.isInteger(parts) || parts < 2 || parts > MOST_PARTS) throw new Problem(`Choose from 2 to ${MOST_PARTS} parts.`);
	if (!(deposit >= 0 && deposit < 100)) throw new Problem("The deposit is a percent of the price, below 100.");
	const split = splitPrice(order.amount, first, parts, deposit);
	if (split.some(([, amount]) => amount < 1)) throw new Problem("The price is too small for that many parts.");
	await save(db, "orders", id, { parts: writeParts(split, order.currency) }, actor, now, seen);
}

/**
 * Say what each line of an order costs: its flights, and its spots in
 * newsletters, its posts and its episodes. All of them at once, so that they
 * never add up only halfway. An empty one has no price of its own. A line can
 * be a trade or free instead, which is never a part of the order's price.
 *
 * @param typed What was typed, by the line, such as "flight-3" and "flight-3-pays", and what was received for the trades.
 */
export async function setPrices(db: D1Database, id: number, typed: Record<string, unknown>, actor: Actor, now: number, seen = Infinity): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	if (order.archived) throw new Problem("This order is archived. Bring it back first.");
	if (order.kind !== "paid") throw new Problem("Only a paid order has prices.");
	const lines = [
		...all.flights.filter((one) => one.order_id === id).map((one) => ({ kind: "flight", id: one.id, price: one.price, pays: one.pays })),
		...all.mentions.filter((one) => one.order_id === id).map((one) => ({ kind: "mention", id: one.id, price: one.price, pays: one.pays })),
	];
	const amount = (name: string, or: number | null): number | null => {
		const said = typed[name];
		if (typeof said !== "string") return or;
		const units = said.trim() === "" ? null : toUnits(said.trim(), order.currency);
		if (said.trim() !== "" && units === null) throw new Problem(`Write each price as a number, such as 100.00. “${said.trim()}” isn’t one.`);
		return units;
	};
	const changed = lines.flatMap((one) => {
		const price = amount(`${one.kind}-${one.id}`, one.price);
		const said = typed[`${one.kind}-${one.id}-pays`] ?? one.pays;
		const pays = said === PAID ? "" : said;
		if (typeof pays !== "string" || !Object.hasOwn(PAYS, pays)) throw new Problem("Choose whether each line is paid, a trade or free.");
		return price === one.price && pays === one.pays ? [] : [{ ...one, price, pays }];
	});
	const got = {
		trade: typeof typed.trade === "string" ? typed.trade.trim() : order.trade,
		trade_value: amount("trade_value", order.trade_value),
		currency: order.currency,
	};
	const swapped = got.trade !== order.trade || got.trade_value !== order.trade_value;
	if (changed.length === 0 && !swapped) return;
	const what = changed.map(
		(one) =>
			`${one.kind} #${one.id} ${one.price === null ? "without one" : fromUnits(one.price, order.currency)}${one.pays === "" ? "" : one.pays === "trade" ? " for a trade" : " and free"}`,
	);
	const said = [...(what.length > 0 ? [`${PRICED} set: ${what.join(", ")}`] : []), ...(swapped ? [sayChange(order, got)] : [])].join(". ");
	const same = "NOT EXISTS (SELECT 1 FROM changes WHERE record = 'order' AND record_id = ? AND id > ?)";
	const since = [id, Math.min(seen, all.version)];
	const results = await db.batch([
		...changed.map((one) =>
			db.prepare(`UPDATE ${one.kind}s SET price = ?, pays = ? WHERE id = ? AND order_id = ? AND ${same}`).bind(one.price, one.pays, one.id, id, ...since),
		),
		db.prepare(`UPDATE orders SET trade = ?, trade_value = ? WHERE id = ? AND ${same}`).bind(got.trade, got.trade_value, id, ...since),
		db
			.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE ${same}`)
			.bind(now, actor.name, actor.via, id, said, ...since),
	]);
	if (results[changed.length + 1].meta.changes === 0) throw new Outdated("This order was changed since you opened it, so nothing was saved. Look at it again.");
}

/** How long the same payment from a tool is taken for one that was sent twice, in seconds. */
const TWICE = 600;
/** In SQL: whether a payment is one of those. ?6 is whether a tool sent it, and ?7 is how the log says it. */
const REPEATED = `(?6 AND EXISTS (SELECT 1 FROM payments WHERE order_id = ?1 AND day = ?2 AND amount = ?3 AND reference = ?4 AND source = '')
	AND EXISTS (SELECT 1 FROM changes WHERE record = 'order' AND record_id = ?1 AND what = ?7 AND at > ?8))`;

/**
 * Record that money came in for an order, or was given back. Pressed twice, it
 * is recorded once: the second one didn't see the first. A tool has no form
 * that says what it saw, so there the same payment within minutes is refused.
 *
 * @param seen The newest change there was when the form was drawn.
 */
export async function recordPayment(
	db: D1Database,
	id: number,
	{ amount: typed, day, back = false, reference = "" }: { amount: string; day: string; back?: boolean; reference?: string },
	actor: Actor,
	now: number,
	seen?: number,
): Promise<void> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	if (order.kind !== "paid") throw new Problem("Only a paid order has payments.");
	const amount = toUnits(typed.trim(), order.currency);
	if (!amount) throw new Problem("Write the amount as a number, such as 250.00.");
	if (!isDay(day)) throw new Problem("Choose the day.");
	if (/:\/\/|^www\./i.test(reference)) throw new Problem("The reference is a plain ID, such as a receipt number, not a link.");
	const said = `${fromUnits(amount, order.currency)} ${order.currency}`;
	const what = back ? `Refund recorded: ${said}` : `Payment recorded: ${said}`;
	const sent = [id, day, back ? -amount : amount, reference.trim(), seen ?? Number.MAX_SAFE_INTEGER, Number(actor.via === "mcp"), what, now - TWICE];
	const [kept] = await db.batch([
		// Checked as it is written, so two at once can't give back more than came in.
		db
			.prepare(
				`INSERT INTO payments (order_id, day, amount, reference) SELECT ?1, ?2, ?3, ?4 WHERE (?3 > 0 OR
				(SELECT COALESCE(SUM(p.amount), 0) + CASE WHEN o.payment = 'paid' THEN MAX(0, COALESCE(o.amount, 0) - ${CREDITED("o.id")} - COALESCE(SUM(CASE WHEN p.amount > 0 THEN p.amount END), 0)) ELSE 0 END
					FROM orders o LEFT JOIN payments p ON p.order_id = o.id AND ${COUNTS("p")} WHERE o.id = ?1) + ?3 >= 0)
				AND NOT EXISTS (SELECT 1 FROM changes WHERE record = 'order' AND record_id = ?1 AND id > ?5)
				AND NOT ${REPEATED}`,
			)
			.bind(...sent),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, id, what),
		...(back ? [] : authorizing(db, id, dayIn(now, siteOf(order, all)?.time_zone ?? "UTC"), actor, now)),
	]);
	if (kept.meta.changes > 0) return;
	if (seen !== undefined && (await db.prepare(`SELECT 1 FROM changes WHERE record = 'order' AND record_id = ? AND id > ?`).bind(id, seen).first()))
		throw new Outdated("This order was changed since you opened it, so nothing was recorded. Look under Payments whether this one is there already.");
	const again = await db
		.prepare(`SELECT ${REPEATED} AS yes`)
		.bind(...sent)
		.first<{ yes: number }>();
	throw new Problem(
		again?.yes
			? `${said} for ${day} was recorded a moment ago, so it wasn’t recorded again. If this is another payment, give it a reference of its own.`
			: "That is more than was paid.",
	);
}

/**
 * Say which change of its order an earlier payment was for: before 0.72.0 that
 * was only kept with the page it was paid on. It is said where one payment and
 * one page fit each other, and for what went back of it in full. Any other
 * stays as it was.
 */
export async function tieToChanges(db: D1Database): Promise<void> {
	const alike = (amount: string) => `(SELECT COUNT(*) FROM payments q WHERE q.order_id = payments.order_id AND q.source <> '' AND q.amount = ${amount})`;
	const pages = "FROM checkouts k WHERE k.order_id = payments.order_id AND k.amount = payments.amount AND k.status = 'paid'";
	const its = "FROM payments q WHERE q.order_id = payments.order_id AND q.amount = -payments.amount AND q.change_id > 0 AND q.id < payments.id";
	await db.batch([
		db.prepare(
			`UPDATE payments SET change_id = (SELECT k.change_id ${pages}) WHERE change_id = 0 AND source <> '' AND amount > 0
			AND EXISTS (SELECT 1 ${pages} AND k.change_id > 0) AND (SELECT COUNT(*) ${pages}) = 1 AND ${alike("payments.amount")} = 1`,
		),
		db.prepare(
			`UPDATE payments SET change_id = (SELECT q.change_id ${its}) WHERE change_id = 0 AND source <> '' AND amount < 0
			AND EXISTS (SELECT 1 ${its}) AND ${alike("payments.amount")} = 1 AND ${alike("-payments.amount")} = 1`,
		),
	]);
}

/** Take back a payment that was recorded by mistake. */
export async function dropPayment(db: D1Database, order: number, id: number, actor: Actor, now: number): Promise<void> {
	const [gone] = await db.batch([
		// What a service says it took is taken back there, or the record would say less than its account.
		db.prepare("DELETE FROM payments WHERE id = ? AND order_id = ? AND source <> 'stripe'").bind(id, order),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, 'A recorded payment was removed' WHERE changes() > 0")
			.bind(now, actor.name, actor.via, order),
	]);
	if (gone.meta.changes > 0) return;
	const kept = await db.prepare("SELECT 1 FROM payments WHERE id = ? AND order_id = ?").bind(id, order).first();
	throw new Problem(kept ? "That one came from Stripe. Refund it there, and this order shows it within the hour." : "That payment is gone.");
}
