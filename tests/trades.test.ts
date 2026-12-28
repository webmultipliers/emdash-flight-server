/** Orders that aren't paid with money: what they and what was received for them are worth, apart from cash. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { dealOf, orderPrice } from "../src/flight/agreements.ts";
import { renew } from "../src/flight/billing.ts";
import { money, trades } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { history, type Order, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const YEAR = { sponsor: 0, from: "2027-01-01", to: "2027-12-31" };

async function books() {
	const records = await setUp();
	const { db, sponsor } = records;
	const make = (more: Values) =>
		add(db, "orders", { sponsor_id: String(sponsor), kind: "comp", status: "authorized", payment: "", starts: "2027-02-01", ends: "2027-02-28", ...more });
	const all = () => everything(db);
	return { ...records, make, all };
}

test("cash, trades and what was given free are lines of their own, and each currency too", async () => {
	const { make, all } = await books();
	await make({ amount: "200", trade: "Two mentions", trade_value: "150" });
	await make({ amount: "100", trade: "A booth", currency: "usd" });
	await make({ amount: "80", currency: "eur", trade_value: "70" });
	await make({ amount: "40" });
	await make({});
	await make({ kind: "paid" });
	await make({ kind: "house" });
	await make({ status: "draft", amount: "9999" });
	const lines = money(await all(), YEAR);
	assert.deepEqual(
		lines.map(({ what, orders, amount, received }) => [what, orders, amount, received]),
		[
			["Cash", 1, "1250.50 USD", ""],
			["Cash", 1, "No price", ""],
			["Trades", 1, "80.00 EUR", "70.00 EUR"],
			["Trades", 2, "300.00 USD", "150.00 USD, and 1 without a value"],
			["Given free", 1, "40.00 USD", ""],
			["Given free", 1, "No value stated", ""],
		],
	);
	assert.ok(!JSON.stringify(lines).includes(" 0.00") && lines.every((one) => one.what === "Cash" || one.paid === ""));
	assert.equal(trades(await all(), YEAR).length, 3);
	assert.equal(trades(await all(), { ...YEAR, to: "2027-01-31" }).length, 0);
});

test("a trade says what it brings, and only an order that isn't paid is one", async () => {
	const { db, make, all, order } = await books();
	const id = await make({ trade: "Two mentions", trade_value: "150" });
	const find = async (which: number) => (await all()).orders.find((one) => one.id === which) as Order;
	assert.equal(orderPrice(await find(id)), "No money. In return: Two mentions");
	const records = await everything(db);
	const before = dealOf(await find(id), records);
	assert.notEqual(dealOf({ ...(await find(id)), trade: "One mention" }, records), before, "the sponsor is asked again");
	assert.equal(dealOf({ ...(await find(id)), trade_value: 1 }, records), before, "what it is worth is the operator's own");

	// Only a comp order trades. What was typed before its kind changed is no trade.
	await add(db, "orders", { trade: "Left over" }, order);
	assert.equal(orderPrice(await find(order)), "$1,250.50");
	assert.equal(trades(await all(), YEAR).length, 1);
	assert.equal(dealOf({ ...(await find(order)), trade: "" }, records), dealOf(await find(order), records));

	await assert.rejects(add(db, "orders", { trade_value: "lots" }, id), /what you got for it is worth as a number/);
	await add(db, "orders", { trade_value: "175.5" }, id);
	assert.match((await history(db, "orders", id))[0].what, /worth of what was received from “150.00” to “175.50”/i);
});

test("a renewal trades the same again, and a make-good trades nothing", async () => {
	const { db, make, all, creative, placement } = await books();
	const id = await make({ amount: "200", trade: "Two mentions", trade_value: "150" });
	await add(db, "flights", { order_id: String(id), creative_id: String(creative), placement_id: String(placement), tier: "paid", starts: "2027-02-01" });
	const next = await renew(db, id, { starts: "2027-03-01" }, ACTOR, NOW);
	const good = await renew(db, id, { starts: "2027-04-01", free: true }, ACTOR, NOW);
	const find = async (which: number) => (await all()).orders.find((one) => one.id === which) as Order;
	assert.deepEqual([(await find(next.id)).trade, (await find(next.id)).trade_value], ["Two mentions", 15000]);
	assert.deepEqual([(await find(good.id)).trade, (await find(good.id)).trade_value, (await find(good.id)).amount], ["", null, null]);
});

test("the report lists what was received, and says where nobody stated a value", async () => {
	const { db, make } = await books();
	await make({ name: "Swap", trade: "Two mentions" });
	const shown = {
		...{ ...YEAR, rows: [], more: false, refused: [], aside: [], hosted: 0, path: [], links: [], pages: [] },
		total: { served: 0, seen: 0, clicks: 0, seconds: 0, timed: 0 },
	};
	const drawn = JSON.stringify(
		screen({ view: "finances" }, await everything(db), { changes: [], days: [], report: shown } as never, "https://ads.example", NOW),
	);
	assert.ok(drawn.includes("Two mentions") && drawn.includes("No value stated") && drawn.includes("never added together"));
});
