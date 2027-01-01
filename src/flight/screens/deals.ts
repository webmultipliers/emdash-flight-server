/** The Deals screen: where each one stands, and what waits for the operator. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Deal, deals, type Stage } from "../deals.ts";
import { boardOf, STAGES } from "./board.ts";
import { MOST as MOST_PROPOSALS, type Proposal } from "../proposals.ts";
import { fixedPrice } from "../prospects.ts";
import type { Prospect, Records } from "../store.ts";
import { brief } from "../time.ts";
import type { Today } from "../today.ts";
import { proposalTable } from "./proposals.ts";
import { extra, go, money, named, open, opens, stats, table, when } from "./shared.ts";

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
		list.flatMap(({ order, request, prospect, stage, waits }) => {
			if (prospect) return [toPitch(prospect, all, stage, waits)];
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

/** Someone to pitch, as a deal that could be. */
function toPitch(one: Prospect, all: Records, stage: Stage, waits: string) {
	const price = fixedPrice(all.packages.find((each) => each.id === one.package_id));
	return {
		open: open("prospects", one.id, one.name),
		sponsor: one.name,
		stage,
		waits: waits || (one.next ? `Follow up on ${brief(one.next)}.` : ""),
		dates: one.starts ? `From ${brief(one.starts)}` : "",
		worth: price ? money(price) : "",
		by: { dates: one.starts, worth: price?.amount ?? 0 },
	};
}

export function dealing(all: Records, today: Today, proposals: Proposal[] = []): Block[] {
	const list = deals(all, today);
	const [current, over] = [list.filter((one) => one.open), list.filter((one) => !one.open)];
	const waiting = current.filter((one) => one.waits !== "");
	const open: Block[] = [
		stats(STAGES.map((stage) => ({ label: stage, value: current.filter((one) => one.stage === stage).length })).filter((one) => one.value > 0)),
		dealTable(current, all, "No deals yet. One starts with a prospect, a request or an order."),
	];
	const panels = [
		...(current.length > 0 ? [{ label: "Board", blocks: [boardOf(current, all) as unknown as Block] }] : []),
		// Where everything waits, or nothing does, one list says it.
		...(waiting.length > 0 && waiting.length < current.length ? [{ label: `Waits for you: ${waiting.length}`, blocks: [dealTable(waiting, all, "")] }] : []),
		{ label: `Open: ${current.length}`, blocks: open },
		...(proposals.length > 0
			? [
					{
						label: `Proposals: ${proposals.length}`,
						blocks: [
							proposalTable(proposals, all, today.any),
							...(proposals.length === MOST_PROPOSALS ? [{ type: "context", text: `These are the newest ${MOST_PROPOSALS}.` } as Block] : []),
						],
					},
				]
			: []),
		...(over.length > 0
			? [
					{
						label: `Renewed, ended or lost lately: ${over.length}`,
						blocks: [
							dealTable(over.slice(0, MOST), all, ""),
							...(over.length > MOST ? [{ type: "context", text: `The other ${over.length - MOST} are under Orders and Requests.` } as Block] : []),
						],
					},
				]
			: []),
	];
	return [
		{ type: "header", text: "Deals" },
		{ type: "actions", elements: [go("Add a prospect", { view: "prospects", id: "new" })] },
		{
			type: "context",
			text: "Drag a card to its next stage, or press Move on it. On a phone, hold it for a moment first. Running and ended follow from the days, by themselves.",
		},
		// With nothing else to show, the deals need no tab over them.
		...(panels.length > 1 ? [{ type: "tab", block_id: "deals", panels } as Block] : open),
	];
}
