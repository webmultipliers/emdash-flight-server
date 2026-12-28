/** The screen that tests a request. */

import type { Block, FormField } from "@emdash-cms/blocks/server";

import { type Reason, THANKS } from "../engine.ts";
import { saySteps, STEP_COUNTS, STEP_NAMES } from "../fills.ts";
import { CHANNELS, type ChannelKey } from "../channels.ts";
import type { Mailed, Shut, Tested } from "../inspect.ts";
import { DEVICES, parts, SOURCES } from "../pages.ts";
import { percent } from "../report.ts";
import type { Placement, Records } from "../store.ts";
import { isEmail } from "../positions.ts";
import type { Placed } from "./forms.ts";
import { testingMail } from "./mailing.ts";
import { go, heading as part, named, open, opens, options, sells, type Stood, table } from "./shared.ts";

/** Why a flight didn't win a request. */
export const WHY: Record<Reason | Shut, string> = {
	"site-off": "Its site is turned off, so every page is refused",
	"email-off": "Its email is turned off",
	"placement-off": "Its placement is turned off",
	waits: "The website asks for no ad until the reader says yes",
	in: "Can show",
	invalid: "Has a problem",
	"not-started": "Its first day is still to come",
	ended: "Its last day has passed",
	goal: "It has served its goal",
	pace: "It has served today’s part of its goal",
	except: "It is never shown on this page",
	page: "It is for other pages or targeting",
	words: "The page doesn’t have the words it is for",
	device: "It is for other devices",
	country: "It is for other countries",
	place: "It is for other regions or cities, or the reader’s isn’t known",
	language: "It is for pages in other languages",
	source: "It is for readers who came from somewhere else",
	data: "It is only for readers who ask for less data, or never for them",
	hours: "It is for other days or hours, or the reader’s time isn’t known",
	size: "There is no room for its size",
	alone: "Another sponsor is on the page, and one of the two has the whole page",
	rival: "A competitor’s ad is on the page: they have a category in common",
	consent: "The reader didn’t let another company in whose code it has",
	hidden: "The reader asked their browser not to show this sponsor",
	full: "Sponsors with a share of voice have all of this traffic",
	house: "It fills what nobody bought, and sponsors have all of this",
	step: "Something before it, in what its placement shows when nothing is sold, has this",
	unused: "Its placement doesn’t show this when nothing is sold",
	smaller: "A wider ad of the same order fits",
	shown: "The page already shows its creative",
};

/** What each step of the placement would do with this request. The first that has something shows. */
function unsold(tested: Tested, all: Records): Block {
	const chance = (step: string) =>
		step === THANKS
			? tested.thanks.chance
			: tested.flights.filter((one) => all.flights.find((each) => each.id === one.id)?.tier === step).reduce((sum, one) => sum + one.chance, 0);
	return table(
		[
			{ key: "step", label: "Step" },
			{ key: "result", label: "Result", format: "badge" },
			{ key: "why", label: "Why" },
			{ key: "counted", label: "How it is counted", long: true },
		],
		tested.steps.map((step, at) => {
			const part = chance(step);
			const before = tested.steps.slice(0, at).some((one) => chance(one) > 0);
			const held = tested.flights.some((one) => one.reason === "consent" && all.flights.find((each) => each.id === one.id)?.tier === step);
			const empty = tested.shut
				? WHY[tested.shut]
				: held
					? "The reader didn’t let the company in"
					: step === THANKS
						? "No sponsor you name to readers has an ad here now"
						: "None of its ads fits this request";
			// A step that has something and shows nothing was kept out by what was sold.
			const has =
				step === THANKS
					? tested.thanks.names.length > 0
					: tested.flights.some((one) => (one.reason === "house" || one.reason === "step") && all.flights.find((each) => each.id === one.id)?.tier === step);
			return {
				step: `${at + 1}. ${STEP_NAMES[step]}`,
				result: part > 0 ? (part === 1 ? "Shows" : `Shows ${percent(part, 1)} of the time`) : "Out",
				why:
					part > 0
						? step === THANKS
							? `Names ${tested.thanks.names.join(", ")}`
							: "The first step that has something"
						: !has
							? empty
							: before
								? "A step before it has something"
								: "Sponsors have all of this",
				counted: STEP_COUNTS[step],
			};
		}),
		"",
	);
}

/** Ask as a page would, and see what each flight answered. */
export function testing(all: Records, stood: Stood[], tested: Tested | null | undefined, mailed?: Mailed | null, first?: ChannelKey): Block[] {
	const title: Block = { type: "header", text: "Test ads" };
	if (!mailed) return [title, ...testingWeb(all, stood, tested)];
	const emails = testingMail(all, stood, mailed);
	if (!tested) return [title, ...emails];
	const panels = [
		{ label: CHANNELS.web.name, blocks: testingWeb(all, stood, tested) },
		{ label: CHANNELS.email.name, blocks: emails },
	];
	return [title, { type: "tab", block_id: "tests", panels, ...(first === "email" && { default_tab: 1 }) } as Block];
}

function testingWeb(all: Records, stood: Stood[], tested: Tested | null | undefined): Block[] {
	if (!tested)
		return [
			{
				type: "section",
				text: "Add a placement first.",
				accessory: go("Add a placement", { view: all.sites.length > 0 ? "placements" : "sites", id: "new" }, "primary"),
			},
		];
	const name = named(all);
	const { sent } = tested;
	// Most tests ask about a page and a device. The rest is one line until it is wanted, and says what is set.
	const rest = { group: "The reader and the slot", folds: true };
	const text = (id: string, label: string, value: string, placeholder: string): Placed => ({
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
		{ type: "context", text: "Ask for an ad as a page would, and see why each flight wins or loses. Nothing is counted." },
		{
			type: "form",
			block_id: `test-${JSON.stringify([tested.placement, tested.page, tested.targeting, tested.device, tested.country, tested.region, tested.city, tested.clock, tested.language, tested.source, tested.less, tested.width, tested.consent, tested.beside])}`,
			fields: [
				{
					type: "select",
					action_id: "placement",
					label: "Placement",
					options: all.placements.filter((one) => !isEmail(one.position)).map((one) => ({ value: String(one.id), label: name.placement(one) })),
					initial_value: String(tested.placement),
				},
				text("page", "Page, by its address", tested.page, "/blog/a-post"),
				{ type: "select", action_id: "device", label: "Device", options: options(DEVICES), initial_value: tested.device },
				...[
					text("targeting", "Its topics, other targeting and words from the site’s list", tested.targeting, "topic:cooking word:sourdough"),
					text("country", "Country the reader is in, as two letters (empty is not known)", tested.country, "US"),
					...tested.uses.map(
						(one): FormField =>
							({
								region: text("region", "Region the reader is in, by its name or code (empty is not known)", tested.region, "Texas"),
								city: text("city", "City the reader is in (empty is not known)", tested.city, "Austin"),
								clock: text("clock", "Hour where the reader is, from 0 to 23 (empty is not known)", tested.clock, "8"),
								language: text("language", "Language of the page, by its letters (empty is not said)", tested.language, "nl"),
								source: {
									type: "select",
									action_id: "source",
									label: "Where the reader came from",
									options: options({ "": "Not known", ...SOURCES }),
									initial_value: tested.source,
								} as FormField,
								less: { type: "toggle", action_id: "less", label: "Their browser asks for less data", initial_value: tested.less } as FormField,
							})[one],
					),
					{ type: "number_input", action_id: "width", label: "Width of the slot, in pixels", min: 0, initial_value: tested.width },
					...(tested.asks
						? [
								{
									type: "select",
									action_id: "consent",
									label: "What the reader said about other companies’ code",
									options: [
										{ value: "any", label: "Yes to everyone" },
										...tested.companies.map((one) => ({ value: String(one), label: `Yes to company ${one} only` })),
										{ value: "no", label: "No, or nothing yet" },
										{ value: "none", label: "Nobody asked: the page has no consent tool" },
										{ value: "gpc", label: "Their browser sends Global Privacy Control" },
									],
									initial_value: tested.consent,
								} as FormField,
							]
						: []),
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
				].map((one) => ({ ...one, ...rest }) as Placed),
			],
			submit: { label: "Test", action_id: "test" },
		},
		{
			type: "fields",
			fields: [
				{ label: "Targeting sent", value: sent.keys.join(", ") || "None: this page isn’t on the site’s list" },
				{ label: "Sizes sent", value: sent.sizes.join(", ") || "None" },
				{ label: "When nothing is sold", value: saySteps(all.placements.find((one) => one.id === tested.placement) as Placement) },
			],
		},
		table(
			[
				opens("Flight"),
				{ key: "result", label: "Result", format: "badge" },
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
					creative:
						ads.length > 1 ? ads.map((one) => `${said(one.creative)} (${percent(one.part, 1)})`).join(", ") : said(ads[0]?.creative ?? flight.creative_id),
					tier: sells(flight),
					why: state || WHY[reason as Reason | Shut],
				};
			}),
			tested.thanks.chance > 0 ? "No flight is booked in this placement." : "No flight is booked in this placement, so it stays empty.",
		),
		...(tested.steps.length > 0 && tested.steps.join() !== "house" ? [part("When nothing is sold"), unsold(tested, all)] : []),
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
