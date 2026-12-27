/**
 * Bringing the records of another ad server, or of a spreadsheet, here. A file is read and kept, and
 * nothing is imported until the operator has seen what it would become. Then
 * everything is written at once, or nothing is, and it can be taken back until
 * something of it is used.
 */

import { inserts } from "./backup.ts";
import { type Choices, type Fetching, MADE, type Made, type Plan, plan } from "./imports/plan.ts";
import { readGoogle } from "./imports/google.ts";
import { readPaved } from "./imports/paved.ts";
import { type PlaceChoices, settle } from "./imports/places.ts";
import { readRevive } from "./imports/revive.ts";
import { example, FIELD_NAMES, firstChoices, fromSheet, readSheet, readText, type Sheet, type SheetChoices } from "./imports/sheet.ts";
import { emptySource, type Remark, type Source } from "./imports/source.ts";
import { isPublic } from "./follow.ts";
import { load } from "./load.ts";
import { toUnits } from "./orders.ts";
import { addToLibrary, MOST_PICTURE, MOST_SIDE, type Picture, readPicture, type Shelf } from "./pictures.ts";
import { cell } from "./report.ts";
import { HOLDS_KEY } from "./inside.ts";
import { ready } from "./schema.ts";
import type { Site } from "./sites.ts";
import { type Actor, inUse, ONE, type Placement, Problem, type Sponsor, type Values } from "./store.ts";
import { isTimeZone } from "./time.ts";
import { todayIn } from "./today.ts";

/** The largest file, in bytes. It is read whole, and a Worker has 128 MB of memory for everything. */
export const MOST_IMPORT = 20_000_000;
/** The most that is kept of one, in bytes. D1 takes 2 MB in a row. */
const MOST_KEPT = 1_800_000;
/** How long a file that isn't imported is kept, in seconds. */
const WEEK = 7 * 86400;
/** The pictures one press fetches. A Worker on the free plan can make 50 requests at a time. */
const AT_ONCE = 20;
const TIME_LIMIT = 10_000;
/** The finished imports the screen shows. */
const LATEST = 5;

/** What the servers that can be read are called. */
const ORIGINS: Record<Source["from"], string> = { revive: "Revive Adserver", google: "Google Ad Manager", paved: "Paved", sheet: "a spreadsheet" };
/** What the server a file came from is called. One kept by an older version can be from a server that isn’t read any more. */
export const originOf = (origin: string): string => (Object.hasOwn(ORIGINS, origin) ? ORIGINS[origin as Source["from"]] : "another ad server");

/** What an import made, by the IDs of its records. */
export type Kept = Record<Made, number[]> & {
	left: Remark[];
	/** The pictures that still have to be fetched, and the library's keys of the ones that were. */
	pictures: Fetching[];
	fetched: string[];
};

interface Stored {
	id: number;
	at: number;
	actor: string;
	origin: string;
	source: string;
	choices: string;
	made: string;
	done: number;
	undone: number;
}

export type Finished = Pick<Stored, "id" | "origin" | "done" | "undone"> & { made: Kept };

export interface Importing {
	/** The file that waits, and what it would become. */
	waiting?: { id: number; origin: string; choices: Choices; plan: Plan; sheet?: Sheet; sites?: Site[]; placements?: Placement[] };
	finished: Finished[];
}

/** What is kept of a file: what it says, or a spreadsheet as it is, because what that says depends on what the operator says about it. */
type Waiting = Source & { sheet?: Sheet };

/** Read a file and keep what it says, in place of one that waited. */
export async function readImport(db: D1Database, file: Uint8Array, actor: Actor, now: number): Promise<void> {
	await ready(db);
	if (file[0] === 0x1f && file[1] === 0x8b) throw new Problem("That file is compressed. Unpack it first, and send the .sql file.");
	if (file[0] === 0x50 && file[1] === 0x4b) {
		const inside = new TextDecoder("latin1").decode(file);
		throw new Problem(
			inside.includes("xl/workbook")
				? "That is an Excel file. In Excel, choose Save As and CSV UTF-8, and send that one. It holds one sheet at a time."
				: "That file is a .zip. Unpack it first, and send the file in it.",
		);
	}
	const text = readText(file);
	const sql = /^[ \t]*(INSERT INTO|CREATE TABLE)\b/im.test(text);
	const table = sql ? null : readSheet(text);
	// A program's own table comes first, because it is a spreadsheet too.
	const its = sql ? readRevive(text) : (readGoogle(text) ?? (table && readPaved(table)));
	const sheet = its ? null : table;
	// A version before 0.64.0 reads what waits as a source with nothing in it.
	const source: Waiting | null = sheet ? { ...emptySource("sheet"), sheet } : its;
	if (!source)
		throw new Problem(
			"That file isn’t one this can read. It takes a spreadsheet or a report of Google Ad Manager saved as CSV (.csv), or a copy of Revive’s database as SQL (.sql).",
		);
	const kept = JSON.stringify(source);
	if (new TextEncoder().encode(kept).length > MOST_KEPT) throw new Problem("That file has more records than can be imported at once.");
	const { sites } = await load(db, { now });
	if ((sheet || source.from === "google") && sites.length === 0)
		throw new Problem("Add your website under Sites first, so that this file’s bookings have a place to go.");
	const same = sites.find((one) => source.sites.some((site) => site.domains.some((domain) => one.domains.includes(domain))));
	const choices: Choices = {
		time_zone: (same ?? sites[0])?.time_zone ?? "UTC",
		currency: "USD",
		pictures: "",
		...(sheet && { sheet: firstChoices(sheet) }),
		...(source.from === "google" && { where: { site: sites[0].id, places: {} } }),
	};
	await db.batch([
		db.prepare("DELETE FROM imports WHERE done = 0"),
		db
			.prepare("INSERT INTO imports (at, actor, origin, source, choices) VALUES (?, ?, ?, ?, ?)")
			.bind(now, actor.name, source.from, kept, JSON.stringify(choices)),
	]);
}

async function waitingOne(db: D1Database, id?: number): Promise<Stored | null> {
	await ready(db);
	return db
		.prepare("SELECT * FROM imports WHERE done = 0 AND id = COALESCE(?, id) ORDER BY id DESC")
		.bind(id ?? null)
		.first<Stored>();
}

/** What a file becomes, and what the form about a spreadsheet is made of. */
async function planned(db: D1Database, one: Stored, now: number): Promise<{ plan: Plan; sheet?: Sheet; sites: Site[]; placements: Placement[] }> {
	const [kept, choices] = [JSON.parse(one.source) as Waiting, JSON.parse(one.choices) as Choices];
	const { sites, placements } = await load(db, { now });
	const { source, asks } =
		kept.sheet && choices.sheet ? fromSheet(kept.sheet, choices.sheet, { sites, placements, currency: choices.currency }) : { source: kept, asks: undefined };
	const placed = choices.where && sites.length > 0 ? settle(source, choices.where, { sites, placements }) : undefined;
	const [given, named] = await Promise.all([
		db.prepare("SELECT name, seq FROM sqlite_sequence").all<{ name: string; seq: number }>(),
		db
			.prepare("SELECT * FROM sponsors WHERE name IN (SELECT value FROM json_each(?))")
			.bind(JSON.stringify(source.sponsors.map((each) => each.name.trim())))
			.all<Sponsor>(),
	]);
	const highest = Object.fromEntries(given.results.map(({ name, seq }) => [name, seq]));
	const its = plan(placed?.source ?? source, choices, { sites, placements, sponsors: named.results }, highest, now);
	return {
		plan: { ...its, asks: { ...its.asks, ...(asks && { sheet: asks }), ...(placed && { places: placed.asks }) } },
		sheet: kept.sheet,
		sites,
		placements,
	};
}

/** What the screen shows. */
export async function importing(db: D1Database, now: number): Promise<Importing> {
	const one = await waitingOne(db);
	const { results } = await db.prepare("SELECT id, origin, made, done, undone FROM imports WHERE done > 0 ORDER BY id DESC LIMIT ?").bind(LATEST).all<Stored>();
	return {
		waiting: one ? { id: one.id, origin: one.origin, choices: JSON.parse(one.choices) as Choices, ...(await planned(db, one, now)) } : undefined,
		finished: results.map(({ made, ...rest }) => ({ ...rest, made: JSON.parse(made) as Kept })),
	};
}

const GONE = "That file was imported or put away already.";

/** What the form says about a spreadsheet, over what was said before. */
function chosenFor(old: SheetChoices, values: Values): SheetChoices {
	const said = (name: string, or = "") => (typeof values[name] === "string" ? (values[name] as string).trim() : or);
	const columns: SheetChoices["columns"] = {};
	for (const field of FIELD_NAMES) if (/^\d{1,2}$/.test(said(`column:${field}`))) columns[field] = Number(said(`column:${field}`));
	// What the form didn't ask stays as it was.
	const [order, year, days, voice] = (["order", "year", "days", "voice"] as const).map((name) => said(name, old[name]));
	if (year !== "" && !/^20\d\d$/.test(year)) throw new Problem("Write the year as four numbers, such as 2027.");
	if (days !== "" && !(/^\d{1,3}$/.test(days) && Number(days) > 0)) throw new Problem("Write how many days a booking runs as a number, such as 7.");
	if (!/^\d{1,3}$/.test(voice) || Number(voice) > 100) throw new Problem("Write the share of voice as a number from 0 to 100.");
	const places = { ...old.places };
	for (const name of Object.keys(values)) if (name.startsWith("place:")) places[name.slice(6)] = said(name);
	return { columns, order: order === "day" || order === "month" ? order : "", year, days, voice, places };
}

/** What the form says about placements, over what was said before. */
function chosenPlaces(old: PlaceChoices, values: Values): PlaceChoices {
	const places = { ...old.places };
	for (const [name, value] of Object.entries(values)) if (name.startsWith("place:") && typeof value === "string") places[name.slice(6)] = value;
	const site = Number(values.site ?? old.site);
	// On another site, what was found or chosen on the first one means nothing.
	return site === old.site ? { site, places } : { site, places: {} };
}

/** The spreadsheet to fill in, with this server's own placements in it. */
export async function exampleFile(db: D1Database, now: number): Promise<string> {
	const { sites, placements } = await load(db, { now });
	const names = placements.filter((one) => one.enabled && placements.filter((other) => other.name === one.name).length === 1).map((one) => one.name);
	const rows = example(names, todayIn({ sites }, now).any);
	// The mark at the start tells Excel that the file is UTF-8.
	return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Save what the file doesn't say, so that what it becomes is shown again. */
export async function chooseFor(db: D1Database, id: number, values: Values): Promise<void> {
	const said = (name: string) => (typeof values[name] === "string" ? values[name].trim() : "");
	const one = await waitingOne(db, id);
	if (!one) throw new Problem(GONE);
	const old = JSON.parse(one.choices) as Choices;
	// The days in a spreadsheet are days, and need no time zone.
	const choices = {
		...old,
		...(old.sheet && { sheet: chosenFor(old.sheet, values) }),
		...(old.where && { where: chosenPlaces(old.where, values) }),
		...("time_zone" in values && { time_zone: said("time_zone") }),
	};
	if (!isTimeZone(choices.time_zone)) throw new Problem("That time zone isn’t known. Use one such as America/New_York.");
	if ("currency" in values) choices.currency = said("currency").toUpperCase();
	if (toUnits("1", choices.currency) === null) throw new Problem("Write the currency as its three letters, such as USD.");
	if ("pictures" in values) choices.pictures = said("pictures");
	if (choices.pictures !== "" && !(/^https?:\/\//i.test(choices.pictures) && URL.canParse(choices.pictures)))
		throw new Problem("Write the address of Revive’s pictures in full, such as https://ads.example.com/www/images.");
	await db.prepare("UPDATE imports SET choices = ? WHERE id = ? AND done = 0").bind(JSON.stringify(choices), id).run();
}

/** Forget a file that waits. */
export async function putAway(db: D1Database, id: number): Promise<void> {
	await ready(db);
	await db.prepare("DELETE FROM imports WHERE id = ? AND done = 0").bind(id).run();
}

/** Forget the files nobody imported. They can hold people's names and addresses. */
export async function tidyImports(db: D1Database, now: number): Promise<void> {
	await ready(db);
	await db
		.prepare("DELETE FROM imports WHERE done = 0 AND at < ?")
		.bind(now - WEEK)
		.run();
}

/** Import what was shown: all of it, or nothing. */
export async function importNow(db: D1Database, id: number, actor: Actor, now: number): Promise<number> {
	const one = await waitingOne(db, id);
	if (!one) throw new Problem(GONE);
	const { rows, left, pictures, asks } = (await planned(db, one, now)).plan;
	if (asks.sheet?.order || asks.sheet?.year) throw new Problem("Say first how the days in the file are read.");
	const many = MADE.reduce((sum, table) => sum + rows[table].length, 0);
	if (many === 0) throw new Problem("Nothing in that file can be imported.");
	const made: Kept = {
		...(Object.fromEntries(MADE.map((table) => [table, rows[table].map((row) => row.id)])) as Record<Made, number[]>),
		left,
		pictures,
		fetched: [],
	};
	const log = MADE.flatMap((table) =>
		rows[table].map((row) => ({
			at: now,
			actor: actor.name,
			via: actor.via,
			record: ONE[table],
			record_id: row.id,
			what: `Imported from ${originOf(one.origin)}`,
		})),
	);
	const steps = [
		// Pressed twice, the second finds it done, and this breaks its whole batch.
		db
			.prepare("UPDATE imports SET done = CASE done WHEN 0 THEN ? END, made = ?, source = '', actor = ? WHERE id = ?")
			.bind(now, JSON.stringify(made), actor.name, id),
		...(await Promise.all(MADE.map((table) => inserts(db, table, rows[table])))).flat(),
		...(await inserts(db, "changes", log)),
	];
	try {
		await db.batch(steps);
	} catch (error) {
		// Its numbers or names were taken since, or it was pressed twice.
		if (/UNIQUE|NOT NULL/.test(String(error)))
			throw new Problem("Something else was saved at the same moment, so nothing was imported. Look at the list again.");
		throw error;
	}
	return many;
}

async function finishedOne(db: D1Database, id: number): Promise<Kept> {
	await ready(db);
	const one = await db.prepare("SELECT made FROM imports WHERE id = ? AND done > 0 AND undone = 0").bind(id).first<Stored>();
	if (!one) throw new Problem("That import was undone already.");
	return JSON.parse(one.made) as Kept;
}

/** How many addresses are opened for one picture. */
const MOST_STEPS = 5;

/** A picture from another server, or why there is none. Its address is only words in a file, so each one that is opened has to be on the public web. */
async function fetched(url: string, server: string, get: typeof fetch): Promise<Picture | string> {
	try {
		const signal = AbortSignal.timeout(TIME_LIMIT);
		let [opened, step] = [url, 0];
		let response: Response;
		for (;;) {
			if (!isPublic(opened, server)) return "Its address isn’t one on the public web.";
			response = await get(opened, { headers: { Accept: "image/*" }, redirect: "manual", signal });
			const next = response.headers.get("Location");
			if (response.status < 300 || response.status >= 400 || !next) break;
			await response.body?.cancel().catch(() => {});
			if (++step >= MOST_STEPS || !URL.canParse(next, opened)) return "Its server sends this on too often.";
			opened = new URL(next, opened).href;
		}
		if (!response.ok || !response.body) return `Its server answered with an error (${response.status}).`;
		const parts: Uint8Array[] = [];
		let size = 0;
		// Read as it comes, so that a file without an end is cut off.
		for (const reader = response.body.getReader(); ; ) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > MOST_PICTURE) {
				await reader.cancel();
				return `It is over ${MOST_PICTURE / 1_000_000} MB.`;
			}
			parts.push(value);
		}
		const data = new Uint8Array(size);
		let at = 0;
		for (const part of parts) {
			data.set(part, at);
			at += part.length;
		}
		const picture = readPicture(data);
		if (!picture) return "It isn’t a PNG, JPEG, GIF or WebP.";
		return Math.max(picture.width, picture.height) > MOST_SIDE ? `It is over ${MOST_SIDE.toLocaleString("en-US")} pixels wide or high.` : picture;
	} catch {
		return "Its server didn’t answer in time.";
	}
}

/** Copy some of an import's pictures from the old server, and say how many are left. */
export async function fetchPictures(
	db: D1Database,
	shelf: Shelf,
	id: number,
	server: string,
	actor: Actor,
	now: number,
	get: typeof fetch = fetch,
): Promise<number> {
	const made = await finishedOne(db, id);
	const urls = [...new Set(made.pictures.map((one) => one.url))].slice(0, AT_ONCE);
	if (urls.length === 0) return 0;
	const { results: ads } = await db
		.prepare("SELECT id, name, alt FROM creatives WHERE id IN (SELECT value FROM json_each(?))")
		.bind(JSON.stringify(made.pictures.map((one) => one.creative)))
		.all<{ id: number; name: string; alt: string }>();
	const found = await Promise.all(urls.map((url) => fetched(url, server, get)));
	const steps: D1PreparedStatement[] = [];
	for (const [at, url] of urls.entries()) {
		const its = made.pictures.filter((one) => one.url === url && ads.some((ad) => ad.id === one.creative));
		const picture = found[at];
		if (its.length === 0) continue;
		if (typeof picture === "string") {
			for (const one of its)
				made.left.push({
					what: `The picture of creative #${one.creative} ${ads.find((ad) => ad.id === one.creative)?.name ?? ""}`.trim(),
					why: `${picture} Upload it here yourself: ${url}`,
				});
			continue;
		}
		const name = (new URL(url).pathname.split("/").at(-1) ?? "").replace(/\.\w+$/, "").slice(0, 80) || `import-${id}`;
		const key = await addToLibrary(shelf, picture, { name, alt: ads.find((ad) => ad.id === its[0].creative)?.alt ?? "" }, now);
		made.fetched.push(key);
		for (const one of its) {
			// One that was chosen by hand in the meantime stays.
			steps.push(
				one.name === "img"
					? db
							.prepare("UPDATE creatives SET img = ?, img_width = ?, img_height = ? WHERE id = ? AND img = ''")
							.bind(key, picture.width, picture.height, one.creative)
					: db.prepare("UPDATE creatives SET icon = ? WHERE id = ? AND icon = ''").bind(key, one.creative),
				db
					.prepare(
						"INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'creative', ?, 'Picture copied from the old server' WHERE changes() > 0",
					)
					.bind(now, actor.name, actor.via, one.creative),
			);
		}
	}
	made.pictures = made.pictures.filter((one) => !urls.includes(one.url));
	await db.batch([...steps, db.prepare("UPDATE imports SET made = ? WHERE id = ? AND undone = 0").bind(JSON.stringify(made), id)]);
	return new Set(made.pictures.map((one) => one.url)).size;
}

const ITS = (table: Made): string => `id IN (SELECT value FROM json_each(?1, '$.${table}'))`;

const MOST_SAID = 5;

/** What of an import is used by something it didn't make, or was counted, in words. */
async function holding(db: D1Database, ids: string): Promise<string[]> {
	const not = (table: Made, column = "id") => `${column} NOT IN (SELECT value FROM json_each(?1, '$.${table}'))`;
	const its = (table: Made, column: string) => `${column} IN (SELECT value FROM json_each(?1, '$.${table}'))`;
	// One by one, because D1 joins five queries at most.
	const found = await db.batch<{ said: string }>(
		[
			`'flight #' || flight_id || ' was counted' FROM totals WHERE ${its("flights", "flight_id")}`,
			`'order #' || order_id || ' has a payment' FROM payments WHERE ${its("orders", "order_id")}`,
			`'sponsor #' || sponsor_id || ' was given credit' FROM credits WHERE ${its("sponsors", "sponsor_id")} OR ${its("orders", "order_id")}`,
			`'order #' || order_id || ' has an invoice' FROM invoices WHERE ${its("orders", "order_id")}`,
			`'placement #' || record_id || ' has someone who gets a share' FROM shares WHERE record = 'placement' AND ${its("placements", "record_id")}`,
			`'order #' || order_id || ' was accepted by its sponsor' FROM agreements WHERE ${its("orders", "order_id")}`,
			`'order #' || order_id || ' has a mention' FROM mentions WHERE ${its("orders", "order_id")}`,
			`'flight #' || id || ' uses its order, placement or creative' FROM flights WHERE ${not("flights")} AND (${its("orders", "order_id")} OR ${its("placements", "placement_id")} OR ${its("creatives", "creative_id")})`,
			`'order #' || id || ' is its sponsor’s' FROM orders WHERE ${not("orders")} AND ${its("sponsors", "sponsor_id")}`,
			`'creative #' || id || ' is its sponsor’s' FROM creatives WHERE ${not("creatives")} AND ${its("sponsors", "sponsor_id")}`,
			`'placement #' || id || ' is on its site' FROM placements WHERE ${not("placements")} AND ${its("sites", "site_id")}`,
		].map((one) => db.prepare(`SELECT DISTINCT ${one.replace(" FROM ", " AS said FROM ")} LIMIT ${MOST_SAID}`).bind(ids)),
	);
	return found.flatMap(({ results }) => results.map((one) => one.said)).slice(0, MOST_SAID);
}

/** Take an import back: every record it made, changed since or not, or none of them when something else needs one. */
export async function undoImport(db: D1Database, { library, bucket }: Shelf, id: number, actor: Actor, now: number): Promise<number> {
	const made = await finishedOne(db, id);
	const ids = JSON.stringify(Object.fromEntries(MADE.map((table) => [table, made[table]])));
	const backwards = [...MADE].reverse();
	const steps = backwards.flatMap((table) => [
		db
			.prepare(
				`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?2, ?3, ?4, ?5, id, 'Deleted: its import was undone' FROM ${table} WHERE ${ITS(table)} ORDER BY id`,
			)
			.bind(ids, now, actor.name, actor.via, ONE[table]),
		db.prepare(`DELETE FROM ${table} WHERE ${ITS(table)} AND NOT ${inUse(table)}`).bind(ids),
	]);
	const results = await db
		.batch([
			...steps,
			...["letters", "order_changes", "ad_answers", "ad_notes", "order_links", "proposals", "agreement_asks"].map((table) =>
				db.prepare(`DELETE FROM ${table} WHERE order_id IN (SELECT value FROM json_each(?1, '$.orders'))`).bind(ids),
			),
			db.prepare("DELETE FROM account_sponsors WHERE sponsor_id IN (SELECT value FROM json_each(?1, '$.sponsors'))").bind(ids),
			// With anything left, this breaks, and all of it stays.
			db
				.prepare(
					`UPDATE imports SET undone = CASE WHEN undone > 0 OR ${MADE.map((table) => `EXISTS (SELECT 1 FROM ${table} WHERE ${ITS(table)})`).join(" OR ")} THEN NULL ELSE ?2 END WHERE id = ?3`,
				)
				.bind(ids, now, id),
		])
		.catch(async (error) => {
			if (!String(error).includes("NOT NULL")) throw error;
			const why = await holding(db, ids);
			throw new Problem(
				`This import can’t be undone, because something of it is in use${why.length > 0 ? `: ${why.join(", ")}` : ""}. Archive what you don’t need instead.`,
			);
		});
	// Its pictures go too, but for the ones used elsewhere since.
	if (made.fetched.length > 0) {
		const { results: free } = await db
			.prepare(
				`SELECT value AS key FROM json_each(?) WHERE value NOT IN (SELECT img FROM creatives UNION SELECT icon FROM creatives UNION SELECT dark FROM creatives UNION SELECT logo FROM sites UNION SELECT share_image FROM sites)
				AND NOT EXISTS (SELECT 1 FROM creatives c WHERE ${HOLDS_KEY("c", "json_each.value")})`,
			)
			.bind(JSON.stringify(made.fetched))
			.all<{ key: string }>();
		const keys = free.map((one) => one.key);
		await library.prepare("DELETE FROM media WHERE storage_key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(keys)).run();
		if (keys.length > 0) await bucket.delete(keys);
	}
	return backwards.reduce((sum, _table, at) => sum + results[at * 2 + 1].meta.changes, 0);
}
