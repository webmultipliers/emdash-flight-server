/** Changing several records at once: what to change, what each would be, and what became of it. */

import type { Block, FormField } from "@emdash-cms/blocks/server";

import { everyLabel, factsOf, isLabeled } from "../labels.ts";
import { idsIn } from "../load.ts";
import { type Changeable, changesFor, type Planned } from "../many.ts";
import { ONE, type Order, type Records } from "../store.ts";
import { go, named, open, opens, table } from "./shared.ts";

/** What the server worked out for this screen. */
export interface Many {
	/** What the change would do, once one was chosen. */
	planned?: Planned[];
	/** What it did. */
	done?: { done: number[]; left: { id: number; why: string }[] };
}

const HEADS: Record<Changeable, string> = { orders: "Order", flights: "Flight", creatives: "Creative", sponsors: "Sponsor" };

const count = (view: Changeable, many: number): string => `${many} ${many === 1 ? ONE[view] : view}`;

/** Whose days or ads a sponsor was promised, and what they see of the change. */
function promised(view: Changeable, planned: Planned[], all: Records, change: string): Block[] {
	if (!["move", "until", "pause"].includes(change)) return [];
	const ids = new Set(planned.map((one) => (view === "orders" ? one.id : all.flights.find((flight) => flight.id === one.id)?.order_id)));
	const many = all.orders.filter((one) => ids.has(one.id) && one.status === "authorized" && one.kind !== "house").length;
	if (many === 0) return [];
	return [
		{
			type: "banner",
			variant: "alert",
			title: many === 1 ? "One of these orders is agreed with its sponsor" : `${many} of these orders are agreed with their sponsors`,
			description:
				change === "pause"
					? "Their ads stop at once, and their order pages say so."
					: "Their order pages show the new days, and their ads show on them. Emails that were sent keep the old ones.",
		},
	];
}

export function changing(view: Changeable, all: Records, given: Record<string, string>, { planned, done }: Many): Block[] {
	const ids = idsIn(given.ids);
	const name = named(all);
	const says = (id: number) => {
		if (view === "flights") {
			const flight = all.flights.find((one) => one.id === id);
			const order = all.orders.find((one) => one.id === flight?.order_id);
			return order ? name.sponsor(order.sponsor_id) : "";
		}
		if (view === "orders") {
			const order = all.orders.find((one) => one.id === id);
			return order ? name.order(order) : "";
		}
		if (view === "creatives") {
			const creative = all.creatives.find((one) => one.id === id);
			return creative ? name.creative(creative) : "";
		}
		return name.sponsor(id);
	};
	const back: Block = { type: "actions", elements: [go(`All ${view}`, { view }, done ? "primary" : "secondary")] };
	const stayed = (left: { id: number; why?: string; was?: string }[]): Block[] =>
		left.length === 0
			? []
			: [
					{ type: "header", text: `${count(view, left.length)} ${left.length === 1 ? "stays as it is" : "stay as they are"}` },
					table(
						[opens(HEADS[view]), { key: "why", label: "Why", long: true }],
						left.map((one) => ({ open: open(view, one.id, says(one.id)), why: one.why })),
						"",
					),
				];

	if (done)
		return [
			{ type: "header", text: `Change ${count(view, done.done.length + done.left.length)}` },
			back,
			{
				type: "section",
				text:
					done.done.length === 0
						? "Nothing was changed."
						: `${count(view, done.done.length)} changed. Each has a line under Notes and changes on its own screen.`,
			},
			...stayed(done.left),
		];

	const names = ids.slice(0, 5).map((id) => (view === "orders" ? says(id) : `#${id} ${says(id)}`).trim());
	const text = (field: string, label: string, eq: string[], more: object = {}): FormField =>
		({ type: "text_input", action_id: field, label, initial_value: given[field] ?? "", condition: { field: "do", in: eq }, ...more }) as FormField;
	const some = isLabeled(view) ? (all[view] as Order[]).filter((one) => ids.includes(one.id)) : [];
	const known = everyLabel(some.map((one) => one.labels));
	const facts = [...new Set(some.flatMap((one) => factsOf(one.facts).map(([fact]) => fact)))];
	const choices = changesFor(view);
	const form: Block = {
		type: "form",
		block_id: `many-${view}-${given.ids}`,
		fields: [
			{ type: "select", action_id: "do", label: "What to change", options: choices, initial_value: given.do || choices[0].value },
			{
				...{ type: "number_input", action_id: "days", label: "Days to move them by. Below zero is earlier", initial_value: Number(given.days || 7) },
				condition: { field: "do", eq: "move" },
			} as FormField,
			{
				...{ type: "date_input", action_id: "ends", label: "New last day", initial_value: given.ends ?? "" },
				condition: { field: "do", eq: "until" },
			} as FormField,
			text("label", `Tag${known.length > 0 ? `. On these so far: ${known.join(", ")}` : ""}`, ["tag", "untag"], { placeholder: "spring" }),
			text("name", `Field${facts.length > 0 ? `. On these so far: ${facts.join(", ")}` : ""}`, ["fact"], { placeholder: "Account manager" }),
			text("value", "Value (left empty, the field is taken away)", ["fact"], { placeholder: "Ada" }),
		],
		submit: { label: "See what changes", action_id: `many:${view}:${given.ids}` },
	};
	const can = (planned ?? []).filter((one) => !one.why);
	return [
		{ type: "header", text: `Change ${count(view, ids.length)}` },
		back,
		{
			type: "context",
			text: `${names.join(", ")}${ids.length > names.length ? `, and ${ids.length - names.length} more` : ""}. Nothing is saved until you have seen what changes.`,
		},
		form,
		...(planned && can.length > 0
			? [
					{ type: "header", text: `What changes in ${count(view, can.length)}` } as Block,
					...promised(view, can, all, given.do),
					table(
						[opens(HEADS[view]), { key: "was", label: "Now" }, { key: "will", label: "Then" }, { key: "note", label: "Good to know", long: true }],
						can.map((one) => ({ open: open(view, one.id, says(one.id)), was: one.was, will: one.will, note: one.note ?? "" })),
						"",
					),
					{
						type: "actions",
						elements: [
							{
								type: "button",
								action_id: "many-do",
								label: `Change ${count(view, can.length)}`,
								value: { view, given, seen: all.version },
								style: "primary",
							},
						],
					} as Block,
				]
			: []),
		...(planned ? stayed(planned.filter((one) => one.why)) : []),
	];
}
