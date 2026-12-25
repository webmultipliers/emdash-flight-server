/**
 * Trying a change: how one day that is over would have been split with another
 * share, without a booking or with a new one. It asks the audit twice, for the
 * day as it was and with the change, so the first is what Reports says.
 *
 * It only reads. Nothing is saved, counted or sent, and it says nothing about
 * a day that is still to come.
 */

import { type Audited, audited, factsOf, type Facts } from "./audit.ts";
import { FILLING, voiceOf } from "./engine.ts";
import { NO_AIMS } from "./pages.ts";
import { ready } from "./schema.ts";
import type { Records } from "./store.ts";
import { addDays, dayIn } from "./time.ts";

/** How many days back someone can try. */
export const TRIAL_DAYS = 30;
/** The new booking's number, which no record has. */
export const NEW = -1;

/** What someone tries: a share of voice, a part of what is left, or not being there. */
export const TRIED = { voice: "A share of voice", rest: "Splits what is left", off: "Not there at all" };
export type How = keyof typeof TRIED;

export interface Part {
	/** NEW is the one that is tried. */
	flight: number;
	sponsor: string;
	/** What it was sold, in percent. Null for one that splits what is left. */
	sold: number | null;
	/** Its part of the day's requests by the rules, from 0 to 1. Null where it wasn't there. */
	was: number | null;
	would: number | null;
	/** What it really got. */
	got: number | null;
	/** Whether it is for some pages or readers only, so that these parts are the most it gets. */
	aimed: boolean;
}

export interface Trial {
	placement: number;
	day: string;
	days: string[];
	/** The flight that is changed, or NEW. */
	flight: number;
	how: How;
	voice: number;
	/** The bookings of the placement that can be changed. */
	choices: { flight: number; sponsor: string }[];
	/** How often it was asked for an ad that day. */
	asked: number;
	parts: Part[];
	/** What sponsors left, before and after. Null where some are for a part of the pages only, so that it can't be told. */
	left: { was: number; would: number } | null;
}

/** Whether it was there by its days, and turned off, paused or still a draft all day. */
const isOut = (one: Audited): boolean => one.served === 0 && one.days[0].why.some((why) => why === "paused" || why === "draft" || why === "off");
const partOf = (one: Audited | undefined): number | null => (one && !isOut(one) ? one.days[0].part : null);

/** The day split as it was and as it would have been. Pure. */
export function split(facts: Facts, tried?: Facts["tried"], added?: Pick<Facts, "flights" | "orders">): Pick<Trial, "asked" | "parts" | "left"> {
	const was = audited(facts);
	const flights = [...facts.flights, ...(added?.flights ?? [])];
	const orders = [...facts.orders, ...(added?.orders ?? [])];
	const about = [...new Set([...facts.about, ...(added?.flights ?? []).map((one) => one.id), ...(tried?.flight ? [tried.flight.id] : [])])];
	const would = audited({ ...facts, flights, orders, about, tried });
	const { requests = 0 } = facts.requests.find((one) => one.day === facts.from) ?? {};
	const parts = about.flatMap((id): Part[] => {
		const [before, after] = [was, would].map((all) => all.find((one) => one.flight === id));
		const one = after ?? before;
		if (!one) return [];
		const itself = tried?.flight?.id === id;
		const gone = itself && tried.flight?.enabled === 0;
		return [
			{
				flight: id,
				sponsor: orders.find((each) => each.id === one.order)?.sponsor ?? "",
				sold: one.sold?.[1] ?? null,
				was: partOf(before),
				would: gone ? null : itself ? (after?.days[0].part ?? null) : partOf(after),
				got: before && before.asked > 0 ? before.got : null,
				aimed: one.aimed || one.verdict === "loose",
			},
		];
	});
	const rest = (key: "was" | "would") => Math.max(0, 1 - parts.reduce((sum, one) => sum + (one[key] ?? 0), 0));
	return {
		asked: requests,
		parts: parts.sort((a, b) => Number(b.flight === NEW) - Number(a.flight === NEW) || (b.would ?? 0) - (a.would ?? 0)),
		left: parts.some((one) => one.aimed) ? null : { was: rest("was"), would: rest("would") },
	};
}

/** Try what was asked. Null when there is no placement yet. */
export async function trial(db: D1Database, all: Records, given: Record<string, string>, now: number): Promise<Trial | null> {
	const placement = all.placements.find((one) => one.id === Number(given.placement)) ?? all.placements[0];
	const site = all.sites.find((one) => one.id === placement?.site_id);
	if (!placement || !site) return null;
	await ready(db);
	const today = dayIn(now, site.time_zone);
	const days = Array.from({ length: TRIAL_DAYS }, (_, back) => addDays(today, -1 - back));
	const day = days.includes(given.day) ? given.day : days[0];
	const { results: there } = await db
		.prepare(
			`SELECT f.id FROM flights f WHERE f.placement_id = ?1 AND f.tier NOT IN (${FILLING.map((one) => `'${one}'`).join(", ")}) AND f.starts <= ?2 AND (f.ends = '' OR f.ends >= ?3)
			ORDER BY f.id DESC LIMIT 100`,
		)
		.bind(placement.id, addDays(today, 366), day)
		.all<{ id: number }>();
	const facts = await factsOf(
		db,
		{ id: site.id, enabled: site.enabled ? 1 : 0, time_zone: site.time_zone, holds: Number(site.holds) },
		there.map((one) => one.id),
		day,
		day,
		placement.id,
	);
	const known = facts.flights.filter((one) => facts.about.includes(one.id) && one.placement_id === placement.id);
	const flight = known.find((one) => one.id === Number(given.flight));
	const how: How = given.how !== undefined && Object.hasOwn(TRIED, given.how) ? (given.how as How) : "voice";
	const typed = Number(given.voice ?? (flight ? voiceOf(flight) || 25 : 25));
	const voice = Number.isFinite(typed) ? Math.min(100, Math.max(1, Math.round(typed))) : 25;

	const sponsorOf = (order: number) =>
		facts.orders.find((one) => one.id === order)?.sponsor ??
		all.sponsors.find((one) => one.id === all.orders.find((each) => each.id === order)?.sponsor_id)?.name ??
		"";
	const share = { tier: "paid", voice: how === "voice" ? voice : 0 };
	const one_day = { starts: day, ends: day };
	const order = all.orders.find((one) => one.id === flight?.order_id);
	const its = flight ? audited({ ...facts, about: [flight.id] })[0] : undefined;
	const stopped = !its || isOut(its);
	// One that didn't run that day is tried as if its order had.
	const booked = { status: "authorized", ...one_day };
	const parts = !flight
		? how === "off"
			? split(facts)
			: split(facts, undefined, {
					flights: [{ id: NEW, order_id: NEW, placement_id: placement.id, share: 1, goal: 0, enabled: 1, ...NO_AIMS, ...share, ...one_day }],
					orders: [{ id: NEW, sponsor_id: NEW, sponsor: "The new booking", kind: "paid", whole: 0, made: 0, ...booked }],
				})
		: how === "off"
			? split(facts, { flight: { id: flight.id, enabled: 0 } })
			: split(
					facts,
					{ flight: { id: flight.id, enabled: 1, ...share, ...(stopped && one_day) }, ...(stopped && { order: { id: flight.order_id, ...booked } }) },
					facts.orders.some((one) => one.id === flight.order_id) || !order
						? undefined
						: {
								flights: [],
								orders: [
									{ id: order.id, sponsor_id: order.sponsor_id, sponsor: sponsorOf(order.id), kind: order.kind, whole: order.whole, made: 0, ...booked },
								],
							},
				);
	return {
		...{ placement: placement.id, day, days, flight: flight?.id ?? NEW, how, voice },
		choices: known.map((one) => ({ flight: one.id, sponsor: sponsorOf(one.order_id) })),
		...parts,
	};
}
