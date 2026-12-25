/** The public page of an order's results: to ask the sponsor for, copy or take down. Pure. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { nameFor, type Showcase, type Shown, showcaseAddress } from "../showcase.ts";
import type { Order, Records } from "../store.ts";
import { stats, table } from "./shared.ts";

export function showing(
	order: Order,
	{ its, words }: { its: Showcase | null; words: Shown | { why: string } },
	all: Pick<Records, "sponsors" | "version">,
	server: string,
): Block[] {
	const context = (text: string): Block => ({ type: "context", text });
	const button = (action: string, label: string, warns = ""): ActionElement => ({
		type: "button",
		action_id: `show-${action}`,
		label,
		value: { id: order.id },
		style: action === "off" ? "danger" : "secondary",
		...(warns && { confirm: { title: `${label}?`, text: warns, confirm: label, deny: "Cancel", style: "danger" as const } }),
	});
	const up = its !== null && its.at > 0;
	const says = up ? (JSON.parse(its.words) as Shown) : "why" in words ? null : words;
	const named = nameFor(all.sponsors.find((one) => one.id === order.sponsor_id));
	const who = named ? `It names ${named}.` : "It says “A sponsor”, because this one isn’t named to readers. You choose that in the sponsor’s settings.";
	const page: Block[] = says
		? [
				stats([{ label: "Ran on", value: `${says.ran} of ${says.of} days`, description: says.days }]),
				table(
					[
						{ key: "spot", label: "Spot" },
						{ key: "sold", label: "Sold" },
						{ key: "part", label: "Its part" },
						{ key: "got", label: "It got" },
						{ key: "verdict", label: "Result" },
					],
					says.spots.map((one) => ({ ...one })),
					"",
				),
			]
		: [];
	const state = up ? ": up" : its ? ": waits for the sponsor" : "";
	return [
		{
			type: "accordion",
			label: `Public page of its results${state}`,
			block_id: `show-${order.id}-${all.version}`,
			default_open: false,
			blocks: up
				? [
						context(`Anyone with this link can read it. ${who}`),
						{ type: "code", language: "jsonc", code: showcaseAddress(server, its) },
						...page,
						{ type: "actions", elements: [button("off", "Take it down", "Nobody can open it any more. For another one, the sponsor has to agree again.")] },
					]
				: its
					? [
							context(`The sponsor’s order page asks them to agree. Until they do, there is no page. ${who}`),
							...page,
							{ type: "actions", elements: [button("off", "Stop asking")] },
						]
					: "why" in words
						? [context(`Shows others what was sold, and whether the ad got its share. The sponsor has to agree first. ${words.why}`)]
						: [
								context(
									`Shows others what was sold, on how many days the ad ran, and whether it got its share. It has no price and no other sponsor. The sponsor reads it first and has to agree. ${who}`,
								),
								...page,
								{ type: "actions", elements: [button("ask", "Ask the sponsor")] },
							],
		},
	];
}
