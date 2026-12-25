/** Who is never beside whom: competitors, and an order that has the whole page. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { held, rivals } from "../src/flight/availability.ts";
import { renew } from "../src/flight/billing.ts";
import { CATEGORIES, decide } from "../src/flight/decide.ts";
import { inspect } from "../src/flight/inspect.ts";
import { packageOpenings } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { book, type Values } from "../src/flight/store.ts";
import { everything, ACTOR, add, NOW, setUp } from "./helpers.ts";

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
		const all = await everything(db);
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

test("whoever is thanked is on the page as anyone is, and an order with the whole page is drawn once", async () => {
	const { db, placement, side, sponsor, order, contoso, fabrikam, ask } = await page({ top: 50 });
	for (const one of [placement, side]) await add(db, "placements", { fill_1: "thanks", fill_2: "", fill_3: "" }, one);
	await add(db, "sponsors", { listed: true }, fabrikam.sponsor);
	// Contoso competes with Northwind, and is the only one with an ad in the side.
	await add(db, "flights", { voice: 50 }, contoso.flight);
	await add(db, "flights", { enabled: false }, fabrikam.flight);
	await add(db, "orders", { whole: true }, order);
	await book(
		db,
		{
			...{ sponsor_id: String(sponsor), sponsored: "Northwind", desc: "Hello.", ctatext: "See it", url: "https://example.com/", kind: "paid" },
			starts: "2027-01-01",
			ends: "2027-01-31",
			voice: 50,
			placements: [side],
		},
		ACTOR,
		NOW,
	);
	const all = await everything(db);
	for (const one of all.orders.filter((each) => each.sponsor_id === sponsor)) await add(db, "orders", { whole: true }, one.id);
	await add(db, "sponsors", { listed: true }, sponsor);
	const drawn = async (values: number[]) => {
		const next = [...values];
		const answer = await decide(
			db,
			{ v: 1, site: "shop", keys: [], device: "phone", placements: [{ id: "top" }, { id: "side" }], shown: [] },
			ORIGIN,
			NOW,
			undefined,
			() => next.shift() ?? 0,
		);
		return (answer?.placements ?? []) as (Shown & { format?: string; fields?: { sponsors?: { name: string }[] } })[];
	};
	// It won, so it has both.
	assert.deepEqual(names(await drawn([0, 0])), ["Northwind", "Northwind"]);
	// It lost, and the thank-you names it: it gets no second try in the other placement.
	const lost = await drawn([0.99, 0, 0]);
	const named = lost.flatMap((one) => one.fields?.sponsors?.map((each) => each.name) ?? []);
	assert.ok(named.includes("Northwind"));
	assert.ok(!lost.some((one) => one.fields?.sponsored), "neither it, nor its competitor beside the thank-you");
	const token = lost.find((one) => one.format === "thanks")?.token as string;
	assert.deepEqual(names(await ask(["side"], 0, [token])), ["nothing"], "also when the other placement asks later");
});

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
		starts: "2027-01-01",
		ends: "2027-01-31",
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
	const all = await everything(db);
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
	const met = async (id: number) => rivals(id, await everything(db), "2027-01-10");
	assert.deepEqual(
		(await met(flight)).map((one) => [one.sponsor, one.starts, one.ends]),
		[[contoso.sponsor, "2027-01-10", "2027-01-31"]],
	);
	assert.equal((await met(contoso.flight)).length, 1);
	assert.equal((await met(fabrikam.flight)).length, 0);
	assert.ok(
		JSON.stringify(screen({ view: "flights", id: flight }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW)).includes(
			"A competitor has the same days",
		),
	);
	await add(db, "sites", { pages: "/a/*\n/b/*" }, site);
	await add(db, "flights", { pages: ["/a/*"] }, flight);
	await add(db, "flights", { pages: ["/b/*"] }, contoso.flight);
	assert.equal((await met(flight)).length, 0, "on other pages they never meet");
});

/** Contoso has the whole page, with a flight in both placements, and the others are as they were. */
async function whole(voice: number, side = 0) {
	const its = await page({ side });
	const all = await everything(its.db);
	await add(its.db, "sponsors", { categories: "" }, its.contoso.sponsor);
	await add(its.db, "orders", { status: "paused" }, its.contoso.order);
	const { id } = await book(
		its.db,
		{
			...{ sponsored: "Adventure", desc: "Hello.", ctatext: "See it", url: "https://example.com/", kind: "paid", starts: "2027-01-01", ends: "2027-01-31" },
			...{ share: 1, voice, whole: true, placements: all.placements.map((one) => one.id) },
		},
		ACTOR,
		NOW,
	);
	return { ...its, whole: id };
}

test("an order with the whole page is in every placement, or in none", async () => {
	const all = await whole(100);
	for (const random of [0, 0.5, 0.99]) assert.deepEqual(names(await all.ask(["side", "top"], random)), ["Adventure", "Adventure"]);
	const half = await whole(50);
	for (const [random, shown] of [
		[0, ["Adventure", "Adventure"]],
		[0.49, ["Adventure", "Adventure"]],
		[0.51, ["Northwind", "Fabrikam"]],
		[0.99, ["Northwind", "Fabrikam"]],
	] as const)
		assert.deepEqual(names(await half.ask(["top", "side"], random)), shown, `at ${random}`);

	// Splitting the rest, it is a page out of two, and never half of one.
	const some = await whole(0);
	for (let step = 0; step < 20; step++) {
		const shown = names(await some.ask(["top", "side"], step / 20));
		assert.equal(new Set(shown.map((one) => one === "Adventure")).size, 1, shown.join());
	}
});

test("nobody shows beside a whole page's order, even where it has no flight or asks later", async () => {
	const { db, site, order, sponsor, creative, ask } = await whole(100);
	const third = await add(db, "placements", { site_id: String(site), name: "Foot", key: "foot", selector: "" });
	await add(db, "flights", {
		...{ order_id: String(order), creative_id: String(creative), placement_id: String(third), tier: "paid", voice: 0, share: 1, enabled: true },
		...{ starts: "2027-01-01", ends: "2027-01-31" },
	});
	assert.deepEqual(names(await ask(["foot", "side", "top"])), ["nothing", "Adventure", "Adventure"]);
	const [foot] = await ask(["foot"]);
	assert.deepEqual(names([foot]), ["Northwind"]);
	const token = foot.token as string;
	assert.deepEqual(names(await ask(["top", "side"], 0, [token])), ["Northwind", "Fabrikam"], "what a reader sees isn't taken away for it");
	const [top] = await ask(["top"]);
	assert.deepEqual(names(await ask(["foot", "side"], 0, [top.token as string])), ["nothing", "Adventure"]);

	const tested = (await inspect(
		db,
		await everything(db),
		{ placement: third, beside: String((await everything(db)).sponsors.find((one) => one.name === "Adventure")?.id) },
		NOW,
	))!;
	assert.equal(tested.flights[0].reason, "alone");
	assert.equal(
		(await inspect(db, await everything(db), { placement: third, beside: String(sponsor) }, NOW))?.flights[0].chance,
		1,
		"its own ads can be together",
	);
});

test("a whole page is only free when all of its placements are", async () => {
	const { db, side, placement, flight } = await page({ side: 60 });
	await add(db, "flights", { voice: 60, ends: "2027-01-20" }, flight);
	const pack = await add(db, "packages", { name: "Takeover", placements: [String(placement), String(side)], days: 7, voice: 50, whole: true });
	const all = await everything(db);
	const one = all.packages.find((each) => each.id === pack)!;
	assert.equal(one.whole, 1);
	const free = packageOpenings(one, [], all.placements, held(all, "2027-01-10"), "2027-01-10");
	assert.equal(free[0].starts, "2027-02-01", "the header is free from the 21st, and the sidebar isn't");
	const alone = packageOpenings({ ...one, placements: String(placement) }, [], all.placements, held(all, "2027-01-10"), "2027-01-10");
	assert.equal(alone[0].starts, "2027-01-21");
});

test("the bookings a whole page keeps out are named on both, and so is a placement it isn't in", async () => {
	const { db, site, order, creative, whole: id } = await whole(100);
	const third = await add(db, "placements", { site_id: String(site), name: "Foot", key: "foot", selector: "" });
	const sold = await add(db, "flights", {
		...{ order_id: String(order), creative_id: String(creative), placement_id: String(third), tier: "paid", voice: 40, share: 1, enabled: true },
		...{ starts: "2027-01-01", ends: "2027-01-31" },
	});
	const all = await everything(db);
	assert.deepEqual([...new Set(rivals(sold, all, "2027-01-10").map((one) => one.whole))], [true]);
	const drawn = JSON.stringify(screen({ view: "orders", id }, all, { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.ok(drawn.includes("Someone else is on the same pages") && drawn.includes("no flight in Foot"));
	const { id: next } = await renew(db, id, { starts: "2027-02-01", until: "", free: false }, ACTOR, NOW);
	assert.equal((await everything(db)).orders.find((one) => one.id === next)?.whole, 1, "a renewal has the whole page too");
});
