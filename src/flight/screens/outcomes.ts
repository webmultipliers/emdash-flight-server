/** What came of the clicks: on the Reports screen, an order's and a house ad's. Pure. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { GOALS_NOTE, type Outcome, SALES_NOTE, type Teller, tellerAddress } from "../outcomes.ts";
import type { Order } from "../store.ts";
import { heading, open, opens, table } from "./shared.ts";

const SAYS: Record<Outcome["by"], string> = { sponsor: "The sponsor", page: "The page behind the ad" };
const context = (text: string): Block => ({ type: "context", text });
const notes = (some: Outcome[]): Block[] => [
	...(some.some((one) => one.by === "sponsor") ? [context(SALES_NOTE)] : []),
	...(some.some((one) => one.by === "page") ? [context(GOALS_NOTE)] : []),
];

/** All of it on some days, for the Reports screen. */
export const cameOf = (some: Outcome[]): Block[] => [
	table(
		[
			opens("Ad or order"),
			{ key: "what", label: "What came of it" },
			{ key: "times", label: "Times", format: "number" },
			{ key: "clicks", label: "Clicks", format: "number" },
			{ key: "says", label: "Who says so" },
			{ key: "sponsor", label: "Sponsor" },
		],
		some.map((one) => ({
			open: one.creative_id ? open("creatives", one.creative_id, one.about) : open("orders", one.order_id, one.about),
			...{ sponsor: one.sponsor, clicks: one.clicks, what: one.what, times: one.times, says: SAYS[one.by] },
			by: { open: one.about },
		})),
		"",
		"came",
	),
	...notes(some),
];

/** The same for one order or one ad, beside its clicks. */
export function cameHere(some: Outcome[], title: string): Block[] {
	if (some.length === 0) return [];
	return [
		heading(title),
		table(
			[
				{ key: "what", label: "What" },
				{ key: "times", label: "Times", format: "number" },
				{ key: "says", label: "Who says so" },
			],
			[{ what: "Clicks", times: some[0].clicks, says: "Counted on the website" }, ...some.map(({ what, times, by }) => ({ what, times, says: SAYS[by] }))],
			"",
		),
		...notes(some),
	];
}

/** Where an order's sponsor reports sales: to turn on, copy, replace or turn off. */
export function telling(order: Order, teller: Teller | null, server: string, version: number): Block[] {
	const button = (action: string, label: string, warns = ""): ActionElement => ({
		type: "button",
		action_id: `teller-${action}`,
		label,
		value: { id: order.id },
		style: action === "off" ? "danger" : "secondary",
		...(warns && { confirm: { title: `${label}?`, text: warns, confirm: label, deny: "Cancel", style: "danger" as const } }),
	});
	return [
		{
			type: "accordion",
			label: teller ? "Sales the sponsor reports: on" : "Sales the sponsor reports",
			block_id: `teller-${order.id}-${version}`,
			default_open: false,
			blocks: teller
				? [
						context("The sponsor’s own system calls this address when something was sold, with the secret. Their order page shows both, and how to use them."),
						{ type: "code", language: "jsonc", code: tellerAddress(server, teller) },
						{ type: "code", language: "jsonc", code: teller.secret },
						{
							type: "actions",
							elements: [
								button("new", "Replace both", "The sponsor’s system can’t report anything until it has the new address and secret."),
								button("off", "Turn it off", "Nothing more is counted. What was reported stays in the results."),
							],
						},
					]
				: [
						context(
							"The sponsor’s own system can say when something was sold. Results then show it beside the clicks, as reported by the sponsor. Only totals of a day are kept, and nothing about who bought.",
						),
						{ type: "actions", elements: [button("new", "Turn it on")] },
					],
		},
	];
}
