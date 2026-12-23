/** The screen that tests a request. */

import type { Block, FormField } from "@emdash-cms/blocks/server";

import type { Reason } from "../engine.ts";
import type { Tested } from "../inspect.ts";
import { DEVICES, parts } from "../pages.ts";
import { percent } from "../report.ts";
import type { Records } from "../store.ts";
import { go, named, OPEN, open, options, sells, type Stood, table } from "./shared.ts";

/** Why a flight didn't win a request. */
const WHY: Record<Reason, string> = {
	in: "Can show",
	invalid: "Has a problem",
	"not-started": "Its first day is still to come",
	ended: "Its last day has passed",
	goal: "It has served its goal",
	pace: "It has served today’s part of its goal",
	except: "It is never shown on this page",
	page: "It is for other pages or targeting",
	device: "It is for other devices",
	country: "It is for other countries",
	hours: "It is for other days or hours",
	size: "There is no room for its banner",
	alone: "Another sponsor is on the page, and one of the two has the whole page",
	rival: "A competitor’s ad is on the page: they have a category in common",
	full: "Sponsors with a share of voice have all of this traffic",
	house: "House ads show when no sponsor splits the traffic",
	smaller: "A wider banner of the same order fits",
	shown: "The page already shows its creative",
};

/** Ask as a page would, and see what each flight answered. */
export function testing(all: Records, stood: Stood[], tested: Tested | null | undefined): Block[] {
	const heading: Block = { type: "header", text: "Test a request" };
	if (!tested)
		return [
			heading,
			{
				type: "section",
				text: "Add a placement first.",
				accessory: go("Add a placement", { view: all.sites.length > 0 ? "placements" : "sites", id: "new" }, "primary"),
			},
		];
	const name = named(all);
	const { sent } = tested;
	const text = (id: string, label: string, value: string, placeholder: string): FormField => ({
		type: "text_input",
		action_id: id,
		label,
		initial_value: value,
		placeholder,
	});
	// Anyone can meet an order that has the whole page.
	const whole = all.orders.some((one) => one.whole === 1);
	const rivals = all.sponsors.filter((one) => whole || one.categories !== "");
	return [
		heading,
		{ type: "context", text: "Ask for an ad as a page would, and see why each flight wins or loses. Nothing is counted." },
		{
			type: "form",
			block_id: `test-${JSON.stringify([tested.placement, tested.page, tested.targeting, tested.device, tested.country, tested.width, tested.beside])}`,
			fields: [
				{
					type: "select",
					action_id: "placement",
					label: "Placement",
					options: all.placements.map((one) => ({ value: String(one.id), label: name.placement(one) })),
					initial_value: String(tested.placement),
				},
				text("page", "Page, by its address", tested.page, "/blog/a-post"),
				text("targeting", "Targeting the page sets", tested.targeting, "topic:cooking"),
				{ type: "select", action_id: "device", label: "Device", options: options(DEVICES), initial_value: tested.device },
				text("country", "Country the reader is in, as two letters (empty is not known)", tested.country, "US"),
				{ type: "number_input", action_id: "width", label: "Width of the slot, in pixels", min: 0, initial_value: tested.width },
				...(rivals.length > 0
					? [
							{
								type: "select",
								action_id: "beside",
								label: "Whose ad another placement of the page shows already",
								options: [
									{ value: "0", label: "Nobody’s" },
									...rivals.map((one) => ({
										value: String(one.id),
										label: one.categories === "" ? one.name : `${one.name} (${parts(one.categories).join(", ")})`,
									})),
								],
								initial_value: String(tested.beside),
							} as FormField,
						]
					: []),
			],
			submit: { label: "Test", action_id: "test" },
		},
		{
			type: "fields",
			fields: [
				{ label: "Targeting sent", value: sent.keys.join(", ") || "None: this page isn’t on the site’s list" },
				{ label: "Banner sizes sent", value: sent.sizes.join(", ") || "None" },
			],
		},
		table(
			[
				OPEN,
				{ key: "result", label: "Result", format: "badge" },
				{ key: "sponsor", label: "Sponsor" },
				{ key: "creative", label: "Creative" },
				{ key: "tier", label: "Share of voice" },
				{ key: "why", label: "Why" },
			],
			tested.flights.map(({ id, chance, reason, state, ads }) => {
				const flight = stood.find((one) => one.id === id) as Stood;
				const order = all.orders.find((one) => one.id === flight.order_id);
				const said = (one: number) => {
					const creative = all.creatives.find((each) => each.id === one);
					return creative ? name.creative(creative) : "";
				};
				return {
					open: open("flights", id, order ? name.sponsor(order.sponsor_id) : ""),
					result: chance > 0 ? (chance === 1 ? "Shows" : `Shows ${percent(chance, 1)} of the time`) : "Out",
					sponsor: order ? name.sponsor(order.sponsor_id) : "",
					creative:
						ads.length > 1 ? ads.map((one) => `${said(one.creative)} (${percent(one.part, 1)})`).join(", ") : said(ads[0]?.creative ?? flight.creative_id),
					tier: sells(flight),
					why: state || WHY[reason as Reason],
				};
			}),
			"No flight is booked in this placement, so it stays empty.",
		),
		...(rivals.length > 0
			? [
					{
						type: "context",
						text: "Two sponsors with a category in common never show on one page together, and nobody shows beside an order that has the whole page. The placement with such an order chooses first, then the one where someone has the largest share of voice.",
					} as Block,
				]
			: []),
	];
}
