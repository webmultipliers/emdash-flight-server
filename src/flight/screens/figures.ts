/** The numbers an operator adds to an order's results: to add, change or remove. Pure. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Figure, FIGURES_NOTE, LONGEST_FIGURE, sayNumber } from "../figures.ts";
import type { Order } from "../store.ts";
import { typed, when } from "./shared.ts";

export function figuring(order: Order, figures: Figure[], version: number, given: Record<string, string>, day: string): Block[] {
	const actionOf = (one: Figure | null) => `figure:orders:${order.id}:${one?.id ?? "new"}`;
	const again = (one: Figure | null) => typed(given, actionOf(one), "name") !== null;
	const form = (one: Figure | null): Block => {
		const action = actionOf(one);
		const was = (name: keyof Figure, or = "") => typed(given, action, name) ?? String(one?.[name] ?? or);
		return {
			type: "form",
			block_id: `figure-${order.id}-${one?.id ?? "new"}-${version}`,
			fields: [
				{
					type: "text_input",
					action_id: "name",
					label: `What it is (up to ${LONGEST_FIGURE.name} characters)`,
					placeholder: "Page views of the article",
					initial_value: was("name"),
				},
				{ type: "text_input", action_id: "number", label: "Number", placeholder: "1200", initial_value: was("number") },
				{ type: "date_input", action_id: "starts", label: "First day", initial_value: was("starts", order.starts <= day ? order.starts : day) },
				{
					type: "date_input",
					action_id: "ends",
					label: "Last day, up to today",
					initial_value: was("ends", order.ends && order.ends < day ? order.ends : day),
				},
				{
					type: "text_input",
					action_id: "source",
					label: `Where it is from (up to ${LONGEST_FIGURE.source} characters)`,
					placeholder: "Our analytics",
					initial_value: was("source"),
				},
			],
			submit: { label: one ? "Save the number" : "Add the number", action_id: action },
		};
	};
	return [
		{
			type: "accordion",
			label: figures.length > 0 ? `Numbers of your own: ${figures.length}` : "Numbers of your own",
			block_id: `figures-${order.id}-${version}`,
			default_open: again(null) || figures.some(again),
			blocks: [
				{
					type: "context",
					text: `Something this server can’t count, such as how many people read the article an ad was in. The sponsor’s results show it under a heading of its own, as yours. ${FIGURES_NOTE}`,
				},
				...figures.flatMap((one): Block[] => [
					{
						type: "section",
						text: `${one.name}: ${sayNumber(one.number)}. ${when(one.starts, one.ends)}, from ${one.source}`,
						accessory: {
							type: "button",
							action_id: "figure-off",
							label: "Remove",
							value: { id: order.id, figure: one.id },
							style: "danger",
							confirm: { title: "Remove this number?", text: "The sponsor’s results no longer show it.", confirm: "Remove", deny: "Cancel", style: "danger" },
						},
					},
					{ type: "accordion", label: "Change it", block_id: `figure-box-${one.id}-${version}`, default_open: again(one), blocks: [form(one)] },
				]),
				...(figures.length > 0
					? [
							{
								type: "accordion",
								label: "Add another",
								block_id: `figure-add-${order.id}-${version}`,
								default_open: again(null),
								blocks: [form(null)],
							} as Block,
						]
					: [form(null)]),
			],
		},
	];
}
