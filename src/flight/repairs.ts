/**
 * What old records need before this version can read them right, and what no
 * migration can fill in. Each is due after an update and after a restore, and
 * stays due until it is done, so one failed read doesn't end it.
 */

import { tieToChanges } from "./billing.ts";
import { weighAll } from "./html.ts";
import { hideCodes } from "./mail.ts";
import { nameKey } from "./same.ts";
import { BY_AD, SUMMED } from "./sums.ts";
import { ready } from "./schema.ts";

/** Keep how each sponsor's name is compared, where that isn't so yet. */
async function keyNames(db: D1Database): Promise<void> {
	const { results } = await db.prepare("SELECT id, name, name_key FROM sponsors").all<{ id: number; name: string; name_key: string }>();
	const wrong = results.filter((one) => nameKey(one.name) !== one.name_key).map(({ id, name }) => ({ id, name, key: nameKey(name) }));
	if (wrong.length === 0) return;
	await db
		.prepare(
			"UPDATE sponsors SET name_key = its.key FROM (SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.name') AS name, json_extract(value, '$.key') AS key FROM json_each(?)) AS its WHERE sponsors.id = its.id AND sponsors.name = its.name",
		)
		.bind(JSON.stringify(wrong))
		.run();
}

/**
 * Give the placements in emails that a version before 0.107.0 kept on a website an email of their own, sold with that
 * website. Their keys stay, and so do the addresses in emails that were sent (MAILED in decide.ts).
 */
async function moveMail(db: D1Database): Promise<void> {
	const STAYED = "SELECT p.id FROM placements p JOIN sites s ON s.id = p.site_id WHERE p.position = 'email' AND s.channel = 'web'";
	const MOVED = "SELECT flight_id FROM totals WHERE site_id = (SELECT MAX(id) FROM sites WHERE key = ?1)";
	const { results } = await db
		.prepare(`SELECT DISTINCT s.id, s.key FROM sites s JOIN placements p ON p.site_id = s.id WHERE p.id IN (${STAYED})`)
		.all<{ id: number; key: string }>();
	const keys = new Set((await db.prepare("SELECT key FROM sites").all<{ key: string }>()).results.map((one) => one.key));
	for (const { id, key } of results) {
		const start = `${key.slice(0, 32)}-email`;
		let name = start;
		for (let at = 2; keys.has(name); at++) name = `${start}-${at}`;
		keys.add(name);
		const its = "(SELECT MAX(id) FROM sites WHERE key = ?2)";
		await db.batch([
			db
				.prepare(
					`INSERT INTO sites (key, name, domains, pages, time_zone, label, enabled, utm, language, stops, channel, sold_with, holds, tries)
					SELECT ?2, name || ' email', '[]', '[]', time_zone, label, enabled, utm, language, stops, 'email', id, 0, 0 FROM sites WHERE id = ?1`,
				)
				.bind(id, name),
			db.prepare(`UPDATE totals SET site_id = ${its} WHERE site_id = ?1 AND placement_id IN (${STAYED} AND p.site_id = ?1)`).bind(id, name),
			db.prepare(`UPDATE placements SET site_id = ${its} WHERE site_id = ?1 AND position = 'email'`).bind(id, name),
			// What was added up of the days that are over goes by the site too.
			db.prepare(`DELETE FROM sums WHERE flight_id IN (${MOVED})`).bind(name),
			db
				.prepare(
					`INSERT INTO sums (flight_id, creative_id, site_id, served, seen, clicks)
					SELECT flight_id, creative_id, site_id, SUM(served), SUM(seen), SUM(clicks) FROM ${BY_AD} WHERE flight_id IN (${MOVED}) AND day <= ${SUMMED} GROUP BY flight_id, creative_id, site_id`,
				)
				.bind(name),
		]);
	}
}

/** Each is safe to do again, on records that have it already. */
const REPAIRS: Record<string, (db: D1Database) => Promise<void>> = {
	// Placements in emails from before 0.107.0 are on the website.
	mail: moveMail,
	// HTML ads from before 0.67.0 don't say what they need.
	needs: weighAll,
	// The codes of emails from before 0.99.1 are there as they came.
	codes: hideCodes,
	// Sponsors from before 0.99.14, and ones an older version renamed since, don't say how their name is compared.
	names: keyNames,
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
