/** Coming from another ad server: what a file becomes, bringing it here, and taking it back. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { chooseFor, fetchPictures, importing, importNow, putAway, readImport, tidyImports, undoImport } from "../src/flight/import.ts";
import { readSql } from "../src/flight/imports/revive.ts";
import { correspond } from "../src/flight/letters.ts";
import { screen } from "../src/flight/screens.ts";
import type { Order } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const typed = (text: string) => new TextEncoder().encode(text);

/** A picture as a server sends one, or an error. */
function png(): Uint8Array<ArrayBuffer> {
	const data = new Uint8Array(100);
	data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(data.buffer).setUint32(16, 300);
	new DataView(data.buffer).setUint32(20, 250);
	return data;
}

const SERVER = "https://ads.example";

/** With `source.json`, what waits has what Revive's files never do, such as pages and hours, and is from a server that isn't read any more. */
async function reading(name: "revive.sql" | "source.json") {
	const records = await setUp();
	const kept = storage();
	const { db, sqlite } = records;
	await readImport(db, file("revive.sql"), ACTOR, NOW);
	if (name === "source.json") sqlite.prepare("UPDATE imports SET origin = 'gone', source = ?").run(new TextDecoder().decode(file(name)));
	const look = async () => {
		const { waiting } = await importing(db, NOW);
		assert.ok(waiting);
		return waiting;
	};
	const { id } = await look();
	const asked: string[] = [];
	const get = (async (url: string) => {
		asked.push(url);
		return url.includes("own") ? new Response("gone", { status: 404 }) : new Response(png());
	}) as unknown as typeof fetch;
	return { ...records, shelf: kept, shelved: kept.sqlite, id, look, asked, get };
}

const counts = (sqlite: { prepare: (sql: string) => { get: () => unknown } }) =>
	["sites", "placements", "sponsors", "creatives", "orders", "flights"].map(
		(table) => (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n,
	);

test("nothing is imported by reading a file, and it says what would come", async () => {
	const { sqlite, look, db } = await reading("source.json");
	assert.deepEqual(counts(sqlite), [1, 1, 1, 1, 1, 1]);
	const { plan } = await look();
	assert.deepEqual(
		Object.values(plan.rows).map((rows) => rows.length),
		[1, 2, 1, 2, 1, 2],
	);
	assert.deepEqual(plan.asks, { currency: false, pictures: false });
	const said = JSON.stringify(plan.left);
	assert.match(said, /Made of blocks”","why":"It was built from blocks of its own/);
	assert.match(said, /in Aside","why":"It comes turned off, because this can’t be kept as it was: at most 500 a day/);
	assert.match(said, /category:news/);
	assert.doesNotMatch(said, /Thrown|Gone/);
	const shown = JSON.stringify(
		screen({ view: "backup" }, await everything(db), { changes: [], days: [], images: [], imports: await importing(db, NOW) }, "https://ads.example", NOW),
	);
	for (const words of ["Import from another ad server", "Nothing is imported yet", "Garden & Home", "Acme & Sons", "Acme spring", "€750.50", "Import this"])
		assert.ok(shown.includes(words), words);
});

test("records come as they were, but as a draft", async () => {
	const { db, id, shelf, get, asked } = await reading("source.json");
	assert.equal(await importNow(db, id, ACTOR, NOW), 9);
	const all = await everything(db);
	const site = all.sites.find((one) => one.name === "Garden & Home");
	assert.deepEqual([site?.key, site?.domains, site?.letters], ["garden-home", ["garden.example"], ""]);
	assert.deepEqual(
		site?.pages.map((one) => one.key),
		["category:tools", "/seeds", "/"],
	);
	const order = all.orders.find((one) => one.name === "Acme spring") as Order;
	assert.deepEqual([order.status, order.amount, order.currency, order.payment, order.ends], ["draft", 75050, "EUR", "paid", "2027-02-05"]);
	const [post, header] = all.flights.filter((one) => one.order_id === order.id);
	assert.deepEqual([header.enabled, header.pages, header.share, header.tier], [1, "category:tools", 3, "paid"]);
	assert.deepEqual([post.enabled, post.pages, post.weekdays, post.hours], [0, "/seeds,/", "mon,tue", "9-17"]);
	assert.equal(all.creatives.find((one) => one.name === "Spring text")?.desc, "Spades & forks.");

	assert.equal(await fetchPictures(db, shelf, id, SERVER, ACTOR, NOW, get), 0);
	assert.deepEqual(asked, ["https://garden.example.com/uploads/spade.png"]);
	const picture = (await everything(db)).creatives.find((one) => one.name === "Spring picture");
	assert.deepEqual([picture?.img_width, picture?.alt, shelf.files.has(picture?.img ?? "")], [300, "A spade", true]);
	await assert.rejects(importNow(db, id, ACTOR, NOW), /imported or put away already/);
});

test("Revive's campaigns, banners and zones become orders, ads and flights", async () => {
	const { db, id, look, shelf, get } = await reading("revive.sql");
	assert.deepEqual((await look()).plan.asks, { currency: true, pictures: true });
	await assert.rejects(chooseFor(db, id, { time_zone: "Mars", currency: "EUR", pictures: "" }), /time zone/);
	await assert.rejects(chooseFor(db, id, { time_zone: "UTC", currency: "EU", pictures: "" }), /currency/);
	await assert.rejects(chooseFor(db, id, { time_zone: "UTC", currency: "EUR", pictures: "images" }), /in full/);
	await chooseFor(db, id, { time_zone: "America/New_York", currency: "EUR", pictures: "https://ads.harbour.example.com/images/" });

	const { left } = (await look()).plan;
	const why = (what: string) =>
		left
			.filter((one) => one.what.includes(what))
			.map((one) => one.why)
			.join(" ");
	assert.match(why("A script"), /HTML/);
	assert.match(why("Nowhere"), /no web address/);
	assert.match(why("Zone “Pop”"), /pop-up/);
	assert.match(why("price of Campaign “Old, by click”"), /for each click/);
	assert.match(why("Flight of “Everywhere”"), /turned off.*delivery rules/);
	assert.match(why("Flight of “Old, by click”"), /cookie; it stops after 500 clicks/);
	assert.match(why("“Off now” in Side bar"), /off there/);

	await importNow(db, id, ACTOR, NOW);
	const all = await everything(db);
	const sponsor = all.sponsors.find((one) => one.name === "Sam's Boats; Ltd");
	assert.deepEqual([sponsor?.contact, sponsor?.notes], ["Sam, sam@boats.example", 'Pays (late), "often"\nCall first']);
	const [show, house, old] = ["Boat show", "Everywhere", "Old, by click"].map((name) => all.orders.find((one) => one.name === name) as Order);
	assert.deepEqual([show.kind, show.status, show.starts, show.ends, show.amount, show.currency], ["paid", "draft", "2027-01-05", "2027-01-31", 50000, "EUR"]);
	assert.deepEqual([house.kind, house.starts, house.ends, house.amount], ["house", "2027-01-10", "", null]);
	assert.deepEqual([old.status, old.ends], ["completed", "2026-01-31"]);
	const its = all.flights.filter((one) => one.order_id === show.id);
	assert.equal(its.length, 2, "one for each zone");
	const side = its.find((one) => one.more !== "");
	assert.deepEqual([side?.turns, side?.more.endsWith(":1"), side?.goal, side?.enabled], [2, true, 100000, 1]);
	assert.equal(all.creatives.find((one) => one.name === "Boat words")?.desc, "Boats, 'cheap'.");
	const placements = all.placements.filter((one) => one.name !== "Top").map((one) => [one.key, one.formats, one.sizes]);
	assert.deepEqual(placements, [
		["any-size", "banner", "728x90"],
		["side-bar", "banner", "300x250"],
		["words", "text", ""],
	]);

	assert.equal(await fetchPictures(db, shelf, id, SERVER, ACTOR, NOW, get), 0);
	const { finished } = await importing(db, NOW);
	assert.match(
		JSON.stringify(finished[0].made.left),
		/Our own","why":"Its server answered with an error \(404\)\. Upload it here yourself: https:\/\/ads\.harbour\.example\.com\/images\/own\.png/,
	);
	assert.equal(finished[0].made.fetched.length, 3);
});

test("what is here already is used, and isn't changed", async () => {
	const { db, id, look, sqlite } = await reading("source.json");
	const site = await add(db, "sites", { name: "Mine", key: "mine", domains: "garden.example", time_zone: "Asia/Tokyo" });
	const placement = await add(db, "placements", { site_id: String(site), name: "Head", key: "category-header" });
	const sponsor = await add(db, "sponsors", { name: "ACME & sons" });
	const { plan } = await look();
	assert.equal(plan.used.length, 3);
	assert.match(JSON.stringify(plan.left), /category:tools isn’t a page on Mine’s list yet/);
	const before = counts(sqlite);
	await importNow(db, id, ACTOR, NOW);
	const all = await everything(db);
	assert.equal(all.sites.find((one) => one.id === site)?.time_zone, "Asia/Tokyo");
	assert.ok(all.flights.some((one) => one.placement_id === placement && one.enabled === 0));
	assert.ok(all.orders.some((one) => one.sponsor_id === sponsor));

	await undoImport(db, storage(), id, ACTOR, NOW);
	assert.deepEqual(counts(sqlite), before, "what was here stays");
});

test("a picture is opened only on the public web, wherever its server sends that on to", async () => {
	const { db, id, shelf } = await reading("source.json");
	await importNow(db, id, ACTOR, NOW);
	const asked: string[] = [];
	const get = (async (url: string, init: RequestInit) => {
		asked.push(`${init.redirect} ${url}`);
		return new Response(null, { status: 302, headers: { Location: asked.length > 1 ? "http://192.168.0.1/spade.png" : "/new/spade.png" } });
	}) as unknown as typeof fetch;
	assert.equal(await fetchPictures(db, shelf, id, SERVER, ACTOR, NOW, get), 0);
	assert.deepEqual(asked, ["manual https://garden.example.com/uploads/spade.png", "manual https://garden.example.com/new/spade.png"]);
	assert.equal(shelf.files.size, 0);
});

test("an import is taken back whole, with its pictures, or not at all", async () => {
	const { db, id, shelf, get, sqlite, shelved } = await reading("revive.sql");
	await chooseFor(db, id, { time_zone: "UTC", currency: "USD", pictures: "https://ads.harbour.example.com/images" });
	const before = counts(sqlite);
	await importNow(db, id, ACTOR, NOW);
	await fetchPictures(db, shelf, id, SERVER, ACTOR, NOW, get);
	const after = counts(sqlite);
	const all = await everything(db);
	const order = all.orders.find((one) => one.name === "Boat show") as Order;
	const flight = all.flights.find((one) => one.order_id === order.id);

	await recordPayment(db, order.id, { amount: "5", day: "2027-01-10", reference: "", back: false }, ACTOR, NOW);
	await assert.rejects(undoImport(db, shelf, id, ACTOR, NOW), new RegExp(`in use: order #${order.id} has a payment`));
	sqlite.exec("DELETE FROM payments");
	sqlite.exec(
		`INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served) VALUES ('2027-01-10', ${all.placements.find((one) => one.id === flight?.placement_id)?.site_id}, ${flight?.placement_id}, ${flight?.id}, ${flight?.creative_id}, 1)`,
	);
	await assert.rejects(undoImport(db, shelf, id, ACTOR, NOW), new RegExp(`flight #${flight?.id} was counted`));
	assert.deepEqual(counts(sqlite), after, "nothing went");
	assert.equal(shelf.files.size, 3);

	sqlite.exec("DELETE FROM totals");
	assert.equal(
		await undoImport(db, shelf, id, ACTOR, NOW),
		after.reduce((sum, many, at) => sum + many - before[at], 0),
	);
	assert.deepEqual(counts(sqlite), before);
	assert.equal(shelf.files.size, 0);
	assert.equal((shelved.prepare("SELECT COUNT(*) AS n FROM media").get() as { n: number }).n, 0);
	await assert.rejects(undoImport(db, shelf, id, ACTOR, NOW), /undone already/);
	assert.ok((await importing(db, NOW)).finished[0].undone);

	// A new record never gets a number that was used.
	const next = await add(db, "sponsors", { name: "Next" });
	assert.ok(next > Math.max(...all.sponsors.map((one) => one.id)));
});

test("no sponsor is emailed about what was imported", async () => {
	const { db, id, sqlite } = await reading("source.json");
	const garden = { name: "Garden", key: "garden", domains: "garden.example", pages: "category:tools Tools", time_zone: "UTC" };
	const site = await add(db, "sites", { ...garden, letters: "auto", reply_to: "me@garden.example" });
	sqlite.exec("INSERT INTO meta (key, value) VALUES ('server', 'https://ads.example') ON CONFLICT DO NOTHING");
	await correspond(db, NOW);
	await importNow(db, id, ACTOR, NOW);
	await correspond(db, NOW + 60);
	const letters = sqlite.prepare("SELECT kind, status FROM letters WHERE site_id = ?").all(site);
	assert.equal(letters.length, 1, "it is known, so it isn't written later either");
	assert.ok(
		letters.every((one) => one.status === "skipped"),
		JSON.stringify(letters),
	);
});

test("a file that can't be read says what to send instead, and one that waits is forgotten", async () => {
	const { db, id, sqlite } = await reading("source.json");
	const wrong: [Uint8Array, RegExp][] = [
		[new Uint8Array([0x1f, 0x8b, 8]), /compressed/],
		[typed("PK\u0003\u0004"), /\.zip/],
		[typed("<rss><channel>"), /isn’t one this can read/],
		[typed("INSERT INTO `wp_posts` VALUES (1);"), /isn’t one this can read/],
		[typed("id\n1\n2"), /isn’t one this can read/],
	];
	for (const [data, why] of wrong) await assert.rejects(readImport(db, data, ACTOR, NOW), why);
	const waits = () => (sqlite.prepare("SELECT COUNT(*) AS n FROM imports").get() as { n: number }).n;
	assert.equal(waits(), 1, "the one before still waits");
	await readImport(db, file("revive.sql"), ACTOR, NOW);
	assert.equal(waits(), 1);
	await assert.rejects(importNow(db, id, ACTOR, NOW), /imported or put away/);
	await tidyImports(db, NOW + 6 * 86400);
	assert.equal(waits(), 1);
	await tidyImports(db, NOW + 8 * 86400);
	assert.equal(waits(), 0);
	await readImport(db, file("revive.sql"), ACTOR, NOW);
	await putAway(db, (await importing(db, NOW)).waiting?.id ?? 0);
	assert.equal(waits(), 0);
});

test("the reader takes what the program writes, and gives up on what it doesn't", () => {
	const head = "INSERT INTO campaigns (campaignid) VALUES (1);\n";
	const read = (values: string) => readSql(`${head}INSERT INTO "clients" ("clientid", "clientname") VALUES ${values}`)?.clients;
	assert.deepEqual(read("(1, 'a\\\\'), (2, 'it''s; (x)'), (-3, NULL), (4, 0x41);"), [
		{ clientid: "1", clientname: "a\\" },
		{ clientid: "2", clientname: "it's; (x)" },
		{ clientid: "-3", clientname: null },
		{ clientid: "4", clientname: "0x41" },
	]);
	assert.deepEqual(read("(1, 'cut off"), []);
	assert.equal(readSql("INSERT INTO wp_clients (a) VALUES (1);"), null);
	const many = Array.from({ length: 3 }, (_, index) => `INSERT INTO clients (clientid) VALUES (${index});`).join("\n");
	assert.equal(readSql(`${head}${many}`)?.clients.length, 3);
});

test("a file with nothing but empty lines is refused at once", async () => {
	const { db } = await setUp();
	const began = performance.now();
	for (const line of ["\n", "        \n", "\r\n"]) await assert.rejects(readImport(db, typed(line.repeat(200_000)), ACTOR, NOW), /isn’t one this can read/);
	assert.equal(readSql(`${"   \n".repeat(200_000)}INSERT INTO campaigns (campaignid) VALUES (1);`), null);
	// It took minutes when each empty line read all those behind it.
	assert.ok(performance.now() - began < 10_000);
});
