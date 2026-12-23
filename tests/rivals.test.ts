/** Competitors: sponsors with a category in common, who never show on one page together. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { rivals } from "../src/flight/availability.ts";
import { CATEGORIES, decide } from "../src/flight/decide.ts";
import { inspect } from "../src/flight/inspect.ts";
import { screen } from "../src/flight/screens.ts";
import { load, type Values } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";
import { book } from "../src/flight/store.ts";

const ORIGIN = "https://shop.example";
type Shown = { keep: boolean; token?: string; fields?: { sponsored: string } };

/** Northwind has the header. Contoso competes with them and has the sidebar, where Fabrikam, who sells something else, splits the rest. */
async function page(voices: { top?: number; side?: number } = {}) {
	const records = await setUp();
	const { db, site, sponsor, flight, placement } = records;
	await add(db, "sponsors", { categories: "Web  Hosting, email" }, sponsor);
	await add(db, "flights", { voice: voices.top ?? 0 }, flight);
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", selector: "" });
	const deal = async (sponsored: string, more: Values = {}) => {
		const { id } = await book(
			db,
			{
				...{ sponsored, desc: "Hello.", ctatext: "See it", url: "https://example.com/", kind: "paid", starts: "2027-01-01", ends: "2027-01-31" },
				...{ share: 1, placements: [side], ...more },
			},
			ACTOR,
			NOW,
		);
		const all = await load(db);
		return { order: id, sponsor: all.orders.find((one) => one.id === id)!.sponsor_id, flight: all.flights.find((one) => one.order_id === id)!.id };
	};
	const contoso = await deal("Contoso", { voice: voices.side ?? 0 });
	await add(db, "sponsors", { categories: "web hosting" }, contoso.sponsor);
	const fabrikam = await deal("Fabrikam");
	await add(db, "sponsors", { categories: "furniture" }, fabrikam.sponsor);
	const ask = async (ids: (string | [string, string])[], random = 0, shown: string[] = []) => {
		const placements = ids.map((one) => (typeof one === "string" ? { id: one } : { id: one[0], token: one[1] }));
		const answer = await decide(db, { v: 1, site: "shop", keys: [], device: "phone", placements, shown }, ORIGIN, NOW, undefined, () => random);
		return answer?.placements as Shown[];
	};
	return { ...records, side, contoso, fabrikam, ask, placement };
}

const names = (answers: Shown[]) => answers.map((one) => one.fields?.sponsored ?? (one.keep ? "stays" : "nothing"));

test("two sponsors of one category never show on a page together, however it asks", async () => {
	const { db, sponsor, contoso, ask } = await page();
	for (const random of [0, 0.4, 0.6, 0.99]) assert.deepEqual(names(await ask(["top", "side"], random)), ["Northwind", "Fabrikam"]);
	assert.deepEqual(names(await ask(["side", "top"], 0)), ["Contoso", "nothing"], "nothing decides who goes first but the page");
	assert.deepEqual(names(await ask(["side"], 0)), ["Contoso"], "alone it has its part");

	// A placement that asks later knows what is there from its token.
	const [top] = await ask(["top"]);
	assert.deepEqual(names(await ask(["side"], 0, [top.token as string])), ["Fabrikam"]);
	assert.deepEqual(names(await ask([["top", top.token as string], "side"], 0)), ["stays", "Fabrikam"]);
	assert.deepEqual(names(await ask(["side"], 0, ["made up"])), ["Contoso"]);

	await add(db, "sponsors", { categories: "gardening" }, contoso.sponsor);
	const both = await ask(["top", "side"], 0);
	assert.deepEqual(names(both), ["Northwind", "Contoso"]);
	// Told apart later, the first stays and the second makes room at the next question.
	await add(db, "sponsors", { categories: "Gardening, WEB hosting" }, contoso.sponsor);
	assert.deepEqual(
		names(
			await ask([
				["top", both[0].token as string],
				["side", both[1].token as string],
			]),
		),
		["stays", "Fabrikam"],
	);
	await add(db, "sponsors", { categories: "" }, sponsor);
	assert.deepEqual(names(await ask(["top", "side"], 0)), ["Northwind", "Contoso"]);
});

test("whoever was sold the most of the traffic goes first, wherever their placement is", async () => {
	const { ask } = await page({ side: 100 });
	for (const random of [0, 0.99]) assert.deepEqual(names(await ask(["top", "side"], random)), ["nothing", "Contoso"]);
	const other = await page({ top: 60, side: 50 });
	assert.deepEqual(names(await other.ask(["side", "top"], 0)), ["Fabrikam", "Northwind"]);
});

test("a sponsor doesn't compete with themselves, and the categories cost nothing where there are none", async () => {
	const { db, sqlite, side, order, creative, contoso, fabrikam, sponsor, ask } = await page();
	await add(db, "flights", {
		order_id: String(order),
		creative_id: String(creative),
		placement_id: String(side),
		tier: "paid",
		voice: 100,
		share: 1,
		enabled: true,
	});
	assert.deepEqual(names(await ask(["top", "side"], 0)), ["Northwind", "Northwind"]);
	const plan = sqlite.prepare(`EXPLAIN QUERY PLAN ${CATEGORIES}`).all() as { detail: string }[];
	assert.match(plan[0].detail, /COVERING INDEX sponsors_categories/);
	for (const id of [contoso.sponsor, fabrikam.sponsor, sponsor]) await add(db, "sponsors", { categories: "" }, id);
	assert.equal(sqlite.prepare(CATEGORIES).all().length, 0);
});

test("a test of a request says who steps aside, and why", async () => {
	const { db, side, sponsor, contoso } = await page();
	const all = await load(db);
	assert.equal(all.sponsors.find((one) => one.id === sponsor)?.categories, "email,web hosting");
	const tested = (await inspect(db, all, { placement: side, beside: String(sponsor) }, NOW))!;
	const [first, last] = tested.flights;
	assert.deepEqual([first.chance, last.id, last.reason], [1, contoso.flight, "rival"]);
	const drawn = JSON.stringify(screen({ view: "test" }, all, { changes: [], days: [], images: [], tested }, "https://ads.example", NOW));
	assert.ok(drawn.includes("they have a category in common") && drawn.includes("Northwind (email, web hosting)"));
	assert.equal((await inspect(db, all, { placement: side }, NOW))?.flights[0].chance, 0.5);
});

test("competitors who were both sold a share of voice are named on their bookings", async () => {
	const { db, flight, contoso, fabrikam, site } = await page({ top: 50, side: 50 });
	const met = async (id: number) => rivals(id, await load(db), "2027-01-10");
	assert.deepEqual(
		(await met(flight)).map((one) => [one.sponsor, one.starts, one.ends]),
		[[contoso.sponsor, "2027-01-10", "2027-01-31"]],
	);
	assert.equal((await met(contoso.flight)).length, 1);
	assert.equal((await met(fabrikam.flight)).length, 0);
	assert.ok(
		JSON.stringify(screen({ view: "flights", id: flight }, await load(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW)).includes(
			"A competitor has the same days",
		),
	);
	await add(db, "sites", { pages: "/a/*\n/b/*" }, site);
	await add(db, "flights", { pages: ["/a/*"] }, flight);
	await add(db, "flights", { pages: ["/b/*"] }, contoso.flight);
	assert.equal((await met(flight)).length, 0, "on other pages they never meet");
});
