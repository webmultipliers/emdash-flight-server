/** What a server says about itself: the media kit for visitors, and the guide for whoever is signed in. */

import "./platform.ts";

import assert from "node:assert/strict";
import { test } from "node:test";

import type { Reader } from "../src/flight/handbook.ts";
import { linksOf } from "../src/flight/links.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { esc } from "../src/flight/shell.ts";
import type { Person } from "../src/flight/staff.ts";
import { add, NOW, setUp } from "./helpers.ts";

const { handbook } = await import("../src/flight/handbook.ts");
const { mediaKit } = await import("../src/flight/kit.ts");

const SERVER = "https://ads.test";
const docs = {
	implementation: {
		title: "For developers",
		html: '<pre>&lt;script src="https://sponsors.example.com/example-magazine/flight.js">&lt;div data-flight="article-sidebar"></pre>',
		headings: [],
	},
	admin: { title: "The admin", html: "<p>Sign in.</p>", headings: [] },
};

async function serving() {
	const records = await setUp();
	const { db, site, placement } = records;
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	const pack = await add(db, "packages", { name: "Top <b>week</b>", placements: [String(placement)], days: 7, amount: "300", currency: "usd" });
	const kit = async (key: string | null = null, person?: Person) => (await mediaKit(db, key, NOW, SERVER, person)).text();
	const guide = async (path: string, person: Person = {}) => {
		const reader: Reader = { db, person, server: SERVER, now: NOW, docs, emails: false };
		return (await handbook(path, reader))?.text();
	};
	return { ...records, other, pack, kit, guide, sell: (change = {}) => add(db, "sites", { selling: true, ...change }, site) };
}

test("visitors see nothing of a site until its page for sponsors is on", async () => {
	const { kit, sell } = await serving();
	const closed = await kit("shop");
	assert.ok(closed.includes("Sign in") && !closed.includes("Shop") && !closed.includes("Other"));
	// Whoever works here can look at it first.
	const looked = await kit("shop", {});
	assert.ok(looked.includes("Only you see this") && looked.includes("Sponsor Shop"));
	assert.ok(!(await kit("shop", { job: "sell", sites: [2] })).includes("Shop"));

	await sell();
	assert.ok((await kit()).includes("Sponsor Shop"));
	assert.ok(!(await kit("other")).includes("Other"));
	await sell({ enabled: false });
	assert.ok(!(await kit()).includes("Shop"));
});

test("the media kit has what is on offer, and no sponsor, tier or count that wasn’t meant for it", async () => {
	const { kit, sell, sqlite, db, pack, placement, flight, creative, site } = await serving();
	await sell({ pitch: "Read by <i>cooks</i>." });
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-09', ${placement}, ${flight}, ${site}, ${creative}, 4321, 3210, 7)`,
	);
	const page = await kit();
	assert.ok(page.includes(esc("Top <b>week</b>")));
	assert.ok(page.includes("$300") && page.includes(esc("<i>cooks")) && !page.includes("<i>cooks"));
	for (const secret of ["Northwind", "4,321", "3,210"]) assert.ok(!page.includes(secret), secret);
	await add(db, "packages", { history: true }, pack);
	const counted = await kit();
	assert.ok(counted.includes("4,321") && counted.includes("3,210") && !counted.includes("Northwind"));
});

test("what was tried in the media kit is in the request form, as text", async () => {
	const { sell, db, pack } = await serving();
	await sell();
	const query = new URLSearchParams({ package: String(pack), format: "text", sponsored: '"><script>x', desc: "Fast hosting.", ctatext: "y".repeat(400) });
	const answer = await sponsorPage(
		new Request(`${SERVER}/shop/sponsor?${query}`),
		db,
		"shop",
		undefined,
		async () => "one",
		async () => false,
		NOW,
		undefined as never,
	);
	const page = await answer.text();
	assert.equal(answer.status, 200);
	assert.ok(page.includes("Fast hosting.") && !page.includes("<script>x") && !page.includes("y".repeat(100)));
});

test("the guide describes this server, with its own code and what runs", async () => {
	const { guide } = await serving();
	assert.ok((await guide(""))?.includes("One flight is live"));
	const websites = await guide("websites");
	assert.ok(websites?.includes(`${SERVER}/shop/flight.js`) && websites.includes(esc('data-flight="top"')));
	assert.ok((await guide("ads"))?.includes("Northwind"));
	for (const path of ["sponsors", "selling", "counting", "server"]) assert.ok(await guide(path), path);
	const doc = await guide("docs/implementation");
	assert.ok(doc?.includes(`${SERVER}/shop/flight.js`) && doc.includes('data-flight="top"'));
	assert.ok(doc?.includes("The examples have") && !(await guide("docs/admin"))?.includes("The examples have"));
	for (const path of ["nope", "sponsors/99", "sponsors/x", "sponsors/1/2", "websites/1", "docs", "docs/nope", "docs/constructor", "constructor"])
		assert.equal(await guide(path), undefined, path);
});

test("a sponsor’s section has their booking and links, for whoever may have them", async () => {
	const { guide, sponsor, order, other, site, db } = await serving();
	const path = `sponsors/${sponsor}`;
	const { order: key, results } = await linksOf(db, order);
	const has = (page: string | undefined) => [page?.includes("Managed hosting."), page?.includes(String(key)) && page.includes(String(results))];
	assert.deepEqual(has(await guide(path)), [true, true]);
	assert.deepEqual(has(await guide(path, { job: "sell", sites: [site] })), [true, true]);
	assert.deepEqual(has(await guide(path, { job: "read" })), [true, false]);
	// Someone who works on another site only doesn’t learn that there is such a sponsor.
	const elsewhere: Person = { job: "sell", sites: [other] };
	assert.equal(await guide(path, elsewhere), undefined);
	for (const page of ["", "websites", "ads", "sponsors", "selling", "counting", "server"]) {
		const said = await guide(page, elsewhere);
		assert.ok(said && !said.includes("Northwind") && !said.includes("shop"), page);
	}
	assert.ok((await guide("server"))?.includes("Backup") && !(await guide("server", { job: "read" }))?.includes("/backup"));
});
