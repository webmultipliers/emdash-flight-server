/** Proposals in the admin: writing one from a package or a draft order, and those that were made. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { fromUnits } from "../orders.ts";
import { parts } from "../pages.ts";
import { askingPrice } from "../pricing.ts";
import { type Doing, HOLDS_FOR, isOffered, LONGEST, type Proposal, proposalAddress, type Source, stateOf } from "../proposals.ts";
import { homeOf } from "../sites.ts";
import type { Order, Package, Records } from "../store.ts";
import { addDays, brief } from "../time.ts";
import { heading, named, open, opens, pageNames, table, typed } from "./shared.ts";

type FormField = Extract<Block, { type: "form" }>["fields"][number];

const button = (view: Source, id: number, one: Proposal, what: Doing, label: string, warns = ""): ActionElement => ({
	type: "button",
	action_id: `proposal-${what}`,
	label,
	value: { view, id, proposal: one.id },
	style: what === "new" ? "secondary" : "danger",
	...(warns && { confirm: { title: `${label}?`, text: warns, confirm: label, deny: "Cancel", style: "danger" as const } }),
});

/** The proposals made from a package or an order, each with its link, and the form for another. */
export function proposing(view: Source, id: number, some: Proposal[], all: Records, given: Record<string, string>, server: string, day: string): Block[] {
	const order = view === "orders" ? all.orders.find((one) => one.id === id) : undefined;
	const pack = view === "packages" ? all.packages.find((one) => one.id === id) : undefined;
	const can = pack !== undefined || (order !== undefined && isOffered(order, all));
	if (!can && some.length === 0) return [];
	return [
		heading("Proposals"),
		{
			type: "context",
			text: "One page to send to a sponsor or to print, with the places, the days, the price and your terms. It stays as you sent it, whatever you change later. Whoever has its link can read the price and say yes to it. You hear of a yes by email, and nothing runs until you book it.",
		},
		...some.flatMap((one): Block[] => {
			const state = stateOf(one, day);
			const until =
				state === "Accepted"
					? `accepted on ${brief(new Date(one.accepted * 1000).toISOString().slice(0, 10))}`
					: state === "Open"
						? `holds until ${brief(one.ends)}`
						: state === "Ended"
							? `ended on ${brief(one.ends)}`
							: "its link is off";
			return [
				{ type: "section", text: `For ${one.sponsor}: ${one.price}, ${until}. Made on ${brief(new Date(one.at * 1000).toISOString().slice(0, 10))}.` },
				...(one.key
					? [
							{
								type: "code",
								language: "jsonc",
								code: proposalAddress(
									homeOf(
										all.sites.find((each) => each.id === one.site_id),
										server,
									),
									one.key,
								),
							} as Block,
						]
					: []),
				{
					type: "actions",
					elements: [
						...(one.key
							? [
									button(view, id, one, "new", "Replace its link", "The link you sent stops working. Send the new one."),
									button(view, id, one, "off", "Turn its link off", "The link you sent stops working."),
								]
							: [button(view, id, one, "new", "Give it a new link")]),
						button(view, id, one, "drop", "Delete it", "Its page and what it said are gone for good."),
					],
				},
			];
		}),
		...(can ? [writing(view, id, pack, order, all, given, day)] : []),
	];
}

function writing(
	view: Source,
	id: number,
	pack: Package | undefined,
	order: Order | undefined,
	all: Records,
	given: Record<string, string>,
	day: string,
): Block {
	const action = `propose:${view}:${id}`;
	const was = (name: string) => typed(given, action, name);
	const again = was("sponsor") !== null;
	const pages = pageNames(all);
	const price = pack && askingPrice(pack);
	const fields: FormField[] = [
		{
			type: "text_input",
			action_id: "sponsor",
			label: `Who it is for, as they read it (up to ${LONGEST.sponsor} characters)`,
			initial_value: was("sponsor") ?? (order ? named(all).sponsor(order.sponsor_id) : ""),
		},
		...(pack
			? ([
					...(pack.choose
						? [
								{
									type: "select",
									action_id: "page",
									label: "Page",
									options: parts(pack.pages).map((key) => ({ value: key, label: pages.get(key) ?? key })),
									initial_value: was("page") ?? "",
								},
							]
						: []),
					{ type: "date_input", action_id: "starts", label: "First day", initial_value: was("starts") ?? addDays(day, 1) },
					{
						type: "text_input",
						action_id: "price",
						label: `Price in ${pack.currency}. Leave it empty for the package’s own${price?.amount ? `, from ${fromUnits(price.amount, pack.currency)}` : ", which is to be agreed"}`,
						initial_value: was("price") ?? "",
					},
				] as FormField[])
			: []),
		{ type: "date_input", action_id: "ends", label: "It holds until", initial_value: was("ends") ?? addDays(day, HOLDS_FOR) },
		{ type: "text_input", action_id: "note", label: "A note above the offer (optional)", multiline: true, initial_value: was("note") ?? "" },
		{
			type: "toggle",
			action_id: "past",
			label: "Say what its placements did in the last 30 days",
			description: "How often an ad was asked for, served and seen, as it is today. It names no other sponsor.",
			initial_value: again ? was("past") === "1" : pack?.history === 1,
		},
	];
	return {
		type: "accordion",
		label: "Write a proposal",
		block_id: `propose-box-${view}-${id}-${all.version}`,
		default_open: again,
		blocks: [{ type: "form", block_id: `propose-${view}-${id}-${all.version}`, fields, submit: { label: "Make the proposal", action_id: action } }],
	} as Block;
}

/** Every proposal, on the Deals screen, without its link. */
export function proposalTable(some: Proposal[], all: Records, day: string): Block {
	return table(
		[
			opens("Made from"),
			{ key: "sponsor", label: "For" },
			{ key: "state", label: "Status", format: "badge" },
			{ key: "price", label: "Price" },
			{ key: "ends", label: "Holds until" },
			{ key: "at", label: "Made", format: "relative_time" },
		],
		some.map((one) => {
			const from = one.order_id > 0 ? ("orders" as const) : ("packages" as const);
			const id = one.order_id || one.package_id;
			const name = from === "orders" ? "Order" : (all.packages.find((each) => each.id === id)?.name ?? "Package");
			return {
				open: open(from, id, name),
				sponsor: one.sponsor,
				state: stateOf(one, day),
				price: one.price,
				ends: brief(one.ends),
				by: { ends: one.ends },
				at: new Date(one.at * 1000).toISOString(),
			};
		}),
		"",
		"proposals",
	);
}
