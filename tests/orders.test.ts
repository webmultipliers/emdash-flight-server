/** What becomes of an order: held, renewed, paid and owed. */

import { load, wantOf } from "../src/flight/load.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { dropPayment, payments, recordPayment, renew, renewsOn } from "../src/flight/billing.ts";
import { owing, partOf } from "../src/flight/orders.ts";
import { money } from "../src/flight/report.ts";
import { linksOf } from "../src/flight/links.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { remove, save, setPaused } from "../src/flight/store.ts";
import { everything, ACTOR, add, NOW, setUp } from "./helpers.ts";

const TODAY = "2027-01-10";
const nothing = { changes: [], days: [], images: [] };

test("a renewal copies an order and its ads to new dates, as a draft, once", async () => {
	const { db, order, flight, flightValues, placement } = await setUp();
	await add(db, "flights", { voice: 30, starts: "2027-01-05", ends: "2027-01-20", pages: [] }, flight);
	const off = await add(db, "flights", { ...flightValues, enabled: false });
	assert.ok(off);
	const old = (await everything(db)).orders[0];
	assert.equal(renewsOn(old, TODAY), "2027-02-01");
	assert.equal(renewsOn(old, "2027-06-01"), "2027-06-01", "it is long over");
	const made = await renew(db, order, { starts: "2027-02-01", until: "2027-01-25" }, ACTOR, NOW);
	assert.equal(made.again, false);
	const all = await everything(db);
	const next = all.orders.find((one) => one.id === made.id)!;
	assert.deepEqual(
		[next.status, next.starts, next.ends, next.amount, next.follows, next.held_until, next.payment],
		["draft", "2027-02-01", "2027-03-03", 125050, order, "2027-01-25", ""],
	);
	const its = all.flights.filter((one) => one.order_id === made.id);
	assert.deepEqual(
		its.map((one) => [one.placement_id, one.voice, one.starts, one.ends]),
		[[placement, 30, "2027-02-05", "2027-02-20"]],
		"the flight that is off isn't copied",
	);
	assert.deepEqual(await renew(db, order, { starts: "2027-02-01" }, ACTOR, NOW), { id: made.id, again: true });

	const free = await renew(db, order, { starts: "2027-02-01", free: true }, ACTOR, NOW);
	const good = (await everything(db)).orders.find((one) => one.id === free.id)!;
	assert.deepEqual([good.kind, good.amount, good.follows], ["comp", null, order]);
	const shown = async (id: number) => JSON.stringify(screen({ view: "orders", id }, await everything(db), nothing, "https://ads.example", NOW));
	assert.ok((await shown(order)).includes("Renewed by") && (await shown(order)).includes("Made up for by"));
	assert.ok((await shown(made.id)).includes("It renews") && (await shown(free.id)).includes("It makes up for"));
	await assert.rejects(renew(db, 99, { starts: "2027-02-01" }, ACTOR, NOW), /gone/);
	await assert.rejects(renew(db, order, { starts: "" }, ACTOR, NOW), /first day/);
});

test("an order is late by itself, and part payments and refunds are kept", async () => {
	const { db, order } = await setUp();
	const now = async (day = TODAY) => {
		const { state, paid, owed, late } = owing((await everything(db)).orders[0], day);
		return [state, paid, owed, late];
	};
	assert.deepEqual(await now(), ["Not set", 0, 125050, false]);
	await add(db, "orders", { due: "2027-01-10" }, order);
	assert.deepEqual(await now(), ["Unpaid", 0, 125050, false], "due today isn't late");
	assert.deepEqual(await now("2027-01-11"), ["Overdue", 0, 125050, true]);
	const pay = (amount: string, back = false) => recordPayment(db, order, { amount, day: TODAY, back, reference: "r-1" }, ACTOR, NOW);
	await pay("250.50");
	assert.deepEqual(await now(), ["Part paid", 25050, 100000, false]);
	assert.deepEqual(await now("2027-01-11"), ["Overdue", 25050, 100000, true]);
	await assert.rejects(pay("250.51", true), /more than was paid/);
	await assert.rejects(pay("0"), /amount/);
	await pay("1,000");
	assert.deepEqual(await now("2027-01-11"), ["Paid", 125050, 0, false]);
	await pay("50.50", true);
	assert.deepEqual(await now("2027-01-11"), ["Part refunded", 120000, 0, false], "what was given back isn't owed again");
	await pay("1200", true);
	assert.deepEqual(await now(), ["Refunded", 0, 0, false]);

	const kept = await payments(db, order);
	assert.deepEqual(
		kept.map((one) => one.amount),
		[-120000, -5050, 100000, 25050],
	);
	for (const one of kept) await dropPayment(db, order, one.id, ACTOR, NOW);
	await add(db, "orders", { payment: "paid" }, order);
	assert.deepEqual(await now("2027-06-01"), ["Paid", 125050, 0, false], "by hand");
	await pay("100", true);
	assert.deepEqual(await now(), ["Part refunded", 115050, 0, false]);
	await assert.rejects(pay("1150.51", true), /more than was paid/);
	const another = await add(db, "orders", { sponsor_id: "1", kind: "paid", status: "authorized", payment: "", starts: "2027-01-01", ends: "", amount: "5" });
	await recordPayment(db, another, { amount: "5", day: TODAY }, ACTOR, NOW);
	await assert.rejects(remove(db, "orders", another, ACTOR, NOW), /in use/);
});

test("an order with payments keeps its currency", async () => {
	const { db, order, orderValues } = await setUp();
	await recordPayment(db, order, { amount: "250.50", day: TODAY }, ACTOR, NOW);
	await assert.rejects(save(db, "orders", order, { ...orderValues, currency: "JPY", amount: "900" }, ACTOR, NOW), /in USD were recorded/);
	await save(db, "orders", order, { ...orderValues, amount: "900" }, ACTOR, NOW);
	const [one] = await payments(db, order);
	await dropPayment(db, order, one.id, ACTOR, NOW);
	await save(db, "orders", order, { ...orderValues, currency: "JPY", amount: "900" }, ACTOR, NOW);
	assert.equal((await everything(db)).orders[0].currency, "JPY");
});

test("the orders that are owed have a list, the late ones first", async () => {
	const { db, order } = await setUp();
	await add(db, "orders", { due: "2027-01-20" }, order);
	await add(db, "orders", {
		sponsor_id: "1",
		name: "Late one",
		kind: "paid",
		status: "completed",
		payment: "unpaid",
		due: "2027-01-02",
		starts: "2026-12-01",
		ends: "2026-12-31",
		amount: "100",
	});
	const owed = { view: "orders" as const, given: { show: "owed" } };
	const all = await load(db, wantOf(owed, NOW));
	const blocks = screen(owed, all, nothing, "https://ads.example", NOW);
	assert.match(JSON.stringify(blocks), /"Owed to you, USD","value":"\$1,350.50"/);
	const { rows, list } = blocks.find((one) => one.type === "table") as unknown as {
		rows: { payment: string }[];
		list: { shows: { key: string; many: number }[] };
	};
	assert.equal(list.shows.find((one) => one.key === "owed")?.many, 2);
	assert.deepEqual(
		rows.map((one) => one.payment),
		["Overdue", "Unpaid"],
	);
});

test("the parts of an order add up to its price", async () => {
	const quarter = { amount: 10000, starts: "2027-01-15", ends: "2027-04-14" };
	const months = [
		["2027-01-01", "2027-01-31"],
		["2027-02-01", "2027-02-28"],
		["2027-03-01", "2027-03-31"],
		["2027-04-01", "2027-04-30"],
	].map(([starts, ends]) => partOf(quarter, { starts, ends })!);
	assert.equal(
		months.reduce((a, b) => a + b),
		10000,
	);
	assert.equal(months[0], Math.round((10000 * 17) / 90));
	assert.equal(partOf(quarter, { starts: "2027-05-01", ends: "2027-05-31" }), 0);
	assert.equal(partOf({ ...quarter, ends: "" }, { starts: "2027-01-01", ends: "2027-01-31" }), null);
	const { db } = await setUp();
	const [paid] = money(await everything(db), { sponsor: 0, from: "2027-01-01", to: "2027-01-10" });
	assert.deepEqual([paid.amount, paid.part], ["1250.50 USD", "403.39 USD"]);
});

test("a sponsor pays by the operator's link, from the order's page only, until it is paid", async () => {
	const { db, order } = await setUp();
	await assert.rejects(add(db, "orders", { pay_url: "http://pay.example/x" }, order), /https/);
	await assert.rejects(add(db, "orders", { pay_url: "javascript:alert(1)" }, order), /https/);
	await add(db, "orders", { pay_url: "https://pay.example/x?a=1&b=%22", due: "2027-01-20" }, order);
	const links = await linksOf(db, order);
	const read = async (kind: "order" | "results") =>
		(await orderPage(new Request(`https://ads.example/${kind}/${links[kind]}`), db, kind, links[kind] as string, async () => false, NOW)).text();
	const page = await read("order");
	assert.ok(page.includes('href="https://pay.example/x?a=1&#38;b=%22"') && page.includes("$1,250.50") && page.includes("January 20, 2027"), page);
	assert.equal((await read("results")).includes("pay.example"), false);
	await recordPayment(db, order, { amount: "1000.50", day: TODAY }, ACTOR, NOW);
	assert.ok((await read("order")).includes("Pay $250.00"));
	await add(db, "orders", { payment: "paid" }, order);
	const after = await read("order");
	assert.ok(after.includes("Paid. Thank you.") && !after.includes("pay.example"));
	await add(db, "orders", { payment: "", status: "cancelled" }, order);
	assert.equal((await read("order")).includes("pay.example"), false);
	await assert.rejects(setPaused(db, order, true, ACTOR, NOW));
});

test("a payment is refused for an order that is gone or isn't paid, and without a sum, a day or a plain reference", async () => {
	const { db, order } = await setUp();
	const pay = (values: Partial<Parameters<typeof recordPayment>[2]>, id = order) =>
		recordPayment(db, id, { amount: "100", day: "2027-01-05", ...values }, ACTOR, NOW);
	await assert.rejects(pay({}, 999), /That order is gone/);
	for (const amount of ["", "0", "much"]) await assert.rejects(pay({ amount }), /Write the amount as a number/);
	await assert.rejects(pay({ day: "2027-02-30" }), /Choose the day/);
	for (const reference of ["https://bank.example/1", "www.bank.example"]) await assert.rejects(pay({ reference }), /not a link/);
	await add(db, "orders", { kind: "comp" }, order);
	await assert.rejects(pay({}), /Only a paid order/);
	assert.equal((await payments(db, order)).length, 0);
});

test("a renewal needs its order and a sponsor who isn't archived", async () => {
	const { db, sqlite, order, sponsor } = await setUp();
	await assert.rejects(renew(db, 999, { starts: "2027-02-01" }, ACTOR, NOW), /That order is gone/);
	const other = await add(db, "sponsors", { name: "Another" });
	sqlite.prepare("UPDATE sponsors SET archived = 1 WHERE id = ?").run(other);
	await renew(db, order, { starts: "2027-02-01" }, ACTOR, NOW);
	sqlite.prepare("UPDATE sponsors SET archived = 1 WHERE id = ?").run(sponsor);
	await assert.rejects(renew(db, order, { starts: "2027-03-01" }, ACTOR, NOW), /Its sponsor is archived/);
});
