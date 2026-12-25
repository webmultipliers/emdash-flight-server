/** What each line of an order costs, on the order's screen. */

import type { Block } from "@emdash-cms/blocks/server";

import { fromUnits, priceIn, shared } from "../orders.ts";
import { addsUp, asideOf, isPaid, PAID, PAYS, piecesOf, sayPrices, sumOf } from "../prices.ts";
import type { Order, Placement, Records } from "../store.ts";
import { named, typed, when } from "./shared.ts";

/** The form with a price for each flight, spot in an issue, post and episode of an order. One line alone costs what the order does. */
export function lining(order: Order, all: Records, given: Record<string, string>): Block[] {
	const flights = all.flights.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id);
	const mentions = all.mentions.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id);
	const pieces = piecesOf(order, all);
	const aside = asideOf(order, all);
	if (order.kind !== "paid" || order.archived || (flights.length + mentions.length < 2 && pieces.length + aside.length === 0)) return [];
	const name = named(all);
	const action = `prices:orders:${order.id}`;
	const lines = [
		...flights.map((one) => {
			const placement = all.placements.find((each) => each.id === one.placement_id);
			const { starts, ends } = shared(one, order);
			return {
				...one,
				field: `flight-${one.id}`,
				label: `Flight #${one.id}. ${placement ? `${name.placement(placement as Placement)}, ` : ""}${when(starts, ends)}`,
			};
		}),
		...mentions.map((one) => ({
			...one,
			field: `mention-${one.id}`,
			label: `${{ issue: "Newsletter", post: "Post", episode: "Episode" }[one.kind] ?? "Mention"} #${one.id}. ${name.mention(one)}`,
		})),
	];
	const was = (field: string) => typed(given, action, field);
	const said = (units: number) => priceIn(units, order.currency);
	const so = `Together ${said(sumOf(pieces))} of ${order.amount === null ? "an order without a price" : said(order.amount)}.`;
	const counts = addsUp(order, pieces);
	const nothing = aside.length > 0 && [...flights, ...mentions].every((one) => !isPaid(order, one));
	return [
		{
			type: "accordion",
			label: `What each line costs: ${sayPrices(order, all)}`,
			block_id: `prices-box-${order.id}-${all.version}`,
			default_open: lines.some((one) => was(one.field) !== null) || (pieces.length > 0 && !counts) || nothing,
			blocks: [
				{
					type: "context",
					text: `Say how the order’s price is made up, when its lines aren’t worth the same. A line can also be a trade or free: its price is then what it would have cost, and never a part of the order’s. ${
						nothing
							? "Nothing here is paid. Make the order’s kind “Comp or barter” instead, so that it is a trade or free as a whole."
							: pieces.length === 0 && aside.length > 0
								? "The order’s price is for the lines that are paid."
								: pieces.length === 0
									? "Without it, all of them count alike."
									: counts
										? so
										: `${so} They count once they add up. Until then the order has one price, as before.`
					}`,
				},
				{
					type: "form",
					block_id: `prices-${order.id}-${all.version}`,
					fields: [
						...lines.flatMap((one) => [
							{
								type: "text_input" as const,
								action_id: one.field,
								label: one.label,
								placeholder: "100.00",
								initial_value: was(one.field) ?? (one.price === null ? "" : fromUnits(one.price, order.currency)),
							},
							{
								type: "select" as const,
								action_id: `${one.field}-pays`,
								label: `How ${one.label.split(".")[0].replace(/^./, (first) => first.toLowerCase())} is paid`,
								options: Object.entries(PAYS).map(([value, label]) => ({ value: value || PAID, label })),
								initial_value: was(`${one.field}-pays`) ?? (one.pays || PAID),
							},
						]),
						{
							type: "text_input" as const,
							action_id: "trade",
							label: "What you got for what is traded. The sponsor reads it on a proposal or an insertion order",
							placeholder: "Two mentions in their newsletter",
							initial_value: was("trade") ?? order.trade,
						},
						{
							type: "text_input" as const,
							action_id: "trade_value",
							label: "What that is worth to you (optional). Only you see it",
							placeholder: "500.00",
							initial_value: was("trade_value") ?? (order.trade_value === null ? "" : fromUnits(order.trade_value, order.currency)),
						},
					],
					submit: { label: "Save the prices", action_id: action },
				},
				{
					type: "context",
					text: "A flight’s price is earned over its days, and a newsletter’s, a post’s or an episode’s on its day. Suggested credit, shares and effective rates go by what is paid. Once they add up, the sponsor reads them too, on their page and on new papers. Whoever accepted an insertion order is asked to accept a new one.",
				},
			],
		} as Block,
	];
}
