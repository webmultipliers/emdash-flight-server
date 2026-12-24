/** An order's insertion orders in the admin: asking its sponsor to accept one, and those that were accepted. */

import type { Block } from "@emdash-cms/blocks/server";

import { acceptable, type Agreement, LONGEST, type Papers, soldIn, standsAt, UNPRICED, orderPrice, type Words } from "../agreements.ts";
import type { Order, Records } from "../store.ts";
import { brief } from "../time.ts";
import { siteOf } from "../store.ts";
import { heading, named, typed } from "./shared.ts";

const dayOf = (at: number): string => brief(new Date(at * 1000).toISOString().slice(0, 10));

/** One that was accepted, with all it says: the link to it can be off. */
function kept(one: Agreement): Block {
	const it = JSON.parse(one.words) as Words;
	return {
		type: "accordion",
		label: `Insertion order ${it.number}, accepted by ${one.name || "its sponsor"} on ${dayOf(one.at)}`,
		block_id: `agreement-${one.id}`,
		blocks: [
			{
				type: "fields",
				fields: [
					["Publisher", it.publisher],
					["Sponsor", it.sponsor],
					...it.lines,
					["Price", it.price],
					["Accepted", `${one.name || "Name removed"}, ${new Date(one.at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`],
				].map(([label, value]) => ({ label, value: value.replaceAll("\n", ", ") })),
			},
			{ type: "section", text: it.terms ? `Terms: ${it.terms}` : "There were no further terms." },
			{
				type: "context",
				text: `The fingerprint of its exact words (SHA-256)${one.cleared ? ". Personal details were taken out later, so it no longer fits them" : ""}:`,
			},
			{ type: "code", language: "jsonc", code: one.hash },
		],
	} as Block;
}

export function agreeing(
	order: Order,
	papers: Papers & { last: { publisher: string; sponsor: string } },
	all: Records,
	given: Record<string, string>,
	day: string,
): Block[] {
	const { flights, mentions } = soldIn(order, all);
	const can = acceptable(order, all, day);
	const unpriced = order.kind !== "house" && orderPrice(order) === UNPRICED && flights.length + mentions.length > 0;
	if (!can && !unpriced && papers.accepted.length === 0 && !papers.ask) return [];
	const state = standsAt(papers, order, all);
	const { ask } = papers;
	const says = !can
		? unpriced
			? "Give the order its price first. Then its sponsor can accept an insertion order."
			: ""
		: state === "waiting" && ask
			? `Asked for on ${dayOf(ask.at)}, and not accepted yet. The sponsor reads and accepts it on the page of the order link.`
			: state === "changed"
				? "The order changed after its sponsor accepted it, so its page asks them to accept it again. Send them the order link. The ad goes on meanwhile."
				: state === "accepted"
					? "Accepted as the order is now. If you change its days, places, share or price, its page asks for a new one."
					: "One page with both businesses, the places, the days, the price and your terms. The sponsor accepts it on the page of the order link by typing their name, and the exact words are kept.";
	const action = `agree:orders:${order.id}`;
	const was = (name: string) => typed(given, action, name);
	const again = was("publisher") !== null;
	return [
		heading("Insertion order"),
		...(says ? [{ type: state === "changed" && can ? "section" : "context", text: says } as Block] : []),
		...papers.accepted.map(kept),
		...(can
			? [
					{
						type: "accordion",
						label: ask ? "Change whom it names" : "Ask the sponsor to accept one",
						block_id: `agree-box-${order.id}-${all.version}`,
						default_open: again,
						blocks: [
							{
								type: "form",
								block_id: `agree-${order.id}-${all.version}`,
								fields: [
									{
										type: "text_input",
										action_id: "publisher",
										label: `Your business, as the document names it: name, address, tax number (up to ${LONGEST.party} characters)`,
										multiline: true,
										initial_value:
											was("publisher") ?? (ask?.publisher || papers.last.publisher || siteOf(order, all)?.business || siteOf(order, all)?.name || ""),
									},
									{
										type: "text_input",
										action_id: "sponsor",
										label: "The sponsor’s business, the same way",
										multiline: true,
										initial_value:
											was("sponsor") ??
											(ask?.sponsor ||
												papers.last.sponsor ||
												all.sponsors.find((one) => one.id === order.sponsor_id)?.billing ||
												named(all).sponsor(order.sponsor_id)),
									},
								],
								submit: { label: ask ? "Save the names" : "Ask for their acceptance", action_id: action },
							},
						],
					} as Block,
				]
			: []),
		...(ask
			? [
					{
						type: "actions",
						elements: [
							{
								type: "button",
								action_id: "agree-stop",
								label: "Stop asking for it",
								value: order.id,
								style: "danger",
								confirm: {
									title: "Stop asking for it?",
									text: "The sponsor can no longer accept one, also when the order changes. What was accepted stays.",
									confirm: "Stop asking",
									deny: "Cancel",
									style: "danger",
								},
							},
						],
					} as Block,
				]
			: []),
	];
}
