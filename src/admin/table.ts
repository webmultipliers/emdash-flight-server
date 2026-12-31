/** What the admin's table works out: which columns show, in what order rows are, and the color of a state. Pure. */

import type { Mark, Shown } from "../flight/calendar.ts";
import type { Column, Listing, Sorted } from "../flight/screens/shared.ts";
import type { Saved } from "../flight/views.ts";

export type Row = Record<string, unknown> & { by?: Sorted };
/** The columns someone turned on or off themselves. The others follow what the list shows at first. */
export type Chosen = Record<string, boolean>;

/** The columns that show. The first one names the record, so it always does. */
export const shownOf = (columns: Column[], chosen: Chosen): Column[] => columns.filter((one, at) => at === 0 || (chosen[one.key] ?? !one.off));

/** How many columns a table can have before someone may want fewer. */
const FEW = 6;
/** How many rows are read at a glance, so that nobody has to choose what they say. */
const GLANCE = 5;

/** Whether a table gets the Columns button: a list of records does, and a table on a record only when it is long, and leaves a column out or has many. */
export const canChoose = (columns: Column[], name: string, list: boolean, rows: number): boolean =>
	list || (name !== "" && rows > GLANCE && (columns.length > FEW || columns.some((one, at) => at > 0 && one.off)));

/** What a stored choice says, or nothing where it can't be read. */
export function readChosen(stored: string | null): Chosen {
	try {
		const said: unknown = JSON.parse(stored ?? "{}");
		if (typeof said !== "object" || said === null) return {};
		return Object.fromEntries(Object.entries(said).filter((one): one is [string, boolean] => typeof one[1] === "boolean"));
	} catch {
		return {};
	}
}

/** What a cell says, in words. */
export function wordsOf(value: unknown): string {
	if (typeof value === "number") return value.toLocaleString("en-US");
	if (typeof value === "object" && value !== null && "label" in value) return String(value.label);
	return value === undefined || value === null ? "" : String(value);
}

/** The record a row of a list opens, or 0. */
export function tickedOf(row: Row): number {
	const { id } = ((row.open as { value?: unknown } | undefined)?.value ?? {}) as { id?: unknown };
	return Number.isSafeInteger(id) ? (id as number) : 0;
}

/** What a cell is sorted by: what its row says, its number, or its words without the record's number. */
function sortedBy(row: Row, key: string): string | number {
	const said = row.by?.[key];
	if (said !== undefined) return said;
	const value = row[key];
	if (typeof value === "number") return value;
	const words = wordsOf(value).replace(/^#\d+ /, "");
	return /^[\d,.]+%?$/.test(words) ? Number.parseFloat(words.replaceAll(",", "")) : words;
}

/** Rows by one of their columns, and by the most first where the column has a minus before it. What says nothing comes last. */
export function sortRows(rows: Row[], sort: string): Row[] {
	if (sort === "") return rows;
	const key = sort.replace(/^-/, "");
	const way = sort.startsWith("-") ? -1 : 1;
	return [...rows].sort((one, other) => {
		const [a, b] = [sortedBy(one, key), sortedBy(other, key)];
		if (a === "" || b === "") return Number(a === "") - Number(b === "");
		if (typeof a === "number" && typeof b === "number") return (a - b) * way;
		return String(a).localeCompare(String(b), "en", { numeric: true, sensitivity: "base" }) * way;
	});
}

/** What pressing a column's head sorts by: numbers start with the most, words with A, and a third press goes back. */
export function nextSort(sort: string, { key, format }: Column): string {
	const [first, second] = format === "number" ? [`-${key}`, key] : [key, `-${key}`];
	return sort === first ? second : sort === second ? "" : first;
}

/** Whether a list can be sorted by a column. One that came whole can be, by any. */
export const canSort = (key: string, list?: Listing): boolean => !list || list.sorts.length === 0 || list.sorts.includes(key);

/** Where a list goes when something about it changes: to its first page, unless that is the change. */
export function placeOf(list: Listing, change: { page?: number; search?: string; show?: string; sort?: string; site?: number; tag?: string }) {
	const { search, show, sort, site, tag, page } = { ...list, page: 1, ...change };
	const given = { search, show, sort, site: site > 0 ? String(site) : "", tag, page: page > 1 ? String(page) : "" };
	return { view: list.view, given: Object.fromEntries(Object.entries(given).filter(([, value]) => value !== "")) };
}

/** The name its columns are remembered by where a list goes: what isn't paid has columns of its own (screens/tables.ts). */
export const namedList = (view: string, given: Record<string, string>): string => (view === "orders" && given.show === "owed" ? "orders-owed" : view);

/** Where a list is, as a saved view remembers it. */
export const keptOf = (list: Listing): Record<string, string> => {
	const { page: _, ...given } = placeOf(list, {}).given as Record<string, string>;
	return given;
};

/** Whether a list is as a saved view left it. */
export function isAsSaved(saved: Pick<Saved, "given" | "columns">, given: Record<string, string>, chosen: Chosen): boolean {
	const said = (some: object) => JSON.stringify(Object.entries(some).sort(([a], [b]) => (a < b ? -1 : 1)));
	return said(saved.given) === said(given) && said(saved.columns) === said(chosen);
}

/** Named as Kumo names its badges. */
type Tone = "success" | "error" | "warning" | "info" | "secondary";
const TONES: Record<Exclude<Tone, "secondary">, string[]> = {
	success: [
		"Can sign in",
		"Found",
		"Live",
		"On",
		"Open",
		"Running",
		"Accepted",
		"Authorized",
		"Paid",
		"Booked",
		"Sent",
		"As sold",
		"As sold (estimate)",
		"More than sold",
		"Done",
		"Works",
		"Answered",
	],
	error: ["Not running", "Overdue", "Not sent", "Came back", "Hold ended", "Failed", "No answer"],
	warning: [
		"Asked",
		"Waiting",
		"Waits for you",
		"Free now",
		"Follow up",
		"Unpaid",
		"Part paid",
		"Paused",
		"Order paused",
		"Less than sold",
		"Missing",
		"Not found",
		"Needs a link",
		"Sent back",
		"Not allowed",
		"Check its code",
	],
	info: ["Held", "Invited", "Offered", "Draft", "Order draft", "In line", "Planned", "Scheduled", "Done for today", "Waits for its hours"],
};
/** What a state means, by its color too. Its words always say it. */
export function toneOf(state: string): Tone {
	if (state.startsWith("Shows")) return "success";
	for (const [tone, states] of Object.entries(TONES)) if (states.includes(state)) return tone as Tone;
	return "secondary";
}

/** The part a cell starts with, for its bar, or null when it has none. */
export function partOf(words: string): number | null {
	const said = /^([\d.]+)%/.exec(words);
	return said ? Math.min(100, Number(said[1])) : null;
}

/** Where the calendar goes when something about it changes. */
export function dayPlace(shown: Shown, change: Partial<Record<"by" | "from" | "day" | "lane", string> & Pick<Shown, "site" | "page">>) {
	const { by, from, site, page, day, lane } = { ...shown, from: shown.starts, ...change };
	const given = { by, from, site: site > 0 ? String(site) : "", page: page > 1 ? String(page) : "", day, lane: day ? lane : "" };
	return { view: "availability", given: Object.fromEntries(Object.entries(given).filter(([, value]) => value !== "")) };
}

/** A day some days later, or earlier. */
export const shift = (day: string, by: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86400000).toISOString().slice(0, 10);
/** A day in a few letters: Jan 5. */
export const shortDay = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** Cells that say the same, as one: so a week that is sold out is one block and not seven. */
export interface Run {
	/** Its first and last cell, from 0 on. */
	from: number;
	to: number;
	mark: Mark;
	/** What it says where there is little room. */
	short: string;
	is: "free" | "part" | "out" | "plan" | "over";
}

/** A row's cells as runs. Without `joined` every cell stays by itself, and one that says nothing is left out. */
export function runsOf(cells: Mark[], joined: boolean): Run[] {
	const runs: Run[] = [];
	cells.forEach((mark, at) => {
		const last = runs.at(-1);
		const same =
			last &&
			last.to === at - 1 &&
			(mark === null ? last.mark === null : last.mark?.free === mark.free && last.mark.sold === mark.sold && last.mark.held === mark.held);
		if (joined && same) last.to = at;
		else if (mark || joined)
			runs.push({
				from: at,
				to: at,
				mark,
				short: !mark ? "" : joined ? `${mark.free}%` : mark.long.split(" ")[0].replace("Full", "0"),
				is: !mark ? "over" : mark.free < 0 ? "plan" : mark.free === 100 ? "free" : mark.free === 0 ? "out" : "part",
			});
	});
	return runs;
}
