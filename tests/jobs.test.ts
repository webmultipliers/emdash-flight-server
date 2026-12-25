/** What the trigger does by itself: one job that fails stops no other, and is told once. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { attempt, JOBS, type Job, startAgain, stuck, tellStuck } from "../src/flight/jobs.ts";
import { ready } from "../src/flight/schema.ts";
import { halted } from "../src/flight/screens/overview.ts";
import { TELLS, trigger } from "../src/flight/trigger.ts";
import { d1, NOW, setUp } from "./helpers.ts";

const HOUR = 3600;
const MIDNIGHT = Math.floor(NOW / 86400) * 86400;

async function empty() {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	await ready(db);
	const rows = () =>
		Object.fromEntries((sqlite.prepare("SELECT * FROM jobs").all() as { name: string; worked: number; error: string }[]).map((one) => [one.name, one]));
	const alerts = () =>
		sqlite.prepare("SELECT subject, text FROM alerts WHERE subject LIKE '%by itself%' ORDER BY id").all() as { subject: string; text: string }[];
	return { sqlite, db, rows, alerts };
}
/** The Worker's log stays quiet while something is made to fail. */
async function quietly<T>(work: () => Promise<T>): Promise<T> {
	const { error } = console;
	console.error = () => {};
	try {
		return await work();
	} finally {
		console.error = error;
	}
}

test("a job that fails stops no other, shows on the Overview after two hours, and is told once and once more when it works", async () => {
	const { db, rows, alerts } = await empty();
	const bucket = {} as R2Bucket;
	let isBroken = false;
	const did: string[] = [];
	const hourly = {
		watch: async () => {
			if (isBroken) throw new Error("no such column: x");
			did.push("watch");
		},
		letters: async () => did.push("letters"),
	};
	const minute = (at: number) => Promise.all(trigger(db, bucket, MIDNIGHT + at, async () => {}, hourly));
	const hour = async (at: number) => {
		for (const each of [0, 1, 2, TELLS]) await minute(at * HOUR + each * 60);
	};
	await quietly(async () => {
		await hour(0);
		assert.deepEqual(did, ["watch", "letters"]);
		assert.deepEqual(Object.keys(rows()).sort(), Object.keys(JOBS).sort(), "also what was never heard of has a start");
		assert.equal(rows().emails.worked, MIDNIGHT);
		// The jobs this test leaves out are fine.
		const others = () =>
			db.prepare("UPDATE jobs SET worked = worked + 3600 WHERE name NOT IN ('watch', 'letters', 'clicks', 'payments', 'connections', 'emails')").run();

		isBroken = true;
		for (const at of [1, 2]) {
			await others();
			await hour(at);
		}
		assert.equal(rows().letters.worked, MIDNIGHT + 2 * HOUR + 120, "the others go on");
		const stopped = await stuck(db, MIDNIGHT + 2 * HOUR + 61);
		assert.deepEqual({ ...stopped[0] }, { name: "watch", worked: MIDNIGHT + 60, error: "no such column: x" });
		assert.equal(stopped.length, 1);
		assert.match(JSON.stringify(halted(stopped, MIDNIGHT + 2 * HOUR + 61)), /ads that stopped.*2 hours ago.*no such column/);
		for (const at of [3, 4]) {
			await others();
			await hour(at);
		}
		assert.equal(alerts().length, 1);
		assert.match(alerts()[0].text, /- Nobody looks for ads that stopped/);
		assert.doesNotMatch(alerts()[0].text, /no such column|Emails to sponsors/);

		isBroken = false;
		await others();
		await hour(5);
		await others();
		await hour(6);
	});
	assert.equal(alerts().length, 2);
	assert.match(alerts()[1].subject, /^Fixed/);
	assert.deepEqual(await stuck(db, MIDNIGHT + 6 * HOUR), []);
	assert.equal(rows().watch.error, "");
});

test("each job of the hour has a minute of its own, before what stopped is told", async () => {
	const { db } = await setUp();
	const bucket = { list: async () => ({ objects: [], truncated: false }) } as unknown as R2Bucket;
	const seen = new Map<string, number>();
	const every = ["clicks", "payments", "connections", "emails"];
	for (let minute = 0; minute < 60; minute++) {
		await Promise.all(trigger(db, bucket, MIDNIGHT + minute * 60, async () => {}));
		const { results } = await db
			.prepare("SELECT name FROM jobs WHERE worked = ?")
			.bind(MIDNIGHT + minute * 60)
			.all<{ name: string }>();
		const its = results.map((one) => one.name).filter((name) => !every.includes(name));
		if (minute === TELLS) assert.deepEqual([...seen.keys(), ...every].sort(), Object.keys(JOBS).sort());
		else assert.ok(its.length <= (minute % 10 ? 1 : 0), `${its} in minute ${minute}`);
		for (const name of its) if (!seen.has(name)) seen.set(name, minute);
	}
});

test("what runs every minute writes once an hour, and an error that stays is written once", async () => {
	const { db, sqlite } = await empty();
	const writes = () => (sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
	const before = writes();
	await attempt(db, "emails", NOW, false, async () => {});
	assert.equal(writes(), before);
	const broken = () =>
		attempt(db, "emails", NOW, false, async () => {
			throw new Error("down");
		});
	await quietly(async () => {
		await broken();
		await broken();
	});
	assert.equal(writes(), before + 1);
});

test("a trigger that doesn't run at all is said as that, and a new version starts the clock again", async () => {
	const { db } = await empty();
	await tellStuck(db, NOW);
	const stopped = await stuck(db, NOW + 50 * HOUR);
	assert.equal(stopped.length, Object.keys(JOBS).length);
	const said = JSON.stringify(halted(stopped, NOW + 50 * HOUR));
	assert.match(said, /does nothing by itself any more/);
	assert.match(said, /2 days ago/);
	assert.deepEqual(halted([], NOW), []);
	await startAgain(db, NOW + 50 * HOUR).run();
	assert.deepEqual(await stuck(db, NOW + 50 * HOUR), []);
	// One of another version isn't one of ours.
	await db.prepare("INSERT INTO jobs (name, worked) VALUES ('later', 1)").run();
	assert.deepEqual(await stuck(db, NOW + 50 * HOUR), []);
	assert.ok(!Object.hasOwn(JOBS, "later" as Job));
});

test("each part of what is deleted every hour goes by itself, and checked links go after a month", async () => {
	const { db, sqlite } = await setUp();
	sqlite.exec(`INSERT INTO followed (url, at, state, says) VALUES ('https://old.example/', ${NOW - 31 * 86400}, 'good', ''), ('https://new.example/', ${NOW - 86400}, 'good', '');
		INSERT INTO used_tokens (hash, issued) VALUES ('t${String(NOW - 9 * 86400).padStart(12, "0")}.old', ${NOW - 9 * 86400});
		DROP TABLE request_senders`);
	await assert.rejects(purge(db, NOW), /Not deleted: senders of requests\. no such table/);
	const count = (table: string) => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n;
	assert.deepEqual([count("followed"), count("used_tokens")], [1, 0]);
});
