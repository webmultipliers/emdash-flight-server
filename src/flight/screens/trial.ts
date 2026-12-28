/** The screen that tries a change against a day that is over. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Records } from "../store.ts";
import { brief } from "../time.ts";
import { NEW, type Part, type Trial, TRIED } from "../trial.ts";
import { go, heading, named, open, options, stats, table } from "./shared.ts";

const share = (part: number | null): string => (part === null ? "" : `${Math.round(part * 1000) / 10}%`);
const most = (part: number | null, one: Part): string => (part === null ? "Not there" : one.aimed ? `${share(part)} at most` : share(part));

export function trying(all: Records, tried: Trial | null | undefined, today: string): Block[] {
	const title: Block = { type: "header", text: "Booking simulator" };
	if (!tried)
		return [
			title,
			{
				type: "section",
				text: "Add a placement first.",
				accessory: go("Add a placement", { view: all.sites.length > 0 ? "placements" : "sites", id: "new" }, "primary"),
			},
		];
	const name = named(all);
	const { placement, day, days, flight, how, voice, choices, asked, parts, left } = tried;
	const mine = parts.find((one) => one.flight === flight);
	const about = (part: number | null) =>
		asked === 0 || part === null ? "" : `About ${Math.round(part * asked).toLocaleString("en-US")} of ${asked.toLocaleString("en-US")}`;
	const others = parts.filter((one) => one.flight !== flight && one.was !== null && Math.abs((one.would ?? 0) - one.was) > 0.0005);
	const nothing = flight === NEW && how === "off";
	return [
		title,
		{
			type: "context",
			text: "See how a day that is over would have been split with another booking or share. Nothing is saved, counted or sent. It says nothing about the days to come.",
		},
		{
			type: "form",
			block_id: `trial-${JSON.stringify([placement, day, flight, how, voice])}`,
			fields: [
				{
					type: "select",
					action_id: "placement",
					label: "Placement",
					options: all.placements.map((one) => ({ value: String(one.id), label: name.placement(one) })),
					initial_value: String(placement),
				},
				{
					type: "select",
					action_id: "day",
					label: "Day",
					options: days.map((one) => ({ value: one, label: brief(one, one.slice(0, 4) !== today.slice(0, 4)) })),
					initial_value: day,
				},
				{
					type: "select",
					action_id: "flight",
					label: "What changes. Another placement’s bookings are listed here once you tried it",
					options: [
						{ value: String(NEW), label: "A new booking" },
						...choices.map((one) => ({ value: String(one.flight), label: `${one.sponsor || "A sponsor"}, flight ${one.flight}` })),
					],
					initial_value: String(flight),
				},
				{ type: "select", action_id: "how", label: "What it gets", options: options(TRIED), initial_value: how },
				{
					type: "number_input",
					action_id: "voice",
					label: "Share of voice, in percent, where it gets one",
					min: 1,
					max: 100,
					initial_value: voice,
				},
			],
			submit: { label: "Try it", action_id: "trial" },
		},
		heading(`${brief(day)}, as it would have been`),
		...(asked === 0
			? [{ type: "banner", variant: "default", title: "Nobody asked", description: "Nothing asked for an ad here that day. Choose another day." } as Block]
			: [
					stats([
						{ label: "Asked for an ad", value: asked },
						...(mine && !nothing
							? [{ label: flight === NEW ? "The new booking" : mine.sponsor, value: most(mine.would, mine), description: about(mine.would) }]
							: []),
						...(left ? [{ label: "Left by sponsors", value: share(left.would), description: `It was ${share(left.was)}` }] : []),
					]),
					table(
						[
							{ key: "sponsor", label: "Sponsor", format: "element" as const },
							{ key: "would", label: "With the change" },
							{ key: "was", label: "As it was" },
							{ key: "got", label: "What it got" },
							{ key: "sold", label: "Sold" },
						],
						parts.map((one) => ({
							sponsor: one.flight === NEW ? one.sponsor : open("flights", one.flight, one.sponsor),
							sold: one.sold === null ? "Splits the rest" : `${one.sold}%`,
							was: most(one.was, one),
							would: most(one.would, one),
							got: share(one.got),
							by: { was: one.was ?? -1, would: one.would ?? -1, got: one.got ?? -1, sold: one.sold ?? 0 },
						})),
						"No sponsor was in this placement that day.",
					),
					{
						type: "context",
						text: [
							nothing
								? ""
								: others.length === 0
									? "Nobody else’s part changes."
									: `${others.length === 1 ? "One other booking’s part changes" : `The parts of ${others.length} other bookings change`}.`,
							parts.some((one) => one.got !== null) ? "What it got differs a little from its part, because every view is drawn." : "",
							parts.some((one) => one.sold !== null && !one.aimed && (one.would ?? 0) > one.sold / 100 + 0.001)
								? "Where nobody takes the rest, sponsors have that too."
								: "",
							parts.some((one) => one.aimed)
								? "Where a booking is for some pages or readers only, its part is the most it could have had: requests are counted by placement, not by page."
								: "",
						]
							.filter(Boolean)
							.join(" "),
					} as Block,
				]),
		...(asked === 0 || how === "off"
			? []
			: [
					{
						type: "actions",
						elements: [
							flight === NEW
								? go(
										"Keep it as a new flight",
										{ view: "flights", id: "new", given: { placement_id: String(placement), tier: "paid", voice: String(how === "voice" ? voice : 0) } },
										"primary",
									)
								: go(
										"Open this flight with the change",
										{ view: "flights", id: flight, given: { tier: "paid", voice: String(how === "voice" ? voice : 0) }, tab: "Settings" },
										"primary",
									),
						],
					} as Block,
					{
						type: "context",
						text: "It opens the form filled in, and is kept once you save it there. In a draft order, nothing runs until you authorize it.",
					} as Block,
				]),
	];
}
