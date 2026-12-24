/** On an order's screen: what its sponsor asked to change, what it would do, and the operator's answer. The rules are in amend.ts. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Amendment, sayAmendment, sayPrice } from "../amend.ts";
import { fromUnits } from "../orders.ts";
import type { Order } from "../store.ts";
import { heading, typed } from "./shared.ts";

/** A change that waits, and whether another booking is in its way. */
export type Asking = Amendment & { crowded: boolean };

export function amending(order: Order, asked: Asking[], given: Record<string, string>, server: string, page: string, version: number): Block[] {
	return asked.flatMap((one): Block[] => {
		const use = `amend:use:${order.id}:${one.id}`;
		const leave = `amend:leave:${order.id}:${one.id}`;
		const on = new Date(one.at * 1000).toISOString().slice(0, 10);
		const priced = one.kind === "share" && order.kind === "paid" && !one.paid;
		const why = (action: string, label: string) => ({
			type: "text_input" as const,
			action_id: "reply",
			label,
			multiline: true,
			initial_value: typed(given, action, "reply") ?? "",
		});
		return [
			heading("Its sponsor asks for a change"),
			{
				type: "banner",
				variant: "alert",
				title: `${sayAmendment(one)}${one.kind === "picture" ? ` for creative #${one.creative_id}` : ""}`,
				description: [
					`Sent on ${on}. Until you answer, the booking stays as it is.`,
					one.paid ? `They paid ${sayPrice(one).replace(/ more$/, "")} for it already. If you leave it, refund that payment in Stripe.` : "",
					one.kind === "share" && !one.paid ? `Price: ${sayPrice(one)}.` : "",
				]
					.filter(Boolean)
					.join(" "),
			},
			...(one.crowded
				? [
						{
							type: "context",
							text: "Another booking is in the way of this. If you make it, one of them gets less than it was sold. The Availability screen shows which one.",
						} as Block,
					]
				: []),
			...(one.kind === "picture" && one.img && page ? [{ type: "image", url: `${server}${page}?sent=${one.id}`, alt: "The picture they sent" } as Block] : []),
			{
				type: "form",
				block_id: `amend-${one.id}-${version}`,
				fields: [
					...(priced
						? [
								{
									type: "text_input" as const,
									action_id: "price",
									label: `What it adds to the price, in ${order.currency}. Below 0 is credit for them, and empty changes nothing`,
									placeholder: "120.00",
									initial_value: typed(given, use, "price") ?? (one.price === null ? "" : fromUnits(one.price, order.currency)),
								},
							]
						: []),
					why(use, "A note for the sponsor to read (optional)"),
				],
				submit: { label: one.kind === "picture" ? "Use this picture" : "Make this change", action_id: use },
			},
			{
				type: "accordion",
				label: "Leave it as it is",
				block_id: `amend-no-${one.id}-${version}`,
				default_open: typed(given, leave, "reply") !== null,
				blocks: [
					{
						type: "form",
						block_id: `amend-no-form-${one.id}-${version}`,
						fields: [why(leave, "Why, for the sponsor to read (optional)")],
						submit: { label: "Don’t change it", action_id: leave },
					},
				],
			},
		];
	});
}
