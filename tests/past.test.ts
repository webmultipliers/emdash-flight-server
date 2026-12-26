/** What the last 30 days say about a price: never more than was counted, and never without the days. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { compared, sayShare } from "../src/flight/past.ts";
import { ready } from "../src/flight/schema.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { lately, type Lately, type Placement } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

const TODAY = "2027-01-10";
const SERVER = "https://ads.example";
const week = { voice: 25, pages: "", choose: 0, placements: "1,2", days: 7 };
const did = (requests: number, whole = true): Lately => ({ since: "2026-12-12", requests, served: 0, seen: 0, clicks: 0, email: false, whole, days: [] });

test("a package's share of the past is said with its days, and only where it can be known", () => {
	const both = new Map([
		[1, did(10_000)],
		[2, did(234)],
	]);
	assert.equal(
		sayShare(week, both, TODAY),
		"From December 12, 2026 to January 10, 2027, 25% would have been about 2,600 of the 10,234 times a page asked for an ad. That is for all 30 days, and this package has 7.",
	);
	assert.match(sayShare({ ...week, days: 30 }, both, TODAY), /asked for an ad\.$/);
	assert.match(sayShare(week, both, TODAY, 2), /about 59 of the 234 times/);
	for (const other of [{ voice: 0 }, { pages: "topic:a" }, { choose: 1 }, { placements: "" }, { placements: "1,3" }])
		assert.equal(sayShare({ ...week, ...other }, both, TODAY), "", JSON.stringify(other));
	assert.equal(sayShare(week, new Map([...both, [2, did(234, false)]]), TODAY), "", "one of them is new");
	assert.equal(
		sayShare(
			week,
			new Map([
				[1, did(1)],
				[2, did(0)],
			]),
			TODAY,
		),
		"",
		"nothing isn’t a part",
	);
});

test("a placement is beside the usual one of its site, when there are three to say what is usual", () => {
	const spot = (id: number, site_id = 1) => ({ id, site_id }) as Placement;
	const some = [spot(1), spot(2), spot(3), spot(4, 2)];
	const its = new Map<number, Lately>([
		[1, { ...did(100), served: 80, seen: 60, clicks: 4 }],
		[2, { ...did(900), served: 200, seen: 50, clicks: 1 }],
		[3, did(300)],
		[4, { ...did(1), served: 1, seen: 1, clicks: 1 }],
	]);
	const found = compared(some[0], some, its, TODAY);
	assert.deepEqual(found, {
		rows: [
			{ what: "asked", its: 100, usual: 300 },
			{ what: "served", its: 80, usual: 80 },
			{ what: "seen", its: 75, usual: 50 },
			{ what: "clicked", its: 5, usual: 2.75 },
		],
		from: 3,
		days: "December 12, 2026 to January 10, 2027",
	});
	assert.equal(compared(some[3], some, its, TODAY), null, "alone on its site");
	its.set(3, did(300, false));
	assert.equal(compared(some[0], some, its, TODAY), null, "one of the three is new");
});

test("the numbers are on the screens and the page for sponsors, and stay with what was asked for", async () => {
	const { db, sqlite, site, placement } = await setUp();
	await ready(db);
	for (const name of ["Side", "Foot"]) await add(db, "placements", { site_id: String(site), name });
	const fill = (id: number, day: string, many: number) =>
		sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, ?, 0)").run(day, id, many);
	fill(1, "2026-12-20", 4000);
	const pack = await add(db, "packages", { name: "Week", placements: [String(placement)], days: 7, voice: 25, history: true });
	await add(db, "sites", { selling: true }, site);
	const open = async (path = "/shop/sponsor", form?: URLSearchParams) =>
		sponsorPage(
			new Request(SERVER + path, form && { method: "POST", body: form, headers: { Origin: SERVER } }),
			...([db, "shop", path.split("/")[3]?.split("?")[0], async () => "me", async () => false, NOW, r2().bucket] as const),
		);
	const line = /From December 12, 2026 to January 10, 2027, 25% would have been about 1,000 of the 4,[01]00 times/;
	assert.doesNotMatch(await (await open()).text(), /would have been/, "it is in use for three weeks");
	for (const [id, many] of [
		[1, 100],
		[2, 50],
		[3, 10],
	])
		fill(id, "2026-12-08", many);
	fill(2, "2027-01-02", 70);
	fill(3, "2027-01-02", 90);
	assert.match(await (await open()).text(), line);

	const details = { changes: [], days: [], images: [], lately: await lately(db, TODAY) };
	const all = await everything(db);
	const drawn = JSON.stringify(screen({ view: "placements", id: placement }, all, details, SERVER, NOW));
	assert.match(drawn, /"its":"4,000","usual":"90"/);
	assert.match(drawn, /Week: from December 12/);
	assert.match(JSON.stringify(screen({ view: "packages", id: pack }, all, details, SERVER, NOW)), /This package: from December 12/);
	const { beside_the_usual_placement: beside } = (await run("get", { db, actor: ACTOR, now: NOW, server: SERVER } as never, {
		kind: "placements",
		id: placement,
	})) as {
		beside_the_usual_placement: { asked: object };
	};
	assert.deepEqual(beside.asked, { its: 4000, usual: 90 });

	const form = new URLSearchParams({
		...{ package: String(pack), starts: "2027-03-01", format: "text", sponsored: "Contoso", desc: "Hi.", ctatext: "Go", url: "https://contoso.example/" },
		...{ website: "https://contoso.example/", email: "ada@contoso.example", form: "a".repeat(32) },
	});
	const sent = await open("/shop/sponsor", form);
	assert.equal(sent.status, 303, await sent.clone().text());
	// What the placement does later changes nothing about what they were told.
	fill(1, "2027-01-09", 999_999);
	const summary = await (await open(`${sent.headers.get("Location")}?summary`)).text();
	assert.match(summary, line);
	await add(db, "packages", { history: false }, pack);
	assert.doesNotMatch(await (await open()).text(), /would have been/);
});
