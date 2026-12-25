/** What a placement's screen and the first steps say about an "Advertise here" ad. */

import type { Block } from "@emdash-cms/blocks/server";

import { isOpen, offerFormat, offering, offerWords } from "../advertise.ts";
import { stepsOf } from "../engine.ts";
import { parts } from "../pages.ts";
import type { Placement, Records } from "../store.ts";
import { sponsorAddress } from "./requests.ts";
import { go, type Stood } from "./shared.ts";

/** One press that puts the ad in a placement, or how the one there does. Nothing until the site's page for sponsors sells something. */
export function offerBlocks(spot: Placement, all: Records, stood: Stood[], server: string, today: string, from: "placements" | "overview"): Block[] {
	const site = all.sites.find((one) => one.id === spot.site_id);
	if (!site) return [];
	const there = offering(spot, site, all, stood);
	if (there)
		return [
			{
				type: "section",
				text: `“Advertise here” is in “${spot.name}”, for whatever nobody bought. ${there.state === "Live" ? "It is live." : `Now: ${there.state}. ${there.problems.join(" ")}`}`.trim(),
				accessory: go("Open it", { view: "creatives", id: there.creative_id }),
			},
		];
	if (!spot.enabled || !stepsOf(spot).includes("house") || !isOpen(site, all, today)) return [];
	if (offerFormat(spot) === "")
		return [
			{
				type: "section",
				text: `“${spot.name}” takes only pictures. To say “Advertise here” where nobody bought it, make a picture that does, and book it under a house order.`,
			},
			{
				type: "actions",
				elements: [
					go("Add a creative", {
						view: "creatives",
						id: "new",
						given: { format: parts(spot.formats)[0], url: sponsorAddress(site, server), ...offerWords(site) },
					}),
				],
			},
		];
	return [
		{
			type: "section",
			text: `Where nobody bought “${spot.name}”, an ad can say “Advertise here” and lead to your page for sponsors. Every sponsor keeps the part they bought: it fills the rest. You can change its words.`,
		},
		{
			type: "actions",
			elements: [{ type: "button", action_id: "advertise", label: "Show “Advertise here”", value: { id: spot.id, from }, style: "secondary" }],
		},
	];
}
