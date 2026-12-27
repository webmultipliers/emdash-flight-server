/**
 * Orders for the entire network, as it grows. A placement that joins the
 * network, on a new website or on one that is there, gets the ads of every
 * order that was sold for all of it, for the days that are left. It is no part
 * of the price that was agreed, so nothing that was sold, billed or shared out
 * changes with it. The operator turns such a flight off like any other, and one
 * they delete stays away.
 */

import { type Turn, adsOf, MOST_ADS, writeMore } from "./ads.ts";
import { alerting } from "./alerts.ts";
import { FOREVER, held, taken, within } from "./availability.ts";
import { slotSize } from "./creative.ts";
import { load } from "./load.ts";
import { lapsed } from "./orders.ts";
import { parts, rulesOf } from "./pages.ts";
import { isEmail } from "./positions.ts";
import { inNetwork } from "./reach.ts";
import { ready } from "./schema.ts";
import { type Actor, type Flight, must, type Order, type Placement, Problem, type Records, roomProblems, saveAll, typed } from "./store.ts";
import { addDays, dayIn, span } from "./time.ts";

/** A placement an order for the network isn't in, with the flights it can get there, or why it can't have them now. */
export interface Joining {
	placement: Placement;
	flights: Flight[];
	/** Empty when nothing is in the way. */
	why: string;
}

/** The ads of an order that have room in a placement, a banner once for each size. */
function adsFor(flights: Flight[], placement: Placement, all: Records): Turn[] {
	const sizes = new Set<string>();
	return [...new Map(flights.flatMap(adsOf).map((one) => [one.creative, one])).values()]
		.filter((one) => {
			const ad = all.creatives.find((each) => each.id === one.creative);
			if (!ad || roomProblems(ad, placement).length > 0) return false;
			if (ad.format !== "banner") return true;
			const size = slotSize(ad, parts(placement.sizes));
			return !sizes.has(size) && Boolean(sizes.add(size));
		})
		.slice(0, MOST_ADS);
}

/** What an order for the network is still missing of it. The bookings in those placements have to be among the records. */
export function joining(order: Order, all: Records, now: number): Joining[] {
	if (!order.network) return [];
	const its = all.flights.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id);
	const known = new Set([...parts(order.placed).map(Number), ...its.map((one) => one.placement_id)]);
	const left = all.placements.filter((one) => inNetwork(one) && !known.has(one.id) && all.sites.some((site) => site.id === one.site_id && site.enabled));
	const on = its.filter((one) => one.enabled && !isEmail(all.placements.find((each) => each.id === one.placement_id)?.position ?? "email"));
	return left.flatMap((placement): Joining[] => {
		const site = all.sites.find((one) => one.id === placement.site_id);
		const today = dayIn(now, site?.time_zone ?? "UTC");
		const goes = (one: { ends: string }) => one.ends === "" || one.ends >= today;
		if (!goes(order) || lapsed(order, today)) return [];
		// One made for some pages is about another website's own, and a goal was agreed on for one place.
		const like = on.filter((one) => goes(one) && one.pages === "" && one.except_pages === "" && one.goal === 0);
		const ads = adsFor(like, placement, all);
		// A placement that takes other kinds of ad is no part of the network for this order.
		if (ads.length === 0) return [];
		// What runs in one of its placements goes there, with each of its breaks.
		const model = like.filter((one) => one.placement_id === like[0].placement_id);
		const flights = model.map((one): Flight => {
			const own = adsOf(one).filter((ad) => ads.some((each) => each.creative === ad.creative));
			const [first, ...more] = own.length > 0 ? own : ads;
			const starts = one.starts > today ? one.starts : today;
			return {
				...one,
				...{ id: 0, creative_id: first.creative, turns: first.turns, more: writeMore(more), placement_id: placement.id, starts },
				...{ joined: 1, price: null, pays: order.kind === "paid" ? "free" : "" },
			};
		});
		const busy = model.flatMap((one, at) => {
			const spot = { ...rulesOf(one), sponsor: order.sponsor_id, placement: placement.id, tier: one.tier, voice: one.voice };
			const ends = [one.ends, order.ends].filter(Boolean).sort()[0] ?? FOREVER;
			return within(taken(spot, held(all, today)), { starts: flights[at].starts, ends });
		});
		const [first] = busy.sort((a, b) => a.starts.localeCompare(b.starts));
		return [
			{ placement, flights, why: first ? `Its days aren’t free there: others have ${span(first.starts, first.ends === FOREVER ? "" : first.ends)}.` : "" },
		];
	});
}

/** The orders for the network that go on. Which there are is read from an index of them alone. */
const OPEN = "network = 1 AND archived = 0 AND status IN ('draft', 'authorized', 'paused') AND (ends = '' OR ends >= ?1)";

/** The same for one order, for its own screen. */
export async function joiningOf(db: D1Database, order: number, now: number): Promise<Joining[]> {
	const { results } = await db.prepare("SELECT id FROM placements WHERE network = 1").all<{ id: number }>();
	const all = await load(db, { now, whole: { orders: [order] }, booked: results.map((one) => one.id) });
	const one = all.orders.find((each) => each.id === order);
	return one && ["draft", "authorized", "paused"].includes(one.status) ? joining(one, all, now) : [];
}

/** The most orders that are looked after in an hour. Each is written by itself, and the others come an hour later. */
const MOST = 25;
const FLIGHT: Actor = { name: "Flight", via: "screen" };

/** Put every order for the network on what joined it. What can't be booked now is tried again an hour later. */
export async function spread(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const day = addDays(new Date(now * 1000).toISOString().slice(0, 10), -1);
	const { results: open } = await db.prepare(`SELECT id, placed FROM orders WHERE ${OPEN}`).bind(day).all<Pick<Order, "id" | "placed">>();
	if (open.length === 0) return;
	const { results: spots } = await db.prepare("SELECT id FROM placements WHERE network = 1 AND enabled = 1").all<{ id: number }>();
	// Most hours nothing is new, and then nothing more is read.
	const fresh = spots.filter(({ id }) => open.some((one) => !parts(one.placed).includes(String(id)))).map((one) => one.id);
	if (fresh.length === 0) return;
	let all = await load(db, { now, whole: { orders: open.map((one) => one.id) }, booked: fresh });
	const went = new Map<string, number[]>();
	let left = MOST;
	for (const { id } of open.toSorted((a, b) => a.id - b.id)) {
		const order = all.orders.find((one) => one.id === id);
		const some = order && left > 0 ? joining(order, all, now).filter((one) => one.why === "") : [];
		if (!order || some.length === 0) continue;
		left--;
		const names = some.map(({ placement }) => `${placement.name} on ${all.sites.find((one) => one.id === placement.site_id)?.name}`);
		const flights = some.flatMap((one) => one.flights);
		try {
			await saveAll(
				db,
				flights.map((one) => ({ table: "flights" as const, id: null, values: { ...typed("flights", one), price: "", pays: one.pays } })),
				all,
				FLIGHT,
				now,
				"This order was changed meanwhile.",
				{
					first: [
						db
							.prepare("UPDATE orders SET placed = ? WHERE id = ? AND placed = ? AND network = 1")
							.bind([...parts(order.placed), ...some.map((one) => String(one.placement.id))].join(","), id, order.placed),
						must(db),
					],
					last: [
						db
							.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'order', ?, ?)")
							.bind(now, FLIGHT.name, FLIGHT.via, id, `Put in what joined the network: ${names.join(", ")}`),
					],
				},
			);
		} catch (error) {
			// Someone changed it at the same moment, or it can't be booked as it is. Its screen says that it isn't there.
			if (error instanceof Problem) continue;
			throw error;
		}
		// The next order finds these days taken.
		all = { ...all, flights: [...all.flights, ...flights] };
		for (const name of names) went.set(name, [...(went.get(name) ?? []), id]);
	}
	if (went.size === 0) return;
	const lines = [...went].map(([name, orders]) => `- ${name}: order ${orders.map((id) => `#${id}`).join(", ")}`);
	await alerting(
		db,
		{
			subject: "Bookings for your entire network now run in more places",
			text: `These placements joined your network, so the orders that were sold for all of it run there too, for the days they have left:\n${lines.join("\n")}\n\nThe sponsors pay nothing more, and nothing else about their orders changed. To keep an order out of a placement, turn that flight off or delete it. To keep a placement out of the network, change that on its form.`,
		},
		now,
	).run();
}
