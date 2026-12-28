/** Files for the operator's accounting program, on the Finances screen, for administrators. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { type Bookish, DATES, NAMES, PROGRAMS, type Papers } from "../books.ts";
import type { Earned } from "../earned.ts";
import type { Site } from "../sites.ts";
import { inMonth } from "../time.ts";
import { heading, typed } from "./shared.ts";

const several = (many: number, one: string): string => `${many} ${one}${many === 1 ? "" : "s"}`;

export function accounting(
	{ books, papers }: Bookish,
	month: Earned,
	sites: Pick<Site, "name" | "key">[],
	server: string,
	given: Record<string, string>,
): Block[] {
	const was = (field: string, or: string) => typed(given, "books", field) ?? or;
	const link = (label: string, file: string, { month: at, currency }: Pick<Papers, "month" | "currency">, site = ""): ActionElement => ({
		type: "link",
		label,
		appearance: "secondary",
		target: { kind: "external", url: `${server}/_emdash/admin/flight-books.csv?${new URLSearchParams({ file, month: at, currency, ...(site && { site }) })}` },
	});
	const over = [...month.months.filter((one) => one.month < month.open), ...papers].map((one) => `${one.month} ${one.currency}`);
	const mixed = new Set(over.map((one) => one.slice(8))).size > 1;
	const rows = [...new Set(over)]
		.sort((a, b) => b.localeCompare(a))
		.map((key) => {
			const at = { month: key.slice(0, 7), currency: key.slice(8) };
			return {
				...at,
				said: `${inMonth(at.month)}${mixed ? `, ${at.currency}` : ""}`,
				its: papers.find((one) => one.month === at.month && one.currency === at.currency),
			};
		});
	const program = books ? PROGRAMS[books.program] : "";
	const left = rows.flatMap(({ said, its }) => [
		...(its && its.notes > 0 ? [`${said} has ${several(its.notes, "credit note")}. Enter ${its.notes === 1 ? "it" : "them"} in ${program} yourself.`] : []),
		...(its && its.taxed > 0 ? [`${said} has ${several(its.taxed, "invoice")} with tax. Check the tax in ${program} after you import the file.`] : []),
	]);
	const text = (name: string, label: string, or: string, more: object = {}) => ({
		type: "text_input" as const,
		action_id: name,
		label,
		initial_value: was(name, or),
		...more,
	});
	const xero = { condition: { field: "program", eq: "xero" } };
	const quickbooks = { condition: { field: "program", eq: "quickbooks" } };
	return [
		heading("For your accounting program"),
		{
			type: "context",
			text: books
				? `Files in the columns ${program} asks for, for each month that is over. ${books.payments === "journal" ? "A journal adds up to the numbers under Earned by month. A payment you write down late changes the file of the month it came in." : `A journal holds what was earned and the credit that was used. Payments are what you record in ${program}.`}`
				: "Name your accounts once, and each month that is over gets a file for QuickBooks Online or Xero.",
		},
		...(books && rows.length === 0 ? [{ type: "context", text: "No month is over yet." } as Block] : []),
		...(books
			? rows.map(
					(one): Block => ({
						type: "actions",
						elements: [
							link(`${one.said}: journal`, "journal", one),
							...(books.payments === "invoices" && one.its && one.its.invoices > 0
								? [link(`${one.said}: ${several(one.its.invoices, "invoice")}`, "invoices", one)]
								: []),
						],
					}),
				)
			: []),
		...(books && rows.length > 0 && sites.length > 1
			? [
					{
						type: "accordion",
						label: "Files for one website",
						block_id: "books-sites",
						default_open: false,
						blocks: [
							{
								type: "context",
								text: "For a website with books of its own. Import these or the files above, never both.",
							},
							...rows.flatMap((one): Block[] => [
								{ type: "section", text: one.said },
								{
									type: "actions",
									elements: sites.flatMap(({ name, key }) => [
										link(`${name}: journal`, "journal", one, key),
										...(books.payments === "invoices" && one.its && one.its.invoices > 0 ? [link(`${name}: invoices`, "invoices", one, key)] : []),
									]),
								},
							]),
						],
					} as Block,
				]
			: []),
		...left.map((one): Block => ({ type: "context", text: one })),
		{
			type: "accordion",
			label: books ? "Change the accounts" : "Name your accounts",
			block_id: `books-box-${books ? "named" : "new"}`,
			default_open: typed(given, "books", "program") !== null,
			blocks: [
				{
					type: "form",
					block_id: "books",
					fields: [
						{
							type: "select",
							action_id: "program",
							label: "Program",
							options: Object.entries(PROGRAMS).map(([value, label]) => ({ value, label })),
							initial_value: was("program", books?.program ?? "quickbooks"),
						},
						{
							type: "select",
							action_id: "payments",
							label: "Payments. Never record the same payment in both places",
							options: [
								{ value: "journal", label: "In the journal" },
								{ value: "invoices", label: "I import invoices, and record payments on them" },
							],
							initial_value: was("payments", books?.payments ?? "journal"),
						},
						text("received", `${NAMES.received}. An account that isn’t your bank account, to match with what reaches the bank`, books?.received ?? "", {
							condition: { field: "payments", eq: "journal" },
						}),
						text("balances", `${NAMES.balances}. A liability: what sponsors paid and you haven’t earned yet`, books?.balances ?? ""),
						text("income", `${NAMES.income}. What a month earned`, books?.income ?? ""),
						text("credits", `${NAMES.credits}. What it cost you to make up for ads that fell short`, books?.credits ?? ""),
						text("tax", "Tax rate without tax, as Xero names it", books?.tax || "Tax Exempt", xero),
						text("taxed", "Tax rate with tax, as Xero names it. For invoices that hold some", books?.taxed ?? "", xero),
						text("item", "Product or service on invoices. It has to sell into your account for sponsor balances", books?.item ?? "", quickbooks),
						{
							type: "select",
							action_id: "dates",
							label: "How days are written",
							options: Object.entries(DATES).map(([value, label]) => ({ value, label })),
							initial_value: was("dates", books?.dates ?? "mdy"),
							...quickbooks,
						},
					],
					submit: { label: "Save the accounts", action_id: "books" },
				},
				{
					type: "context",
					text: "QuickBooks finds an account by its name, and Xero by its code. Make the accounts there first, and import one small month to try it. Ask your accountant if you’re not sure which accounts to use.",
				},
			],
		} as Block,
	];
}
