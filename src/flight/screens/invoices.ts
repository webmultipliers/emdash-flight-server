/** Invoices and credit notes in the admin: an order's own, with the forms to write them, and all of some days on the Finances screen. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { billable, type invoicesIn, type Invoice, invoiceAddress, restOf, type Words } from "../invoices.ts";
import { soldIn } from "../agreements.ts";
import { fromUnits, priceIn } from "../orders.ts";
import { PAPER } from "../sites.ts";
import { type Order, type Records, siteOf } from "../store.ts";
import { brief } from "../time.ts";
import { go, heading, open, opens, table, typed } from "./shared.ts";

export type Listing = Awaited<ReturnType<typeof invoicesIn>>;

const button = (one: Invoice, on: boolean): ActionElement => {
	const label = !one.key ? "Give it a new link" : on ? "Replace its link" : "Turn its link off";
	return {
		type: "button",
		action_id: on ? "invoice-new" : "invoice-off",
		label,
		value: { id: one.order_id, invoice: one.id },
		style: on ? "secondary" : "danger",
		...(one.key && {
			confirm: {
				title: `${label}?`,
				text: "The link you sent stops working. The document stays as it is.",
				confirm: label,
				deny: "Cancel",
				style: "danger" as const,
			},
		}),
	};
};

/** The form for a credit note on what is left of an invoice. */
function correcting(one: Invoice, docs: Invoice[], version: number, given: Record<string, string>): Block[] {
	const rest = restOf(one, docs);
	if (rest.amount <= 0) return [];
	const action = `invoice-note:orders:${one.order_id}:${one.id}`;
	const was = (name: string) => typed(given, action, name);
	return [
		{
			type: "accordion",
			label: "Correct it with a credit note",
			block_id: `invoice-note-box-${one.id}-${version}`,
			default_open: was("amount") !== null,
			blocks: [
				{
					type: "form",
					block_id: `invoice-note-${one.id}-${version}`,
					fields: [
						{
							type: "text_input",
							action_id: "amount",
							label: `Amount to take back, in ${one.currency}. All of it cancels the invoice`,
							initial_value: was("amount") ?? fromUnits(rest.amount, one.currency),
						},
						...(rest.tax > 0
							? [
									{
										type: "text_input" as const,
										action_id: "tax",
										label: "Tax in that amount",
										initial_value: was("tax") ?? fromUnits(rest.tax, one.currency),
									},
								]
							: []),
						{ type: "text_input", action_id: "note", label: "What it corrects. The sponsor reads this", initial_value: was("note") ?? "" },
					],
					submit: { label: "Write the credit note", action_id: action },
				},
			],
		} as Block,
	];
}

/** An order's documents, and the form for the next one. */
export function invoicing(order: Order, docs: Invoice[], all: Records, given: Record<string, string>, server: string): Block[] {
	if (order.kind !== "paid" && docs.length === 0) return [];
	const site = siteOf(order, all);
	const left = billable(order, order.invoiced);
	const booked = Object.values(soldIn(order, all)).some((some) => some.length > 0);
	const said = (units: number) => priceIn(units, order.currency);
	const action = `invoice:orders:${order.id}`;
	const was = (name: string) => typed(given, action, name);
	const over = order.amount !== null ? order.invoiced - order.amount : 0;
	const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id);
	return [
		heading("Invoices", site ? go("Your business and numbers", { view: "sites", id: site.id, tab: "Settings" }) : undefined),
		{
			type: "context",
			text: "Numbered documents for the sponsor’s finance department. One never changes once it is written, and a credit note corrects it. They don’t change what the order owes.",
		},
		...(over > 0 || (order.status === "cancelled" && order.invoiced > 0)
			? [
					{
						type: "banner",
						title: over > 0 ? `Its invoices bill ${said(over)} more than its price` : `It is cancelled, and its invoices still bill ${said(order.invoiced)}`,
						description: "Write a credit note for what isn’t to be paid.",
					} as Block,
				]
			: []),
		...docs.flatMap((one): Block[] => {
			const words = JSON.parse(one.words) as Words;
			const what = one.kind === "invoice" ? "Invoice" : "Credit note";
			const rest = restOf(one, docs);
			const state =
				one.kind === "note"
					? ""
					: rest.amount === 0
						? " All of it is credited."
						: rest.amount < one.amount
							? ` ${said(one.amount - rest.amount)} of it is credited.`
							: "";
			const tax = one.tax > 0 ? `, with ${priceIn(one.tax, one.currency)} ${words.tax}` : "";
			return [
				{
					type: "section",
					text: `${what} ${one.code}${one.kind === "note" ? ` for ${words.of}` : ""} of ${brief(one.day)}: ${priceIn(one.amount, one.currency)}${tax}${one.due && rest.amount > 0 ? `, due ${brief(one.due)}` : ""}.${state}`,
				},
				...(one.key ? [{ type: "code", language: "jsonc", code: invoiceAddress(server, one.key) } as Block] : []),
				{ type: "actions", elements: [button(one, true), ...(one.key ? [button(one, false)] : [])] },
				...(one.kind === "invoice" ? correcting(one, docs, all.version, given) : []),
			];
		}),
		...(!left || !booked
			? []
			: site?.business === ""
				? [
						{
							type: "actions",
							elements: [go("Write your business first", { view: "sites", id: site.id, tab: "Settings" })],
						} as Block,
					]
				: [
						{
							type: "accordion",
							label: "Write an invoice",
							block_id: `invoice-box-${order.id}-${all.version}`,
							default_open: was("due") !== null,
							blocks: [
								{
									type: "form",
									block_id: `invoice-${order.id}-${all.version}`,
									fields: [
										...(left.part
											? [
													{
														type: "select" as const,
														action_id: "what",
														label: "For",
														options: [
															{ value: "part", label: `The next part: ${said(left.part.amount)}, due ${brief(left.part.due)}` },
															{ value: "rest", label: `${docs.length > 0 ? "All that is left" : "The whole price"}: ${said(left.rest.amount)}` },
														],
														initial_value: was("what") ?? "part",
													},
												]
											: []),
										{ type: "date_input", action_id: "due", label: "Due (left empty, today)", initial_value: was("due") ?? (left.part ?? left.rest).due },
										{
											type: "text_input",
											action_id: "tax",
											label: `Tax in it, in ${order.currency}: a part of the amount, never added to it (left empty for none)`,
											initial_value: was("tax") ?? "",
										},
										{
											type: "text_input",
											action_id: "tax_label",
											label: "Name of the tax",
											placeholder: "VAT 20%",
											initial_value: was("tax_label") ?? site?.tax_label ?? "",
										},
										{
											type: "text_input",
											action_id: "note",
											label: `Note on it, such as the sponsor’s order number (optional, up to ${PAPER.note} characters)`,
											multiline: true,
											initial_value: was("note") ?? "",
										},
									],
									submit: { label: `Write it${left.part ? "" : ` for ${said(left.rest.amount)}`}`, action_id: action },
								},
								{
									type: "context",
									text: `To ${(sponsor?.billing || sponsor?.name || "").replaceAll("\n", ", ")}. ${sponsor?.billing ? "" : "Add their address on the sponsor’s form first, if it should be on it. "}It gets the next number at once and can’t be changed or deleted.`,
								},
							],
						} as Block,
					]),
	];
}

/** Every document of some days. */
export function invoiceTable(some: Listing): Block[] {
	return [
		table(
			[
				opens("Order"),
				{ key: "code", label: "Number" },
				{ key: "amount", label: "Amount", format: "number" },
				{ key: "what", label: "Kind" },
				{ key: "sponsor", label: "Sponsor" },
				{ key: "day", label: "Date" },
				{ key: "tax", label: "Of that, tax", format: "number" },
			],
			some.map((one) => {
				const sign = one.kind === "invoice" ? 1 : -1;
				return {
					open: open("orders", one.order_id, one.order || "Order"),
					code: one.code,
					what: one.kind === "invoice" ? "Invoice" : `Credit note for ${one.of}`,
					sponsor: one.sponsor,
					day: brief(one.day),
					amount: priceIn(sign * one.amount, one.currency),
					tax: one.tax > 0 ? priceIn(sign * one.tax, one.currency) : "",
					by: { day: `${one.day} ${String(one.id).padStart(9, "0")}`, amount: sign * one.amount, tax: sign * one.tax },
				};
			}),
			"No invoice was written on these days. Write one on an order’s screen.",
		),
		{ type: "context", text: "Invoices and credit notes written on these days. They say what was asked for, not what was paid." },
	];
}
