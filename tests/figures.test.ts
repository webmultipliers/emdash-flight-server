/** Numbers an operator adds to an order's results: how they are read, whose they are, and that nothing else counts them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { dropFigure, figuresOf, keepFigure, readFigure } from "../src/flight/figures.ts";
import { rows } from "../src/flight/feeds.ts";
import { linksOf } from "../src/flight/links.ts";
import { report } from "../src/flight/report.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, remove } from "../src/flight/store.ts";
import { ACTOR, NOW, setUp } from "./helpers.ts";
import "./platform.ts";

const VIEWS = { name: "Page views", number: "48,210", starts: "2027-01-02", ends: "2027-01-09", source: "our analytics <b>" };

test("a number says what it is, for which days that have been, and where it is from", () => {
	assert.deepEqual(readFigure(VIEWS, "2027-01-10"), { ...VIEWS, number: 48210 });
	assert.deepEqual([readFigure({ ...VIEWS, number: "2.5" }, "2027-01-10").number, readFigure({ ...VIEWS, ends: "" }, "2027-01-10").ends], [2.5, "2027-01-02"]);
	for (const [wrong, says] of [
		[{ ends: "2027-01-11" }, /have been/],
		[{ ends: "2027-01-01" }, /before the first/],
		[{ number: "many" }, /digits/],
		[{ number: "-4" }, /digits/],
		[{ name: "" }, /what the number is/],
		[{ source: " " }, /where the number is from/],
	] as const)
		assert.throws(() => readFigure({ ...VIEWS, ...wrong }, "2027-01-10"), says);
});

test("a sponsor sees it as the operator's, and nothing counted changes", async () => {
	const { db, order, sqlite, site, placement, flight, creative } = await setUp();
	sqlite
		.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', ?, ?, ?, ?, 900, 800, 37)")
		.run(site, placement, flight, creative);
	const counted = async () =>
		JSON.stringify([
			await report(db, { sponsor: 0, from: "2027-01-01", to: "2027-01-09" }),
			await rows(db, "results", { from: "2027-01-01", to: "2027-01-09" }, false, NOW),
		]);
	const before = await counted();
	await keepFigure(db, order, null, VIEWS, ACTOR, NOW);
	assert.equal(await counted(), before);
	const { results } = await linksOf(db, order);
	const open = async () =>
		(await orderPage(new Request(`https://ads.example/results/${results}`), db, "results", String(results), async () => false, NOW)).text();
	const html = await open();
	assert.match(html, /What Shop says[\s\S]*Page views[\s\S]*From: our analytics &#60;b&#62;[\s\S]*48,210[\s\S]*didn’t count these/);

	const [one] = await figuresOf(db, { order });
	await keepFigure(db, order, one.id, { ...VIEWS, number: "50000" }, ACTOR, NOW);
	assert.match(await open(), /50,000/);
	await assert.rejects(keepFigure(db, order + 1, one.id, VIEWS, ACTOR, NOW), /gone/);
	await dropFigure(db, order, one.id, ACTOR, NOW);
	assert.doesNotMatch(await open(), /What Shop says/);
	const said = (await history(db, "orders", order)).map((each) => each.what).slice(0, 3);
	assert.match(said[2], /^Number of ours added: “Page views”, 48,210/);
	assert.match(said[1], /^Number of ours changed: .*48,210.* is now .*50,000/);
	assert.match(said[0], /^Number of ours removed/);
});

test("connected tools read them apart from results, and they go with the order", async () => {
	const { db, order, flight } = await setUp();
	await keepFigure(db, order, null, VIEWS, ACTOR, NOW);
	const [one] = await rows(db, "figures", { from: "2027-01-01", to: "2027-01-31" }, false, NOW);
	assert.deepEqual([one.order_id, one.name, one.number, one.source], [order, "Page views", 48210, VIEWS.source]);
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	assert.deepEqual(await figuresOf(db, {}), []);
});
