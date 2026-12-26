/** Sponsored posts and podcast episodes, as a list and as what belongs to one of them. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Clicked, type ClickDay, CLICKS_NOTE, goAddress } from "../clicks.ts";
import { lapsed, STATUSES } from "../orders.ts";
import { creativeProblems } from "../creative.ts";
import { homeOf } from "../sites.ts";
import { type Mention, mentionLink, type Records } from "../store.ts";
import { brief } from "../time.ts";
import type { Today } from "../today.ts";
import { extra, type Listing, named, open, opens, stats, table } from "./shared.ts";

export function mentionTable(mentions: Mention[], all: Records, today: Today, clicked: Map<number, Clicked> = new Map(), list?: Listing): Block {
	const name = named(all);
	return table(
		[
			opens("Sponsor"),
			{ key: "where", label: "Where" },
			{ key: "status", label: "Order’s status", format: "badge" },
			{ key: "ad", label: "Ad" },
			{ key: "clicks", label: "Clicks (estimate)", format: "number" },
			...extra([
				{ key: "order", label: "Order" },
				{ key: "automatic", label: "Look automatic", format: "number" },
			]),
		],
		mentions.map((one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			const creative = all.creatives.find((each) => each.id === one.creative_id);
			return {
				open: open("mentions", one.id, order ? name.sponsor(order.sponsor_id) : ""),
				where: name.mention(one),
				order: order ? name.order(order) : "",
				status: order ? (lapsed(order, today.order(order.id)) ? "Hold ended" : (STATUSES[order.status] ?? order.status)) : "",
				ad: creative ? name.creative(creative) : "None yet",
				...(clicked.get(one.id) ?? { clicks: 0, automatic: 0 }),
			};
		}),
		"No posts or episodes yet.",
		"mentions",
		list,
	);
}

/** A mention's tracked link, and what came of it. */
export function linking(mention: Mention, all: Records, server: string, days: ClickDay[]): Block[] {
	const its = all.creatives.find((one) => one.id === mention.creative_id);
	const to = mentionLink(mention, all);
	if (mention.key === "")
		return [{ type: "section", text: "Its tracked link isn’t made yet, because the server was just updated. Open this again in a minute." }];
	const wrong = its ? creativeProblems(its) : [];
	const sum = (what: "clicks" | "automatic") => days.reduce((so, one) => so + one[what], 0);
	return [
		...(wrong.length > 0 ? [{ type: "banner", variant: "alert", title: "Look at its ad again", description: wrong.join(" ") } as Block] : []),
		{
			type: "section",
			text: to ? `Its tracked link opens ${to}` : "Its tracked link has nowhere to go yet. Choose an ad above, or write the address it leads to.",
		},
		{
			type: "code",
			language: "jsonc",
			code: goAddress(
				homeOf(
					all.sites.find((one) => one.id === mention.site_id),
					server,
				),
				mention.key,
			),
		},
		stats([
			{ label: "Clicks (estimate)", value: sum("clicks") },
			{ label: "Look automatic", value: sum("automatic") },
			{ label: "Repeats, counted once", value: days.reduce((so, one) => so + one.repeats, 0) },
		]),
		table(
			[
				{ key: "day", label: "Day" },
				{ key: "clicks", label: "Clicks (estimate)", format: "number" },
				{ key: "automatic", label: "Look automatic", format: "number" },
			],
			days.map(({ day, clicks, automatic }) => ({ day: brief(day), by: { day }, clicks, automatic })),
			"No clicks yet. They show here about twenty minutes after they happen, from the day before it is out.",
		),
		{ type: "context", text: CLICKS_NOTE },
	];
}
