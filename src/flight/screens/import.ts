/** The parts of the Backup screen that bring records from another ad server: what a file would become, and what came from earlier ones. */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { type Finished, type Importing, ORIGINS } from "../import.ts";
import { MADE, type Made } from "../imports/plan.ts";
import type { Remark } from "../imports/source.ts";
import { KINDS, STATUSES, TIER_NAMES } from "../orders.ts";
import type { Row } from "../store.ts";
import { money, when } from "./shared.ts";

/** Where the middleware answers. */
export const IMPORT = "/_emdash/admin/flight-import";
const GUIDE = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/importing.md";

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
		{
			type: "table",
			block_id: `${id}-table`,
			page_action_id: "none",
			columns: [
				{ key: "what", label: "What", format: "text" },
				{ key: "why", label: "Why", format: "text" },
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

/** The file that waits, above everything else on the screen. */
export function waiting({ waiting: one }: Importing): Block[] {
	if (!one) return [];
	const { id, origin, choices, plan } = one;
	const { rows, used, left, pictures, asks } = plan;
	const names = new Map(MADE.flatMap((table) => rows[table].map((row) => [`${table}:${row.id}`, String(row.name || `#${row.id}`)])));
	const name = (table: Made, which: unknown) => names.get(`${table}:${which}`) ?? "one you have";
	const many = MADE.reduce((sum, table) => sum + rows[table].length, 0);
	const fields: FormField[] = [
		{ type: "text_input", action_id: "time_zone", label: "Time zone of the days in it, such as Europe/Paris", initial_value: choices.time_zone },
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
		{ type: "header", text: `Import from ${ORIGINS[origin]}` },
		{
			type: "section",
			text: `Nothing is imported yet. This is what the file becomes: ${MADE.map((table) => `${KINDS_OF[table].toLowerCase()} ${rows[table].length.toLocaleString("en-US")}`).join(", ")}${pictures.length > 0 ? `, pictures ${new Set(pictures.map((each) => each.url)).size}` : ""}.`,
		},
		{
			type: "context",
			text: "Nothing goes live by itself. Orders that were running come as drafts, so you decide when each one starts. Your old server isn’t touched, and what it counted stays there.",
		},
		{ type: "form", block_id: `import-${id}`, fields, submit: { label: "Show it with these", action_id: `import:${id}` } },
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
				...(many > 0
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
		label: `${ORIGINS[origin]}, ${day(done)}: ${many.toLocaleString("en-US")} records${undone ? `, undone ${day(undone)}` : ""}`,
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
		{ type: "section", text: "Come from another ad server" },
		{
			type: "context",
			text: "Bring your sponsors, creatives, orders and flights from the FreeWP Flight plugin for WordPress or from Revive Adserver. You see what would come before anything does.",
		},
		{ type: "actions", elements: [open("Choose a file", `${server}${IMPORT}`), open("How to get the file", GUIDE)] },
		...done.map(finished),
	];
}
