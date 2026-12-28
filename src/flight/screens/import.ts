/** The parts of the Backup and import screen that bring records from another ad server or a spreadsheet: what a file would become, and what came from earlier ones. */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { type Finished, type Importing, originOf } from "../import.ts";
import { MADE, type Made } from "../imports/plan.ts";
import { FIELD_NAMES, FIELDS, placeKey, type Sheet, type SheetAsks, type SheetChoices } from "../imports/sheet.ts";
import type { Remark } from "../imports/source.ts";
import { KINDS, STATUSES, TIER_NAMES } from "../orders.ts";
import type { Site } from "../sites.ts";
import type { Placement, Row } from "../store.ts";
import type { Placed } from "./forms.ts";
import { heading, money, when } from "./shared.ts";

/** Where the middleware answers. */
export const IMPORT = "/_emdash/admin/flight-import";
export const EXAMPLE = `${IMPORT}-example.csv`;
export const GUIDE = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/importing.md";

/** The most rows of one kind that are shown. */
const SHOWN = 100;
const KINDS_OF: Record<Made, string> = {
	sites: "Sites",
	placements: "Placements",
	sponsors: "Sponsors",
	creatives: "Creatives",
	orders: "Orders",
	flights: "Flights",
};

const button = (
	action_id: string,
	label: string,
	value: number,
	style: "primary" | "secondary",
	confirm?: { title: string; text: string; danger?: boolean },
): ActionElement => ({
	...{ type: "button", action_id, label, value, style: confirm?.danger ? "danger" : style },
	...(confirm && {
		confirm: { title: confirm.title, text: confirm.text, confirm: label, deny: "Cancel", ...(confirm.danger && { style: "danger" as const }) },
	}),
});
const open = (label: string, url: string): ActionElement => ({ type: "link", label, appearance: "secondary", target: { kind: "external", url } });

const remarks = (id: string, label: string, some: Remark[], shown = false): Block => ({
	type: "accordion",
	block_id: id,
	label: `${label}: ${some.length.toLocaleString("en-US")}`,
	default_open: shown,
	blocks: [
		// Without heads it is drawn as a list, where no words are cut off: why something doesn’t come has to be read whole.
		{
			type: "table",
			block_id: `${id}-table`,
			page_action_id: "none",
			columns: [
				{ key: "what", label: "", format: "text" },
				{ key: "why", label: "", format: "text" },
			],
			rows: some.slice(0, SHOWN * 5).map(({ what, why }) => ({ what, why })),
		},
	],
});

/** One record that would be made, in two columns. */
function said(table: Made, row: Row, name: (table: Made, id: unknown) => string): { what: string; how: string } {
	const text = (column: string) => String(row[column] ?? "");
	const its = { what: text("name") || text("title") || text("desc") || text("alt") || "Without a name", how: "" };
	if (table === "sites") return { ...its, how: `${(JSON.parse(text("domains")) as string[]).join(", ")}, ${text("time_zone")}` };
	if (table === "placements")
		return {
			...its,
			how: `${name("sites", row.site_id)}, key ${text("key")}, ${[text("formats"), text("sizes")].filter(Boolean).join(", ").replaceAll(",", ", ").replaceAll("  ", " ")}`,
		};
	if (table === "sponsors") return { ...its, how: text("website") || text("contact") };
	if (table === "creatives") return { ...its, how: `${name("sponsors", row.sponsor_id)}, ${text("format")}, ${text("url")}` };
	if (table === "orders")
		return {
			...its,
			how: [
				name("sponsors", row.sponsor_id),
				KINDS[text("kind")],
				STATUSES[text("status")],
				when(text("starts"), text("ends")),
				money({ amount: row.amount as number | null, currency: text("currency") }),
			]
				.filter(Boolean)
				.join(", "),
		};
	return {
		what: `${name("orders", row.order_id)} in ${name("placements", row.placement_id)}`,
		how: `${TIER_NAMES[text("tier")]}, ${when(text("starts"), text("ends"))}${row.enabled ? "" : ", off"}`,
	};
}

/** What is asked about a spreadsheet: first what it can't be read without, then which column is which. */
function sheetFields(sheet: Sheet, { columns, ...choices }: SheetChoices, asks: SheetAsks, sites: Site[], placements: Placement[]): Placed[] {
	const [days, cols] = ["What the file doesn’t say", "Which column is which"];
	const siteName = (id: number) => (sites.length > 1 ? ` on ${sites.find((one) => one.id === id)?.name}` : "");
	const there = placements.map((one) => ({ label: `${one.name}${siteName(one.site_id)}`, value: String(one.id) }));
	/** A column by its name, with the first thing in it, because names alone can say little. */
	const column = (at: number) => {
		const first = sheet.rows.find((one) => one.cells[at])?.cells[at] ?? "";
		return `${sheet.names[at] || `Column ${at + 1}`}${first ? ` (${first.length > 30 ? `${first.slice(0, 29)}…` : first})` : ""}`;
	};
	const wide = Math.max(sheet.names.length, ...sheet.rows.slice(0, SHOWN).map((one) => one.cells.length));
	const all = Array.from({ length: wide }, (_, at) => ({ label: column(at), value: String(at) })).filter(
		({ value }) => sheet.names[Number(value)] || sheet.rows.some((one) => one.cells[Number(value)]),
	);
	const questions: Placed[] = [
		...(asks.order || choices.order
			? [
					{
						...{ type: "select" as const, action_id: "order", group: days, initial_value: choices.order },
						label: asks.order ? `How its days are written, because “${asks.order}” can be read two ways` : "How its days are written",
						options: [
							...(choices.order ? [] : [{ label: "Choose one", value: "" }]),
							{ label: "Day first: 03/04 is April 3", value: "day" },
							{ label: "Month first: 03/04 is March 4", value: "month" },
						],
					},
				]
			: []),
		...(asks.year || choices.year
			? [
					{
						...{ type: "text_input" as const, action_id: "year", group: days, initial_value: choices.year, placeholder: "2027" },
						label: asks.year ? `Year of the days without one, such as “${asks.year}”` : "Year of the days without one",
					},
				]
			: []),
		...(asks.days
			? [
					{
						...{ type: "text_input" as const, action_id: "days", group: days, initial_value: choices.days, placeholder: "7" },
						label: "How many days a booking runs, where the file has no last day",
					},
				]
			: []),
		...asks.places.map((name) => ({
			...{ type: "select" as const, action_id: `place:${placeKey(name)}`, group: days, initial_value: choices.places[placeKey(name)] ?? "" },
			label: name ? `“${name}”: the file names it, and you have no such placement` : "Placement of the rows that name none",
			options: [
				{ label: "Leave its bookings out", value: "" },
				...(name ? sites.map((site) => ({ label: `Make this placement${siteName(site.id)}`, value: `new:${site.id}` })) : []),
				...there,
			],
		})),
		{
			...{ type: "text_input", action_id: "voice", group: days, initial_value: choices.voice },
			label: "Share of voice of each booking, in percent, where the file has none. 100 is all of the placement, and 25 is one of four sponsors",
		},
	];
	const which = FIELD_NAMES.map(
		(field): Placed => ({
			...{ type: "select" as const, action_id: `column:${field}`, label: FIELDS[field][0], group: cols },
			options: [{ label: "Not in the file", value: "" }, ...all],
			initial_value: columns[field] === undefined ? "" : String(columns[field]),
		}),
	);
	// Without these two nothing is read yet, so they come first.
	return columns.sponsor === undefined || columns.starts === undefined ? [...which, ...questions] : [...questions, ...which];
}

/** What is asked about the placements of a file that names no website. */
function placeFields(asks: { name: string; is: string }[], chosen: number, sites: Site[], placements: Placement[]): FormField[] {
	const site = sites.find((one) => one.id === chosen) ?? sites[0];
	const siteName = (id: number) => (sites.length > 1 ? ` on ${sites.find((one) => one.id === id)?.name}` : "");
	return [
		...(sites.length > 1
			? [
					{
						...{ type: "select" as const, action_id: "site", label: "Website its ad units are on", initial_value: String(site.id) },
						options: sites.map((one) => ({ label: one.name, value: String(one.id) })),
					},
				]
			: []),
		...asks.map(({ name, is }) => ({
			...{ type: "select" as const, action_id: `place:${placeKey(name)}`, initial_value: is },
			label: name ? `Ad unit “${name}”` : "Placement of the line items without an ad unit",
			options: [
				...(name ? [{ label: `Make this placement${siteName(site.id)}`, value: "new" }] : []),
				...placements.map((one) => ({ label: `${one.name}${siteName(one.site_id)}`, value: String(one.id) })),
				{ label: "Leave its bookings out", value: "none" },
			],
		})),
	];
}

/** The file that waits, above everything else on the screen. */
export function waiting({ waiting: one }: Importing): Block[] {
	if (!one) return [];
	const { id, origin, choices, plan, sheet, sites = [], placements = [] } = one;
	const { rows, used, left, pictures, asks } = plan;
	const names = new Map(MADE.flatMap((table) => rows[table].map((row) => [`${table}:${row.id}`, String(row.name || `#${row.id}`)])));
	const name = (table: Made, which: unknown) => names.get(`${table}:${which}`) ?? "one you have";
	const many = MADE.reduce((sum, table) => sum + rows[table].length, 0);
	const needs = asks.sheet && (asks.sheet.order || asks.sheet.year) ? "how the days in it are read" : "";
	const lacks = choices.sheet && (["sponsor", "starts"] as const).filter((field) => choices.sheet?.columns[field] === undefined).length > 0;
	const fields: FormField[] = [
		...(sheet && choices.sheet && asks.sheet ? sheetFields(sheet, choices.sheet, asks.sheet, sites, placements) : []),
		...(asks.places && choices.where ? placeFields(asks.places, choices.where.site, sites, placements) : []),
		...(sheet || origin === "google" || origin === "paved"
			? []
			: [
					{
						type: "text_input" as const,
						action_id: "time_zone",
						label: "Time zone of the days in it, such as Europe/Paris",
						initial_value: choices.time_zone,
					},
				]),
		...(asks.currency
			? [{ type: "text_input" as const, action_id: "currency", label: "Currency of its prices, such as USD", initial_value: choices.currency }]
			: []),
		...(asks.pictures
			? [
					{
						type: "text_input" as const,
						action_id: "pictures",
						label: "Where Revive’s pictures are",
						placeholder: "https://ads.example.com/www/images",
						initial_value: choices.pictures,
					},
				]
			: []),
	];
	return [
		{ type: "header", text: `Import from ${originOf(origin)}` },
		{
			type: "section",
			text: lacks
				? `Nothing is imported yet. The file has ${sheet?.rows.length.toLocaleString("en-US")} rows below the names of its columns.`
				: `Nothing is imported yet. This is what the file becomes: ${
						MADE.filter((table) => !sheet || rows[table].length > 0)
							.map((table) => `${KINDS_OF[table].toLowerCase()} ${rows[table].length.toLocaleString("en-US")}`)
							.join(", ") || "nothing, until you answer what is asked here"
					}${pictures.length > 0 ? `, pictures ${new Set(pictures.map((each) => each.url)).size}` : ""}.`,
		},
		{
			type: "context",
			text:
				origin === "google" || origin === "paved"
					? "Nothing goes live by itself. Orders come as drafts that hold their days, nobody is emailed, and what was counted stays there."
					: sheet
						? "Nothing goes live by itself. Every booking comes as a draft that holds its days, and nobody is emailed."
						: "Nothing goes live by itself. Orders that were running come as drafts, so you decide when each one starts. Your old server isn’t touched, and what it counted stays there.",
		},
		...(needs || lacks
			? [
					{
						...{ type: "banner", variant: "alert" },
						title: lacks ? "Say which column has the sponsor, and which has the first day" : `Say ${needs}`,
						description: "Choose it here, and press Show it with these. Then you can import the file.",
					} as Block,
				]
			: asks.sheet?.without
				? [
						{
							...{ type: "banner", variant: "alert" },
							title: "Some bookings are for placements you don’t have",
							description: "They are left out until you choose a placement here, or have it made, and press Show it with these.",
						} as Block,
					]
				: []),
		...(fields.length > 0
			? [{ type: "form", block_id: `import-${id}`, fields, submit: { label: "Show it with these", action_id: `import:${id}` } } as Block]
			: []),
		...(left.length > 0 ? [remarks(`import-left-${id}`, "What doesn’t come, or comes changed", left, true)] : []),
		...(used.length > 0 ? [remarks(`import-used-${id}`, "What you have already", used, true)] : []),
		...MADE.filter((table) => rows[table].length > 0).map(
			(table): Block => ({
				type: "accordion",
				block_id: `import-${table}-${id}`,
				label: `${KINDS_OF[table]}: ${rows[table].length.toLocaleString("en-US")}`,
				blocks: [
					{
						type: "table",
						block_id: `import-${table}-${id}-table`,
						page_action_id: "none",
						columns: [
							{ key: "what", label: "Name", format: "text" },
							{ key: "how", label: "As", format: "text" },
						],
						rows: rows[table].slice(0, SHOWN).map((row) => said(table, row, name)),
					},
					...(rows[table].length > SHOWN ? [{ type: "context", text: `And ${(rows[table].length - SHOWN).toLocaleString("en-US")} more.` } as Block] : []),
				],
			}),
		),
		{
			type: "actions",
			elements: [
				...(many > 0 && !needs
					? [
							button("import-now", "Import this", id, "primary", {
								title: `Import ${many.toLocaleString("en-US")} records?`,
								text: "You can undo it until an ad of it is counted, or something else uses it.",
							}),
						]
					: []),
				button("import-drop", "Put it away", id, "secondary"),
			],
		},
		{ type: "divider" },
	];
}

function finished({ id, origin, done, undone, made }: Finished): Block {
	const many = MADE.reduce((sum, table) => sum + made[table].length, 0);
	const wait = new Set(made.pictures.map((one) => one.url)).size;
	const day = (at: number) => new Date(at * 1000).toISOString().slice(0, 10);
	return {
		type: "accordion",
		block_id: `imported-${id}-${undone}`,
		label: `From ${originOf(origin)}, ${day(done)}: ${many.toLocaleString("en-US")} records${undone ? `, undone ${day(undone)}` : ""}`,
		default_open: wait > 0 && !undone,
		blocks: [
			...(made.left.length > 0 ? [remarks(`imported-left-${id}`, "What didn’t come, or came changed", made.left)] : []),
			...(undone
				? [{ type: "context", text: "Its records are gone." } as Block]
				: [
						...(wait > 0 ? [{ type: "context", text: `Pictures still on your old server: ${wait}. Keep it on until they are here.` } as Block] : []),
						{
							type: "actions",
							elements: [
								...(wait > 0 ? [button("import-pictures", "Copy more pictures", id, "primary")] : []),
								button("import-undo", "Undo this import", id, "secondary", {
									title: "Undo this import?",
									text: "Every record it made is deleted, with what you changed in them since. If something else uses one, nothing is.",
									danger: true,
								}),
							],
						} as Block,
					]),
		],
	};
}

/** How to bring one, and the ones that came. */
export function bringing({ finished: done }: Importing, server: string): Block[] {
	return [
		heading("Bring your bookings here"),
		{
			type: "context",
			text: "From a spreadsheet with a row for each booking, a report of Google Ad Manager, Paved’s list of sponsorships or Revive Adserver. You see what would come before anything does.",
		},
		{
			type: "actions",
			elements: [open("Choose a file", `${server}${IMPORT}`), open("Example spreadsheet", `${server}${EXAMPLE}`), open("How it works", GUIDE)],
		},
		...done.map(finished),
	];
}
