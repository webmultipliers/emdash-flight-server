/** Migrations only add, so the version before still runs after a rollback. */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { MIGRATIONS } from "../src/flight/schema.ts";

/** What some steps take away or change, step by step: tables, columns and stored records. An index may go, because another replaces it. */
function lost(steps: string[][]): string[] {
	const db = new DatabaseSync(":memory:");
	const columns = () =>
		(
			db
				.prepare(
					"SELECT t.name || '.' || c.name AS name, c.type, c.\"notnull\" AS needed, c.pk FROM sqlite_master t JOIN pragma_table_info(t.name) c WHERE t.type = 'table'",
				)
				.all() as { name: string; type: string; needed: number; pk: number }[]
		).map((one) => `${one.name} ${one.type}${one.needed ? " needed" : ""}${one.pk ? " key" : ""}`);
	const gone: string[] = [];
	for (const [index, step] of steps.entries()) {
		for (const sql of step) {
			const before = columns();
			db.exec(sql);
			const after = new Set(columns());
			gone.push(...before.filter((one) => !after.has(one)).map((one) => `Step ${index + 1} loses ${one}`));
			if (/^\s*(WITH|DELETE|UPDATE|INSERT|REPLACE)\b/i.test(sql)) gone.push(`Step ${index + 1} changes records: ${sql}`);
			// One made again in the same shape would come back empty.
			if (/\bDROP\s+(?!INDEX\b)/i.test(sql)) gone.push(`Step ${index + 1} drops: ${sql}`);
		}
	}
	return gone;
}

test("no change to the database drops, renames or rewrites what is stored", () => {
	assert.deepEqual(lost(MIGRATIONS), []);
});

test("that check finds a change that would, and lets an index be replaced", () => {
	const made = ["CREATE TABLE ads (id INTEGER PRIMARY KEY, words TEXT NOT NULL DEFAULT '')", "CREATE INDEX ads_words ON ads (words)"];
	const after = (...step: string[]) => lost([made, step]).length > 0;
	for (const wrong of [
		"DROP TABLE ads",
		"ALTER TABLE ads RENAME TO messages",
		"ALTER TABLE ads RENAME COLUMN words TO text",
		"DELETE FROM ads",
		"UPDATE ads SET words = ''",
	]) {
		assert.equal(after(wrong), true, wrong);
	}
	assert.equal(after("DROP INDEX ads_words", "ALTER TABLE ads DROP COLUMN words"), true);
	assert.equal(after("DROP TABLE ads", made[0]), true, "made again, and empty");
	assert.equal(after("DROP INDEX ads_words", "CREATE INDEX ads_text ON ads (words, id)", "ALTER TABLE ads ADD COLUMN url TEXT NOT NULL DEFAULT ''"), false);
});

/** The steps that servers have run, and what they come to. Before a release that adds steps, write both anew: the failure says them. */
const RELEASED = { steps: 110, hash: "70e8d858e565db94d1f6cf4d4bd2db16920add7e4d183fa04a49b94cd1f1db49" };

test("a step that servers have run never changes, because none of them runs it again", () => {
	const hash = (steps: string[][]) => createHash("sha256").update(JSON.stringify(steps)).digest("hex");
	assert.equal(hash(MIGRATIONS.slice(0, RELEASED.steps)), RELEASED.hash, "undo the change to an old step, and add a new one at the end");
	assert.equal(MIGRATIONS.length, RELEASED.steps, `a new step: write { steps: ${MIGRATIONS.length}, hash: "${hash(MIGRATIONS)}" }`);
});
