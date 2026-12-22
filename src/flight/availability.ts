/**
 * Availability: which days of a placement are sold, which bookings are in each
 * other's way, and when a package can start. Pure.
 *
 * It only warns and advises. Nothing here changes what a request is answered.
 *
 * A booking holds its days from the moment it is a draft, so one that waits to
 * be paid isn't sold again. House flights hold nothing: they fill what is free.
 */

import { shared } from "./orders.ts";
import { isAddress, parts } from "./pages.ts";
import type { Records } from "./store.ts";
import { addDays } from "./time.ts";

/** The last day of what has no end. */
export const FOREVER = "9999-12-31";

/** Order statuses that hold their days. */
export const HOLDS = ["draft", "authorized", "paused"];

/** Days in a row, the first and the last included. */
export interface Span {
	starts: string;
	ends: string;
}

/** What someone has, or wants: a placement on some pages. */
export interface Spot {
	/** 0 is a sponsor who isn't known yet. */
	sponsor: number;
	placement: number;
	tier: string;
	pages: string[];
	except: string[];
	devices: string[];
}

export interface Held extends Spot, Span {
	flight: number;
	order: number;
	draft: boolean;
}

/** A flight and its order, as they are stored. */
export interface Sold {
	id: number;
	order_id: number;
	placement_id: number;
	sponsor_id: number;
	status: string;
	tier: string;
	enabled: number;
	starts: string;
	ends: string;
	order_starts: string;
	order_ends: string;
	pages: string;
	except_pages: string;
	devices: string;
}

/** The days some flights hold. */
export function holding(sold: Sold[]): Held[] {
	return sold
		.filter((one) => one.enabled === 1 && one.tier !== "house" && HOLDS.includes(one.status))
		.map((one) => {
			const { starts, ends } = shared(one, { starts: one.order_starts, ends: one.order_ends });
			return { flight: one.id, order: one.order_id, sponsor: one.sponsor_id, placement: one.placement_id, tier: one.tier, draft: one.status === "draft", starts, ends: ends || FOREVER, pages: parts(one.pages), except: parts(one.except_pages), devices: parts(one.devices) };
		})
		.filter((one) => one.starts <= one.ends);
}

const kept = new WeakMap<Records, Held[]>();

/** The days every flight in the records holds. */
export function held(all: Records): Held[] {
	const before = kept.get(all);
	if (before) return before;
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const found = holding(
		all.flights.flatMap((flight) => {
			const order = orders.get(flight.order_id);
			return order ? [{ ...flight, sponsor_id: order.sponsor_id, status: order.status, order_starts: order.starts, order_ends: order.ends }] : [];
		}),
	);
	kept.set(all, found);
	return found;
}

const kind = (key: string): string => (isAddress(key) ? "/" : key.split(":")[0]);

/** Whether one page can be at both addresses. When that can't be told, it can. */
function together(one: string, other: string): boolean {
	const [[path, query = ""], [path2, query2 = ""]] = [one.split("?"), other.split("?")];
	const [asked, asked2] = [new URLSearchParams(query), new URLSearchParams(query2)];
	if ([...asked].some(([name, value]) => asked2.has(name) && !`${value}${asked2.get(name)}`.includes("*") && asked2.get(name) !== value)) return false;
	// What comes before the first star. /blog/* is /blog too.
	const start = (address: string) => address.split("*")[0].replace(/\/$/, "");
	const [plain, plain2] = [!path.includes("*"), !path2.includes("*")];
	if (plain && plain2) return path === path2;
	if (plain) return start(path).startsWith(start(path2));
	if (plain2) return start(path2).startsWith(start(path));
	return start(path).startsWith(start(path2)) || start(path2).startsWith(start(path));
}

/**
 * Whether two flights can be for the same request. Two values of one targeting
 * key count as different pages: topic:cooking and topic:travel are sold apart,
 * though a page may set both.
 */
export function meets(one: Spot, other: Spot): boolean {
	if (one.placement !== other.placement) return false;
	if (one.devices.length > 0 && other.devices.length > 0 && !one.devices.some((device) => other.devices.includes(device))) return false;
	const kinds = new Set(one.pages.map(kind));
	for (const each of kinds) {
		const [mine, theirs] = [one, other].map((spot) => spot.pages.filter((key) => kind(key) === each));
		if (theirs.length > 0 && !mine.some((key) => theirs.some((their) => (each === "/" ? together(key, their) : key === their)))) return false;
	}
	// All the pages of one are left out by the other.
	const out = (spot: Spot, by: Spot) => [...new Set(spot.pages.map(kind))].some((each) => spot.pages.filter((key) => kind(key) === each).every((key) => by.except.includes(key)));
	return !out(one, other) && !out(other, one);
}

export interface Taken extends Span {
	/** The sponsors who have it then. */
	by: number[];
}

/**
 * The days a placement has no room for one more spot, given the bookings
 * there are and how many sponsors it takes at once (0 is any number). An
 * Exclusive flight takes the whole placement on its pages.
 */
export function taken(spot: Spot, bookings: Held[], room: number): Taken[] {
	const near = bookings.filter((one) => one.sponsor !== spot.sponsor && meets(spot, one));
	const alone = (one: Spot) => one.tier === "exclusive";
	if (near.length === 0 || (room === 0 && !alone(spot) && !near.some(alone))) return [];
	const beside = new Map(near.map((one) => [one, new Set(near.filter((other) => meets(one, other)))]));

	// Nothing changes between one booking's first or last day and the next.
	const marks = [...new Set(near.flatMap((one) => [one.starts, ...(one.ends === FOREVER ? [] : [addDays(one.ends, 1)])]))].sort();
	const spans: Taken[] = [];
	for (const [index, starts] of marks.entries()) {
		const there = near.filter((one) => one.starts <= starts && starts <= one.ends);
		// The most sponsors that can meet on one page: two on different pages leave room on each.
		const crowd = () => Math.max(0, ...there.map((one) => new Set(there.filter((other) => beside.get(one)?.has(other)).map((other) => other.sponsor)).size));
		if (there.length === 0 || !(alone(spot) || there.some(alone) || (room > 0 && crowd() >= room))) continue;
		const ends = index + 1 < marks.length ? addDays(marks[index + 1], -1) : FOREVER;
		const by = there.map((one) => one.sponsor);
		const last = spans.at(-1);
		if (last && addDays(last.ends, 1) === starts) Object.assign(last, { ends, by: [...new Set([...last.by, ...by])] });
		else spans.push({ starts, ends, by: [...new Set(by)] });
	}
	return spans;
}

/** The part of some days that is inside others. */
export function within<T extends Span>(spans: T[], { starts, ends }: Span): T[] {
	return spans.filter((one) => one.starts <= ends && one.ends >= starts).map((one) => ({ ...one, starts: one.starts > starts ? one.starts : starts, ends: one.ends < ends ? one.ends : ends }));
}

/** The days from which something that runs this long is free all the way, among the first days that can be chosen. */
export function openings(spans: Span[], days: number, { starts, ends }: Span): Span[] {
	const open: Span[] = [];
	let next = starts;
	for (const one of [...spans].sort((a, b) => a.starts.localeCompare(b.starts))) {
		// Starting later than this would run into it.
		const last = addDays(one.starts, -days);
		if (last >= next) open.push({ starts: next, ends: last < ends ? last : ends });
		if (one.ends >= next) next = one.ends === FOREVER ? FOREVER : addDays(one.ends, 1);
		if (next > ends) return open;
	}
	return [...open, { starts: next, ends }];
}

/** Where a flight is in another booking's way, from today on. */
export function clashes(flight: number, all: Records, today: string): Taken[] {
	const one = held(all).find((each) => each.flight === flight);
	const placement = all.placements.find((each) => each.id === one?.placement);
	if (!one || !placement) return [];
	return within(taken(one, held(all), placement.room), { starts: one.starts > today ? one.starts : today, ends: one.ends });
}
