/** What orders earned in each month: a closed one never changes, and a later change is a correction that says why. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { closeMonths, earned, earnedLines, openMonth } from "../src/flight/earned.ts";
import { remove } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;

/** One order of $900.00 over January, February and March 2027, 90 days, so $10.00 a day. */
async function running() {
	const its = await setUp();
	const { db, sqlite } = its;
	await add(db, "orders", { kind: "comp" }, its.order);
	const id = await add(db, "orders", { ...its.orderValues, amount: "900", starts: "2027-01-01", ends: "2027-03-31" });
	const change = async (values: Record<string, string>, day: string) => {
		const before = sqlite.prepare("SELECT MAX(id) AS id FROM changes").get()?.id as number;
		await add(db, "orders", values, id);
		sqlite.prepare("UPDATE changes SET at = ? WHERE id > ?").run(at(day), before);
	};
	const shown = async (day: string, sites?: number[]) =>
		(await earned(db, { sponsor: 0, to: day }, at(day), sites)).months.map((one) => [one.month, one.own + one.changed]);
	return { ...its, id, change, shown };
}

test("a month is over once it is over everywhere", () => {
	assert.equal(openMonth(at("2027-01-31")), "2027-01");
	assert.equal(openMonth(Date.parse("2027-02-01T11:00:00Z") / 1000), "2027-01");
	assert.equal(openMonth(Date.parse("2027-02-01T12:00:00Z") / 1000), "2027-02");
});

test("a price is spread over its days, and a closed month stays as it was", async () => {
	const { db, change, shown, id } = await running();
	await closeMonths(db, NOW);
	assert.deepEqual(await shown("2027-01-20"), [["2027-01", 31000]]);
	await change({ amount: "1800" }, "2027-01-25");
	assert.deepEqual(await shown("2027-02-10"), [
		["2027-02", 56000],
		["2027-01", 62000],
	]);
	await change({ amount: "900" }, "2027-02-11");
	const all = await earned(db, { sponsor: 0, to: "2027-02-12" }, at("2027-02-12"));
	assert.deepEqual(
		all.months.map((one) => [one.month, one.own, one.changed]),
		[
			["2027-02", 28000, -31000],
			["2027-01", 62000, 0],
		],
	);
	assert.deepEqual([all.corrections[0].order_id, all.corrections[0].of, all.corrections[0].amount], [id, "2027-01", -31000]);
	assert.match(all.corrections[0].why, /amount from “1800\.00” to “900\.00”/i);
	// Read again much later, each month says the same, and it all adds up to the price.
	for (const day of ["2027-04-10", "2027-06-10"])
		assert.deepEqual((await shown(day)).slice(-3), [
			["2027-03", 31000],
			["2027-02", -3000],
			["2027-01", 62000],
		]);
	const lines = await earnedLines(db, "2027-01", "2027-06", at("2027-06-10"));
	assert.deepEqual(
		(await earnedLines(db, "2027-02", "2027-03", at("2027-06-10"))).map((one) => [one.month, one.of, one.amount]),
		lines.filter((one) => one.month === "2027-02" || one.month === "2027-03").map((one) => [one.month, one.of, one.amount]),
		"from a month to a month, both included",
	);
	assert.equal(
		lines.reduce((sum, one) => sum + one.amount, 0),
		90000,
	);
});

test("one that is cancelled earned the days before that, and one that is deleted nothing", async () => {
	const { db, change, shown, id, sqlite } = await running();
	await recordPayment(db, id, { amount: "900", day: "2027-01-09" }, ACTOR, NOW);
	await closeMonths(db, at("2027-02-05"));
	await change({ status: "cancelled" }, "2027-02-11");
	assert.deepEqual(await shown("2027-02-20"), [
		["2027-02", 10000],
		["2027-01", 31000],
	]);
	assert.deepEqual((await shown("2027-05-20")).length, 2, "nothing comes after");
	await change({ status: "draft" }, "2027-05-21");
	sqlite.exec("DELETE FROM payments");
	await remove(db, "orders", id, ACTOR, at("2027-05-22"));
	const all = await earned(db, { sponsor: 0, to: "2027-05-25" }, at("2027-05-25"));
	assert.deepEqual([all.months[0].month, all.months[0].changed], ["2027-05", -41000]);
	assert.equal(all.corrections[0].why, "Deleted");
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM months").get()?.n, 4);
});

test("one that is cancelled earned no more than came in for it, and the first months have that", async () => {
	const { db, change, shown, id, sponsor } = await running();
	await recordPayment(db, id, { amount: "250", day: "2027-01-09" }, ACTOR, NOW);
	await closeMonths(db, at("2027-02-05"));
	assert.deepEqual(await shown("2027-02-05"), [
		["2027-02", 28000],
		["2027-01", 31000],
	]);
	await change({ status: "cancelled" }, "2027-02-11");
	const now = at("2027-02-20");
	const all = await earned(db, { sponsor: 0, to: "2027-02-20" }, now);
	assert.deepEqual([all.months[0].own, all.months[0].changed], [0, -6000], "$250 for 41 days");
	assert.match(all.corrections[0].why, /status from “authorized” to “cancelled”/i);
	// What still comes in is earned too, up to its days, and money that goes back isn't.
	await closeMonths(db, at("2027-03-05"));
	await recordPayment(db, id, { amount: "300", day: "2027-03-06" }, ACTOR, at("2027-03-06"));
	const later = await earned(db, { sponsor: 0, to: "2027-03-07" }, at("2027-03-07"));
	assert.deepEqual([later.months[0].month, later.months[0].changed], ["2027-03", 16000]);
	assert.match(later.corrections[0].why, /^Payment recorded/);
	await recordPayment(db, id, { amount: "550", day: "2027-03-08", back: true }, ACTOR, at("2027-03-08"));
	await giveCredit(db, { sponsor }, { amount: "50", currency: "USD", why: "x" }, ACTOR, now);
	const lines = await earnedLines(db, "2027-01", "2027-03", at("2027-03-09"));
	assert.equal(
		lines.reduce((sum, one) => sum + one.amount, 0),
		0,
	);
});

test("one that is cancelled and was set to paid by hand earned the days before that", async () => {
	const { change, shown } = await running();
	await change({ payment: "paid" }, "2027-01-10");
	await change({ status: "cancelled" }, "2027-02-11");
	assert.deepEqual(await shown("2027-02-20"), [
		["2027-02", 10000],
		["2027-01", 31000],
	]);
});

test("closing twice at once writes a month once", async () => {
	const { db, shown } = await running();
	await closeMonths(db, NOW);
	await Promise.all([closeMonths(db, at("2027-03-02")), closeMonths(db, at("2027-03-02"))]);
	assert.deepEqual(await shown("2027-03-05"), [
		["2027-03", 31000],
		["2027-02", 28000],
		["2027-01", 31000],
	]);
});

test("money and credit have numbers of their own", async () => {
	const { db, id, sponsor, site } = await running();
	await recordPayment(db, id, { amount: "500", day: "2027-01-09" }, ACTOR, NOW);
	await recordPayment(db, id, { amount: "100", day: "2027-01-10", back: true }, ACTOR, NOW);
	await giveCredit(db, { sponsor }, { amount: "50", currency: "USD", why: "x" }, ACTOR, NOW);
	await useCredit(db, id, "50", ACTOR, NOW);
	const [month] = (await earned(db, { sponsor, to: "2027-01-31" }, NOW)).months;
	assert.deepEqual(month, { month: "2027-01", currency: "USD", own: 31000, changed: 0, came: 50000, back: -10000, apart: 0, credit: 5000 });
	assert.deepEqual((await earned(db, { sponsor: sponsor + 99, to: "2027-01-31" }, NOW)).months, []);
	assert.deepEqual((await earned(db, { sponsor: 0, to: "2027-01-31" }, NOW, [site + 99])).months, []);
});
