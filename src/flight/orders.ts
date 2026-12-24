/** What an order allows, and how its money is written. Pure. */

import { addDays } from "./time.ts";

export const KINDS: Record<string, string> = { paid: "Paid", house: "House", comp: "Comp or barter" };
export const STATUSES: Record<string, string> = { draft: "Draft", authorized: "Authorized", paused: "Paused", completed: "Completed", cancelled: "Cancelled" };
export const PAYMENTS: Record<string, string> = { "": "Not set", unpaid: "Unpaid", paid: "Paid", overdue: "Overdue" };
export const TIER_NAMES: Record<string, string> = { exclusive: "Exclusive", paid: "Paid", house: "House" };

/** What an order brings: money, something else, nothing, or it is the site's own. Each is told apart, and never added to another. */
export const BRINGS = { cash: "Cash", trade: "Trades", free: "Given free", house: "House" };
export const bringing = (order: { kind: string; trade: string; trade_value: number | null }): keyof typeof BRINGS =>
	order.kind === "house" ? "house" : order.kind === "paid" ? "cash" : order.trade !== "" || order.trade_value !== null ? "trade" : "free";

/** Whether a flight of this tier may run under an order of this kind. */
export function kindFits(tier: string, kind: string): boolean {
	return tier === "house" ? kind === "house" : kind === "paid" || kind === "comp";
}

/** The days a flight can run: those inside both its own dates and its order's. An empty end never ends. */
export function shared(flight: { starts: string; ends: string }, order: { starts: string; ends: string }): { starts: string; ends: string } {
	return {
		starts: flight.starts > order.starts ? flight.starts : order.starts,
		ends: [flight.ends, order.ends].filter(Boolean).sort()[0] ?? "",
	};
}

/** Whether an order is a draft whose hold is over, so others can have its days. */
export function lapsed(order: { status: string; held_until: string }, today: string): boolean {
	return order.status === "draft" && order.held_until !== "" && order.held_until < today;
}

/** How long before its last day an order is worth a word, in days. A short one gets it halfway. */
export const ENDS_SOON = 14;

/** How many days before its last one an order nears it, when it runs from one day to another so many days later. */
const nearing = (later: number): number => Math.min(ENDS_SOON, Math.floor(later / 2));

/** The first day an order with a last day is near it. */
const nearsEnd = (order: { starts: string; ends: string }): string => {
	return addDays(order.ends, -nearing((Date.parse(order.ends) - Date.parse(order.starts)) / 86400000));
};

/** Whether an order that runs is near its last day. */
export function endsSoon(order: { starts: string; ends: string }, today: string): boolean {
	return order.ends !== "" && order.starts <= today && today <= order.ends && today >= nearsEnd(order);
}

/** What says how long a sponsor can renew first. */
export interface Renewable {
	kind: string;
	status: string;
	starts: string;
	ends: string;
	renew_days: number;
}

/**
 * The last day on which an order's sponsor can still renew before anyone else is
 * offered the days after it, or empty when they have no such time. It is counted
 * from the day the order nears its end, when the operator hears of it, and is
 * never later than its last day. Whether they renewed is for the caller to ask.
 */
export function renewsUntil(order: Renewable): string {
	if (order.renew_days < 1 || order.ends === "" || order.starts > order.ends || order.kind === "house") return "";
	if (order.status !== "authorized" && order.status !== "paused") return "";
	const last = addDays(nearsEnd(order), order.renew_days);
	return last < order.ends ? last : order.ends;
}

/** How many days that leaves the sponsor of a package that runs this long: a short one has fewer than it was given. */
export const renewTime = (days: number, renew_days: number): number => Math.min(renew_days, nearing(days - 1));

/** Whether today is in that time: they were asked, and can still answer. */
export function canRenew(order: Renewable, today: string): boolean {
	return endsSoon(order, today) && today <= renewsUntil(order);
}

/** Whether another order goes on from this one. A free one that makes up for a problem with it doesn't. */
export function renewed<T extends { id: number; follows: number; status: string; kind: string }>(order: T, orders: T[]): boolean {
	return orders.some((one) => one.follows === order.id && one.status !== "cancelled" && (one.kind !== "comp" || order.kind === "comp"));
}

/** The same in SQL, for an order as o that has a time to renew first. The others are never asked about. */
export const FOLLOWED = `(o.renew_days > 0 AND EXISTS (SELECT 1 FROM orders n WHERE n.follows = o.id AND n.follows <> 0 AND n.status <> 'cancelled' AND (n.kind <> 'comp' OR o.kind = 'comp')))`;

/** The same way, what an order has of its sponsor's credit (credits.ts). */
export const CREDITED = (id: string): string => `(SELECT COALESCE(-SUM(amount), 0) FROM credits WHERE order_id = ${id} AND kind IN ('used', 'back'))`;

/** How many decimals a currency has, or null when it isn't one. */
export function decimals(currency: string): number | null {
	if (!/^[A-Z]{3}$/.test(currency)) return null;
	try {
		return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
	} catch {
		return null;
	}
}

/** An amount as typed, such as "1,250.50", in the currency's smallest unit. Null when it can't be read. */
export function toUnits(typed: string, currency: string): number | null {
	const places = decimals(currency);
	const amount = typed.replaceAll(",", "");
	if (places === null || !/^\d{1,10}(\.\d+)?$/.test(amount)) return null;
	const [whole, part = ""] = amount.split(".");
	return part.length > places ? null : Number(whole + part.padEnd(places, "0"));
}

/** The amount again as it is typed: 125050 in USD is "1250.50". */
export function fromUnits(units: number, currency: string): string {
	const places = decimals(currency) ?? 2;
	return (units / 10 ** places).toFixed(places);
}

/** An amount as people read it, such as $750.00. */
export function priceIn(units: number, currency: string): string {
	return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(units / 10 ** (decimals(currency) ?? 2));
}

/** What an order's price and payments say about it. */
export interface Owing {
	/** In a word or two, such as "Part paid". */
	state: string;
	/** What came in and stayed, in the currency's smallest unit. */
	paid: number;
	/** What is still to come, without what credit covers. */
	owed: number;
	late: boolean;
}

/**
 * Whether an order is paid, from what was recorded and what was set by hand. One
 * set to Paid is paid in full. Its due date makes it late by itself. Money given
 * back isn't owed again. Credit makes less owed, and is never money that came in.
 */
export function owing(
	order: { kind: string; status: string; amount: number | null; payment: string; due: string; received: number; refunded: number; credited: number },
	today: string,
): Owing {
	const price = Math.max(0, (order.amount ?? 0) - order.credited);
	const received = order.payment === "paid" ? Math.max(price, order.received) : order.received;
	const paid = received - order.refunded;
	const nothing = order.kind !== "paid" || order.status === "cancelled" || order.payment === "paid";
	const owed = nothing ? 0 : Math.max(0, price - received);
	const late = owed > 0 && (order.payment === "overdue" || (order.due !== "" && order.due < today));
	const state = () => {
		if (order.refunded > 0) return order.refunded >= received ? "Refunded" : "Part refunded";
		if (received + order.credited > 0 && owed === 0) return received < price ? "Part paid" : "Paid";
		if (late) return "Overdue";
		if (received + order.credited > 0) return "Part paid";
		if (order.payment === "paid") return "Paid";
		return order.payment !== "" ? PAYMENTS[order.payment] : owed > 0 && order.due !== "" ? PAYMENTS.unpaid : PAYMENTS[""];
	};
	return { state: state(), paid, owed, late };
}

/** The part of an order's price that falls in some days, spread evenly over its own. Null without a price or a last day. */
export function partOf(order: { amount: number | null; starts: string; ends: string }, days: { starts: string; ends: string }): number | null {
	if (order.amount === null || order.ends === "") return null;
	const many = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1);
	const both = shared(order, days);
	// Rounded at each end, so the months of an order add up to its price.
	const until = (day: string) => Math.round(((order.amount as number) * many(order.starts, day)) / many(order.starts, order.ends));
	return both.starts > both.ends ? 0 : until(both.ends) - until(new Date(Date.parse(both.starts) - 86400000).toISOString().slice(0, 10));
}
