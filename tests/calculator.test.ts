import assert from "node:assert/strict";
import { test } from "node:test";

import { estimate, numberIn, told } from "../website/cost.ts";

const TIERS = { day: 30_000, free: 900_000, fee: 5, paid: 3_300_000, more: 0.9, until: 15_000_000, beyond: 4.2 };
const price = (ads: number) => Number(estimate(TIERS, ads, 1).price.toFixed(4));

test("each rate is only for the ads past its step, on top of the plan", () => {
	assert.deepEqual([0, 900_000, 900_001, 3_300_000].map(price), [0, 0, 5, 5]);
	assert.equal(price(4_300_000), 5.9);
	assert.equal(price(15_000_000), 15.53);
	assert.equal(price(16_000_000), 19.73);
});

test("the room left is in pageviews, by the ads on each", () => {
	assert.deepEqual(estimate(TIERS, 100_000, 3), { ads: 300_000, plan: 0, price: 0, room: 200_000 });
	assert.equal(estimate(TIERS, 900_000, 1).room, 0);
	assert.equal(estimate(TIERS, 20_000_000, 1).room, undefined);
});

test("it is said in plain words", () => {
	assert.equal(told(TIERS, 100_000, 1).summary, "You’re well within the free plan.");
	assert.equal(told(TIERS, 850_000, 1).summary, "You fit in the free plan, but a busy day could go past it.");
	assert.equal(told(TIERS, 1_000_000, 2).summary, "You’ll pay $5 a month.");
	assert.equal(told(TIERS, 7_000_000, 1).summary, "You’ll pay roughly $8 to $9 a month.");
	assert.equal(told(TIERS, 7_000_000, 1).price, "$8.33");
	assert.equal(told(TIERS, 100_000_000, 1).summary, "You’ll pay roughly $373 a month.");
});

test("pageviews are read as people type them", () => {
	for (const typed of ["1200000", "1,200,000", "1.200.000", "1 200 000", "1.2m", "1.2 million", "1200k"]) assert.equal(numberIn(typed), 1_200_000, typed);
	for (const typed of ["", "many", "-5", "1.2.3", "k"]) assert.equal(numberIn(typed), undefined, typed);
});
