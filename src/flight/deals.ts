/**
 * Where each deal stands, worked out from requests and orders, so nobody has to
 * keep it up to date. A deal is one order for a sponsor, a request that isn't an
 * order yet, or someone to pitch. The site's own (house) orders are no deal. Pure.
 */

import { canRenew, endsSoon, lapsed, missing, renewed, renewsUntil } from "./orders.ts";
import type { Order, Prospect, Records, SponsorRequest } from "./store.ts";
import { addDays, brief } from "./time.ts";
import type { Today } from "./today.ts";

/** How far the operator got with someone to pitch. Nothing else says so, so it is the one part of a deal that is kept. */
export const PITCHED = { new: "Prospect", contacted: "Contacted", proposed: "Proposed", lost: "Lost" } as const;
export type Step = keyof typeof PITCHED;
export const isStep = (value: unknown): value is Step => typeof value === "string" && Object.hasOwn(PITCHED, value);
/** The same of one from before that was kept: whoever was in touch got further. */
export const stepOf = ({ step, touched }: { step: string; touched: string }): Step => (isStep(step) ? step : touched ? "contacted" : "new");

export type Stage = "Prospect" | "Contacted" | "Proposed" | "Asked" | "Held" | "Booked" | "Running" | "Ended" | "Renewed" | "Lost";

export interface Deal {
	stage: Stage;
	/** What waits for the operator, or empty. */
	waits: string;
	/** Whether something can still come of it. */
	open: boolean;
	order?: Order;
	request?: SponsorRequest;
	prospect?: Prospect;
}

/** How long a deal that ended, or whose hold did, is still worth a word, in days. */
const AFTER = 30;

function dealOf(order: Order, all: Records, today: string): Omit<Deal, "order"> {
	const since = addDays(today, -AFTER);
	const closed = (stage: Stage) => ({ stage, waits: "", open: false });
	if (order.status === "cancelled") return closed("Lost");
	if (order.status !== "completed" && !(order.ends !== "" && order.ends < today) && all.proposed.some((one) => one.order_id === order.id))
		return {
			stage: order.status === "draft" ? "Held" : order.starts > today ? "Booked" : "Running",
			waits: "The sponsor asked for a change to their ad. Answer it on the ad’s screen, under Creatives.",
			open: true,
		};
	if (order.status !== "completed" && !(order.ends !== "" && order.ends < today) && all.amending.some((one) => one.order_id === order.id))
		return {
			stage: order.starts > today ? "Booked" : "Running",
			waits: "The sponsor asked to change the booking. Answer it on the order’s screen.",
			open: true,
		};
	if (order.ad_due !== "" && order.status !== "completed" && !lapsed(order, today) && all.missed.includes(`ad:${order.id}:${order.ad_due}`))
		return {
			stage: order.status === "draft" ? "Held" : order.starts > today ? "Booked" : "Running",
			waits: `Its ad was needed by ${brief(order.ad_due)}, and something is still missing. The order’s screen says what.`,
			open: true,
		};
	if (order.status === "draft") {
		if (!lapsed(order, today) && missing(order) > 0)
			// It is the sponsor's turn.
			return { stage: "Held", waits: "", open: true };
		if (!lapsed(order, today))
			return {
				stage: "Held",
				waits: `${all.agreed.some((one) => one.order_id === order.id) ? "The sponsor said yes to your proposal. Authorize it." : "Authorize it once it is agreed."}${order.held_until ? ` Its days are held until ${brief(order.held_until)}.` : ""}`,
				open: true,
			};
		return order.held_until < since
			? closed("Lost")
			: { stage: "Held", waits: `Its hold ended on ${brief(order.held_until)}. Hold its days again, authorize it or cancel it.`, open: true };
	}
	const next = renewed(order, all.orders);
	if (order.status === "completed" || (order.ends !== "" && order.ends < today)) {
		if (next) return closed("Renewed");
		// A free one that made up for a problem has nothing to renew.
		if (order.follows !== 0 && order.kind === "comp") return closed("Ended");
		return order.ends !== "" && order.ends >= since
			? { stage: "Ended", waits: `It ended${order.ends <= today ? ` on ${brief(order.ends)}` : ""}. Ask whether they go on, then renew it.`, open: true }
			: closed("Ended");
	}
	const stage = order.starts > today ? "Booked" : "Running";
	if (order.status === "paused") return { stage, waits: "It is paused. Resume it, or cancel it.", open: true };
	if (!all.flights.some((one) => one.order_id === order.id && one.enabled) && !all.mentions.some((one) => one.order_id === order.id))
		return { stage, waits: "It has no flight that is on, so nothing shows.", open: true };
	if (!next && endsSoon(order, today)) {
		const kept = canRenew(order, today) && all.flights.some((one) => one.order_id === order.id && one.enabled);
		return {
			stage,
			waits: `It ends on ${brief(order.ends)}. Ask whether they go on, then renew it.${kept ? ` The days after it are kept for them until ${brief(renewsUntil(order))}.` : ""}`,
			open: true,
		};
	}
	return { stage, waits: "", open: true };
}

/** What to do with a request. An offer has time until the others are in. */
const toAnswer = ({ offers_until: until, package: name }: SponsorRequest, today: string): string =>
	until === "" ? "Answer it." : until < today ? `Offers for “${name}” ended on ${brief(until)}. Compare them and choose one.` : "";

/** Whether someone is to be followed up by a day. */
export const isDue = (one: Prospect, day: string): boolean => one.next !== "" && one.next <= day;

/** Every deal: the ones that wait for the operator first, then the other open ones, then the ones that are over. */
export function deals(all: Records, today: Today): Deal[] {
	const rank = (one: Deal) => (one.waits ? 0 : one.open ? 1 : 2);
	return [
		...all.requests
			.filter((one) => one.status !== "booked")
			.map(
				(request): Deal => ({
					request,
					stage: request.status === "new" ? "Asked" : "Lost",
					waits: request.status === "new" ? toAnswer(request, today.site(request.site_id)) : "",
					open: request.status === "new",
				}),
			),
		...all.orders.filter((one) => one.kind !== "house").map((order): Deal => ({ order, ...dealOf(order, all, today.order(order.id)) })),
		...all.prospects.map(
			(prospect): Deal => ({
				prospect,
				stage: PITCHED[stepOf(prospect)],
				waits: isDue(prospect, today.site(prospect.site_id))
					? `Follow up${prospect.next < today.site(prospect.site_id) ? `, since ${brief(prospect.next)}` : ""}.`
					: "",
				open: stepOf(prospect) !== "lost",
			}),
		),
	].sort((a, b) => rank(a) - rank(b));
}
