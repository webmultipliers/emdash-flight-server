/** The Overview: what is live, what needs attention, and the first steps on an empty server. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { CEILING } from "../count.ts";
import { leftOut } from "../report.ts";
import { cutOff, MOST, type Records } from "../store.ts";
import { UPSTREAM, VERSION } from "../updates.ts";
import { booking } from "./forms.ts";
import { arrived, type Guide, guide, guiding } from "./guide.ts";
import { unread } from "./letters.ts";
import { clash, go, named, OPEN, open, type Stood, table, total } from "./shared.ts";
import { flightTable } from "./tables.ts";

const ENDS_SOON = 14;

/** There is a newer version, and where to read about it. The pull request itself is in a repository the server doesn't know. */
export function update(version: string): Block[] {
	const link = (label: string, path: string): ActionElement => ({
		type: "link",
		label,
		target: { kind: "external", url: `https://github.com/${UPSTREAM}/${path}` },
		appearance: "secondary",
	});
	return [
		{
			type: "banner",
			variant: "default",
			title: `Version ${version} is available`,
			description: `This server runs ${VERSION}. The update comes to your GitHub repository as a pull request, and nothing changes until you merge it.`,
		},
		{ type: "actions", elements: [link("What changed", `releases/tag/v${version}`), link("How to update", "blob/main/docs/updating.md")] },
	];
}

/** What is live, what needs attention and what ends soon. */
export function overview(all: Records, stood: Stood[], today: string, now: number, server: string, seen: Guide, given: Record<string, string>): Block[] {
	const heading: Block = { type: "header", text: "Overview" };
	const first = guiding(all) ? guide(all, stood, server, seen, given) : arrived(all);
	// Until something is booked, the rest would only be empty lists.
	if (all.flights.length === 0 && all.requests.length === 0) return [heading, ...first, ...(all.placements.length > 0 ? [booking(all, today)] : [])];
	const soon = new Date(Date.parse(`${today}T00:00:00Z`) + ENDS_SOON * 86400000).toISOString().slice(0, 10);
	const live = stood.filter((one) => one.state === "Live" || one.state === "Done for today");
	const attention = stood.filter((one) => one.state === "Not running");
	const ending = live.filter((one) => one.ends !== "" && one.ends <= soon);
	const doubles = stood.flatMap((one) => {
		const said = clash(one, all, now);
		const sponsor = named(all).sponsor(all.orders.find((order) => order.id === one.order_id)?.sponsor_id ?? 0);
		return said
			? [
					{
						open: open("flights", one.id, sponsor),
						sponsor,
						said,
					},
				]
			: [];
	});
	const sums = total(stood);
	const cut = cutOff(all);
	const over = all.refused.find((one) => one.reason === "ceiling");
	const waiting = all.requests.filter((one) => one.status === "new").length;
	const mail = unread(all).length;
	return [
		heading,
		...first,
		...(waiting > 0
			? [
					{
						type: "section",
						text: waiting === 1 ? "A sponsor’s request waits for your answer." : `${waiting} sponsors’ requests wait for your answer.`,
						accessory: go("Open requests", { view: "requests" }, "primary"),
					} as Block,
				]
			: []),
		...(mail > 0
			? [
					{
						type: "section",
						text: mail === 1 ? "An email to a sponsor waits for you." : `${mail} emails to sponsors wait for you.`,
						accessory: go("Open emails", { view: "letters" }, "primary"),
					} as Block,
				]
			: []),
		{
			type: "stats",
			items: [
				{ label: "Live now", value: live.length },
				{ label: "Need attention", value: attention.length },
				{ label: `End within ${ENDS_SOON} days`, value: ending.length },
				{ label: "Served, all time", value: sums.served },
				{ label: "Seen", value: sums.seen },
				{ label: "Clicks", value: sums.clicks },
			],
		},
		...(cut.length > 0
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Some records can’t be reached",
						description: `Flight reads at most ${MOST.toLocaleString("en-US")} of each kind, and there are that many ${cut.join(" and ")} or more. Ads keep running, but the ones past that can’t be opened, changed or booked.`,
					} as Block,
				]
			: []),
		...(over
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Some counts were left out",
						description: `A flight counts at most ${CEILING.toLocaleString("en-US")} of a kind in one placement in a day, to stop a flood. ${over.refused.toLocaleString("en-US")} came after that, all time. If they were real readers, raise CEILING in src/flight/count.ts.`,
					} as Block,
				]
			: []),
		...(attention.length > 0 ? [{ type: "section", text: "Needs attention" } as Block, flightTable(attention, all, "")] : []),
		...(doubles.length > 0
			? [
					{ type: "section", text: "Sold more than there is" } as Block,
					table([OPEN, { key: "sponsor", label: "Sponsor" }, { key: "said", label: "What to know" }], doubles, ""),
				]
			: []),
		{ type: "section", text: "Live now" },
		flightTable(live, all, "Nothing is live."),
		...(ending.length > 0 ? [{ type: "section", text: `Ends within ${ENDS_SOON} days` } as Block, flightTable(ending, all, "")] : []),
		booking(all, today),
		...(all.refused.length > 0 ? [{ type: "context", text: leftOut(all.refused) } as Block] : []),
	];
}
