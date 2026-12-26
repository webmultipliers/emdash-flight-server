/** Moving a booking to other days, on the calendar or by a tool. */

import { orderDays } from "./calendar.ts";
import { load } from "./load.ts";
import { asksOf } from "./places.ts";
import { clash, named, when } from "./screens/shared.ts";
import { reaches } from "./staff.ts";
import { type Actor, Outdated, Problem, saveAll, type Step } from "./store.ts";

const plain = (starts: string, ends: string): string => when(starts, ends).replaceAll("\u00a0", " ");

/**
 * Give a flight other days, and its order with it where it needs them. Returns what to say about it.
 *
 * @param seen The newest change whoever moves it knew of, and `sure` that they read what a promised booking changes.
 */
export async function moveBooking(
	db: D1Database,
	id: number,
	{ starts, ends, seen, sure }: { starts?: unknown; ends?: unknown; seen?: unknown; sure?: unknown },
	actor: Actor,
	now: number,
): Promise<string> {
	const found = await load(db, { now, sites: actor.sites, ids: { flights: [id] } });
	const one = found.flights.find((each) => each.id === id);
	if (!one) throw new Problem("That flight is gone.");
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [one.order_id] } });
	const flight = all.flights.find((each) => each.id === one.id);
	const order = all.orders.find((each) => each.id === one.order_id);
	if (!flight || !order) throw new Problem("That flight is gone.");
	// A booking that was promised is moved only by someone who read what that changes.
	const asks = asksOf(order.status, named(all).sponsor(order.sponsor_id));
	if (asks && sure !== true) throw new Problem(`Nothing was moved. ${asks}`);
	// Without what was seen, nothing is known to be the newest: a move could undo a pause's change.
	if (!Number.isInteger(seen)) throw new Problem("Nothing was moved. Open the calendar again.");
	const to = { starts: String(starts ?? ""), ends: String(ends ?? "") };
	// A flight shows only on its order's days, so those go along, or the bar would stay where it was.
	const days = orderDays(order, flight, to);
	if (days && (await reaches(db, actor, "orders", order.id)))
		throw new Problem("Nothing was moved. Its order is also used on a site you don’t work on, and its days would change. Ask an administrator.");
	if (days && all.flights.some((each) => each.order_id === order.id && each.id !== flight.id))
		throw new Problem(
			`Nothing was moved. ${named(all).order(order)} runs ${plain(order.starts, order.ends).toLowerCase()} and has other flights, so change its days on the order first.`,
		);
	// Looked at first, to say which of the two it was.
	const newer = await db
		.prepare("SELECT record FROM changes WHERE id > ?1 AND ((record = 'flight' AND record_id = ?2) OR (record = 'order' AND record_id = ?3)) LIMIT 1")
		.bind(Number(seen), flight.id, order.id)
		.first<{ record: string }>();
	if (newer) throw new Outdated(`This ${newer.record} was changed since you opened the calendar, so nothing was moved. This is how it is now.`);
	const steps: Step[] = [
		...(days ? [{ table: "orders", id: order.id, values: { ...days }, seen: Number(seen) } as Step] : []),
		{ table: "flights", id: flight.id, values: to, seen: Number(seen) },
	];
	await saveAll(db, steps, all, actor, now, "This booking was changed since you opened the calendar, so nothing was moved. This is how it is now.");
	// The same words as the flight's own screen, when it is in another booking's way now.
	const after = await load(db, { now, sites: actor.sites, current: true });
	const moved = after.flights.find((each) => each.id === flight.id);
	return `Moved: ${plain(to.starts, to.ends)}. ${moved ? clash(moved, after, now) : ""}`.trim();
}
