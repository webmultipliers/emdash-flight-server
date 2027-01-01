/**
 * What moving a card on the Deals board does. Only a prospect's stage is kept:
 * a draft order moves because it is authorized or cancelled, as on its own
 * screen, and every other stage follows from the days.
 */

import { isStep, PITCHED } from "./deals.ts";
import { load } from "./load.ts";
import { type Actor, Problem, save } from "./store.ts";

/** @param asked Where to, and the newest change whoever moves it knew of. */
export async function moveDeal(db: D1Database, view: string, id: number, asked: { to?: unknown; seen?: unknown }, actor: Actor, now: number): Promise<string> {
	const { to, seen } = asked;
	// Without what was seen, a move could undo a change that nobody who makes it knows of.
	if (!Number.isInteger(seen)) throw new Problem("Nothing was moved. Open Deals again.");
	if (view === "prospects" && isStep(to)) {
		await save(db, "prospects", id, { step: to }, actor, now, Number(seen));
		return to === "lost" ? "Lost. They are in the last tab, where you can open them to go on." : `Moved to ${PITCHED[to]}.`;
	}
	if (view !== "orders" || (to !== "authorized" && to !== "cancelled")) throw new Problem("It can’t go there.");
	const order = (await load(db, { now, sites: actor.sites, ids: { orders: [id] } })).orders.find((one) => one.id === id);
	if (order?.status !== "draft") throw new Problem("Only a draft can be authorized or cancelled here. Open the order to change it.");
	await save(db, "orders", id, { status: to }, actor, now, Number(seen));
	return to === "authorized" ? "Authorized." : "Cancelled. Its days are free for others.";
}
