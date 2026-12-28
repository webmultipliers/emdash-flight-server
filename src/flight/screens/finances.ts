/** The Finances screen: what orders are worth, what each month earned, invoices, what others are due, and files for an accounting program. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Bookish } from "../books.ts";
import { type Earned, MONTHS } from "../earned.ts";
import { priceIn } from "../orders.ts";
import { type Report, trades, money as worth } from "../report.ts";
import type { Sharing } from "../shares.ts";
import type { Records } from "../store.ts";
import { inMonth } from "../time.ts";
import { accounting } from "./books.ts";
import { invoiceTable, type Listing } from "./invoices.ts";
import { choosing } from "./reports.ts";
import { heading, open, opens, table } from "./shared.ts";
import { splitting } from "./shares.ts";

/** What was earned in each month, beside the money that came in, and what changed afterwards. */
function byMonth({ months, open: still, corrections }: Earned, all: Records): Block[] {
	const said = (units: number, currency: string) => (units === 0 ? "" : priceIn(units, currency));
	const apart = months.filter((one) => one.apart !== 0);
	return [
		{
			type: "context",
			text: `The ${MONTHS} months up to the last day above. Each price is spread evenly over its order’s days, whatever day it was paid. What each line costs is spread over that line’s own. Only you see this.`,
		},
		table(
			[
				{ key: "month", label: "Month" },
				{ key: "earned", label: "Earned", format: "number" },
				{ key: "changed", label: "Of that, corrections", format: "number" },
				{ key: "came", label: "Money that came in", format: "number" },
				{ key: "back", label: "Given back", format: "number" },
				{ key: "credit", label: "Credit used", format: "number" },
			],
			months.map((one) => ({
				month: `${inMonth(one.month)}${one.month === still ? " (still open)" : ""}`,
				earned: priceIn(one.own + one.changed, one.currency),
				changed: said(one.changed, one.currency),
				came: said(one.came, one.currency),
				back: said(-one.back, one.currency),
				credit: said(one.credit, one.currency),
				by: { month: one.month, earned: one.own + one.changed, changed: one.changed, came: one.came, back: -one.back, credit: one.credit },
			})),
			"No paid order ran in these months.",
		),
		{
			type: "context",
			text: "A month is closed when it is over, and what was earned in it never changes after that. If one of its orders changes later, the difference is a correction in the month that is open then. Money is told by the day it came in. Credit is no money, and the orders that used it are earned in full.",
		},
		...(apart.length > 0
			? [
					{
						type: "context",
						text: `Money that came in, less what was given back, also has what sponsors paid for changes that aren’t made: ${apart.map((one) => `${priceIn(one.apart, one.currency)} in ${inMonth(one.month)}`).join(", ")}. It counts for no order until its change is made.`,
					} as Block,
				]
			: []),
		...(corrections.length > 0
			? [
					heading("Corrections"),
					table(
						[
							opens("Order"),
							{ key: "sponsor", label: "Sponsor" },
							{ key: "month", label: "Counted in" },
							{ key: "of", label: "About" },
							{ key: "amount", label: "Amount", format: "number" },
							{ key: "why", label: "What changed", long: true },
						],
						corrections.slice(0, 200).map((one) => ({
							open:
								all.orders.some((each) => each.id === one.order_id) || one.sponsor
									? open("orders", one.order_id, all.orders.find((each) => each.id === one.order_id)?.name || "Order")
									: `Order #${one.order_id}`,
							sponsor: one.sponsor,
							month: inMonth(one.month),
							of: inMonth(one.of),
							amount: priceIn(one.amount, one.currency),
							why: one.why,
							by: { month: one.month, of: one.of, amount: one.amount },
						})),
						"",
					),
				]
			: []),
		{
			type: "context",
			text: "An order without a price or a last day isn’t in it, because its price can’t be spread. One that was cancelled earned the days before that, up to what came in for it.",
		},
	];
}

/** The orders that run on these days, by what they brought, and what was got in trade. */
function valued(all: Records, shown: Report): Block[] {
	const traded = trades(all, shown);
	return [
		{
			type: "context",
			text: "Orders that run on these days. Cash, trades and what you gave free are never added together: a value you stated is no money. An order that is paid and traded in parts is on the line of each. Only you see this.",
		},
		table(
			[
				{ key: "what", label: "What it is" },
				{ key: "orders", label: "Orders", format: "number" },
				{ key: "part", label: "Part for these days" },
				{ key: "amount", label: "Their full amounts" },
				{ key: "paid", label: "Paid so far" },
				{ key: "received", label: "What you got is worth" },
			],
			worth(all, shown).map((one) => ({ ...one })),
			"No orders on these days.",
		),
		...(traded.length > 0
			? [
					heading("What you got for your trades"),
					table(
						[
							opens("Order"),
							{ key: "sponsor", label: "Sponsor" },
							{ key: "trade", label: "What you got", long: true },
							{ key: "worth", label: "It is worth" },
							{ key: "value", label: "Yours would have cost" },
						],
						traded.map(({ order: one, amount }) => ({
							open: open("orders", one.id, one.name || "Order"),
							sponsor: all.sponsors.find((each) => each.id === one.sponsor_id)?.name ?? "",
							trade: one.trade || "Not said",
							worth: one.trade_value === null ? "No value stated" : priceIn(one.trade_value, one.currency),
							value: amount === null ? "No value stated" : priceIn(amount, one.currency),
						})),
						"",
					),
				]
			: []),
		{
			type: "context",
			text: "The part for these days spreads each price evenly over its order’s days, so months add up. An order without a last day has no part. What you got for a trade is in full, so an order that runs into the next report is in both.",
		},
	];
}

/** Money, for the days and the sponsor that were chosen. What others are due and the files are for administrators, who alone have them read. */
export function finances(
	all: Records,
	shown: Report,
	{ earned, written, sharing, books }: { earned?: Earned; written?: Listing; sharing?: Sharing; books?: Bookish },
	given: Record<string, string>,
	server: string,
): Block[] {
	return [
		{ type: "header", text: "Finances" },
		choosing(all, shown, "finances"),
		{
			type: "tab",
			block_id: "finances",
			panels: [
				{ label: "Orders", blocks: valued(all, shown) },
				{ label: "Earned by month", blocks: earned ? byMonth(earned, all) : [] },
				{ label: "Invoices", blocks: written ? invoiceTable(written) : [] },
				...(earned && sharing ? [{ label: "Shares", blocks: splitting(earned, sharing, all, given) }] : []),
				// The files are of every sponsor, whoever was chosen above.
				...(earned && books && shown.sponsor === 0 ? [{ label: "Accounting", blocks: accounting(books, earned, all.sites, server, given) }] : []),
			],
		},
	];
}
