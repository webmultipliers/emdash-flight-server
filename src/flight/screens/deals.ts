/** The Deals screen: where each one stands, and what waits for the operator. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Deal, deals, type Stage } from "../deals.ts";
import { MOST as MOST_PROPOSALS, type Proposal } from "../proposals.ts";
import type { Records } from "../store.ts";
import { proposalTable } from "./proposals.ts";
import { extra, heading, money, named, open, opens, stats, table, when } from "./shared.ts";

const STAGES: Stage[] = ["Asked", "Held", "Booked", "Running", "Ended"];
/** The most that are over the screen lists. */
const MOST = 50;

function dealTable(list: Deal[], all: Records, empty: string): Block {
	const name = named(all);
	return table(
		[
			opens("Deal"),
			{ key: "stage", label: "Stage", format: "badge" },
			{ key: "waits", label: "Waits for you", long: true },
			{ key: "dates", label: "Dates" },
			{ key: "worth", label: "Price", format: "number" },
			...extra([{ key: "sponsor", label: "Sponsor" }]),
		],
		list.flatMap(({ order, request, stage, waits }) => {
			const one = order ?? request;
			if (!one) return [];
			return [
				{
					open: order ? open("orders", order.id, name.order(order)) : open("requests", one.id, request?.sponsored ?? ""),
					sponsor: order ? name.sponsor(order.sponsor_id) : request?.sponsored,
					stage,
					waits,
					dates: when(one.starts, one.ends),
					worth: money(one),
					by: { dates: one.starts, worth: one.amount ?? 0 },
				},
			];
		}),
		empty,
		"deals",
	);
}

export function dealing(all: Records, today: string, proposals: Proposal[] = []): Block[] {
	const list = deals(all, today);
	const [current, over] = [list.filter((one) => one.open), list.filter((one) => !one.open)];
	return [
		{ type: "header", text: "Deals" },
		{ type: "context", text: "Worked out from your requests and orders, so there is nothing to keep up to date here. What waits for you comes first." },
		stats(STAGES.map((stage) => ({ label: stage, value: current.filter((one) => one.stage === stage).length }))),
		dealTable(current, all, "No deals yet. One starts with a request or an order."),
		...(proposals.length > 0
			? [
					heading("Proposals"),
					proposalTable(proposals, all, today),
					...(proposals.length === MOST_PROPOSALS ? [{ type: "context", text: `These are the newest ${MOST_PROPOSALS}.` } as Block] : []),
				]
			: []),
		...(over.length > 0
			? [
					{
						type: "accordion",
						label: `Renewed, ended or lost lately: ${over.length}`,
						block_id: "over",
						default_open: false,
						blocks: [
							dealTable(over.slice(0, MOST), all, ""),
							...(over.length > MOST ? [{ type: "context", text: `The other ${over.length - MOST} are under Orders and Requests.` } as Block] : []),
						],
					} as Block,
				]
			: []),
	];
}
