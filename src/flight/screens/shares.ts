/** Who gets a part of what orders earned, on the Reports screen, for administrators. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Earned } from "../earned.ts";
import { priceIn } from "../orders.ts";
import { payeeName, type Share, type Sharing, sayPart } from "../shares.ts";
import type { Records } from "../store.ts";
import { brief, inMonth } from "../time.ts";
import { heading, named, table, typed } from "./shared.ts";

export function splitting(month: Earned, { payees, shares, open, today }: Sharing, all: Records, given: Record<string, string>): Block[] {
	const name = named(all);
	const who = (id: number) => payeeName(payees.find((one) => one.id === id) ?? { id, name: "" });
	const where = (one: Pick<Share, "record" | "record_id">): string => {
		if (one.record === "package") return `Package “${all.packages.find((each) => each.id === one.record_id)?.name ?? `#${one.record_id}`}”`;
		const spot = all.placements.find((each) => each.id === one.record_id);
		return spot ? name.placement(spot) : `Placement #${one.record_id}`;
	};
	const kept = (at: string, currency: string) => {
		const its = month.months.find((one) => one.month === at && one.currency === currency);
		return (its ? its.own + its.changed : 0) - month.dues.reduce((sum, one) => sum + (one.month === at && one.currency === currency ? one.amount : 0), 0);
	};
	const pairs = [...new Set(month.dues.map((one) => `${one.month} ${one.currency}`))];
	const rows = [
		...month.dues,
		...pairs.map((one) => ({ month: one.slice(0, 7), currency: one.slice(8), payee_id: 0, amount: kept(one.slice(0, 7), one.slice(8)) })),
	]
		// The operator's own part comes after the others of its month.
		.sort(
			(a, b) =>
				b.month.localeCompare(a.month) || a.currency.localeCompare(b.currency) || Number(a.payee_id === 0) - Number(b.payee_id === 0) || b.amount - a.amount,
		);
	// What holds now, and what starts later, for each person and place.
	const groups = new Map<string, Share[]>();
	for (const one of shares) {
		const key = `${one.payee_id} ${one.record} ${one.record_id}`;
		groups.set(key, [...(groups.get(key) ?? []), one]);
	}
	const running = [...groups.values()].flatMap((some) => {
		const last = new Map(some.map((one) => [one.starts, one]));
		const now = [...last.values()].filter((one) => one.starts <= today).at(-1);
		const later = [...last.values()].filter((one) => one.starts > today);
		const goes = (now && now.part > 0) || later.some((one) => one.part > 0);
		return goes ? [{ one: some[0], now, later }] : [];
	});
	const was = (field: string) => typed(given, "share", field);
	const places = [
		...all.placements.map((one) => ({ value: `placement:${one.id}`, label: name.placement(one) })),
		...all.packages.map((one) => ({ value: `package:${one.id}`, label: `Package: ${one.name}` })),
	];
	const known = payees.filter((one) => one.name !== "");
	const blank = known.length > 0 ? "new" : "";
	return [
		{
			type: "context",
			text: "What other people are due of what you earned, month by month. You pay them yourself. Only administrators see this.",
		},
		...(rows.length > 0
			? [
					table(
						[
							{ key: "who", label: "Who" },
							{ key: "month", label: "Month" },
							{ key: "amount", label: "Their part", format: "number" },
						],
						rows.map((one) => ({
							month: `${inMonth(one.month)}${one.month === month.open ? " (still open)" : ""}`,
							who: one.payee_id === 0 ? "Stays with you" : who(one.payee_id),
							amount: priceIn(one.amount, one.currency),
							by: { month: one.month, amount: one.amount },
						})),
						"",
					),
				]
			: []),
		heading("Who gets what"),
		...(running.length === 0 ? [{ type: "context", text: "Nobody has a share yet." } as Block] : []),
		...(running.length > 0
			? [
					table(
						[
							{ key: "who", label: "Who" },
							{ key: "share", label: "Share" },
							{ key: "of", label: "Of what" },
						],
						running.map(({ one, now, later }) => ({
							who: who(one.payee_id),
							share: [
								...(now && now.part > 0 ? [`${sayPart(now.part)} since ${brief(now.starts)}`] : []),
								...later.map((each) => (each.part > 0 ? `${sayPart(each.part)} from ${brief(each.starts)}` : `ends on ${brief(each.starts)}`)),
							].join(", then "),
							of: where(one),
						})),
						"",
					),
				]
			: []),
		{
			type: "accordion",
			label: "Give or change a share",
			block_id: `share-box-${shares.length}`,
			default_open: was("percent") !== null,
			blocks: [
				{
					type: "form",
					block_id: `share-${shares.length}`,
					fields: [
						...(known.length > 0
							? [
									{
										type: "select" as const,
										action_id: "payee",
										label: "Who",
										options: [...known.map((one) => ({ value: String(one.id), label: one.name })), { value: "new", label: "Someone new" }],
										initial_value: was("payee") ?? String(known[0].id),
									},
								]
							: []),
						{
							type: "text_input",
							action_id: "name",
							label: known.length > 0 ? "Their name" : "Who gets it",
							initial_value: was("name") ?? "",
							...(blank && { condition: { field: "payee", eq: "new" } }),
						},
						{ type: "select", action_id: "of", label: "Of what", options: places, initial_value: was("of") ?? places[0]?.value ?? "" },
						{ type: "text_input", action_id: "percent", label: "Share in percent (0 ends it)", placeholder: "20", initial_value: was("percent") ?? "" },
						{ type: "date_input", action_id: "starts", label: `From this day on. ${brief(open)} at the earliest`, initial_value: was("starts") ?? open },
					],
					submit: { label: "Save the share", action_id: "share" },
				},
				{
					type: "context",
					text: "All shares of one placement or package come to 100% at most. An order that was booked from a package goes by the package’s shares, if it has any. Any other goes by its placements: by what each of its lines costs, where you said so, or else its price counts alike for each of its flights and each newsletter, post or episode.",
				},
			],
		} as Block,
		...(known.length > 0
			? [
					{
						type: "accordion",
						label: "Remove a name",
						block_id: `payees-${known.length}`,
						blocks: known.map((one) => ({
							type: "section",
							text: one.name,
							accessory: {
								type: "button",
								action_id: "payee-forget",
								label: "Remove the name",
								value: one.id,
								style: "danger",
								confirm: {
									title: `Remove the name ${one.name}?`,
									text: `It is gone from here for good, and what they were due stays under “${payeeName({ id: one.id, name: "" })}”. End their shares first if they get nothing more.`,
									confirm: "Remove it",
									deny: "Cancel",
									style: "danger",
								},
							},
						})),
					} as Block,
				]
			: []),
	];
}
