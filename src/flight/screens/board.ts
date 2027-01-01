/** The deals as a board: what is on each card, and where it can go from there. */

import type { BoardBlock, Card, Way } from "../board.ts";
import { type Deal, PITCHED, type Stage, type Step, stepOf } from "../deals.ts";
import { bringing, missing, priceIn } from "../orders.ts";
import { fixedPrice } from "../prospects.ts";
import type { Order, Package, Records } from "../store.ts";
import { brief } from "../time.ts";
import { go, money, named, open, when } from "./shared.ts";

/** The stages of what something can still come of, in order. */
export const STAGES: Stage[] = ["Prospect", "Contacted", "Proposed", "Asked", "Held", "Booked", "Running", "Ended"];
/** The most cards it draws in a column. */
const MOST = 50;

/** What a prospect's button to become a sponsor asks, here and on their own screen. */
export const ENLIST = {
	title: "Make them a sponsor?",
	text: "Their contacts and your notes move to the sponsor, and they leave your prospects. The form for their first order comes next, filled in from what is here.",
	confirm: "Make them a sponsor",
	deny: "Cancel",
};

/** A way that the browser shows at once. */
const stays = (one: Way): Way => ({ ...one, stays: true });
const way = (to: Stage, action_id: string, label: string, value: unknown, confirm?: Way["button"]["confirm"]): Way => ({
	to,
	button: { type: "button", action_id, label, value, ...(confirm && { confirm }) } as Way["button"],
});

/** To authorize a draft, or to cancel it. Both ask first, because one puts ads live and the other gives its days away. */
function draftWays(order: Order, name: string, seen: number): Way[] {
	const value = (to: string) => ({ view: "orders", id: order.id, to, seen });
	const owed = missing(order);
	return [
		way("Booked", "stage", "Authorize it", value("authorized"), {
			title: `Authorize ${name}?`,
			text: `Its ads run on their days: ${when(order.starts, order.ends)}.${owed > 0 ? ` ${priceIn(owed, order.currency)} that was to be paid first isn’t.` : ""}`,
			confirm: "Authorize it",
			deny: "Not yet",
		}),
		way("Lost", "stage", "Cancel it", value("cancelled"), {
			title: `Cancel ${name}?`,
			text: "Its days are free for others. The order stays under Orders.",
			confirm: "Cancel the order",
			deny: "Keep it",
			style: "danger",
		}),
	];
}

/** A deal's card, and what its price adds to its column: cash only, because nothing else is money. */
function cardOf({ order, request, prospect, waits, stage }: Deal, all: Records): { card: Card; price?: Pick<Order, "amount" | "currency"> } | undefined {
	const name = named(all);
	if (prospect) {
		const pack: Package | undefined = all.packages.find((one) => one.id === prospect.package_id);
		const price = fixedPrice(pack);
		const steps = (Object.keys(PITCHED) as Step[]).filter((one) => one !== stepOf(prospect) && one !== "lost");
		const value = (to: Step) => ({ view: "prospects", id: prospect.id, to, seen: all.version });
		const lost = way("Lost", "stage", "Mark as lost", value("lost"), {
			title: `Mark ${prospect.name} as lost?`,
			text: "They leave your deals and your follow-ups. They stay under Prospects, Lost, so you can try again.",
			confirm: "Mark as lost",
			deny: "Cancel",
			style: "danger",
		});
		return {
			price,
			card: {
				key: `prospect-${prospect.id}`,
				open: open("prospects", prospect.id, prospect.name),
				about: pack?.name ?? prospect.pitch,
				worth: price ? money(price) : "",
				dates: prospect.starts ? `From ${brief(prospect.starts)}` : "",
				due: waits !== "",
				waits: waits || (prospect.next ? `Follow up on ${brief(prospect.next)}.` : ""),
				ways: [
					...steps.map((to) => stays(way(PITCHED[to], "stage", `Move to ${PITCHED[to]}`, value(to)))),
					way("Held", "enlist", ENLIST.confirm, prospect.id, ENLIST),
					lost,
				],
			},
		};
	}
	if (request) {
		const to = (stage: Stage, label: string) => ({ to: stage, button: go(label, { view: "requests", id: request.id }) }) as Way;
		return {
			price: request,
			card: {
				key: `request-${request.id}`,
				open: open("requests", request.id, request.sponsored),
				about: request.package,
				worth: money(request),
				dates: when(request.starts, request.ends),
				due: waits !== "",
				waits,
				ways: [to("Held", "Book it"), to("Lost", "Decline it")],
			},
		};
	}
	if (!order) return undefined;
	const sponsor = name.sponsor(order.sponsor_id);
	return {
		price: bringing(order) === "cash" ? order : undefined,
		card: {
			key: `order-${order.id}`,
			open: open("orders", order.id, name.order(order)),
			// Without a name of its own, an order is called after its sponsor.
			about: order.name ? sponsor : "",
			worth: money(order),
			dates: when(order.starts, order.ends),
			due: waits !== "",
			waits,
			ways:
				order.status === "draft"
					? draftWays(order, name.order(order), all.version)
					: stage === "Ended"
						? [{ to: "Held", button: go("Renew it", { view: "orders", id: order.id }) } as Way]
						: [],
		},
	};
}

export function boardOf(list: Deal[], all: Records): BoardBlock {
	return {
		type: "board",
		block_id: "board",
		columns: STAGES.map((stage) => {
			const its = list.filter((one) => one.stage === stage).flatMap((one) => cardOf(one, all) ?? []);
			const sums = new Map<string, number>();
			for (const { price } of its) if (price && price.amount !== null) sums.set(price.currency, (sums.get(price.currency) ?? 0) + price.amount);
			return {
				stage,
				many: its.length,
				worth: [...sums].map(([currency, amount]) => priceIn(amount, currency)).join(" and "),
				cards: its.slice(0, MOST).map((one) => one.card),
			};
		}),
	};
}
