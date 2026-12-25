/**
 * Availability: which days are sold, which bookings are in each other's way, and
 * when a package can start. Pure.
 *
 * It has no rules of its own. It puts the bookings of each day through the split
 * every request goes through (engine.ts), and looks at what each would get. It
 * only warns and advises: nothing here changes what a request is answered.
 *
 * A booking holds its days from the moment it is a draft, so one that waits to
 * be paid isn't sold again. A draft can have a last day for that (held_until).
 * An order whose sponsor may renew first (renew_days) also holds the days a
 * renewal would have, until their time to answer is over.
 */

import { type Candidate, compete, explain, isFilling, voiceOf } from "./engine.ts";
import { lapsed, renewsUntil, shared } from "./orders.ts";
import { DEVICES, isAddress, keysAt, opens, parts, type Times, type Visit, WEEK } from "./pages.ts";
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
	/** The countries it is for, when it is for some. */
	countries?: string[];
	/** Its weekdays and hours, when it has some. */
	times?: Times;
}

export interface Held extends Spot, Span {
	flight: number;
	/** The last day they are held, or empty for a booking that stays. */
	until: string;
	/** Nothing is booked then: they are kept for its sponsor to renew. */
	kept?: true;
}

/** A flight and its order, as they are stored. */
export interface Sold {
	id: number;
	placement_id: number;
	sponsor_id: number;
	kind: string;
	status: string;
	held_until: string;
	renew_days: number;
	/** Whether another order goes on from its own. Only known of one with days to renew. */
	followed: number;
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
	countries: string;
	weekdays: string;
	hours: string;
}

/**
 * The days some flights hold today, and after them those kept for a renewal.
 * House flights hold none: they fill what is free. Without a day nothing is kept,
 * because that asks what is booked.
 */
export function holding(sold: Sold[], today: string): Held[] {
	const booked = sold
		.filter((one) => one.enabled === 1 && !isFilling(one.tier) && HOLDS.includes(one.status) && !lapsed(one, today))
		.map((one) => {
			const { starts, ends } = shared(one, { starts: one.order_starts, ends: one.order_ends });
			const order = { ...one, starts: one.order_starts, ends: one.order_ends };
			const until = one.followed ? "" : renewsUntil(order);
			const held: Held = {
				flight: one.id,
				until: one.status === "draft" ? one.held_until : "",
				sponsor: one.sponsor_id,
				placement: one.placement_id,
				tier: one.tier,
				voice: one.voice,
				starts,
				ends: ends || FOREVER,
				pages: parts(one.pages),
				except: parts(one.except_pages),
				devices: parts(one.devices),
				countries: parts(one.countries),
				...((one.weekdays || one.hours) && { times: { weekdays: one.weekdays, hours: one.hours } }),
			};
			return { held, order, until };
		})
		.filter(({ held }) => held.starts <= held.ends);
	return [
		...booked.map(({ held }) => held),
		...booked.flatMap(({ held, order, until }): Held[] => {
			if (today === "" || until < today) return [];
			// A renewal runs for as many days, right after it (renew() in billing.ts).
			const later = Math.round((Date.parse(order.ends) - Date.parse(order.starts)) / 86400000) + 1;
			return [{ ...held, starts: addDays(held.starts, later), ends: addDays(held.ends, later), until, kept: true }];
		}),
	];
}

const kept = new WeakMap<Records, Map<string, Held[]>>();

/** The days every flight in the records holds today. Without a day, holds that are over count too. */
export function held(all: Records, today: string): Held[] {
	const days = kept.get(all) ?? new Map<string, Held[]>();
	kept.set(all, days);
	const before = days.get(today);
	if (before) return before;
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const found = holding(
		all.flights.flatMap((flight) => {
			const order = orders.get(flight.order_id);
			return order
				? [
						{
							...flight,
							...{ sponsor_id: order.sponsor_id, kind: order.kind, status: order.status, held_until: order.held_until },
							...{ renew_days: order.renew_days, followed: order.followed ?? 0, order_starts: order.starts, order_ends: order.ends },
						},
					]
				: [];
		}),
		today,
	);
	days.set(today, found);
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
	const hours = moments(spot, others);
	return places.flatMap((keys) =>
		devices.flatMap((device) => lands(spot, others).flatMap((country) => hours.map((hour) => ({ keys, device, country, sizes: [], hour })))),
	);
}

/** A country for each different set of bookings that are for it, among those a spot is for, and one that none of them names. */
function lands(spot: Spot, others: Held[]): string[] {
	const aimed = others.flatMap((one) => (one.countries?.length ? [one.countries] : []));
	const found = new Map<string, string>();
	for (const one of spot.countries?.length ? spot.countries : ["", ...aimed.flat()]) {
		const its = aimed.map((countries) => Number(countries.includes(one))).join("");
		if (!found.has(its)) found.set(its, one);
	}
	return [...found.values()];
}

/** An hour of the week for each different set of bookings that are for it, among the hours a spot is for. */
function moments(spot: Spot, others: Held[]): (number | undefined)[] {
	const timed = [spot, ...others].flatMap((one) => (one.times ? [one.times] : []));
	if (timed.length === 0) return [undefined];
	const found = new Map<string, number>();
	for (let hour = 0; hour < WEEK; hour++) {
		if (spot.times && !opens(spot.times, hour)) continue;
		const open = timed.map((one) => Number(opens(one, hour))).join("");
		if (!found.has(open)) found.set(open, hour);
	}
	return [...found.values()];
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
	rules: { pages: spot.pages, except: spot.except, devices: spot.devices, countries: spot.countries, size: "", times: spot.times },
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
		const places = visits(one, [...voiced, { ...spot, flight: 0, until: "", starts: "", ends: "" }]);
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
	// One whose own hold is over can still be authorized, so what is in its way matters.
	const one = held(all, "").find((each) => each.flight === flight);
	if (!one) return [];
	return within(taken(one, held(all, today)), { starts: one.starts > today ? one.starts : today, ends: one.ends });
}

/** A sponsor who was sold a share of voice in another placement of the same site, on the same days and perhaps the same pages, and can't be beside one. */
export interface Rival extends Span {
	sponsor: number;
	placement: number;
	/** Whether that is because one of them has the whole page. If not, they compete. */
	whole: boolean;
}

/**
 * The sponsors a flight with a share of voice can meet and never be beside. On a
 * page with both, one of them steps aside, and gets less than it was sold. Where
 * a whole page's order has a flight of its own, clashes() finds them already.
 */
export function rivals(flight: number, all: Records, today: string): Rival[] {
	const one = held(all, "").find((each) => each.flight === flight);
	if (!one || voiceOf(one) === 0) return [];
	const site = (placement: number) => all.placements.find((each) => each.id === placement)?.site_id;
	const owner = (sponsor: number) => ({ sponsor, whole: false, categories: parts(all.sponsors.find((each) => each.id === sponsor)?.categories ?? "") });
	const its = owner(one.sponsor);
	const orderOf = (id: number) => all.orders.find((each) => each.id === all.flights.find((other) => other.id === id)?.order_id);
	/** Whether the order of one has the whole page, and nothing in the other's placement. */
	const alone = (its: Held, other: Held) => {
		const order = orderOf(its.flight);
		return order?.whole === 1 && !all.flights.some((each) => each.order_id === order.id && each.placement_id === other.placement);
	};
	const whole = (other: Held) => alone(one, other) || alone(other, one);
	const near = held(all, today).filter(
		(other) =>
			other.placement !== one.placement &&
			voiceOf(other) > 0 &&
			site(other.placement) === site(one.placement) &&
			other.sponsor !== one.sponsor &&
			(compete(owner(other.sponsor), its) || whole(other)) &&
			(one.pages.length === 0 || other.pages.length === 0 || one.pages.some((key) => other.pages.includes(key))),
	);
	return within(near, { starts: one.starts > today ? one.starts : today, ends: one.ends }).map((other) => ({
		...{ sponsor: other.sponsor, placement: other.placement, starts: other.starts, ends: other.ends, whole: whole(other) },
	}));
}

const promised = new WeakMap<Records, Set<number>>();
/** The flights of drafts. */
function draftsIn(all: Records): Set<number> {
	const before = promised.get(all);
	if (before) return before;
	const orders = new Set(all.orders.filter((one) => one.status === "draft").map((one) => one.id));
	const found = new Set(all.flights.filter((one) => orders.has(one.order_id)).map((one) => one.id));
	promised.set(all, found);
	return found;
}

/** What a placement has sold on some days, in percent, on the page where most of it is. */
export interface Shares extends Span {
	sold: number;
	/** Promised by drafts, or kept for a sponsor to renew. */
	drafts: number;
	/** What is left on that page. */
	free: number;
	/** The sponsors who split what is left. */
	splitting: number;
}

/** How much of a placement is sold on each of some days. Days in a row that are the same are one. */
export function shares(placement: number, all: Records, today: string, span: Span): Shares[] {
	const near = within(
		held(all, today).filter((one) => one.placement === placement),
		span,
	);
	const drafts = draftsIn(all);
	const everywhere: Spot = { sponsor: 0, placement, tier: "paid", voice: 0, pages: [], except: [], devices: [] };
	const on = (day: string): Omit<Shares, keyof Span> => {
		const there = near.filter((one) => one.starts <= day && day <= one.ends);
		const voiced = there.filter((one) => voiceOf(one) > 0);
		const flights = voiced.map((one, index) => candidate(one, index));
		const pages = visits(everywhere, voiced).map((visit) => {
			const { reasons } = explain(flights, "", visit);
			const part = (draft: boolean) =>
				voiced.reduce((sum, one, index) => sum + (reasons.get(index) === "in" && (one.kept || drafts.has(one.flight)) === draft ? voiceOf(one) : 0), 0);
			return { sold: part(false), drafts: part(true) };
		});
		const most = pages.reduce((a, b) => (b.sold + b.drafts > a.sold + a.drafts ? b : a), { sold: 0, drafts: 0 });
		return {
			...most,
			free: Math.max(0, 100 - most.sold - most.drafts),
			splitting: new Set(there.filter((one) => voiceOf(one) === 0).map((one) => one.sponsor)).size,
		};
	};
	const marks = [...new Set([span.starts, ...near.flatMap((one) => [one.starts, ...(one.ends < span.ends ? [addDays(one.ends, 1)] : [])])])].sort();
	const found: Shares[] = [];
	for (const [index, starts] of marks.entries()) {
		const now = on(starts);
		const ends = index + 1 < marks.length ? addDays(marks[index + 1], -1) : span.ends;
		const last = found.at(-1);
		if (last && (Object.keys(now) as (keyof typeof now)[]).every((name) => last[name] === now[name])) last.ends = ends;
		else found.push({ starts, ends, ...now });
	}
	return found;
}

/** How much of a spot's own pages is still free on each of some days, in percent, on the page where the least is. Holds count as sold. */
export function leftOn(spot: Spot, bookings: Held[], days: string[]): number[] {
	const voiced = bookings.filter((one) => one.placement === spot.placement && voiceOf(one) > 0);
	const asked = visits(spot, voiced);
	const known = new Map<string, number>();
	return days.map((day) => {
		const there = voiced.filter((one) => one.starts <= day && day <= one.ends);
		const which = there.map((one) => voiced.indexOf(one)).join();
		const before = known.get(which);
		if (before !== undefined) return before;
		const flights = there.map((one, index) => candidate(one, index));
		const sold = asked.map((visit) => {
			const { reasons } = explain(flights, "", visit);
			return there.reduce((sum, one, index) => sum + (reasons.get(index) === "in" ? voiceOf(one) : 0), 0);
		});
		const left = Math.max(0, 100 - Math.max(0, ...sold));
		known.set(which, left);
		return left;
	});
}

/** Everything a placement has to sell: what is gone today, the first day with something left, and this month and the next. */
export interface Stock {
	placement: number;
	today: Shares;
	/** Empty when nothing comes free within a year. */
	next: string;
	this_month: Shares[];
	next_month: Shares[];
}

const monthEnd = (day: string): string => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);

export function stock(placement: number, all: Records, today: string): Stock {
	const year = shares(placement, all, today, { starts: today, ends: addDays(today, 365) });
	const ends = monthEnd(today);
	const starts = addDays(ends, 1);
	return {
		placement,
		today: year[0],
		next: year.find((one) => one.free > 0)?.starts ?? "",
		this_month: within(year, { starts: today, ends }),
		next_month: within(year, { starts, ends: monthEnd(starts) }),
	};
}
