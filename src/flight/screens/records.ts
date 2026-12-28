/** The screens every kind of record has: its list, one record with what belongs to it, and a new one. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Own } from "../shelf.ts";
import { NEWEST, onPage, PAGE } from "../load.ts";
import { type Answer, NAMES, saidOf, sentTogether, wordsOf } from "../approvals.ts";
import { NOTES, noting } from "./activity.ts";
import { figuring } from "./figures.ts";
import { noticing } from "./political.ts";
import { gapsIn } from "../political.ts";
import { showing } from "./showcase.ts";
import { cameHere, telling } from "./outcomes.ts";
import { type Act, tellActs } from "../acts.ts";
import { asRead, insideOf, turnsOf } from "../days.ts";
import { story, talkedOn } from "../talk.ts";
import { amending } from "./amending.ts";
import { lining } from "./prices.ts";
import { VERSIONS_PAGE } from "../versions.ts";
import { megabytes } from "../film.ts";
import { MOST_FILM } from "../limits.ts";
import { sayCompanies, TAG_WORDS } from "../consent.ts";
import { type Code, codeNotes, outside } from "../html.ts";
import { adsOf, holds, MOST_ADS, MOST_TURNS, split } from "../ads.ts";
import { auditOf, audits } from "./audit.ts";
import { creativeProblems, picturesOf, wordsIn } from "../creative.ts";
import { deadIn, isStopped, notesOn } from "../found.ts";
import type { Clicked } from "../clicks.ts";
import { fitsOn } from "../credits.ts";
import { LINK_KINDS, linkAddress, type LinkKind, type Links } from "../links.ts";
import { fromUnits, KINDS, lapsed, MOST_PARTS, owing, type Part, priceIn, renewed, renewsUntil, schedule, TIER_NAMES } from "../orders.ts";
import { pricedLines } from "../prices.ts";
import { disputesOf, renewsOn } from "../billing.ts";
import { homeOf, offerProblems, type Site, stoppedWord, sellerOf, websOf } from "../sites.ts";
import { isWaiting, lacking, type Need, needsOf, timeLeft } from "../needs.ts";
import { isPayableHere } from "../pay.ts";
import { paymentPage } from "../stripe.ts";
import { PICK_FRAGMENT, PICK_MINUTES } from "../pick.ts";
import { FRAGMENT, PREVIEW_DAYS } from "../preview.ts";
import { suggested } from "../pricing.ts";
import { type Beside, compared, period, sayShare } from "../past.ts";
import { parts } from "../pages.ts";
import { ENOUGH, inAll, sayPart } from "../traffic.ts";
import { isTopic } from "../topics.ts";
import { CHANNELS, type ChannelKey, channels } from "../channels.ts";
import { type AdDid, percent, rates, sayMail } from "../report.ts";
import { REPORTED_DAYS, sayReported } from "../reports.ts";
import type { Joining } from "../network.ts";
import { soldOn } from "../reach.ts";
import { packageProblems } from "../requests.ts";
import type { Details } from "../screens.ts";
import {
	RUNNING,
	type Contact,
	contactsOf,
	type Code as Discount,
	type Creative,
	type Flight,
	LATELY,
	type Lately,
	linkOf,
	type Mention,
	isArchivable,
	ONE,
	type Order,
	type Package,
	type Placement,
	type Prospect,
	type Records,
	sayLately,
	type Sponsor,
	type Table,
	siteOf,
	homeFor,
} from "../store.ts";
import { ROLES } from "../sending.ts";
import { accountTable } from "./accounts.ts";
import { agreeing } from "./agreements.ts";
import { crediting, makingUp, using } from "./credits.ts";
import { sayWorn } from "../worn.ts";
import { fields, ruleFields } from "./forms.ts";
import { letterTable } from "./letters.ts";
import { linking, mentionTable } from "./mentions.ts";
import { invoicing } from "./invoices.ts";
import { proposing } from "./proposals.ts";
import { stepsOf, THANKS } from "../engine.ts";
import { STEP_COUNTS, STEP_NAMES } from "../fills.ts";
import { offerBlocks } from "./advertise.ts";
import { namedAddress, requestTable, sponsorAddress } from "./requests.ts";
import { addDays, brief } from "../time.ts";
import type { Today } from "../today.ts";
import { asTemplate, starting } from "./templates.ts";
import {
	byWhom,
	besideWhole,
	chart,
	counts,
	didStats,
	doubled,
	go,
	heading,
	looking,
	money,
	named,
	NUMBERS,
	RATED,
	open,
	opens,
	stats,
	type Stood,
	table,
	total,
	typed,
	where,
	extra,
	listing,
	without,
	yours,
	yoursIn,
} from "./shared.ts";
import { codeState, codeTable, creativeTable, flightTable, orderTable, owedSums, packageTable, placementTable, prospectTable } from "./tables.ts";
import { pitching } from "./prospects.ts";
import { isEmail, isMarked, placeOf, whereTo } from "../positions.ts";
import { NOT_YET, SERVICES, tagOf } from "../mail.ts";
import { scriptTag, slotTag } from "../snippet.ts";

/** The most days that are listed openly below their chart. */
const MOST_DAYS = 7;

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** What each kind of record needs before one can be made. */
const NEEDS: Partial<Record<Table, Table[]>> = {
	placements: ["sites"],
	packages: ["placements"],
	creatives: ["sponsors"],
	orders: ["sponsors"],
	flights: ["orders", "creatives", "placements"],
	codes: ["sites"],
	prospects: ["sites"],
	mentions: ["orders"],
};

const an = (table: Table): string => `${/^[aeiou]/.test(ONE[table]) ? "an" : "a"} ${ONE[table]}`;

/** What adds a placement: on a website or in an email, where there are both. */
function spotting(all: Records): ActionElement[] {
	const isMail = all.part?.show === "email";
	const webs = websOf(all.sites).length > 0;
	const [web, email] = [
		go(all.emails.length > 0 ? "Add one on a website" : "Add a placement", { view: "placements", id: "new" }, isMail ? "secondary" : "primary"),
		go(
			webs ? "Add one in an email" : "Add a placement",
			{ view: "placements", id: "new", given: { channel: "email" } },
			isMail || !webs ? "primary" : "secondary",
		),
	];
	return [...(webs ? [web] : []), ...(all.emails.length > 0 ? [email] : [])];
}

export function list(
	view: Table,
	all: Records,
	stood: Stood[],
	server: string,
	today: Today,
	did: Map<number, Lately>,
	clicked?: Map<number, Clicked>,
	each: Map<number, AdDid> = new Map(),
): Block[] {
	const needs = NEEDS[view] ?? [];
	const missing = needs.find((one) => (one === "sponsors" || one === "orders" || one === "creatives" ? all.has[one] : all[one].length) === 0);
	const title: Block = { type: "header", text: view === "codes" ? "Discounts" : capital(view) };
	const add: Block = missing
		? { type: "section", text: `Add ${an(missing)} first.`, accessory: go(`Add ${an(missing)}`, { view: missing, id: "new" }, "primary") }
		: {
				type: "actions",
				elements: [
					...(view === "placements" ? spotting(all) : [go(`Add ${an(view)}`, { view, id: "new" }, "primary")]),
					...(view === "creatives" ? [library(server)] : []),
				],
			};
	const its = listing(all);
	const rows = {
		orders: () => orderTable(onPage(all.orders, all.part), all, today, its),
		flights: () => flightTable(onPage(stood, all.part), all, "No flights yet.", today, true, its),
		creatives: () => creativeTable(onPage(all.creatives, all.part), all, each, its),
		placements: () => placementTable(onPage(all.placements, all.part), all, did, its),
		packages: () => packageTable(onPage(all.packages, all.part), all, today, its),
		codes: () => codeTable(onPage(all.codes, all.part), all, today, its),
		prospects: () => prospectTable(onPage(all.prospects, all.part), all, today, its),
		mentions: () => mentionTable(onPage(all.mentions, all.part), all, today, clicked, its),
		sponsors: () =>
			table(
				[
					opens("Sponsor"),
					{ key: "website", label: "Website" },
					{ key: "orders", label: "Orders", format: "number" },
					{ key: "creatives", label: "Creatives", format: "number" },
					...NUMBERS,
					...extra(RATED.filter((one) => one.key.endsWith("_rate"))),
					...yours(onPage(all.sponsors, all.part)),
				],
				onPage(all.sponsors, all.part).map((one) => {
					const orders = all.orders.filter((order) => order.sponsor_id === one.id);
					const flights = all.flights.filter((flight) => orders.some((order) => order.id === flight.order_id));
					return {
						open: open("sponsors", one.id, one.name),
						website: one.website,
						orders: orders.length,
						creatives: all.creatives.filter((creative) => creative.sponsor_id === one.id).length,
						...counts(total(flights, all)),
						...yoursIn(one),
					};
				}),
				"No sponsors yet.",
				"sponsors",
				its,
			),
		sites: () =>
			table(
				[
					opens("Site"),
					{ key: "domains", label: "Domains" },
					{ key: "state", label: "Status", format: "badge" },
					{ key: "placements", label: "Placements", format: "number" },
				],
				onPage(all.sites, all.part).map((one) => ({
					open: open("sites", one.id, one.name),
					domains: one.domains.join(", "),
					state: one.enabled ? "On" : "Off",
					placements: all.placements.filter((placement) => placement.site_id === one.id).length,
				})),
				"No sites yet.",
				"sites",
				its,
			),
		emails: () =>
			table(
				[
					opens("Email"),
					{ key: "state", label: "Status", format: "badge" },
					{ key: "with", label: "Sold with" },
					{ key: "placements", label: "Placements", format: "number" },
					{ key: "loads", label: `Loads, ${LATELY} days`, format: "number" },
					{ key: "clicks", label: `Clicks, ${LATELY} days`, format: "number" },
				],
				onPage(all.emails, all.part).map((one) => {
					const spots = all.placements.filter((placement) => placement.site_id === one.id);
					const sum = (what: "served" | "clicks") => spots.reduce((so, spot) => so + (did.get(spot.id)?.[what] ?? 0), 0);
					return {
						open: open("emails", one.id, one.name),
						state: one.enabled ? "On" : "Off",
						with: one.sold_with ? (all.sites.find((site) => site.id === one.sold_with)?.name ?? "") : "Nothing",
						placements: spots.length,
						loads: sum("served"),
						clicks: sum("clicks"),
					};
				}),
				"No emails yet. Add one for each kind of email you send, such as a weekly digest or a welcome email.",
				"emails",
				its,
			),
	}[view]();
	const show = all.part?.show;
	return [
		title,
		add,
		...(show === "archived" ? [{ type: "context", text: "Archived. They stay in the reports." } as Block] : []),
		...(view === "orders" && show === "owed" ? [owedSums(all, today)] : []),
		rows,
		...(view === "orders" && !show && (all.part?.total ?? 0) > PAGE ? [putAway] : []),
	];
}

/** Archive what is long over, in one go. */
const putAway: Block = {
	type: "actions",
	elements: [
		{
			type: "button",
			action_id: "archive-old",
			label: "Archive what ended over a year ago",
			style: "secondary",
			confirm: {
				title: "Archive the old orders?",
				text: "Every order that ended over a year ago with nothing left to pay leaves this list, with the creatives that only those used. They stay in the reports, and each can be brought back.",
				confirm: "Archive them",
				deny: "Cancel",
			},
		},
	],
};

/** The page that takes an HTML ad's files and shows the ad. */
export const HTML_PAGE = "/_emdash/admin/flight-html";

/** One press that takes other companies' tags out of every placement. It is there while one shows them. */
const tagsOff = (all: Records): Block[] =>
	all.placements.some((one) => stepsOf(one).includes("network"))
		? [
				{
					type: "actions",
					elements: [
						{
							type: "button",
							action_id: "tags-off",
							label: "Turn off other companies’ tags everywhere",
							value: "",
							style: "danger",
							confirm: {
								title: "Turn them off everywhere?",
								text: "Every placement stops showing another company’s tag at once, and goes on with its other steps. To bring one back, choose it in its placement again.",
								confirm: "Turn them off",
								deny: "Cancel",
								style: "danger",
							},
						},
					],
				},
			]
		: [];

/** The vendor list of the IAB's consent framework, where companies have their numbers. */
const VENDORS = "https://iabeurope.eu/vendor-list-tcf/";

/** What an HTML ad is made of, and the way to its files. */
function made(creative: Creative, code: Code | undefined, server: string): Block[] {
	const files = code ? (JSON.parse(code.files) as [string, number][]) : [];
	const hosts = code ? outside(code.html) : [];
	return [
		{
			type: "section",
			text: code
				? `Its page${
						files.length > 0
							? ` and ${files.length === 1 ? "a file" : `${files.length} files`}: ${files
									.slice(0, 12)
									.map(([name]) => name)
									.join(", ")}${files.length > 12 ? " and more" : ""}`
							: ", without files"
					}. It runs in a frame of its own, apart from the website’s page.`
				: "Write its HTML below, or upload the zip file or the HTML page an ad tool made.",
			accessory: {
				type: "link",
				label: code ? "See it, or upload another" : "Upload its files",
				appearance: code ? "secondary" : "primary",
				target: { kind: "external", url: `${server}${HTML_PAGE}?creative=${creative.id}` },
			},
		},
		...(hosts.length > 0
			? [
					{
						type: "section",
						text: `The companies a reader has to allow for it, where the site or the placement waits for that: ${sayCompanies(hosts, creative.companies).join(", ")}. Say below what is missing. A script can bring more companies than its own, so ask whoever made the ad.`,
						accessory: { type: "link", label: "Look up a number", appearance: "secondary", target: { kind: "external", url: VENDORS } },
					} as Block,
				]
			: []),
	];
}

/** What the films in a placement weigh, for the readers who play one. */
function weight(placement: Placement, all: Records): Block[] {
	const ads = all.creatives.filter((ad) => ad.film && all.flights.some((one) => one.placement_id === placement.id && holds(one, ad.id)));
	const most = Math.max(0, ...ads.map((ad) => Number(ad.film_size) || 0));
	if (!parts(placement.formats).some((one) => one === "video" || one === "audio")) return [];
	const when = placement.autoplay ? "for nearly every showing, because videos begin by themselves here" : "for each reader who presses play";
	const what =
		most > 0 ? `The largest film or recording booked here is ${megabytes(most)}, loaded` : `A film or a recording can be up to ${megabytes(MOST_FILM)}, loaded`;
	return [{ type: "context", text: `${what} ${when}. Nobody loads one that isn’t played.` }];
}

/** Where pictures are uploaded, before a creative can use them. */
export const library = (server: string): ActionElement => ({
	type: "link",
	label: "Upload a file",
	appearance: "secondary",
	target: { kind: "external", url: `${server}/_emdash/admin/media` },
});

/** What an order's flat price came to so far. */
function earning(order: Order, all: Records, day: string): Block[] {
	const come = rates(order, day, all);
	if (!come) return [];
	const price = (units: number | null) => (units === null ? "Nothing yet" : priceIn(units, order.currency));
	return [
		heading("Effective rates so far"),
		{
			type: "fields",
			fields: [
				{ label: "Per day", value: price(come.day) },
				...Object.entries(come.on).flatMap(([key, its]) => {
					const { name, sees, thousand } = CHANNELS[key as ChannelKey];
					const on = (label: string) => (Object.keys(come.on).length > 1 ? `${name}: ${label.toLowerCase()}` : label);
					return [
						{ label: on(thousand), value: price(its.served) },
						...(sees ? [{ label: on("Per 1,000 seen"), value: price(its.seen) }] : []),
						{ label: on("Per click"), value: price(its.click) },
					];
				}),
			],
		},
		{
			type: "context",
			text: `${order.kind === "comp" ? "What it would have cost" : pricedLines(order, all) ? "The price of its flights" : "Its price"} is spread evenly over ${pricedLines(order, all) ? "their" : "its"} days: ${price(come.earned)} so far.${come.mixed ? " It is on websites and in emails for one price, so nobody can say what each costs. Give its flights prices of their own to see that." : ""} Only you see this.`,
		},
	];
}

/** The parts an order is paid in, and which are there. */
const partTable = (parts: Part[], currency: string, day: string): Block =>
	table(
		[
			{ key: "day", label: "Due" },
			{ key: "amount", label: "Amount", format: "number" },
			{ key: "state", label: "Payment", format: "badge" },
			{ key: "owed", label: "Still owed", format: "number" },
		],
		parts.map((one) => ({
			day: brief(one.day),
			amount: priceIn(one.amount, currency),
			state: one.owed === 0 ? "Paid" : one.day < day ? "Overdue" : one.owed < one.amount ? "Part paid" : "Unpaid",
			owed: one.owed > 0 ? priceIn(one.owed, currency) : "",
			by: { day: one.day, amount: one.amount, owed: one.owed },
		})),
		"No parts.",
	);

/** The form that splits an order's price into parts. */
function splitting(order: Order, version: number, given: Record<string, string>, day: string): Block[] {
	const action = `split:orders:${order.id}`;
	const { owed } = owing(order, day);
	if (!order.amount || owed === 0) return [];
	const again = typed(given, action, "first") !== null;
	return [
		{
			type: "accordion",
			label: "Take it in parts",
			block_id: `split-${order.id}-${version}-open`,
			default_open: again,
			blocks: [
				{
					type: "form",
					block_id: `split-${order.id}-${version}`,
					fields: [
						{ type: "date_input", action_id: "first", label: "First part due", initial_value: typed(given, action, "first") ?? (order.due || day) },
						{
							type: "number_input",
							action_id: "many",
							label: "Parts: how many, a month apart",
							min: 2,
							max: MOST_PARTS,
							initial_value: Number(typed(given, action, "many") ?? 2),
						},
						{
							type: "number_input",
							action_id: "percent",
							label: "Deposit: the first part in percent of the price (0 makes all parts alike)",
							min: 0,
							max: 99,
							initial_value: Number(typed(given, action, "percent") ?? 0),
						},
					],
					submit: { label: "Split the price", action_id: action },
				},
				{ type: "context", text: "You can change each day and amount afterwards, on the order’s form under Payment." },
			],
		} as Block,
	];
}

/** What came in for an order, and the form to record more. */
function paying(
	order: Order,
	{ payments: recorded = [], attempts = [], stripe, credits = [] }: Pick<Details, "payments" | "attempts" | "stripe" | "credits">,
	all: Records,
	given: Record<string, string>,
	day: string,
): Block[] {
	if (order.kind !== "paid") return [];
	const { state, owed, over, now: next, due } = owing(order, day);
	const parts = schedule(order);
	const said = (units: number) => priceIn(units, order.currency);
	const action = `payment:orders:${order.id}`;
	const again = [action, `split:orders:${order.id}`, `credit-use:orders:${order.id}`].some(
		(one) => typed(given, one, one.startsWith("split") ? "first" : "amount") !== null,
	);
	const sent = attempts.find((one) => one.status === "sent");
	const failed = attempts[0]?.status === "failed" ? attempts[0] : undefined;
	const disputes = recorded.flatMap((one) => [...disputesOf(one.disputed).values()]);
	const dispute = ["open", "lost"].find((one) => disputes.includes(one));
	// Where the sponsor pays, or why they can't.
	const where = !stripe
		? "Sponsors can pay from their private page once Stripe is connected, under Integrations."
		: order.pay_url
			? "The sponsor’s page shows this order’s own payment link, so they don’t pay with Stripe. Take the link away to use Stripe."
			: owed === 0
				? ""
				: lapsed(order, day)
					? "The hold on its days ended, so the sponsor can’t pay it now."
					: isPayableHere(order, day)
						? `The sponsor can pay ${said(next)} from their private page, with Stripe${stripe.live ? "" : "’s test cards"}.`
						: `Stripe can’t take ${said(next)}. Round the amount.`;
	return [
		...(sent
			? [
					{
						type: "banner",
						title: `${said(sent.amount)} is on its way`,
						description: "The sponsor paid from their bank through Stripe. It can take some days to arrive.",
					} as Block,
				]
			: []),
		...(failed && owed > 0
			? [
					{
						type: "banner",
						variant: "error",
						title: "The last payment through Stripe didn’t work",
						description: failed.error || "The bank didn’t send it. The sponsor’s page asks for it again.",
					} as Block,
				]
			: []),
		...(dispute
			? [
					{
						type: "banner",
						variant: "error",
						title: dispute === "lost" ? "A dispute about its payment was lost" : "Its payment is disputed at the sponsor’s bank",
						description:
							dispute === "lost"
								? "The bank gave the money back. The ad goes on until you pause the order."
								: "Answer it in Stripe before its deadline. The ad goes on until you pause the order.",
					} as Block,
				]
			: []),
		...(over > 0
			? [
					{
						type: "banner",
						title: `${said(over)} more came in than its price`,
						description: "Give it back and record that here as a refund, or give the sponsor credit for it.",
					} as Block,
				]
			: []),
		{
			type: "accordion",
			label: `Payments: ${state.toLowerCase()}${owed > 0 && order.amount !== null ? `, ${said(owed)} to come` : ""}${parts.length > 1 && due ? `, the next ${said(next)} ${due < day ? "was due" : "due"} ${brief(due)}` : ""}${fitsOn(order, credits, day) > 0 ? ", and there is credit to use" : ""}`,
			block_id: `payments-${order.id}-${all.version}`,
			default_open: recorded.length > 0 || order.credited > 0 || parts.length > 1 || again,
			blocks: [
				...(parts.length > 1 ? [partTable(parts, order.currency, day)] : splitting(order, all.version, given, day)),
				...using(order, credits, all.version, given, day),
				...recorded.map(
					(one): Block => ({
						type: "section",
						text: `${brief(one.day)}: ${one.amount < 0 ? `${said(-one.amount)} given back` : `${said(one.amount)} paid`}${one.reference ? ` (${one.reference})` : ""}${one.source ? `, through Stripe${one.source === "stripe" ? "" : " as a test"}` : ""}${one.apart ? ". It is for a change that isn’t made, so it doesn’t count for this order" : ""}`,
						accessory:
							one.source === "stripe"
								? {
										type: "link",
										label: "Open Stripe",
										appearance: "secondary",
										target: {
											kind: "external",
											url: one.external.startsWith("pi_") ? paymentPage(one.external, true) : "https://dashboard.stripe.com/payments",
										},
									}
								: {
										type: "button",
										action_id: "payment-off",
										label: "Remove",
										value: { id: order.id, payment: one.id },
										style: "danger",
										confirm: {
											title: "Remove this payment?",
											text: "Do this only when it was recorded by mistake.",
											confirm: "Remove",
											deny: "Cancel",
											style: "danger",
										},
									},
					}),
				),
				{
					type: "form",
					block_id: `payment-${order.id}-${all.version}`,
					fields: [
						{
							type: "text_input",
							action_id: "amount",
							label: `Amount, in ${order.currency}`,
							initial_value: typed(given, action, "amount") ?? (next > 0 ? fromUnits(next, order.currency) : ""),
						},
						{ type: "date_input", action_id: "day", label: "Day", initial_value: typed(given, action, "day") ?? day },
						{
							type: "text_input",
							action_id: "reference",
							label: "Reference, such as a receipt number (optional)",
							initial_value: typed(given, action, "reference") ?? "",
						},
						{
							type: "toggle",
							action_id: "back",
							label: "It was a refund",
							description: "Money you gave back.",
							initial_value: typed(given, action, "back") === "1",
						},
					],
					submit: { label: "Record it", action_id: action },
				},
				{ type: "context", text: `${where} Write down here what was paid another way. That only keeps the record: no money moves.`.trim() },
			],
		},
	];
}

/** The orders before and after one, and the form to copy it to new dates. */
function renewing(order: Order, all: Records, given: Record<string, string>, day: string): Block[] {
	const name = named(all);
	const action = `renew:orders:${order.id}`;
	const again = typed(given, action, "starts") !== null;
	const link = (one: Order, label: string): Block => ({
		type: "section",
		text: `${label} ${name.order(one)}.`,
		accessory: go("Open it", { view: "orders", id: one.id }),
	});
	const before = all.orders.find((one) => one.id === order.follows);
	const until = all.flights.some((one) => one.order_id === order.id && one.enabled) && !renewed(order, all.orders) ? renewsUntil(order) : "";
	const makesUp = order.kind === "comp" && before !== undefined && before.kind !== "comp";
	return [
		...(before ? [link(before, makesUp ? "It makes up for" : "It renews")] : []),
		...all.orders
			.filter((one) => one.follows === order.id)
			.map((one) => link(one, one.kind === "comp" && order.kind !== "comp" ? "Made up for by" : "Renewed by")),
		...(until === ""
			? []
			: [
					{
						type: "section",
						text:
							until < day
								? `Its sponsor’s time to renew first ended on ${brief(until)}. Others can have the days after it.`
								: `The days after it are kept for its sponsor until ${brief(until)}. Then others can have them.`,
					} as Block,
				]),
		...(order.status === "draft"
			? []
			: [
					{
						type: "accordion",
						label: "Renew it, or make up for a problem",
						block_id: `renew-box-${order.id}-${all.version}`,
						default_open: again,
						blocks: [
							{
								type: "form",
								block_id: `renew-${order.id}-${all.version}`,
								fields: [
									{
										type: "date_input",
										action_id: "starts",
										label: "First day. It runs for as many days as this one",
										initial_value: typed(given, action, "starts") ?? renewsOn(order, day),
									},
									{
										type: "date_input",
										action_id: "held_until",
										label: "Hold its days until (leave empty for no end)",
										initial_value: typed(given, action, "held_until") ?? "",
									},
									{
										type: "toggle",
										action_id: "free",
										label: "Make it free",
										description: "To make up for a problem with this one.",
										initial_value: typed(given, action, "free") === "1",
									},
								],
								submit: { label: "Make the draft", action_id: action },
							},
						],
					} as Block,
				]),
	];
}

const FACTS: Record<Beside["what"], string> = {
	asked: "Times a page asked for an ad",
	served: "Ads served",
	seen: "Part of them seen",
	clicked: "Part of them clicked",
};

/** What a placement shows when nothing is sold, step by step, with what each has now and how it is counted. */
function unsold(one: Placement, stood: Stood[]): Block[] {
	const steps = stepsOf(one);
	if (steps.length === 0) return [heading("When nothing is sold"), { type: "context", text: "It shows nothing, and its slot closes." }];
	const live = (step: string) => stood.filter((flight) => flight.placement_id === one.id && flight.tier === step && RUNNING.includes(flight.state)).length;
	return [
		heading("When nothing is sold"),
		{
			type: "context",
			text: "The first of these that has something shows. When none has, the slot closes, unless a sponsor has a share: then they have all of it.",
		},
		table(
			[
				{ key: "step", label: "Step" },
				{ key: "now", label: "Now" },
				{ key: "counted", label: "How it is counted", long: true },
			],
			steps.map((step, at) => ({
				step: `${at + 1}. ${STEP_NAMES[step]}`,
				now:
					step === THANKS
						? "Sponsors readers may be told about"
						: live(step) === 0
							? "No flight is live"
							: live(step) === 1
								? "1 flight is live"
								: `${live(step)} flights are live`,
				counted: STEP_COUNTS[step],
			})),
			"",
		),
	];
}

/** What an order's flights got on each website, where they are on several. */
function bySite(order: Order, all: Records): Block[] {
	const its = all.flights.filter((one) => one.order_id === order.id);
	const on = [...Map.groupBy(its, (one) => all.placements.find((each) => each.id === one.placement_id)?.site_id ?? 0)];
	if (on.length < 2) return [];
	return [
		heading("By website"),
		table(
			[
				{ key: "site", label: "Website" },
				{ key: "flights", label: "Flights", format: "number" },
				{ key: "served", label: "Served", format: "number" },
				{ key: "seen", label: "Seen", format: "number" },
				{ key: "clicks", label: "Clicks", format: "number" },
			],
			on.map(([id, some]) => ({
				site: all.sites.find((one) => one.id === id)?.name ?? "One you don’t work on",
				flights: some.length,
				...counts(total(some, all)),
			})),
			"",
		),
	];
}

/** Where an order for the entire network goes next, and where it can't. */
const spreading = (left: Joining[], all: Records): Block[] => [
	heading("Your entire network"),
	{
		type: "context",
		text: "A placement that joins your network while this order runs gets its ads too, within the hour. The sponsor pays nothing more for it. To keep the order out of one, turn that flight off or delete it.",
	},
	...(left.length > 0
		? [
				table(
					[
						{ key: "placement", label: "Not there yet" },
						{ key: "why", label: "Why", long: true },
					],
					left.map(({ placement, why }) => ({
						placement: named(all).placement(placement),
						why: why || "It joined just now.",
					})),
					"",
				),
			]
		: []),
];

/** What a placement did lately, beside the usual one of its site, and what the packages with it sell of that. */
function lateness(one: Placement, all: Records, did: Map<number, Lately>, day: string): Block[] {
	const beside = compared(one, all.placements, did, day);
	const said = ({ what, its, usual }: Beside) => {
		const say = (many: number | null) =>
			many === null ? "" : what === "asked" || what === "served" ? Math.round(many).toLocaleString("en-US") : `${many.toFixed(1)}%`;
		return { what: FACTS[what], its: say(its), usual: say(usual) };
	};
	const sold = all.packages
		.filter((each) => each.enabled && parts(each.placements).includes(String(one.id)))
		.flatMap((each) => {
			const share = sayShare(each, did, day, one.id);
			return share ? [`${each.name}: ${share.charAt(0).toLowerCase()}${share.slice(1)}`] : [];
		});
	return [
		heading(`The last ${LATELY} days`),
		{ type: "context", text: sayLately([did.get(one.id)]) },
		...(beside
			? [
					table(
						[
							{ key: "what", label: "What" },
							{ key: "its", label: "This one", format: "number" },
							{ key: "usual", label: "The usual", format: "number" },
						],
						beside.rows.map(said),
						"",
					),
					{
						type: "context",
						text: `${beside.days.charAt(0).toUpperCase()}${beside.days.slice(1)}. The usual one is the median of the ${beside.from} placements ${isEmail(one.position) ? "in this email" : "on this website"} that have been in use that long, this one too.`,
					} as Block,
				]
			: [
					{
						type: "context",
						text: `There is nothing to compare it with yet. That takes three placements ${isEmail(one.position) ? "in this email" : "on this website"}, each in use for 30 days.`,
					} as Block,
				]),
		...(sold.length > 0 ? [{ type: "section", text: sold.join("\n") } as Block] : []),
	];
}

/** What each placement did lately, beside the form where a package is priced. */
export function history(all: Records, did: Map<number, Lately> = new Map(), one?: Package, day = ""): Block[] {
	const share = one ? sayShare(one, did, day) : "";
	return [
		{
			type: "accordion",
			label: `What each placement did in the last ${LATELY} days`,
			block_id: "lately",
			default_open: one !== undefined,
			blocks: [
				table(
					[
						{ key: "placement", label: "Placement" },
						{ key: "requests", label: "Asked for", format: "number" },
						{ key: "served", label: "Served", format: "number" },
						{ key: "seen", label: "Seen", format: "number" },
						{ key: "loads", label: "Loads", format: "number" },
						{ key: "since", label: "First day" },
					],
					all.placements.map((one) => {
						const its = did.get(one.id);
						return {
							placement: named(all).placement(one),
							requests: its?.requests,
							...(its?.email ? { loads: its.served } : { served: its?.served, seen: its?.seen }),
							since: its ? brief(its.since) : "No history yet",
						};
					}),
					"",
				),
				...(share ? [{ type: "section", text: `This package: ${share.charAt(0).toLowerCase()}${share.slice(1)}` } as Block] : []),
				{ type: "context", text: "Asked for: each time a page wanted an ad there. This is what happened, not a promise." },
			],
		},
	];
}

/** Whether a code works, how often it was used, and where a sponsor types it. */
function coding(one: Discount, all: Records, day: string, server: string): Block[] {
	const site = all.sites.find((each) => each.id === one.site_id);
	return [
		stats([
			{ label: "Now", value: codeState(one, day) },
			{ label: "Used", value: one.used, ...(one.uses > 0 && { description: `of ${one.uses}` }) },
		]),
		{
			type: "context",
			text: `A request counts as one use once it is sent, and gives it back if you decline it.${
				site?.enabled && site.selling
					? ` Sponsors type the code in the form at ${sponsorAddress(site, server)}.`
					: " Its site’s page for sponsors is off, so nobody can type it yet."
			}`,
		},
	];
}

/** What a package's price could be, with each step. It changes nothing by itself. */
function pricing(one: Package, did: Map<number, Lately>, day: string): Block[] {
	const { steps, price, comes, missing } = suggested(one, did);
	return [
		heading("A price from the last 30 days"),
		...(missing ? [{ type: "context", text: missing } as Block] : []),
		...(price !== null ? [stats([{ label: "Suggested price", value: priceIn(price, one.currency) }])] : []),
		...(steps.length > 0
			? [
					table(
						[
							{ key: "what", label: "Step" },
							{ key: "is", label: "Comes to", format: "number" },
						],
						steps,
						"",
					),
				]
			: []),
		...(steps.length > 0 && one.rate === null
			? [{ type: "section", text: "Say under Settings, Price rules, what 1,000 seen ads are worth to you, and the price is suggested here." } as Block]
			: []),
		...(comes !== null
			? [
					{
						type: "section",
						text: `Its price of ${priceIn(one.amount as number, one.currency)} comes to about ${priceIn(comes, one.currency)} for 1,000 seen.`,
					} as Block,
				]
			: []),
		...(steps.length > 0
			? [
					{
						type: "context",
						text: `From ${period(day)}. This is what happened, not a promise. It changes no price: type the one you want under Settings. Only you see this.`,
					} as Block,
				]
			: []),
	];
}

/** An order's two private links: to copy, replace or turn off. */
function sharing(order: Order, links: Links, server: string, version: number): Block[] {
	const about: Record<LinkKind, [string, string]> = {
		results: ["Results link", "Shows only results, and can’t change anything. The sponsor can pass it on."],
		order: ["Order link", "Shows where the booking stands. It is for the sponsor alone."],
	};
	const button = (kind: LinkKind, action: string, label: string, warns: string): ActionElement => ({
		type: "button",
		action_id: `link-${action}`,
		label,
		value: { id: order.id, kind },
		style: action === "off" ? "danger" : "secondary",
		...(warns && { confirm: { title: `${label}?`, text: warns, confirm: label, deny: "Cancel", style: "danger" as const } }),
	});
	return [
		{
			type: "accordion",
			label: "Private links for the sponsor",
			block_id: `links-${order.id}-${version}`,
			default_open: true,
			blocks: LINK_KINDS.flatMap((kind): Block[] => {
				const [name, says] = about[kind];
				const key = links[kind];
				const small = name.toLowerCase();
				if (!key) return [{ type: "section", text: `${name}: off.`, accessory: button(kind, "new", `Turn the ${small} on`, "") }];
				return [
					{ type: "section", text: `${name}. ${says}` },
					{ type: "code", language: "jsonc", code: linkAddress(server, kind, key) },
					{
						type: "actions",
						elements: [
							button(kind, "new", `Replace the ${small}`, "The link you sent stops working. Send the new one."),
							button(kind, "off", `Turn the ${small} off`, "The link you sent stops working."),
						],
					},
				];
			}),
		},
	];
}

/** The sizes of pictures an ad's placements have. */
const sizesFor = (creative: Creative, all: Records): string[] => [
	...new Set(
		all.placements
			.filter((one) => all.flights.some((flight) => flight.placement_id === one.id && holds(flight, creative.id)))
			.flatMap((one) => parts(one.sizes)),
	),
];

/** The way to see what waits on the website itself, beside the ad as it is. */
const inPlace = (creative: Creative, server: string, label: string): ActionElement => ({
	type: "link",
	label,
	appearance: "secondary",
	target: { kind: "external", url: `${server}${VERSIONS_PAGE}?creative=${creative.id}` },
});

/** What a sponsor said about an ad: a change that waits, or whether they approved it as it is now. */
function answered(
	creative: Creative,
	{ version }: Records,
	{ said: answers = [], code, followed }: Details,
	given: Record<string, string>,
	sizes: string[],
	server: string,
): Block[] {
	const look = (ad: Creative) => looking(ad, code?.html ?? null, sizes, followed);
	const { good, changed } = saidOf(creative, answers);
	const waiting = answers.filter((one) => one.status === "new" && one.creative_id === creative.id);
	// The versions that were sent together are answered together.
	const rounds = waiting
		.filter((one) => one.version === 1)
		.map((one) => waiting.filter((each) => sentTogether(each, one)).sort((each, other) => each.version - other.version));
	const day = (one: Answer) => new Date(one.at * 1000).toISOString().slice(0, 10);
	const asWanted = (one: Answer): Creative => {
		const wanted = JSON.parse(one.ad) as Creative;
		return { ...creative, ...Object.fromEntries(wordsOf(creative).map((name) => [name, wanted[name] ?? creative[name]])) };
	};
	return [
		...rounds.flatMap((round): Block[] => {
			const [one] = round;
			const several = round.length > 1;
			const wanted = round.map(asWanted);
			const leave = `change:leave:${one.id}:${creative.id}`;
			const choose = `choose:versions:${one.id}:${creative.id}`;
			const reply = typed(given, leave, "reply");
			const rows = wordsOf(creative)
				.filter((name) => wanted.some((ad) => ad[name] !== creative[name]))
				.map((name) => ({ what: NAMES[name], now: creative[name], ...Object.fromEntries(wanted.map((ad, at) => [`v${at + 1}`, ad[name]])) }));
			const shown: Block[] =
				rows.length > 0
					? [
							table(
								[
									{ key: "what", label: "What" },
									{ key: "now", label: "Now" },
									...round.map((each, at) => ({ key: `v${at + 1}`, label: several ? `Version ${each.version}` : "What they want" })),
								],
								rows,
								"",
							),
							...wanted.flatMap((ad, at) => [heading(several ? `Worth a look in version ${round[at].version}` : "Worth a look before you use it"), look(ad)]),
						]
					: [];
			const why = {
				type: "text_input" as const,
				action_id: "reply",
				label: several ? "A note for the sponsor to read (optional)" : "Why, for the sponsor to read (optional)",
				multiline: true,
				initial_value: reply ?? typed(given, choose, "reply") ?? "",
			};
			return [
				{
					type: "banner",
					variant: "alert",
					title: several ? `The sponsor sent ${round.length} versions` : "The sponsor asked for a change",
					description: `Sent on ${day(one)} from the page of order #${one.order_id}. Until you answer, the ad stays as it is.${one.note ? ` They wrote: ${one.note}` : ""}`,
				},
				...shown,
				...(several
					? ([
							{ type: "actions", elements: [inPlace(creative, server, "See them side by side on the website")] },
							{
								type: "form",
								block_id: `choose-${one.id}-${version}`,
								fields: [
									{
										type: "checkbox",
										action_id: "use",
										label: "What runs: tick one, or several that take turns. With nothing ticked, the ad stays as it is",
										options: [
											...round.map((each, at) => ({
												value: String(each.id),
												label: `Version ${each.version}: ${wanted[at].title || wanted[at].desc || wanted[at].alt}`,
											})),
											{ value: "keep", label: "The ad as it is now, beside what is ticked" },
										],
										initial_value: (typed(given, choose, "use") ?? "").split(",").filter(Boolean),
									},
									why,
								],
								submit: { label: "Use what is ticked", action_id: choose },
							},
						] as Block[])
					: ([
							{
								type: "actions",
								elements: [
									{
										type: "button",
										action_id: "change-use",
										label: rows.length > 0 ? "Use these words" : "Mark it as done",
										value: { id: creative.id, change: one.id },
										style: "primary",
									},
									...(rows.length > 0 ? [inPlace(creative, server, "See it on the website")] : []),
								],
							},
							{
								type: "accordion",
								label: "Leave the ad as it is",
								block_id: `change-no-${one.id}-${version}`,
								default_open: reply !== null,
								blocks: [
									{ type: "form", block_id: `change-no-form-${one.id}-${version}`, fields: [why], submit: { label: "Don’t use the change", action_id: leave } },
								],
							},
						] as Block[])),
			];
		}),
		...(good
			? [{ type: "context", text: `The sponsor ${good.status === "used" ? "wrote it as it is now" : "approved it as it is now"}, on ${day(good)}.` } as Block]
			: changed
				? [{ type: "context", text: "It was changed after the sponsor approved it, so their page asks them again." } as Block]
				: []),
		...(creative.archived
			? []
			: [
					heading("Worth a look", { type: "button", action_id: "link-again", label: "Open the link again", value: creative.id, style: "secondary" }),
					look(creative),
				]),
	];
}

/** What was written about an ad and what became of it, and a box to write more. The sponsor reads the same on their page. */
function talking(creative: Creative, all: Records, { said = [], talk }: Details, given: Record<string, string>): Block[] {
	if (!talk) return [];
	const lines = story(creative, said, talk);
	const order = talkedOn(creative, all.orders, all);
	if (lines.length === 0 && !order) return [];
	const action = `talk:creatives:${creative.id}`;
	const mailed = order && siteOf(order, all)?.letters;
	return [
		// Without names for its columns it is drawn as a list, where long words aren't cut.
		table(
			[
				{ key: "who", label: "" },
				{ key: "words", label: "" },
			],
			lines.map((one) => ({
				who: `${one.side === "sponsor" ? "The sponsor" : one.name || "You"}, ${brief(new Date(one.at * 1000).toISOString().slice(0, 10))}`,
				words: [one.what, one.words].filter(Boolean).join(": "),
			})),
			"Nothing yet. What you write here is under the ad on their private page.",
		),
		...(order && !creative.archived
			? [
					{
						type: "form",
						block_id: `talk-${creative.id}-${lines.length}`,
						fields: [
							{
								type: "text_input",
								action_id: "words",
								label: `Write to the sponsor, under the ad on the page of order #${order.id}. ${mailed ? "They get an email that there is something new, not what it says" : "This website sends its sponsors no emails, so tell them to look"}`,
								multiline: true,
								initial_value: typed(given, action, "words") ?? "",
							},
						],
						submit: { label: "Send it", action_id: action },
					} as Block,
				]
			: []),
	];
}

/** A link that shows a creative in place, for a sponsor to approve. */
function previewing(creative: Creative, all: Records, token: string | undefined, given: Record<string, string>): Block[] {
	// Where it is booked, or else any website that is on.
	const domain = [...sitesOf(creative, all), ...all.sites].find((site) => site.enabled)?.domains[0];
	const page = given.page ?? (domain ? `https://${domain}/` : "");
	const link: Block[] = token
		? [
				{
					type: "section",
					text: `This link shows it in place until ${new Date(creative.preview_ends * 1000).toISOString().slice(0, 10)}. Nothing on it is counted. The sponsor’s private page links to it too:`,
				},
				{ type: "code", language: "jsonc", code: `${page.split("#")[0]}#${FRAGMENT}=${token}` },
				...(turnsOf(creative).length > 0
					? [
							{ type: "section", text: "The same as it is on each day it changes. For any other day, write that day at the end:" } as Block,
							...turnsOf(creative).map((day): Block => ({ type: "code", language: "jsonc", code: `${page.split("#")[0]}#${FRAGMENT}=${token}.${day}` })),
						]
					: []),
				{ type: "actions", elements: [{ type: "button", action_id: "preview-off", label: "Turn the link off", value: creative.id, style: "danger" }] },
			]
		: [];
	return [
		{
			type: "accordion",
			label: token ? "Preview link: on" : "Preview link for the sponsor",
			block_id: `preview-${creative.id}-${all.version}`,
			default_open: Boolean(token),
			blocks: [
				...link,
				{
					type: "form",
					block_id: `preview-form-${creative.id}-${all.version}`,
					fields: [{ type: "text_input", action_id: "page", label: "A page with a placement on it", placeholder: "https://", initial_value: page }],
					submit: { label: token ? "Replace the link" : `Make a link that works for ${PREVIEW_DAYS} days`, action_id: `preview:${creative.id}` },
				},
			],
		},
	];
}

/** Where the operator types how often a coupon's code was redeemed. */
function redeeming(ad: Creative, acts: Act[], given: Record<string, string>): Block {
	const action = `redeemed:creatives:${ad.id}`;
	const kept = acts.find((one) => one.act === "redeemed:us")?.times;
	return {
		type: "form",
		block_id: `redeemed-${ad.id}-${kept ?? ""}`,
		fields: [
			{
				type: "text_input",
				action_id: "redeemed",
				label: "Redeemed so far, in all. The sponsor can type it too, on their page",
				placeholder: "0",
				initial_value: typed(given, action, "redeemed") ?? String(kept ?? ""),
			},
		],
		submit: { label: "Keep this number", action_id: action },
	};
}

/** Choosing a placement's spot by clicking on its website: a link that opens it, and what was clicked. */
function picking(one: Placement, all: Records, pick: Details["pick"], given: Record<string, string>): Block[] {
	const site = all.sites.find((each) => each.id === one.site_id);
	const page = (given.page ?? `https://${site?.domains[0]}/`).split("#")[0];
	const chosen: Block[] = pick?.selector
		? [
				{
					type: "banner",
					variant: "default",
					title: "A spot was chosen",
					description: `${whereTo(pick.position)}: ${pick.selector}. It was clicked on the page ${pick.page}. The ad also goes there on every other page that has the same part.`,
				},
				{
					type: "actions",
					elements: [
						{
							type: "button",
							action_id: "pick-use",
							label: "Use this spot",
							value: { id: one.id, seen: `${pick.position} ${pick.selector}` },
							style: "primary",
						},
						{ type: "button", action_id: "pick-drop", label: "Don’t use it", value: one.id, style: "secondary" },
					],
				},
			]
		: [];
	const link: Block[] = pick?.token
		? [
				{ type: "section", text: `Open your page with this link, click where the ad goes, then come back here. It works for ${PICK_MINUTES} minutes.` },
				{
					type: "actions",
					elements: [
						{ type: "link", label: "Open my page", appearance: "primary", target: { kind: "external", url: `${page}#${PICK_FRAGMENT}=${pick.token}` } },
						go("I have chosen", { view: "placements", id: one.id, given: { page } }),
					],
				},
			]
		: [];
	return [
		...chosen,
		{
			type: "accordion",
			label: "Choose the spot by clicking on your page",
			block_id: `pick-${one.id}-${all.version}-${pick?.ends ?? 0}`,
			default_open: Boolean(pick) || isMarked(one),
			blocks: [
				...link,
				{
					type: "form",
					block_id: `pick-form-${one.id}-${all.version}`,
					fields: [
						{
							type: "text_input",
							action_id: "page",
							label: "A page of the kind this ad goes on. It needs the script",
							placeholder: "https://",
							initial_value: page,
						},
					],
					submit: { label: pick?.token ? "Make a new link" : "Choose on this page", action_id: `pick:${one.id}` },
				},
			],
		},
	];
}

/** A warning when ad blockers stop this server's address. */
function stopped(server: string): Block[] {
	const word = stoppedWord(new URL(server).hostname);
	return word
		? [
				{
					type: "banner",
					variant: "alert",
					title: "Ad blockers stop this address",
					description: `Common ad blocker lists stop addresses that start with “${word}.”, so many readers get no ads. Give this server another one in Cloudflare, such as sponsors.example.com. A passkey works only at the address where it was made, so make one at the new address before you remove this one.`,
				},
			]
		: [];
}

/** The tab with the code of a placement in an email. */
const IN_EMAIL = "In your email";

/** What goes in the email: the tag for each newsletter service, and what to know before a send. */
function mailPanel(one: Placement, all: Records, server: string): { label: string; blocks: Block[] } {
	const site = all.sites.find((each) => each.id === one.site_id);
	const home = homeOf(sellerOf(site, all.sites), server);
	return {
		label: IN_EMAIL,
		blocks: [
			{
				type: "context",
				text: "Paste this where the ad goes in your email. It is a picture in a link: this server chooses the ad when the email is opened, and each reader keeps theirs. Write “Sponsored” over it yourself.",
			},
			...SERVICES.flatMap(({ name, email, reader, says }): Block[] => [
				{ type: "section", text: `${name}. ${says}` },
				{ type: "code", language: "jsonc", code: tagOf(home, site?.key ?? "", one, email, reader) },
			]),
			{ type: "context", text: NOT_YET },
			{
				type: "context",
				text: "Every load of the picture is counted, and a load is not a person: Apple Mail loads pictures before anyone opens the email, and Gmail loads them again. Where a reader’s mail program blocks pictures, nothing is counted until they click.",
			},
		],
	};
}

/** What goes on the website: the script, a slot for each placement, and what a page can add. */
export function implementation(site: Records["sites"][number], all: Records, server: string, developers = true): Block[] {
	const slots = all.placements.filter((one) => one.site_id === site.id && isMarked(one)).map(slotTag);
	const code = (text: string): Block => ({ type: "code", language: "jsonc", code: text });
	// The first-run guide has numbers of its own.
	const number = (step: number) => (developers ? `${step}. ` : "");
	const added = all.placements.some((one) => one.site_id === site.id);
	return [
		...stopped(homeOf(site, server)),
		{ type: "section", text: `${number(1)}Put this script on every page that shows ads:` },
		code(scriptTag(site, server)),
		...(slots.length > 0
			? [{ type: "section", text: `${number(2)}Put each slot where its ad goes:` } as Block, code(slots.join("\n"))]
			: added
				? [{ type: "section", text: `${number(2)}Its placements find their own spots, so there are no slots to paste.` } as Block]
				: [{ type: "section", text: `${number(2)}Add a placement, and its slot is here to copy.` } as Block]),
		...(developers ? [targeting(site, all, code)] : []),
	];
}

function targeting(site: Records["sites"][number], all: Records, code: (text: string) => Block): Block {
	return {
		type: "accordion",
		label: "3. For developers: targeting and the JavaScript API",
		block_id: `api-${site.id}`,
		default_open: false,
		blocks: [
			{ type: "section", text: "Say what a page is about, for all of its slots:" },
			code('<meta name="flight-targeting" content="topic:cooking">'),
			{ type: "section", text: "Or do it all from JavaScript:" },
			code(`window.flight = window.flight || { cmd: [] };
flight.cmd.push(() => {
  flight.setConfig({ targeting: { topic: "cooking" }, load: "lazy" });
  flight.defineSlot({ placement: "${all.placements.find((one) => one.site_id === site.id)?.key ?? "sidebar"}", element: "#ad", sizes: ["300x250"] });
  flight.on("render", (ad) => console.log(ad.placement, ad.sponsor));
});`),
		],
	};
}

/** How many days a listed page can have no traffic before that is said. */
const MISSED = 14;

/** The topics of a site's pages: where they come from, and those a page already has. */
function topical(site: Site, all: Records, given: Record<string, string>, { tags, lately: did }: Details, day: string): Block[] {
	const { version } = all;
	const listed = site.pages.filter((one) => isTopic(one.key));
	const others = (tags?.topics ?? []).filter((one) => !listed.some((each) => each.key === one.key));
	const known = (tags?.topics.length ?? 0) - others.length;
	const [look, add] = [`tags:sites:${site.id}`, `topics:sites:${site.id}`];
	return [
		{
			type: "section",
			text:
				listed.length > 0
					? `Its flights can be for ${listed.length === 1 ? "one topic" : `${listed.length} topics`}. A page has a topic when it is among the tags the page has for search engines, or when the page sets it.`
					: "Most pages have tags for search engines. Look at one, and pick those your flights can be for.",
		},
		...(site.pages.length > 0
			? [
					table(
						[
							{ key: "name", label: "About" },
							{ key: "state", label: "State", format: "badge" },
							{ key: "part", label: "Part of requests", format: "number" },
							{ key: "key", label: "Written as" },
						],
						site.pages.map((one) => {
							const some = all.placements.filter((each) => each.site_id === site.id).flatMap((each) => did?.get(each.id)?.pages?.get(one.key) ?? []);
							const part = inAll(some);
							const missing = part.asked >= ENOUGH && part.times === 0 && part.since <= addDays(day, -MISSED);
							return {
								name: one.name,
								key: one.key,
								part: part.times > 0 ? sayPart(part) : "",
								state: part.times > 0 ? "Found" : missing ? "Not found" : "Too soon to say",
								by: { part: part.asked > 0 ? part.times / part.asked : -1 },
							};
						}),
						"",
						"topics",
					),
					{
						type: "context",
						text: `From the last ${LATELY} days, as an estimate. Not found means that no page with an ad had it for ${MISSED} days or more: its tag may have another name now, and a flight for it shows nowhere.`,
					} as Block,
				]
			: []),
		...(tags?.problem ? [{ type: "banner", variant: "alert", title: "The page couldn’t be read", description: tags.problem } as Block] : []),
		...(tags && !tags.problem && others.length === 0
			? [
					{
						type: "banner",
						title: known > 0 ? "All of its tags are on the list" : "This page has no tags",
						description:
							known > 0
								? `${tags.page} is about ${tags.topics.map((one) => one.name).join(", ")}.`
								: `${tags.page} has none for search engines, as its web server sends it. An SEO plugin adds them, or the page can set its topics itself.`,
					} as Block,
				]
			: []),
		...(others.length > 0
			? [
					{
						type: "form",
						block_id: `topics-${site.id}-${version}`,
						fields: [
							{
								type: "checkbox",
								action_id: "topics",
								label: `Tags of ${tags?.page} that aren’t on the list yet`,
								options: others.map((one) => ({ value: `${one.key} ${one.name}`, label: one.name })),
								initial_value: [],
							},
						],
						submit: { label: "Add these topics", action_id: add },
					} as Block,
				]
			: []),
		{
			type: "form",
			block_id: `tags-${site.id}-${version}`,
			fields: [
				{
					type: "text_input",
					action_id: "page",
					label: "An article to read the tags of",
					placeholder: `https://${site.domains[0] ?? "example.com"}/an-article/`,
					initial_value: typed(given, look, "page") ?? "",
				},
			],
			submit: { label: "Look at this page", action_id: look },
		},
	];
}

/** What the ad of an order still waits for, as its sponsor sees it too. */
function needing(order: Order, needs: Need[], day: string): Block[] {
	const late = order.ad_due !== "" && order.ad_due < day && lacking(needs).length > 0;
	return [
		heading("What the ad still needs"),
		...(late
			? [
					{
						type: "banner",
						variant: "alert",
						title: `The ad was needed by ${brief(order.ad_due)}`,
						description: "Nothing was cancelled. Ask them for what is missing, or give them another day under Settings.",
					} as Block,
				]
			: []),
		table(
			[
				{ key: "name", label: "Step" },
				{ key: "state", label: "State", format: "badge" },
				{ key: "says", label: "What is missing" },
			],
			needs.map((one) => ({ name: one.name, state: one.done ? "Done" : "Missing", says: one.says })),
			"",
		),
		{
			type: "context",
			text: `${order.ad_due === "" ? "There is no last day for the ad. Set one under Settings, Holding and deadlines." : late ? "" : `The last day for the ad is ${brief(order.ad_due)}: ${timeLeft(order.ad_due, day)}.`} Its sponsor sees this list on their page.`.trim(),
		},
	];
}

/** Which emails one of a sponsor's contacts gets, as recipients() (sending.ts) chooses. */
function getsOf(people: Contact[], { email, roles }: Contact, at: number): string {
	if (!email) return "None, without an address";
	if (roles.length > 0)
		return roles
			.map((one) => ROLES[one])
			.join(", ")
			.replace(/^./, (first) => first.toUpperCase());
	return people.some((one) => one.roles.length > 0) || at === people.findIndex((one) => one.email !== "")
		? "Everything"
		: "None: only the first is emailed until someone has a role";
}

/** The pictures a sponsor keeps, to take some into the media library, where an ad can use them. */
function keeping(sponsor: number, { pictures, page }: NonNullable<Details["own"]>, all: Records, server: string): Block[] {
	const say = (one: Own) =>
		`${one.name ? `${one.name}, ` : ""}${one.img_width} × ${one.img_height}, since ${brief(new Date(one.at * 1000).toISOString().slice(0, 10))}`;
	return [
		{
			type: "accordion",
			label: `Pictures they keep (${pictures.length})`,
			block_id: `own-${sponsor}`,
			default_open: false,
			blocks: [
				...(page ? pictures.map((one) => ({ type: "image", url: `${server}${page}?own=${one.id}`, alt: say(one), title: say(one) }) as Block) : []),
				{
					type: "form",
					block_id: `take-${sponsor}-${all.version}`,
					fields: [
						{
							type: "checkbox",
							action_id: "pictures",
							label: "Copy to your media library, where an ad can use them. The sponsor keeps theirs",
							options: pictures.map((one) => ({ value: String(one.id), label: say(one) })),
						},
					],
					submit: { label: "Copy these", action_id: `take:sponsors:${sponsor}` },
				},
			],
		} as Block,
	];
}

/** What was done with a sponsor so far, and who to write to. */
function together(sponsor: Sponsor, all: Records, today: Today): Block[] {
	const day = today.any;
	const orders = all.orders.filter((one) => one.sponsor_id === sponsor.id);
	const sums = total(
		all.flights.filter((one) => orders.some((order) => order.id === one.order_id)),
		all,
	);
	const people = contactsOf(sponsor.contact);
	const adds = (many: (one: Order) => number) => {
		const sum = new Map<string, number>();
		for (const one of orders) if (many(one) > 0) sum.set(one.currency, (sum.get(one.currency) ?? 0) + many(one));
		return [...sum].map(([currency, units]) => priceIn(units, currency)).join(", ") || "Nothing";
	};
	const first = orders.map((one) => one.starts).sort()[0];
	return [
		people.length > 0
			? table(
					[
						{ key: "email", label: "Write to" },
						{ key: "who", label: "Who" },
						{ key: "gets", label: "Gets emails about" },
					],
					people.map((one, at) => ({ email: one.email, who: one.who, gets: getsOf(people, one, at) })),
					"",
				)
			: { type: "context", text: "Nobody to write to yet. Add their contacts under Settings." },
		...(people.some((one) => one.who.includes("["))
			? [
					{
						type: "context",
						text: `Only these words in brackets choose emails: ${Object.keys(ROLES).join(", ")}. Something else is written behind ${people.find((one) => one.who.includes("["))?.email || "a contact"}.`,
					} as Block,
				]
			: []),
		stats([
			{ label: "Orders", value: orders.length },
			{ label: "Paid", value: adds((one) => owing(one, today.order(one.id)).paid) },
			{ label: "Still owed", value: adds((one) => owing(one, today.order(one.id)).owed) },
			...didStats(sums),
		]),
		...(first && first <= day
			? [
					{
						type: "actions",
						elements: [go("Results by day, and a file to send", { view: "reports", given: { sponsor: String(sponsor.id), from: first, to: day } })],
					} as Block,
				]
			: []),
	];
}

/** A flight's ads: how often each shows, what each did, and the form that changes them. */
function turning(flight: Flight, all: Records, did: AdDid[]): Block[] {
	const name = named(all);
	const ad = (id: number) => all.creatives.find((one) => one.id === id);
	const say = (id: number) => `#${id} ${ad(id) ? name.creative(ad(id) as Creative) : "(gone)"}`;
	const ads = split(adsOf(flight));
	const before = did.filter((one) => !ads.some((each) => each.creative === one.creative_id));
	const sponsor = ad(flight.creative_id)?.sponsor_id;
	const others = all.creatives.filter((one) => one.sponsor_id === sponsor && !holds(flight, one.id));
	const line = (id: number, part: string) => ({
		open: open("creatives", id, ad(id) ? name.creative(ad(id) as Creative) : ""),
		part,
		...counts(did.find((one) => one.creative_id === id) ?? { served: 0, seen: 0, clicks: 0 }),
		link: ad(id) ? linkOf(flight, all, id) : "",
	});
	return [
		heading(ads.length > 1 ? "Its ads take turns" : "Its ad"),
		table(
			[opens("Ad"), { key: "part", label: "Part of this flight" }, ...RATED, { key: "link", label: "Its readers open", long: true }],
			[...ads.map((one) => line(one.creative, percent(one.part, 1))), ...before.map((one) => line(one.creative_id, "Not in it now"))],
			"",
		),
		...(others.length === 0 && ads.length < MOST_ADS && sponsor
			? [
					{ type: "context", text: "To run another ad in turn with it, make that one first. Then come back here." } as Block,
					{
						type: "actions",
						elements: [go("Make another ad", { view: "creatives", id: "new", given: { sponsor_id: String(sponsor), sponsored: name.sponsor(sponsor) } })],
					} as Block,
				]
			: []),
		...(ads.length > 1 || others.length > 0
			? [
					{
						type: "accordion",
						label: ads.length > 1 ? "Change its ads" : "Add another ad, to take turns with this one",
						block_id: `ads-${flight.id}-${all.version}`,
						default_open: false,
						blocks: [
							{
								type: "form",
								block_id: `ads-form-${flight.id}-${all.version}`,
								fields: [
									...(ads.length > 1
										? ads.map((one) => ({
												type: "number_input" as const,
												action_id: `ad_${one.creative}`,
												label: `Turns of ${say(one.creative)} (0 takes it out)`,
												min: 0,
												max: MOST_TURNS,
												initial_value: one.turns,
											}))
										: []),
									...(others.length > 0 && ads.length < MOST_ADS
										? [
												{
													type: "select" as const,
													action_id: "add",
													label: "Add an ad of the same sponsor",
													options: [{ value: "", label: "None" }, ...others.map((one) => ({ value: String(one.id), label: say(one.id) }))],
													initial_value: "",
												},
												{
													type: "number_input" as const,
													action_id: "add_turns",
													label: "Its turns: 1 and 1 is half each, 3 and 1 is three quarters and a quarter",
													min: 1,
													max: MOST_TURNS,
													initial_value: 1,
												},
											]
										: []),
								],
								submit: { label: "Save its ads", action_id: `ads:flights:${flight.id}` },
							},
						],
					} as Block,
				]
			: []),
	];
}

/** What belongs with a record, under its form. */
function related(view: Table, id: number, all: Records, details: Details, server: string): Block[] {
	switch (view) {
		case "mentions":
			return linking(all.mentions.find((one) => one.id === id) as Mention, all, server, details.clicks ?? []);
		default:
			return [];
	}
}

/** What an order comes to, before anything else about it. */
const inShort = (order: Order, all: Records, day: string): Block => {
	const { state, owed } = owing(order, day);
	const price = money(order);
	return table(
		[
			{ key: "what", label: "" },
			{ key: "is", label: "" },
		],
		[
			{ what: "Sponsor", is: named(all).sponsor(order.sponsor_id) },
			{ what: "Status", is: order.status.charAt(0).toUpperCase() + order.status.slice(1) },
			{ what: "Days", is: order.ends === "" ? `From ${brief(order.starts)}, no end` : `${brief(order.starts)} to ${brief(order.ends)}` },
			...(order.kind === "paid"
				? [
						{
							what: "Price",
							is:
								price === ""
									? "None written"
									: `${price}, ${owed === order.amount ? `not paid yet${state === "overdue" ? ", overdue" : ""}` : owed === 0 ? "nothing owed" : `${priceIn(owed, order.currency)} to come${state === "overdue" ? ", overdue" : ""}`}`,
						},
					]
				: [{ what: "Kind", is: KINDS[order.kind] ?? order.kind }]),
		],
		"",
	);
};

/** What a website or an email that is sold on its own has for its sponsors. */
const selling = (one: Site, all: Records, server: string, today: Today): Block[] => [
	heading("Packages", go("Add a package", { view: "packages", id: "new" })),
	packageTable(soldOn(all, one.id), all, today),
	{
		type: "section",
		text:
			one.enabled && one.selling
				? "Its page for sponsors is on. Link to it from your website or your emails:"
				: "Its page for sponsors is off. Once it has a package, turn it on under Settings, Selling.",
	},
	...(one.enabled && one.selling ? [{ type: "code", language: "jsonc", code: sponsorAddress(one, server) } as Block] : []),
	...(one.enabled && one.listing
		? [
				{
					type: "section",
					text: "Its page that names its sponsors is on. It lists the sponsors whose own screen says to name them. Link to it from the website, such as from your privacy policy:",
				} as Block,
				{ type: "code", language: "jsonc", code: namedAddress(one, server) } as Block,
			]
		: []),
	...(one.address
		? [
				heading("Its own address"),
				{
					type: "section",
					text: `Its sponsors get links with ${one.address}. The front page there is its media kit${one.enabled && one.selling ? "" : ", once its page for sponsors is on"}. The admin stays where it is.`,
				} as Block,
				...stopped(homeOf(one, server)),
				{
					type: "actions",
					elements: [
						{ type: "link", label: "Open it", appearance: "secondary", target: { kind: "external", url: `${homeOf(one, server)}/` } },
						{ type: "button", action_id: "address-check", label: "Check that it leads here", value: String(one.id) },
					],
				} as Block,
			]
		: []),
];

/** A part of a record's screen, behind its tab. */
interface Panel {
	label: string;
	blocks: Block[];
}

/**
 * The records with a lot to them, in tabs: what someone came to see first, then what is done now and then.
 * The record's own form is under Settings on each. The first tab opens, unless another one is what is left to do.
 */
function tabbed(
	view: Table,
	id: number,
	all: Records,
	stood: Stood[],
	details: Details,
	server: string,
	given: Record<string, string>,
	today: Today,
	day: string,
	form: Block,
): { panels: Panel[]; first?: string } | undefined {
	const flights = (of: (one: Stood) => boolean, placed = true): Block => flightTable(stood.filter(of), all, "No flights yet.", today, placed);
	switch (view) {
		case "creatives": {
			const one = all.creatives.find((each) => each.id === id) as Creative;
			const said = asRead(one, day);
			const read = wordsIn(one.format)
				.map((name) => said[name])
				.filter(Boolean)
				.join(" ");
			const mentions = all.mentions.filter((each) => each.creative_id === id);
			const acted = tellActs(one, details.acts ?? []);
			return {
				// One that can't run yet has something to be filled in.
				first: creativeProblems(one).length > 0 && !(details.said ?? []).some((each) => each.status === "new") ? "Settings" : undefined,
				panels: [
					{
						label: "The ad",
						blocks: [
							...(details.worn && !one.archived
								? [
										{
											type: "banner",
											variant: "default",
											title: "Readers click it far less than at first",
											description: sayWorn(details.worn),
										} as Block,
										{
											type: "actions",
											elements: [
												go("Add another ad", {
													view: "creatives",
													id: "new",
													given: { sponsor_id: String(one.sponsor_id), sponsored: one.sponsored },
												}),
											],
										} as Block,
									]
								: []),
							...picturesOf(one).flatMap(({ key, what, alt }): Block[] => [
								...(what ? [{ type: "context", text: `${what}:` } as Block] : []),
								{ type: "image", url: `${server}/v1/image/${key}`, alt } as Block,
							]),
							...(read ? [{ type: "fields", fields: [{ label: "How it reads", value: read }] } as Block] : []),
							...(one.film
								? [
										{
											type: "actions",
											elements: [
												{
													type: "link",
													label: `Play it${Number(one.film_size) > 0 ? ` (${megabytes(Number(one.film_size))})` : ""}`,
													appearance: "secondary",
													target: { kind: "external", url: `${server}/v1/film/${one.film}` },
												},
											],
										} as Block,
									]
								: []),
							...insideOf(one).map((each): Block => ({ type: "context", text: `${each.name}: ${each.says}` })),
							...(acted
								? [
										heading(acted.title),
										table(
											[
												{ key: "what", label: "What" },
												{ key: "says", label: "Says", long: true },
												{ key: "times", label: "Times", format: "number" },
											],
											acted.rows.map((each) => ({ ...each })),
											"",
										),
										{ type: "context", text: acted.note } as Block,
										...(one.format === "coupon" ? [redeeming(one, details.acts ?? [], given)] : []),
									]
								: []),
							...cameHere(details.came ?? [], "What came of it"),
							...answered(one, all, details, given, sizesFor(one, all), server),
							...previewing(one, all, details.preview, given),
						],
					},
					{ label: "Talk with the sponsor", blocks: talking(one, all, details, given) },
					{
						label: "Where it runs",
						blocks: [
							flights((flight) => holds(flight, id)),
							...(mentions.length > 0 ? [heading("Posts and episodes"), mentionTable(mentions, all, today, details.clicked)] : []),
						],
					},
					{ label: "Settings", blocks: [...(one.format === "html" && !one.archived ? made(one, details.code, server) : []), form] },
				],
			};
		}
		case "orders": {
			const order = all.orders.find((one) => one.id === id) as Order;
			const needs = details.said ? needsOf(order, all, details.said, day) : [];
			const ready = all.placements.length > 0 && all.creatives.some((one) => one.sponsor_id === order.sponsor_id);
			const letters = all.letters.filter((one) => one.order_id === id);
			const home = homeFor(order, all, server);
			const gaps = gapsIn(order);
			return {
				first: gaps.length > 0 ? "Notice" : undefined,
				panels: [
					{
						label: "Booking",
						blocks: [
							inShort(order, all, day),
							...amending(order, details.amending ?? [], given, server, details.links?.order ? `/order/${details.links.order}` : "", all.version),
							...(isWaiting(order, needs, day) ? needing(order, needs, day) : []),
							heading(
								"Flights",
								ready
									? go("Add a flight", { view: "flights", id: "new", given: { order_id: String(id) } })
									: go("Add a creative first", {
											view: "creatives",
											id: "new",
											given: { sponsor_id: String(order.sponsor_id), sponsored: named(all).sponsor(order.sponsor_id) },
										}),
							),
							flights((one) => one.order_id === id),
							heading("Posts and episodes", go("Add one, with a tracked link", { view: "mentions", id: "new", given: { order_id: String(id) } })),
							// Without one, the table says so: a title with nothing under it looks broken.
							mentionTable(
								all.mentions.filter((one) => one.order_id === id),
								all,
								today,
								details.clicked,
							),
							...bySite(order, all),
							...(details.joining ? spreading(details.joining, all) : []),
							...(details.audit && details.audit.all.length > 0 ? [heading("Did it get what it was sold?"), ...audits(details.audit, all, true)] : []),
							...cameHere(details.came ?? [], "What came of the clicks"),
							...renewing(order, all, given, day),
						],
					},
					{
						label: "Money",
						blocks: [
							...paying(order, details, all, given, day),
							...lining(order, all, given),
							...(details.credits ? makingUp(order, details.credits, details.audit?.all ?? [], all, given, day) : []),
							...(details.invoices ? invoicing(order, details.invoices, all, given, home) : []),
							...earning(order, all, day),
						],
					},
					{
						label: "For the sponsor",
						blocks: [
							...(details.links ? sharing(order, details.links, home, all.version) : []),
							...(details.teller !== undefined && order.kind !== "house" ? telling(order, details.teller, home, all.version) : []),
							...(details.figures && order.kind !== "house" ? figuring(order, details.figures, all.version, given, day) : []),
							...(details.showcase && order.kind !== "house" ? showing(order, details.showcase, all, home) : []),
							...(details.papers ? agreeing(order, details.papers, all, given, day) : []),
							...(details.proposals ? proposing("orders", id, details.proposals, all, given, home, day) : []),
							...(letters.length > 0 ? [heading("Emails to its sponsor"), letterTable(letters)] : []),
						],
					},
					...(order.political ? [{ label: "Notice", blocks: noticing(order, all, given, home) }] : []),
					{ label: "Settings", blocks: [form] },
				],
			};
		}
		case "sponsors": {
			const sponsor = all.sponsors.find((one) => one.id === id) as Sponsor;
			return {
				panels: [
					{
						label: "Orders",
						blocks: [
							...together(sponsor, all, today),
							heading("Orders", go("Add an order", { view: "orders", id: "new", given: { sponsor_id: String(id) } })),
							orderTable(
								all.orders.filter((one) => one.sponsor_id === id),
								all,
								today,
							),
							...(details.credits ? crediting(sponsor, details.credits, all, given, day) : []),
							heading("Requests, booked for them or sent from the same email address"),
							requestTable(details.asked ?? [], all),
						],
					},
					{
						label: "Creatives",
						blocks: [
							heading(
								"Creatives",
								go("Add a creative", { view: "creatives", id: "new", given: { sponsor_id: String(id), sponsored: named(all).sponsor(id) } }),
							),
							without(
								"sponsor",
								creativeTable(
									all.creatives.filter((one) => one.sponsor_id === id),
									all,
									details.each ?? new Map(),
								),
							),
							...(details.own?.pictures.length ? keeping(id, details.own, all, server) : []),
						],
					},
					{
						label: "Settings",
						blocks: [
							form,
							...(details.accounts
								? [
										heading("Who can sign in", go("Add an account", { view: "accounts", id: "new", given: { sponsor: String(id) } })),
										accountTable(details.accounts, server, "Nobody. The private links on each order work without an account."),
									]
								: []),
						],
					},
				],
			};
		}
		case "placements": {
			const one = all.placements.find((each) => each.id === id) as Placement;
			const its = stood.filter((flight) => flight.placement_id === id);
			return {
				panels: [
					{
						label: "Flights",
						blocks: [
							heading(
								all.flights.length < NEWEST ? "Flights" : `Its newest ${NEWEST} flights`,
								go("Test its ads", { view: "test", given: { placement: String(id) } }),
							),
							flights((flight) => flight.placement_id === id, false),
							...weight(one, all),
							...lateness(one, all, details.lately ?? new Map(), day),
						],
					},
					...(isEmail(one.position)
						? [mailPanel(one, all, server)]
						: [
								{
									label: "Spot",
									blocks: [
										...(isMarked(one)
											? []
											: [
													{
														type: "context",
														text: `It finds its spot by itself: ${placeOf(one).replace(/^./, (first) => first.toLowerCase())}. Choose another by clicking, or write it under Settings, Where it goes.`,
													} as Block,
												]),
										...picking(one, all, details.pick, given),
										...(isMarked(one)
											? [
													{ type: "section", text: "Or put this slot where the ad goes:" } as Block,
													{ type: "code", language: "jsonc", code: slotTag(one) } as Block,
												]
											: []),
									],
								},
							]),
					{
						label: "When nothing is sold",
						blocks: [
							...unsold(one, stood),
							...(stepsOf(one).includes("network")
								? [
										{
											type: "context",
											text: `Paste the tag as an HTML ad, and put it here as a flight in a house order with the tier “${TIER_NAMES.network}”. Words for your privacy policy, to finish and check:`,
										} as Block,
										{ type: "code", language: "jsonc", code: TAG_WORDS } as Block,
										...tagsOff(all),
									]
								: []),
							...offerBlocks(one, all, stood, server, day, "placements"),
						],
					},
					{ label: "Settings", blocks: [form] },
				],
				// Until it has a spot or an ad, that is what is left to do.
				...((details.pick || (isMarked(one) && its.length === 0)) && { first: "Spot" }),
				...(isEmail(one.position) && its.length === 0 && { first: IN_EMAIL }),
			};
		}
		case "sites": {
			const one = all.sites.find((each) => each.id === id) as Records["sites"][number];
			return {
				panels: [
					{
						label: "On the website",
						blocks: [
							heading("Placements", go("Add a placement", { view: "placements", id: "new", given: { site_id: String(id) } })),
							placementTable(
								all.placements.filter((each) => each.site_id === id),
								all,
								details.lately ?? new Map(),
							),
							heading("What its pages are about"),
							...topical(one, all, given, details, day),
							heading("The code"),
							...implementation(one, all, server),
						],
					},
					{ label: "For sponsors", blocks: selling(one, all, server, today) },
					{ label: "Settings", blocks: [form] },
				],
			};
		}
		case "emails": {
			const one = all.emails.find((each) => each.id === id) as Records["emails"][number];
			const its = all.placements.filter((each) => each.site_id === id);
			const did = its.flatMap((each) => details.lately?.get(each.id) ?? []);
			const sum = (what: "served" | "clicks") => did.reduce((so, each) => so + each[what], 0);
			const daily = [
				...Map.groupBy(
					did.flatMap((each) => each.days),
					(each) => each.day,
				),
			]
				.map(([on, some]) => ({
					day: on,
					served: some.reduce((so, each) => so + each.served, 0),
					seen: 0,
					clicks: some.reduce((so, each) => so + each.clicks, 0),
				}))
				.sort((a, b) => a.day.localeCompare(b.day));
			const add = go("Add a placement", { view: "placements", id: "new", given: { site_id: String(id) } });
			return {
				panels: [
					{
						label: "Placements",
						blocks: [heading("Placements", add), placementTable(its, all, details.lately ?? new Map())],
					},
					{
						label: "Setup",
						blocks:
							its.length === 0
								? [{ type: "section", text: "Add a placement first. Its code is here then, to paste in your email.", accessory: add } as Block]
								: its.length === 1
									? mailPanel(its[0], all, server).blocks
									: [
											{ type: "section", text: "Each placement has a code of its own:" } as Block,
											{ type: "actions", elements: its.map((each) => go(each.name, { view: "placements", id: each.id, tab: IN_EMAIL })) } as Block,
										],
					},
					{
						label: "Results",
						blocks: [
							heading(`The last ${LATELY} days`),
							...(did.length === 0
								? [{ type: "context", text: "No picture of it was loaded yet." } as Block]
								: [
										stats([
											{ label: "Loads", value: sum("served").toLocaleString("en-US") },
											{ label: "Clicks", value: sum("clicks").toLocaleString("en-US") },
										]),
										...chart(daily, "email"),
										{ type: "actions", elements: [go("Open reports", { view: "reports" })] } as Block,
									]),
						],
					},
					...(one.sold_with === 0 ? [{ label: "For sponsors", blocks: selling(one, all, server, today) }] : []),
					{ label: "Settings", blocks: [form] },
				],
			};
		}
		case "packages": {
			const one = all.packages.find((each) => each.id === id) as Package;
			const did = details.lately ?? new Map();
			return {
				panels: [
					{ label: "Settings", blocks: [form] },
					{ label: "Is the price right?", blocks: [...pricing(one, did, day), ...history(all, did, one, day)] },
					{ label: "Proposals", blocks: details.proposals ? proposing("packages", id, details.proposals, all, given, server, day) : [] },
				],
			};
		}
		case "flights": {
			const flight = all.flights.find((one) => one.id === id) as Flight;
			const [its] = details.audit?.all ?? [];
			const reported = details.reported ?? [];
			const daily = table(
				[{ key: "day", label: "Day" }, ...RATED],
				details.days.map((one) => ({ day: brief(one.day), by: { day: one.day }, ...counts(total([{ ...one, placement_id: flight.placement_id }], all)) })),
				"Nothing counted yet.",
			);
			return {
				panels: [
					{
						label: "Results",
						blocks: [
							...(its ? auditOf(its) : []),
							...(reported.length > 0
								? [
										heading("Reported by readers"),
										{
											type: "section",
											text: `In the last ${REPORTED_DAYS} days, readers pressed its label and said: ${sayReported(reported)}. Each is one showing, and nothing says who it was. Nothing was changed: look at the ad and its link.`,
										} as Block,
									]
								: []),
							heading("Day by day"),
							...chart(details.days, channels(all.placements)(flight)),
							...(details.days.length > MOST_DAYS
								? [
										{
											type: "accordion",
											label: `Each of the ${details.days.length} days`,
											block_id: `days-${id}`,
											default_open: false,
											blocks: [daily],
										} as Block,
									]
								: [daily]),
						],
					},
					{ label: "Its ads", blocks: turning(flight, all, details.ads ?? []) },
					{
						label: "Settings",
						blocks: [
							form,
							{
								type: "accordion",
								label: `Pages, readers and hours: ${where(flight, all)}`,
								block_id: `rules-${id}-${all.version}`,
								default_open: false,
								blocks: [
									{
										type: "form",
										block_id: `rules-form-${id}-${all.version}`,
										fields: ruleFields(all, { ...flight, ...given }),
										submit: { label: "Save pages, readers and hours", action_id: `save:flights:${id}` },
									},
								],
							},
						],
					},
				],
			};
		}
	}
	return undefined;
}

/** The sites an ad is booked on. */
const sitesOf = (creative: Creative, all: Records): Site[] => {
	const its = all.flights.filter((one) => holds(one, creative.id));
	return all.sites.filter((site) => its.some((one) => all.placements.some((each) => each.id === one.placement_id && each.site_id === site.id)));
};

/** What is wrong with an "Advertise here" ad where it is booked now. */
const leadsNowhere = (creative: Creative, all: Records): string[] => {
	const isHouse = all.flights.some((one) => one.tier === "house" && holds(one, creative.id));
	return isHouse ? sitesOf(creative, all).flatMap((site) => offerProblems(creative.url, "house", site)) : [];
};

export function record(
	view: Table,
	id: number,
	all: Records,
	stood: Stood[],
	details: Details,
	given: Record<string, string>,
	server: string,
	today: Today,
	now: number,
	tab?: string,
): Block[] {
	const name = named(all);
	const flight = view === "flights" ? stood.find((one) => one.id === id) : undefined;
	const mention = view === "mentions" ? all.mentions.find((one) => one.id === id) : undefined;
	const order = all.orders.find((one) => one.id === (view === "orders" ? id : (flight ?? mention)?.order_id));
	/** The day it is where the record belongs. */
	const day =
		view === "sites" || view === "emails"
			? today.site(id)
			: view === "placements"
				? today.placement(id)
				: view === "packages" || view === "codes" || view === "prospects"
					? today.site((all[view] as { id: number; site_id: number }[]).find((one) => one.id === id)?.site_id ?? 0)
					: flight
						? today.placement(flight.placement_id)
						: mention
							? today.site(mention.site_id)
							: order
								? today.order(order.id)
								: today.any;
	const title = {
		sites: () => all.sites.find((one) => one.id === id)?.name,
		emails: () => all.sites.find((one) => one.id === id)?.name,
		sponsors: () => name.sponsor(id),
		creatives: () => name.creative(all.creatives.find((one) => one.id === id) as Creative),
		placements: () => name.placement(all.placements.find((one) => one.id === id) as Placement),
		packages: () => all.packages.find((one) => one.id === id)?.name,
		codes: () => all.codes.find((one) => one.id === id)?.code,
		prospects: () => all.prospects.find((one) => one.id === id)?.name,
		orders: () => name.order(order as Order),
		flights: () =>
			`${name.sponsor((order as Order).sponsor_id)} in ${name.placement(all.placements.find((one) => one.id === flight?.placement_id) as Placement)}`,
		mentions: () => `${order ? name.sponsor(order.sponsor_id) : "A sponsor"}: ${name.mention(mention as Mention)}`,
	}[view]();

	const buttons: ActionElement[] = [go(`All ${view}`, { view })];
	if (view === "orders" && order?.status === "authorized" && !order.archived)
		buttons.push({ type: "button", action_id: "pause", label: "Pause everywhere", value: id, style: "danger" });
	if (view === "orders" && order?.status === "paused") buttons.push({ type: "button", action_id: "resume", label: "Resume", value: id, style: "primary" });
	if ((view === "flights" || view === "mentions") && order) buttons.push(go("Open its order", { view: "orders", id: order.id }));
	if (view === "creatives" || view === "sites") buttons.push(library(server));
	const mailed = view === "placements" ? all.emails.find((one) => one.id === all.placements.find((each) => each.id === id)?.site_id) : undefined;
	if (mailed) buttons.push(go("Open its email", { view: "emails", id: mailed.id }));
	const creative = view === "creatives" ? all.creatives.find((one) => one.id === id) : undefined;
	const missing = creative?.format === "html" && details.code ? codeNotes(details.code.html) : [];
	const sold = view === "packages" ? packageProblems(all.packages.find((one) => one.id === id) as Package, all.placements, day, all.sites) : [];

	const put = isArchivable(view)
		? { view, on: (all[view] as { id: number; archived: number }[]).some((one) => one.id === id && one.archived === 1) }
		: undefined;
	const form: Block = {
		type: "form",
		block_id: `${view}-${id}-${details.templates?.filled?.which ?? ""}-${all.version}`,
		fields: fields(view, all, id, { ...(details.code && { html: details.code.html }), ...given }, day, details.images),
		submit: { label: "Save", action_id: `save:${view}:${id}` },
	};
	// What was changed, and the ways to put it away: at the end, because they are rarely what someone came for.
	const past: Block[] = [
		...(details.notes ? [...noting(view, id, details.notes, given), heading("Changes")] : []),
		table(
			[
				{ key: "at", label: "When", format: "relative_time" },
				{ key: "what", label: "What" },
				{ key: "actor", label: "Who" },
			],
			details.changes.map((one) => ({
				at: new Date(one.at * 1000).toISOString(),
				what: one.what,
				actor: byWhom(one),
			})),
			"No changes yet.",
		),
		{
			type: "actions",
			elements: [
				...(put && !put.on
					? [{ type: "button", action_id: "archive", label: `Archive this ${ONE[view]}`, style: "secondary", value: { view, id } } as ActionElement]
					: []),
				...(view === "sponsors"
					? [
							{
								type: "button",
								action_id: "forget",
								label: "Remove personal details",
								style: "danger",
								value: id,
								confirm: {
									title: "Remove their personal details?",
									text: "Their contacts, their address for invoices, your notes, the proposals to them, the emails they were sent, the names on insertion orders, your notes to each other about them, their orders and ads, and the email and message in their requests, are deleted here and in the change log. Their address goes from their invoices too, so save those first if you have to keep them as they were sent. Their name, orders, ads and totals stay. If their name is a person’s, change it here afterwards: it then goes from old invoices, insertion orders and the change log too. It can’t be undone.",
									confirm: "Remove",
									deny: "Cancel",
									style: "danger",
								},
							} as ActionElement,
						]
					: []),
				{
					type: "button",
					action_id: "delete",
					label: `Delete this ${ONE[view]}`,
					style: "danger",
					value: { view, id },
					confirm: {
						title: `Delete this ${ONE[view]}?`,
						text: "It can’t be brought back. A record that is in use or has counts is kept.",
						confirm: "Delete",
						deny: "Cancel",
						style: "danger",
					},
				},
			],
		},
	];
	const its = tabbed(view, id, all, stood, details, server, given, today, day, form);
	const kept = view === "packages" || view === "creatives" || view === "sites" ? asTemplate(view, id, all) : [];
	const offered = view === "sites" && details.templates ? starting(view, id, details.templates) : [];
	for (const panel of its?.panels ?? []) if (panel.label === "Settings") panel.blocks = [...offered, ...panel.blocks, ...kept];
	const panels = its && [...its.panels, { label: NOTES, blocks: past }].filter((one) => one.blocks.length > 0);
	const first = panels?.findIndex((one) => one.label === (tab ?? its?.first)) ?? -1;
	const tabs = panels && ({ type: "tab", block_id: `tabs-${view}-${id}`, panels, ...(first > 0 && { default_tab: first }) } as Block);
	const problems = flight?.problems ?? (creative ? [...creativeProblems(creative), ...leadsNowhere(creative, all)] : []);
	const pausing = creative ? sitesOf(creative, all).filter((site) => isStopped(creative, site)) : [];
	const notes = [
		...(flight?.notes ?? (creative ? notesOn(creative) : [])),
		...(pausing.length > 0 ? [`It is paused on ${pausing.map((site) => site.name).join(" and ")} until the page answers again.`] : []),
	];
	return [
		{ type: "header", text: title ?? "" },
		{ type: "actions", elements: buttons },
		...(put?.on
			? [
					{
						type: "banner",
						variant: "default",
						title: "It is archived",
						description: "It is out of the lists and stays in the reports. Bring it back to change it.",
					} as Block,
					{ type: "actions", elements: [{ type: "button", action_id: "bring-back", label: "Bring it back", style: "primary", value: { view, id } }] } as Block,
				]
			: []),
		...(problems.length > 0
			? [{ type: "banner", variant: "alert", title: flight?.some ? "Not every ad shows" : "It doesn’t run", description: problems.join(" ") } as Block]
			: []),
		...(notes.length > 0 ? [{ type: "banner", variant: "alert", title: "Something needs a look", description: notes.join(" ") } as Block] : []),
		...(creative && deadIn(creative).length > 0
			? [
					{
						type: "actions",
						elements: [
							{ type: "link", label: "Open its link", appearance: "secondary", target: { kind: "external", url: deadIn(creative)[0].url } },
							{ type: "button", action_id: "link-works", label: "The link works", value: id, style: "secondary" },
						],
					} as Block,
				]
			: []),
		...(view === "orders" || view === "flights"
			? doubled(
					all.flights.filter((one) => (view === "orders" ? one.order_id : one.id) === id),
					all,
					now,
				)
			: []),
		...(view === "orders" && order ? besideWhole(order, all) : []),
		...(view === "orders" && order && lapsed(order, day)
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Its hold has ended",
						description: `It held its days until ${brief(order.held_until)}, so they are free for others. Choose a later day to hold them again, or authorize it.`,
					} as Block,
				]
			: []),
		...(sold.length > 0 ? [{ type: "banner", variant: "alert", title: "Sponsors don’t see it", description: sold.join(" ") } as Block] : []),
		...(missing.length > 0 ? [{ type: "banner", variant: "default", title: "What this ad loads", description: missing.join(" ") } as Block] : []),
		...(flight
			? [
					stats([
						{ label: "Now", value: flight.state },
						...didStats(total([flight], all), channels(all.placements)(flight) === "email").map((one, at) => ({
							...one,
							...(at === 0 && flight.goal > 0 && { description: `of ${flight.goal.toLocaleString("en-US")}` }),
						})),
					]),
				]
			: []),
		...(sayMail(details.mail) ? [{ type: "banner", variant: "default", title: "In emails", description: sayMail(details.mail) } as Block] : []),
		...(view === "prospects" ? pitching(all.prospects.find((one) => one.id === id) as Prospect, all, given, day) : []),
		...(view === "codes" ? coding(all.codes.find((one) => one.id === id) as Discount, all, day, server) : []),
		...(tabs
			? [tabs]
			: [
					form,
					...related(view, id, all, details, server),
					{ type: "accordion", label: "Changes, and deleting it", block_id: `past-${view}-${id}`, default_open: false, blocks: past } as Block,
				]),
	];
}
