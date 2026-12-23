/** The Overview: what is live, what needs attention, and the first steps on an empty server. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { leftOut } from "../report.ts";
import type { Details } from "../screens.ts";
import { LATELY, type Lately, type Records, RUNNING } from "../store.ts";
import { AUTOMATIC, isNewer, type Ran, REPOSITORY, UPSTREAM, VERSION } from "../updates.ts";
import { booking } from "./forms.ts";
import { arrived, type Guide, guide, guiding } from "./guide.ts";
import { unread } from "./letters.ts";
import { clash, go, named, OPEN, open, type Stood, table } from "./shared.ts";
import { flightTable } from "./tables.ts";

const ENDS_SOON = 14;
/** How long the Overview says that the server was updated, in seconds. */
const UPDATED = 7 * 86400;

const link = (label: string, url: string): ActionElement => ({ type: "link", label, target: { kind: "external", url }, appearance: "secondary" });
const whatChanged = (version: string) => link("What changed", `https://github.com/${UPSTREAM}/releases/tag/v${version}`);

/** There is a newer version, where to read about it and how it comes. */
export function update(version: string): Block[] {
	return [
		{
			type: "banner",
			variant: "default",
			title: `Version ${version} is available`,
			description: `This server runs ${VERSION}. ${
				AUTOMATIC
					? "It installs by itself within a few days, unless it needs something from you. Then it waits in your GitHub repository, and says what."
					: "The update comes to your GitHub repository as a pull request, and nothing changes until you merge it."
			}`,
		},
		{
			type: "actions",
			elements: [
				whatChanged(version),
				...(REPOSITORY ? [link("Open the updates", `https://github.com/${REPOSITORY}/pulls`)] : []),
				link("How to update", `https://github.com/${UPSTREAM}/blob/main/docs/updating.md`),
			],
		},
	];
}

/** The server was updated a short while ago. */
export function updated([is, was]: Ran[], now: number): Block[] {
	if (!is || !was || !isNewer(is.version, was.version) || is.at < now - UPDATED) return [];
	return [
		{
			type: "banner",
			variant: "default",
			title: `This server was updated to ${is.version}`,
			description: `It ran ${was.version} before. If something is wrong since, you can go back.`,
		},
		{ type: "actions", elements: [whatChanged(is.version), go("How to go back", { view: "backup" })] },
	];
}

/** What is live, what needs attention and what ends soon. */
export function overview(
	all: Records,
	stood: Stood[],
	today: string,
	now: number,
	server: string,
	seen: Guide,
	given: Record<string, string>,
	did: Map<number, Lately> = new Map(),
	emails?: Details["emails"],
): Block[] {
	const heading: Block = { type: "header", text: "Overview" };
	const first = guiding(all) ? guide(all, stood, server, seen, given) : arrived(all);
	// Until something is booked, the rest would only be empty lists.
	if (all.has.flights === 0 && all.has.requests === 0) return [heading, ...first, ...(all.placements.length > 0 ? [booking(all, today)] : [])];
	const soon = new Date(Date.parse(`${today}T00:00:00Z`) + ENDS_SOON * 86400000).toISOString().slice(0, 10);
	const live = stood.filter((one) => RUNNING.includes(one.state));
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
	const sums = { served: 0, seen: 0, clicks: 0 };
	for (const one of did.values()) for (const name of ["served", "seen", "clicks"] as const) sums[name] += one[name];
	const over = all.refused.find((one) => one.reason === "ceiling");
	const waiting = all.requests.filter((one) => one.status === "new").length;
	const mail = unread(all).length;
	return [
		heading,
		...first,
		...(emails?.error
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Emails to you don’t arrive",
						description: `So nobody is told when an ad stops or a website goes quiet. Flight tries each one again for two days. The mail service said: ${emails.error}`,
					} as Block,
				]
			: []),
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
				{ label: `Served, last ${LATELY} days`, value: sums.served },
				{ label: "Seen", value: sums.seen },
				{ label: "Clicks", value: sums.clicks },
			],
		},
		...(emails && !emails.on
			? [
					{
						type: "context",
						text: "Emails are off, so only this screen says when an ad stops, a website goes quiet or an order ends soon. The README says how to turn them on.",
					} as Block,
				]
			: []),
		...(over
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Some counts were left out",
						description: `A flight counts only so many of a kind in one placement in a day, to stop a flood. ${over.refused.toLocaleString("en-US")} came after that, all time. If they were real readers, raise the limit on their site’s screen.`,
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
