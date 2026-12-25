/** A sponsor's credit: on their own screen what they have, every line of it and the form to give more, and on an order's what it uses. */

import type { Block } from "@emdash-cms/blocks/server";

import { balances, type Credit, fitsOn, sayBalance, shortfall, unknownPart, usable } from "../credits.ts";
import { pricedLines } from "../prices.ts";
import type { Audited } from "../audit.ts";
import { fromUnits, priceIn } from "../orders.ts";
import type { Order, Records, Sponsor } from "../store.ts";
import { brief } from "../time.ts";
import { heading, named, table, typed } from "./shared.ts";

const WHAT: Record<Credit["kind"], string> = { given: "Given", used: "Used", back: "Put back", ended: "Ended" };

/** The form to give some. For an order, it can come filled in with what its shortfall comes to. */
function giving(
	about: "sponsors" | "orders",
	id: number,
	{ amount = "", currency, why = "" }: { amount?: string; currency: string; why?: string },
	version: number,
	given: Record<string, string>,
): Block {
	const action = `credit:${about}:${id}`;
	const was = (name: string, or: string) => typed(given, action, name) ?? or;
	return {
		type: "form",
		block_id: `credit-${about}-${id}-${version}`,
		fields: [
			{ type: "text_input", action_id: "amount", label: "Amount", initial_value: was("amount", amount) },
			...(about === "sponsors" ? [{ type: "text_input" as const, action_id: "currency", label: "Currency", initial_value: was("currency", currency) }] : []),
			{ type: "text_input", action_id: "why", label: "Why. The sponsor reads this on their private page", initial_value: was("why", why) },
			{ type: "date_input", action_id: "ends", label: "Last day to use it (leave empty for no end)", initial_value: was("ends", "") },
		],
		submit: { label: "Give the credit", action_id: action },
	};
}

const NEVER_MONEY = "Credit is only ever used on their orders. It is never paid out, and it isn’t counted as money.";

/** On a sponsor's screen. */
export function crediting(sponsor: Sponsor, lines: Credit[], all: Records, given: Record<string, string>, day: string): Block[] {
	const some = balances(lines, day);
	const orders = all.orders.filter((one) => one.sponsor_id === sponsor.id);
	const again = typed(given, `credit:sponsors:${sponsor.id}`, "amount") !== null;
	const name = named(all);
	const about = (id: number): string => {
		const order = orders.find((one) => one.id === id);
		return id === 0 ? "" : order ? name.order(order) : `Order #${id}`;
	};
	return [
		heading(some.length > 0 ? `Credit: ${sayBalance(some)}` : "Credit"),
		...usable(lines, day).map(
			(one): Block => ({
				type: "section",
				text: `${priceIn(one.rest, one.currency)}${one.rest < one.amount ? ` left of ${priceIn(one.amount, one.currency)}` : ""}${one.ends ? `, until ${brief(one.ends)}` : ""}: ${one.why}`,
				accessory: {
					type: "button",
					action_id: "credit-end",
					label: "End it",
					style: "danger",
					value: { id: sponsor.id, credit: one.id },
					confirm: {
						title: `End this credit of ${priceIn(one.rest, one.currency)}?`,
						text: "The sponsor can’t use it any more. The lines below keep what it was for.",
						confirm: "End it",
						deny: "Cancel",
						style: "danger",
					},
				},
			}),
		),
		...(lines.length > 0
			? [
					table(
						[
							{ key: "day", label: "Day" },
							{ key: "what", label: "What" },
							{ key: "amount", label: "Amount" },
							{ key: "why", label: "Why", long: true },
							{ key: "order", label: "Order" },
							{ key: "ends", label: "Last day" },
						],
						lines.map((one) => ({
							day: brief(one.day),
							what: WHAT[one.kind],
							amount: priceIn(one.amount, one.currency),
							why: one.why,
							order: about(one.order_id),
							ends: one.ends ? brief(one.ends) : "",
							by: { day: `${one.day} ${String(one.id).padStart(9, "0")}`, amount: one.amount, ends: one.ends || "9" },
						})),
						"",
					),
				]
			: []),
		...(sponsor.archived
			? []
			: [
					{
						type: "accordion",
						label: "Give credit",
						block_id: `credit-box-${sponsor.id}-${all.version}`,
						default_open: again,
						blocks: [
							giving("sponsors", sponsor.id, { currency: orders[0]?.currency ?? some[0]?.currency ?? "USD" }, all.version, given),
							{ type: "context", text: `${NEVER_MONEY} To make up for one booking, give it on that order’s screen, which can work out how much.` },
						],
					} as Block,
				]),
	];
}

/** On an order's screen: credit for what it fell short by. */
export function makingUp(order: Order, lines: Credit[], audited: Audited[], all: Records, given: Record<string, string>, day: string): Block[] {
	if (order.kind === "house" || order.status === "draft" || order.starts > day || order.archived) return [];
	const asked = shortfall(order, audited, lines, all);
	const priced = pricedLines(order, all)?.some((one) => one.flight === 0) ?? false;
	const short = audited.some((one) => one.verdict === "less");
	const had = lines.filter((one) => one.kind === "given" && one.order_id === order.id);
	const again = typed(given, `credit:orders:${order.id}`, "amount") !== null;
	const said = asked === null ? "" : priceIn(asked, order.currency);
	return [
		...had.map((one): Block => ({ type: "context", text: `Credit given for it on ${brief(one.day)}: ${priceIn(one.amount, one.currency)}. ${one.why}` })),
		{
			type: "accordion",
			label: asked === null ? "Give credit for a problem" : `Give credit for what it fell short: ${said} suggested`,
			block_id: `credit-box-${order.id}-${all.version}`,
			default_open: again,
			blocks: [
				giving(
					"orders",
					order.id,
					asked === null
						? { currency: order.currency }
						: { amount: fromUnits(asked, order.currency), currency: order.currency, why: "Your ad got fewer views than you booked" },
					all.version,
					given,
				),
				{
					type: "context",
					text: `${
						asked !== null
							? `${said} is the part of ${priced ? "the ad’s price" : "its price"} for the views it didn’t get, on the days that are over.${priced ? " What a newsletter, a post or an episode costs doesn’t change." : ""} Nothing is given until you press the button.`
							: short && unknownPart(order, all)
								? `In ${order.currency}. It fell short, but its price is also for a newsletter, a post or an episode. Under “What each line costs”, say how much of it is for the ad, and an amount is suggested here.`
								: `In ${order.currency}.`
					} ${NEVER_MONEY}`,
				},
			],
		} as Block,
	];
}

/** Among an order's payments: what it uses of the credit, and the form to use more. */
export function using(order: Order, lines: Credit[], version: number, given: Record<string, string>, day: string): Block[] {
	const most = fitsOn(order, lines, day);
	const action = `credit-use:orders:${order.id}`;
	const has = sayBalance(balances(lines, day).filter((one) => one.currency === order.currency));
	return [
		...(order.credited > 0
			? [
					{
						type: "section",
						text: `${priceIn(order.credited, order.currency)} of the sponsor’s credit is used on it.${order.status === "cancelled" ? " The order is cancelled, so put it back if it is still theirs." : ""}`,
						accessory: {
							type: "button",
							action_id: "credit-back",
							label: "Put it back",
							style: "secondary",
							value: { id: order.id },
							confirm: {
								title: `Put ${priceIn(order.credited, order.currency)} back?`,
								text: "It is the sponsor’s credit again, and the order owes that much more. The ad goes on. Credit whose last day is over ends at once.",
								confirm: "Put it back",
								deny: "Cancel",
							},
						},
					} as Block,
				]
			: []),
		...(most > 0
			? [
					{
						type: "form",
						block_id: `credit-use-${order.id}-${version}`,
						fields: [
							{
								type: "text_input",
								action_id: "amount",
								label: `Use their credit, in ${order.currency}. They have ${has}`,
								initial_value: typed(given, action, "amount") ?? fromUnits(most, order.currency),
							},
						],
						submit: { label: "Use it on this order", action_id: action },
					} as Block,
				]
			: []),
	];
}
