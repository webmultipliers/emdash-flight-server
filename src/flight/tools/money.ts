/** What an AI app does with an order's prices and numbers, besides recording a payment, credit or an invoice. */

import { z } from "zod";
import { dropPayment, setPrices, splitOrder } from "../billing.ts";
import { dropFigure, figuresOf, keepFigure } from "../figures.ts";
import { wantOf } from "../load.ts";
import { Problem } from "../store.ts";
import { day, type Desk, flightsOf, id, load, mentionsOf, type Tool, tool, told, UNTRUSTED } from "./shared.ts";

/** An order after a change, with its lines, because their prices are on them. */
async function after(desk: Desk, order: number) {
	const all = await load(desk, wantOf({ view: "orders", id: order }, desk.now));
	return {
		order: told("orders", order, all, desk.now),
		flights: flightsOf(all, desk.now, (one) => one === order),
		mentions: mentionsOf(all, desk.now, order),
	};
}

export const money: Record<string, Tool> = {
	order_prices: tool({
		description:
			"How an order's price is made up and paid. split divides it into parts due a month apart, the first one larger when it is a deposit. lines says what each flight and mention costs, all at once, because they count only once they add up to the order's amount; a line can be a trade or free instead, which is never a part of the amount. No money moves.",
		input: z.object({
			do: z.enum(["split", "lines"]),
			order_id: id,
			first: day.optional().describe("For split: the day the first part is due"),
			many: z.number().int().min(2).optional().describe("For split: how many parts"),
			deposit: z.number().min(0).max(99).default(0).describe("For split: how much the first part is, in percent. 0 makes all parts alike"),
			lines: z
				.array(
					z.object({
						flight_id: id.optional(),
						mention_id: id.optional(),
						price: z.string().optional().describe("Such as 100.00, or empty for none. Left out, it stays"),
						pays: z.enum(["paid", "trade", "free"]).optional(),
					}),
				)
				.default([])
				.describe("For lines: the ones to change. The others stay"),
			trade: z.string().optional().describe("For lines that are a trade: what is received for them, in words the sponsor reads"),
			trade_value: z.string().optional().describe("What that is worth to the operator, such as 500.00"),
		}),
		destructive: true,
		async run(desk, { do: what, order_id: which, first, many, deposit, lines, ...swap }) {
			const { db, actor, now } = desk;
			if (what === "split") await splitOrder(db, which, { first: first ?? "", many: String(many ?? ""), percent: String(deposit) }, actor, now);
			else {
				const all = await load(desk, { now, whole: { orders: [which] } });
				const typed = lines.flatMap(({ flight_id, mention_id, price, pays }): [string, string][] => {
					if ((flight_id === undefined) === (mention_id === undefined)) throw new Problem("Give each line a flight or a mention, not both.");
					const its = (flight_id ? all.flights : all.mentions).find((one) => one.id === (flight_id ?? mention_id));
					if (its?.order_id !== which) throw new Problem(`${flight_id ? `Flight ${flight_id}` : `Mention ${mention_id}`} isn’t a line of this order.`);
					const name = flight_id ? `flight-${flight_id}` : `mention-${mention_id}`;
					return [...(price === undefined ? [] : [[name, price] as [string, string]]), ...(pays ? [[`${name}-pays`, pays] as [string, string]] : [])];
				});
				await setPrices(db, which, { ...Object.fromEntries(typed), ...swap }, actor, now);
			}
			return { note: UNTRUSTED, result: "Saved.", ...(await after(desk, which)) };
		},
	}),
	remove_payment: tool({
		description:
			"Take away a payment that was typed by mistake. One from Stripe can't be removed: it is refunded there. Get the order to see its payments with their IDs. For money that went back, use record_payment with refund instead.",
		input: z.object({ order_id: id, payment_id: id }),
		destructive: true,
		async run(desk, { order_id: which, payment_id: payment }) {
			await dropPayment(desk.db, which, payment, desk.actor, desk.now);
			return { note: UNTRUSTED, result: "Removed.", ...(await after(desk, which)) };
		},
	}),
	own_numbers: tool({
		description:
			"Numbers the operator adds to an order's results, such as opens of an email or visits to a stand. Its sponsor reads each with where it is from, apart from everything this server counted. Never make one up. add, change and remove; the answer lists them.",
		input: z.object({
			do: z.enum(["look", "add", "change", "remove"]),
			order_id: id,
			number_id: id.optional().describe("For change and remove"),
			name: z.string().default("").describe("What it is, such as Opens of the email"),
			number: z.string().default("").describe("In digits, such as 1200"),
			starts: day.optional().describe("The first day it is for"),
			ends: day.optional().describe("The last day. Without it, the first"),
			source: z.string().default("").describe("Where it is from, such as Mailchimp"),
		}),
		destructive: true,
		async run(desk, { do: what, order_id: which, number_id: one, starts, ends, ...values }) {
			const { db, actor, now } = desk;
			if ((what === "change" || what === "remove") && !one) throw new Problem("Give the number, from look.");
			if (what === "remove") await dropFigure(db, which, one as number, actor, now);
			if (what === "add" || what === "change") {
				const old = (await figuresOf(db, { order: which })).find((each) => each.id === one);
				// Only what is sent changes.
				const kept = old && { name: old.name, number: String(old.number), source: old.source };
				const said = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));
				const days = { starts: starts ?? old?.starts ?? "", ends: ends ?? (starts ? "" : (old?.ends ?? "")) };
				await keepFigure(db, which, what === "change" ? (one as number) : null, { ...values, ...kept, ...said, ...days }, actor, now);
			}
			const { orders } = await load(desk, { now, ids: { orders: [which] } });
			if (!orders.some((each) => each.id === which)) throw new Problem(`There is no order ${which}.`);
			return {
				note: UNTRUSTED,
				numbers: (await figuresOf(db, { order: which })).map(({ id: number_id, name, number, starts: from, ends: to, source }) => ({
					...{ number_id, name, number, starts: from, ends: to, source },
				})),
			};
		},
	}),
};
