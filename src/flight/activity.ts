/** What was changed here lately, by whom, on any record: the change logs of all of them as one list. */

import { idsIn, load, type Ids, isListed } from "./load.ts";
import { tableOf, visible } from "./notes.ts";
import { ready } from "./schema.ts";
import type { Change, Records } from "./store.ts";

export interface Line extends Change {
	id: number;
	record: string;
	record_id: number;
}

/** What is asked for, as the screen's form says it. */
export interface Looking {
	who: string;
	/** The kind of record, as a page of the admin, or empty for all. */
	kind: string;
	/** Only what is older than this line. 0 for the newest. */
	before: number;
}

export interface Activity {
	lines: Line[];
	/** Where the next page starts, or 0 at the end. */
	older: number;
	/** Whoever changed something. */
	people: string[];
	asked: Looking;
}

const PAGE = 50;
/** How far back one look reads, so that a rare kind of record doesn't read the whole log. */
const REACH = 2000;

export const readLooking = (given: Record<string, string>): Looking => ({ who: given.who ?? "", kind: given.kind ?? "", before: idsIn(given.before)[0] ?? 0 });

/** Everyone in the log. Each name is found with one step in the index, however long the log is. */
const PEOPLE = `WITH RECURSIVE each(name) AS (SELECT MIN(actor) FROM changes UNION ALL SELECT (SELECT MIN(actor) FROM changes WHERE actor > name) FROM each WHERE name IS NOT NULL)
	SELECT name FROM each WHERE name IS NOT NULL LIMIT 200`;

/** One page of it. What isn't about a record, such as who has which job, is for administrators. Someone with some sites gets what is on records they can open. */
export async function activity(db: D1Database, asked: Looking, { sites, all }: { sites?: number[]; all: boolean }): Promise<Activity> {
	await ready(db);
	const { who, kind, before } = asked;
	const [{ results: read }, { results: names }] = (await db.batch([
		db
			.prepare(
				`SELECT id, at, actor, via, record, record_id, what FROM changes WHERE ${who ? "actor = ?1" : "?1 = ''"} AND (?2 = 0 OR id < ?2) ORDER BY id DESC LIMIT ${REACH}`,
			)
			.bind(who, before),
		db.prepare(PEOPLE),
	])) as [D1Result<Line>, D1Result<{ name: string }>];
	const some = read.filter((one) => (all || tableOf(one.record)) && (kind === "" || (tableOf(one.record) ?? "server") === kind));
	const theirs = sites ? some.filter(await visible(db, some, sites)) : some;
	const lines = theirs.slice(0, PAGE);
	const older = theirs.length > PAGE ? (lines.at(-1)?.id ?? 0) : read.length === REACH ? (read.at(-1)?.id ?? 0) : 0;
	return {
		lines,
		older,
		asked,
		people: !all ? [...new Set([...theirs.map((one) => one.actor), ...(who ? [who] : [])])].sort() : names.map((one) => one.name),
	};
}

/** The records that some lines are about, for their names. */
export async function namedIn(db: D1Database, some: { record: string; record_id: number }[], now: number, sites?: number[]): Promise<Records> {
	const ids: Ids = {};
	for (const one of some) {
		const table = tableOf(one.record);
		if (table && isListed(table)) ids[table] = [...new Set([...(ids[table] ?? []), one.record_id])];
	}
	return load(db, { now, sites, ids });
}
