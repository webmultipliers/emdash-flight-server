/** Credit: what a sponsor is owed for a booking that fell short, as a balance that is the sum of its lines. */

import assert from "node:assert/strict";
import { test } from "node:test";

import type { Audited } from "../src/flight/audit.ts";
import { recordPayment } from "../src/flight/billing.ts";
import { balances, creditsOf, endCredit, endCredits, giveCredit, returnCredit, shortfall, useCredit } from "../src/flight/credits.ts";
import { linksOf } from "../src/flight/links.ts";
import { owing } from "../src/flight/orders.ts";
import { money } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { forget, history, type Order, remove, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const TODAY = "2027-01-10";
const LATER = NOW + 30 * 86400;

/** The sponsor's order of $1,250.50, and a draft of $100 that goes live once it is paid. */
async function owed() {
	const its = await setUp();
	const { db, sponsor } = its;
	const next = await add(db, "orders", {
		...its.orderValues,
		...{ status: "draft", starts: "2027-02-01", ends: "2027-02-28", amount: "100", prepaid: true },
	});
	const give = (amount: string, more: Values = {}, now = NOW) =>
		giveCredit(db, { sponsor }, { amount, currency: "usd", why: "Two days without your ad", ...more }, ACTOR, now);
	const order = async (id: number) => (await everything(db)).orders.find((one) => one.id === id) as Order;
	const has = async (today = TODAY) => balances(await creditsOf(db, sponsor), today);
	const lines = async () => (await creditsOf(db, sponsor)).map((one) => [one.kind, one.amount, one.of_id]).reverse();
	return { ...its, next, give, order: its.order, read: order, has, lines };
}

test("a balance is the sum of its lines, and each line says why", async () => {
	const { db, sponsor, next, give, read, has, lines } = await owed();
	await give("30", { ends: "2027-03-01" });
	await give("50", { why: "Your ad was off" });
	assert.deepEqual(await has(), [{ currency: "USD", amount: 8000 }]);
	// What ends first is used first.
	await useCredit(db, next, "40", ACTOR, NOW);
	assert.deepEqual(await lines(), [
		["given", 3000, 0],
		["given", 5000, 0],
		["used", -3000, 1],
		["used", -1000, 2],
	]);
	assert.deepEqual(await has(), [{ currency: "USD", amount: 4000 }]);
	const order = await read(next);
	assert.deepEqual(owing(order, TODAY), { state: "Part paid", paid: 0, owed: 6000, over: 0, now: 6000, due: "", late: false }, "credit is no money");
	await endCredit(db, sponsor, 2, ACTOR, NOW);
	assert.deepEqual(await has(), []);
	const all = await creditsOf(db, sponsor);
	assert.equal(
		all.reduce((sum, one) => sum + one.amount, 0),
		0,
	);
	assert.ok(all.every((one) => one.why !== ""));
	await assert.rejects(endCredit(db, sponsor, 2, ACTOR, NOW), /Nothing is left/);
	assert.match((await history(db, "orders", next))[0].what, /Credit used: 40\.00 USD/);
});

test("credit can't be used twice, and never more than there is or is owed", async () => {
	const { db, next, order, give, has, read } = await owed();
	await give("60");
	const both = await Promise.allSettled([useCredit(db, next, "60", ACTOR, NOW), useCredit(db, order, "60", ACTOR, NOW)]);
	assert.deepEqual(both.map((one) => one.status).sort(), ["fulfilled", "rejected"]);
	assert.deepEqual(await has(), []);
	await give("500");
	await assert.rejects(useCredit(db, next, "101", ACTOR, NOW), /more than the order still owes/);
	await assert.rejects(useCredit(db, next, "0", ACTOR, NOW), /as a number/);
	assert.equal((await read(next)).credited + (await read(order)).credited, 6000);
	// A form that was drawn before the order changed.
	const { version } = await everything(db);
	await add(db, "orders", { name: "Spring" }, next);
	await assert.rejects(useCredit(db, next, "5", ACTOR, NOW, version), /changed since you opened it/);
	await assert.rejects(giveCredit(db, { order: next }, { amount: "5", why: "x" }, ACTOR, NOW, version), /changed since you opened it/);
	// Another currency is another balance.
	await give("70", { currency: "eur" });
	assert.equal((await has()).length, 2);
	const euros = await add(db, "orders", {
		sponsor_id: "1",
		kind: "paid",
		status: "authorized",
		payment: "",
		starts: "2027-02-01",
		ends: "",
		amount: "90",
		currency: "eur",
	});
	await assert.rejects(useCredit(db, euros, "80", ACTOR, NOW), /€70\.00/);
});

test("an order that goes live once it is paid does with credit too, and money makes up the rest", async () => {
	const { db, next, give, read } = await owed();
	await give("30");
	await useCredit(db, next, "30", ACTOR, NOW);
	assert.equal((await read(next)).status, "draft");
	await recordPayment(db, next, { amount: "70", day: TODAY }, ACTOR, NOW);
	const order = await read(next);
	assert.deepEqual([order.status, owing(order, TODAY).state, owing(order, TODAY).paid], ["authorized", "Paid", 7000]);
	await assert.rejects(recordPayment(db, next, { amount: "71", day: TODAY, back: true }, ACTOR, NOW), /more than was paid/);
	// Set to paid by hand, what came in is the price without the credit.
	assert.equal(owing({ ...order, received: 0, payment: "paid" }, TODAY).paid, 7000);
	const all = await everything(db);
	assert.deepEqual(
		money({ ...all, orders: all.orders.filter((one) => one.id === next) }, { sponsor: 0, from: "2027-01-01", to: "2027-12-31" }).map((one) => one.paid),
		["70.00 USD"],
	);

	const alone = await owed();
	await alone.give("100");
	await useCredit(alone.db, alone.next, "100", ACTOR, NOW);
	assert.deepEqual([(await alone.read(alone.next)).status, owing(await alone.read(alone.next), TODAY).state], ["authorized", "Paid"]);
});

test("what an order used can be put back, once, and the order owes it again", async () => {
	const { db, next, give, has, read } = await owed();
	await give("30", { ends: "2027-01-20" });
	await give("20");
	await useCredit(db, next, "45", ACTOR, NOW);
	await assert.rejects(add(db, "orders", { currency: "eur" }, next), /Put the credit back first/);
	await assert.rejects(add(db, "orders", { kind: "comp" }, next), /Put the credit back first/);
	await returnCredit(db, next, ACTOR, NOW);
	assert.deepEqual(await has(), [{ currency: "USD", amount: 5000 }]);
	assert.equal(owing(await read(next), TODAY).owed, 10000);
	await assert.rejects(returnCredit(db, next, ACTOR, NOW), /uses no credit/);
	await useCredit(db, next, "10", ACTOR, NOW);
	assert.equal((await read(next)).credited, 1000);
});

test("credit that is put back after its last day is given again", async () => {
	const { db, next, give, has, lines } = await owed();
	await give("30", { ends: "2027-01-20" });
	await give("20");
	await useCredit(db, next, "45", ACTOR, NOW);
	// What wasn't used of it still ends.
	await give("5", { ends: "2027-01-21" });
	await returnCredit(db, next, ACTOR, LATER);
	await endCredits(db, LATER);
	assert.deepEqual(await has("2027-02-09"), [{ currency: "USD", amount: 5000 }]);
	assert.deepEqual((await lines()).slice(-6), [
		["given", 500, 0],
		["given", 3000, 0],
		["ended", -3000, 1],
		["back", 3000, 1],
		["back", 1500, 2],
		["ended", -500, 5],
	]);
	await assert.rejects(returnCredit(db, next, ACTOR, LATER), /uses no credit/);
	assert.equal((await has("2027-02-09"))[0].amount, 5000, "once");
});

test("credit ends with its last day, and a line says so", async () => {
	const { db, sponsor, next, give, has } = await owed();
	await give("30", { ends: "2027-01-20" });
	await give("20", { ends: TODAY });
	await assert.rejects(give("5", { ends: "2027-01-09" }), /over already/);
	await assert.rejects(give("5", { why: " " }), /Say why/);
	assert.equal((await has())[0].amount, 5000, "its last day counts");
	assert.deepEqual(await has("2027-02-09"), []);
	await assert.rejects(useCredit(db, next, "10", ACTOR, LATER), /\$0\.00 now/);
	await endCredits(db, LATER);
	await endCredits(db, LATER);
	const lines = await creditsOf(db, sponsor);
	assert.deepEqual(
		lines.filter((one) => one.kind === "ended").map((one) => [one.amount, one.why]),
		[
			[-2000, "Its last day passed"],
			[-3000, "Its last day passed"],
		],
	);
});

/** An order without any lines. */
const NONE = { flights: [], mentions: [] };

test("a shortfall is proposed as the part of the price it comes to, less what was given for it", async () => {
	const { read, order, give, db, sponsor } = await owed();
	const paid = await read(order);
	const one = { verdict: "less", from: "2027-01-01", to: "2027-01-31", due: 0.5, got: 0.25 } as Audited;
	assert.equal(shortfall(paid, [one], [], NONE), 62525, "half of all its days");
	assert.equal(shortfall(paid, [one, { ...one, verdict: "as" }], [], NONE), 31263, "half of its flights");
	assert.equal(shortfall(paid, [{ ...one, verdict: "loose" }], [], NONE), null);
	assert.equal(shortfall({ ...paid, ends: "" }, [one], [], NONE), null, "no last day, no price for a day");
	await giveCredit(db, { order }, { amount: "600", why: "x" }, ACTOR, NOW);
	assert.equal(shortfall(paid, [one], await creditsOf(db, sponsor), NONE), 2525);
	await give("9");
});

test("the screens offer it, and the sponsor reads it on their own page and nowhere else", async () => {
	const { db, sponsor, order, next, give } = await owed();
	await give("30", { ends: "2027-03-01", why: "Two days <off>" });
	const credits = async () => creditsOf(db, sponsor);
	const show = async (view: "sponsors" | "orders", id: number, more: object = {}) =>
		JSON.stringify(
			screen({ view, id }, await everything(db), { changes: [], days: [], images: [], credits: await credits(), ...more }, "https://ads.example", NOW),
		);
	assert.match(await show("sponsors", sponsor), /Credit: \$30\.00/);
	assert.match(await show("orders", next), /there is credit to use/);
	const one = {
		verdict: "less",
		from: "2027-01-01",
		to: "2027-01-09",
		due: 0.5,
		got: 0.25,
		reasons: [],
		days: [],
		sold: [50, 50],
		flight: 1,
		order,
		placement: 1,
	};
	assert.match(await show("orders", order, { audit: { all: [one], more: false } }), /what it fell short: \$181\.53 suggested/);
	assert.doesNotMatch(await show("orders", next), /Give credit/, "a draft can't have fallen short");
	await useCredit(db, next, "10", ACTOR, NOW);

	const links = await linksOf(db, next);
	const read = async (kind: "order" | "results") =>
		(await orderPage(new Request(`https://ads.example/${kind}/${links[kind]}`), db, kind, links[kind] as string, async () => false, NOW)).text();
	assert.match(await read("order"), /\$10\.00 of your credit is used/);
	assert.match(await read("order"), /\$20\.00, until March 1, 2027\. Two days &#60;off&#62;/);
	assert.doesNotMatch(await read("results"), /credit/i);
});

test("a sponsor with credit stays, and a tool does what the screens do", async () => {
	const { db, sponsor, next, give, has } = await owed();
	await give("30");
	const other = await add(db, "sponsors", { name: "Contoso" });
	await giveCredit(db, { sponsor: other }, { amount: "5", currency: "USD", why: "x" }, ACTOR, NOW);
	await assert.rejects(remove(db, "sponsors", other, ACTOR, NOW), /in use/);
	await forget(db, sponsor, ACTOR, NOW);
	assert.equal((await has())[0].amount, 3000);
	const call = async (values: object) => JSON.parse(JSON.stringify(await run("credit", { db, actor: ACTOR, now: NOW } as never, values)));
	const used = await call({ do: "use", order_id: next, amount: "12.50" });
	assert.deepEqual([used.balance, used.order.payment.credit_used, used.order.payment.owed], [["17.50 USD"], "12.50", "87.50"]);
	assert.deepEqual((await call({ do: "put_back", order_id: next })).balance, ["30.00 USD"]);
	assert.equal((await call({ do: "look", sponsor_id: sponsor })).lines.length, 3);
	// A tool that sends the same again within minutes gives and uses nothing twice.
	const tool = { ...ACTOR, via: "mcp" as const };
	const again = async (now: number) => giveCredit(db, { sponsor }, { amount: "7", currency: "USD", why: "Late" }, tool, now);
	await again(NOW);
	await assert.rejects(again(NOW + 60), /a moment ago/);
	await giveCredit(db, { sponsor }, { amount: "7", currency: "USD", why: "Late, for February" }, tool, NOW + 60);
	await again(NOW + 700);
	const use = (now: number) => useCredit(db, next, "10", tool, now);
	await use(NOW + 700);
	await assert.rejects(use(NOW + 760), /a moment ago/);
	await use(NOW + 1400);
	assert.equal((await has())[0].amount, 3000 + 3 * 700 - 2 * 1000);
});

test("a price can't fall below the credit an order uses, and what came in beyond it is said", async () => {
	const { db, next, give, read } = await owed();
	await give("30");
	await useCredit(db, next, "30", ACTOR, NOW);
	await assert.rejects(add(db, "orders", { amount: "20" }, next), /\$30\.00 of its sponsor’s credit .* Put the credit back first/);
	await assert.rejects(add(db, "orders", { amount: "" }, next), /Put the credit back first/);
	await recordPayment(db, next, { amount: "50", day: TODAY }, ACTOR, NOW);
	await assert.rejects(add(db, "orders", { amount: "79" }, next), /Put the credit back first/);
	await add(db, "orders", { amount: "80", name: "Agreed on less" }, next);
	await returnCredit(db, next, ACTOR, NOW);
	await add(db, "orders", { amount: "40" }, next);
	const { owed: rest, over } = owing(await read(next), TODAY);
	assert.deepEqual([rest, over], [0, 1000]);
	assert.match(
		JSON.stringify(screen({ view: "orders", id: next }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW)),
		/\$10\.00 more came in than its price/,
	);
	await recordPayment(db, next, { amount: "10", day: TODAY, back: true }, ACTOR, NOW);
	assert.equal(owing(await read(next), TODAY).over, 0);
});
