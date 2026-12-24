/** What Flight's screens share: buttons, names, and how a record is said in a few words. Pure, as every screen is. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { clashes, FOREVER, rivals, type Taken } from "../availability.ts";
import { countryName } from "../countries.ts";
import { voiceOf } from "../engine.ts";
import { PAGE } from "../load.ts";
import { KINDS, priceIn } from "../orders.ts";
import { DEVICES, type Page, parts, timesOf } from "../pages.ts";
import { percent } from "../report.ts";
import type { Place } from "../screens.ts";
import type { Creative, Flight, Issue, Mention, Order, Placement, Records, Standing } from "../store.ts";
import { brief, dayIn } from "../time.ts";

/** How long a list can be before it needs a search. */
const SHORT = 10;
/** The most letters of a record's name in a list. */
const LONG = 48;

export const go = (label: string, place: Place, style: "primary" | "secondary" = "secondary"): ActionElement => ({
	type: "button",
	action_id: `go:${place.view}`,
	label,
	value: place,
	style,
});
export const options = (names: Record<string, string>) => Object.entries(names).map(([value, label]) => ({ value, label }));
/** Some days, as short as they can be said: Nov 29 to Dec 31, 2026. In a narrow column, a day stays on one line. */
export const when = (starts: string, ends: string): string => {
	const whole = (day: string, year = true) => brief(day, year).replaceAll(" ", "\u00a0");
	if (starts === "") return "";
	if (ends === "") return `From ${whole(starts)}`;
	return starts === ends ? whole(starts) : `${whole(starts, starts.slice(0, 4) !== ends.slice(0, 4))} to ${whole(ends)}`;
};

/** A cell with a second line, smaller, for what explains the first. scripts/look.mjs draws them; elsewhere they are one line. */
export const lines = (...said: (string | undefined)[]): string => said.filter(Boolean).join("\n");

/** The days of a booking in a list, and below them how long that is from today. The year is left out when it is this one. */
export function timing(starts: string, ends: string, today: string): string {
	if (starts === "") return "";
	const short = (day: string) => brief(day, day.slice(0, 4) !== today.slice(0, 4)).replaceAll(" ", "\u00a0");
	const away = (day: string) => Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
	const days = (many: number) => (many === 1 ? "1 day" : `${many.toLocaleString("en-US")} days`);
	const said = ends === "" ? `From ${short(starts)}` : starts === ends ? short(starts) : `${short(starts)} to ${short(ends)}`;
	if (starts > today) return lines(said, `Starts in ${days(away(starts))}`);
	if (ends === "") return lines(said, "No end");
	return lines(said, ends < today ? `Ended ${days(-away(ends))} ago` : ends === today ? "Ends today" : `${days(away(ends))} left`);
}

/** The title of a part of a screen, with what can be done there. scripts/look.mjs draws it as one by its ID. */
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

/** What was served and seen on each day, as a chart. One day alone says nothing there. */
export function chart(days: { day: string; served: number; seen: number }[]): Block[] {
	if (days.length < 2) return [];
	const line = (name: string, value: "served" | "seen") => ({
		name,
		data: days.map((one): [number, number] => [Date.parse(`${one.day}T00:00:00Z`), one[value]]).sort(([a], [b]) => a - b),
	});
	return [
		{ type: "context", text: "Served and seen on each day. The upper line is served." },
		{ type: "chart", config: { chart_type: "timeseries", height: 240, gradient: true, series: [line("Served", "served"), line("Seen", "seen")] } },
	];
}

export function named(all: Records) {
	const sponsor = (id: number) => all.sponsors.find((one) => one.id === id)?.name ?? `Sponsor ${id}`;
	const order = (one: Order) => `#${one.id} ${one.name || `${sponsor(one.sponsor_id)}, ${KINDS[one.kind] ?? one.kind}`}`;
	const creative = (one: Creative) => one.name || one.title || one.desc || one.alt || `Creative ${one.id}`;
	const placement = (one: Placement) => `${all.sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`;
	const issue = (one: Issue) =>
		`${all.newsletters.find((each) => each.id === one.newsletter_id)?.name ?? "Newsletter"}, ${brief(one.day)}${one.name ? `: ${one.name}` : ""}`;
	const mention = (one: Mention) => {
		if (one.kind !== "issue") return `${one.kind === "post" ? "Post" : "Episode"} ${brief(one.day)}: ${one.name}`;
		const its = all.issues.find((each) => each.id === one.issue_id);
		return its ? issue(its) : `Issue ${one.issue_id}`;
	};
	return { sponsor, order, creative, placement, issue, mention };
}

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

/** Where a flight shows within its placement, in a few words. */
export function where(flight: Flight, all: Records): string {
	const names = pageNames(all);
	const said = (stored: string) => {
		const keys = parts(stored);
		return keys.length > 3 ? `${keys.length} pages` : keys.map((key) => names.get(key) ?? key).join(", ");
	};
	const pages = flight.pages === "" ? "Every page" : said(flight.pages);
	const except = flight.except_pages === "" ? "" : ` except ${said(flight.except_pages)}`;
	const devices =
		flight.devices === ""
			? ""
			: `, ${parts(flight.devices)
					.map((one) => DEVICES[one].toLowerCase())
					.join(" and ")} only`;
	const lands = parts(flight.countries).map(countryName);
	const countries = lands.length === 0 ? "" : `, in ${lands.length > 3 ? `${lands.length} countries` : lands.join(" and ")} only`;
	const times = timesOf(flight);
	return pages + except + devices + countries + (times && `, ${times}`);
}

export const NUMBERS = [
	{ key: "served", label: "Served", format: "number" as const },
	{ key: "seen", label: "Seen", format: "number" as const },
	{ key: "clicks", label: "Clicks", format: "number" as const },
];

export function total(flights: Flight[]) {
	const sum = (name: "served" | "seen" | "clicks") => flights.reduce((so, one) => so + one[name], 0);
	return { served: sum("served"), seen: sum("seen"), clicks: sum("clicks") };
}

/** Those numbers in a list, each with what explains it below: a rate, or what is said of the served ones. */
export const counts = ({ served, seen, clicks }: { served: number; seen: number; clicks: number }, of = "") => {
	const rate = (part: number) => (part > 0 ? percent(part, served) : "");
	const said = (many: number) => many.toLocaleString("en-US");
	return { served: lines(said(served), of), seen: lines(said(seen), rate(seen)), clicks: lines(said(clicks), rate(clicks)) };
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
				title: whole ? "Someone else is on the same pages" : "A competitor has the same days",
				description: `${each.slice(0, 3).join("; ")}${each.length > 3 ? "; and more" : ""}. ${whole ? "One of the two was sold the whole page, so on" : "On"} a page with both placements only one of the two shows, so one gets less than it was sold.`,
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
	return [
		{
			type: "banner",
			title: "It isn’t in every placement",
			description: `It has the whole page, and no flight in ${listed(left.map((one) => one.name))}. That stays empty on the pages where this order shows.`,
		},
	];
}

/** A list. Opening a record comes first, so it is in reach on a phone. A column that says nothing in any row is left out. */
export function table(
	columns: { key: string; label: string; format?: "badge" | "number" | "element" | "relative_time" }[],
	rows: Record<string, unknown>[],
	empty: string,
): Block {
	const says = ({ key }: { key: string }) => rows.some((row) => row[key] !== undefined && row[key] !== null && row[key] !== "");
	return { type: "table", page_action_id: "list", empty_text: empty, columns: rows.length === 0 ? columns : columns.filter(says), rows };
}
/** The same table without one of its columns, for a screen that says it already. */
export const without = (key: string, block: Block): Block =>
	block.type === "table" ? { ...block, columns: block.columns.filter((one) => one.key !== key) } : block;

/** A row's button, which is the name of its record, and what is said below it. */
export function open(view: Place["view"], id: number, name: string, more = ""): ActionElement {
	const letters = [...name.replace(/^#\d+ /, "")];
	const short =
		letters.length > LONG
			? `${letters
					.slice(0, LONG - 1)
					.join("")
					.trimEnd()}…`
			: letters.join("");
	return go(lines(`#${id} ${short}`.trim(), more), { view, id });
}
/** The column of those buttons, by what they name. */
export const opens = (label: string) => ({ key: "open", label, format: "element" as const });

/** The search above a list, and whether it shows the archived ones. A short list needs none. */
export function finding(all: Records): Block[] {
	const { part } = all;
	if (!part) return [];
	const { table: view, search, archived, total: many, some } = part;
	const given = { search, archived: archived ? "1" : "" };
	return [
		...(many > SHORT || search !== ""
			? [
					{
						type: "form",
						block_id: `find-${view}-${search}-${given.archived}`,
						fields: [
							{ type: "text_input", action_id: "search", label: "Search, by a name or a number", initial_value: search },
							...(archived || some
								? [
										{
											type: "select",
											action_id: "archived",
											label: "Which ones",
											options: options({ "": "Not archived", 1: "Archived" }),
											initial_value: given.archived,
										},
									]
								: []),
						],
						submit: { label: "Search", action_id: `find:${view}` },
					} as Block,
				]
			: archived || some
				? [
						{
							type: "actions",
							elements: [go(archived ? "Back to the others" : "Show the archived ones", { view, given: { archived: archived ? "" : "1" } })],
						} as Block,
					]
				: []),
	];
}

/** The way to a list's other pages, below it. */
export function paging(all: Records): Block[] {
	const { part } = all;
	if (!part || (part.total <= PAGE && part.page === 1)) return [];
	const { table: view, search, archived, page, total: many } = part;
	const to = (at: number): Place => ({ view, given: { search, archived: archived ? "1" : "", page: String(at) } });
	const last = Math.max(1, Math.ceil(many / PAGE));
	return [
		{ type: "context", text: `Page ${page} of ${last}, ${many.toLocaleString("en-US")} in all.` },
		{
			type: "actions",
			elements: [...(page > 1 ? [go("Previous page", to(Math.min(page - 1, last)))] : []), ...(page < last ? [go("Next page", to(page + 1))] : [])],
		},
	];
}

/** What a flight was sold, in a word or two. */
export const sells = (one: Flight): string => (one.tier === "house" ? "House" : voiceOf(one) > 0 ? `${voiceOf(one)}%` : "Splits the rest");

export type Stood = Flight & Standing;

/** What was typed in one of a record's smaller forms, when it couldn't be saved. Null when nothing was. */
export const typed = (given: Record<string, string>, action: string, name: string): string | null => given[`${action}.${name}`] ?? null;
