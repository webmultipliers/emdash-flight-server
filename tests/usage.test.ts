/** How much of a Cloudflare plan is used: who is told, when, and what the Overview says. The numbers themselves are in workerd.test.ts. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { limits } from "../src/flight/screens/overview.ts";
import { addDays } from "../src/flight/time.ts";
import { metered, noteRequest, setPlan, sharesOf, takeUsage, usage, writeUsed } from "../src/flight/usage.ts";
import { NOW, setUp } from "./helpers.ts";

const HOUR = 3600;

async function counted() {
	const records = await setUp();
	const { sqlite, placement, flight, site, creative } = records;
	/** So many ads on a day, as the counts have them. */
	const ads = (many: number, day = "2027-01-10") => {
		sqlite
			.prepare(
				"INSERT INTO requests (placement_id, day, requests, filled, trips, looked) VALUES (?1, ?2, ?3, ?3, ?3, ?3 * 10) ON CONFLICT DO UPDATE SET requests = requests + ?3, trips = trips + ?3, looked = looked + ?3 * 10",
			)
			.run(placement, day, many);
		sqlite
			.prepare(
				"INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks, messages) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, 0, ?6) ON CONFLICT DO UPDATE SET served = served + ?6, messages = messages + ?6",
			)
			.run(day, placement, flight, site, creative, many);
	};
	const told = () =>
		(sqlite.prepare("SELECT subject, text FROM alerts WHERE subject LIKE '%Cloudflare limit%' ORDER BY id").all() as { subject: string; text: string }[]).map(
			(one) => one,
		);
	const reset = () => sqlite.exec("DELETE FROM usage");
	return { ...records, ads, told, reset };
}

test("a day near its limit is one email, one more at the limit, and the next such day is quiet for a week", async () => {
	const { db, ads, told } = await counted();
	await takeUsage(db, NOW);
	ads(26_000);
	await takeUsage(db, NOW + HOUR);
	assert.equal(told().length, 0, "78,000 requests and rows");
	ads(1000);
	await takeUsage(db, NOW + 2 * HOUR);
	await takeUsage(db, NOW + 3 * HOUR);
	assert.deepEqual(
		told().map((one) => one.subject),
		["Your ad server used 81% of today’s Cloudflare limit"],
	);
	assert.match(told()[0].text, /About 81,000 requests of the 100,000 that the free plan has each day\. Most of it: ads\./);
	assert.match(told()[0].text, /Nobody has said which plan/);
	ads(6000);
	await takeUsage(db, NOW + 4 * HOUR);
	await takeUsage(db, NOW + 5 * HOUR);
	assert.equal(told().length, 2);
	assert.match(told()[1].subject, /used up today’s/);

	const tomorrow = NOW + 86400;
	await takeUsage(db, tomorrow);
	ads(28_000, "2027-01-11");
	await takeUsage(db, tomorrow + HOUR);
	assert.equal(told().length, 2, "near again the next day");
	ads(6000, "2027-01-11");
	await takeUsage(db, tomorrow + 2 * HOUR);
	assert.equal(told().length, 3, "but the limit is news on every day it is reached");
	await takeUsage(db, NOW + 7 * 86400);
	ads(28_000, "2027-01-17");
	await takeUsage(db, NOW + 7 * 86400 + HOUR);
	assert.equal(told().length, 4);
});

test("a day that reached its limit in its last hour is told after midnight, and what came then is the old day’s", async () => {
	const { db, ads, told } = await counted();
	const midnight = Math.floor(NOW / 86400) * 86400 + 86400;
	await takeUsage(db, midnight - HOUR + 900);
	ads(40_000);
	await takeUsage(db, midnight + 900);
	assert.equal(told().length, 1);
	assert.equal((await usage(db, midnight + 1000)).used.ads.requests, 0);
});

test("the paid plan has a month, and what was used in it is told once", async () => {
	const { db, ads, told, reset } = await counted();
	await setPlan(db, "paid");
	await takeUsage(db, NOW);
	for (let day = 0; day < 4; day++) {
		ads(700_000, addDays("2027-01-10", day));
		await takeUsage(db, NOW + HOUR + day * 86400);
	}
	assert.deepEqual(
		told().map((one) => one.subject),
		["Your ad server used 84% of this month’s Cloudflare limit"],
	);
	assert.doesNotMatch(told()[0].text, /Nobody has said/);
	reset();
});

test("what the admin and sponsors’ pages ask of the database is written down once it is worth a row", async () => {
	const { db, sqlite } = await counted();
	const real = {
		...db,
		prepare: (text: string) => {
			const wrap = (one: D1PreparedStatement): object => ({
				bind: (...values: unknown[]) => wrap(one.bind(...values)),
				all: async () => ({ ...(await one.all()), meta: { rows_read: 200, rows_written: 1 } }),
				run: async () => ({ ...(await one.run()), meta: { rows_read: 200, rows_written: 1 } }),
				now: (one as unknown as { now: () => unknown }).now,
			});
			return wrap(db.prepare(text));
		},
	} as unknown as D1Database;
	const rows = () => (sqlite.prepare("SELECT day, what, requests, written, read FROM usage").all() as object[]).map((one) => ({ ...one }));
	const admin = metered(real, "admin");
	assert.equal(metered(real, "admin"), admin, "a started Worker has one of each, so what it keeps about a database stays");
	const look = async () => {
		noteRequest(real, "admin");
		return admin.prepare("SELECT name FROM sites WHERE id = ?").bind(1).first<{ name: string }>();
	};
	assert.equal((await look())?.name, "Shop");
	await writeUsed(real, NOW);
	assert.deepEqual(rows(), []);
	await look();
	await look();
	await writeUsed(real, NOW);
	await writeUsed(real, NOW);
	assert.deepEqual(rows(), [{ day: "2027-01-10", what: "admin", requests: 3, written: 4, read: 601 }]);
});

test("the Overview says what used the most, that it is an estimate, and asks for the plan until it is known", async () => {
	const { db, ads } = await counted();
	await takeUsage(db, NOW);
	ads(10_000);
	const unknown = JSON.stringify(limits(await usage(db, NOW + 60)));
	assert.match(unknown, /The free plan has/);
	assert.match(unknown, /"share":"30%","used":"30,000","has":"100,000","most":"Ads"/);
	assert.match(unknown, /Which Cloudflare plan/);
	assert.match(unknown, /An estimate/);
	await setPlan(db, "paid");
	const paid = await usage(db, NOW + 60);
	assert.doesNotMatch(JSON.stringify(limits(paid)), /Which Cloudflare plan/);
	assert.match(JSON.stringify(limits(paid)), /"share":"Under 1%"/);
	assert.equal(sharesOf(paid)[0].meter, "requests");
});
