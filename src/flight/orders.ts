/** What an order allows, and how its money is written. Pure. */

export const KINDS: Record<string, string> = { paid: "Paid", house: "House", comp: "Comp or barter" };
export const STATUSES: Record<string, string> = { draft: "Draft", authorized: "Authorized", paused: "Paused", completed: "Completed", cancelled: "Cancelled" };
export const PAYMENTS: Record<string, string> = { "": "Not set", unpaid: "Unpaid", paid: "Paid", overdue: "Overdue" };
export const TIER_NAMES: Record<string, string> = { exclusive: "Exclusive", paid: "Paid", house: "House" };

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
const ENDS_SOON = 14;

/** Whether an order that runs is near its last day. */
export function endsSoon(order: { starts: string; ends: string }, today: string): boolean {
	const day = (value: string) => Date.parse(value) / 86400000;
	if (order.ends === "" || order.starts > today || order.ends < today) return false;
	return day(order.ends) - day(today) <= Math.min(ENDS_SOON, Math.floor((day(order.ends) - day(order.starts)) / 2));
}

/** Whether another order goes on from this one. A free one that makes up for a problem with it doesn't. */
export function renewed<T extends { id: number; follows: number; status: string; kind: string }>(order: T, orders: T[]): boolean {
	return orders.some((one) => one.follows === order.id && one.status !== "cancelled" && (one.kind !== "comp" || order.kind === "comp"));
}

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
	/** What is still to come. */
	owed: number;
	late: boolean;
}

/**
 * Whether an order is paid, from what was recorded and what was set by hand. One
 * set to Paid is paid in full. Its due date makes it late by itself. Money given
 * back isn't owed again.
 */
export function owing(
	order: { kind: string; status: string; amount: number | null; payment: string; due: string; received: number; refunded: number },
	today: string,
): Owing {
	const price = order.amount ?? 0;
	const received = order.payment === "paid" ? Math.max(price, order.received) : order.received;
	const paid = received - order.refunded;
	const nothing = order.kind !== "paid" || order.status === "cancelled" || order.payment === "paid";
	const owed = nothing ? 0 : Math.max(0, price - received);
	const late = owed > 0 && (order.payment === "overdue" || (order.due !== "" && order.due < today));
	const state = () => {
		if (order.refunded > 0) return order.refunded >= received ? "Refunded" : "Part refunded";
		if (received > 0 && owed === 0) return received < price ? "Part paid" : "Paid";
		if (late) return "Overdue";
		if (received > 0) return "Part paid";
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
