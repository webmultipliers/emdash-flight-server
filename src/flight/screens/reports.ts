/** The Reports screen. */

import type { Block } from "@emdash-cms/blocks/server";

import { CLICKS_NOTE } from "../clicks.ts";
import { inView, leftOut, money as worth, NOTE, percent, type Report, type Row, sum } from "../report.ts";
import type { Records } from "../store.ts";
import type { Audited } from "../audit.ts";
import { brief } from "../time.ts";
import { audits } from "./audit.ts";
import { chart, counts, RATED, stats, table } from "./shared.ts";

/** Rows added up by what they share, the most served first. */
function grouped<By extends Record<string, string>>(rows: Row[], by: (row: Row) => By) {
	const groups = new Map<string, Row[]>();
	for (const row of rows) groups.set(JSON.stringify(by(row)), [...(groups.get(JSON.stringify(by(row))) ?? []), row]);
	return [...groups.values()].map((group) => ({ ...by(group[0]), ...sum(group) })).sort((a, b) => b.served - a.served);
}

/** Results for some days, a file for the sponsor, and what the orders are worth. */
export function reports(all: Records, shown: Report, delivery: { all: Audited[]; more: boolean } | undefined, server: string): Block[] {
	const { sponsor, from, to, rows, total: totals } = shown;
	const file = `${server}/_emdash/admin/flight-report.csv?${new URLSearchParams({ sponsor: String(sponsor), from, to })}`;
	const byDay = grouped(rows, (row) => ({ day: row.day })).sort((a, b) => b.day.localeCompare(a.day));
	return [
		{ type: "header", text: "Reports" },
		{
			type: "form",
			block_id: `report-${sponsor}-${from}-${to}`,
			fields: [
				{
					type: "select",
					action_id: "sponsor",
					label: "Sponsor",
					options: [{ value: "0", label: "Every sponsor" }, ...all.sponsors.map((one) => ({ value: String(one.id), label: one.name }))],
					initial_value: String(sponsor),
				},
				{ type: "date_input", action_id: "from", label: "First day", initial_value: from },
				{ type: "date_input", action_id: "to", label: "Last day", initial_value: to },
			],
			submit: { label: "Show", action_id: "report" },
		},
		stats([
			{ label: "Served", value: totals.served },
			{ label: "Seen", value: totals.seen, description: percent(totals.seen, totals.served) },
			{ label: "Clicks", value: totals.clicks, description: percent(totals.clicks, totals.served) },
			...(totals.timed > 0 ? [{ label: "Time in view", value: inView(totals), description: "on average, once seen, up to 10 s each" }] : []),
		]),
		...chart(byDay),
		sponsor === 0
			? { type: "context", text: "Choose a sponsor to download a file to send them." }
			: {
					type: "actions",
					elements: [{ type: "link", label: "Download the file for this sponsor", appearance: "primary", target: { kind: "external", url: file } }],
				},
		{
			type: "tab",
			block_id: "report",
			panels: [
				{
					label: "Placements",
					blocks: [
						{ type: "context", text: "From request to click, for every sponsor." },
						table(
							[
								{ key: "placement", label: "Placement" },
								{ key: "requests", label: "Requests", format: "number" },
								{ key: "filled", label: "Filled", format: "number" },
								{ key: "fill_rate", label: "Fill rate", format: "number" },
								...RATED,
							],
							shown.path.map((one) => ({
								...one,
								placement: `${one.site}: ${one.placement}`,
								fill_rate: percent(one.filled, one.requests),
								...counts(one),
							})),
							"Nothing was asked for on these days.",
						),
					],
				},
				{ label: "Sold and served", blocks: audits(delivery ?? { all: [], more: false }, all) },
				{
					label: "Messages",
					blocks: [
						table(
							[{ key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, ...RATED, { key: "message", label: "Message", long: true }],
							grouped(rows, (row) => ({ sponsor: row.sponsor, message: row.message, placement: `${row.site}: ${row.placement}` })).map((one) => ({
								...one,
								...counts(one),
							})),
							"Nothing was counted on these days.",
						),
					],
				},
				{
					label: "Days",
					blocks: [
						table(
							[{ key: "day", label: "Day" }, ...RATED],
							byDay.map((one) => ({ day: brief(one.day), by: { day: one.day }, ...counts(one) })),
							"Nothing was counted on these days.",
						),
					],
				},
				...(shown.links.length > 0
					? [
							{
								label: "Newsletters, posts and episodes",
								blocks: [
									{ type: "context", text: "They are counted their own way, so they aren’t in the numbers above." } as Block,
									table(
										[
											{ key: "sponsor", label: "Sponsor" },
											{ key: "where", label: "Where" },
											{ key: "day", label: "Day" },
											{ key: "people", label: "Sent to or reached", format: "number" },
											{ key: "opens", label: "Opened", format: "number" },
											{ key: "clicks", label: "Clicks (estimate)", format: "number" },
											{ key: "automatic", label: "Look automatic", format: "number" },
										],
										shown.links.map((one) => ({
											...one,
											where: `${{ post: "Post: ", episode: "Episode: " }[one.kind] ?? ""}${one.name}`,
											people: one.kind === "issue" ? one.sends : one.reach,
										})),
										"",
									),
									{ type: "context", text: CLICKS_NOTE } as Block,
								],
							},
						]
					: []),
				{
					label: "Money",
					blocks: [
						{ type: "context", text: "Orders that run on these days. Only you see this." },
						table(
							[
								{ key: "kind", label: "Kind" },
								{ key: "orders", label: "Orders", format: "number" },
								{ key: "part", label: "Part for these days" },
								{ key: "amount", label: "Their full amounts" },
								{ key: "paid", label: "Paid so far" },
							],
							worth(all.orders, shown),
							"No orders with an amount.",
						),
						{
							type: "context",
							text: "The part for these days spreads each price evenly over its order’s days, so months add up. An order without a last day has no part.",
						},
					],
				},
			],
		},
		{
			type: "context",
			text: `${NOTE} ${leftOut(shown.refused)}${shown.more ? " There was more than one report holds, so the tables by message and by day miss the earliest days: choose fewer days." : ""}`,
		},
	];
}
