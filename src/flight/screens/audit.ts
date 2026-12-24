/** Whether bookings got the part of the views they were sold: on Reports, and on the screens of an order and a flight. */

import type { Block } from "@emdash-cms/blocks/server";

import { AUDIT_NOTE, type Audited, MOST_AUDITED, sayDue, sayGot, sayReasons, saySold, sayWhy, VERDICTS } from "../audit.ts";
import { percent } from "../report.ts";
import type { Records } from "../store.ts";
import { brief, span } from "../time.ts";
import { extra, heading, named, open, opens, stats, table } from "./shared.ts";

const NOTE: Block = { type: "context", text: AUDIT_NOTE };

/** A line for each booking. On an order's own screen each is named by its placement. */
export function audits({ all: found, more }: { all: Audited[]; more: boolean }, all: Records, own = false): Block[] {
	const name = named(all);
	const place = (id: number) => {
		const its = all.placements.find((one) => one.id === id);
		return its ? name.placement(its) : `Placement ${id}`;
	};
	const rows = found.map((one) => {
		const order = all.orders.find((each) => each.id === one.order);
		return {
			open: open("flights", one.flight, own || !order ? place(one.placement) : name.sponsor(order.sponsor_id)),
			placement: place(one.placement),
			state: VERDICTS[one.verdict],
			sold: saySold(one),
			due: sayDue(one),
			got: sayGot(one),
			why: sayReasons(one),
			asked: one.asked,
			served: one.served,
			days: span(one.from, one.to),
			by: { sold: one.sold?.[1] ?? 0, due: one.due, got: one.got, days: one.from },
		};
	});
	return [
		table(
			[
				opens("Flight"),
				{ key: "state", label: "Result", format: "badge" },
				...(own ? [] : [{ key: "placement", label: "Placement" }]),
				{ key: "sold", label: "Sold" },
				{ key: "due", label: "Its part" },
				{ key: "got", label: "It got" },
				{ key: "why", label: "Why", long: true },
				...extra([
					{ key: "asked", label: "Requests", format: "number" },
					{ key: "served", label: "Served", format: "number" },
					{ key: "days", label: "Days" },
				]),
			],
			rows,
			"No booking has had a whole day in these.",
			own ? "audit-order" : "audit",
		),
		...(more ? [{ type: "context", text: `These are the newest ${MOST_AUDITED}. Choose a sponsor or fewer days to see others.` } as Block] : []),
		NOTE,
	];
}

/** One flight, day by day. */
export function auditOf(one: Audited): Block[] {
	const why = sayReasons(one);
	const days = table(
		[
			{ key: "day", label: "Day" },
			{ key: "asked", label: "Requests", format: "number" },
			{ key: "served", label: "Served", format: "number" },
			{ key: "due", label: "Its part" },
			{ key: "got", label: "It got" },
			{ key: "why", label: "Why", long: true },
		],
		one.days.map((day) => ({
			...{ day: brief(day.day), asked: day.asked, served: day.served, due: percent(day.due, 1), got: day.got === null ? "" : percent(day.got, 1) },
			why: day.why.map((each) => sayWhy(each)).join(". "),
			by: { day: day.day, due: day.due, got: day.got ?? -1 },
		})),
		"",
	);
	return [
		heading("Did it get what it was sold?"),
		stats([
			{ label: "Result", value: VERDICTS[one.verdict] },
			{ label: "Sold", value: saySold(one) },
			{ label: "Its part", value: sayDue(one) || "Nothing asked for" },
			{ label: "It got", value: sayGot(one) || "Nothing yet" },
		]),
		...(why ? [{ type: "section", text: `${why}.` } as Block] : []),
		NOTE,
		{ type: "accordion", label: `Each of its ${one.days.length} days`, block_id: `audit-${one.flight}`, default_open: false, blocks: [days] } as Block,
	];
}
