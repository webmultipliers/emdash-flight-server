/** Whether a booking got the part of the views it was sold: how it was on each day, what it got, and why. */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
	audit,
	type Audited,
	FLIGHT_WORDS,
	ORDER_WORDS,
	PLACEMENT_WORDS,
	sayDue,
	sayVerdict,
	sayReasons,
	saySold,
	tellReasons,
	undone,
} from "../src/flight/audit.ts";
import { linksOf } from "../src/flight/links.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { save, setPaused, type Table, type Values } from "../src/flight/store.ts";
import { addDays } from "../src/flight/time.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

/** Noon in New York, where the site is, on a day of January. Today is the 10th, so nine days are over. */
const noon = (day: number) => NOW + (day - 10) * 86400;
const DAYS = Array.from({ length: 9 }, (_, index) => index + 1);
const written = (day: number) => addDays("2027-01-01", day - 1);

/** A server where everything was made last year, with a second sponsor in the same placement. */
async function auditing(voice = 50, theirs = 50) {
	const its = await setUp();
	const { db, sqlite, site, placement, flight } = its;
	const at = (day: number, table: Table, values: Values, id: number) => save(db, table, id, values, ACTOR, noon(day));
	const sponsor = await add(db, "sponsors", { name: "Contoso" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Contoso",
		desc: "Tea.",
		ctatext: "Try",
		url: "https://contoso.example/",
	});
	const order = await add(db, "orders", { ...its.orderValues, sponsor_id: String(sponsor) });
	const flightValues = { ...its.flightValues, order_id: String(order), creative_id: String(creative) };
	const other = await add(db, "flights", { ...flightValues, voice: theirs });
	await add(db, "flights", { voice }, flight);
	const old = () => sqlite.exec(`UPDATE changes SET at = ${noon(-60)}; DELETE FROM changes WHERE what <> 'Added'`);
	old();
	/** What was asked for and served on a day. */
	const day = (one: number, asked: number, served: Record<number, number>, where = placement, filled = asked) => {
		if (asked > 0) sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, ?, ?)").run(written(one), where, asked, filled);
		for (const [id, many] of Object.entries(served))
			sqlite
				.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES (?, ?, ?, ?, 1, ?)")
				.run(written(one), where, Number(id), site, many);
	};
	const look = async (id = flight): Promise<Audited> => (await audit(db, { flight: id }, NOW)).all[0];
	return { ...its, at, other, theirs: { sponsor, creative, order, flightValues }, day, look, old };
}
const why = (one: Audited) => one.reasons.map((each) => [each.why, each.days]);

test("a booking that had its part got what it was sold, and today isn't over", async () => {
	const { day, look, flight, other } = await auditing(25, 75);
	for (const one of DAYS) day(one, 1000, { [flight]: 240, [other]: 740 });
	day(10, 1000, { [other]: 1000 });
	const one = await look();
	assert.deepEqual([one.verdict, one.sold, one.from, one.to, one.days.length, one.asked], ["as", [25, 25], written(1), written(9), 9, 9000]);
	assert.deepEqual(one.reasons, []);
	assert.equal(saySold(one), "25%");
	assert.equal(Math.round(one.got * 1000), 245, "what was drawn and never counted is spread over everyone");
});

test("a pause, a day off and a goal are read from the log, on their own days", async () => {
	const { db, day, look, at, flight, other, order } = await auditing();
	for (const one of DAYS) day(one, 1000, one >= 3 && one <= 6 ? { [other]: 1000 } : { [flight]: 500, [other]: 500 });
	await setPaused(db, order, true, ACTOR, noon(2) + 11 * 3600);
	await setPaused(db, order, false, ACTOR, noon(5) + 11 * 3600);
	await at(5, "flights", { enabled: false }, flight);
	await at(6, "flights", { enabled: true }, flight);
	const one = await look();
	assert.equal(one.verdict, "less");
	assert.deepEqual(Object.fromEntries(why(one)), { paused: 4, off: 2 });
	assert.deepEqual(one.days.find((each) => each.day === written(8))?.why, []);
	assert.match(sayReasons(one), /Its order was paused \(4 days\)/);

	await at(7, "flights", { goal: 5000 }, flight);
	assert.ok((await look()).days.every((each) => !each.why.includes("goal")));
	await at(7, "flights", { goal: 1500 }, flight);
	const reached = (await look()).days.filter((each) => each.why.includes("goal")).map((each) => each.day);
	assert.deepEqual(reached, [written(9), written(8)]);
});

test("the share sold is the one it had on each day", async () => {
	const { day, look, at, flight, other } = await auditing(50, 50);
	for (const one of DAYS) {
		const mine = one < 4 ? 500 : one === 4 ? 375 : 250;
		day(one, 1000, { [flight]: mine, [other]: 1000 - mine });
	}
	await at(4, "flights", { voice: 25 }, flight);
	await at(4, "flights", { voice: 75 }, other);
	const one = await look();
	assert.deepEqual([one.verdict, one.sold, saySold(one)], ["as", [25, 50], "25% to 50%"]);
	assert.deepEqual(
		one.days.map((each) => Math.round(each.due * 100)),
		[25, 25, 25, 25, 25, 38, 50, 50, 50],
	);
});

test("more sold than there is, and nobody else there, are why it got less or more", async () => {
	const crowded = await auditing(80, 80);
	for (const one of DAYS) crowded.day(one, 1000, { [crowded.flight]: 500, [crowded.other]: 500 });
	const less = await crowded.look();
	assert.deepEqual([less.verdict, why(less)], ["less", [["crowd", 9]]]);
	const alone = await auditing(50, 50);
	await add(alone.db, "flights", { enabled: false }, alone.other);
	alone.old();
	for (const one of DAYS) alone.day(one, 1000, { [alone.flight]: 1000 });
	const more = await alone.look();
	assert.deepEqual([more.verdict, why(more)], ["more", [["spare", 9]]]);
});

test("one that splits the rest is held against its part of the rest", async () => {
	const { db, day, look, flight, other, theirs, old } = await auditing(0, 60);
	const third = await add(db, "flights", { ...theirs.flightValues, voice: 0, share: 3 });
	assert.equal((await audit(db, { flight: third }, NOW)).all.length, 0, "it was made today, so no day of it is over");
	old();
	for (const one of DAYS) day(one, 1000, { [other]: 600, [flight]: 100, [third]: 300 });
	const one = await look();
	assert.deepEqual([one.verdict, one.sold, sayDue(one), saySold(one)], ["as", null, "10%", "Splits the rest"]);
});

test("a quiet website, a placement that is missing and few requests are told apart", async () => {
	const { db, day, look, site, flight, other } = await auditing();
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	for (const one of DAYS) if (one < 4) day(one, 4, { [flight]: 2, [other]: 2 });
	for (const one of [5, 6]) day(one, 100, {}, side, 0);
	const one = await look();
	assert.equal(one.verdict, "early");
	assert.deepEqual(why(one), [
		["quiet", 4],
		["missing", 2],
	]);
});

test("a day the site was open counts as missing also where the page asked only for another placement, and only until today", async () => {
	const { db, day, look, site, flight, other } = await auditing();
	const [side, elsewhere] = [
		await add(db, "placements", { site_id: String(site), name: "Side", key: "side" }),
		await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "America/New_York" }),
	];
	const far = await add(db, "placements", { site_id: String(elsewhere), name: "Far", key: "far" });
	for (const one of DAYS) if (one < 8) day(one, 100, { [flight]: 50, [other]: 50 });
	day(8, 1, {}, side, 0);
	// Another website that is busy says nothing about this one.
	day(9, 500, {}, far, 0);
	day(10, 500, {}, side, 0);
	assert.deepEqual(why(await look()), [
		["missing", 1],
		["quiet", 1],
	]);
});

test("a goal counts what a flight did in the placement it was in before", async () => {
	const { db, at, day, look, site, flight, other } = await auditing(50, 50);
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	for (const one of [1, 2, 3, 4]) day(one, 1000, { [flight]: 500 }, side);
	await at(5, "flights", { goal: "2000" }, flight);
	for (const one of [5, 6, 7, 8, 9]) day(one, 1000, { [other]: 1000 });
	assert.ok(why(await look()).some(([reason, days]) => reason === "goal" && Number(days) >= 4));
});

test("what is for some pages can't be told, unless it got all of it anyway", async () => {
	const { db, day, look, site, flight, other, old } = await auditing(50, 50);
	await add(db, "sites", { pages: "/blog/* Blog" }, site);
	await add(db, "flights", { pages: ["/blog/*"] }, flight);
	old();
	for (const one of DAYS) day(one, 1000, { [flight]: 100, [other]: 900 });
	const one = await look();
	assert.deepEqual([one.verdict, one.aimed, saySold(one), sayDue(one)], ["loose", true, "50%, where it is for", "50% at most"]);
	assert.equal((await look(other)).verdict, "more");
});

test("hours are an estimate, and weekdays aren't", async () => {
	const { db, day, look, flight, other, old } = await auditing(50, 50);
	await add(db, "flights", { hours: "9-17" }, flight);
	old();
	for (const one of DAYS) day(one, 1000, { [flight]: 220, [other]: 780 });
	assert.deepEqual([(await look()).verdict, sayDue(await look())], ["as", "16.7% (estimate)"]);
	assert.equal(sayVerdict(await look()), "As sold (estimate)");
	await add(db, "flights", { hours: "", weekdays: ["mon", "tue"] }, flight);
	old();
	assert.deepEqual(
		(await look()).days.map((each) => each.day),
		[written(5), written(4)],
		"the 4th is a Monday",
	);
});

test("a competitor on the website is named for the operator, and never for the sponsor", async () => {
	const its = await auditing(50, 50);
	const { db, site, order, sponsor, flight, other, theirs, day, look, old } = its;
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	const near = await add(db, "flights", { ...theirs.flightValues, placement_id: String(side), voice: 100 });
	for (const one of [sponsor, theirs.sponsor]) await add(db, "sponsors", { categories: "tea" }, one);
	old();
	for (const one of DAYS) day(one, 1000, { [flight]: 200, [other]: 800 });
	for (const one of DAYS) day(one, 1000, { [near]: 1000 }, side);
	const one = await look();
	assert.deepEqual([one.verdict, why(one)], ["less", [["rival", 9]]]);
	assert.match(sayReasons(one), /Contoso was on the website/);
	assert.doesNotMatch(tellReasons(one), /Contoso/);

	const open = async (kind: "results" | "order") => {
		const key = (await linksOf(db, order))[kind];
		return (await orderPage(new Request(`https://ads.example/${kind}/${key}`), db, kind, String(key), async () => false, NOW)).text();
	};
	assert.doesNotMatch(await open("results"), /What you were sold/);
	await add(db, "orders", { shares: true }, order);
	for (const kind of ["results", "order"] as const) {
		const page = await open(kind);
		assert.match(page, /What you were sold[\s\S]*Less than sold[\s\S]*<td>50%<\/td><td>50%<\/td><td>20%<\/td>[\s\S]*class="daily"/);
		assert.match(page, /An advertiser yours is never shown beside was on the website \(9 days\)/);
		assert.doesNotMatch(page, /Contoso/);
	}

	const context = { db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "c", via: "mcp" }, now: NOW };
	const told = (await run("report", context as never, { from: written(1), to: written(9) })) as { sold_and_served: { bookings: object[] } };
	assert.equal(told.sold_and_served.bookings.length, 3);
	assert.ok(JSON.stringify(told.sold_and_served).includes('"result":"Less than sold"'));

	const all = await everything(db);
	const details = { changes: [], days: [], images: [], audit: await audit(db, { order }, NOW) };
	assert.match(
		JSON.stringify(screen({ view: "orders", id: order }, all, details, "https://ads.example", NOW)),
		/Did it get what it was sold\?.*Less than sold/,
	);
	const alone = { ...details, audit: await audit(db, { flight }, NOW) };
	assert.match(JSON.stringify(screen({ view: "flights", id: flight }, all, alone, "https://ads.example", NOW)), /Each of its 9 days/);
});

test("readers who hid its sponsor are a reason it got less, on the days they did", async () => {
	const { sqlite, day, look, site, flight, other } = await auditing();
	for (const one of DAYS) day(one, 1000, one <= 3 ? { [flight]: 300, [other]: 700 } : { [flight]: 500, [other]: 500 });
	for (const one of [2, 3, 8])
		sqlite.prepare("INSERT INTO hidden_totals (day, site_id, flight_id, times) VALUES (?, ?, ?, 200)").run(written(one), site, flight);
	const one = await look();
	assert.equal(one.verdict, "less");
	// The 8th it had its part, so whoever hid it took nothing from it.
	assert.deepEqual(why(one), [["hidden", 2]]);
	assert.equal(sayReasons(one), "Readers had asked their browser not to show this sponsor (2 days)");
	assert.equal(tellReasons(one), "Some readers chose not to see your ads (2 days)");
	assert.deepEqual(why(await look(other)), [], "the other one got more, and nobody hid it");
});

test("views that were left out are a reason it got less, on the days they were: over a limit, or unlike readers", async () => {
	const { day, look, flight, other, sqlite, site } = await auditing(50, 50);
	for (const one of DAYS) day(one, 1000, { [flight]: 200, [other]: 500 });
	assert.deepEqual(why(await look()), [["unknown", 9]]);
	const out = sqlite.prepare("INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES (?, ?, ?, ?, ?)");
	out.run(written(2), site, flight, "ceiling", 300);
	out.run(written(3), site, flight, "over-hour", 300);
	out.run(written(4), site, flight, "unlike", 300);
	// What was put back, what isn't its own, and what is left out of everyone's counts anyway are no reason.
	out.run(written(5), site, flight, "unlike", 0);
	out.run(written(6), site, other, "ceiling", 300);
	out.run(written(7), site, flight, "repeat", 300);
	assert.deepEqual(why(await look()).toSorted(), [
		["ceiling", 2],
		["unlike", 1],
	]);
});

test("drafts, house ads and other people's sites aren't audited", async () => {
	const { db, site, order, flight, theirs, other } = await auditing();
	assert.equal((await audit(db, { sponsor: 0, from: written(1), to: written(31) }, NOW)).all.length, 2);
	assert.equal((await audit(db, { sponsor: 0, from: written(1), to: written(31) }, NOW, [site + 1])).all.length, 0);
	assert.equal((await audit(db, { flight }, NOW, [site + 1])).all.length, 0);
	await add(db, "orders", { status: "draft" }, order);
	await add(db, "orders", { kind: "house" }, theirs.order);
	await add(db, "flights", { tier: "house" }, other);
	assert.equal((await audit(db, { sponsor: 0, from: written(1), to: written(31) }, NOW)).all.length, 0);
});

test("a line of the change log takes a record back to what it was, for every field the audit reads", async () => {
	const { db, sqlite, site, placement, flight, order, theirs } = await auditing();
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	await add(db, "sites", { pages: "/blog/* Blog\n/news News\n/shop Shop" }, site);
	const row = (table: string, id: number) => ({ ...sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) }) as Record<string, unknown>;
	const words = { flights: FLIGHT_WORDS, orders: ORDER_WORDS, placements: PLACEMENT_WORDS };
	const changed: Record<keyof typeof words, Values> = {
		flights: {
			...{
				placement_id: String(side),
				tier: "exclusive",
				voice: 30,
				share: 4,
				goal: 900,
				starts: "2027-01-02",
				ends: "2027-01-20",
				pages: ["/blog/*", "/news"],
			},
			...{ except_pages: ["/shop"], devices: ["phone", "tablet"], countries: "US, FR", weekdays: ["mon", "fri"], hours: "9-17", enabled: false },
			...{ regions: "Texas, US; Ontario, CA", cities: "Austin, Texas, US", languages: "nl, de", sources: ["search", "social"], data: "less", clock: "reader" },
		},
		orders: { name: "Spring, last day", kind: "comp", status: "completed", starts: "2027-01-03", ends: "" },
		placements: { fill_1: "affiliate", fill_2: "house", fill_3: "thanks", enabled: false },
	};
	for (const [table, id] of [
		["flights", flight],
		["orders", order],
		["placements", placement],
	] as const) {
		const before = row(table, id);
		await add(db, table, changed[table], id);
		const after = row(table, id);
		const [line] = sqlite
			.prepare("SELECT what, moved FROM changes WHERE record_id = ? AND record = ? ORDER BY id DESC LIMIT 1")
			.all(id, table.slice(0, -1)) as {
			what: string;
			moved: string;
		}[];
		// By its data, whatever its words are, and by its words, as a line from before there was any.
		for (const one of [
			{ ...line, what: "" },
			{ ...line, moved: "" },
		]) {
			const back = undone(after, one, words[table] as Record<string, string>) as Record<string, unknown>;
			for (const field of [...Object.keys(words[table]), ...(table === "orders" ? [] : ["enabled"])]) {
				assert.notEqual(String(after[field]), String(before[field]), `${table}.${field} was changed`);
				assert.equal(back[field], before[field], `${table}.${field}: ${line.what} ${one.moved}`);
			}
		}
	}
	assert.ok(placement !== side && theirs.order !== order);
});

test("readers who let nobody in are a reason an ad with another company's code got less, once the site waits for them", async () => {
	const { sqlite, day, look, flight, other } = await auditing();
	for (const one of DAYS) day(one, 1000, { [flight]: 200, [other]: 800 });
	sqlite.prepare("UPDATE creatives SET needs = '755' WHERE id = (SELECT creative_id FROM flights WHERE id = ?)").run(flight);
	sqlite.exec("UPDATE sites SET holds = 0");
	assert.ok(!why(await look()).some(([reason]) => reason === "consent"));
	sqlite.exec("UPDATE sites SET holds = 1");
	const one = await look();
	assert.deepEqual(why(one), [["consent", 9]]);
	assert.match(tellReasons(one), /loads files from another company, and not every reader agreed/);
});
