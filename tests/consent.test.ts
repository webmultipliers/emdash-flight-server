/** Consent: an ad with another company's code waits for the reader, everything else goes on, and a tag has only what is left. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { ANYONE, lets, needed, readCompanies, readSaid } from "../src/flight/consent.ts";
import { decide } from "../src/flight/decide.ts";
import { coded, weighAll } from "../src/flight/html.ts";
import { inspect } from "../src/flight/inspect.ts";
import { splitOf, readAsked, report } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { dropTags, history } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const TAG = '<script src="https://ads.partner.example/t.js"></script>';
const WHO = { said: "any", gpc: false, country: "FR" } as const;

test("a reader lets a company in, or doesn't", () => {
	assert.ok(lets("", { ...WHO, said: "no", gpc: true }), "nothing to allow");
	assert.ok(lets("755", WHO) && lets("?", WHO) && lets("?", ANYONE));
	assert.ok(lets("12,755", { ...WHO, said: [12, 755, 9] }));
	assert.ok(!lets("12,755", { ...WHO, said: [755] }));
	assert.ok(!lets("?", { ...WHO, said: [755] }), "nobody can allow one without a number by its number");
	assert.ok(!lets("755", { ...WHO, said: "no" }) && !lets("755", { ...WHO, gpc: true }));
	// Without a tool it depends on where they are.
	const none = { ...WHO, said: "none" as const };
	assert.ok(!lets("755", none) && !lets("755", { ...none, country: "GB" }) && !lets("755", { ...none, country: "" }));
	assert.ok(lets("755", { ...none, country: "US" }));
	assert.deepEqual([undefined, "yes", "any", "none", [755, "x", -1]].map(readSaid), ["no", "no", "any", "none", [755]]);
});

test("the companies of an ad are typed, and found in its code", () => {
	const typed = readCompanies("Partner.example 755, fonts.example none");
	assert.deepEqual(typed, { companies: "partner.example 755,fonts.example none", bad: null });
	assert.equal(readCompanies("partner 755").bad, "partner 755");
	assert.equal(readCompanies("partner.example 755 756").bad, "partner.example 755 756");
	assert.equal(needed(["ads.partner.example", "fonts.example"], typed.companies), "755");
	assert.equal(needed(["ads.partner.example", "other.example"], typed.companies), "755,?".split(",").sort().join());
	assert.equal(needed([], "hidden.example 9"), "9", "one that only a script loads can be named");
	assert.equal(needed([], ""), "");
});

/** A sponsor's text ad with 25%, a tag, and a house ad. */
async function selling(steps: object = { fill_1: "network", fill_2: "house" }) {
	const its = await setUp();
	const { db, sqlite, site, sponsor, placement } = its;
	await add(db, "placements", { formats: ["text", "html"], ...steps }, placement);
	const own = await add(db, "orders", { sponsor_id: String(sponsor), kind: "house", status: "authorized", payment: "", starts: "2027-01-01", ends: "" });
	const html = async (more: object = {}) => {
		const values = await coded(
			db,
			null,
			{ sponsor_id: String(sponsor), format: "html", sponsored: "Partner", alt: "An ad", url: "https://n.example/", html: TAG, ...more },
			NOW,
		);
		return add(db, "creatives", values as never);
	};
	const run = (order: number, creative: number, tier: string, more: object = {}) =>
		add(db, "flights", {
			...{ order_id: String(order), creative_id: String(creative), placement_id: String(placement), tier, share: 1, starts: "2027-01-01", ends: "" },
			...more,
		});
	const ask = async (consent?: unknown, random = 0, gpc = false) => {
		const body = { v: 1, site: "shop", placements: [{ id: "top" }], ...(consent !== undefined && { consent }) };
		const answer = await decide(
			db,
			body,
			"https://shop.example",
			NOW,
			() => {},
			() => random,
			false,
			"FR",
			gpc,
		);
		const [one] = answer?.placements as { format?: string }[];
		return one.format ?? "nothing";
	};
	return { ...its, own, html, run, ask, site, sqlite };
}

test("a tag shows where nobody bought, only to readers who let the company in, and the next step has the rest", async () => {
	const { db, placement, own, html, run, ask, creative, flight } = await selling();
	await add(db, "flights", { voice: 25 }, flight);
	const tag = await run(own, await html({ companies: "partner.example 755" }), "network");
	const house = await run(own, creative, "house");
	assert.equal(await ask([755], 0.1), "text", "what was sold goes first");
	assert.equal(await ask([755], 0.9), "html");
	for (const said of ["no", "none", [12], undefined]) assert.equal(await ask(said, 0.9), "text");
	assert.equal(await ask("any", 0.9, true), "text", "Global Privacy Control");
	// The operator can let it show without asking, in this placement.
	await add(db, "placements", { consent: false }, placement);
	assert.equal(await ask("no", 0.9), "html");
	await add(db, "placements", { consent: true }, placement);

	const tested = await inspect(db, await everything(db), { placement, consent: "no" }, NOW);
	assert.equal(tested?.asks, true);
	assert.deepEqual(tested?.companies, [755]);
	assert.equal(tested?.flights.find((one) => one.id === tag)?.reason, "consent");
	assert.equal(tested?.flights.find((one) => one.id === house)?.chance, 0.75);
	const allowed = await inspect(db, await everything(db), { placement, consent: "755" }, NOW);
	assert.equal(allowed?.flights.find((one) => one.id === tag)?.chance, 0.75);
	const shown = JSON.stringify(
		screen({ view: "test" }, await everything(db), { changes: [], days: [], images: [], tested } as never, "https://ads.example", NOW),
	);
	assert.match(shown, /The reader didn’t let the company in/);
});

test("one press takes tags out of every placement at once, and a form from before can't bring them back", async () => {
	const { db, sqlite, placement, own, html, run, ask, flight, creative } = await selling();
	await add(db, "flights", { voice: 25 }, flight);
	await run(own, await html(), "network");
	await run(own, creative, "house");
	assert.equal(await ask("any", 0.9), "html");
	const page = async () =>
		JSON.stringify(screen({ view: "placements", id: placement }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.match(await page(), /tags-off.*|Words for your privacy policy/);
	assert.equal(await dropTags(db, ACTOR, NOW), 1);
	assert.equal(await ask("any", 0.9), "text");
	const row = sqlite.prepare("SELECT fill_1, fill_2, fill_3 FROM placements WHERE id = ?").get(placement);
	assert.deepEqual({ ...row }, { fill_1: "house", fill_2: "", fill_3: "" });
	assert.match((await history(db, "placements", placement))[0].what, /what fills it first from “network” to “house”/i);
	assert.doesNotMatch(await page(), /tags-off/);
	assert.equal(await dropTags(db, ACTOR, NOW), 0);
});

test("a sold ad with another company's code waits only where the site says so", async () => {
	const { db, sqlite, site, placement, order, html, run, ask, flight } = await selling({ fill_1: "house" });
	await add(db, "flights", { enabled: false }, flight);
	const ad = await html({ companies: "partner.example 755" });
	const sold = await run(order, ad, "paid", { voice: 100 });
	assert.equal(await ask("no"), "nothing", "a new site waits");
	assert.equal(await ask([755]), "html");
	// A site from before goes on as it was, until someone says.
	sqlite.exec("UPDATE sites SET holds = 2");
	assert.equal(await ask("no"), "html");
	const look = async () =>
		JSON.stringify(screen({ view: "overview" }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.match(await look(), /load code from other companies before readers agree/);
	await add(db, "sites", { label: "Partner" }, site);
	assert.match(await look(), /before readers agree/, "changing something else says nothing about it");
	await add(db, "sites", { holds: false }, site);
	assert.doesNotMatch(await look(), /before readers agree/);
	assert.equal(await ask("no"), "html");
	await add(db, "sites", { holds: true }, site);
	assert.equal(await ask("no"), "nothing");
	// Whoever's code needs nothing never waits.
	const free = await coded(db, ad, { companies: "partner.example none" }, NOW);
	assert.equal(free.needs, "");
	await add(db, "creatives", free as never, ad);
	assert.equal(await ask("no"), "html");
	// What a form says it needs is never taken, and an ad from before is looked at once.
	assert.ok(!("needs" in (await coded(db, ad, { needs: "", name: "x" }, NOW))));
	sqlite.prepare("UPDATE creatives SET needs = '', companies = '' WHERE id = ?").run(ad);
	await weighAll(db);
	assert.equal(sqlite.prepare("SELECT needs FROM creatives WHERE id = ?").get(ad)?.needs, "?");
	assert.ok(placement && sold);
});

test("reports count a tag apart from what was sold and from the site's own ads", async () => {
	const { db, sqlite, site, placement, own, html, run } = await selling();
	const ad = await html();
	const tag = await run(own, ad, "network");
	sqlite.exec(`
		INSERT INTO requests (day, placement_id, requests, filled) VALUES ('2027-01-05', ${placement}, 100, 40);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', ${placement}, ${tag}, ${site}, ${ad}, 40, 10, 1);
	`);
	const { path } = await report(db, readAsked({}, "2027-01-10"));
	assert.deepEqual(splitOf(path[0]), { sold: 0, house: 0, affiliate: 0, network: 40, thanks: 0, nothing: 60, lost: 0 });
});
