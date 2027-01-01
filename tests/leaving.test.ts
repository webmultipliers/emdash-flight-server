/**
 * A reader who leaves takes their request with them, and what it waited for
 * never comes. The next reader still gets an ad, whatever the first one's
 * request was doing when it ended.
 */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { decide } from "../src/flight/decide.ts";
import { codeOf, keyOf, ours, replaceKey } from "../src/flight/key.ts";
import { picture, pressed, type Sender, WAIT, write } from "../src/flight/mail.ts";
import { add, NOW, r2, setUp, emailOf } from "./helpers.ts";

const READER: Sender = { bot: false, ahead: false, hosted: false, flood: false, only: false };
const IMG = `${"A".repeat(26)}.png`;
const never = new Promise<never>(() => {});
const answered = <T>(work: Promise<T>): Promise<T | "nothing"> => Promise.race([work, new Promise<"nothing">((done) => setTimeout(done, 5000, "nothing"))]);

/** A database and storage as a started Worker has them, whose trip of this number never comes back. The ones after it do. */
function starting(db: D1Database, bucket: R2Bucket, lost: number) {
	const trips = { made: 0 };
	const trip = <T>(go: () => Promise<T>): Promise<T> => (++trips.made === lost ? never : go());
	const originals = new WeakMap<object, D1PreparedStatement>();
	const wrap = (one: D1PreparedStatement): D1PreparedStatement => {
		const made = {
			bind: (...values: unknown[]) => wrap(one.bind(...values)),
			all: () => trip(() => one.all()),
			run: () => trip(() => one.run()),
			first: (...name: []) => trip(() => one.first(...name)),
		} as unknown as D1PreparedStatement;
		originals.set(made, one);
		return made;
	};
	return {
		trips,
		db: {
			prepare: (sql: string) => wrap(db.prepare(sql)),
			batch: (all: D1PreparedStatement[]) => trip(() => db.batch(all.map((one) => originals.get(one) ?? one))),
		} as unknown as D1Database,
		bucket: { get: (key: string) => trip(() => bucket.get(key)) } as unknown as R2Bucket,
	};
}

/** Ask twice, for each trip the first one can end at: the second has to be answered. Returns how many trips there were. */
async function eachTrip(real: D1Database, bucket: R2Bucket, ask: (db: D1Database, bucket: R2Bucket) => Promise<unknown>): Promise<number> {
	for (let lost = 1; ; lost++) {
		const its = starting(real, bucket, lost);
		if ((await Promise.race([ask(its.db, its.bucket), new Promise((done) => setTimeout(done, 60, "left"))])) !== "left") return its.trips.made;
		assert.equal(its.trips.made >= lost, true);
		assert.notEqual(await answered(ask(its.db, its.bucket)), "nothing", `after the first one left at trip ${lost}`);
	}
}

test("an ad on a page is chosen after another reader left at any moment", async () => {
	const { db } = await setUp();
	const trips = await eachTrip(db, r2().bucket, async (its) => {
		const answer = await decide(its, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW);
		assert.ok(answer && "token" in answer.placements[0]);
		assert.ok(await codeOf(its, 1));
	});
	assert.ok(trips >= 2);
});

/** A site with an ad in its emails, and what the picture and the link answer. */
async function mailing() {
	const world = await setUp();
	const { bucket } = r2();
	const news = await add(world.db, "placements", { site_id: String(await emailOf(world.db, world.site)), name: "Newsletter", key: "news", sizes: ["600x100"] });
	await bucket.put(IMG, new TextEncoder().encode("the ad"));
	const creative = await add(world.db, "creatives", {
		sponsor_id: String(world.sponsor),
		format: "banner",
		img: IMG,
		img_width: 1200,
		img_height: 200,
		alt: "An ad",
		url: "https://northwind.example/a",
	});
	await add(world.db, "flights", {
		order_id: String(world.order),
		creative_id: String(creative),
		placement_id: String(news),
		tier: "paid",
		voice: 50,
		starts: "2027-01-01",
	});
	return { ...world, bucket, asked: { site: "shop", placement: "news", email: "issue-1", reader: "reader-1" } };
}

test("an ad in an email shows and its link opens after another reader left at any moment", async () => {
	const { db, bucket, asked } = await mailing();
	const trips = await eachTrip(db, bucket, async (its, files) => {
		const shown = await picture(its, files, asked, NOW, READER, () => {}, 0);
		assert.equal(await shown.text(), "the ad");
		assert.equal((await pressed(its, asked, NOW, READER, () => {}, 0)).status, 302);
	});
	assert.ok(trips >= 4, String(trips));
});

test("loads are still counted when the request that was to write them ended", async (context) => {
	const { db, bucket, asked, sqlite } = await mailing();
	const work: Promise<unknown>[] = [];
	const loads = () => (sqlite.prepare("SELECT COALESCE(SUM(loads), 0) AS n FROM email_totals").get() as { n: number }).n;
	const open = (wait: number) => picture(db, bucket, asked, NOW, READER, (one) => void work.push(one), wait);
	// Its wait never ends, as when a request is stopped.
	mock.method(globalThis, "setTimeout", () => 0);
	await open(WAIT);
	mock.restoreAll();
	await open(WAIT);
	assert.equal(work.length, 1, "someone writes already");
	const later = Date.now() + 60_000;
	context.mock.method(Date, "now", () => later);
	await open(0);
	assert.equal(work.length, 2);
	await work[1];
	assert.equal(loads(), 3);
	await write(db);
	assert.equal(loads(), 3);
});

test("a key that was read before it was replaced never takes the new one's place", async () => {
	const { db } = await setUp();
	const old = await keyOf(db);
	let release = () => {};
	const held = new Promise<void>((done) => {
		release = done;
	});
	let began = () => {};
	const reading = new Promise<void>((done) => {
		began = done;
	});
	let holding = false;
	// Another request looks for a newer key: its answer is on its way while the key is replaced.
	const slow = {
		prepare: (sql: string) => {
			const one = db.prepare(sql);
			if (!holding || !sql.startsWith("SELECT key, value")) return one;
			holding = false;
			began();
			return {
				all: async () => {
					const said = await one.all();
					await held;
					return said;
				},
			};
		},
		batch: (all: D1PreparedStatement[]) => db.batch(all),
	} as unknown as D1Database;
	assert.equal(await keyOf(slow), old);
	holding = true;
	const looking = ours(slow, "text", "00".repeat(32));
	// However busy the computer is, the key is replaced after that read began, and not in the same millisecond, which its clock can't tell apart.
	await reading;
	await new Promise((done) => setTimeout(done, 20));
	await replaceKey(slow, NOW, false);
	const made = await keyOf(slow);
	assert.notEqual(made, old);
	release();
	assert.equal(await looking, false);
	assert.equal(await keyOf(slow), made);
});
