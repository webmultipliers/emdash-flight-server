/** Orders paid in parts: a deposit and instalments, each due on its own day. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { recordPayment, renew, setPrices, splitOrder } from "../src/flight/billing.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { missing, owing, readParts, schedule, splitPrice } from "../src/flight/orders.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { rememberServer } from "../src/flight/address.ts";
import { history, setArchived, type Order, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const SERVER = "https://flight.example";

const PARTS = "2027-01-15 250.50\n2027-02-15 500\n2027-03-15 500";

async function parted(more: Values = {}) {
	const its = await setUp();
	const { db, order: id } = its;
	await add(db, "orders", { amount: "1250.50", parts: PARTS, ...more }, id);
	const read = async () => (await everything(db)).orders.find((one) => one.id === id) as Order;
	const pay = (amount: string, back = false) => recordPayment(db, id, { amount, day: "2027-01-10", back }, ACTOR, NOW);
	const page = async () =>
		(await orderPage(new Request(`${SERVER}/order/x`), db, "order", (await linksOf(db, id)).order as string, async () => false, NOW)).text();
	return { ...its, id, read, pay, page };
}

test("parts always add up to the price, whatever it is split by", () => {
	for (const amount of [100, 125050, 99999, 7])
		for (const many of [2, 3, 7])
			for (const percent of [0, 25, 33.3, 50]) {
				const split = splitPrice(amount, "2027-01-31", many, percent);
				assert.equal(split.length, many);
				assert.equal(
					split.reduce((sum, [, one]) => sum + one, 0),
					amount,
				);
			}
	assert.deepEqual(
		splitPrice(10000, "2027-01-31", 3, 50).map(([day]) => day),
		["2027-01-31", "2027-02-28", "2027-03-31"],
	);
	assert.match(String(readParts("2027-01-01 10", 2000, "USD")), /add up to \$10\.00, and the price is \$20\.00/);
	assert.match(String(readParts("2027-02-01 10\n2027-01-01 10", 2000, "USD")), /order of their days/);
	assert.match(String(readParts("soon 10", 1000, "USD")), /isn’t a part/);
	assert.match(String(readParts("2027-01-01 0\n2027-01-02 10", 1000, "USD")), /isn’t a part/);
	assert.deepEqual(readParts("", 1000, "USD"), []);
});

test("the price and its parts only change together", async () => {
	const { db, id, read } = await parted();
	assert.equal((await read()).due, "2027-03-15");
	await assert.rejects(add(db, "orders", { amount: "1300" }, id), /Change them together/);
	await add(db, "orders", { amount: "1000", parts: "2027-01-15 400\n2027-02-15 600" }, id);
	assert.deepEqual(
		schedule(await read()).map((one) => one.amount),
		[40000, 60000],
	);
	await splitOrder(db, id, { first: "2027-01-31", many: "3", percent: "50" }, ACTOR, NOW);
	assert.deepEqual(
		schedule(await read()).map((one) => [one.day, one.amount]),
		[
			["2027-01-31", 50000],
			["2027-02-28", 25000],
			["2027-03-31", 25000],
		],
	);
	await assert.rejects(splitOrder(db, id, { first: "2027-01-31", many: "1" }, ACTOR, NOW), /2 to 36/);
	assert.match((await history(db, "orders", id))[0].what, /the parts it is paid in/);
	// A renewal has days of its own to agree on, as with a due date.
	const next = await renew(db, id, { starts: "2028-01-01" }, ACTOR, NOW);
	assert.equal((await everything(db)).orders.find((one) => one.id === next.id)?.parts, "");
	// An older version can change the price alone. Then it is owed as a whole.
	assert.deepEqual(schedule({ ...(await read()), amount: 5 }), [{ day: "2027-03-31", amount: 5, owed: 5 }]);
});

test("what comes in covers the parts from the first on, to the cent and in any order", async () => {
	const orders: [string, boolean][][] = [
		[
			["100", false],
			["500.25", false],
			["100.25", true],
			["650.25", false],
		],
		[
			["650.25", false],
			["100.25", true],
			["100", false],
			["500.25", false],
		],
	];
	for (const steps of orders) {
		const { pay, read } = await parted();
		for (const [amount, back] of steps) await pay(amount, back);
		const { owed, paid } = owing(await read(), "2027-01-10");
		assert.deepEqual([owed, paid], [0, 125050 - 10025], "money given back isn't owed again");
	}
	const { db, id, sponsor, pay, read } = await parted();
	const on = async (day: string) => {
		const { state, owed, now, due, late } = owing(await read(), day);
		return [state, owed, now, due, late];
	};
	assert.deepEqual(await on("2027-01-15"), ["Unpaid", 125050, 25050, "2027-01-15", false]);
	assert.deepEqual(await on("2027-01-16"), ["Overdue", 125050, 25050, "2027-01-15", true]);
	assert.deepEqual(await on("2027-02-16"), ["Overdue", 125050, 75050, "2027-01-15", true], "all that is late is asked for together");
	await pay("300");
	assert.deepEqual(await on("2027-01-16"), ["Part paid", 95050, 45050, "2027-02-15", false]);
	await giveCredit(db, { sponsor }, { amount: "50.50", currency: "USD", why: "x" }, ACTOR, NOW);
	await useCredit(db, id, "50.50", ACTOR, NOW);
	assert.deepEqual(await on("2027-01-16"), ["Part paid", 90000, 40000, "2027-02-15", false]);
	const parts = schedule(await read());
	assert.equal(
		parts.reduce((sum, one) => sum + one.owed, 0),
		90000,
	);
});

test("a deposit of which a part went back doesn't start an ad, until what is left covers the first part again", async () => {
	const { read, pay } = await parted({ status: "draft", prepaid: true, deposit: true });
	await pay("250.49");
	await pay("100", true);
	await pay("0.01");
	await pay("99.99");
	assert.equal((await read()).status, "draft");
	await pay("0.01");
	assert.equal((await read()).status, "authorized");
});

test("a deposit starts an ad only where it was said to be enough", async () => {
	const draft = { status: "draft", prepaid: true };
	const whole = await parted(draft);
	assert.equal(missing(await whole.read()), 125050);
	assert.match(await whole.page(), /Your ad runs once all of it is paid/);
	await whole.pay("250.50");
	assert.equal((await whole.read()).status, "draft");
	await whole.pay("1000");
	assert.equal((await whole.read()).status, "authorized");

	const { read, pay, page } = await parted({ ...draft, deposit: true });
	assert.equal(missing(await read()), 25050);
	assert.match(await page(), /\$250\.50, due January 15, 2027\. Your ad runs once this is paid/);
	await pay("250.49");
	assert.equal((await read()).status, "draft");
	await pay("0.01");
	assert.equal((await read()).status, "authorized");
	assert.match(await page(), /January 15, 2027: paid/);
	assert.doesNotMatch(await page(), /Your ad runs once/);
});

test("each part has its own emails", async () => {
	const { db, sqlite, id, site, pay } = await parted();
	await rememberServer(db, SERVER);
	await add(db, "sites", { letters: "check", reply_to: "ads@example.com" }, site);
	await correspond(db, NOW);
	const day = (at: string) => Date.parse(`${at}T12:00:00Z`) / 1000;
	const keys = () => sqlite.prepare("SELECT key, text, status FROM letters WHERE key LIKE 'pay:%' OR key LIKE 'late:%' ORDER BY id").all();
	await correspond(db, day("2027-01-16"));
	const [late] = keys().slice(-1) as { key: string; text: string }[];
	assert.equal(late.key, `late:${id}:2027-01-15`);
	assert.match(late.text, /^\$250\.50 for your ad/m);
	await pay("250.50");
	await correspond(db, day("2027-02-10"));
	assert.deepEqual(
		keys()
			.filter((one) => one.status === "draft")
			.map((one) => one.key),
		[`pay:${id}:2027-02-15`],
	);
});

test("the order's form shows the parts as they are typed", async () => {
	const { db, id } = await parted();
	const drawn = JSON.stringify(screen({ view: "orders", id }, await everything(db), { changes: [], days: [], images: [], payments: [] }, SERVER, NOW));
	assert.ok(drawn.includes(JSON.stringify(PARTS.replaceAll(" 500", " 500.00"))));
	assert.match(drawn, /Payments: unpaid, \$1,250\.50 to come, the next \$250\.50 due Jan 15/);
});

test("a deposit is less than the whole price, and what is archived is changed by nobody", async () => {
	const { db, id } = await parted();
	const split = (percent: string) => splitOrder(db, id, { first: "2027-01-31", many: "2", percent }, ACTOR, NOW);
	for (const wrong of ["100", "-1", "x"]) await assert.rejects(split(wrong), /below 100/);
	await split("99");
	await add(db, "orders", { status: "cancelled" }, id);
	await setArchived(db, "orders", id, true, ACTOR, NOW);
	await assert.rejects(setPrices(db, id, {}, ACTOR, NOW), /Bring it back first/);
});
