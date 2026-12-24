/**
 * The calendar on the Availability screen: which days of each placement are sold,
 * on hold or free, over a month or a quarter from today on, and what is booked
 * then. Pure. The numbers are availability.ts's and newsletters.ts's: nothing is
 * worked out again here.
 */

import type { ActionElement } from "@emdash-cms/blocks/server";

import { FOREVER, type Held, held, type Shares, shares, type Span, within } from "./availability.ts";
import { voiceOf } from "./engine.ts";
import { filled, takers } from "./newsletters.ts";
import { lapsed, shared } from "./orders.ts";
import { named, open, opened, when } from "./screens/shared.ts";
import type { Issue, Mention, Order, Records } from "./store.ts";
import { addDays, brief, dayIn, isDay, weekday, written } from "./time.ts";

/** What is chosen on the calendar. */
export interface Shown extends Span {
	by: "month" | "quarter";
	site: number;
	/** From 1 on. */
	page: number;
	/** The day that was pressed, and in which row. Without a row, in all of them. */
	day: string;
	lane: string;
}

/** A day, or some in a row where a quarter shows. */
export interface Cell extends Span {
	/** What is above it: a day of the month. */
	label: string;
	/** What it is called when it is read out. */
	name: string;
	/** How many days it is. */
	days: number;
	weekend?: true;
	today?: true;
	/** The letter of its weekday, where each cell is a day. */
	letter?: string;
	/** A week starts here, where each cell is a day: a line is drawn before it. */
	first?: true;
}

/** What one row says of a cell. Null is a day that is over, or without anything to sell. */
export type Mark = {
	sold: number;
	held: number;
	/** The part that is free, of 100, which gives it its color. Under 0 where nothing is for sale: only what is planned. */
	free: number;
	says: string;
	/** What is free, as short as it gets and in a few words. The short one is empty where it is as the cell before. */
	mark: string;
	long: string;
} | null;

/** How many colors sponsors take turns with. */
export const TONES = 6;

/** A booking over its days. */
export interface Bar {
	open: ActionElement;
	/** Its first and last day among the days shown, from 1 on. */
	from: number;
	to: number;
	/** The line it is on, so that none covers another. */
	line: number;
	held?: true;
	/** Nothing is booked: the days are kept for its sponsor to renew. */
	kept?: true;
	paused?: true;
	says: string;
	/** Its sponsor and its part, which is what its bar says. */
	name: string;
	part: string;
	/** Its sponsor's color, so that one sponsor looks the same in every row. */
	tone: number;
	/** It began before the first day shown, or goes on after the last. */
	began?: true;
	goes?: true;
	/** Its last day, said where it goes on after what is shown. */
	last: string;
	/** The day among those shown on which its hold runs out, from 1 on, or 0. */
	until: number;
	/** What moving it takes: its flight and its days as they are stored, without a last day where it has none. Days that are kept can't be moved. */
	move?: Move;
}

/** A flight as its bar is moved. */
export interface Move {
	flight: number;
	starts: string;
	ends: string;
	/** Its order's status where that isn't a draft: its sponsor was promised these days, so a move asks first (`asksOf()`). */
	promised?: string;
}

export interface Lane {
	key: string;
	open: ActionElement | null;
	name: string;
	/** What is free, in words. */
	free: string;
	/** What else there is to know. */
	note: string;
	/** The same in a few words, for a glance, and how good that is for someone who sells. */
	head: { says: string; is: "free" | "part" | "out" | "none" };
	/** Days that are the same are drawn as one. Not where each cell is something of its own, like an issue. */
	joined?: true;
	cells: Mark[];
	bars: Bar[];
	/** How many bookings have no bar here, because there are so many. */
	more: number;
}

export interface CalendarBlock {
	type: "calendar";
	block_id: string;
	title: string;
	shown: Shown;
	/** The first days of what is before and after. Empty when that is over. */
	before: string;
	after: string;
	sites: { id: number; name: string }[];
	days: number;
	/** Today among the days, from 1 on, or 0 where it isn't shown. */
	today: number;
	/** The months over the days, where there are several. */
	months: { name: string; from: number; to: number }[];
	/** The newest change there was when this was drawn: a move after another change to its booking is refused. */
	seen: number;
	cells: Cell[];
	lanes: Lane[];
	total: number;
	size: number;
	chosen: { title: string; rows: { open: ActionElement; says: string }[]; more: number } | null;
}

/** How many rows it draws at a time. */
export const LANES = 20;
/** How many bookings of a placement can be over each other. */
const LINES = 5;
/** How many bookings of a day it lists. */
const LISTED = 50;
/** How many parts of a month are said one by one. */
const SAID = 6;

const month = (day: string) => `${day.slice(0, 7)}-01`;
const later = (day: string, months: number) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + months, 1)).toISOString().slice(0, 10);
const quarter = (day: string) => later(month(day), -((Number(day.slice(5, 7)) - 1) % 3));
const many = ({ starts, ends }: Span) => Math.round((Date.parse(ends) - Date.parse(starts)) / 86400000) + 1;
/** The last year it goes to is far away, so that a day typed by hand can't break it. */
const LAST = "2100-01-01";

/** What was chosen, as it can be shown: never a time that is over. */
export function shownIn(given: Record<string, string>, today: string): Shown {
	const by = given.by === "quarter" ? "quarter" : "month";
	const asked = isDay(given.from ?? "") && given.from > today && given.from < LAST ? given.from : today;
	const starts = by === "quarter" ? quarter(asked) : month(asked);
	const ends = addDays(later(starts, by === "quarter" ? 3 : 1), -1);
	const day = isDay(given.day ?? "") && given.day >= starts && given.day <= ends ? given.day : "";
	return { by, starts, ends, site: Number(given.site) || 0, page: Math.max(1, Math.trunc(Number(given.page)) || 1), day, lane: day ? (given.lane ?? "") : "" };
}

/** The days of a month, or the weeks of a quarter. Its first and last week take what is too short to press. */
export function cellsOf({ by, starts, ends }: Pick<Shown, "by" | "starts" | "ends">, today: string): Cell[] {
	const days = Array.from({ length: many({ starts, ends }) }, (_, at) => addDays(starts, at));
	const spans: Span[] = by === "month" ? days.map((day) => ({ starts: day, ends: day })) : [];
	if (by === "quarter")
		for (const day of days) {
			const last = spans.at(-1);
			const fresh = weekday(day) === 0 && many({ starts, ends: day }) > 4 && many({ starts: day, ends }) >= 4;
			if (last && !fresh) last.ends = day;
			else spans.push({ starts: day, ends: day });
		}
	return spans.map((one) => ({
		...one,
		days: many(one),
		label: String(Number(one.starts.slice(8))),
		name:
			one.starts === one.ends
				? new Date(`${one.starts}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })
				: when(one.starts, one.ends),
		...(by === "month" && weekday(one.starts) > 4 && { weekend: true as const }),
		...(by === "month" && { letter: "MTWTFSS"[weekday(one.starts)] }),
		...(by === "month" && one.starts !== starts && weekday(one.starts) === 0 && { first: true as const }),
		...(one.starts <= today && today <= one.ends && { today: true as const }),
	}));
}

const left = (free: number) => (free === 100 ? "All of it" : free === 0 ? "Nothing" : `${free}%`);
const spanned = ({ starts, ends }: Span) => (starts === ends ? brief(starts, false) : `${brief(starts, false)} to ${brief(ends, false)}`);

const count = (some: number, what: string) => `${some} ${what}${some === 1 ? "" : "s"}`;

/** What is free on some days, at a glance: the least and the most of it. */
export function headOf(free: number[]): Lane["head"] {
	if (free.length === 0) return { says: "", is: "none" };
	const [least, most] = [Math.min(...free), Math.max(...free)];
	if (most === 0) return { says: "Sold out", is: "out" };
	if (least === 100) return { says: "All free", is: "free" };
	return { says: least === most ? `${least}% free` : `${least}% to ${most}% free`, is: "part" };
}

/** What is free on some days, in words: each part of them, or the least and the most where there are many. */
export function sayFree(days: Shares[]): string {
	const spans: (Span & { free: number })[] = [];
	for (const { starts, ends, free } of days) {
		const last = spans.at(-1);
		if (last?.free === free) last.ends = ends;
		else spans.push({ starts, ends, free });
	}
	if (spans.length === 0) return "";
	if (spans.length === 1) return `${left(spans[0].free)} is free`;
	if (spans.length <= SAID) return `Free: ${spans.map((one) => `${left(one.free).toLowerCase()} ${spanned(one)}`).join("; ")}`;
	const free = spans.map((one) => one.free);
	const most = Math.max(...free);
	const best = spans.filter((one) => one.free === most);
	return `Free: from ${left(Math.min(...free)).toLowerCase()} to ${left(most).toLowerCase()}, the most ${best.slice(0, 2).map(spanned).join(" and ")}${best.length > 2 ? " and later" : ""}`;
}

/** Something to sell, and how its row is drawn. Only the rows that show are. */
interface Row {
	key: string;
	site: number;
	draw: () => Lane;
	/** Everything booked on some days, the first to end first. */
	on: (span: Span) => { open: ActionElement; says: string }[];
}

/** The day it is at a site. */
export const dayAt = (all: Records, now: number) => {
	const days = new Map(all.sites.map((one) => [one.id, dayIn(now, one.time_zone)]));
	return (site: number) => days.get(site) ?? dayIn(now, "UTC");
};

/** What is booked in placements from today on, with its order. */
export interface Booked extends Held {
	order: Order;
	today: string;
}

export function bookedIn(all: Records, now: number): Booked[] {
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const flights = new Map(all.flights.map((one) => [one.id, one]));
	const at = dayAt(all, now);
	return opened(all).flatMap((placement) => {
		const today = at(placement.site_id);
		return held(all, today).flatMap((one) => {
			const order = orders.get(flights.get(one.flight)?.order_id ?? 0);
			return one.placement === placement.id && order && one.ends >= today ? [{ ...one, order, today }] : [];
		});
	});
}

/** The part it has, in words. */
export const sayPart = (one: Held) => (voiceOf(one) > 0 ? `${voiceOf(one)}%` : "Splits the rest");
/** That days are kept for a sponsor who may renew first, and until when. */
export const sayKept = (one: Held) => `Kept for them to renew until ${brief(one.until)}`;
const sayHold = (order: Order) =>
	order.status === "draft" ? `On hold${order.held_until ? ` until ${brief(order.held_until)}` : ""}` : order.status === "paused" ? "Paused" : "";
const sayHeld = (one: Booked) => (one.kept ? sayKept(one) : sayHold(one.order));
/** The booking a part of it is from, with all of its days. */
const wholeOf = (one: Booked, its: Booked[]) => its.find((each) => each.flight === one.flight && each.kept === one.kept) as Booked;
const sentence = (...parts: string[]) => parts.filter(Boolean).join(". ");

/** Bookings on as few lines as they fit, in the order they come. */
export function lined<T extends Span>(some: T[]): (T & { line: number })[] {
	const lines: string[] = [];
	return some.map((one) => {
		const free = lines.findIndex((ends) => ends < one.starts);
		const line = free === -1 ? lines.length : free;
		lines[line] = one.ends;
		return { ...one, line: line + 1 };
	});
}

/** What to say before a booking that isn't a draft is moved. Empty for a draft: nobody was promised its days. */
type Days = { starts: string; ends: string };

/**
 * The days an order needs for its flight to show on all of its new ones, or nothing where it has them already.
 * An order that ran on the flight's own days keeps doing so; another one only grows.
 */
export function orderDays(order: Days, flight: Days, to: Days): Days | undefined {
	const was = shared(flight, order);
	if (was.starts === order.starts && was.ends === order.ends) return to.starts === order.starts && to.ends === order.ends ? undefined : to;
	const starts = to.starts < order.starts ? to.starts : order.starts;
	const ends = order.ends === "" || to.ends === "" ? "" : to.ends > order.ends ? to.ends : order.ends;
	return starts === order.starts && ends === order.ends ? undefined : { starts, ends };
}

export function calendar(all: Records, booked: Booked[], given: Record<string, string>, now: number): CalendarBlock {
	const name = named(all);
	const at = dayAt(all, now);
	const today = at(all.sites[0]?.id ?? 0);
	const shown = shownIn(given, today);
	const cells = cellsOf(shown, today);
	const several = all.sites.length > 1;
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const keeps = (order: Order | undefined, day: string): order is Order => order !== undefined && order.status !== "cancelled" && !lapsed(order, day);

	const placements = opened(all).map((placement): Row => {
		const its = booked.filter((one) => one.placement === placement.id);
		const day = at(placement.site_id);
		return {
			key: `placements-${placement.id}`,
			site: placement.site_id,
			on: (span) =>
				within(its, span)
					.sort((a, b) => voiceOf(b) - voiceOf(a) || a.flight - b.flight)
					.map((one) => {
						const whole = wholeOf(one, its);
						const { sponsor_id, status } = one.order;
						return {
							open: open("orders", one.order.id, name.order(one.order)),
							says: sentence(
								`${name.sponsor(sponsor_id)}, ${sayPart(one).toLowerCase()}, ${when(whole.starts, whole.ends === FOREVER ? "" : whole.ends)}`,
								sayHeld(one),
								whole.ends <= span.ends && !one.kept && status !== "draft"
									? `Ends ${span.starts === span.ends ? "on this day" : `on ${brief(whole.ends, false)}`}`
									: "",
							),
						};
					}),
			draw: () => {
				const days = shown.ends < day ? [] : shares(placement.id, all, day, { starts: shown.starts > day ? shown.starts : day, ends: shown.ends });
				let before = "";
				const marks = cells.map((cell): Mark => {
					const there = within(days, cell);
					if (there.length === 0) return null;
					const { sold, drafts, free } = there.reduce((a, b) => (b.free < a.free ? b : a));
					const mark = `${free}%`;
					const same = mark === before;
					before = mark;
					return {
						sold,
						held: drafts,
						free,
						mark: same ? "" : mark,
						long: free === 100 ? "All free" : free === 0 ? "Sold out" : `${free}% free`,
						says: `${left(free)}${there.length > 1 ? " is free on its fullest day" : " is free"}, ${sold}% sold${drafts > 0 ? `, ${drafts}% on hold` : ""}`,
					};
				});
				const near = within(its, { starts: shown.starts > day ? shown.starts : day, ends: shown.ends });
				const splitting = Math.max(0, ...days.map((one) => one.splitting));
				const placed = lined(near.sort((a, b) => a.starts.localeCompare(b.starts) || voiceOf(b) - voiceOf(a) || a.flight - b.flight));
				const bars = placed
					.filter((one) => one.line <= LINES)
					.map((one): Bar => {
						const whole = wholeOf(one, its);
						return {
							open: open("orders", one.order.id, name.order(one.order)),
							from: many({ starts: shown.starts, ends: one.starts }),
							to: many({ starts: shown.starts, ends: one.ends }),
							line: one.line,
							name: name.sponsor(one.order.sponsor_id),
							part: sayPart(one),
							tone: one.order.sponsor_id % TONES,
							...(one.starts > whole.starts && { began: true as const }),
							...(one.ends < whole.ends && { goes: true as const }),
							last: whole.ends === FOREVER ? "" : brief(whole.ends, false),
							...(!one.kept && {
								move: {
									flight: one.flight,
									starts: whole.starts,
									ends: whole.ends === FOREVER ? "" : whole.ends,
									...(one.order.status !== "draft" && { promised: one.order.status }),
								},
							}),
							until: one.order.status === "draft" && one.until >= shown.starts && one.until <= shown.ends ? many({ starts: shown.starts, ends: one.until }) : 0,
							says: `${name.sponsor(one.order.sponsor_id)}, ${sayPart(one).toLowerCase()}, ${when(whole.starts, whole.ends === FOREVER ? "" : whole.ends)}${sayHeld(one) && `. ${sayHeld(one)}`}`,
							...(one.order.status === "draft" && { held: true as const }),
							...(one.kept && { kept: true as const }),
							...(!one.kept && one.order.status === "paused" && { paused: true as const }),
						};
					});
				return {
					key: `placements-${placement.id}`,
					name: several ? name.placement(placement) : placement.name,
					open: open("placements", placement.id, several ? name.placement(placement) : placement.name),
					free: sayFree(days),
					head: headOf(days.map((one) => one.free)),
					joined: true as const,
					note: splitting > 0 ? `${splitting === 1 ? "One sponsor shares" : `Up to ${splitting} sponsors share`} the rest` : "",
					cells: marks,
					bars,
					more: placed.length - bars.length,
				};
			},
		};
	});

	const taken = takers(all);
	const newsletters = all.newsletters
		.filter((one) => one.enabled)
		.map((newsletter): Row => {
			const day = at(newsletter.site_id);
			const its = all.issues.filter((one) => one.newsletter_id === newsletter.id && one.day >= day).sort((a, b) => a.day.localeCompare(b.day));
			const inside = (span: Span) => its.filter((one) => one.day >= span.starts && one.day <= span.ends);
			const spots = (one: Issue) => {
				const { open: free, sold, held: promised } = filled(one, taken, day);
				return { free, sold, promised };
			};
			const say = (one: Issue) => {
				const { free, sold, promised } = spots(one);
				return `${free} of ${one.spots} ${one.spots === 1 ? "spot" : "spots"} free, ${sold} sold${promised > 0 ? `, ${promised} on hold` : ""}`;
			};
			return {
				key: `newsletters-${newsletter.id}`,
				site: newsletter.site_id,
				on: (span) =>
					inside(span).flatMap((issue) => [
						{ open: open("issues", issue.id, name.issue(issue)), says: say(issue) },
						...all.mentions.flatMap((one) => {
							const order = one.issue_id === issue.id ? orders.get(one.order_id) : undefined;
							return keeps(order, day)
								? [{ open: open("orders", order.id, name.order(order)), says: sentence(`${name.sponsor(order.sponsor_id)}, in this issue`, sayHold(order)) }]
								: [];
						}),
					]),
				draw: () => {
					const here = inside(shown);
					const free = here.filter((one) => spots(one).free > 0);
					const days = free.slice(0, SAID).map((one) => `${brief(one.day, false)} (${spots(one).free})`);
					return {
						key: `newsletters-${newsletter.id}`,
						name: newsletter.name,
						open: open("newsletters", newsletter.id, newsletter.name),
						free:
							here.length === 0
								? "No issue is planned"
								: free.length === 0
									? `${here.length === 1 ? "Its issue is" : `All ${here.length} issues are`} full`
									: `Spots free: ${days.join(", ")}${free.length > SAID ? ` and ${free.length - SAID} more issues` : ""}`,
						note: "",
						head:
							here.length === 0
								? { says: "", is: "none" as const }
								: free.length === 0
									? { says: "Full", is: "out" as const }
									: {
											says: `${count(
												free.reduce((sum, one) => sum + spots(one).free, 0),
												"spot",
											)} free`,
											is: free.length === here.length ? ("free" as const) : ("part" as const),
										},
						cells: cells.map((cell) => {
							const some = inside(cell);
							if (some.length === 0) return null;
							const all = some.map(spots);
							const sum = (what: "free" | "sold" | "promised") => all.reduce((so, one) => so + one[what], 0);
							const most = Math.max(1, sum("free") + sum("sold") + sum("promised"));
							return {
								sold: Math.round((sum("sold") / most) * 100),
								held: Math.round((sum("promised") / most) * 100),
								free: Math.round((sum("free") / most) * 100),
								mark: String(sum("free")),
								long: sum("free") === 0 ? "Full" : `${sum("free")} free`,
								says: some.map((one) => `${name.issue(one)}: ${say(one)}`).join(". "),
							};
						}),
						bars: [],
						more: 0,
					};
				},
			};
		});

	const others = all.sites.flatMap((site): Row[] => {
		const day = at(site.id);
		const its = all.mentions.filter((one) => one.kind !== "issue" && one.site_id === site.id && one.day >= day && keeps(orders.get(one.order_id), day));
		if (its.length === 0) return [];
		const inside = (span: Span) => its.filter((one) => one.day >= span.starts && one.day <= span.ends).sort((a, b) => a.day.localeCompare(b.day));
		const say = (one: Mention) => {
			const order = orders.get(one.order_id) as Order;
			return sentence(name.sponsor(order.sponsor_id), sayHold(order));
		};
		return [
			{
				key: `mentions-${site.id}`,
				site: site.id,
				on: (span) => inside(span).map((one) => ({ open: open("mentions", one.id, name.mention(one)), says: say(one) })),
				draw: () => {
					const here = inside(shown);
					return {
						key: `mentions-${site.id}`,
						name: several ? `${site.name}: posts and episodes` : "Posts and episodes",
						open: null,
						free: here.length === 0 ? "None is planned" : `${here.length === 1 ? "One is" : `${here.length} are`} planned`,
						note: "",
						head: { says: here.length === 0 ? "" : `${here.length} planned`, is: "none" as const },
						cells: cells.map((cell) => {
							const some = inside(cell);
							if (some.length === 0) return null;
							const drafts = some.filter((one) => orders.get(one.order_id)?.status === "draft").length;
							const part = Math.round((drafts / some.length) * 100);
							return {
								sold: 100 - part,
								held: part,
								free: -1,
								mark: String(some.length),
								long: `${some.length} planned`,
								says: some.map((one) => `${name.mention(one)}, ${say(one)}`).join(". "),
							};
						}),
						bars: [],
						more: 0,
					};
				},
			},
		];
	});

	const rows = [...placements, ...newsletters, ...others].filter((one) => shown.site === 0 || one.site === shown.site);
	const page = Math.min(shown.page, Math.max(1, Math.ceil(rows.length / LANES)));
	const lanes = rows.slice((page - 1) * LANES, page * LANES).map((one) => one.draw());
	const cell = shown.day ? cells.find((one) => one.starts <= shown.day && shown.day <= one.ends) : undefined;
	const lane = lanes.find((one) => one.key === shown.lane);
	// A day that is over isn't kept here: it is in the reports.
	const listed = cell
		? rows
				.filter((one) => !lane || one.key === lane.key)
				.flatMap((one) => {
					const day = at(one.site);
					const where = lane ? "" : (lanes.find((each) => each.key === one.key)?.name ?? "");
					return cell.ends < day
						? []
						: one
								.on({ starts: cell.starts > day ? cell.starts : day, ends: cell.ends })
								.map((each) => (where ? { ...each, says: `${where}. ${each.says}` } : each));
				})
		: [];
	const { starts, ends, by } = shown;
	const after = addDays(ends, 1);
	return {
		type: "calendar",
		block_id: "calendar",
		title: by === "month" ? written(starts).replace(/ \d+,/, "") : `${written(starts).split(" ")[0]} to ${written(ends).replace(/ \d+,/, "")}`,
		shown: { ...shown, page, lane: lane?.key ?? "" },
		before: starts <= today ? "" : later(starts, by === "month" ? -1 : -3),
		after: after < LAST ? after : "",
		sites: several ? all.sites.map(({ id, name }) => ({ id, name })) : [],
		days: many(shown),
		today: today >= starts && today <= ends ? many({ starts, ends: today }) : 0,
		seen: all.version,
		months:
			by === "month"
				? []
				: [0, 1, 2].map((more) => {
						const first = later(starts, more);
						return {
							name: new Date(`${first}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long" }),
							from: many({ starts, ends: first }),
							to: many({ starts, ends: addDays(later(first, 1), -1) }),
						};
					}),
		cells,
		lanes,
		total: rows.length,
		size: LANES,
		chosen: cell ? { title: `${cell.name}${lane ? `: ${lane.name}` : ""}`, rows: listed.slice(0, LISTED), more: Math.max(0, listed.length - LISTED) } : null,
	};
}
