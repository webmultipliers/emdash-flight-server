/** What Flight's screens share: buttons, names, and how a record is said in a few words. Pure, as every screen is. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Ad } from "../creative.ts";
import { linksIn } from "../inside.ts";
import type { Followed } from "../follow.ts";
import { weakSpots } from "../spots.ts";
import { clashes, FOREVER, rivals, type Taken } from "../availability.ts";
import { type ByChannel, byChannel, CHANNELS, type ChannelKey, channels, type Counts } from "../channels.ts";
import { countryName } from "../countries.ts";
import { languageName } from "../languages.ts";
import { isWide, sayNames, sitesOn } from "../reach.ts";
import { isEmail } from "../positions.ts";
import { placesIn, sayPlace } from "../regions.ts";
import { isFilling, voiceOf } from "../engine.ts";
import { factsOf, type Labeled, labelsOf } from "../labels.ts";
import { type Listed, PAGE, type Part } from "../load.ts";
import { KINDS, priceIn, TIER_NAMES } from "../orders.ts";
import { DEVICES, type Page, parts, timesOf } from "../pages.ts";
import { percent } from "../report.ts";
import type { Place } from "../screens.ts";
import type { Creative, Flight, Mention, Order, Package, Placement, Records, Standing } from "../store.ts";
import { addDays, brief, dayIn } from "../time.ts";
import { sellers, type Site } from "../sites.ts";
import { asWords, t, told } from "../words.ts";

/** The most letters of a record's name in a list. */
const LONG = 48;

export const go = (label: string, place: Place, style: "primary" | "secondary" = "secondary"): ActionElement => ({
	type: "button",
	action_id: `go:${place.view}`,
	label,
	value: place,
	style,
});
/** The way to the steps that turn emails on. */
export const EMAILS: Block = {
	type: "actions",
	elements: [
		{
			type: "link",
			label: "How to turn emails on",
			appearance: "secondary",
			target: { kind: "external", url: "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/emails.md" },
		},
	],
};
export const options = (names: Record<string, string>) => Object.entries(names).map(([value, label]) => ({ value, label }));
/** Some days, as short as they can be said: Nov 29 to Dec 31, 2026. In a narrow column, a day stays on one line. */
export const when = (starts: string, ends: string): string => {
	const whole = (day: string, year = true) => brief(day, year).replaceAll(" ", "\u00a0");
	if (starts === "") return "";
	if (ends === "") return `From ${whole(starts)}`;
	return starts === ends ? whole(starts) : `${whole(starts, starts.slice(0, 4) !== ends.slice(0, 4))} to ${whole(ends)}`;
};

/** The days of a booking in a list, and how long that is from today. The year is left out when it is this one. */
export function timing(starts: string, ends: string, today: string): { dates: string; left: string; by: Sorted } {
	const by = { dates: starts, left: ends || "9" };
	if (starts === "") return { dates: "", left: "", by };
	const short = (day: string) => brief(day, day.slice(0, 4) !== today.slice(0, 4)).replaceAll(" ", "\u00a0");
	const away = (day: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
	const days = (many: number) => (many === 1 ? "1 day" : `${many.toLocaleString("en-US")} days`);
	const dates = ends === "" ? `From ${short(starts)}` : starts === ends ? short(starts) : `${short(starts)} to ${short(ends)}`;
	const left = () => {
		if (starts > today) return `Starts in ${days(away(starts))}`;
		if (ends === "") return "No end";
		return ends < today ? `Ended ${days(-away(ends))} ago` : ends === today ? "Ends today" : `${days(away(ends))} left`;
	};
	return { dates, left: left(), by };
}

/** How far a booking is, as a part of what it was sold: its goal, or its days. */
export function progress({ starts, ends, goal = 0, served = 0 }: { starts: string; ends: string; goal?: number; served?: number }, today: string): string {
	if (goal > 0) return `${Math.floor((served / goal) * 100)}% of its goal`;
	if (starts === "" || starts > today) return "Not started";
	if (ends === "") return "No end";
	const day = (value: string) => Date.parse(value) / 86400000;
	return `${Math.min(100, Math.round(((day(today) - day(starts) + 1) / (day(ends) - day(starts) + 1)) * 100))}% of its days`;
}

/** The title of a part of a screen, with what can be done there. `Blocks.tsx` draws it as one by its ID. */
export const heading = (text: string, accessory?: ActionElement): Block => ({
	type: "section",
	block_id: `heading-${text}`,
	text,
	...(accessory && { accessory }),
});

/** Numbers side by side, written as people read them. */
export const stats = (items: { label: string; value: string | number; description?: string }[]): Block => ({
	type: "stats",
	items: items.map((one) => ({ ...one, value: typeof one.value === "number" ? one.value.toLocaleString("en-US") : one.value })),
});

/** The same with the days between them on which nothing was counted. Between two emails nothing happens, and a line across would say otherwise. */
function everyDay(days: ({ day: string } & Counts)[]): ({ day: string } & Counts)[] {
	const had = new Map(days.map((one) => [one.day, one]));
	const [first, last] = [[...had.keys()].sort()[0], [...had.keys()].sort().at(-1) ?? ""];
	const all: ({ day: string } & Counts)[] = [];
	for (let day = first; day <= last; day = addDays(day, 1)) all.push(had.get(day) ?? { day, served: 0, seen: 0, clicks: 0 });
	return all;
}

/** What an ad did on each day on one channel, as a chart. One day alone says nothing there. */
export function chart(days: ({ day: string } & Counts)[], channel: ChannelKey = "web"): Block[] {
	if (days.length < 2) return [];
	const line = (name: string, value: keyof Counts) => ({
		name,
		data: (CHANNELS[channel].sees ? days : everyDay(days))
			.map((one): [number, number] => [Date.parse(`${one.day}T00:00:00Z`), one[value]])
			.sort(([a], [b]) => a - b),
	});
	return [
		{
			type: "context",
			text: CHANNELS[channel].sees
				? "Served and seen on each day. The upper line is served."
				: "Loads and clicks in emails on each day. The upper line is loads.",
		},
		{
			type: "chart",
			config: {
				chart_type: "timeseries",
				height: 240,
				gradient: true,
				series: [line(CHANNELS[channel].delivered, "served"), CHANNELS[channel].sees ? line("Seen", "seen") : line("Clicks", "clicks")],
			},
		},
	];
}

export function named(all: Records) {
	const sponsor = (id: number) => all.sponsors.find((one) => one.id === id)?.name ?? t`Sponsor ${id}`;
	const order = (one: Order) => `#${one.id} ${one.name || `${sponsor(one.sponsor_id)}, ${KINDS[one.kind] ?? one.kind}`}`;
	// The sizes of one banner say the same, so each says which it is.
	const creative = (one: Creative) =>
		one.name ||
		one.title ||
		one.desc ||
		(one.alt && `${one.alt}${one.format === "banner" && one.img_width ? ` (${one.img_width} × ${one.img_height})` : ""}`) ||
		t`Creative ${one.id}`;
	const placement = (one: Placement) => `${all.sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`;
	const mention = (one: Mention) => `${one.kind === "episode" ? t`Episode` : t`Post`} ${brief(one.day)}: ${one.name}`;
	return { sponsor, order, creative, placement, mention };
}

/** The websites a package is for, in a few words. */
export const packageOn = (one: Package, all: Pick<Records, "sites" | "placements">): string =>
	one.network
		? "Entire network"
		: sayNames(
				(isWide(one, all.placements)
					? sitesOn(parts(one.placements).map(Number), all.placements, all.sites)
					: all.sites.filter((site) => site.id === one.site_id)
				).map((site) => site.name),
			);

export function money({ amount, currency }: Pick<Order, "amount" | "currency">): string {
	return amount === null ? "" : priceIn(amount, currency);
}

/** Every page a flight can be for. With more than one site that has some, each says whose it is. */
export function pageNames(all: Records): Map<string, string> {
	const sites = all.sites.filter((site) => site.pages.length > 0);
	const names = new Map<string, string>();
	for (const site of sites) {
		for (const { key, name } of site.pages as Page[]) if (!names.has(key)) names.set(key, sites.length > 1 ? `${site.name}: ${name}` : name);
	}
	return names;
}

/** The kinds of SOURCES within a sentence. */
const CAME: Record<string, string> = asWords({
	search: "search engines",
	social: "social networks",
	link: "other websites",
	site: "the site’s other pages",
	direct: "nowhere named",
});

/** Where a flight shows within its placement, in a few words, or with every page and country named. */
export function where(flight: Flight, all: Records, every = false): string {
	const names = pageNames(all);
	const said = (stored: string) => {
		const keys = parts(stored);
		return keys.length > 3 && !every ? t`${keys.length} pages` : keys.map((key) => names.get(key) ?? key).join(", ");
	};
	const pages = flight.pages === "" ? t`Every page` : said(flight.pages);
	const except = flight.except_pages === "" ? "" : t` except ${said(flight.except_pages)}`;
	const devices =
		flight.devices === ""
			? ""
			: t`, ${parts(flight.devices)
					.map((one) => told(DEVICES[one]).toLowerCase())
					.join(t` and `)} only`;
	const some = (names: string[], many: string, or = t`and`) => (names.length > 3 && !every ? `${names.length} ${many}` : names.join(` ${or} `));
	/** What a limit says, or nothing where there is none. */
	const only = (names: string[], many: string, before: string, or?: string) => (names.length === 0 ? "" : t`, ${before} ${some(names, many, or)} only`);
	const more = [
		only(parts(flight.countries).map(countryName), t`countries`, t`in`),
		only([...placesIn(flight.regions), ...placesIn(flight.cities)].map(sayPlace), t`places`, t`in`, t`or`),
		only(parts(flight.languages).map(languageName), t`languages`, t`on pages in`),
		only(
			parts(flight.sources).map((one) => told(CAME[one])),
			t`kinds of visit`,
			t`from`,
			t`or`,
		),
		flight.data === "" ? "" : flight.data === "less" ? t`, readers who ask for less data only` : t`, never readers who ask for less data`,
	].join("");
	const times = timesOf(flight);
	return pages + except + devices + more + (times && `, ${times}`);
}

export const NUMBERS: Column[] = [
	{ key: "served", label: "Served", format: "number" },
	{ key: "seen", label: "Seen", format: "number" },
	{ key: "clicks", label: "Clicks", format: "number" },
];

/** What an ad did on websites, and beside it how often it was loaded and clicked in emails. */
export type Did = Counts & { loads?: number; mail_clicks?: number };
export const didOn = ({ web, email }: ByChannel): Did => ({ ...web, loads: email.served, mail_clicks: email.clicks });
/** What some flights did together, each on its own channel. */
export const total = (flights: Pick<Flight, "placement_id" | keyof Counts>[], all: Pick<Records, "placements">): Did =>
	didOn(byChannel(flights, channels(all.placements)));
/** The same as numbers side by side. Only the channels it is on have any. */
export function didStats({ served, seen, clicks, loads = 0, mail_clicks = 0 }: Did, emails = loads + mail_clicks > 0): { label: string; value: number }[] {
	const pages = served + clicks > 0 || !emails;
	return [
		...(pages
			? [
					{ label: "Served", value: served },
					{ label: "Seen", value: seen },
				]
			: []),
		...(emails ? [{ label: "Loads in emails", value: loads }] : []),
		{ label: "Clicks", value: clicks + mail_clicks },
	];
}

/** The same with the rates between them. */
export const RATED: Column[] = [
	NUMBERS[0],
	NUMBERS[1],
	{ key: "seen_rate", label: "Seen rate", format: "number" },
	NUMBERS[2],
	{ key: "click_rate", label: "Click rate", format: "number" },
];
/** Columns that a list has, and shows only to who asks for them. */
export const extra = (columns: Column[]): Column[] => columns.map((one) => ({ ...one, off: true }));

const LOADS: Column = { key: "loads", label: CHANNELS.email.delivered, format: "number" };

/** Those numbers in a row. What emails loaded has a column of its own, and a click rate is of one channel. */
export const counts = ({ served, seen, clicks, loads = 0, mail_clicks = 0 }: Did) => {
	const emails = loads + mail_clicks > 0;
	const pages = served + clicks > 0;
	const rate = (part: number, whole: number) => (whole > 0 ? percent(part, whole) : "");
	return {
		...(pages || !emails ? { served, seen } : { served: "", seen: "" }),
		...(emails && { loads }),
		seen_rate: rate(seen, served),
		clicks: clicks + mail_clicks,
		click_rate: pages && emails ? "" : emails ? rate(mail_clicks, loads) : rate(clicks, served),
	};
};

/** Names in a row: Ada, Bo and Cy. */
const listed = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
export const today = (placement: Placement | undefined, all: Records, now: number): string =>
	dayIn(now, all.sites.find((one) => one.id === placement?.site_id)?.time_zone ?? "UTC");
const until = ({ starts, ends }: { starts: string; ends: string }): string => when(starts, ends === FOREVER ? "" : ends);

/** Why some days are taken, and by whom. */
export function clashing(spans: Taken[], voice: number, placement: Placement, all: Records): string {
	const name = named(all);
	const said = `${spans
		.slice(0, 3)
		.map((one) => `${listed(one.by.map(name.sponsor))}, ${until(one)}`)
		.join("; ")}${spans.length > 3 ? "; and later" : ""}`;
	return voice > 0
		? `This has ${voice}% of ${name.placement(placement)}, which doesn’t leave what was sold to ${said}.`
		: `Nothing is left for this in ${name.placement(placement)}. All of it is sold to ${said}.`;
}

/** What one flight is in the way of, in words, or empty. */
export function clash(flight: Flight, all: Records, now: number): string {
	const placement = all.placements.find((one) => one.id === flight.placement_id);
	const spans = placement ? clashes(flight.id, all, today(placement, all, now)) : [];
	return placement && spans.length > 0 ? clashing(spans, voiceOf(flight), placement, all) : "";
}

/** Bookings that are in each other's way, on the screen of any of them. It is a warning: they all run. */
export function doubled(flights: Flight[], all: Records, now: number): Block[] {
	const said = [...new Set(flights.map((one) => clash(one, all, now)).filter(Boolean))];
	const name = named(all);
	const found = flights.flatMap((flight) => {
		const placement = all.placements.find((one) => one.id === flight.placement_id);
		return placement ? rivals(flight.id, all, today(placement, all, now)) : [];
	});
	const inMail = flights.some((flight) => isEmail(all.placements.find((one) => one.id === flight.placement_id)?.position ?? ""));
	const where = inMail ? (flights.length > 1 ? "a page or email" : "an email") : "a page";
	const met = (whole: boolean): Block[] => {
		const its = found
			.filter((one) => one.whole === whole)
			.map((one) => `${name.sponsor(one.sponsor)} in ${name.placement(all.placements.find((each) => each.id === one.placement) as Placement)}, ${until(one)}`);
		const each = [...new Set(its)];
		if (each.length === 0) return [];
		return [
			{
				type: "banner",
				variant: "alert",
				title: whole ? (inMail ? "Someone else is in the same place" : "Someone else is on the same pages") : "A competitor has the same days",
				description: `${each.slice(0, 3).join("; ")}${each.length > 3 ? "; and more" : ""}. ${whole ? `One of the two was sold it whole, so where` : "Where"} ${where} has both placements only one of the two shows, so one gets less than it was sold.`,
			},
		];
	};
	return [
		...(said.length > 0 ? [{ type: "banner", variant: "alert", title: "Sold more than there is", description: said.join(" ") } as Block] : []),
		...met(true),
		...met(false),
	];
}

/** The placements a whole page's order has nothing in. They stay empty wherever it shows. */
export function besideWhole(order: Order, all: Records): Block[] {
	if (!order.whole) return [];
	const its = all.placements.filter((one) => all.flights.some((flight) => flight.order_id === order.id && flight.placement_id === one.id));
	const left = all.placements.filter((one) => one.enabled && !its.includes(one) && its.some((other) => other.site_id === one.site_id));
	if (left.length === 0) return [];
	const [mail, pages] = [left.some((one) => isEmail(one.position)), left.some((one) => !isEmail(one.position))];
	const [what, where] = mail
		? pages
			? ["page and email", "wherever this order shows"]
			: ["email", "for the readers who get this order"]
		: ["page", "on the pages where this order shows"];
	return [
		{
			type: "banner",
			title: "It isn’t in every placement",
			description: `It has the whole ${what}, and no flight in ${listed(left.map((one) => one.name))}. That stays empty ${where}.`,
		},
	];
}

/** What a cell is sorted by, where that isn't what it says. */
export type Sorted = Record<string, string | number>;

/** A column. The parts EmDash's own table doesn't know are for the admin's (src/admin/Table.tsx). */
export interface Column {
	key: string;
	label: string;
	format?: "badge" | "number" | "element" | "relative_time";
	/** Shown only to who chooses it. */
	off?: true;
	/** It can be long, so it has more room and is cut after a few lines. */
	long?: true;
	/** It starts with a percentage, which is drawn as a bar too. */
	bar?: true;
}

/** A page of a list: what it is part of, and what there is to choose from. */
export interface Listing extends Pick<Part, "page" | "total" | "search" | "show" | "sort" | "sorts" | "site" | "saved" | "shares" | "tag" | "tags" | "ticks"> {
	view: Place["view"];
	size: number;
	/** The views of the list, with how many are in each. */
	shows: { key: string; label: string; many: number }[];
	sites: { id: number; name: string }[];
}

/** What could be better about an ad and whether its link opens, for whoever approves it. It is advice, so it never looks like a problem. */
export function looking(ad: Ad, html: string | null, sizes: string[], links?: Map<string, Followed>): Block {
	const { spots, unsure } = weakSpots(ad, html, sizes);
	const rows = [
		...(links ? linksIn(ad).map(({ name, url }) => [name, links.get(url)?.says ?? "It wasn’t opened, because it isn’t a full web address."]) : []),
		...spots.map(({ about, says }) => [about, says]),
		...(spots.length === 0 ? [["The rest", "Nothing else stands out."]] : []),
		...unsure.map((one) => ["Not checked", one]),
	];
	return table(
		[
			{ key: "what", label: "" },
			{ key: "said", label: "" },
		],
		rows.map(([what, said]) => ({ what, said })),
		"",
	);
}

/** A list. Opening a record comes first, so it stays in reach on a phone. With a name, whoever looks can choose its columns. */
export function table(columns: Column[], rows: Record<string, unknown>[], empty: string, name = "", list?: Listing): Block {
	const says = ({ key }: Column) => rows.some((row) => row[key] !== undefined && row[key] !== null && row[key] !== "");
	// Where something was loaded in an email, that stands beside what pages served.
	if (columns.some((one) => one.key === "served") && !columns.some((one) => one.key === "loads") && says(LOADS))
		return table(
			columns.flatMap((one) => (one.key === "served" ? [one, { ...LOADS, ...(one.off && { off: one.off }) }] : [one])),
			rows,
			empty,
			name,
			list,
		);
	return {
		type: "table",
		page_action_id: "list",
		...(name && { block_id: name }),
		empty_text: empty,
		// A list keeps its columns from page to page. Elsewhere, one that says nothing in any row is left out.
		columns: rows.length === 0 || list ? columns : columns.filter(says),
		rows,
		...(list && { list }),
	} as Block;
}
/** The same table without one of its columns, for a screen that says it already. */
export const without = (key: string, block: Block): Block =>
	block.type === "table" ? { ...block, columns: block.columns.filter((one) => one.key !== key) } : block;

/** A row's button, which is the name of its record. */
export function open(view: Place["view"], id: number, name: string): ActionElement {
	const letters = [...name.replace(/^#\d+ /, "")];
	const short =
		letters.length > LONG
			? `${letters
					.slice(0, LONG - 1)
					.join("")
					.trimEnd()}…`
			: letters.join("");
	return go(`#${id} ${short}`.trim(), { view, id });
}
/** The column of those buttons, by what they name. */
export const opens = (label: string) => ({ key: "open", label, format: "element" as const });

/** The views a list has, in order. A rare one shows only when something is in it. */
const VIEWS: Partial<Record<Listed, [key: string, label: string, rare?: true][]>> = {
	flights: [
		["attention", "Needs attention"],
		["live", "Live"],
		["coming", "Coming up"],
		["drafts", "Drafts", true],
		["paused", "Paused"],
		["ended", "Ended"],
	],
	orders: [
		["live", "Running"],
		["coming", "Coming up"],
		["drafts", "Drafts"],
		["paused", "Paused"],
		["owed", "Owed to you"],
		["ended", "Ended"],
		["archived", "Archived", true],
	],
	sponsors: [["archived", "Archived", true]],
	creatives: [["archived", "Archived", true]],
	requests: [
		["waiting", "Waiting"],
		["booked", "Booked"],
		["declined", "Declined"],
	],
	placements: [
		["web", CHANNELS.web.name],
		["email", CHANNELS.email.name],
	],
	prospects: [
		["due", "Follow up"],
		["planned", "Planned"],
		["none", "No follow-up"],
		["lost", "Lost", true],
	],
	letters: [
		["yours", "Waits for you"],
		["waiting", "In line"],
		["sent", "Sent"],
		["back", "Came back", true],
	],
};

/** The list that was read, as the table that draws it needs it. */
export function listing(all: Records): Listing | undefined {
	const { part } = all;
	if (!part) return undefined;
	const { table: view, page, total: many, search, show, sort, sorts, site, shows, saved, shares, tag, tags, ticks } = part;
	// Which channel a placement is on is worth a tab once both are in use.
	const single = view === "placements" && (shows.web === 0 || shows.email === 0);
	const others = (single ? [] : (VIEWS[view] ?? []))
		.filter(([key, , rare]) => !rare || shows[key] > 0 || show === key)
		.map(([key, label]) => ({ key, label, many: shows[key] ?? 0 }));
	return {
		...{ view, page, total: many, search, show, sort, sorts, site, size: PAGE, saved, shares, tag, tags, ticks },
		shows: others.length > 0 ? [{ key: "", label: "All", many: shows.all }, ...others] : [],
		sites: siteChoices(view, all).map(({ id, name }) => ({ id, name })),
	};
}

/** The sites a list can be narrowed down to, where that says something. What is sold and invoiced is kept with whoever sells it. */
function siteChoices(view: Listed, all: Records): Site[] {
	if (view === "sites" || view === "emails") return [];
	const some = ["packages", "requests", "codes", "prospects"].includes(view) ? sellers(all.sites) : all.sites;
	return some.length > 1 ? some : [];
}

/** The placements that can be sold: those that are on, on a site that is. */
export const opened = (all: Records): Placement[] =>
	all.placements.filter((one) => one.enabled && all.sites.some((site) => site.id === one.site_id && site.enabled));

/** What a flight was sold, in a word or two. */
export const sells = (one: Flight): string => (isFilling(one.tier) ? TIER_NAMES[one.tier] : voiceOf(one) > 0 ? `${voiceOf(one)}%` : "Splits the rest");

export type Stood = Flight & Standing;

/** The columns for tags and for each of the operator's own fields, for a list of what has them. */
export function yours(some: Labeled[]): Column[] {
	const names = [...new Set(some.flatMap((one) => factsOf(one.facts).map(([name]) => name)))];
	return extra([{ key: "labels", label: "Tags", long: true }, ...names.map((name) => ({ key: `fact:${name}`, label: name, long: true as const }))]);
}
/** What a record says in them. */
export const yoursIn = ({ labels, facts }: Labeled): Record<string, string> => ({
	labels: labelsOf(labels).join(", "),
	...Object.fromEntries(factsOf(facts).map(([name, value]) => [`fact:${name}`, value])),
});

/** Who changed something, and how, where that wasn't on a screen. */
export const byWhom = ({ actor, via }: { actor: string; via: string }): string =>
	via === "mcp" ? `${actor}, through MCP` : via === "api" ? `${actor}, through the API` : actor;

/** What was typed in one of a record's smaller forms, when it couldn't be saved. Null when nothing was. */
export const typed = (given: Record<string, string>, action: string, name: string): string | null => given[`${action}.${name}`] ?? null;

/** A form as words, for someone who can't change what it holds. */
export function said(form: Extract<Block, { type: "form" }>): Block {
	const words = (field: (typeof form.fields)[number]): string => {
		const { initial_value: value } = field as { initial_value?: unknown };
		const names = new Map("options" in field ? (field.options as { value: string; label: string }[]).map((one) => [one.value, one.label]) : []);
		if (typeof value === "boolean") return value ? "Yes" : "No";
		return (Array.isArray(value) ? value : [value ?? ""]).map((one) => names.get(String(one)) ?? String(one)).join(", ");
	};
	return { type: "fields", fields: form.fields.map((field) => ({ label: field.label, value: words(field) })).filter((one) => one.value !== "") };
}
