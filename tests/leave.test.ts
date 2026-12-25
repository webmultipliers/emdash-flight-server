/** Coming from Google Ad Manager and Paved, and leaving for Revive: what each gets, and that what left comes back. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { chooseFor, importing, importNow, readImport, undoImport } from "../src/flight/import.ts";
import { fileOf, leaving } from "../src/flight/leave.ts";
import { screen } from "../src/flight/screens.ts";
import { startOf } from "../src/flight/time.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";

const report = readFileSync(new URL("./fixtures/google.csv", import.meta.url), "utf8");
const typed = (text: string) => new TextEncoder().encode(text);
const SERVER = "https://ads.example";
type Db = Parameters<typeof importing>[0];

async function waits(db: Db) {
	const { waiting } = await importing(db, NOW);
	assert.ok(waiting);
	return waiting;
}
const why = (left: { what: string; why: string }[], what: string) =>
	left
		.filter((one) => one.what.includes(what))
		.map((one) => one.why)
		.join(" ");

test("a report of Google Ad Manager becomes sponsors, orders and flights, as drafts", async () => {
	const { db, sqlite } = await setUp();
	const kept = storage();
	await readImport(db, typed(report), ACTOR, NOW);
	const { id, plan, origin } = await waits(db);
	assert.equal(origin, "google");
	assert.deepEqual(
		plan.asks.places?.map((one) => one.name),
		["Header", "Side / Box", "Foot / Box"],
		"two of one name are told apart",
	);
	assert.match(why(plan.left, "Open auction"), /Google sells ad exchange itself/);
	assert.match(why(plan.left, "Rakes in HTML"), /Third party/);
	assert.match(why(plan.left, "Side / Box"), /turned off.*how often one reader sees it \(3 impressions per day\)/);
	assert.match(why(plan.left, "Foot / Box"), /stops after 400 clicks/);
	assert.match(why(plan.left, "Every picture"), /holds none/);
	assert.match(why(plan.left, "Whom each"), /targeting/);
	assert.match(why(plan.left, "1 sponsorship"), /share of voice/);
	const shown = JSON.stringify(
		screen({ view: "backup" }, await everything(db), { changes: [], days: [], images: [], imports: await importing(db, NOW) }, SERVER, NOW),
	);
	for (const words of ["Import from Google Ad Manager", "Ad unit “Side / Box”", "Make this placement", "$1,040.00", "Move to Revive Adserver"])
		assert.ok(shown.includes(words), words);
	assert.doesNotMatch(shown, /Time zone of the days/);

	// The header is a placement here already, and the foot isn't wanted.
	await chooseFor(db, id, { site: "1", "place:header": "1", "place:foot box": "none" });
	assert.match(why((await waits(db)).plan.left, "Foot / Box"), /You chose/);
	await importNow(db, id, ACTOR, NOW);
	const all = await everything(db);
	const spring = all.orders.find((one) => one.name === "Acme spring");
	// 27 days of $20, and 100,000 views at $5 for a thousand.
	assert.deepEqual([spring?.kind, spring?.status, spring?.starts, spring?.ends], ["paid", "draft", "2027-01-05", "2027-02-28"]);
	assert.deepEqual([spring?.amount, spring?.currency, spring?.reference], [104000, "USD", "PO-77"]);
	const its = all.flights.filter((one) => one.order_id === spring?.id).sort((a, b) => b.voice - a.voice);
	assert.deepEqual(
		its.map((one) => [one.placement_id === 1, one.voice, one.goal, one.enabled, one.more !== ""]),
		[
			[true, 100, 0, 1, false],
			[false, 0, 100000, 0, true],
		],
	);
	const own = all.orders.find((one) => one.name === "Own ads");
	assert.deepEqual([own?.kind, own?.ends, own?.amount], ["house", "", null]);
	const side = all.placements.find((one) => one.name === "Side / Box");
	assert.deepEqual([side?.key, side?.formats, side?.sizes, side?.site_id], ["side-box", "banner", "300x250", 1]);
	assert.equal(all.sponsors.find((one) => one.name === "Acme & Sons")?.contact, "ann@acme.example");
	assert.equal(all.flights.filter((one) => one.enabled && all.orders.some((order) => order.id === one.order_id && order.status === "authorized")).length, 1);

	await undoImport(db, kept, id, ACTOR, NOW);
	assert.deepEqual({ ...sqlite.prepare("SELECT (SELECT COUNT(*) FROM orders) o, (SELECT COUNT(*) FROM sponsors) s").get() }, { o: 1, s: 1 });
});

test("a report is read by the names its API uses, and one that lacks something says what", async () => {
	const { db } = await setUp();
	const api = "Dimension.ADVERTISER_NAME,Dimension.ORDER_NAME,Dimension.LINE_ITEM_NAME,Dimension.LINE_ITEM_TYPE,DimensionAttribute.LINE_ITEM_START_DATE_TIME";
	const end =
		"DimensionAttribute.LINE_ITEM_END_DATE_TIME,DimensionAttribute.LINE_ITEM_COST_TYPE,DimensionAttribute.LINE_ITEM_COST_PER_UNIT,Dimension.AD_UNIT_NAME";
	const row = "Acme,Spring,Side,PRICE_PRIORITY,2027-01-05T00:00:00-05:00,2027-01-31T23:59:00-05:00,CPM,0,Side";
	await readImport(db, typed(`${api},${end}\n${row}\n`), ACTOR, NOW);
	const { plan } = await waits(db);
	const [order] = plan.rows.orders;
	assert.deepEqual([order.starts, order.ends, order.kind], ["2027-01-05", "2027-01-31", "comp"]);
	assert.equal(plan.rows.flights[0].tier, "paid");
	await assert.rejects(
		readImport(db, typed("Order,Line item,Line item type\nSpring,Side,Standard\n"), ACTOR, NOW),
		/lacks these dimensions: Advertiser, Line item start date/,
	);
	const slashes = `Advertiser,Order,Line item,Line item start date\nAcme,Spring,Side,03/04/2027\n`;
	await assert.rejects(readImport(db, typed(slashes), ACTOR, NOW), /read two ways, such as “03\/04\/2027”/);
});

test("a spreadsheet of one's own is still one", async () => {
	const { db } = await setUp();
	await readImport(db, typed("Advertiser,Order,Placement,Start,End\nAcme,Spring,Top,2027-02-01,2027-02-28\n"), ACTOR, NOW);
	assert.equal((await waits(db)).origin, "sheet");
});

test("Paved's list brings its sponsors, and says each booking that stays", async () => {
	const { db } = await setUp();
	const list =
		"Advertiser,Format,Status,Due By,Run Date\nAcme,Sponsored Email,Approved,2027-01-02,2027-01-05\nacme,Dedicated Email,Live,2027-02-02,2027-02-05\nBoats,Sponsored Post,Live,,2027-02-07\n";
	await readImport(db, typed(list), ACTOR, NOW);
	const { id, origin, plan } = await waits(db);
	assert.equal(origin, "paved");
	assert.deepEqual([plan.rows.sponsors.length, plan.rows.orders.length], [2, 0]);
	assert.match(why(plan.left, "Row 2, Acme, Sponsored Email, 2027-01-05"), /newsletter/);
	assert.match(why(plan.left, "Boats, Sponsored Post"), /Add the post/);
	const shown = JSON.stringify(
		screen({ view: "backup" }, await everything(db), { changes: [], days: [], images: [], imports: await importing(db, NOW) }, SERVER, NOW),
	);
	assert.doesNotMatch(shown, /Show it with these/, "it asks nothing");
	assert.equal(await importNow(db, id, ACTOR, NOW), 2);
	await assert.rejects(
		readImport(db, typed("Newsletter Name,Send Date,Raw Impressions,Clicks,Earnings,eCPM\nNews,2027-01-05,100,2,1.50,15\n"), ACTOR, NOW),
		/names no sponsor/,
	);
});

test("a day starts at midnight where it is, also when the clocks change", () => {
	const at = (day: string, zone: string) => new Date(startOf(day, zone) * 1000).toISOString();
	assert.equal(at("2027-01-05", "America/New_York"), "2027-01-05T05:00:00.000Z");
	assert.equal(at("2027-03-14", "America/New_York"), "2027-03-14T05:00:00.000Z");
	assert.equal(at("2027-03-15", "America/New_York"), "2027-03-15T04:00:00.000Z");
	assert.equal(at("2027-01-05", "Asia/Kolkata"), "2027-01-04T18:30:00.000Z");
});

/** A server with what Revive holds, and with what it doesn't. */
async function leavingServer() {
	const { db, sqlite } = await setUp();
	const side = await add(db, "placements", { site_id: "1", name: "Side", key: "side", formats: "banner", sizes: "300x250" });
	const both = await add(db, "placements", { site_id: "1", name: "Both", key: "both", formats: "text,image" });
	const sponsor = await add(db, "sponsors", {
		name: "Sam's \\ Boats",
		contact: "Sam sam@boats.example\nPat pat@boats.example [billing]",
		notes: "Pays late\nCall 'first' 🚤",
	});
	const banner = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		name: "Boat",
		format: "banner",
		url: "https://boats.example/?a=1&b=2",
		alt: "A boat",
	});
	sqlite.prepare("UPDATE creatives SET img = 'boat.png', img_width = 300, img_height = 250 WHERE id = ?").run(banner);
	const words = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		name: "Words",
		sponsored: "Boats",
		desc: "Buy a boat.",
		url: "https://boats.example/",
	});
	const order = {
		sponsor_id: String(sponsor),
		name: "Boats",
		kind: "paid",
		status: "authorized",
		starts: "2027-02-01",
		ends: "2027-02-28",
		amount: "500",
		currency: "EUR",
	};
	const show = await add(db, "orders", order);
	const flight = {
		order_id: String(show),
		creative_id: String(banner),
		placement_id: String(side),
		tier: "paid",
		share: 1,
		starts: "2027-02-01",
		ends: "2027-02-28",
	};
	await add(db, "flights", { ...flight, voice: "50" });
	await add(db, "flights", { ...flight, creative_id: String(words), placement_id: String(both), goal: "20000", countries: "US" });
	const old = await add(db, "orders", { ...order, name: "Old", kind: "house", status: "cancelled", amount: "", starts: "2026-12-01", ends: "2027-12-31" });
	await add(db, "flights", {
		...flight,
		order_id: String(old),
		creative_id: String(words),
		placement_id: String(both),
		tier: "house",
		starts: "2026-12-01",
		ends: "",
	});
	return { db, sqlite };
}

test("what leaves for Revive comes back the same, or the list says what doesn't", async () => {
	const { db } = await leavingServer();
	const { sql, made, left } = await leaving(db, SERVER, NOW);
	assert.deepEqual(
		made.map((one) => `${one.what} ${one.many}`),
		["Websites 1", "Zones 5", "Advertisers 2", "Campaigns 4", "Banners 4"],
	);
	assert.equal(fileOf(NOW), `revive-${new Date(NOW * 1000).toISOString().slice(0, 10)}.sql`);
	for (const [what, says] of [
		["Boats", /price is on the first/],
		["Boats", /no share of voice/],
		["Old", /no cancelled/],
		["Whom “Boats” is for in Both", /countries US/],
		["Both", /becomes two/],
		["Words", /in several campaigns/],
		["Prices in USD, EUR", /one currency/],
		["Every picture", /Upload each/],
		["Sam's", /one contact/],
	] as const)
		assert.match(why(left, what), says, what);
	// Each thing on the list is in the file too, as a comment.
	for (const one of left) assert.ok(sql.includes(`-- ${one.what}`), one.what);

	const back = await setUp();
	back.sqlite.exec("DELETE FROM flights; DELETE FROM orders; DELETE FROM creatives; DELETE FROM placements; DELETE FROM sponsors; DELETE FROM sites");
	await readImport(back.db, typed(sql), ACTOR, NOW);
	const { id } = await waits(back.db);
	await chooseFor(back.db, id, { time_zone: "America/New_York", currency: "EUR" });
	await importNow(back.db, id, ACTOR, NOW);
	const [before, after] = [await everything(db), await everything(back.db)];
	assert.deepEqual([after.sites[0].name, after.sites[0].domains], ["Shop", ["shop.example"]]);
	const [was, is] = [before, after].map((all) => all.sponsors.find((one) => one.name === "Sam's \\ Boats"));
	assert.match(is?.contact ?? "", /^Sam, sam@boats.example$/);
	assert.ok(is?.notes.startsWith("Pays late\nCall 'first'"), was?.notes);
	assert.ok(is?.notes.includes("Contact: Pat, pat@boats.example"));
	const order = after.orders.find((one) => one.name === "Boats");
	assert.deepEqual([order?.kind, order?.status, order?.starts, order?.ends, order?.amount], ["paid", "draft", "2027-02-01", "2027-02-28", 50000]);
	assert.deepEqual([after.orders.find((one) => one.name === "Old")?.status, after.orders.find((one) => one.name === "Old")?.kind], ["completed", "house"]);
	const goal = after.flights.find((one) => one.goal > 0);
	assert.deepEqual([goal?.goal, goal?.starts, goal?.ends], [20000, "2027-02-01", "2027-02-28"]);
	const [banner, first] = [before, after].map((all) => all.creatives.find((one) => one.name === "Boat"));
	assert.deepEqual([first?.url, first?.alt, first?.format], [banner?.url, banner?.alt, "banner"]);
	assert.equal(after.creatives.find((one) => one.name === "Words")?.desc, "Buy a boat.");
	assert.deepEqual(after.placements.map((one) => `${one.key} ${one.formats} ${one.sizes}`).sort(), [
		"both text ",
		"both-text text ",
		"side banner 300x250",
		"top text ",
		"top-text text ",
	]);
	assert.ok(after.orders.every((one) => one.status !== "authorized"));
});

test("an empty server leaves without a word too much", async () => {
	const { db, sqlite } = await setUp();
	sqlite.exec("DELETE FROM flights; DELETE FROM orders; DELETE FROM creatives; DELETE FROM placements; DELETE FROM sponsors; DELETE FROM sites");
	const { sql } = await leaving(db, SERVER, NOW);
	assert.doesNotMatch(sql, /INSERT/);
});
