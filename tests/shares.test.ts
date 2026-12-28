/** Who gets a part of what orders earned: never more than all of it, and a closed month never changes. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { renew } from "../src/flight/billing.ts";
import { closeMonths, earned, type Line } from "../src/flight/earned.ts";
import { forgetPayee, type Placed, setShare, type Share, sharing, splitUp } from "../src/flight/shares.ts";
import { remove } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;
const line = (amount: number, more: Partial<Line> = {}): Line => ({ order_id: 1, month: "2027-04", of: "2027-04", amount, currency: "USD", why: "", ...more });
const share = (payee_id: number, percent: number, more: Partial<Share> = {}): Share => ({
	...{ id: payee_id, payee_id, record: "placement", record_id: 7, part: percent * 100, starts: "2027-01-01" },
	...more,
});
const order = (more: Partial<Placed> = {}): Map<number, Placed> =>
	new Map([[1, { id: 1, starts: "2027-04-01", ends: "2027-04-30", package_id: 0, placements: [7], mentions: 0, ...more }]]);
const amounts = (...given: Parameters<typeof splitUp>) => splitUp(...given).map((one) => [one.payee_id, one.amount]);

test("a share is a percent, and what doesn't divide stays with the operator", () => {
	assert.deepEqual(amounts([line(100)], [share(1, 33.33), share(2, 33.33), share(3, 33.34)], order()), [
		[1, 33],
		[2, 33],
		[3, 33],
	]);
});

test("one that starts, changes or ends within a month counts for its days", () => {
	const lines = [share(1, 50, { starts: "2027-04-16" }), share(2, 10), share(2, 0, { id: 9, starts: "2027-04-11" })];
	assert.deepEqual(amounts([line(30000)], lines, order()), [
		[2, 1000],
		[1, 7500],
	]);
	// Only the order's own days count.
	assert.deepEqual(amounts([line(30000)], lines, order({ starts: "2027-04-16" })), [[1, 15000]]);
});

test("a package's shares come before its placements', and a price counts alike for each spot", () => {
	const lines = [share(1, 50), share(2, 20, { record: "package", record_id: 3 })];
	assert.deepEqual(amounts([line(1000)], lines, order({ package_id: 3 })), [[2, 200]]);
	assert.deepEqual(amounts([line(1000)], lines, order({ package_id: 4 })), [[1, 500]]);
	assert.deepEqual(amounts([line(1000)], lines, order({ placements: [7, 8], mentions: 2 })), [[1, 125]]);
});

test("a package's shares hold only on their own days, and the placements' on the others", () => {
	const pack = { record: "package", record_id: 3 } as const;
	const lines = [share(1, 50), share(2, 20, { ...pack, starts: "2027-04-16" }), share(2, 0, { ...pack, id: 9, starts: "2027-05-01" })];
	const long = order({ package_id: 3, starts: "2027-03-01", ends: "2027-05-31" });
	const month = (of: string) => amounts([line(3000, { of, month: of })], lines, long);
	assert.deepEqual(month("2027-03"), [[1, 1500]], "before it");
	assert.deepEqual(month("2027-04"), [
		[2, 300],
		[1, 750],
	]);
	assert.deepEqual(month("2027-05"), [[1, 1500]], "after it");
	const priced = line(3000, { flights: [{ placement: 7, amount: 3000, starts: "2027-04-01", ends: "2027-04-30" }] });
	assert.deepEqual(amounts([priced], lines, long), [
		[2, 300],
		[1, 750],
	]);
});

async function running() {
	const its = await setUp();
	const { db, sqlite } = its;
	await add(db, "orders", { kind: "comp" }, its.order);
	const id = await add(db, "orders", { ...its.orderValues, amount: "900", starts: "2027-01-01", ends: "2027-03-31" });
	const flight = await add(db, "flights", { ...its.flightValues, order_id: String(id), starts: "2027-01-01", ends: "2027-03-31" });
	const give = (values: Record<string, unknown>, day = "2027-01-10") =>
		setShare(db, { of: `placement:${its.placement}`, name: "Ana", percent: "20", starts: "2027-01-01", ...values }, day.slice(0, 7), ACTOR, at(day));
	const due = async (day: string) => (await earned(db, { sponsor: 0, to: day }, at(day))).dues.map((one) => [one.month, one.of, one.amount]);
	const change = async (values: Record<string, string>, day: string) => {
		const before = sqlite.prepare("SELECT MAX(id) AS id FROM changes").get()?.id as number;
		await add(db, "orders", values, id);
		sqlite.prepare("UPDATE changes SET at = ? WHERE id > ?").run(at(day), before);
	};
	return { ...its, id, flight, give, due, change };
}

test("what was due in a closed month stays, whatever the share is later", async () => {
	const { db, give, due, change, id, flight } = await running();
	await closeMonths(db, NOW);
	await give({});
	assert.deepEqual(await due("2027-01-20"), [["2027-01", "2027-01", 6200]]);
	assert.deepEqual(await due("2027-02-05"), [
		["2027-01", "2027-01", 6200],
		["2027-02", "2027-02", 5600],
	]);
	await assert.rejects(give({ percent: "50" }, "2027-02-06"), /closed/);
	await give({ percent: "50", starts: "2027-02-01" }, "2027-02-06");
	assert.deepEqual(await due("2027-02-07"), [
		["2027-01", "2027-01", 6200],
		["2027-02", "2027-02", 14000],
	]);
	// Half the price takes back half of what January gave.
	await change({ amount: "450" }, "2027-02-08");
	assert.deepEqual(await due("2027-02-09"), [
		["2027-01", "2027-01", 6200],
		["2027-02", "2027-02", 7000],
		["2027-02", "2027-01", -3100],
	]);
	await closeMonths(db, at("2027-04-05"));
	await change({ status: "draft" }, "2027-04-06");
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", id, ACTOR, NOW);
	const all = await due("2027-04-07");
	assert.equal(
		all.reduce((sum, one) => sum + Number(one[2]), 0),
		0,
		"an order that is gone leaves nothing due",
	);
});

test("nobody gives away more than all of it, on any day, or twice at once", async () => {
	const { db, give, placement } = await running();
	await give({ percent: "60" });
	await assert.rejects(give({ name: "Ben", percent: "40.01" }), /more than 100% .*January 1/);
	await give({ name: "Ben", percent: "40" });
	await give({ name: "ana", percent: "10", starts: "2027-03-01" });
	assert.equal((await sharing(db, "2027-01", NOW)).payees.length, 2, "a name is one person however it is typed");
	await assert.rejects(give({ name: "Cy", percent: "30" }), /100%/);
	await give({ name: "Cy", percent: "50", starts: "2027-03-01" });
	const both = await Promise.allSettled([give({ name: "Di", percent: "0.5", of: "placement:1" }), give({ percent: "1", starts: "2027-03-02" })]);
	assert.ok(both.some((one) => one.status === "rejected"));
	for (const percent of ["", "-1", "101", "1.234", "x"]) await assert.rejects(give({ percent }), /percent/);
	await assert.rejects(give({ of: "placement:999" }), /Choose/);
	await assert.rejects(give({ name: "Zoe", percent: "0" }), /no share/);
	await give({ name: "Cy", percent: "0", starts: "2027-04-01" });
	await assert.rejects(give({ percent: "20", starts: "2026-12-31" }), /months before are closed/);
	await assert.rejects(remove(db, "placements", placement, ACTOR, NOW), /in use/);
});

test("a name can go, and what was due stays", async () => {
	const { db, give, due } = await running();
	await give({});
	await forgetPayee(db, 1);
	assert.equal((await sharing(db, "2027-01", NOW)).payees[0].name, "");
	assert.equal((await due("2027-01-20")).length, 1);
	await assert.rejects(forgetPayee(db, 1), /gone already/);
});

test("an order booked from a package knows it, and so does its renewal", async () => {
	const { db, sqlite, order } = await setUp();
	sqlite.prepare("UPDATE orders SET package_id = 3 WHERE id = ?").run(order);
	const { id } = await renew(db, order, { starts: "2027-06-01" }, ACTOR, NOW);
	assert.equal(sqlite.prepare("SELECT package_id FROM orders WHERE id = ?").get(id)?.package_id, 3);
});

test("a flight that ends within a month counts for its own days, and a share from after it has no part", () => {
	const flights = [
		{ placement: 7, amount: 1000, starts: "2027-04-01", ends: "2027-04-10" },
		{ placement: 8, amount: 3000, starts: "2027-04-11", ends: "2027-04-30" },
	];
	const parts = [share(1, 50, { starts: "2027-04-06" }), share(2, 10, { record_id: 8, starts: "2027-04-01" })];
	assert.deepEqual(amounts([line(4000, { flights })], parts, order({ placements: [7, 8] })), [
		[1, 250],
		[2, 300],
	]);
});
