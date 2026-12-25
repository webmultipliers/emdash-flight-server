/** What the team did, and the notes they leave each other: the Activity screen, a record's notes, and what waits on the Overview. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Activity } from "../activity.ts";
import { type Note, type Noted, tableOf } from "../notes.ts";
import { PAGES, type View } from "../places.ts";
import type { Someone } from "../staff.ts";
import type { Change, Records } from "../store.ts";
import { go, heading, named, open, opens, table } from "./shared.ts";

/** What a record is called, where it is still there. */
export function calling(all: Records): (table: Noted, id: number) => string {
	const name = named(all);
	const find = <T extends { id: number }>(some: T[], id: number, say: (one: T) => string) => {
		const one = some.find((each) => each.id === id);
		return one ? say(one) : "";
	};
	const sponsorOf = (order: number) => find(all.orders, order, (one) => name.sponsor(one.sponsor_id));
	return (table, id) => {
		switch (table) {
			case "orders":
				return find(all.orders, id, name.order);
			case "flights":
				return find(all.flights, id, (one) => sponsorOf(one.order_id));
			case "mentions":
				return find(all.mentions, id, name.mention);
			case "creatives":
				return find(all.creatives, id, name.creative);
			case "placements":
				return find(all.placements, id, name.placement);
			case "requests":
				return find(all.requests, id, (one) => one.sponsored);
			case "codes":
				return find(all.codes, id, (one) => one.code);
			default:
				return find(all[table] as { id: number; name: string }[], id, (one) => one.name);
		}
	};
}

/** What is changed where there is no record, and the page that shows it. */
const PLACES: Record<string, [label: string, view: View]> = {
	staff: ["People", "staff"],
	account: ["Accounts", "accounts"],
	waiting: ["Waiting list", "requests"],
	template: ["Templates", "templates"],
	server: ["The server", "connections"],
	screen: ["The server", "version"],
};
/** The tab of a record with its notes and what was changed. */
export const NOTES = "Notes and changes";

const SAYS = (one: Change): string => (one.via === "mcp" ? `${one.actor}, through MCP` : one.actor);
const at = (time: number): string => new Date(time * 1000).toISOString();
const word = (record: string): string => record[0].toUpperCase() + record.slice(1);

/** Before anything was read. */
export const NONE: Activity = { lines: [], older: 0, people: [], asked: { who: "", kind: "", before: 0 } };

/** The latest changes to anything. */
export function activity({ lines, older, people, asked }: Activity, all: Records, limited: boolean): Block[] {
	const calls = calling(all);
	const kinds = PAGES.filter(({ view }) =>
		["sites", "placements", "channels", "packages", "codes", "sponsors", "prospects", "requests", "orders", "flights", "creatives"].includes(view),
	);
	const where = (record: string, id: number): { open?: ActionElement; gone?: string } => {
		const table = tableOf(record);
		if (!table) {
			const [label, view] = PLACES[record] ?? PLACES.server;
			return { open: go(label, { view }) };
		}
		const name = calls(table, id);
		// One that was deleted has nothing to open but its list.
		return { open: name ? open(table as View, id, name) : go(`#${id}, deleted`, { view: table as View }) };
	};
	const given = { who: asked.who, kind: asked.kind };
	return [
		{ type: "header", text: "Activity" },
		{
			type: "form",
			block_id: `activity-${asked.who}-${asked.kind}`,
			fields: [
				{
					type: "select",
					action_id: "who",
					label: "Who",
					options: [{ value: "", label: "Everyone" }, ...people.map((one) => ({ value: one, label: one }))],
					initial_value: asked.who,
				},
				{
					type: "select",
					action_id: "kind",
					label: "What",
					options: [
						{ value: "", label: "Everything" },
						...kinds.map((one) => ({ value: one.view, label: one.label })),
						...(limited ? [] : [{ value: "server", label: "The server" }]),
					],
					initial_value: asked.kind,
				},
			],
			submit: { label: "Show", action_id: "activity" },
		},
		table(
			[
				opens("Record"),
				{ key: "kind", label: "Kind" },
				{ key: "what", label: "What changed", long: true },
				{ key: "who", label: "Who" },
				{ key: "at", label: "When", format: "relative_time" },
			],
			lines.map((one) => ({
				...where(one.record, one.record_id),
				kind: word(tableOf(one.record) ? one.record : "server"),
				what: one.what,
				who: SAYS(one),
				at: at(one.at),
			})),
			older > 0 ? "Nothing in the latest changes. Look further back." : "Nothing was changed yet.",
		),
		...(asked.before > 0 || older > 0
			? [
					{
						type: "actions",
						elements: [
							...(asked.before > 0 ? [go("The newest", { view: "activity", given })] : []),
							...(older > 0 ? [go("Older", { view: "activity", given: { ...given, before: String(older) } })] : []),
						],
					} as Block,
				]
			: []),
	];
}

const press = (action_id: string, label: string, value: object): ActionElement => ({ type: "button", action_id, label, value, style: "secondary" });

/** What waits for whoever looks, on the Overview. */
export function waiting(notes: Note[], all: Records): Block[] {
	if (notes.length === 0) return [];
	const calls = calling(all);
	return [
		heading(notes.length === 1 ? "A note for you" : `${notes.length} notes for you`),
		...notes.flatMap((one): Block[] => {
			const its = tableOf(one.record);
			if (!its) return [];
			return [
				{ type: "section", block_id: `note-${one.id}`, text: `${one.actor}: ${one.text}` },
				{ type: "actions", elements: [open(its as View, one.record_id, calls(its, one.record_id) || one.record), press("note-done", "Done", { id: one.id })] },
			];
		}),
	];
}

/** The notes on a record, and a form for one more. */
export function noting(
	view: Noted,
	id: number,
	{ its: notes, readers, me }: { its: Note[]; readers: Someone[]; me: string },
	given: Record<string, string>,
): Block[] {
	const typed = (field: string) => given[`note:${view}:${id}.${field}`] ?? "";
	return [
		heading("Notes"),
		...notes.flatMap((one): Block[] => {
			const state = one.address === "" ? "" : one.done > 0 ? `, for ${one.address}, done` : `, waits for ${one.address}`;
			return [
				{
					type: "section",
					block_id: `note-${one.id}`,
					text: `${one.actor}, ${at(one.at).slice(0, 10)}${state}: ${one.text}`,
					accessory:
						one.address !== "" && one.done === 0
							? press("note-done", "Done", { id: one.id, view, on: id })
							: press("note-drop", "Delete", { id: one.id, view, on: id }),
				} as Block,
			];
		}),
		{
			type: "form",
			block_id: `note-${view}-${id}-${notes[0]?.id ?? 0}`,
			fields: [
				{ type: "text_input", action_id: "text", label: "New note. For whoever works here: no sponsor sees it", multiline: true, initial_value: typed("text") },
				{
					type: "select",
					action_id: "person",
					label: "For. They get an email that a note waits, without its words",
					options: [
						{ value: "", label: "Nobody in particular" },
						...readers.map((one) => ({ value: one.id, label: one.id === me ? `${one.email} (you)` : one.email })),
					],
					initial_value: typed("person"),
				},
			],
			submit: { label: "Keep the note", action_id: `note:${view}:${id}` },
		},
	];
}
