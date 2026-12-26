/** What an order allows, and how its money is written. Pure. */

import { FILLING, isFilling } from "./engine.ts";
import { addDays, isDay } from "./time.ts";
import { locale } from "./words.ts";

export const KINDS: Record<string, string> = { paid: "Paid", house: "House", comp: "Comp or barter" };
export const STATUSES: Record<string, string> = { draft: "Draft", authorized: "Authorized", paused: "Paused", completed: "Completed", cancelled: "Cancelled" };
export const PAYMENTS: Record<string, string> = { "": "Not set", unpaid: "Unpaid", paid: "Paid", overdue: "Overdue" };
export const TIER_NAMES: Record<string, string> = {
	exclusive: "Exclusive",
	paid: "Paid",
	house: "House",
	affiliate: "Affiliate",
	network: "Another company’s tag",
};

/** What an order brings: money, something else, nothing, or it is the site's own. Each is told apart, and never added to another. */
export const BRINGS = { cash: "Cash", trade: "Trades", free: "Given free", house: "House" };
export const bringing = (order: { kind: string; trade: string; trade_value: number | null }): keyof typeof BRINGS =>
	order.kind === "house" ? "house" : order.kind === "paid" ? "cash" : order.trade !== "" || order.trade_value !== null ? "trade" : "free";

/** Whether a flight of this tier may run under an order of this kind. */
export function kindFits(tier: string, kind: string): boolean {
	return isFilling(tier) ? kind === "house" : kind === "paid" || kind === "comp";
}

/** The same tiers in SQL, for what was sold: a flight whose tier is none of these. */
export const SOLD = (tier: string): string => `${tier} NOT IN (${FILLING.map((one) => `'${one}'`).join(", ")})`;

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

/** In SQL: what an order's invoices bill, less its credit notes (invoices.ts). */
export const INVOICED = (id: string): string =>
	`(SELECT COALESCE(SUM(CASE kind WHEN 'invoice' THEN amount ELSE -amount END), 0) FROM invoices WHERE order_id = ${id})`;

/** The same way, what an order has of its sponsor's credit (credits.ts). */
export const CREDITED = (id: string): string => `(SELECT COALESCE(-SUM(amount), 0) FROM credits WHERE order_id = ${id} AND kind IN ('used', 'back'))`;

/**
 * In SQL: whether a payment is for its order. One for a change that isn't made
 * is kept apart, and so is what went back of it, so that what the order owes
 * never moves for a change that may not come (amend.ts).
 *
 * @param table What the payments are called in the statement.
 */
export const COUNTS = (table = "payments"): string =>
	`(${table}.change_id = 0 OR NOT EXISTS (SELECT 1 FROM order_changes WHERE order_changes.id = ${table}.change_id AND order_changes.status <> 'done'))`;

/** In SQL: what came in for an order, whatever went back later. */
export const RECEIVED = (id: string): string => `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE order_id = ${id} AND amount > 0 AND ${COUNTS()})`;

/** In SQL: what is left of it, without what went back. */
export const LEFT_OF = (id: string): string => `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE order_id = ${id} AND ${COUNTS()})`;

/**
 * The currencies that don't have two decimals, by how many they have. Amounts
 * are stored in a currency's smallest unit, so one that changes here would make
 * every stored amount in it 100 times what it is. It says what Cloudflare's
 * runtime said when this became a table (0.75.0), which isn't the standard in
 * each case, such as the Serbian dinar (RSD). A newer runtime changes nothing.
 */
const PLACES: Record<number, string> = {
	0: "ADP AFN ALL BIF BYR CLP COP DJF ESP GNF HUF IDR IQD IRR ISK ITL JPY KMF KPW KRW LAK LBP LUF MGA MGF MMK MRO PKR PYG RSD RWF SLL SOS STD SYP TMM TRL UGX UYI VND VUV XAF XOF XPF YER ZMK ZWD",
	3: "BHD JOD KWD LYD OMR TND",
	4: "CLF UYW",
};
/** By currency, for decimals() and the test that compares it with the runtime. */
export const DECIMALS = new Map(Object.entries(PLACES).flatMap(([places, currencies]) => currencies.split(" ").map((one) => [one, Number(places)] as const)));

/** How many decimals a currency has, or null when it can't be one. */
export const decimals = (currency: string): number | null => (/^[A-Z]{3}$/.test(currency) ? (DECIMALS.get(currency) ?? 2) : null);

/** Digits in groups of three, as they are written in one place or another: 1,250, 1.250.000, 1 250 or 1,25,000. */
const GROUPED = /^[1-9]\d{0,2}(?:([., \u00a0\u202f'’])\d{3}(?:\1\d{3})*|(?:,\d{2})+,\d{3})$/;

/**
 * An amount as typed, such as "1,250.50" or "1.250,50", in the currency's
 * smallest unit. Null when it can't be read, or could be two amounts: "1,250"
 * in a currency with three decimals.
 */
export function toUnits(typed: string, currency: string): number | null {
	const places = decimals(currency);
	if (places === null) return null;
	const text = typed.trim();
	const at = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
	const mark = text[at];
	const [before, after] = at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
	// The last mark is the decimal one, unless there are more of it, or it is a comma before three digits that can't be decimals.
	const grouped = at >= 0 && GROUPED.test(text) && (before.includes(mark) || mark === ",");
	if (grouped && mark === "," && !before.includes(mark) && places >= 3) return null;
	const [whole, part] = grouped ? [text, ""] : [before, after];
	if ((at >= 0 && !grouped && !/^\d+$/.test(part)) || part.length > places) return null;
	if (!/^\d+$/.test(whole) && !(GROUPED.test(whole) && (grouped || at < 0 || !whole.includes(mark)))) return null;
	const digits = whole.replace(/\D/g, "");
	return digits.length > 10 ? null : Number(digits + part.padEnd(places, "0"));
}

/** The amount again as it is typed: 125050 in USD is "1250.50". */
export function fromUnits(units: number, currency: string): string {
	const places = decimals(currency) ?? 2;
	return (units / 10 ** places).toFixed(places);
}

/** An amount as people read it, such as $750.00. */
export function priceIn(units: number, currency: string): string {
	const places = decimals(currency) ?? 2;
	return new Intl.NumberFormat(locale(), { style: "currency", currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(
		units / 10 ** places,
	);
}

/** A part of an order's price, and what is still missing of it, in the currency's smallest unit. */
export interface Part {
	/** The day it is due, or empty. */
	day: string;
	amount: number;
	owed: number;
}

/** What says how an order is paid. */
export interface Payable {
	kind: string;
	status: string;
	amount: number | null;
	payment: string;
	due: string;
	parts: string;
	received: number;
	credited: number;
}

/** The most parts an order can be paid in. */
export const MOST_PARTS = 36;

/** The parts that were agreed, as they are stored. None when they don't add up to the price, which an older version can cause. */
export function partsOf(order: Pick<Payable, "parts" | "amount">): [string, number][] {
	const parts = order.parts === "" ? [] : (JSON.parse(order.parts) as [string, number][]);
	return parts.reduce((sum, [, amount]) => sum + amount, 0) === order.amount ? parts : [];
}

/** Parts as they are typed: a day and an amount on each line. */
export const writeParts = (parts: [string, number][], currency: string): string =>
	parts.map(([day, amount]) => `${day} ${fromUnits(amount, currency)}`).join("\n");

/** Parts as typed, or why they can't be read. */
export function readParts(typed: string, amount: number | null, currency: string): [string, number][] | string {
	const lines = typed.split(/[\n;]+/).flatMap((line) => line.trim() || []);
	const parts: [string, number][] = [];
	for (const line of lines) {
		const [, day = "", units = ""] = /^(\S+)[\s:]+(\S+)$/.exec(line) ?? [];
		const part = toUnits(units, currency);
		if (!isDay(day) || !part) return `“${line}” isn’t a part of a payment. Write the day and the amount, such as 2027-01-15 250.00.`;
		parts.push([day, part]);
	}
	if (parts.length > MOST_PARTS) return `An order can be paid in ${MOST_PARTS} parts at most.`;
	if (parts.some(([day], at) => at > 0 && day <= parts[at - 1][0])) return "Put the parts in the order of their days, each on a day of its own.";
	const sum = parts.reduce((all, [, one]) => all + one, 0);
	if (parts.length > 0 && sum !== amount)
		return amount === null
			? "Give the order its price before its parts."
			: `The parts add up to ${priceIn(sum, currency)}, and the price is ${priceIn(amount, currency)}. Change them together.`;
	return parts;
}

/**
 * A price in parts, a month apart, with the last one taking what doesn't
 * divide. The first can be a deposit, as a percent of it all.
 */
export function splitPrice(amount: number, first: string, many: number, percent: number): [string, number][] {
	const deposit = percent > 0 ? Math.round((amount * percent) / 100) : Math.floor(amount / many);
	const each = many > 1 ? Math.floor((amount - deposit) / (many - 1)) : 0;
	return Array.from({ length: many }, (_, at) => [monthsLater(first, at), at === 0 ? deposit : at === many - 1 ? amount - deposit - each * (many - 2) : each]);
}

/** The same day some months later, or the last one of a shorter month. */
function monthsLater(day: string, months: number): string {
	const [year, month, date] = day.split("-").map(Number);
	const last = new Date(Date.UTC(year, month - 1 + months + 1, 0));
	last.setUTCDate(Math.min(date, last.getUTCDate()));
	return last.toISOString().slice(0, 10);
}

/** What is still missing of each part. What came in covers them from the first on, whichever one it was meant for. */
export function schedule(order: Payable): Part[] {
	const agreed = partsOf(order);
	const covers = order.kind !== "paid" || order.status === "cancelled" || order.payment === "paid";
	let left = order.received + order.credited;
	return (agreed.length > 0 ? agreed : [[order.due, order.amount ?? 0] as [string, number]]).map(([day, amount]) => {
		const owed = covers ? 0 : Math.max(0, amount - left);
		left = Math.max(0, left - amount);
		return { day, amount, owed };
	});
}

/** What a draft that goes live once it is paid still needs for that: all of it, or its first part where the operator said that is enough. */
export function missing(order: Payable & { prepaid: number; deposit: number }): number {
	if (order.prepaid !== 1) return 0;
	const parts = schedule(order);
	return (order.deposit === 1 ? parts.slice(0, 1) : parts).reduce((sum, one) => sum + one.owed, 0);
}

/** What an order's price and payments say about it. */
export interface Owing {
	/** In a word or two, such as "Part paid". */
	state: string;
	/** What came in and stayed, in the currency's smallest unit. */
	paid: number;
	/** What is still to come, without what credit covers. */
	owed: number;
	/** What to pay now: every part that is late, or else the next one. All of it, when there are no parts. */
	now: number;
	/** The day that is or was due, or empty. */
	due: string;
	late: boolean;
	/** What came in and stayed beyond its price, such as when the price was lowered after it was paid. */
	over: number;
}

/**
 * Whether an order is paid, from what was recorded and what was set by hand. One
 * set to Paid is paid in full. Its due date makes it late by itself. Money given
 * back isn't owed again. Credit makes less owed, and is never money that came in.
 */
export function owing(order: Payable & { refunded: number }, today: string): Owing {
	const price = Math.max(0, (order.amount ?? 0) - order.credited);
	const received = order.payment === "paid" ? Math.max(price, order.received) : order.received;
	const paid = received - order.refunded;
	const nothing = order.kind !== "paid" || order.status === "cancelled" || order.payment === "paid";
	const owed = nothing ? 0 : Math.max(0, price - received);
	const open = schedule(order).filter((one) => one.owed > 0);
	const passed = open.filter((one) => one.day !== "" && one.day < today);
	const late = owed > 0 && (order.payment === "overdue" || passed.length > 0);
	const next = passed.length > 0 ? passed : open.slice(0, 1);
	const due = next[0]?.day ?? "";
	const state = () => {
		if (order.refunded > 0) return order.refunded >= received ? "Refunded" : "Part refunded";
		if (received + order.credited > 0 && owed === 0) return received < price ? "Part paid" : "Paid";
		if (late) return "Overdue";
		if (received + order.credited > 0) return "Part paid";
		if (order.payment === "paid") return "Paid";
		return order.payment !== "" ? PAYMENTS[order.payment] : owed > 0 && due !== "" ? PAYMENTS.unpaid : PAYMENTS[""];
	};
	const over = order.kind !== "paid" || order.amount === null || order.status === "cancelled" ? 0 : Math.max(0, order.received - order.refunded - price);
	return { state: state(), paid, owed, over, now: next.reduce((sum, one) => sum + one.owed, 0), due, late };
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
