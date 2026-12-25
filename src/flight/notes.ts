/**
 * Notes that the people here write on a record, for each other. One can name a
 * colleague: they get an email that something waits, without its words, and
 * find it on their Overview until someone presses Done.
 */

import { alerting } from "./alerts.ts";
import type { Listed } from "./load.ts";
import { ready } from "./schema.ts";
import { within } from "./scope.ts";
import { type Someone, people } from "./staff.ts";
import { type Actor, isTable, ONE, Problem, type Table } from "./store.ts";

/** What can have notes: whatever has a screen of its own. */
export type Noted = Table | "requests";
export const isNoted = (table: unknown): table is Noted => typeof table === "string" && (table === "requests" || isTable(table));
export const recordOf = (table: Noted): string => (table === "requests" ? "request" : ONE[table]);
const TABLE = (table: Noted): string => (table === "requests" ? "sponsor_requests" : table);
const KINDS = [...(Object.keys(ONE) as Table[]), "requests" as const];
export const tableOf = (record: string): Noted | undefined => KINDS.find((one) => recordOf(one) === record);

export interface Note {
	id: number;
	at: number;
	actor: string;
	record: string;
	record_id: number;
	text: string;
	/** Who it is for, by EmDash's ID, and by the address they had then. Empty for nobody in particular. */
	person: string;
	address: string;
	/** When someone said it is done. 0 while it waits, or for a note that is for nobody. */
	done: number;
}

const LONGEST = 1000;
/** The most a record's screen or the Overview shows. */
const MOST = 50;

/** The colleagues a note on a record can be for: whoever opens it. */
export async function readersOf(db: D1Database, users: D1Database, table: Noted, id: number): Promise<Someone[]> {
	const all = (await people(db, users)).filter((one) => one.administrator || one.job);
	const limited = all.filter((one) => !one.administrator && one.sites);
	if (limited.length === 0) return all;
	// People with the same sites are asked about once.
	const each = [...new Set(limited.map((one) => (one.sites ?? []).join(",")))];
	const found = await db.batch(each.map((sites) => db.prepare(`SELECT 1 WHERE ?1 IN (${within(table as Listed, sites.split(",").map(Number))})`).bind(id)));
	const sees = new Set(each.filter((_, at) => found[at].results.length > 0));
	return all.filter((one) => one.administrator || !one.sites || sees.has(one.sites.join(",")));
}

/** Write one, and tell whom it is for. */
export async function addNote(
	db: D1Database,
	users: D1Database,
	{ table, id, text: typed, person }: { table: Noted; id: number; text: unknown; person: unknown },
	actor: Actor & { id: string },
	now: number,
	server: string,
): Promise<string> {
	await ready(db);
	const text = String(typed ?? "").trim();
	if (text === "") throw new Problem("Write the note.");
	if ([...text].length > LONGEST) throw new Problem(`A note has up to ${LONGEST} characters.`);
	const named = String(person ?? "");
	const whom = named === "" ? undefined : (await readersOf(db, users, table, id)).find((one) => one.id === named);
	if (named !== "" && !whom) throw new Problem("That colleague can’t open this record. Choose someone else.");
	const what = `${recordOf(table)} #${id}`;
	const isOwn = whom?.id === actor.id;
	const [added] = await db.batch([
		db
			.prepare(
				`INSERT INTO notes (at, actor, record, record_id, text, person, address) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE EXISTS (SELECT 1 FROM ${TABLE(table)} WHERE id = ?4)`,
			)
			.bind(now, actor.name, recordOf(table), id, text, whom?.id ?? "", whom?.email ?? ""),
		...(whom && !isOwn
			? [
					alerting(
						db,
						{
							subject: `${actor.name} left you a note`,
							text: `It is on ${what}, and waits on your Overview until you press Done:\n${server}/_emdash/admin/plugins/flight/${table}?id=${id}`,
						},
						now,
						undefined,
						whom.id,
					),
				]
			: []),
	]);
	if (added.meta.changes === 0) throw new Problem("That is gone.");
	return whom && !isOwn ? `Kept, and ${whom.email} gets an email that it is there.` : "Kept.";
}

/** The notes on a record, the newest first. */
export async function notesOf(db: D1Database, table: Noted, id: number): Promise<Note[]> {
	await ready(db);
	return (await db.prepare(`SELECT * FROM notes WHERE record = ? AND record_id = ? ORDER BY id DESC LIMIT ${MOST}`).bind(recordOf(table), id).all<Note>())
		.results;
}

/** What waits for someone, the oldest first. What they can't open any more isn't said. */
export async function waitingFor(db: D1Database, person: string, sites?: number[]): Promise<Note[]> {
	await ready(db);
	const { results } = await db.prepare(`SELECT * FROM notes WHERE person = ? AND done = 0 ORDER BY id LIMIT ${MOST}`).bind(person).all<Note>();
	if (!sites || results.length === 0) return results;
	const seen = await visible(db, results, sites);
	return results.filter(seen);
}

/** Which of some lines about records someone with some sites can open. */
export async function visible(
	db: D1Database,
	some: { record: string; record_id: number }[],
	sites: number[],
): Promise<(one: { record: string; record_id: number }) => boolean> {
	const kinds = [...Map.groupBy(some, (one) => tableOf(one.record))].flatMap(([table, its]) =>
		table ? [{ table, ids: [...new Set(its.map((one) => one.record_id))] }] : [],
	);
	if (kinds.length === 0) return () => false;
	const found = await db.batch<{ id: number }>(
		kinds.map(({ table, ids }) =>
			db.prepare(`SELECT value AS id FROM json_each(?) WHERE value IN (${within(table as Listed, sites)})`).bind(JSON.stringify(ids)),
		),
	);
	const theirs = new Set(kinds.flatMap(({ table }, at) => found[at].results.map((one) => `${recordOf(table)} ${one.id}`)));
	return (one) => theirs.has(`${one.record} ${one.record_id}`);
}

/** Say that one is done, or delete it: for whom it is for, who wrote it, and administrators. */
export async function closeNote(
	db: D1Database,
	id: number,
	who: { id: string; name: string; administrator: boolean },
	now: number,
	drop: boolean,
): Promise<Note> {
	await ready(db);
	const its = "id = ?1 AND (?2 OR actor = ?3 OR (person <> '' AND person = ?4))";
	const { results } = await db
		.prepare(drop ? `DELETE FROM notes WHERE ${its} RETURNING *` : `UPDATE notes SET done = ?5 WHERE ${its} AND done = 0 RETURNING *`)
		.bind(id, Number(who.administrator), who.name, who.id, ...(drop ? [] : [now]))
		.all<Note>();
	if (results.length === 0) throw new Problem("That note is done already, or isn’t yours.");
	return results[0];
}

/** Notes on what isn't there any more. */
export async function tidyNotes(db: D1Database): Promise<void> {
	await ready(db);
	await db.batch(
		KINDS.map((table) => db.prepare(`DELETE FROM notes WHERE record = ? AND record_id NOT IN (SELECT id FROM ${TABLE(table)})`).bind(recordOf(table))),
	);
}
