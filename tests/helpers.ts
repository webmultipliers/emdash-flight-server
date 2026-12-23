/** What the tests of records and tools share. */

import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import type { Fields } from "../src/flight/creative.ts";
import { decide } from "../src/flight/decide.ts";
import { load, save, standing, type Table, type Values } from "../src/flight/store.ts";

export const NOW = Date.parse("2027-01-10T17:00:00Z") / 1000;
/** What a placement answers, whichever of its shapes. */
interface Shown {
	keep: boolean;
	token?: string;
	format?: string;
	fields?: Fields;
}

export const ACTOR = { name: "test@example.com", via: "screen" } as const;

/** The part of D1 that Flight uses, over a SQLite database in memory. */
export function d1(sqlite: DatabaseSync): D1Database {
	const prepare = (text: string, values: SQLInputValue[] = []) => {
		const run = () => {
			const before = sqlite.prepare("SELECT total_changes() AS n").get() as { n: number };
			const results = sqlite.prepare(text).all(...values);
			const after = sqlite.prepare("SELECT total_changes() AS n, last_insert_rowid() AS id").get() as { n: number; id: number };
			return { results, meta: { changes: after.n - before.n, last_row_id: after.id } };
		};
		return {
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

export const add = (db: D1Database, table: Table, values: Values, id: number | null = null) => save(db, table, id, values, ACTOR, NOW);

/** A site, a placement, a sponsor, its creative and its order, and one flight. */
export async function setUp() {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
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
	const shows = async () =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW))?.placements[0] as Shown | undefined;
	const state = async () => {
		const all = await load(db);
		return standing(all.flights.find((one) => one.id === flight)!, all, NOW);
	};
	return {
		sqlite,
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
