/** Traffic by page, topic and word: what is counted, how close it comes, and where it is said. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { decide } from "../src/flight/decide.ts";
import { sayShare } from "../src/flight/past.ts";
import { report } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { type Lately, lately } from "../src/flight/store.ts";
import { addDays } from "../src/flight/time.ts";
import { COUNT_ALL, ONE_IN, partsOn, sampled, sayPart, sinceNow } from "../src/flight/traffic.ts";
import { add, everything, NOW, r2, setUp } from "./helpers.ts";

const TODAY = "2027-01-10";
const DAY = 86400;

/** Numbers that look random and are the same each time. */
function dice(seed = 7) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

test("each question counts while there are few, and one in ten counts for ten after that", () => {
	const listed = new Set(["topic:bread", "/blog/*"]);
	const one = (so: number, random: number, pages = [["topic:bread", "topic:secret", "/blog/*", "/blog/*"]]) =>
		sampled([{ placement: 3, so, pages }], listed, () => random);
	assert.deepEqual(one(COUNT_ALL, 0.99), [
		[3, "topic:bread", 1],
		[3, "/blog/*", 1],
	]);
	assert.deepEqual(one(COUNT_ALL + 1, 0.99), []);
	assert.deepEqual(one(COUNT_ALL + 1, 0.05, [["topic:bread"]]), [[3, "topic:bread", ONE_IN]]);
	assert.deepEqual(one(1, 0.99, [["topic:bread"], ["topic:bread"]]), [[3, "topic:bread", 2]], "two slots of one placement");

	// A placement with 5,000 questions a day for a month, of which 12% were about bread.
	const random = dice();
	let [bread, all] = [0, 0];
	for (let day = 0; day < 30; day++)
		for (let so = 1; so <= 5000; so++) {
			const page = random() < 0.12 ? ["topic:bread"] : [];
			all += page.length;
			for (const [, , times] of sampled([{ placement: 1, so, pages: [page] }], listed, random)) bread += times;
		}
	assert.ok(Math.abs(bread / all - 1) < 0.03, `${bread} and not ${all}`);
});

test("a page's traffic is kept as a day's total of what the site lists, from the day after it was listed", async () => {
	const { db, sqlite, site, placement } = await setUp();
	await add(db, "sites", { pages: "topic:bread Bread\n/blog/* Blog" }, site);
	assert.deepEqual(
		(await everything(db)).sites[0].pages.map((one) => one.since),
		[TODAY, TODAY],
	);
	const ask = async (keys: string[], now: number, bot = false) => {
		const work: Promise<unknown>[] = [];
		await decide(
			db,
			{ v: 1, site: "shop", placements: [{ id: "top", keys }] },
			"https://shop.example",
			now,
			(one) => work.push(one),
			() => 0.99,
			bot,
		);
		await Promise.all(work);
	};
	await ask(["topic:bread"], NOW);
	for (let at = 0; at < 150; at++) await ask(at % 3 === 0 ? ["topic:bread", "topic:unlisted"] : [], NOW + DAY + at);
	await ask(["topic:bread"], NOW + DAY, true);
	const kept = sqlite.prepare("SELECT * FROM page_totals ORDER BY day").all();
	assert.deepEqual(
		kept.map((one) => ({ ...one })),
		[
			{ placement_id: placement, page: "topic:bread", day: TODAY, times: 1 },
			{ placement_id: placement, page: "topic:bread", day: addDays(TODAY, 1), times: 50 },
		],
	);

	const days = { from: "2027-01-01", to: addDays(TODAY, 1) };
	const parts = (await partsOn(db, days)).get(placement);
	assert.deepEqual(parts?.get("topic:bread"), { times: 50, asked: 150, since: addDays(TODAY, 1) });
	assert.deepEqual(parts?.get("/blog/*"), { times: 0, asked: 150, since: addDays(TODAY, 1) });
	assert.equal((await partsOn(db, days, { sites: [site + 1] })).size, 0);
	assert.deepEqual([...((await partsOn(db, days, { pages: ["/blog/*"] })).get(placement)?.keys() ?? [])], ["/blog/*"]);

	const all = await everything(db);
	const shown = await report(db, { sponsor: 0, ...days });
	assert.deepEqual(
		shown.pages.map((one) => [one.page, sayPart(one.part)]),
		[
			["Bread", "about 33%"],
			["Blog", "none"],
		],
	);
	assert.match(JSON.stringify(screen({ view: "reports" }, all, { changes: [], days: [], images: [], report: shown }, "https://ads.example", NOW)), /about 33%/);

	// Half a month later nobody writes about bread any more.
	const later = addDays(TODAY, 40);
	sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, 300, 0)").run(later, placement);
	const did = await lately(db, later, 0, ["topic:bread", "/blog/*"]);
	const drawn = JSON.stringify(
		screen({ view: "sites", id: site }, all, { changes: [], days: [], images: [], lately: did }, "https://ads.example", NOW + 40 * DAY),
	);
	assert.match(drawn, /"key":"topic:bread"[^}]*"state":"Not found"/);
});

test("pages that were listed before are dated once, and a name that changes keeps its day", async () => {
	const { db, sqlite, site } = await setUp();
	sqlite.prepare("UPDATE sites SET pages = ? WHERE id = ?").run('[{"key":"/a","name":"A"},{"key":"/b","name":"B","since":"2026-05-01"}]', site);
	const pages = async () => (await everything(db)).sites[0].pages.map((one) => [one.key, one.name, one.since]);
	await sinceNow(db, NOW).run();
	await sinceNow(db, NOW + DAY).run();
	const dated = [
		["/a", "A", TODAY],
		["/b", "B", "2026-05-01"],
	];
	assert.deepEqual(await pages(), dated);
	await add(db, "sites", { pages: "/b Bee\n/c C" }, site);
	assert.deepEqual(await pages(), [
		["/b", "Bee", "2026-05-01"],
		["/c", "C", TODAY],
	]);
});

test("a package for one topic says what its share of the last days came to, and one for several says nothing", async () => {
	const week = { voice: 25, pages: "topic:bread", choose: 0, placements: "1,2", days: 7 };
	const did = (times: number, asked: number, since = "2026-12-12"): Lately =>
		({ requests: asked, whole: true, pages: new Map([["topic:bread", { times, asked, since }]]) }) as unknown as Lately;
	const both = new Map([
		[1, did(1200, 10_000)],
		[2, did(30, 234)],
	]);
	assert.equal(
		sayShare(week, both, TODAY),
		"From December 12, 2026 to January 10, 2027, the pages it is for asked for an ad about 1,200 times, and 25% of that would have been about 310. This is an estimate. That is for all 30 days, and this package has 7.",
	);
	assert.match(sayShare(week, new Map([...both, [2, did(30, 234, "2027-01-01")]]), TODAY), /^From January 1, 2027 to January 10, 2027/);
	for (const other of [{ pages: "topic:bread,topic:cake" }, { choose: 1 }, { pages: "topic:cake" }, { placements: "1,3" }, { voice: 0 }])
		assert.equal(sayShare({ ...week, ...other }, both, TODAY), "", JSON.stringify(other));
	assert.equal(sayShare(week, new Map([...both, [2, did(30, 234, "2027-01-05")]]), TODAY), "", "one of them was counted for days only");

	const { db, sqlite, site, placement } = await setUp();
	await add(db, "sites", { pages: "topic:bread Bread", selling: true }, site);
	sqlite.exec(`UPDATE sites SET pages = '[{"key":"topic:bread","name":"Bread","since":"2026-06-01"}]'`);
	for (let at = 0; at < 30; at++) {
		sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, 100, 0)").run(addDays(TODAY, -at), placement);
		sqlite.prepare("INSERT INTO page_totals (day, placement_id, page, times) VALUES (?, ?, 'topic:bread', 20)").run(addDays(TODAY, -at), placement);
	}
	await add(db, "packages", { name: "Bread week", placements: [String(placement)], days: 7, voice: 50, history: true, pages: ["topic:bread"] });
	const answer = await sponsorPage(
		new Request("https://ads.example/shop/sponsor"),
		...([db, "shop", undefined, async () => "me", async () => false, NOW, r2().bucket] as const),
	);
	assert.match(await answer.text(), /asked for an ad about 600 times, and 50% of that would have been about 300\./);
});
