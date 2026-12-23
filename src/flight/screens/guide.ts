/** The way from an empty server to a first ad that a reader has seen, for any website. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Checked } from "../check.ts";
import { parts } from "../pages.ts";
import type { Place } from "../screens.ts";
import type { Placement, Records } from "../store.ts";
import { go, type Stood, total } from "./shared.ts";
import { implementation } from "./records.ts";

/** What a site's pages asked for so far, and a page that was looked at. */
export interface Guide {
	asked: number;
	filled: number;
	checked?: Checked;
}

/** Whether the first ad is still to come. */
export const guiding = (all: Records): boolean => total(all.flights).served === 0;

/** The site the guide is about: the first one with a placement. */
export const guided = (all: Records): Records["sites"][number] | undefined =>
	all.sites.find((site) => all.placements.some((one) => one.site_id === site.id)) ?? all.sites[0];

/** Where a test ad can go: the first placement that takes a text ad. */
export const testable = (all: Records): Placement | undefined =>
	all.placements.find((one) => one.site_id === guided(all)?.id && one.enabled && parts(one.formats).includes("text"));

const text = (words: string): Block => ({ type: "section", text: words });
const banner = (title: string, description: string, wrong = false): Block => ({ type: "banner", variant: wrong ? "alert" : "default", title, description });

/** What the last look at the page and its requests say, in one message. */
function finding({ asked, filled, checked }: Guide, site: Records["sites"][number], live: boolean): Block[] {
	// A request is the proof, whatever the page's code looked like.
	if (filled > 0)
		return [banner("Almost there", "Your website asked for an ad and got one. It counts once it has been in view for a second. Look at it, then check again.")];
	if (asked > 0)
		return [
			live
				? banner(
						"Your website is connected",
						"It has asked for an ad, but not since the ad was made, or the ad isn’t for that page. Open the page again, then check again.",
					)
				: banner("Your website is connected", "It asks for ads, and there is none to show yet."),
		];
	if (!checked) return [];
	if (checked.problems.length > 0) return [banner(`Something is missing on ${new URL(checked.page).host}`, checked.problems.join(" "), true)];
	if (!live) return [banner("The page has what it needs", "Now it needs an ad to show: that is step 2.")];
	return [
		banner(
			"The page has what it needs",
			`Nothing is missing on ${checked.page}. Now open it in your browser and scroll to the ad, then check again. If nothing comes, an ad blocker may be stopping ${site.name}’s ads for you.`,
		),
	];
}

/** The steps, one screen: the script, an ad to test with, and whether it shows. */
export function guide(all: Records, stood: Stood[], server: string, seen: Guide, given: Record<string, string>): Block[] {
	const site = guided(all);
	const step = (words: string, label: string, place: Place, style: "primary" | "secondary" = "primary"): Block[] => [
		text(words),
		{ type: "actions", elements: [go(label, place, style)] },
	];
	if (!site)
		return step("Start with the website that will show ads. It can be made with anything: all it needs is one script.", "Add a site", {
			view: "sites",
			id: "new",
		});
	const its = all.placements.filter((one) => one.site_id === site.id);
	if (its.length === 0)
		return step(`Next, choose a place for ads on ${site.name}, such as a sidebar or the space under a headline.`, "Add a placement", {
			view: "placements",
			id: "new",
			given: { site_id: String(site.id) },
		});

	const booked = stood.filter((one) => its.some((placement) => placement.id === one.placement_id));
	const live = booked.some((one) => one.state === "Live");
	const spot = testable(all);
	const page = given.page ?? `https://${site.domains[0]}/`;
	const make: ActionElement[] = spot ? [{ type: "button", action_id: "test-ad", label: "Make a test ad", value: spot.id, style: "primary" }] : [];
	return [
		text(`Get a first ad showing on ${site.name}, in three steps.`),
		{ type: "header", text: "1. Connect your website" },
		...implementation(site, all, server, false),
		...its
			.filter((one) => one.enabled && one.selector === "")
			.slice(0, 1)
			.flatMap((one) =>
				step(
					"Or paste only the script, and choose the ad’s spot by clicking on your page:",
					"Choose the spot",
					{ view: "placements", id: one.id },
					"secondary",
				),
			),
		{ type: "header", text: "2. Have an ad to show" },
		...(live
			? [text("Done: an ad is live.")]
			: booked.length > 0
				? [text(`An ad is booked, but it isn’t live: ${booked[0].state}${booked[0].problems.length > 0 ? `. ${booked[0].problems.join(" ")}` : "."}`)]
				: []),
		...(live
			? []
			: spot
				? [
						text(`A test ad shows in “${spot.name}” until midnight. Your readers see it too, so make it when you are ready to look.`),
						{ type: "actions", elements: make } as Block,
					]
				: [text("None of this site’s placements takes a text ad, so make an ad of your own under Creatives and book it.")]),
		{ type: "header", text: "3. See it on your page" },
		...finding(seen, site, live),
		{
			type: "form",
			block_id: `check-${all.version}`,
			fields: [{ type: "text_input", action_id: "page", label: "A page with an ad on it", placeholder: "https://", initial_value: page }],
			submit: { label: seen.checked || seen.asked > 0 ? "Check again" : "Check this page", action_id: "check" },
		},
	];
}

/** The first ad was served, by a real request, and nothing else has been booked yet. */
export function arrived(all: Records): Block[] {
	const site = all.sites.find((one) =>
		all.placements.some((placement) => placement.site_id === one.id && all.flights.some((flight) => flight.placement_id === placement.id && flight.served > 0)),
	);
	if (!site || all.orders.length > 1) return [];
	return [
		banner(
			`Your ad is showing on ${site.domains.length === 1 ? site.domains[0] : site.name}`,
			"A page asked for it, drew it and counted it. Everything works. Next, add your first sponsor, or a package that sponsors can ask for.",
		),
		{ type: "actions", elements: [go("Add a sponsor", { view: "sponsors", id: "new" }, "primary"), go("Add a package", { view: "packages", id: "new" })] },
	];
}
