/**
 * Flight's screens, as Block Kit: a list and a form for each kind of record,
 * and an overview. Pure: plugin.ts reads the records and saves the changes.
 *
 * A form's submit action names what it saves (`save:orders:12`). Its block_id
 * holds the newest change's ID: the admin keeps what was typed while a block's
 * ID stays the same, so a form that couldn't be saved stays filled in, and one
 * that was saved starts again from the record.
 */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { clashes, FOREVER, type Held, held, type Spot, type Taken, taken, within } from "./availability.ts";
import { DEFAULT_FORMATS, creativeProblems, FORMATS, IMAGE_KEY, LIMITS, shapeNote, SIZES } from "./creative.ts";
import { CEILING } from "./count.ts";
import { type Reason, TIERS } from "./engine.ts";
import type { Tested } from "./inspect.ts";
import type { Image } from "./library.ts";
import { fromUnits, KINDS, PAYMENTS, priceIn, STATUSES, TIER_NAMES } from "./orders.ts";
import { DEVICES, type Page, parts, writePages } from "./pages.ts";
import { FRAGMENT, PREVIEW_DAYS } from "./preview.ts";
import { money as worth, NOTE, percent, type Report, type Row, sum } from "./report.ts";
import { packageProblems } from "./requests.ts";
import type { Change, Creative, Day, Flight, ONE, Order, Package, Placement, Records, SponsorRequest, Standing, Table } from "./store.ts";
import { cutOff, MOST, standing } from "./store.ts";
import { addDays, dayIn } from "./time.ts";
import { UPSTREAM, VERSION } from "./updates.ts";

export type View = "overview" | "calendar" | "requests" | "reports" | "test" | "claude" | Table;

/** The pages in the admin's menu, in order. */
export const PAGES: { view: View; label: string; icon: string }[] = [
	{ view: "overview", label: "Overview", icon: "chart" },
	{ view: "requests", label: "Requests", icon: "bell" },
	{ view: "calendar", label: "Calendar", icon: "calendar" },
	{ view: "orders", label: "Orders", icon: "file" },
	{ view: "flights", label: "Flights", icon: "send" },
	{ view: "creatives", label: "Creatives", icon: "image" },
	{ view: "sponsors", label: "Sponsors", icon: "users" },
	{ view: "placements", label: "Placements", icon: "grid" },
	{ view: "packages", label: "Packages", icon: "tag" },
	{ view: "sites", label: "Sites", icon: "globe" },
	{ view: "test", label: "Test a request", icon: "search" },
	{ view: "reports", label: "Reports", icon: "chart" },
	{ view: "claude", label: "Claude", icon: "link" },
];

/** What a screen shows: a page, one record on it, or a new one with some fields filled in. */
export interface Place {
	view: View;
	id?: number | "new";
	given?: Record<string, string>;
}

/** What only one record's screen reads. */
export interface Details {
	changes: Change[];
	days: Day[];
	/** The media library's pictures, newest first, on a creative's screen. */
	images: Image[];
	/** On the Reports screen. */
	report?: Report;
	/** On the screen that tests a request. Null when there is no placement to test. */
	tested?: Tested | null;
	/** On the Requests screen: whether emails can be sent, and why the latest wasn't. */
	emails?: { on: boolean; error: string };
	/** The creative's preview token, while its link works. */
	preview?: string;
	/** The version there is, on the Overview, when it is newer than this one. */
	newer?: string;
}

const ENDS_SOON = 14;

const NAMES: Record<Table, (typeof ONE)[Table]> = { sites: "site", placements: "placement", packages: "package", sponsors: "sponsor", creatives: "creative", orders: "order", flights: "flight" };
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

const go = (label: string, place: Place, style: "primary" | "secondary" = "secondary"): ActionElement => ({ type: "button", action_id: `go:${place.view}`, label, value: place, style });
const options = (names: Record<string, string>) => Object.entries(names).map(([value, label]) => ({ value, label }));
const when = (starts: string, ends: string) => (ends === "" ? `From ${starts}` : `${starts} to ${ends}`);

function named(all: Records) {
	const sponsor = (id: number) => all.sponsors.find((one) => one.id === id)?.name ?? `Sponsor ${id}`;
	const order = (one: Order) => `#${one.id} ${one.name || `${sponsor(one.sponsor_id)}, ${KINDS[one.kind] ?? one.kind}`}`;
	const creative = (one: Creative) => one.name || one.title || one.desc || one.alt || `Creative ${one.id}`;
	const placement = (one: Placement) => `${all.sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`;
	return { sponsor, order, creative, placement };
}

function money({ amount, currency }: Pick<Order, "amount" | "currency">): string {
	return amount === null ? "" : `${fromUnits(amount, currency)} ${currency}`;
}

/** Every page a flight can be for. With more than one site that has some, each says whose it is. */
function pageNames(all: Records): Map<string, string> {
	const sites = all.sites.filter((site) => site.pages.length > 0);
	const names = new Map<string, string>();
	for (const site of sites) {
		for (const { key, name } of site.pages as Page[]) if (!names.has(key)) names.set(key, sites.length > 1 ? `${site.name}: ${name}` : name);
	}
	return names;
}

/** Where a flight shows within its placement, in a few words. */
function where(flight: Flight, all: Records): string {
	const names = pageNames(all);
	const said = (stored: string) => {
		const keys = parts(stored);
		return keys.length > 3 ? `${keys.length} pages` : keys.map((key) => names.get(key) ?? key).join(", ");
	};
	const pages = flight.pages === "" ? "Every page" : said(flight.pages);
	const except = flight.except_pages === "" ? "" : ` except ${said(flight.except_pages)}`;
	const devices = flight.devices === "" ? "" : `, ${parts(flight.devices).map((one) => DEVICES[one].toLowerCase()).join(" and ")} only`;
	return pages + except + devices;
}

const NUMBERS = [
	{ key: "served", label: "Served", format: "number" as const },
	{ key: "seen", label: "Seen", format: "number" as const },
	{ key: "clicks", label: "Clicks", format: "number" as const },
];

function total(flights: Flight[]) {
	const sum = (name: "served" | "seen" | "clicks") => flights.reduce((so, one) => so + one[name], 0);
	return { served: sum("served"), seen: sum("seen"), clicks: sum("clicks") };
}

/** Names in a row: Ada, Bo and Cy. */
const listed = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const today = (placement: Placement | undefined, all: Records, now: number): string => dayIn(now, all.sites.find((one) => one.id === placement?.site_id)?.time_zone ?? "UTC");
const until = ({ starts, ends }: { starts: string; ends: string }): string => when(starts, ends === FOREVER ? "" : ends);
const atOnce = (room: number): string => (room === 0 ? "Any number of sponsors at once" : room === 1 ? "One sponsor at a time" : `${room} sponsors at once`);

/** Why some days are taken, and by whom. */
function clashing(spans: Taken[], tier: string, placement: Placement, all: Records): string {
	const name = named(all);
	const said = spans.slice(0, 3).map((one) => `${listed(one.by.map(name.sponsor))}: ${until(one)}.`).join(" ");
	const alone = tier === "exclusive" || spans.some((one) => held(all).some((other) => other.tier === "exclusive" && other.placement === placement.id && one.by.includes(other.sponsor) && other.starts <= one.ends && one.starts <= other.ends));
	return `${name.placement(placement)} is also booked by ${said}${spans.length > 3 ? " And later." : ""} ${alone ? "An Exclusive flight takes the whole placement on its pages." : `It takes ${placement.room === 1 ? "one sponsor" : `${placement.room} sponsors`} at once.`}`;
}

/** What one flight is in the way of, in words, or empty. */
function clash(flight: Flight, all: Records, now: number): string {
	const placement = all.placements.find((one) => one.id === flight.placement_id);
	const spans = placement ? clashes(flight.id, all, today(placement, all, now)) : [];
	return placement && spans.length > 0 ? clashing(spans, flight.tier, placement, all) : "";
}

/** Bookings that are in each other's way, on the screen of any of them. It is a warning: they all run. */
function doubled(flights: Flight[], all: Records, now: number): Block[] {
	const said = [...new Set(flights.map((one) => clash(one, all, now)).filter(Boolean))];
	return said.length > 0 ? [{ type: "banner", variant: "alert", title: "Booked over another sponsor", description: said.join(" ") }] : [];
}

/** A list. Opening a record comes first, so it is in reach on a phone. */
function table(columns: { key: string; label: string; format?: "badge" | "number" | "element" | "relative_time" }[], rows: Record<string, unknown>[], empty: string): Block {
	return { type: "table", page_action_id: "list", empty_text: empty, columns, rows };
}
const OPEN = { key: "open", label: "", format: "element" as const };

type Stood = Flight & Standing;

function flightTable(flights: Stood[], all: Records, empty: string): Block {
	const name = named(all);
	return table(
		[OPEN, { key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, { key: "state", label: "Now", format: "badge" }, { key: "tier", label: "Tier" }, { key: "where", label: "Pages" }, { key: "dates", label: "Dates" }, ...NUMBERS, { key: "goal", label: "Goal" }, { key: "problems", label: "Problems" }],
		flights.map((one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			const placement = all.placements.find((each) => each.id === one.placement_id);
			return {
				open: go("Open", { view: "flights", id: one.id }),
				sponsor: order ? name.sponsor(order.sponsor_id) : "",
				placement: placement ? name.placement(placement) : "",
				state: one.state,
				tier: TIER_NAMES[one.tier] ?? one.tier,
				where: where(one, all),
				dates: when(one.starts, one.ends),
				served: one.served,
				seen: one.seen,
				clicks: one.clicks,
				goal: one.goal > 0 ? `${Math.floor((one.served / one.goal) * 100)}% of ${one.goal}` : "",
				problems: one.problems.join(" "),
			};
		}),
		empty,
	);
}

function orderTable(orders: Order[], all: Records): Block {
	const name = named(all);
	return table(
		[OPEN, { key: "order", label: "Order" }, { key: "sponsor", label: "Sponsor" }, { key: "status", label: "Status", format: "badge" }, { key: "kind", label: "Kind" }, { key: "amount", label: "Amount" }, { key: "payment", label: "Payment" }, { key: "dates", label: "Dates" }, { key: "flights", label: "Flights", format: "number" }, ...NUMBERS],
		orders.map((one) => {
			const flights = all.flights.filter((flight) => flight.order_id === one.id);
			return {
				open: go("Open", { view: "orders", id: one.id }),
				order: name.order(one),
				sponsor: name.sponsor(one.sponsor_id),
				status: STATUSES[one.status] ?? one.status,
				kind: KINDS[one.kind] ?? one.kind,
				amount: money(one),
				payment: one.payment === "" ? "" : (PAYMENTS[one.payment] ?? one.payment),
				dates: when(one.starts, one.ends),
				flights: flights.length,
				...total(flights),
			};
		}),
		"No orders yet.",
	);
}

function creativeTable(creatives: Creative[], all: Records): Block {
	const name = named(all);
	return table(
		[OPEN, { key: "creative", label: "Creative" }, { key: "format", label: "Kind" }, { key: "sponsor", label: "Sponsor" }, { key: "link", label: "Link" }, { key: "flights", label: "Flights", format: "number" }, ...NUMBERS, { key: "problems", label: "Problems" }],
		creatives.map((one) => {
			const flights = all.flights.filter((flight) => flight.creative_id === one.id);
			return { open: go("Open", { view: "creatives", id: one.id }), creative: name.creative(one), format: FORMATS[one.format] ?? one.format, sponsor: name.sponsor(one.sponsor_id), link: one.url, flights: flights.length, ...total(flights), problems: creativeProblems(one).join(" ") };
		}),
		"No creatives yet.",
	);
}

function placementTable(placements: Placement[], all: Records): Block {
	const name = named(all);
	return table(
		[OPEN, { key: "placement", label: "Placement" }, { key: "key", label: "Key" }, { key: "how", label: "Where it goes" }, { key: "takes", label: "Takes" }, { key: "room", label: "At once" }, { key: "state", label: "State", format: "badge" }, { key: "flights", label: "Flights", format: "number" }, ...NUMBERS],
		placements.map((one) => {
			const flights = all.flights.filter((flight) => flight.placement_id === one.id);
			return { open: go("Open", { view: "placements", id: one.id }), placement: name.placement(one), key: one.key, how: one.selector === "" ? "Marked by hand" : `Next to ${one.selector}`, takes: parts(one.formats).map((format) => (format === "banner" ? `Banner ${parts(one.sizes).join(", ")}` : FORMATS[format])).join(", "), room: one.room === 0 ? "Any number" : one.room, state: one.enabled ? "On" : "Off", flights: flights.length, ...total(flights) };
		}),
		"No placements yet.",
	);
}

function packageTable(packages: Package[], all: Records): Block {
	return table(
		[OPEN, { key: "name", label: "Package" }, { key: "site", label: "Site" }, { key: "state", label: "State", format: "badge" }, { key: "days", label: "Days", format: "number" }, { key: "amount", label: "Price" }, { key: "placements", label: "Placements" }, { key: "pages", label: "Pages" }, { key: "problems", label: "Problems" }],
		packages.map((one) => ({
			open: go("Open", { view: "packages", id: one.id }),
			name: one.name,
			site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
			state: one.enabled ? "On" : "Off",
			days: one.days,
			amount: money(one) || "On request",
			placements: all.placements.filter((placement) => parts(one.placements).includes(String(placement.id))).map((placement) => placement.name).join(", "),
			pages: one.pages === "" ? "Every page" : `${one.choose ? "One of " : ""}${parts(one.pages).length > 3 ? `${parts(one.pages).length} pages` : parts(one.pages).map((key) => pageNames(all).get(key) ?? key).join(", ")}`,
			problems: packageProblems(one, all.placements).join(" "),
		})),
		"No packages yet.",
	);
}

const ANSWERED: Record<SponsorRequest["status"], string> = { new: "Waiting", booked: "Booked", declined: "Declined" };

function requestTable(requests: SponsorRequest[], all: Records): Block {
	return table(
		[OPEN, { key: "sponsor", label: "From" }, { key: "status", label: "Status", format: "badge" }, { key: "package", label: "Package" }, { key: "site", label: "Site" }, { key: "dates", label: "Dates" }, { key: "at", label: "Sent", format: "relative_time" }],
		requests.map((one) => ({ open: go("Open", { view: "requests", id: one.id }), sponsor: one.sponsored, status: ANSWERED[one.status], package: one.package, site: all.sites.find((site) => site.id === one.site_id)?.name ?? "", dates: when(one.starts, one.ends), at: new Date(one.at * 1000).toISOString() })),
		"No requests yet.",
	);
}

/** Where sponsors ask, for a site that takes requests. */
const sponsorAddress = (site: Records["sites"][number], server: string): string => `${server}/${site.key}/sponsor`;

/** What sponsors asked for, or one request and the two answers to it. */
function requests(id: Place["id"], all: Records, { changes, emails }: Details, given: Record<string, string>, server: string, now: number): Block[] {
	const one = all.requests.find((each) => each.id === id);
	const site = all.sites.find((each) => each.id === one?.site_id);
	if (!one || !site) {
		const open = all.sites.filter((each) => each.enabled && each.selling);
		return [
			{ type: "header", text: "Requests" },
			{ type: "context", text: open.length > 0 ? `Sponsors ask here: ${open.map((each) => sponsorAddress(each, server)).join(", ")}` : "No site has a page for sponsors yet. Add a package, then turn the page on in the site’s own screen." },
			...(emails?.error ? [{ type: "banner", variant: "alert", title: "An email about a request couldn’t be sent", description: `Flight tries again for two days. The mail service said: ${emails.error}` } as Block] : []),
			{ type: "context", text: emails?.on ? "New requests are emailed to every administrator." : "New requests aren’t emailed yet, so look here. The README says how to turn emails on." },
			requestTable(all.requests, all),
		];
	}
	const known = all.sponsors.find((each) => each.name.toLowerCase() === one.sponsored.toLowerCase());
	// Someone else may have been booked since it was sent. Its own sponsor's bookings are in nobody's way.
	const full = all.placements
		.filter((placement) => one.status !== "booked" && parts(one.placements).includes(String(placement.id)))
		.flatMap((placement) => {
			const spot: Spot = { sponsor: known?.id ?? 0, placement: placement.id, tier: "paid", pages: parts(one.pages), except: [], devices: [] };
			const spans = within(taken(spot, held(all), placement.room), { starts: one.starts > today(placement, all, now) ? one.starts : today(placement, all, now), ends: one.ends });
			return spans.length > 0 ? [clashing(spans, spot.tier, placement, all)] : [];
		});
	const pages = pageNames(all);
	const note: FormField = { type: "text_input", action_id: "reply", label: "Note to the sponsor (optional). It shows on their private page", multiline: true, initial_value: given.reply ?? "" };
	const answer: Block[] = [
		...(known ? [{ type: "banner", variant: "default", title: "You already have a sponsor with this name", description: `Anyone can type any name. Before you book it under ${known.name}, compare the email with the contact you have: ${known.contact || "none"}.` } as Block] : []),
		{
			type: "form",
			block_id: `book-${one.id}-${all.version}`,
			fields: [
				{ type: "select", action_id: "sponsor", label: "Book it for", options: [{ value: "new", label: `A new sponsor: ${one.sponsored}` }, ...all.sponsors.map((each) => ({ value: String(each.id), label: each.name }))], initial_value: given.sponsor ?? "new" },
				note,
			],
			submit: { label: "Make it a draft booking", action_id: `answer:book:${one.id}` },
		},
		...(one.status === "new" ? [{ type: "accordion", label: "Decline it", block_id: `no-${one.id}-${all.version}`, default_open: false, blocks: [{ type: "form", block_id: `decline-${one.id}-${all.version}`, fields: [note], submit: { label: "Decline", action_id: `answer:decline:${one.id}` } }] } as Block] : []),
	];
	return [
		{ type: "header", text: `Request from ${one.sponsored}` },
		{ type: "actions", elements: [go("All requests", { view: "requests" }), ...(one.order_id !== null && all.orders.some((each) => each.id === one.order_id) ? [go("Open its order", { view: "orders", id: one.order_id }, "primary")] : [])] },
		{ type: "context", text: `${ANSWERED[one.status]}. Someone wrote this on ${site.name}’s page for sponsors, and nobody has checked who they are.` },
		...(full.length > 0 ? [{ type: "banner", variant: "alert", title: "Its days are no longer free", description: full.join(" ") } as Block] : []),
		table(
			[{ key: "what", label: "" }, { key: "said", label: "" }],
			[
				["Package", one.package],
				["Pages", parts(one.pages).map((key) => pages.get(key) ?? key).join(", ")],
				["Dates", when(one.starts, one.ends)],
				["Price", one.amount === null ? "On request" : priceIn(one.amount, one.currency)],
				["Message", one.desc],
				["Link text", one.ctatext],
				["Opens", one.url],
				["Email", one.email],
				["Website", one.website],
				["They added", one.note],
				["You answered", one.reply],
			]
				.filter(([, said]) => said !== "")
				.map(([what, said]) => ({ what, said })),
			"",
		),
		...(one.status === "booked" ? [] : answer),
		{ type: "section", text: "Their private page. Nothing is emailed to them, so send it again if they lose it:" },
		{ type: "code", language: "jsonc", code: `${sponsorAddress(site, server)}/${one.key}` },
		...(changes.length > 0 ? [{ type: "context", text: changes.map((each) => `${each.what} by ${each.actor}${each.via === "mcp" ? ", through MCP" : ""}, ${new Date(each.at * 1000).toISOString().slice(0, 10)}.`).join(" ") } as Block] : []),
		{
			type: "actions",
			elements: [{ type: "button", action_id: "delete", label: "Delete this request", style: "danger", value: { view: "requests", id: one.id }, confirm: { title: "Delete this request?", text: "What they sent is deleted and their private page stops working. A booking made from it stays.", confirm: "Delete", deny: "Cancel", style: "danger" } }],
		},
	];
}

/** What each kind of record needs before one can be made. */
const NEEDS: Partial<Record<Table, Table[]>> = { placements: ["sites"], packages: ["placements"], creatives: ["sponsors"], orders: ["sponsors"], flights: ["orders", "creatives", "placements"] };

function list(view: Table, all: Records, stood: Stood[], server: string): Block[] {
	const missing = (NEEDS[view] ?? []).find((one) => all[one].length === 0);
	const heading: Block = { type: "header", text: capital(view) };
	const add: Block = missing
		? { type: "section", text: `Add a ${NAMES[missing]} first.`, accessory: go(`Add a ${NAMES[missing]}`, { view: missing, id: "new" }, "primary") }
		: { type: "actions", elements: [go(`Add ${view === "orders" ? "an" : "a"} ${NAMES[view]}`, { view, id: "new" }, "primary"), ...(view === "creatives" ? [library(server)] : [])] };
	const rows = {
		orders: () => orderTable(all.orders, all),
		flights: () => flightTable(stood, all, "No flights yet."),
		creatives: () => creativeTable(all.creatives, all),
		placements: () => placementTable(all.placements, all),
		packages: () => packageTable(all.packages, all),
		sponsors: () =>
			table(
				[OPEN, { key: "name", label: "Sponsor" }, { key: "website", label: "Website" }, { key: "orders", label: "Orders", format: "number" }, { key: "creatives", label: "Creatives", format: "number" }, ...NUMBERS],
				all.sponsors.map((one) => {
					const orders = all.orders.filter((order) => order.sponsor_id === one.id);
					const flights = all.flights.filter((flight) => orders.some((order) => order.id === flight.order_id));
					return { open: go("Open", { view: "sponsors", id: one.id }), name: one.name, website: one.website, orders: orders.length, creatives: all.creatives.filter((creative) => creative.sponsor_id === one.id).length, ...total(flights) };
				}),
				"No sponsors yet.",
			),
		sites: () =>
			table(
				[OPEN, { key: "name", label: "Site" }, { key: "domains", label: "Domains" }, { key: "state", label: "State", format: "badge" }, { key: "placements", label: "Placements", format: "number" }],
				all.sites.map((one) => ({ open: go("Open", { view: "sites", id: one.id }), name: one.name, domains: one.domains.join(", "), state: one.enabled ? "On" : "Off", placements: all.placements.filter((placement) => placement.site_id === one.id).length })),
				"No sites yet.",
			),
	}[view]();
	return [heading, add, rows];
}

/** The fields of a record's form, filled in from the record or from what a new one was given. */
function fields(view: Table, all: Records, id: number | "new", given: Record<string, string>, today: string, images: Image[]): FormField[] {
	const name = named(all);
	const record = id === "new" ? undefined : (all[view] as { id: number }[]).find((one) => one.id === id);
	// What was typed into a form that couldn't be saved comes back over the record.
	const old = { ...record, ...given } as Record<string, unknown>;
	const value = (field: string, or = "") => (old[field] === undefined || old[field] === null ? or : String(old[field]));
	const input = (field: string, label: string, more: { placeholder?: string; multiline?: boolean; or?: string } = {}): FormField => {
		const { or, ...rest } = more;
		return { type: "text_input", action_id: field, label, initial_value: value(field, or), ...rest };
	};
	const select = (field: string, label: string, choices: { value: string; label: string }[], or = choices[0]?.value ?? ""): FormField => ({ type: "select", action_id: field, label, options: choices, initial_value: value(field, or) });
	const records = <T extends { id: number }>(field: string, label: string, list: T[], said: (one: T) => string) =>
		select(field, label, list.map((one) => ({ value: String(one.id), label: said(one) })));
	const date = (field: string, label: string, or = ""): FormField => ({ type: "date_input", action_id: field, label, initial_value: value(field, or) });
	const toggle = (label: string, description: string, field = "enabled", or = "1"): FormField => ({ type: "toggle", action_id: field, label, description, initial_value: !["0", "false"].includes(value(field, or)) });
	const amount = (label: string, placeholder: string): FormField => {
		const kept = record as Order | Package | undefined;
		return { type: "text_input", action_id: "amount", label, placeholder, initial_value: given.amount ?? (kept && kept.amount !== null ? fromUnits(kept.amount, kept.currency) : "") };
	};

	switch (view) {
		case "sponsors":
			return [input("name", "Name"), input("website", "Website", { placeholder: "https://" }), input("contact", "Contact", { placeholder: "Who to write to" })];
		case "creatives": {
			const image = { field: "format", eq: "image" };
			const pictured = { field: "format", neq: "text" };
			const worded = { field: "format", neq: "banner" };
			const picture = (field: string, label: string, none: string, condition: FormField["condition"]): FormField => {
				const chosen = value(field);
				// One that was taken out of the library stays on the list, so saving never drops it.
				const gone = chosen !== "" && !images.some((one) => one.key === chosen) ? [{ value: chosen, label: "No longer in the media library" }] : [];
				return { ...select(field, label, [{ value: "", label: none }, ...gone, ...images.map((one) => ({ value: one.key, label: one.name }))]), condition };
			};
			return [
				select("format", "Kind", options(FORMATS)),
				records("sponsor_id", "Sponsor", all.sponsors, (one) => one.name),
				input("name", "Name, for your own lists", { placeholder: "Spring sale, leaderboard" }),
				input("sponsored", `Sponsor name, as readers see it (${LIMITS.sponsored} characters). A banner doesn’t show it, but sends it to your analytics`),
				{ ...input("title", `Headline (${LIMITS.title} characters)`), condition: image },
				{ ...input("desc", `Message (${LIMITS.desc} characters, optional on an image ad)`, { multiline: true }), condition: worded },
				{ ...input("ctatext", `Link text (${LIMITS.ctatext} characters)`), condition: worded },
				input("url", "Link", { placeholder: "https://" }),
				picture("img", "Image: 1200 by 628 for an image ad, or a banner at its own size or twice that", "No image yet", pictured),
				{ ...input("alt", "What the image shows, for people who can’t see it"), condition: pictured },
				picture("icon", "Sponsor’s icon, square (optional)", "No icon", image),
			];
		}
		case "orders":
			return [
				records("sponsor_id", "Sponsor", all.sponsors, (one) => one.name),
				input("name", "Name, for your own lists", { placeholder: "Spring campaign" }),
				select("kind", "Kind", options(KINDS)),
				select("status", "Status: only an Authorized order runs", options(STATUSES), "draft"),
				date("starts", "First day", today),
				date("ends", "Last day (leave empty for no end)"),
				amount("Amount", "750.00"),
				input("currency", "Currency", { or: "USD" }),
				select("payment", "Payment: for your records, it never stops a flight", options(PAYMENTS)),
				date("due", "Payment due"),
				input("reference", "Reference, such as an invoice number"),
			];
		case "flights": {
			const sponsored = <T extends { sponsor_id: number }>(one: T, said: string) => `${name.sponsor(one.sponsor_id)}: ${said}`;
			const order = all.orders.find((one) => one.id === Number(given.order_id));
			// A flight added from an order starts with that sponsor's own creatives and dates.
			const creatives = order ? all.creatives.filter((one) => one.sponsor_id === order.sponsor_id) : all.creatives;
			return [
				records("order_id", "Order", all.orders, (one) => sponsored(one, name.order(one))),
				records("creative_id", "Creative, from the same sponsor", creatives, (one) => sponsored(one, name.creative(one))),
				records("placement_id", "Placement", all.placements, name.placement),
				select("tier", "Tier: Exclusive wins over Paid, and Paid over House", TIERS.map((one) => ({ value: one, label: TIER_NAMES[one] })), order?.kind === "house" ? "house" : "paid"),
				{ type: "number_input", action_id: "share", label: "Share, against others in its tier", min: 1, max: 100, initial_value: Number(value("share", "1")) },
				{ type: "number_input", action_id: "goal", label: "Goal, in times served, spread over its days (0 is no goal: it runs to its last day)", min: 0, initial_value: Number(value("goal", "0")) },
				date("starts", "First day", order?.starts ?? today),
				date("ends", "Last day (leave empty for no end)", order?.ends ?? ""),
				toggle("On", "Turn it off to stop this one flight. To stop them all, pause the order."),
				// A flight there already has them in a form of their own, below this one.
				...(record ? [] : ruleFields(all, given)),
			];
		}
		case "placements": {
			const sizes = parts(value("sizes"));
			return [
				...(record ? [] : [records("site_id", "Site", all.sites, (one) => one.name)]),
				input("name", "Name", { placeholder: "Article sidebar" }),
				...(record ? [] : [input("key", "Key, for the page’s code (left empty, it comes from the name; it can’t be changed later)", { placeholder: "article-sidebar" })]),
				input("selector", "Element it goes next to, as a CSS selector (leave empty to mark the spot by hand)", { placeholder: "article h2" }),
				select("position", "Where, next to that element", options({ afterend: "After it", beforebegin: "Before it", afterbegin: "Inside it, first", beforeend: "Inside it, last" }), "afterend"),
				{ type: "checkbox", action_id: "formats", label: "Kinds of ad it takes", options: options(FORMATS), initial_value: parts(value("formats", DEFAULT_FORMATS.join(","))) },
				{ type: "checkbox", action_id: "sizes", label: "Banner sizes: each page shows only those it has room for", options: options(SIZES), initial_value: sizes.filter((one) => one in SIZES) },
				{ type: "text_input", action_id: "other_sizes", label: "Other banner sizes, separated by commas", placeholder: "600x120", initial_value: given.other_sizes ?? sizes.filter((one) => !(one in SIZES)).join(", ") },
				{ type: "number_input", action_id: "room", label: "Sponsors at once: the calendar and the page for sponsors call a day full at this many (0 is any number). House ads don’t count", min: 0, max: 100, initial_value: Number(value("room", "1")) },
				toggle("On", "Off shows nothing here."),
			];
		}
		case "packages": {
			const names = pageNames(all);
			const chosen = parts(value("pages"));
			for (const key of chosen) if (!names.has(key)) names.set(key, `${key} (no longer on the site’s list)`);
			const pages: FormField[] = [
				{ type: "checkbox", action_id: "pages", label: "Pages it is for (none ticked is every page)", options: options(Object.fromEntries(names)), initial_value: chosen },
				toggle("The sponsor picks one of these pages", "For selling pages one by one, such as one category for a month.", "choose", "0"),
			];
			return [
				input("name", "Name, as sponsors see it", { placeholder: "Sidebar for a month" }),
				input("about", "Description, as sponsors see it (optional)", { multiline: true }),
				{ type: "checkbox", action_id: "placements", label: "Placements, all of one site. Sponsors see their names", options: all.placements.map((one) => ({ value: String(one.id), label: name.placement(one) })), initial_value: parts(value("placements")) },
				...(names.size > 0 ? pages : []),
				{ type: "number_input", action_id: "days", label: "Days it runs", min: 1, max: 366, initial_value: Number(value("days", "30")) },
				amount("Price (leave empty to agree on one)", "750.00"),
				input("currency", "Currency", { or: "USD" }),
				toggle("On", "Off takes it off the page. Requests already sent stay as they are."),
			];
		}
		case "sites": {
			const site = record as Records["sites"][number] | undefined;
			return [
				input("name", "Name", { placeholder: "Example Magazine" }),
				...(record ? [] : [input("key", "Key, for its script’s address (left empty, it comes from the name; it can’t be changed later)", { placeholder: "example-magazine" })]),
				{ type: "text_input", action_id: "domains", label: "Domains, separated by commas. Each covers its www address too", placeholder: "example.com", initial_value: given.domains ?? site?.domains.join(", ") ?? "" },
				input("time_zone", "Time zone, such as Europe/Paris", { or: all.sites[0]?.time_zone ?? "UTC" }),
				input("label", "Label over every message", { or: "Sponsored" }),
				{ type: "text_input", action_id: "pages", label: "Pages and targeting its flights can be for, one on a line: an address (/blog/* is the whole blog) or a key and a value (topic:cooking), then a name", placeholder: "/blog/* Blog", multiline: true, initial_value: given.pages ?? writePages((site?.pages ?? []) as Page[]) },
				toggle("On", "Off shows nothing on the whole site."),
				toggle("Page for sponsors", "Anyone with its address can see this site’s packages and send you a request. Nothing runs until you book and authorize it.", "selling", "0"),
				input("pitch", "What that page says first, such as who reads the site and how to pay (optional)", { multiline: true }),
			];
		}
	}
}

/** Which pages and devices a flight is for. A page that was chosen stays on the list after its site stops naming it. */
function ruleFields(all: Records, flight: Partial<Flight>): FormField[] {
	const names = pageNames(all);
	const [pages, except, devices] = [flight.pages, flight.except_pages, flight.devices].map((stored) => parts(stored ?? ""));
	for (const key of [...pages, ...except]) if (!names.has(key)) names.set(key, `${key} (no longer on the site’s list)`);
	const choices = options(Object.fromEntries(names));
	const lists: FormField[] = [
		{ type: "checkbox", action_id: "pages", label: "Only on these pages: any of the addresses, and one value of each targeting key (none ticked is every page)", options: choices, initial_value: pages },
		{ type: "checkbox", action_id: "except_pages", label: "Never on these pages", options: choices, initial_value: except },
	];
	return [
		{ type: "checkbox", action_id: "devices", label: "Only on these devices (none ticked is every device)", options: options(DEVICES), initial_value: devices },
		...(choices.length > 0 ? lists : []),
	];
}

/** A link that shows a creative in place, for a sponsor to approve. */
function previewing(creative: Creative, all: Records, token: string | undefined, given: Record<string, string>): Block[] {
	const domain = all.sites.find((site) => site.enabled)?.domains[0];
	const page = given.page ?? (domain ? `https://${domain}/` : "");
	const link: Block[] = token
		? [
				{ type: "section", text: `This link shows it in place until ${new Date(creative.preview_ends * 1000).toISOString().slice(0, 10)}. Nothing on it is counted:` },
				{ type: "code", language: "jsonc", code: `${page.split("#")[0]}#${FRAGMENT}=${token}` },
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

/** How Claude is let in: EmDash keeps a plugin's tools off until an administrator approves them. */
function connecting(server: string): Block[] {
	return [
		{ type: "header", text: "Claude" },
		{ type: "section", text: "Claude can run this ad server with you: find out why an ad isn’t showing, book one, pause a sponsor, or write up last month’s results." },
		{ type: "section", text: "1. Turn the tools on. On the next page, open Flight with the arrow and switch on Agent access. An update that changes a tool stops them until you switch them off and on again." },
		{ type: "actions", elements: [{ type: "link", label: "Turn the tools on", appearance: "primary", target: { kind: "external", url: `${server}/_emdash/admin/plugins-manager` } }] },
		{ type: "section", text: "2. In Claude, open Settings, then Connectors, and add a custom connector with this address. Sign in when it asks, and approve Flight’s tools and the media library." },
		{ type: "code", language: "jsonc", code: `${server}/_emdash/api/mcp` },
		{ type: "context", text: "Claude books as a draft, and is told to ask you before anything goes live, stops or is deleted. Every change it makes is in the record’s list of changes, under your name and “through MCP”." },
	];
}

const slot = (one: Placement): string => `<div data-flight="${one.key}"></div>`;

/** What goes on the website: the script, a slot for each placement, and what a page can add. */
function implementation(site: Records["sites"][number], all: Records, server: string): Block[] {
	const slots = all.placements.filter((one) => one.site_id === site.id && one.selector === "").map(slot);
	const code = (text: string): Block => ({ type: "code", language: "jsonc", code: text });
	return [
		{ type: "section", text: "1. Put this script on every page that shows ads:" },
		code(`<script async src="${server}/${site.key}/flight.js"></script>`),
		{ type: "section", text: slots.length > 0 ? "2. Put each slot where its ad goes:" : "2. Add a placement below, and its slot is here to copy." },
		...(slots.length > 0 ? [code(slots.join("\n"))] : []),
		{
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
		},
	];
}

/** What belongs with a record, under its form. */
function related(view: Table, id: number, all: Records, stood: Stood[], details: Details, server: string, given: Record<string, string>): Block[] {
	const flights = (of: (one: Stood) => boolean): Block => flightTable(stood.filter(of), all, "No flights yet.");
	switch (view) {
		case "sponsors":
			return [
				{ type: "section", text: "Orders", accessory: go("Add an order", { view: "orders", id: "new", given: { sponsor_id: String(id) } }) },
				orderTable(all.orders.filter((one) => one.sponsor_id === id), all),
				{ type: "section", text: "Creatives", accessory: go("Add a creative", { view: "creatives", id: "new", given: { sponsor_id: String(id), sponsored: named(all).sponsor(id) } }) },
				creativeTable(all.creatives.filter((one) => one.sponsor_id === id), all),
			];
		case "orders": {
			const order = all.orders.find((one) => one.id === id) as Order;
			const ready = all.placements.length > 0 && all.creatives.some((one) => one.sponsor_id === order.sponsor_id);
			return [
				{
					type: "section",
					text: "Flights",
					accessory: ready
						? go("Add a flight", { view: "flights", id: "new", given: { order_id: String(id) } })
						: go("Add a creative first", { view: "creatives", id: "new", given: { sponsor_id: String(order.sponsor_id), sponsored: named(all).sponsor(order.sponsor_id) } }),
				},
				flights((one) => one.order_id === id),
			];
		}
		case "creatives": {
			const one = all.creatives.find((each) => each.id === id) as Creative;
			const words = one.format === "banner" ? [] : one.format === "image" ? [one.sponsored, one.title, one.desc, one.ctatext] : [one.sponsored, one.desc, one.ctatext];
			const image: Block[] = one.format !== "text" && IMAGE_KEY.test(one.img) ? [{ type: "image", url: `${server}/v1/image/${one.img}`, alt: one.alt }] : [];
			return [...previewing(one, all, details.preview, given), ...image, ...(words.length > 0 ? [{ type: "fields", fields: [{ label: "How it reads", value: words.filter(Boolean).join(" ") }] } as Block] : []), { type: "section", text: "Flights" }, flights((flight) => flight.creative_id === id)];
		}
		case "placements": {
			const one = all.placements.find((each) => each.id === id) as Placement;
			const by: Block[] = one.selector === "" ? [{ type: "section", text: "Put this slot where the ad goes:" }, { type: "code", language: "jsonc", code: slot(one) }] : [];
			return [...by, { type: "actions", elements: [go("Test a request", { view: "test", given: { placement: String(id) } })] }, { type: "section", text: "Flights" }, flights((flight) => flight.placement_id === id)];
		}
		case "sites": {
			const one = all.sites.find((each) => each.id === id) as Records["sites"][number];
			return [
				...implementation(one, all, server),
				{ type: "section", text: one.enabled && one.selling ? "Its page for sponsors is on. Link to it from the website:" : "Its page for sponsors is off. Turn it on above once it has a package.", accessory: go("Add a package", { view: "packages", id: "new" }) },
				...(one.enabled && one.selling ? [{ type: "code", language: "jsonc", code: sponsorAddress(one, server) } as Block] : []),
				packageTable(all.packages.filter((each) => each.site_id === id), all),
				{ type: "section", text: "Placements", accessory: go("Add a placement", { view: "placements", id: "new", given: { site_id: String(id) } }) },
				placementTable(all.placements.filter((each) => each.site_id === id), all),
			];
		}
		case "packages":
			return [];
		case "flights":
			return [
				{
					type: "accordion",
					label: `Pages and devices: ${where(all.flights.find((one) => one.id === id) as Flight, all)}`,
					block_id: `rules-${id}-${all.version}`,
					default_open: false,
					blocks: [{ type: "form", block_id: `rules-form-${id}-${all.version}`, fields: ruleFields(all, { ...all.flights.find((one) => one.id === id), ...given }), submit: { label: "Save pages and devices", action_id: `save:flights:${id}` } }],
				},
				{ type: "section", text: "Day by day" },
				table([{ key: "day", label: "Day" }, ...NUMBERS], details.days.map((one) => ({ ...one })), "Nothing counted yet."),
			];
	}
}

/** Where pictures are uploaded, before a creative can use them. */
const library = (server: string): ActionElement => ({ type: "link", label: "Upload an image", appearance: "secondary", target: { kind: "external", url: `${server}/_emdash/admin/media` } });

function record(view: Table, id: number, all: Records, stood: Stood[], details: Details, given: Record<string, string>, server: string, day: string, now: number): Block[] {
	const name = named(all);
	const flight = view === "flights" ? stood.find((one) => one.id === id) : undefined;
	const order = all.orders.find((one) => one.id === (view === "orders" ? id : flight?.order_id));
	const title = {
		sites: () => all.sites.find((one) => one.id === id)?.name,
		sponsors: () => name.sponsor(id),
		creatives: () => name.creative(all.creatives.find((one) => one.id === id) as Creative),
		placements: () => name.placement(all.placements.find((one) => one.id === id) as Placement),
		packages: () => all.packages.find((one) => one.id === id)?.name,
		orders: () => name.order(order as Order),
		flights: () => `${name.sponsor((order as Order).sponsor_id)} in ${name.placement(all.placements.find((one) => one.id === flight?.placement_id) as Placement)}`,
	}[view]();

	const buttons: ActionElement[] = [go(`All ${view}`, { view })];
	if (view === "orders" && order?.status === "authorized") buttons.push({ type: "button", action_id: "pause", label: "Pause everywhere", value: id, style: "danger" });
	if (view === "orders" && order?.status === "paused") buttons.push({ type: "button", action_id: "resume", label: "Resume", value: id, style: "primary" });
	if (view === "flights" && order) buttons.push(go("Open its order", { view: "orders", id: order.id }));
	if (view === "creatives") buttons.push(library(server));
	const creative = view === "creatives" ? all.creatives.find((one) => one.id === id) : undefined;
	const note = creative && shapeNote(creative);
	const sold = view === "packages" ? packageProblems(all.packages.find((one) => one.id === id) as Package, all.placements) : [];

	const problems = flight?.problems ?? (creative ? creativeProblems(creative) : []);
	return [
		{ type: "header", text: title ?? "" },
		{ type: "actions", elements: buttons },
		...(problems.length > 0 ? [{ type: "banner", variant: "alert", title: "It doesn’t run", description: problems.join(" ") } as Block] : []),
		...(view === "orders" || view === "flights" ? doubled(all.flights.filter((one) => (view === "orders" ? one.order_id : one.id) === id), all, now) : []),
		...(sold.length > 0 ? [{ type: "banner", variant: "alert", title: "Sponsors don’t see it", description: sold.join(" ") } as Block] : []),
		...(note ? [{ type: "banner", variant: "default", title: "The image is cropped", description: note } as Block] : []),
		...(flight ? [{ type: "stats", items: [{ label: "Now", value: flight.state }, { label: "Served", value: flight.goal > 0 ? `${flight.served} of ${flight.goal}` : flight.served }, { label: "Seen", value: flight.seen }, { label: "Clicks", value: flight.clicks }] } as Block] : []),
		{ type: "form", block_id: `${view}-${id}-${all.version}`, fields: fields(view, all, id, given, day, details.images), submit: { label: "Save", action_id: `save:${view}:${id}` } },
		...related(view, id, all, stood, details, server, given),
		{ type: "section", text: "Changes" },
		table(
			[{ key: "at", label: "When", format: "relative_time" }, { key: "what", label: "What" }, { key: "actor", label: "Who" }],
			details.changes.map((one) => ({ at: new Date(one.at * 1000).toISOString(), what: one.what, actor: one.via === "mcp" ? `${one.actor}, through MCP` : one.actor })),
			"No changes yet.",
		),
		{
			type: "actions",
			elements: [
				{
					type: "button",
					action_id: "delete",
					label: `Delete this ${NAMES[view]}`,
					style: "danger",
					value: { view, id },
					confirm: { title: `Delete this ${NAMES[view]}?`, text: "It can’t be brought back. A record that is in use or has counts is kept.", confirm: "Delete", deny: "Cancel", style: "danger" },
				},
			],
		},
	];
}

/** The booking form: a sponsor, its message, an order and its flights in one go. */
function booking(all: Records, today: string): Block {
	const name = named(all);
	return {
		type: "accordion",
		label: "Book it all in one form",
		block_id: `booking-${all.version}`,
		default_open: false,
		blocks: [
			{
				type: "form",
				block_id: `booking-form-${all.version}`,
				fields: [
					{ type: "text_input", action_id: "sponsored", label: `Sponsor (${LIMITS.sponsored} characters)` },
					{ type: "text_input", action_id: "desc", label: `Message (${LIMITS.desc} characters)`, multiline: true },
					{ type: "text_input", action_id: "ctatext", label: `Link text (${LIMITS.ctatext} characters)` },
					{ type: "text_input", action_id: "url", label: "Link", placeholder: "https://" },
					{ type: "checkbox", action_id: "placements", label: "Placements", options: all.placements.filter((one) => parts(one.formats).includes("text")).map((one) => ({ label: name.placement(one), value: String(one.id) })) },
					{ type: "select", action_id: "kind", label: "Kind", options: options(KINDS), initial_value: "paid" },
					{ type: "date_input", action_id: "starts", label: "First day", initial_value: today },
					{ type: "date_input", action_id: "ends", label: "Last day (leave empty for no end)" },
					{ type: "number_input", action_id: "share", label: "Share, against others in its tier", min: 1, max: 100, initial_value: 1 },
				],
				submit: { label: "Book", action_id: "book" },
			},
		],
	};
}

/** The way from an empty server to a first ad, one step at a time, for any website. */
function start(all: Records): Block[] {
	const [site] = all.sites;
	const step = (text: string, label: string, place: Place): Block[] => [{ type: "header", text: "Overview" }, { type: "section", text }, { type: "actions", elements: [go(label, place, "primary")] }];
	if (!site) return step("Start with the website that will show ads. It can be made with anything: all it needs is one script.", "Add a site", { view: "sites", id: "new" });
	return step(`Next, choose a place for ads on ${site.name}, such as a sidebar or the space under a headline.`, "Add a placement", { view: "placements", id: "new", given: { site_id: String(site.id) } });
}

/** There is a newer version, and where to read about it. The pull request itself is in a repository the server doesn't know. */
function update(version: string): Block[] {
	const link = (label: string, path: string): ActionElement => ({ type: "link", label, target: { kind: "external", url: `https://github.com/${UPSTREAM}/${path}` }, appearance: "secondary" });
	return [
		{ type: "banner", variant: "default", title: `Version ${version} is available`, description: `This server runs ${VERSION}. The update comes to your GitHub repository as a pull request, and nothing changes until you merge it.` },
		{ type: "actions", elements: [link("What changed", `releases/tag/v${version}`), link("How to update", "blob/main/docs/updating.md")] },
	];
}

/** What is live, what needs attention and what ends soon. */
function overview(all: Records, stood: Stood[], today: string, now: number): Block[] {
	if (all.placements.length === 0) return start(all);
	const soon = new Date(Date.parse(`${today}T00:00:00Z`) + ENDS_SOON * 86400000).toISOString().slice(0, 10);
	const live = stood.filter((one) => one.state === "Live" || one.state === "Done for today");
	const attention = stood.filter((one) => one.state === "Not running");
	const ending = live.filter((one) => one.ends !== "" && one.ends <= soon);
	const doubles = stood.flatMap((one) => {
		const said = clash(one, all, now);
		return said ? [{ open: go("Open", { view: "flights", id: one.id }), sponsor: named(all).sponsor(all.orders.find((order) => order.id === one.order_id)?.sponsor_id ?? 0), said }] : [];
	});
	const sums = total(stood);
	const cut = cutOff(all);
	const over = all.refused.find((one) => one.reason === "ceiling");
	const waiting = all.requests.filter((one) => one.status === "new").length;
	return [
		{ type: "header", text: "Overview" },
		...(waiting > 0 ? [{ type: "section", text: waiting === 1 ? "A sponsor’s request waits for your answer." : `${waiting} sponsors’ requests wait for your answer.`, accessory: go("Open requests", { view: "requests" }, "primary") } as Block] : []),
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
		...(cut.length > 0 ? [{ type: "banner", variant: "alert", title: "Some records can’t be reached", description: `Flight reads at most ${MOST.toLocaleString("en-US")} of each kind, and there are that many ${cut.join(" and ")} or more. Ads keep running, but the ones past that can’t be opened, changed or booked.` } as Block] : []),
		...(over ? [{ type: "banner", variant: "alert", title: "Some counts were left out", description: `A flight counts at most ${CEILING.toLocaleString("en-US")} of a kind in one placement in a day, to stop a flood. ${over.refused.toLocaleString("en-US")} came after that, all time. If they were real readers, raise CEILING in src/flight/count.ts.` } as Block] : []),
		...(attention.length > 0 ? [{ type: "section", text: "Needs attention" } as Block, flightTable(attention, all, "")] : []),
		...(doubles.length > 0
			? [
					{ type: "section", text: "Booked over another sponsor", accessory: go("Open the calendar", { view: "calendar" }) } as Block,
					table([OPEN, { key: "sponsor", label: "Sponsor" }, { key: "said", label: "What to know" }], doubles, ""),
				]
			: []),
		{ type: "section", text: "Live now" },
		flightTable(live, all, "Nothing is live."),
		...(ending.length > 0 ? [{ type: "section", text: `Ends within ${ENDS_SOON} days` } as Block, flightTable(ending, all, "")] : []),
		booking(all, today),
		...(all.refused.length > 0 ? [{ type: "context", text: `Not counted: ${all.refused.map((one) => `${one.reason} ${one.refused}`).join(", ")}.` } as Block] : []),
	];
}

/** How many months the calendar shows. */
const MONTHS = 6;

/** The first days of this month and the next ones. */
function months(day: string): { key: string; label: string; starts: string; ends: string }[] {
	const [year, month] = day.split("-").map(Number);
	const first = (after: number) => new Date(Date.UTC(year, month - 1 + after, 1));
	return Array.from({ length: MONTHS }, (_, after) => {
		const starts = first(after).toISOString().slice(0, 10);
		return { key: `m${after}`, label: first(after).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }), starts, ends: addDays(first(after + 1).toISOString().slice(0, 10), -1) };
	});
}

const length = ({ starts, ends }: { starts: string; ends: string }): number => Math.round((Date.parse(ends) - Date.parse(starts)) / 86400000) + 1;

/** What is sold and what is free, by placement. */
function calendar(all: Records, now: number): Block[] {
	const heading: Block = { type: "header", text: "Calendar" };
	if (all.placements.length === 0) return [heading, { type: "section", text: "Add a placement first.", accessory: go("Add a placement", { view: all.sites.length > 0 ? "placements" : "sites", id: "new" }, "primary") }];
	const name = named(all);
	const shown = all.placements.filter((one) => one.enabled);
	const columns = months(today(shown[0], all, now));
	const free = shown.map((placement) => {
		const day = today(placement, all, now);
		const busy = taken({ sponsor: 0, placement: placement.id, tier: "paid", pages: [], except: [], devices: [] }, held(all), placement.room);
		const cells = columns.map((month) => {
			const left = { starts: month.starts > day ? month.starts : day, ends: month.ends };
			const days = left.starts > left.ends ? 0 : length(left) - within(busy, left).reduce((sum, one) => sum + length(one), 0);
			return [month.key, days <= 0 ? "Full" : days === length(left) ? "Free" : `${days} ${days === 1 ? "day" : "days"} free`];
		});
		return { open: go("Open", { view: "placements", id: placement.id }), placement: name.placement(placement), ...Object.fromEntries(cells) };
	});
	const booked = (placement: Placement): Held[] => held(all).filter((one) => one.placement === placement.id && one.ends >= today(placement, all, now)).sort((a, b) => a.starts.localeCompare(b.starts));
	return [
		heading,
		{ type: "context", text: "Days that one more sponsor could have on every page. A booking for some pages takes its days here too, though the other pages may be free: the page for sponsors looks at each. Drafts hold their days, and house ads don’t." },
		table([OPEN, { key: "placement", label: "Placement" }, ...columns.map(({ key, label }) => ({ key, label }))], free, "Every placement is off."),
		...shown.flatMap((placement): Block[] => [
			{ type: "section", text: `${name.placement(placement)}. ${atOnce(placement.room)}.` },
			table(
				[OPEN, { key: "dates", label: "Dates" }, { key: "sponsor", label: "Sponsor" }, { key: "state", label: "Booking", format: "badge" }, { key: "tier", label: "Tier" }, { key: "where", label: "Pages" }, { key: "over", label: "Double booked" }],
				booked(placement).map((one) => {
					const flight = all.flights.find((each) => each.id === one.flight) as Flight;
					return {
						open: go("Open", { view: "orders", id: one.order }),
						dates: until(one),
						sponsor: name.sponsor(one.sponsor),
						state: STATUSES[all.orders.find((order) => order.id === one.order)?.status ?? ""],
						tier: TIER_NAMES[one.tier] ?? one.tier,
						where: where(flight, all),
						over: clashes(one.flight, all, today(placement, all, now)).map(until).join(", "),
					};
				}),
				"No sponsor is booked here.",
			),
		]),
	];
}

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
	size: "There is no room for its banner",
	"lower-tier": "A higher tier has a flight for this request",
	"any-page": "A flight aimed at this page goes first",
	smaller: "A wider banner of the same order fits",
	shown: "The page already shows its creative",
};

/** Ask as a page would, and see what each flight answered. */
function testing(all: Records, stood: Stood[], tested: Tested | null | undefined): Block[] {
	const heading: Block = { type: "header", text: "Test a request" };
	if (!tested) return [heading, { type: "section", text: "Add a placement first.", accessory: go("Add a placement", { view: all.sites.length > 0 ? "placements" : "sites", id: "new" }, "primary") }];
	const name = named(all);
	const { sent } = tested;
	const text = (id: string, label: string, value: string, placeholder: string): FormField => ({ type: "text_input", action_id: id, label, initial_value: value, placeholder });
	return [
		heading,
		{ type: "context", text: "Ask for an ad as a page would, and see why each flight wins or loses. Nothing is counted." },
		{
			type: "form",
			block_id: `test-${JSON.stringify([tested.placement, tested.page, tested.targeting, tested.device, tested.width])}`,
			fields: [
				{ type: "select", action_id: "placement", label: "Placement", options: all.placements.map((one) => ({ value: String(one.id), label: name.placement(one) })), initial_value: String(tested.placement) },
				text("page", "Page, by its address", tested.page, "/blog/a-post"),
				text("targeting", "Targeting the page sets", tested.targeting, "topic:cooking"),
				{ type: "select", action_id: "device", label: "Device", options: options(DEVICES), initial_value: tested.device },
				{ type: "number_input", action_id: "width", label: "Width of the slot, in pixels", min: 0, initial_value: tested.width },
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
			[OPEN, { key: "result", label: "Result", format: "badge" }, { key: "sponsor", label: "Sponsor" }, { key: "creative", label: "Creative" }, { key: "tier", label: "Tier" }, { key: "why", label: "Why" }],
			tested.flights.map(({ id, chance, reason, state }) => {
				const flight = stood.find((one) => one.id === id) as Stood;
				const order = all.orders.find((one) => one.id === flight.order_id);
				const creative = all.creatives.find((one) => one.id === flight.creative_id);
				return {
					open: go("Open", { view: "flights", id }),
					result: chance > 0 ? (chance === 1 ? "Shows" : `Shows ${percent(chance, 1)} of the time`) : "Out",
					sponsor: order ? name.sponsor(order.sponsor_id) : "",
					creative: creative ? name.creative(creative) : "",
					tier: TIER_NAMES[flight.tier] ?? flight.tier,
					why: state || WHY[reason as Reason],
				};
			}),
			"No flight is booked in this placement, so it stays empty.",
		),
	];
}

/** Rows added up by what they share, the most served first. */
function grouped(rows: Row[], by: (row: Row) => Record<string, string>): Record<string, unknown>[] {
	const groups = new Map<string, Row[]>();
	for (const row of rows) groups.set(JSON.stringify(by(row)), [...(groups.get(JSON.stringify(by(row))) ?? []), row]);
	return [...groups.values()]
		.map((group) => ({ ...by(group[0]), ...sum(group) }))
		.sort((a, b) => b.served - a.served)
		.map((one) => ({ ...one, seen_rate: percent(one.seen, one.served), click_rate: percent(one.clicks, one.served) }));
}

const RATES = [NUMBERS[0], NUMBERS[1], { key: "seen_rate", label: "Seen rate" }, NUMBERS[2], { key: "click_rate", label: "Click rate" }];

/** Results for some days, a file for the sponsor, and what the orders are worth. */
function reports(all: Records, shown: Report, server: string): Block[] {
	const { sponsor, from, to, rows } = shown;
	const totals = sum(rows);
	const file = `${server}/_emdash/admin/flight-report.csv?${new URLSearchParams({ sponsor: String(sponsor), from, to })}`;
	return [
		{ type: "header", text: "Reports" },
		{
			type: "form",
			block_id: `report-${sponsor}-${from}-${to}`,
			fields: [
				{ type: "select", action_id: "sponsor", label: "Sponsor", options: [{ value: "0", label: "Every sponsor" }, ...all.sponsors.map((one) => ({ value: String(one.id), label: one.name }))], initial_value: String(sponsor) },
				{ type: "date_input", action_id: "from", label: "First day", initial_value: from },
				{ type: "date_input", action_id: "to", label: "Last day", initial_value: to },
			],
			submit: { label: "Show", action_id: "report" },
		},
		{
			type: "stats",
			items: [
				{ label: "Served", value: totals.served },
				{ label: "Seen", value: totals.seen, description: percent(totals.seen, totals.served) },
				{ label: "Clicks", value: totals.clicks, description: percent(totals.clicks, totals.served) },
			],
		},
		sponsor === 0
			? { type: "context", text: "Choose a sponsor to download a file to send them." }
			: { type: "actions", elements: [{ type: "link", label: "Download the file for this sponsor", appearance: "primary", target: { kind: "external", url: file } }] },
		{ type: "section", text: "From request to click, for every sponsor" },
		table(
			[{ key: "placement", label: "Placement" }, { key: "requests", label: "Requests", format: "number" }, { key: "filled", label: "Filled", format: "number" }, { key: "fill_rate", label: "Fill rate" }, ...RATES],
			shown.path.map((one) => ({ ...one, placement: `${one.site}: ${one.placement}`, fill_rate: percent(one.filled, one.requests), seen_rate: percent(one.seen, one.served), click_rate: percent(one.clicks, one.served) })),
			"Nothing was asked for on these days.",
		),
		{ type: "section", text: "By message and placement" },
		table(
			[{ key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, ...RATES, { key: "message", label: "Message" }],
			grouped(rows, (row) => ({ sponsor: row.sponsor, message: row.message, placement: `${row.site}: ${row.placement}` })),
			"Nothing was counted on these days.",
		),
		{ type: "section", text: "By day" },
		table([{ key: "day", label: "Day" }, ...RATES], grouped(rows, (row) => ({ day: row.day })).sort((a, b) => String(b.day).localeCompare(String(a.day))), "Nothing was counted on these days."),
		{ type: "section", text: "Money: orders that run on these days, each at its full amount. Only you see this." },
		table([{ key: "kind", label: "Kind" }, { key: "orders", label: "Orders", format: "number" }, { key: "amount", label: "Amount" }, { key: "paid", label: "Paid so far" }], worth(all.orders, shown), "No orders with an amount."),
		{ type: "context", text: `${NOTE}${shown.refused.length > 0 ? ` Left out: ${shown.refused.map((one) => `${one.reason} ${one.refused}`).join(", ")}.` : ""}${shown.more ? " There was more than one report holds: choose fewer days." : ""}` },
	];
}

export function screen({ view, id, given = {} }: Place, all: Records, details: Details, server: string, now: number): Block[] {
	const today = dayIn(now, all.sites[0]?.time_zone ?? "UTC");
	const stood = all.flights.map((one) => ({ ...one, ...standing(one, all, now), starts: one.starts }));
	if (view === "overview") {
		const [heading, ...rest] = overview(all, stood, today, now);
		return [heading, ...(details.newer ? update(details.newer) : []), ...rest];
	}
	if (view === "test") return testing(all, stood, details.tested);
	if (view === "claude") return connecting(server);
	if (view === "requests") return requests(id, all, details, given, server, now);
	if (view === "calendar") return calendar(all, now);
	if (view === "reports") return details.report ? reports(all, details.report, server) : [];
	if (id === "new") {
		return [
			{ type: "header", text: `New ${NAMES[view]}` },
			{ type: "actions", elements: [go(`All ${view}`, { view }), ...(view === "creatives" ? [library(server)] : [])] },
			{ type: "form", block_id: `${view}-new-${all.version}`, fields: fields(view, all, id, given, today, details.images), submit: { label: `Add ${NAMES[view]}`, action_id: `save:${view}:new` } },
		];
	}
	if (id !== undefined && all[view].some((one) => one.id === id)) return record(view, id, all, stood, details, given, server, today, now);
	return list(view, all, stood, server);
}
