/**
 * An order's sponsor asks to go on, on their private page: the same again,
 * right after it, as a draft the operator still authorizes (renew() in
 * billing.ts). It is offered once an order nears its last day, where nobody
 * else has those days.
 */

import { alerting } from "./alerts.ts";
import { fits } from "./amend.ts";
import { orderPrice } from "./agreements.ts";
import { renew } from "./billing.ts";
import { load } from "./load.ts";
import { canRenew, endsSoon, renewed } from "./orders.ts";
import { type Actor, type Order, Problem, type Records, sayOn, siteOf } from "./store.ts";
import { addDays, dayIn } from "./time.ts";

const SPONSOR: Actor = { name: "The sponsor", via: "link" };
const DAY = 86400000;

/** What going on would be: its days, and its price in words. */
export interface Next {
	starts: string;
	ends: string;
	price: string;
}

/** Whether an order is one to ask this of today, before anything else is read. */
export const isEnding = (order: Order, today: string): boolean =>
	order.status === "authorized" && order.kind !== "house" && !order.archived && endsSoon(order, today);

/** What comes next for an order, or null when it can't go on by itself. Pure. */
export function nextOf(order: Order, all: Records, today: string): Next | null {
	if (!isEnding(order, today) || renewed(order, all.orders)) return null;
	const later = Math.round((Date.parse(order.ends) - Date.parse(order.starts)) / DAY) + 1;
	const move = (day: string) => (day === "" ? "" : addDays(day, later));
	const flights = all.flights.filter((one) => one.order_id === order.id && one.enabled);
	const mentions = all.mentions.filter((one) => one.order_id === order.id);
	if (flights.length + mentions.length === 0) return null;
	const next = { starts: move(order.starts), ends: move(order.ends), price: orderPrice(order) };
	// While the days after it are kept for its sponsor, nobody else can have them.
	if (canRenew(order, today)) return next;
	// Otherwise it is looked at as an order that isn't there yet, with numbers no record has.
	const then: Records = {
		...all,
		orders: [...all.orders, { ...order, id: -2, starts: next.starts, ends: next.ends, renew_days: 0 }],
		flights: [...all.flights, ...flights.map((one) => ({ ...one, id: -one.id, order_id: -2, starts: move(one.starts), ends: move(one.ends) }))],
	};
	return fits(then, -2, today) ? next : null;
}

const reading = (db: D1Database, id: number, now: number) => load(db, { now, whole: { orders: [id] }, beside: true });

/** The same for the page of one order. Nothing is read while it isn't near its end. */
export async function nextFor(db: D1Database, order: Order, today: string, now: number): Promise<Next | null> {
	if (!isEnding(order, today)) return null;
	const all = await reading(db, order.id, now);
	const its = all.orders.find((one) => one.id === order.id);
	return its ? nextOf(its, all, today) : null;
}

/**
 * Make the draft its sponsor asked for, and tell the operator. Pressed twice,
 * it is made once. Null when it can't go on any more, or when they were shown other days or another price.
 *
 * @param seen What they were shown (seenOf()).
 */
export async function goOn(db: D1Database, id: number, seen: string, server: string, now: number): Promise<number | null> {
	const all = await reading(db, id, now);
	const order = all.orders.find((one) => one.id === id);
	const site = order && siteOf(order, all);
	if (!order || !site) return null;
	const before = all.orders.find((one) => one.follows === id && one.status !== "cancelled" && renewed(order, [one]));
	if (before) return before.id;
	const next = nextOf(order, all, dayIn(now, site.time_zone));
	if (!next || seenOf(next) !== seen) return null;
	const alert = alerting(
		db,
		{
			subject: `A sponsor wants to go on (order #${id})`,
			text: `They asked for the same again on ${sayOn(order, all)}, from ${next.starts} to ${next.ends}. It is a draft, and nothing runs until you authorize it. The screen of order #${id} opens it: ${server}/_emdash/admin/plugins/flight/orders?id=${id}`,
		},
		now,
	);
	try {
		return (await renew(db, id, { starts: next.starts }, SPONSOR, now, [alert])).id;
	} catch (error) {
		if (error instanceof Problem) return null;
		throw error;
	}
}

/** What a sponsor was shown, so that nobody asks for other days or at another price than they read. */
export const seenOf = ({ starts, ends, price }: Next): string => `${starts} ${ends} ${price}`;
