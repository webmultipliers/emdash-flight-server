/**
 * What old records need before this version can read them right, and what no
 * migration can fill in. Each is due after an update and after a restore, and
 * stays due until it is done, so one failed read doesn't end it.
 */

import { tieToChanges } from "./billing.ts";
import { weighAll } from "./html.ts";
import { hideCodes } from "./mail.ts";
import { ready } from "./schema.ts";

/** Each is safe to do again, on records that have it already. */
const REPAIRS: Record<string, (db: D1Database) => Promise<void>> = {
	// HTML ads from before 0.67.0 don't say what they need.
	needs: weighAll,
	// The codes of emails from before 0.99.1 are there as they came.
	codes: hideCodes,
	// Payments from before 0.72.0 don't say whether they were for a change.
	changes: tieToChanges,
	// What a mail service said before 0.99.3 can name the address of an email whose words are gone.
	errors: async (db) => void (await db.prepare("UPDATE letters SET error = '' WHERE address = '' AND text = '' AND error LIKE '%@%'").run()),
};

/** All of them are due. It goes in the batch of whatever brings old records. */
export const repairsDue = (db: D1Database): D1PreparedStatement =>
	db
		.prepare("INSERT INTO meta (key, value) VALUES ('repairs', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
		.bind(JSON.stringify(Object.keys(REPAIRS)));

/** Do the ones that are due. One that fails stops no other, and is tried again. */
export async function repair(db: D1Database): Promise<void> {
	await ready(db);
	const due = await db.prepare("SELECT value FROM meta WHERE key = 'repairs'").first<{ value: string }>();
	const wrong: unknown[] = [];
	for (const name of due ? (JSON.parse(due.value) as string[]) : []) {
		try {
			await REPAIRS[name]?.(db);
			await db
				.prepare("UPDATE meta SET value = (SELECT json_group_array(value) FROM json_each(meta.value) WHERE value <> ?) WHERE key = 'repairs'")
				.bind(name)
				.run();
		} catch (error) {
			console.error(`[flight] Old records weren't brought up to date (${name}):`, error);
			wrong.push(error);
		}
	}
	if (wrong.length > 0) throw wrong[0];
}
