/**
 * The Flight database: every sponsorship record, used tokens, daily totals and
 * the change log. It is a D1 database of its own (binding FLIGHT_DB), apart
 * from EmDash's.
 *
 * Migrations only add. A step already released is never edited, so the
 * previous version still runs after a rollback, and each step is safe to run
 * twice because two Workers can start at the same moment.
 */

import { TRIAL } from "./trial.ts";

export const MIGRATIONS: string[][] = [
	[
		`CREATE TABLE IF NOT EXISTS sites (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			key TEXT NOT NULL UNIQUE,
			name TEXT NOT NULL,
			domains TEXT NOT NULL,
			time_zone TEXT NOT NULL,
			label TEXT NOT NULL DEFAULT 'Sponsored',
			enabled INTEGER NOT NULL DEFAULT 1
		)`,
		`CREATE TABLE IF NOT EXISTS placements (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			key TEXT NOT NULL,
			name TEXT NOT NULL,
			selector TEXT NOT NULL DEFAULT '',
			position TEXT NOT NULL DEFAULT '',
			enabled INTEGER NOT NULL DEFAULT 1,
			UNIQUE (site_id, key)
		)`,
		`CREATE TABLE IF NOT EXISTS sponsors (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL UNIQUE COLLATE NOCASE
		)`,
		`CREATE TABLE IF NOT EXISTS creatives (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sponsor_id INTEGER NOT NULL REFERENCES sponsors(id),
			format TEXT NOT NULL,
			sponsored TEXT NOT NULL,
			desc TEXT NOT NULL,
			ctatext TEXT NOT NULL,
			url TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS orders (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sponsor_id INTEGER NOT NULL REFERENCES sponsors(id),
			kind TEXT NOT NULL,
			status TEXT NOT NULL,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS flights (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL REFERENCES orders(id),
			creative_id INTEGER NOT NULL REFERENCES creatives(id),
			placement_id INTEGER NOT NULL REFERENCES placements(id),
			tier TEXT NOT NULL,
			share INTEGER NOT NULL DEFAULT 1,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS flights_placement ON flights (placement_id)`,
		`CREATE INDEX IF NOT EXISTS flights_order ON flights (order_id)`,
		// One row for each day, placement and flight.
		`CREATE TABLE IF NOT EXISTS totals (
			day TEXT NOT NULL,
			placement_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			site_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, placement_id, flight_id)
		) WITHOUT ROWID`,
		`CREATE INDEX IF NOT EXISTS totals_flight ON totals (flight_id)`,
		`CREATE TABLE IF NOT EXISTS refused (
			day TEXT NOT NULL,
			site_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			reason TEXT NOT NULL,
			refused INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, site_id, flight_id, reason)
		) WITHOUT ROWID`,
		// A token's hash and what it has counted. Nothing about the reader.
		`CREATE TABLE IF NOT EXISTS used_tokens (
			hash TEXT PRIMARY KEY,
			issued INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0
		) WITHOUT ROWID`,
		`CREATE INDEX IF NOT EXISTS used_tokens_issued ON used_tokens (issued)`,
		`CREATE TABLE IF NOT EXISTS changes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			at INTEGER NOT NULL,
			actor TEXT NOT NULL,
			via TEXT NOT NULL,
			record TEXT NOT NULL,
			record_id INTEGER NOT NULL,
			what TEXT NOT NULL
		)`,
	],
	TRIAL,
];

/** What a started Worker keeps: the token secret, once the tables are there. */
const started = new WeakMap<D1Database, Promise<string>>();

/**
 * Bring the database up to date and return the secret tokens are signed with.
 * Costs one read when a Worker starts, and nothing after.
 */
export function ready(db: D1Database): Promise<string> {
	let running = started.get(db);
	if (!running) {
		running = start(db).catch((error) => {
			started.delete(db);
			throw error;
		});
		started.set(db, running);
	}
	return running;
}

async function start(db: D1Database): Promise<string> {
	await db.prepare("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
	const meta = await readMeta(db);
	const version = Number(meta.version ?? 0);
	if (version >= MIGRATIONS.length && meta.secret) return meta.secret;

	const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
	await db.batch([
		...MIGRATIONS.slice(version).flat().map((sql) => db.prepare(sql)),
		// The first Worker to get here sets the secret; every other one reads it.
		db.prepare("INSERT INTO meta (key, value) VALUES ('secret', ?) ON CONFLICT DO NOTHING").bind(secret),
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT (key) DO UPDATE SET value = MAX(CAST(value AS INTEGER), CAST(excluded.value AS INTEGER))")
			.bind(String(MIGRATIONS.length)),
	]);
	const made = (await readMeta(db)).secret;
	if (!made) throw new Error("The Flight database has no token secret.");
	return made;
}

async function readMeta(db: D1Database): Promise<Record<string, string>> {
	const { results } = await db.prepare("SELECT key, value FROM meta").all<{ key: string; value: string }>();
	return Object.fromEntries(results.map((row) => [row.key, row.value]));
}
