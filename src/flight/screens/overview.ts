/** The Overview: what is live, what needs attention, and the first steps on an empty server. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { CEILING } from "../count.ts";
import type { Place } from "../screens.ts";
import { cutOff, MOST, type Records } from "../store.ts";
import { UPSTREAM, VERSION } from "../updates.ts";
import { booking } from "./forms.ts";
import { clash, go, named, OPEN, open, type Stood, table, total } from "./shared.ts";
import { flightTable } from "./tables.ts";

const ENDS_SOON = 14;

/** The way from an empty server to a first ad, one step at a time, for any website. */
function start(all: Records): Block[] {
	const [site] = all.sites;
	const step = (text: string, label: string, place: Place): Block[] => [
		{ type: "header", text: "Overview" },
		{ type: "section", text },
		{ type: "actions", elements: [go(label, place, "primary")] },
	];
	if (!site)
		return step("Start with the website that will show ads. It can be made with anything: all it needs is one script.", "Add a site", {
			view: "sites",
			id: "new",
		});
	return step(`Next, choose a place for ads on ${site.name}, such as a sidebar or the space under a headline.`, "Add a placement", {
		view: "placements",
		id: "new",
		given: { site_id: String(site.id) },
	});
}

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
export function overview(all: Records, stood: Stood[], today: string, now: number): Block[] {
	if (all.placements.length === 0) return start(all);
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
	return [
		{ type: "header", text: "Overview" },
		...(waiting > 0
			? [
					{
						type: "section",
						text: waiting === 1 ? "A sponsor’s request waits for your answer." : `${waiting} sponsors’ requests wait for your answer.`,
						accessory: go("Open requests", { view: "requests" }, "primary"),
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
		...(all.refused.length > 0
			? [{ type: "context", text: `Not counted: ${all.refused.map((one) => `${one.reason} ${one.refused}`).join(", ")}.` } as Block]
			: []),
	];
}
