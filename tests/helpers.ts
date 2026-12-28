/** What the tests of records and tools share. */

import assert from "node:assert/strict";
import type { Today } from "../src/flight/today.ts";
import { LEFT } from "../src/flight/days.ts";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { type Ad, type Fields, LIMITS } from "../src/flight/creative.ts";
import { ANSWERS, MOST_CAPTIONS, MOST_COUPON, MOST_SPOKEN } from "../src/flight/limits.ts";
import { decide } from "../src/flight/decide.ts";
import { exampleOf, formatOf } from "../src/flight/formats.ts";
import { load, type Want } from "../src/flight/load.ts";
import { ready } from "../src/flight/schema.ts";
import { type Records, save, standing, type Table, type Values } from "../src/flight/store.ts";

export const NOW = Date.parse("2027-01-10T17:00:00Z") / 1000;
/** What a placement answers, whichever of its shapes. */
interface Shown {
	keep: boolean;
	token?: string;
	format?: string;
	fields?: Fields;
}

export const ACTOR = { name: "test@example.com", via: "screen" } as const;

/** Refuse what D1 refuses and SQLite takes: more than 100 values, or more than five queries joined by UNION. The rest of its limits are in workerd.test.ts. */
function limits(text: string, values: unknown[]): void {
	if (values.length > 100) throw new Error(`D1_ERROR: too many SQL variables, ${values.length}`);
	if (!/\b(UNION|EXCEPT|INTERSECT)\b/.test(text)) return;
	const joined = [0];
	for (const [word] of text.replace(/'[^']*'/g, "''").matchAll(/[()]|\b(?:UNION|EXCEPT|INTERSECT)\b/g)) {
		if (word === "(") joined.push(0);
		else if (word === ")") joined.pop();
		else if (++joined[joined.length - 1] > 4) throw new Error("D1_ERROR: too many terms in compound SELECT");
	}
}

/**
 * The part of D1 that Flight uses, over a SQLite database in memory.
 *
 * @param first Called with each statement before it runs. It can throw, as D1 can.
 */
export function d1(sqlite: DatabaseSync, first?: (text: string) => void): D1Database {
	const prepare = (text: string, values: SQLInputValue[] = []) => {
		const run = () => {
			limits(text, values);
			first?.(text);
			const before = sqlite.prepare("SELECT total_changes() AS n").get() as { n: number };
			const results = sqlite.prepare(text).all(...values);
			const after = sqlite.prepare("SELECT total_changes() AS n, last_insert_rowid() AS id").get() as { n: number; id: number };
			return { results, meta: { changes: after.n - before.n, last_row_id: after.id } };
		};
		return {
			text,
			bind: (...bound: SQLInputValue[]) => prepare(text, bound),
			now: run,
			run: async () => run(),
			all: async () => run(),
			first: async () => run().results[0] ?? null,
		};
	};
	return {
		prepare,
		batch: async (statements: { now: () => unknown }[]) => {
			sqlite.exec("BEGIN");
			try {
				const results = statements.map((one) => one.now());
				sqlite.exec("COMMIT");
				return results;
			} catch (error) {
				sqlite.exec("ROLLBACK");
				throw error;
			}
		},
	} as unknown as D1Database;
}

/**
 * Do something once for each thing it writes, with that write refused, and
 * check that then nothing of it was kept. It ends once it is done although a
 * write failed, or none is left to refuse: look then at whether all is there.
 */
export async function neverHalf(sqlite: DatabaseSync, act: (db: D1Database) => Promise<unknown>): Promise<number> {
	const tables = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map(
		(one) => one.name,
	);
	const kept = () => Object.fromEntries(tables.map((name) => [name, sqlite.prepare(`SELECT * FROM ${name}`).all()]));
	const before = kept();
	for (let at = 1; ; at++) {
		let left = at;
		const db = d1(sqlite, (text) => {
			if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(text) && --left === 0) throw new Error("D1_ERROR: refused by the test");
		});
		const refused = await act(db).then(
			() => undefined,
			(error) => String(error),
		);
		if (refused === undefined) return at - 1;
		assert.match(refused, /refused by the test/);
		assert.deepEqual(kept(), before, `write ${at} failed, and others stayed`);
	}
}

export const add = (db: D1Database, table: Table, values: Values, id: number | null = null) => save(db, table, id, values, ACTOR, NOW);

/** An email that is sold with a website, or on its own, and what is put in it. */
export const emailOf = (db: D1Database, site: number | string = "", values: Values = {}) =>
	add(db, "emails", { name: "Weekly", key: `weekly${site}`, sold_with: String(site), time_zone: "America/New_York", ...values });

/** A site, a placement, a sponsor, its creative and its order, and one flight. */
export async function setUp() {
	const sqlite = new DatabaseSync(":memory:");
	return { sqlite, ...(await fill(d1(sqlite))) };
}

/** The same in any database. */
export async function fill(db: D1Database) {
	const site = await add(db, "sites", { name: "Shop", key: "shop", domains: "shop.example, https://www.shop.example/", time_zone: "America/New_York" });
	const placement = await add(db, "placements", { site_id: String(site), name: "Top", key: "top", selector: "" });
	const sponsor = await add(db, "sponsors", { name: "Northwind", website: "https://northwind.example/" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Northwind",
		desc: "Managed hosting.",
		ctatext: "Try it",
		url: "https://northwind.example/",
	});
	const orderValues = {
		sponsor_id: String(sponsor),
		kind: "paid",
		status: "authorized",
		payment: "",
		starts: "2027-01-01",
		ends: "2027-01-31",
		amount: "1,250.50",
		currency: "usd",
	};
	const order = await add(db, "orders", orderValues);
	const flightValues = {
		order_id: String(order),
		creative_id: String(creative),
		placement_id: String(placement),
		tier: "paid",
		share: 1,
		starts: "2027-01-01",
		ends: "",
	};
	const flight = await add(db, "flights", flightValues);
	const shows = async (now = NOW, token?: string) =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, "https://shop.example", now))?.placements[0] as Shown | undefined;
	const state = async () => {
		const all = await everything(db);
		return standing(all.flights.find((one) => one.id === flight)!, all, NOW);
	};
	return {
		db,
		ids: { site, placement, sponsor, creative, order, flight },
		site,
		placement,
		sponsor,
		creative,
		order,
		orderValues,
		flight,
		flightValues,
		shows,
		state,
	};
}

/** Every record there is, which no screen reads at once. */
export async function everything(db: D1Database): Promise<Records> {
	await ready(db);
	const kinds = {
		sponsors: "sponsors",
		creatives: "creatives",
		orders: "orders",
		flights: "flights",
		mentions: "mentions",
		requests: "sponsor_requests",
		letters: "letters",
		prospects: "prospects",
	};
	const ids: Want["ids"] = {};
	for (const [kind, table] of Object.entries(kinds) as [keyof typeof kinds, string][]) {
		const { results } = await db.prepare(`SELECT id FROM ${table} ${kind === "letters" ? "WHERE status <> 'skipped'" : ""}`).all<{ id: number }>();
		ids[kind] = results.map((one) => one.id);
	}
	return load(db, { now: NOW, ids, refused: true });
}

/** The part of R2 that Flight uses, in memory. Each file says when it was put there, in seconds. */
export function r2() {
	const files = new Map<string, { data: Uint8Array; at: number }>();
	const bucket = {
		get: async (key: string, { range }: { range?: { offset?: number; length?: number; suffix?: number } } = {}) => {
			const file = files.get(key);
			const size = file?.data.byteLength ?? 0;
			if (file && range?.offset !== undefined && range.offset >= size) throw new Error("The requested range is not satisfiable");
			const from = range?.suffix === undefined ? (range?.offset ?? 0) : Math.max(0, size - range.suffix);
			return file
				? {
						body: file.data.slice(from, range?.length === undefined ? size : from + range.length),
						size: file.data.byteLength,
						arrayBuffer: async () => file.data.slice().buffer,
					}
				: null;
		},
		head: async (key: string) => (files.has(key) ? { key } : null),
		put: async (key: string, data: Uint8Array | ArrayBuffer) => void files.set(key, { data: new Uint8Array(data).slice(), at: NOW }),
		delete: async (keys: string | string[]) => [keys].flat().forEach((key) => files.delete(key)),
		// Two to a page, so that there is a next one.
		list: async ({ prefix, cursor = "" }: { prefix: string; cursor?: string }) => {
			const left = [...files].filter(([key]) => key.startsWith(prefix) && key > cursor).sort(([one], [other]) => (one < other ? -1 : 1));
			return {
				objects: left.slice(0, 2).map(([key, { at, data }]) => ({ key, size: data.byteLength, uploaded: new Date(at * 1000) })),
				truncated: left.length > 2,
				cursor: left[1]?.[0],
			};
		},
	} as unknown as R2Bucket;
	return { bucket, files };
}

/** EmDash's media library, and nobody who signs in. */
export function storage() {
	const sqlite = new DatabaseSync(":memory:");
	sqlite.exec(
		"CREATE TABLE media (id TEXT PRIMARY KEY, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size INTEGER, width INTEGER, height INTEGER, alt TEXT, caption TEXT, storage_key TEXT NOT NULL, content_hash TEXT, created_at TEXT, author_id TEXT, status TEXT NOT NULL DEFAULT 'ready'); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT)",
	);
	return { sqlite, library: d1(sqlite), ...r2() };
}

/** A card with everything as long as it can be. */
const LONG = {
	...{ title: "é".repeat(LIMITS.title), url: `https://example.com/${"a".repeat(180)}`, alt: "é".repeat(120) },
	...{ img: `${"A".repeat(26)}.png`, dark: `${"B".repeat(26)}.png` },
};
/** An ad of a kind with every word as long as it can be. */
export function longest(format: string): Ad {
	const ad = exampleOf(format);
	return {
		...ad,
		...Object.fromEntries(Object.keys(formatOf(format).words).map((name) => [name, "é".repeat(LIMITS[name as keyof typeof LIMITS])])),
		...{ url: `https://example.com/${"a".repeat(180)}`, alt: ad.alt && "é".repeat(120) },
		...(formatOf(format).days && { desc: LEFT + "é".repeat(LIMITS.desc - LEFT.length), counts_to: "2099-12-31", after: "é".repeat(LIMITS.desc) }),
		...(ad.answers && { answers: Array(ANSWERS.most).fill("é".repeat(ANSWERS.long)).join("\n") }),
		...(ad.captions && { captions: `00:01.000 --> 00:04.000\n${"é".repeat(MOST_CAPTIONS - 24)}` }),
		...(ad.spoken && { spoken: "é".repeat(MOST_SPOKEN) }),
		...(ad.coupon && { coupon: "é".repeat(MOST_COUPON) }),
		...(ad.cards && { cards: JSON.stringify(Array(5).fill(LONG)) }),
	};
}

/** The same day at every site. */
export const always = (day: string): Today => ({ any: day, site: () => day, placement: () => day, order: () => day });
