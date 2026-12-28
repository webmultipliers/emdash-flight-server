/** A tally that has no end: exact at first, and near enough after that with far fewer rows written. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { counts, steps } from "../src/flight/tally.ts";

test("a tally is exact up to a number, and stays close to the truth far past it", () => {
	const db = new DatabaseSync(":memory:");
	db.exec("CREATE TABLE tally (id INTEGER PRIMARY KEY, many INTEGER NOT NULL)");
	const one = db.prepare(`INSERT INTO tally VALUES (1, 1) ON CONFLICT DO UPDATE SET many = many + ${steps("many", 1000)} WHERE ${counts("many", 1000)}`);
	const many = () => (db.prepare("SELECT many FROM tally").get() as { many: number }).many;
	let written = 0;
	for (let at = 1; at <= 60_000; at++) {
		written += Number(one.run().changes);
		if (at <= 1000) assert.equal(many(), at);
	}
	// A run is within 3% as a rule, so this is wrong less than once in a million times.
	assert.ok(Math.abs(many() - 60_000) < 9000, `${many()} of 60,000`);
	assert.ok(written < 7000, `${written} rows were written`);
});
