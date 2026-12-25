/**
 * What each line of an order costs: a flight, a spot in an issue, a post or an
 * episode. They count only once they add up to the order's price. Until then
 * the order has one price, as one without any has. A line of a paid order can
 * be traded or given free instead: its price is then a value the operator
 * stated, which is never a part of the order's. Pure.
 */

import { partOf, priceIn, shared } from "./orders.ts";
import type { Order, Records } from "./store.ts";

/** How a line of a paid order is paid. In any other order it says nothing. */
export const PAYS: Record<string, string> = { "": "Paid", trade: "Traded", free: "Given free" };
/** What a form sends for a line that is paid, because a choice without a value looks like none was made. */
export const PAID = "paid";
/** The same as its sponsor reads it. */
export const PAID_BY: Record<string, string> = { trade: "For a trade", free: "Free" };

/** Whether a line of an order is paid for as the order is, and not traded or given free beside it. */
export const isPaid = (order: Pick<Order, "kind">, line: { pays: string }): boolean => order.kind !== "paid" || line.pays === "";

/** A line with a price. */
export interface Piece {
	/** In the order's currency's smallest unit. */
	amount: number;
	/** The flight it is, or 0 for a mention. */
	flight: number;
	/** That flight's placement, or 0. */
	placement: number;
	/** The days it is earned over. A mention has one. */
	starts: string;
	ends: string;
}

/** The records an order's lines are in. */
export type Lines = Pick<Records, "flights" | "mentions" | "issues">;
type Days = { starts: string; ends: string };

/** The days of a flight that count for its price: those it shares with its order, or all of its order's. */
export function flightDays(flight: Days, order: Days): Days {
	const both = shared(flight, order);
	return both.ends !== "" && both.starts > both.ends ? { starts: order.starts, ends: order.ends } : both;
}

/** A mention's day, or its order's last one. */
export const mentionDay = (day: string, order: Days): Days => (day ? { starts: day, ends: day } : { starts: order.ends || order.starts, ends: order.ends });

/** The lines of an order that have a price, whatever they add up to: those that are paid, or else those that are traded or given free. */
export const piecesOf = (order: Pick<Order, "id" | "starts" | "ends">, all: Lines, pays = ""): Piece[] => [
	...all.flights
		.filter((one) => one.order_id === order.id && one.pays === pays && one.price !== null)
		.map((one) => ({ amount: one.price as number, flight: one.id, placement: one.placement_id, ...flightDays(one, order) })),
	...all.mentions
		.filter((one) => one.order_id === order.id && one.pays === pays && one.price !== null)
		.map((one) => ({
			...{ amount: one.price as number, flight: 0, placement: 0 },
			...mentionDay(one.kind === "issue" ? (all.issues.find((each) => each.id === one.issue_id)?.day ?? "") : one.day, order),
		})),
];

export const sumOf = (pieces: Pick<Piece, "amount">[]): number => pieces.reduce((sum, one) => sum + one.amount, 0);

/** Whether an order goes by the prices of its lines. */
export const addsUp = (order: Pick<Order, "kind" | "amount">, pieces: Pick<Piece, "amount">[]): boolean =>
	order.kind === "paid" && order.amount !== null && pieces.length > 0 && sumOf(pieces) === order.amount;

/** An order's lines with their prices, or null where it has one price for everything. */
export function pricedLines(order: Order, all: Lines): Piece[] | null {
	const pieces = piecesOf(order, all);
	return addsUp(order, pieces) ? pieces : null;
}

/** What an order trades or gives free beside what is paid. */
export interface Aside {
	pays: "trade" | "free";
	/** What its lines would have cost together, or null while one of them has no value. */
	amount: number | null;
	pieces: Piece[];
}

/** The lines of a paid order that aren't paid. The two are never one sum, and never a part of its price. */
export function asideOf(order: Order, all: Lines): Aside[] {
	if (order.kind !== "paid") return [];
	const its = [...all.flights, ...all.mentions].filter((one) => one.order_id === order.id);
	return (["trade", "free"] as const).flatMap((pays) => {
		const some = its.filter((one) => one.pays === pays);
		if (some.length === 0) return [];
		const pieces = piecesOf(order, all, pays);
		return [{ pays, amount: pieces.length === some.length ? sumOf(pieces) : null, pieces }];
	});
}

/** What some lines earned on some days. */
export const earnedBy = (pieces: Piece[], days: Days): number => pieces.reduce((sum, one) => sum + (partOf(one, days) ?? 0), 0);

/** Where the prices of an order's lines stand, in words for the operator. */
export function sayPrices(order: Order, all: Lines): string {
	const pieces = piecesOf(order, all);
	const aside = asideOf(order, all).map(({ pays }) => (pays === "trade" ? "a part is traded" : "a part is free"));
	if (pieces.length === 0) return aside.join(", ") || "not set";
	const off = (order.amount ?? 0) - sumOf(pieces);
	const said =
		order.amount === null
			? "the order has no price"
			: off === 0
				? "they add up"
				: `${priceIn(Math.abs(off), order.currency)} ${off > 0 ? "is missing" : "too much"}`;
	return [said, ...aside].join(", ");
}

/** Divide an amount as some others are divided, to the last unit. Alike where they are all 0. */
export function divide(amount: number, by: number[]): number[] {
	const whole = by.reduce((sum, one) => sum + one, 0);
	const weights = whole > 0 ? by : by.map(() => 1);
	const all = whole > 0 ? whole : by.length;
	let [so, given] = [0, 0];
	return weights.map((one) => {
		so += one;
		const part = Math.round((amount * so) / all) - given;
		given += part;
		return part;
	});
}
