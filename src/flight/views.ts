/**
 * Saved views: how someone left a list, under a name, for themselves or for
 * everyone who works here. A view holds what was searched, the tab, the site,
 * the sorting and the columns, never the records in it.
 */

import { isListed, type Listed } from "./load.ts";
import { ready } from "./schema.ts";
import { Problem } from "./store.ts";

/** A saved view, as a list offers it. */
export interface Saved {
	id: number;
	name: string;
	/** Whether everyone has it. */
	shared: boolean;
	/** Whether whoever looks can delete it. */
	yours: boolean;
	/** Where the list goes: what is searched, shown and sorted. */
	given: Record<string, string>;
	/** The columns that were turned on or off. */
	columns: Record<string, boolean>;
}

/** Who looks at a list, by EmDash's ID, and whether they run the server. */
export interface Looks {
	id: string;
	name: string;
	administrator: boolean;
	/** Whether what they save can be for everyone. Whoever only reads keeps it to themselves. */
	shares: boolean;
}

/** What a view remembers of a list's place. Not its page: another day, other records are on it. */
const KEEPS = ["search", "show", "sort", "site", "tag"];
const LONGEST = 200;
const MOST_NAME = 40;
/** How many views someone can have of one list. */
const MOST = 30;

const readGiven = (value: unknown): Record<string, string> =>
	Object.fromEntries(
		Object.entries((value ?? {}) as Record<string, unknown>)
			.filter((one): one is [string, string] => KEEPS.includes(one[0]) && typeof one[1] === "string" && one[1] !== "")
			.map(([name, said]) => [name, said.slice(0, LONGEST)]),
	);
const readColumns = (value: unknown): Record<string, boolean> =>
	Object.fromEntries(
		Object.entries((value ?? {}) as Record<string, unknown>)
			.filter((one): one is [string, boolean] => typeof one[1] === "boolean" && one[0].length <= MOST_NAME * 2)
			.slice(0, 60),
	);

/** The views of a list that someone has: their own, then everyone's, by name. */
export async function viewsFor(db: D1Database, list: Listed, who: Looks): Promise<Saved[]> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT id, name, person, given, columns FROM views WHERE list = ?1 AND person IN ('', ?2) ORDER BY person = '', name COLLATE NOCASE")
		.bind(list, who.id)
		.all<{ id: number; name: string; person: string; given: string; columns: string }>();
	return results.map((one) => ({
		...{ id: one.id, name: one.name, shared: one.person === "", yours: one.person !== "" || who.administrator },
		given: readGiven(JSON.parse(one.given)),
		columns: readColumns(JSON.parse(one.columns)),
	}));
}

/** Save how a list is now. Under a name that is there already, it takes that one's place. */
export async function saveView(
	db: D1Database,
	who: Looks,
	asked: Record<string, unknown>,
	now: number,
): Promise<{ list: Listed; given: Record<string, string> }> {
	await ready(db);
	const list = String(asked.list);
	const name = String(asked.name ?? "").trim();
	if (!isListed(list)) throw new Problem("That list is gone.");
	if (name === "") throw new Problem("Give the view a name.");
	if ([...name].length > MOST_NAME) throw new Problem(`A view’s name has ${MOST_NAME} characters at most.`);
	if (asked.shared === true && !who.shares) throw new Problem("Your job here lets you save views for yourself only.");
	const person = asked.shared === true ? "" : who.id;
	const [given, columns] = [readGiven(asked.given), readColumns(asked.columns)];
	const same = "list = ?1 AND person = ?2 AND name = ?3 COLLATE NOCASE";
	const there = await db.prepare(`SELECT made_by FROM views WHERE ${same}`).bind(list, person, name).first<{ made_by: string }>();
	// What a colleague made for everyone isn't replaced by accident.
	if (there && person === "" && !who.administrator && there.made_by !== who.name)
		throw new Problem(`${there.made_by} saved a view with that name for everyone. Choose another name.`);
	const [, added] = await db.batch([
		db.prepare(`DELETE FROM views WHERE ${same}`).bind(list, person, name),
		db
			.prepare(
				`INSERT INTO views (list, name, person, made_by, given, columns, at) SELECT ?1, ?3, ?2, ?4, ?5, ?6, ?7 WHERE (SELECT COUNT(*) FROM views WHERE list = ?1 AND person = ?2) < ${MOST}`,
			)
			.bind(list, person, name, who.name, JSON.stringify(given), JSON.stringify(columns), now),
	]);
	if (added.meta.changes === 0) throw new Problem(`This list has ${MOST} saved views already. Delete one first.`);
	return { list, given };
}

/** Delete a view: one's own, and everyone's as an administrator. */
export async function dropView(db: D1Database, who: Looks, id: number): Promise<Listed> {
	await ready(db);
	const gone = await db
		.prepare("DELETE FROM views WHERE id = ?1 AND (person = ?2 OR (person = '' AND ?3 = 1)) RETURNING list")
		.bind(id, who.id, Number(who.administrator))
		.first<{ list: Listed }>();
	if (!gone) throw new Problem("That view is gone, or only an administrator can delete it.");
	return gone.list;
}
