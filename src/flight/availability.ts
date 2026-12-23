/**
 * Availability: which days are sold, which bookings are in each other's way, and
 * when a package can start. Pure.
 *
 * It has no rules of its own. It puts the bookings of each day through the split
 * every request goes through (engine.ts), and looks at what each would get. It
 * only warns and advises: nothing here changes what a request is answered.
 *
 * A booking holds its days from the moment it is a draft, so one that waits to
 * be paid isn't sold again.
 */

import { type Candidate, explain, voiceOf } from "./engine.ts";
import { shared } from "./orders.ts";
import { DEVICES, isAddress, keysAt, parts, type Visit } from "./pages.ts";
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

/** What someone has, or wants: a part of a placement's traffic on some pages. */
export interface Spot {
	/** 0 is a sponsor who isn't known yet. */
	sponsor: number;
	placement: number;
	tier: string;
	voice: number;
	pages: string[];
	except: string[];
	devices: string[];
}

export interface Held extends Spot, Span {
	flight: number;
}

/** A flight and its order, as they are stored. */
export interface Sold {
	id: number;
	placement_id: number;
	sponsor_id: number;
	status: string;
	tier: string;
	voice: number;
	enabled: number;
	starts: string;
	ends: string;
	order_starts: string;
	order_ends: string;
	pages: string;
	except_pages: string;
	devices: string;
}

/** The days some flights hold. House flights hold none: they fill what is free. */
export function holding(sold: Sold[]): Held[] {
	return sold
		.filter((one) => one.enabled === 1 && one.tier !== "house" && HOLDS.includes(one.status))
		.map((one) => {
			const { starts, ends } = shared(one, { starts: one.order_starts, ends: one.order_ends });
			return {
				flight: one.id,
				sponsor: one.sponsor_id,
				placement: one.placement_id,
				tier: one.tier,
				voice: one.voice,
				starts,
				ends: ends || FOREVER,
				pages: parts(one.pages),
				except: parts(one.except_pages),
				devices: parts(one.devices),
			};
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

/** Targeting that no flight names: a page like any other. */
const ELSEWHERE = "?";

/**
 * The requests a spot is for, one of each kind: every page it names, or the
 * pages the others name and one that nobody does. Two pages of different kinds,
 * such as an address and a topic, are only taken together when the spot names
 * both, because nothing says which pages set which topic.
 */
function visits(spot: Spot, others: Held[]): Visit[] {
	const named = [...new Set([spot, ...others].flatMap((one) => [...one.pages, ...one.except]))];
	const pages = named.map((key) => ({ key, name: key }));
	// A page at an address is at every other address that fits it too.
	const page = (key: string) => (isAddress(key) ? keysAt(pages, key.replaceAll("*", "x")) : [key]);
	const kind = (key: string) => (isAddress(key) ? "/" : key.split(":")[0]);
	const kinds = [...new Set(spot.pages.map(kind))].map((each) => spot.pages.filter((key) => kind(key) === each));
	const places =
		kinds.length > 0
			? kinds.reduce<string[][]>((so, keys) => so.flatMap((before) => keys.map((key) => [...before, ...page(key)])), [[ELSEWHERE]])
			: [[ELSEWHERE], ...named.map((key) => [ELSEWHERE, ...page(key)])];
	const devices = spot.devices.length > 0 ? spot.devices : others.some((one) => one.devices.length > 0) ? Object.keys(DEVICES) : [""];
	return places.flatMap((keys) => devices.map((device) => ({ keys, device, sizes: [] })));
}

const candidate = (spot: Spot, id: number): Candidate => ({
	id,
	order: id,
	creative: id,
	tier: spot.tier,
	voice: spot.voice,
	share: 1,
	starts: "",
	ends: "",
	rules: { pages: spot.pages, except: spot.except, devices: spot.devices, size: "" },
	spent: null,
	problems: [],
});

export interface Taken extends Span {
	/** The sponsors who have it then. */
	by: number[];
}

/**
 * The days a spot is in the way, given the bookings there are. One without a
 * share of voice splits what is left, so its days are taken only when nothing is
 * left on any of its pages. One with a voice needs that much on all of its pages,
 * and has to leave something for those who split.
 */
export function taken(spot: Spot, bookings: Held[]): Taken[] {
	const wants = voiceOf(spot);
	// Those who split what is left never take anything from anyone.
	const near = bookings.filter((one) => one.placement === spot.placement && one.sponsor !== spot.sponsor && (wants > 0 || voiceOf(one) > 0));
	if (near.length === 0) return [];
	const voiced = near.filter((one) => voiceOf(one) > 0);
	const asked = visits(spot, voiced);

	/** Whether one that splits what is left has something, before and after the spot is sold. */
	const shutOut = (one: Held, there: Held[]): boolean => {
		const places = visits(one, [...voiced, { ...spot, flight: 0, starts: "", ends: "" }]);
		const left = (flights: Spot[]) =>
			places.some((visit) => explain([candidate(one, 0), ...flights.map((each, index) => candidate(each, index + 1))], "", visit).reasons.get(0) === "in");
		return left(there) && !left([...there, spot]);
	};

	/** Who is in the way when these are booked together. */
	const inTheWay = (all: Held[]): number[] => {
		const there = all.filter((one) => voiceOf(one) > 0);
		const split =
			wants + there.reduce((sum, one) => sum + voiceOf(one), 0) >= 100
				? all.filter((one) => voiceOf(one) === 0 && shutOut(one, there)).map((one) => one.sponsor)
				: [];
		const flights = [candidate(spot, 0), ...there.map((one, index) => candidate(one, index + 1))];
		const answers = asked.map((visit) => explain(flights, "", visit)).filter(({ reasons }) => ["in", "full"].includes(reasons.get(0) as string));
		const sold = ({ reasons }: (typeof answers)[number]) => flights.reduce((sum, one) => sum + (reasons.get(one.id) === "in" ? voiceOf(one) : 0), 0);
		const short = answers.filter((one) => (wants > 0 ? sold(one) > 100 : one.reasons.get(0) === "full"));
		if (wants === 0 && short.length < answers.length) return [];
		return [...new Set([...there.filter((_, index) => short.some(({ reasons }) => reasons.get(index + 1) === "in")).map((one) => one.sponsor), ...split])];
	};

	// Nothing changes between one booking's first or last day and the next.
	const marks = [...new Set(near.flatMap((one) => [one.starts, ...(one.ends === FOREVER ? [] : [addDays(one.ends, 1)])]))].sort();
	const spans: Taken[] = [];
	for (const [index, starts] of marks.entries()) {
		const by = inTheWay(near.filter((one) => one.starts <= starts && starts <= one.ends));
		if (by.length === 0) continue;
		const ends = index + 1 < marks.length ? addDays(marks[index + 1], -1) : FOREVER;
		const last = spans.at(-1);
		if (last && addDays(last.ends, 1) === starts) Object.assign(last, { ends, by: [...new Set([...last.by, ...by])] });
		else spans.push({ starts, ends, by });
	}
	return spans;
}

/** The part of some days that is inside others. */
export function within<T extends Span>(spans: T[], { starts, ends }: Span): T[] {
	return spans
		.filter((one) => one.starts <= ends && one.ends >= starts)
		.map((one) => ({ ...one, starts: one.starts > starts ? one.starts : starts, ends: one.ends < ends ? one.ends : ends }));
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
	if (!one) return [];
	return within(taken(one, held(all)), { starts: one.starts > today ? one.starts : today, ends: one.ends });
}
