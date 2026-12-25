/** The page where a site tells its readers who sponsors it: off until it is turned on, and only the names that were chosen. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { namedOn, namedPage, namedWords } from "../src/flight/named.ts";
import { forget } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const open = (db: D1Database, key = "shop", method = "GET", many = false) =>
	namedPage(new Request(`https://ads.example/${key}/sponsors`, { method }), db, key, async () => many, NOW);

test("a site has no such page until it turns it on, and a site that is off has none", async () => {
	const { db, site, sponsor } = await setUp();
	await add(db, "sponsors", { listed: true }, sponsor);
	assert.equal((await open(db)).status, 404);
	assert.equal((await open(db, "nowhere")).status, 404);
	await add(db, "sites", { listing: true }, site);
	assert.equal((await open(db)).status, 200);
	assert.equal((await open(db, "shop", "POST")).status, 405);
	assert.equal((await open(db, "shop", "GET", true)).status, 429);
	await add(db, "sites", { enabled: false }, site);
	assert.equal((await open(db)).status, 404);
});

test("it names only the sponsors that were chosen, and nothing of what they bought", async () => {
	const { db, sqlite, site, placement, sponsor, flight, orderValues, flightValues } = await setUp();
	await add(db, "sites", { listing: true, label: "From our sponsors" }, site);
	const quiet = await add(db, "sponsors", { name: "Quiet & Co", website: "https://quiet.example/", contact: "sam@quiet.example Sam", notes: "Pays late" });
	const order = await add(db, "orders", { ...orderValues, sponsor_id: String(quiet), name: "Secret campaign" });
	const ad = await add(db, "creatives", { sponsor_id: String(quiet), sponsored: "Quiet & Co", desc: "Shh.", ctatext: "Look", url: "https://quiet.example/" });
	await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(ad) });

	// Nobody was chosen yet.
	const empty = await (await open(db)).text();
	assert.match(empty, /No sponsor is named here right now/);
	assert.doesNotMatch(empty, /Northwind|Quiet &/);

	await add(db, "sponsors", { listed: true }, sponsor);
	const page = await open(db);
	const html = await page.text();
	assert.match(html, /<h2>Sponsors now<\/h2>\s*<ul><li><a href="https:\/\/northwind\.example\/" rel="sponsored nofollow noopener">Northwind<\/a><\/li><\/ul>/);
	assert.match(html, /carries the label “From our sponsors”/);
	const main = /<main>[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
	assert.doesNotMatch(main, /Quiet|Secret|Pays late|1,250|1250|\bTop\b|\bpaid\b|2027-01|%/i, "no order, price, placement or day");
	assert.doesNotMatch(html, /<script|Earlier sponsors|Sponsor Shop/);
	assert.equal(page.headers.get("Cache-Control"), "no-store");

	// Their order is over: they are an earlier sponsor, because their ad was shown here.
	await add(db, "orders", { status: "completed" }, Number(flightValues.order_id));
	assert.deepEqual(await namedOn(db, site, "2027-01-10"), [], "an ad that never showed made nobody a sponsor");
	sqlite
		.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-05', ?, ?, ?, 1, 12)")
		.run(placement, flight, site);
	assert.deepEqual(
		(await namedOn(db, site, "2027-01-10")).map((one) => ({ ...one })),
		[{ id: 1, name: "Northwind", website: "https://northwind.example/", now: 0 }],
	);
	assert.match(await (await open(db)).text(), /No sponsor is named here right now[\s\S]*<h2>Earlier sponsors<\/h2><ul><li><a [^>]+>Northwind</);

	// Another site's page doesn't name them, and a house order names nobody.
	const other = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC", listing: true });
	assert.deepEqual(await namedOn(db, other, "2027-01-10"), []);

	// A sponsor can be a person: removing their details takes their name off.
	await forget(db, sponsor, ACTOR, NOW);
	assert.deepEqual(await namedOn(db, site, "2027-01-10"), []);
});

test("a newsletter's sponsor is one of now for 30 days", async () => {
	const { db, site, sponsor, order } = await setUp();
	await add(db, "sponsors", { listed: true }, sponsor);
	const other = await add(db, "sponsors", { name: "Adatum", listed: true });
	const theirs = await add(db, "orders", {
		sponsor_id: String(other),
		kind: "paid",
		status: "authorized",
		starts: "2026-10-01",
		ends: "2026-12-31",
		currency: "usd",
	});
	const letter = await add(db, "newsletters", { site_id: String(site), name: "Weekly", spots: "2" });
	const [old, last, next] = await Promise.all(
		["2026-11-01", "2027-01-03", "2027-01-17"].map((day) => add(db, "issues", { newsletter_id: String(letter), day })),
	);
	await add(db, "mentions", { order_id: String(theirs), issue_id: String(old), kind: "issue" });
	assert.deepEqual(
		(await namedOn(db, site, "2027-01-10")).map((one) => [one.name, one.now]),
		[
			["Northwind", 1],
			["Adatum", 0],
		],
	);
	await add(db, "mentions", { order_id: String(theirs), issue_id: String(next), kind: "issue" });
	assert.equal((await namedOn(db, site, "2027-01-10")).find((one) => one.name === "Adatum")?.now, 0, "an issue to come says nothing yet");
	await add(db, "mentions", { order_id: String(theirs), issue_id: String(last), kind: "issue" });
	assert.equal((await namedOn(db, site, "2027-01-10")).find((one) => one.name === "Adatum")?.now, 1);
	assert.equal(order > 0, true);
});

test("the page's words escape a name, drop an address that isn't one, and say what applies", () => {
	const site = { name: "Shop <b>", label: "", key: "shop", selling: true };
	const html = namedWords(site, [{ name: "A & <i>B</i>", website: "javascript:alert(1)", now: 1 }], { others: true, links: true });
	assert.match(html, /<li>A &#38; &#60;i&#62;B&#60;\/i&#62;<\/li>/);
	assert.doesNotMatch(html, /javascript:|<b>|<i>/);
	assert.match(html, /carries the label “Sponsored”/);
	assert.match(html, /can load files from other companies/);
	assert.match(html, /for about two hours at most/);
	assert.match(html, /<a href="\/shop\/sponsor">Sponsor Shop/);
	assert.match(html, /Nothing is stored on your device\./);
	assert.match(namedWords({ ...site, why: true }, [], { others: false, links: false }), /your browser remembers that for the website\. Nothing else is stored/);
	assert.match(namedWords(site, [], { others: false, links: false, closes: true }), /remembers that until you close the tab\. Nothing else is stored/);
	assert.doesNotMatch(namedWords({ ...site, selling: false }, [], { others: false, links: false }), /other companies|two hours|\/shop\/sponsor/);
});
