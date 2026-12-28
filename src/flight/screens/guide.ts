/** The way from an empty server to a first ad that a reader has seen, and on to a page that sells the next one, for any website. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Checked } from "../check.ts";
import { parts } from "../pages.ts";
import type { Place } from "../screens.ts";
import { homeOf, websOf } from "../sites.ts";
import type { Placement, Records } from "../store.ts";
import { isOpen } from "../advertise.ts";
import { soldOn } from "../reach.ts";
import { packageProblems } from "../requests.ts";
import { offerBlocks } from "./advertise.ts";
import { implementation } from "./records.ts";
import { sponsorAddress } from "./requests.ts";
import { go, heading, type Stood } from "./shared.ts";
import { isMarked } from "../positions.ts";

/** What a site's pages asked for so far, and a page that was looked at. */
export interface Guide {
	asked: number;
	filled: number;
	checked?: Checked;
}

/** Whether the first ad is still to come. */
export const guiding = (all: Records): boolean => all.has.served === 0;

/** The site the guide is about: the first one with a placement. */
export const guided = (all: Records): Records["sites"][number] | undefined =>
	websOf(all.sites).find((site) => all.placements.some((one) => one.site_id === site.id)) ?? websOf(all.sites)[0];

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

/** The same where ads only go in emails, or before anything was added. */
function mailed(all: Records, step: (words: string, label: string, place: Place) => Block[]): Block[] {
	const [email] = all.emails;
	const spot = all.placements.find((one) => one.site_id === email?.id);
	const back = { back: "overview" };
	if (!email)
		return [
			...step("Start with the website that will show ads. It can be made with anything: all it needs is one script.", "Add a site", {
				view: "sites",
				id: "new",
				given: back,
			}),
			text("Do your ads only go in emails you send? Then no website is needed."),
			{ type: "actions", elements: [go("Add an email", { view: "emails", id: "new", given: back }, "secondary")] },
		];
	if (!spot)
		return step(`Next, choose a place for an ad in ${email.name}, such as under the first story.`, "Add a placement", {
			view: "placements",
			id: "new",
			given: { site_id: String(email.id), ...back },
		});
	return step(`Paste the code of “${spot.name}” in ${email.name}, and book an ad for it. This goes once a picture was loaded.`, "Get the code", {
		view: "placements",
		id: spot.id,
		tab: "In your email",
	});
}

/** The steps, one screen: the script, an ad to test with, and whether it shows. */
export function guide(all: Records, stood: Stood[], server: string, seen: Guide, given: Record<string, string>): Block[] {
	const site = guided(all);
	const step = (words: string, label: string, place: Place, style: "primary" | "secondary" = "primary"): Block[] => [
		text(words),
		{ type: "actions", elements: [go(label, place, style)] },
	];
	if (!site) return mailed(all, step);
	const its = all.placements.filter((one) => one.site_id === site.id);
	if (its.length === 0)
		return step(`Next, choose a place for ads on ${site.name}, such as a sidebar or the space under a headline.`, "Add a placement", {
			view: "placements",
			id: "new",
			given: { site_id: String(site.id), back: "overview" },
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
			.filter((one) => one.enabled && isMarked(one))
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

/** The site that shows ads already: the first one whose ad was served, or that the guide was about. */
const working = (all: Records): Records["sites"][number] | undefined =>
	all.sites.find((one) =>
		all.placements.some((placement) => placement.site_id === one.id && all.flights.some((flight) => flight.placement_id === placement.id && flight.served > 0)),
	) ?? guided(all);

/** Whether the steps to a first sale still matter: an ad was served, and nobody was booked or asked to be. */
export const starting = (all: Records): boolean => !guiding(all) && !all.has.sold && Boolean(working(all)?.enabled);

const link = (label: string, url: string): ActionElement => ({ type: "link", label, target: { kind: "external", url }, appearance: "secondary" });
/** What nobody needs for a first sale, once at the end. */
const LATER = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs";

/** From here on addresses go out to sponsors, so this is when a domain of one's own is worth a thought. */
const ownDomain = (server: string): Block[] =>
	new URL(server).hostname.endsWith(".workers.dev")
		? [
				{ type: "context", text: "Sponsors will see this server’s address, which ends in workers.dev. It can have one of yours, now or later." } as Block,
				{ type: "actions", elements: [link("Use my own domain", `${LATER}/own-domain.md`)] } as Block,
			]
		: [];

/** From the first ad that was served to a page where sponsors can buy one: a package, the page, and its link. */
export function sell(all: Records, stood: Stood[], server: string, today: string): Block[] {
	const site = working(all);
	if (!site || !starting(all)) return [];
	const its = all.placements.filter((one) => one.site_id === site.id && one.enabled);
	const spot = its.find((one) => all.flights.some((flight) => flight.placement_id === one.id && flight.served > 0)) ?? its[0];
	const packages = soldOn(all, site.id);
	const ready = isOpen({ ...site, selling: true }, all, today);
	const open = isOpen(site, all, today);
	const wrong = packages.find((one) => !one.enabled || packageProblems(one, all.placements, today, all.sites).length > 0);
	const address = sponsorAddress(site, server);
	const title: Block[] =
		packages.length === 0
			? [
					banner(
						`Your ad is showing on ${site.domains.length === 1 ? site.domains[0] : site.name}`,
						"A page asked for it, drew it and counted it. Everything works. Next comes a page where sponsors ask for one, in three steps.",
					),
				]
			: [text(open ? `Sponsors can ask for an ad on ${site.name} now.` : `Next, get ${site.name} ready for its first sponsor.`)];
	return [
		...title,
		heading("1. Make a package"),
		...(ready
			? [text(`Done: ${packages.length === 1 ? `“${packages[0].name}” is ready to sell.` : "you have packages to sell."}`)]
			: wrong
				? [
						text(
							`Sponsors can’t buy “${wrong.name}” yet. ${wrong.enabled ? packageProblems(wrong, all.placements, today, all.sites).join(" ") : "It is off."}`,
						),
						{ type: "actions", elements: [go("Open the package", { view: "packages", id: wrong.id }, "primary")] } as Block,
					]
				: [
						text(
							"It says what a sponsor gets, for how many days and at what price. You choose the price. This server can suggest one later, after 30 days of visits.",
						),
						{
							type: "actions",
							elements: [
								go("Make a package", { view: "packages", id: "new", given: { back: "overview", ...(spot && { placements: String(spot.id) }) } }, "primary"),
							],
						} as Block,
					]),
		heading("2. Open your page for sponsors"),
		...(open
			? [text("Done: it is open.")]
			: [
					text(
						`Anyone can then see your packages, their prices and which days are free, on that page and in the media kit at ${server}/. Sponsors can send you requests. No ad of theirs shows until you say so.`,
					),
					...(ready
						? [
								...ownDomain(server),
								{ type: "actions", elements: [{ type: "button", action_id: "open-page", label: "Open the page", value: site.id, style: "primary" }] } as Block,
							]
						: [{ type: "context", text: "It opens once there is a package on it." } as Block]),
				]),
		heading("3. Share it"),
		...(open
			? [
					text("Link to it from your website, or send it to someone who may want to sponsor you:"),
					{ type: "code", language: "jsonc", code: address } as Block,
					{
						type: "actions",
						elements: [
							link("See it as a sponsor does", address),
							link("See the media kit", site.address ? `${homeOf(site, server)}/` : `${server}/?site=${site.key}`),
						],
					} as Block,
					...(spot ? offerBlocks(spot, all, stood, server, today, "overview") : []),
					{ type: "context", text: "You can sell now. These make it better, and none of them has to be done first:" } as Block,
					{
						type: "actions",
						elements: [
							go("Your logo and color", { view: "sites", id: site.id, tab: "Settings" }),
							go("Get paid with Stripe", { view: "connections" }),
							link("Emails", `${LATER}/emails.md`),
							link("Prices that change", `${LATER}/selling.md#prices-that-depend-on-the-days`),
						],
					} as Block,
				]
			: [{ type: "context", text: "Its address will be here to copy." } as Block]),
		steps(false),
	];
}

/** The way to hide the steps, or to have them back. */
export const steps = (hidden: boolean): Block => ({
	type: "actions",
	elements: [
		{ type: "button", action_id: hidden ? "steps-show" : "steps-hide", label: hidden ? "Show the first steps" : "Hide these steps", style: "secondary" },
	],
});
