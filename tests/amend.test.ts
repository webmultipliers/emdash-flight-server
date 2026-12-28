/** What a sponsor changes in a running order: its price, who decides, and that nobody else loses a part of what they were sold. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import {
	type Amendment,
	amend,
	amendmentsOf,
	answerAmendment,
	paidFor,
	partsWith,
	quoting,
	sayPrice,
	sendPicture,
	takeBack,
	type Wish,
	type Weighed,
	waitingOn,
} from "../src/flight/amend.ts";
import { payments, recordPayment, tieToChanges } from "../src/flight/billing.ts";
import { journalOf } from "../src/flight/books.ts";
import { earned } from "../src/flight/earned.ts";
import { linksOf } from "../src/flight/links.ts";
import { backup, restore } from "../src/flight/backup.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond } from "../src/flight/letters.ts";
import { owing } from "../src/flight/orders.ts";
import { closePages, connectPay, lookForPayments, openPayment } from "../src/flight/pay.ts";
import { readPicture, tidyPictures } from "../src/flight/pictures.ts";
import { ready } from "../src/flight/schema.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { answering } from "../src/flight/speaking.ts";
import { forget, history, remove, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, d1, everything, NOW, setUp, storage } from "./helpers.ts";
import { KEY, stripe } from "./stripe.ts";

const SERVER = "https://ads.example";
const DAY = 86400;

/** An order for 40% of the views in January, from a package that lets its sponsor change it. Today is January 10. */
async function changing(pack: Values = {}, order: Values = {}, flight: Values = {}) {
	const records = await setUp();
	const { db, site, placement, sqlite } = records;
	const service = stripe();
	await connectPay(db, { key: KEY }, ACTOR, NOW - 3600, service.send);
	const packValues = {
		...{ site_id: String(site), name: "Top spot", placements: [String(placement)], voice: 40, price: "1250.50", currency: "USD", days: 31, open: true },
		...{ changing: true, voice_least: 20, voice_most: 60, pause_most: 10 },
		...pack,
	};
	const package_ = await add(db, "packages", packValues);
	await add(db, "orders", { ...records.orderValues, ...order }, records.order);
	// Only booking a request says which package an order is from.
	sqlite.prepare("UPDATE orders SET package_id = ?").run(package_);
	await add(db, "flights", { ...records.flightValues, voice: 40, ...flight }, records.flight);
	const back = `${SERVER}/order/${(await linksOf(db, records.order)).order}`;
	const quote = (wish: Wish, now = NOW) => quoting(db, records.order, wish, now);
	const ask = async (wish: Wish, now = NOW, seen?: string) =>
		amend(db, records.order, wish, seen ?? ((await quote(wish, now)) as Weighed).mark, "Shop", back, now, service.send);
	const its = async () => (await everything(db)).orders.find((one) => one.id === records.order)!;
	const flights = async (id = records.order) =>
		(await everything(db)).flights
			.filter((one) => one.order_id === id)
			.sort((a, b) => a.id - b.id)
			.map((one) => [one.voice, one.starts, one.ends]);
	const asked = async (): Promise<Amendment> => (await amendmentsOf(db, records.order))[0];
	const alerts = () => (sqlite.prepare("SELECT subject || '. ' || text AS said FROM alerts ORDER BY id").all() as { said: string }[]).map((one) => one.said);
	const log = async () => (await history(db, "orders", records.order)).map((one) => one.what);
	/** Somebody else's booking in the same placement. */
	const other = async (voice: number, more: Values = {}, sponsor?: number, days: Values = {}) => {
		const owner = sponsor ?? (await add(db, "sponsors", { name: `Other ${voice}` }));
		const ad = await add(db, "creatives", { sponsor_id: String(owner), sponsored: "Other", desc: "Else.", url: "https://other.example/" });
		const its = await add(db, "orders", { ...records.orderValues, sponsor_id: String(owner), ...days });
		return add(db, "flights", { ...records.flightValues, order_id: String(its), creative_id: String(ad), voice, ...more });
	};
	const look = (now = NOW) => lookForPayments(db, now, true, service.send);
	return {
		...records,
		service,
		package_,
		packValues,
		back,
		quote,
		ask,
		its,
		flights,
		asked,
		alerts,
		log,
		other,
		look,
		paid: () => payments(db, records.order),
	};
}
const share = (voice: number): Wish => ({ kind: "share", voice });
const pause = (starts: string, days: number): Wish => ({ kind: "pause", starts, days });

test("the price of a change is for the days that are left, and only what the package allows needs nobody", async () => {
	const { quote, db, package_, packValues, orderValues, order, flightValues, flight } = await changing();
	const said = async (wish: Wish, now = NOW) => {
		const found = await quote(wish, now);
		return typeof found === "string" ? found : [found.price, found.left, found.way];
	};
	// 21 of 31 days are left from tomorrow on: 1,250.50 × 20/40 × 21/31.
	assert.deepEqual(await said(share(60)), [42356, 21, "pay"]);
	assert.deepEqual(await said(share(20)), [-42356, 21, "now"]);
	assert.deepEqual(await said(share(61)), [44473, 21, "ask"], "over the most");
	assert.deepEqual(await said(share(19)), [-44473, 21, "ask"], "under the least");
	assert.match(String(await said(share(40))), /already/);
	assert.match(String(await said(share(0))), /1 to 100/);
	assert.match(String(await said(share(50), NOW + 21 * DAY)), /last day/);
	assert.match(String(await said(share(50), NOW + 30 * DAY)), /can’t be changed/);
	assert.deepEqual(await said(pause("2027-01-15", 5)), [0, 5, "now"]);
	assert.deepEqual(await said(pause("2027-01-15", 11)), [0, 11, "ask"], "over the days it allows");
	assert.match(String(await said(pause("2027-01-10", 5))), /tomorrow or later/);
	assert.match(String(await said(pause("2027-02-01", 5))), /before your last day/);
	assert.match(String(await said(pause("nonsense", 5))), /first day off/);
	assert.match(String(await said(pause("2027-01-15", 1.5))), /1 to 90/);

	await add(db, "orders", { ...orderValues, pay_url: "https://pay.example/" }, order);
	assert.deepEqual(await said(share(60)), [42356, 21, "ask"], "it is paid somewhere this server can't look");
	await add(db, "orders", { ...orderValues, amount: "" }, order);
	assert.deepEqual(await said(share(20)), [null, 21, "ask"], "without a price there is nothing to work it out from");
	await add(db, "orders", { ...orderValues }, order);
	await add(db, "flights", { ...flightValues, voice: 0 }, flight);
	assert.match(String(await said(share(50))), /no share/);
	await add(db, "flights", { ...flightValues, voice: 40, goal: 1000 }, flight);
	assert.match(String(await said(pause("2027-01-15", 5))), /number of times/);
	await add(db, "packages", { ...packValues, changing: false }, package_);
	assert.match(String(await said(share(60))), /can’t be changed/);
	await assert.rejects(add(db, "packages", { ...packValues, voice_least: 70 }, package_), /over the most/);
});

test("more is made once it is paid, for exactly its price", async () => {
	const { ask, service, look, its, flights, asked, paid, alerts, log, shows, quote } = await changing();
	const sent = await ask(share(60));
	assert.equal(sent.did, "pay");
	assert.equal(service.calls.at(-1)?.body["line_items[0][price_data][unit_amount]"], "42356");
	assert.match(service.calls.at(-1)?.body["line_items[0][price_data][product_data][name]"] ?? "", /60% of the views instead of 40%/);
	assert.deepEqual([await flights(), (await its()).amount, (await asked()).status], [[[40, "2027-01-01", ""]], 125050, "pay"], "nothing changes before");
	service.pays();
	await look();
	assert.deepEqual([await flights(), (await its()).amount, (await its()).received], [[[60, "2027-01-01", ""]], 167406, 42356]);
	assert.deepEqual([(await asked()).status, (await asked()).paid, (await asked()).tell], ["done", 1, 1]);
	assert.equal((await paid()).length, 1);
	assert.match(alerts().join("\n"), /A sponsor changed their booking[^\n]*\$423\.56 was paid for this change/);
	assert.ok(!alerts().some((one) => /was paid: /.test(one)), "one email, not two");
	assert.ok((await log()).includes("Changed as its sponsor asked: 60% of the views instead of 40%"));
	const count = alerts().length;
	await look(NOW + 60);
	assert.deepEqual([(await its()).amount, alerts().length], [167406, count], "the same news again changes nothing");
	assert.ok(await shows());
	// Back to 40% for the same days costs what it cost, and not more because the order costs more now.
	assert.equal(((await quote(share(40))) as Weighed).price, -42356);
});

test("less becomes credit, which pays what is still owed first", async () => {
	const { ask, its, flights, sqlite, asked, alerts, sponsor } = await changing();
	assert.equal((await ask(share(20))).did, "made");
	const order = await its();
	assert.deepEqual(
		[await flights(), order.amount, order.credited],
		[[[20, "2027-01-01", ""]], 125050, 42356],
		"the price stays, and the credit is off what is owed",
	);
	const lines = sqlite
		.prepare("SELECT order_id, kind, amount FROM credits WHERE sponsor_id = ? ORDER BY id")
		.all(sponsor)
		.map((one) => ({ ...one }));
	assert.deepEqual(lines, [
		{ order_id: 0, kind: "given", amount: 42356 },
		{ order_id: order.id, kind: "used", amount: -42356 },
	]);
	assert.equal((await asked()).tell, 0, "they saw it happen");
	assert.match(alerts().at(-1) ?? "", /\$423\.56 back, as credit/);
});

test("an order that is paid leaves its credit for another booking", async () => {
	const { ask, sqlite, db, order } = await changing();
	await recordPayment(db, order, { amount: "1250.50", day: "2027-01-05" }, ACTOR, NOW);
	await ask(share(20));
	assert.deepEqual(
		sqlite
			.prepare("SELECT kind, amount FROM credits")
			.all()
			.map((one) => ({ ...one })),
		[{ kind: "given", amount: 42356 }],
	);
});

test("nothing is made by itself where it would take a part from someone, whoever they are", async () => {
	const one = await changing();
	await one.other(50);
	const said = async (wish: Wish) => ((await one.quote(wish)) as Weighed).way;
	assert.deepEqual([await said(share(50)), await said(share(51)), await said(share(20))], ["pay", "ask", "now"]);
	assert.equal((await one.ask(share(60))).did, "waits");
	assert.deepEqual(await one.flights(), [[40, "2027-01-01", ""]]);
	assert.match(one.alerts().at(-1) ?? "", /asks to change their booking/);

	const own = await changing();
	await own.other(50, {}, own.sponsor);
	assert.equal(((await own.quote(share(60))) as Weighed).way, "ask", "the sponsor's own other booking counts too");

	const after = await changing();
	const february = { starts: "2027-02-01", ends: "2027-02-28" };
	await after.other(80, february, undefined, february);
	assert.equal(((await after.quote(pause("2027-01-15", 5))) as Weighed).way, "ask", "the days it would move to are sold");
});

test("a share that was sold while they paid is left for the operator, with the money counted", async () => {
	const { ask, service, look, other, flights, its, asked, alerts, db, order } = await changing();
	await ask(share(60));
	await other(55);
	service.pays();
	await look();
	assert.deepEqual([await flights(), (await its()).amount, (await its()).received, (await its()).apart], [[[40, "2027-01-01", ""]], 125050, 0, 42356]);
	const waiting = await asked();
	assert.deepEqual([waiting.status, waiting.paid], ["new", 1]);
	assert.match(alerts().at(-1) ?? "", /can’t be made by itself any more/);
	await assert.rejects(ask(share(20)), /was paid for, and is on its way/);
	await takeBack(db, order, waiting.id, NOW);
	assert.equal((await asked()).status, "new", "what was paid can't be taken back with a press");
	await assert.rejects(answerAmendment(db, order, waiting.id, { use: true, reply: "", price: 5 }, ACTOR, NOW), /paid for already/);
	assert.match(await answerAmendment(db, order, waiting.id, { use: true, reply: "All yours." }, ACTOR, NOW), /changed/);
	assert.deepEqual([await flights(), (await its()).amount], [[[60, "2027-01-01", ""]], 167406]);
	assert.deepEqual([(await its()).received, (await its()).apart], [42356, 0], "made, it counts");
	await assert.rejects(answerAmendment(db, order, waiting.id, { use: true, reply: "" }, ACTOR, NOW), /was answered/);
});

test("what was paid for a change that isn't made never touches what the order owes", async () => {
	const { ask, service, look, other, its, asked, db, order, paid } = await changing();
	const owed = async () => {
		const one = await its();
		return [owing(one, "2027-01-10").owed, owing(one, "2027-01-10").state, one.apart];
	};
	const month = async () => {
		const [one] = (await earned(db, { sponsor: 0, to: "2027-01-31" }, NOW)).months;
		const journal = await journalOf(db, "2027-01", "USD", true, NOW);
		assert.equal(
			journal.reduce((sum, line) => sum + line.amount, 0),
			0,
		);
		const received = journal.filter((line) => line.account === "received");
		return [one.came, one.back, one.apart, received.map((line) => line.what)];
	};
	assert.deepEqual(await owed(), [125050, "Not set", 0]);
	await ask(share(60));
	await other(55);
	const page = service.pays();
	await look();
	assert.deepEqual(await owed(), [125050, "Not set", 42356]);
	assert.deepEqual(await month(), [42356, 0, 42356, ["Payments for changes that aren’t made"]]);
	assert.equal((await paid())[0].apart, 1);
	await assert.rejects(recordPayment(db, order, { amount: "1", day: "2027-01-10", back: true }, ACTOR, NOW), /more than was paid/);

	assert.match(await answerAmendment(db, order, (await asked()).id, { use: false, reply: "" }, ACTOR, NOW), /never counted for the order/);
	assert.deepEqual(await owed(), [125050, "Not set", 42356]);
	service.happened("refund.created", { id: "re_1", payment_intent: page.payment_intent, amount: 42356, currency: "usd", status: "succeeded" });
	await look(NOW + 60);
	await look(NOW + 120);
	assert.deepEqual(await owed(), [125050, "Not set", 0]);
	assert.deepEqual(await month(), [42356, -42356, 0, ["Payments for changes that aren’t made", "Given back for changes that aren’t made"]]);

	// An older version didn't say what each payment was for.
	await db.prepare("UPDATE payments SET change_id = 0").run();
	assert.equal((await owed())[0], 82694);
	await tieToChanges(db);
	assert.deepEqual(await owed(), [125050, "Not set", 0]);
	// Two payments of the same amount can't be told apart.
	await db.prepare("UPDATE payments SET change_id = 0").run();
	await db.prepare("INSERT INTO payments (order_id, day, amount, source, external) VALUES (?, '2027-01-09', 42356, 'stripe', 'pi_other')").bind(order).run();
	await tieToChanges(db);
	assert.ok((await paid()).every((one) => one.apart === 0));
});

test("money for a change never starts an order that goes live once it is paid", async () => {
	const { ask, service, look, other, its, sqlite, order } = await changing();
	await ask(share(60));
	await other(55);
	sqlite.prepare("UPDATE orders SET status = 'draft', prepaid = 1, amount = 40000 WHERE id = ?").run(order);
	service.pays();
	await look();
	assert.deepEqual([(await its()).status, (await its()).apart], ["draft", 42356]);
});

test("two sponsors who paid for the last of a placement at once can't both have it", async () => {
	const { db, sqlite, package_, other, ask, asked, service, back } = await changing();
	// Another order from the same package, at 40% too, so that 20% is left. Each could have it when they asked.
	const flight = await other(40);
	const second = (await everything(db)).flights.find((each) => each.id === flight)!.order_id;
	sqlite.prepare("UPDATE orders SET package_id = ?").run(package_);
	assert.equal((await ask(share(60))).did, "pay");
	const theirs = (await quoting(db, second, share(60), NOW)) as Weighed;
	assert.equal((await amend(db, second, share(60), theirs.mark, "Shop", back, NOW, service.send)).did, "pay");
	const ids = [(await asked()).id, (await amendmentsOf(db, second))[0].id];
	await Promise.all(ids.map((id) => paidFor(db, id, ACTOR, NOW)));
	assert.deepEqual((await everything(db)).flights.map((each) => each.voice).sort(), [40, 60]);
	assert.deepEqual([(await asked()).status, (await amendmentsOf(db, second))[0].status].sort(), ["done", "new"]);
});

test("a break moves the end, and what runs through it is two flights", async () => {
	const { ask, flights, its, db, flightValues, quote, shows, log } = await changing();
	await add(db, "flights", { ...flightValues, voice: 10, starts: "2027-01-01", ends: "2027-01-05" });
	await add(db, "flights", { ...flightValues, voice: 10, starts: "2027-01-20", ends: "2027-01-25" });
	assert.equal((await ask(pause("2027-01-15", 5))).did, "made");
	assert.deepEqual(await flights(), [
		[40, "2027-01-01", "2027-01-14"],
		[10, "2027-01-01", "2027-01-05"],
		[10, "2027-01-25", "2027-01-30"],
		[40, "2027-01-20", ""],
	]);
	assert.deepEqual([(await its()).ends, (await its()).amount], ["2027-02-05", 125050]);
	assert.ok(await shows(), "it still runs today");
	// Every day is one more only once, however often the button was pressed.
	assert.equal(((await quote(pause("2027-01-22", 6))) as Weighed).way, "ask", "ten days in all, and five are used");
	assert.equal(((await quote(pause("2027-01-22", 5))) as Weighed).way, "now");
	assert.ok((await log()).some((one) => /Last day from “2027-01-31” to “2027-02-05”/.test(one)));
});

test("what they agreed to is what they saw, one ask waits at a time, and ten a day are enough", async () => {
	const { ask, asked, db, order, flights, sqlite, orderValues } = await changing();
	assert.equal((await ask(share(20), NOW, "-1 USD now 2027-01-31")).did, "stale");
	assert.equal(await asked(), undefined);
	for (let each = 0; each < 10; each++) assert.equal((await ask(share(70 + each))).did, "waits");
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM order_changes WHERE status = 'new'").get()?.n, 1);
	assert.equal((await ask(share(20))).did, "enough");
	assert.equal((await asked()).voice, 79, "the one that waits stays");
	assert.deepEqual(await flights(), [[40, "2027-01-01", ""]]);
	await takeBack(db, order, (await asked()).id, NOW);
	assert.equal((await asked()).status, "dropped");
	await add(db, "orders", { ...orderValues, status: "paused" }, order);
	await assert.rejects(ask(share(20), NOW + 2 * DAY, "x"), /can’t be changed/);
});

test("a button pressed twice at once makes one change", async () => {
	const { ask, its, sqlite, quote } = await changing();
	const { mark } = (await quote(pause("2027-01-15", 5))) as Weighed;
	const came = await Promise.all([1, 2].map(() => ask(pause("2027-01-15", 5), NOW, mark)));
	assert.deepEqual([came.map((one) => one.did), (await its()).ends], [["made", "made"], "2027-02-05"]);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM order_changes").get()?.n, 1);
});

test("the operator can say another price, or leave it as it is", async () => {
	const { ask, asked, db, order, its, flights, orderValues, paid } = await changing();
	await ask(share(80));
	assert.match(await answerAmendment(db, order, (await asked()).id, { use: false, reply: "That is all we have." }, ACTOR, NOW), /stays as it is/);
	assert.deepEqual([(await asked()).status, (await asked()).reply, (await asked()).tell], ["dropped", "That is all we have.", 1]);
	await ask(share(80));
	await answerAmendment(db, order, (await asked()).id, { use: true, reply: "", price: 50000 }, ACTOR, NOW);
	assert.deepEqual([(await its()).amount, await flights(), (await asked()).price], [175050, [[80, "2027-01-01", ""]], 50000]);
	assert.equal((await paid()).length, 0, "it is owed, and no payment was made up");

	await add(db, "orders", { ...orderValues, payment: "paid" }, order);
	await ask(share(90));
	assert.equal((await asked()).price, null, "a price changed by hand is no basis for another");
	await assert.rejects(answerAmendment(db, order, (await asked()).id, { use: true, reply: "" }, ACTOR, NOW), /what it adds to the price, or 0/);
	await assert.rejects(answerAmendment(db, order, (await asked()).id, { use: true, reply: "", price: 100 }, ACTOR, NOW), /Paid by hand/);
	assert.equal((await asked()).status, "new", "nothing was done, so it still waits");
});

test("what is added is due with the rest, in a part of its own, or today when it was paid", () => {
	const order = (parts: [string, number][], more: object = {}) =>
		({
			amount: 1000,
			parts: parts.length ? JSON.stringify(parts) : "",
			due: parts.at(-1)?.[0] ?? "",
			received: 0,
			refunded: 0,
			credited: 0,
			payment: "",
			kind: "paid",
			currency: "USD",
			...more,
		}) as never;
	const said = (one: never, paid: boolean) => {
		const { parts, due } = partsWith(one, 100, paid, "2027-01-10");
		return [parts ? JSON.parse(parts) : "", due];
	};
	assert.deepEqual(said(order([]), false), ["", ""]);
	assert.deepEqual(said(order([], { due: "2027-01-20" }), false), ["", "2027-01-20"]);
	assert.deepEqual(said(order([], { due: "2027-01-05" }), false), [
		[
			["2027-01-05", 1000],
			["2027-01-24", 100],
		],
		"2027-01-24",
	]);
	const two: [string, number][] = [
		["2027-01-01", 500],
		["2027-01-20", 500],
	];
	assert.deepEqual(said(order(two), false), [
		[
			["2027-01-01", 500],
			["2027-01-20", 600],
		],
		"2027-01-20",
	]);
	assert.deepEqual(said(order(two), true), [
		[
			["2027-01-01", 500],
			["2027-01-10", 100],
			["2027-01-20", 500],
		],
		"2027-01-20",
	]);
	const over: [string, number][] = [
		["2027-01-01", 500],
		["2027-01-05", 500],
	];
	assert.deepEqual(said(order(over), false), [
		[
			["2027-01-01", 500],
			["2027-01-05", 500],
			["2027-01-24", 100],
		],
		"2027-01-24",
	]);
});

test("a page that is open to pay is closed first, and money on its way stops a change", async () => {
	const { ask, service, db, order, back, asked, its } = await changing();
	await openPayment(db, order, "Shop", back, NOW, service.send);
	await ask(share(60));
	assert.deepEqual(
		[...service.sessions.values()].map((one) => one.status),
		["expired", "open"],
	);
	service.pays({ payment_status: "unpaid" });
	await assert.rejects(ask(share(20)), /on its way/);
	assert.equal((await asked()).status, "pay");
	assert.equal(await closePages(db, order, NOW, service.send), false);
	assert.equal((await its()).amount, 125050);
});

test("another picture always waits, is private until it is used, and goes with its order", async () => {
	const { db, order, creative, creativeOf, png, bucket, library, files, asked } = await pictured();
	const picture = (await readPicture(png))!;
	assert.equal((await sendPicture(db, bucket, await creativeOf.order(), creative, picture, SERVER, NOW)).did, "waits");
	const first = await asked();
	assert.match(first.img, /^sponsors\//);
	await tidyPictures(db, bucket, NOW + 3601);
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "1.0.0", NOW)).arrayBuffer());
	const [fresh, store] = [d1(new DatabaseSync(":memory:")), storage()];
	await ready(fresh);
	assert.equal((await restore(fresh, store.library, store.bucket, file, NOW)).missing, 0);
	assert.ok(store.files.has(first.img), "it travels with a backup");
	const before = (await creativeOf.ad()).img;
	await answerAmendment(db, order, first.id, { use: true, reply: "" }, ACTOR, NOW, { bucket, library });
	assert.notEqual((await creativeOf.ad()).img, before);
	assert.ok(!(await creativeOf.ad()).img.startsWith("sponsors/"));
	await tidyPictures(db, bucket, NOW + 3601);
	assert.ok(![...files.keys()].some((key) => key.startsWith("sponsors/")), "the private one is gone");
	await sendPicture(db, bucket, await creativeOf.order(), creative, picture, SERVER, NOW);
	await assert.rejects(answerAmendment(db, order, (await asked()).id, { use: true, reply: "" }, ACTOR, NOW), /can’t be used from here/);
	assert.equal((await asked()).status, "new");
	await forget(db, (await creativeOf.order()).sponsor_id, ACTOR, NOW);
	assert.equal((await asked()).img, "");
});

async function pictured() {
	// The start of a PNG of 1,200 by 628, which is what says its size.
	const png = new Uint8Array(200).fill(7);
	png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(png.buffer).setUint32(16, 1200);
	new DataView(png.buffer).setUint32(20, 628);
	const all = await changing();
	const store = storage();
	return {
		...all,
		...store,
		db: all.db,
		sqlite: all.sqlite,
		png,
		creativeOf: { order: all.its, ad: async () => (await everything(all.db)).creatives.find((one) => one.id === all.creative)! },
	};
}

test("deleting an order takes what was asked for with it", async () => {
	const { ask, db, order, flight, asked } = await changing();
	await ask(share(80));
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	assert.equal(await asked(), undefined);
});

test("the page says what a change comes to, and each press does what its button says", async () => {
	const { db, back, service, its, flights, asked, other, order, sqlite } = await changing();
	const path = new URL(back).pathname;
	const { bucket } = storage();
	const open = (query = "", body?: Record<string, string> | FormData, now = NOW) =>
		orderPage(
			new Request(
				`${SERVER}${path}${query}`,
				body && { method: "POST", headers: { Origin: SERVER }, body: body instanceof FormData ? body : new URLSearchParams(body) },
			),
			db,
			"order",
			path.split("/")[2],
			async () => false,
			now,
			service.send,
			bucket,
		);
	const words = async (query = "", now = NOW) => (await open(query, undefined, now)).text();
	/** Press the button of a page as a browser would, with whatever it holds. */
	const press = async (query: string) =>
		open(
			"",
			Object.fromEntries([...(await words(query)).matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map(([, name, value]) => [name, value])),
		);

	assert.match(await words(), /href="[^"]+\?change">Change this booking/);
	const menu = await words("?change");
	assert.match(menu, /40% of the views until January 31, 2027/);
	assert.match(menu, /From 20% to 60% needs no answer when the views are free\. Shop answers anything else\./);
	assert.match(menu, /Up to 10 in all need no answer/);
	assert.ok(!menu.includes("Another picture"), "a text ad has none");
	sqlite.exec("UPDATE sites SET language = 'es'");
	const spanish = await answering(() => words("?change"));
	assert.match(spanish, /Ver cuánto cuesta/);
	assert.ok(!spanish.includes("See what it costs"));
	sqlite.exec("UPDATE sites SET language = 'en'");
	assert.match(await words("?change=share&voice="), /role="alert">Write a share from 1 to 100/);
	assert.match(await words("?change=share&voice=60"), /\$423\.56 more, for the 21 days after today[\s\S]*<button>Pay \$423\.56<\/button>/);
	assert.match(await (await press("?change=share&voice=60")).text(), /To the payment page/);
	service.pays();
	assert.equal((await open("?paid=cs_live_1")).status, 303);
	assert.match(await words(), /Changed on January 10, 2027\.<\/strong> 60% of the views instead of 40%\. Price: \$423\.56 more/);

	const stale = await open("", { do: "amend", change: "share", voice: "50", seen: "1 USD now 2027-01-31" });
	assert.equal(stale.status, 409);
	assert.match(await stale.text(), /nothing was done\. This is how it is now/);
	assert.equal((await press("?change=pause&starts=2027-01-15&days=5")).status, 303);
	assert.deepEqual([(await its()).ends, (await flights()).length], ["2027-02-05", 2]);
	assert.match(await words("", NOW + 6 * DAY), /<h1>On a break<\/h1><p>Your ad goes on January 20, 2027/);

	await other(40);
	const ask = await words("?change=share&voice=61");
	assert.match(ask, /<button>Ask Shop<\/button>/);
	assert.ok(!/Other|taken|sold/.test(ask), "it says nothing of anyone else");
	await press("?change=share&voice=61");
	assert.match(await words(), /Shop hasn’t answered yet[\s\S]*Take it back/);
	await open("", { do: "undo", id: String((await asked()).id) });
	assert.equal((await asked()).status, "dropped");
	assert.ok(!(await words()).includes("Take it back"));

	const elsewhere = await orderPage(
		new Request(back, {
			method: "POST",
			headers: { Origin: "https://evil.example" },
			body: new URLSearchParams({ do: "amend", change: "share", voice: "20", seen: "x" }),
		}),
		db,
		"order",
		path.split("/")[2],
		async () => false,
		NOW,
	);
	assert.equal(elsewhere.status, 400);
	sqlite.prepare("UPDATE orders SET status = 'paused' WHERE id = ?").run(order);
	assert.equal((await open("?change")).status, 404);
	assert.equal((await open("", { do: "amend", change: "share", voice: "20", seen: "x" })).status, 404);
	assert.ok(!(await words()).includes("Change this booking"));
});

test("the operator's answer is emailed once, and what the sponsor saw happen isn't", async () => {
	const { db, site, sponsor, order, sqlite, ask, asked } = await changing();
	await rememberServer(db, SERVER);
	await add(db, "sponsors", { contact: "Mai <mai@northwind.example>" }, sponsor);
	await add(db, "sites", { letters: "check", reply_to: "desk@shop.example" }, site);
	await correspond(db, NOW);
	const mails = () => sqlite.prepare("SELECT kind, text FROM letters WHERE kind = 'change'").all() as { kind: string; text: string }[];
	await ask(share(30));
	await correspond(db, NOW);
	assert.equal(mails().length, 0);
	await ask(share(90));
	await answerAmendment(db, order, (await asked()).id, { use: false, reply: "SECRET reason" }, ACTOR, NOW);
	await correspond(db, NOW + 60);
	await correspond(db, NOW + 120);
	assert.equal(mails().length, 1);
	assert.match(mails()[0].text, /\/order\/[a-z0-9]+#change/);
	assert.ok(!mails()[0].text.includes("SECRET"));
});

test("an AI app reads what waits with its order, and answers it", async () => {
	const { db, order, ask, asked, its } = await changing();
	await ask(share(80));
	const call = async (name: string, input: object): Promise<Record<string, any>> =>
		JSON.parse(
			JSON.stringify(await run(name, { db, library: db, bucket: storage().bucket, server: SERVER, actor: { name: "assistant", via: "mcp" }, now: NOW }, input)),
		);
	const read = await call("get", { kind: "orders", id: order });
	assert.deepEqual([read.sponsor_asks.length, read.sponsor_asks[0].what], [1, "80% of the views instead of 40%"]);
	const done = await call("answer_order_change", { order_id: order, change_id: (await asked()).id, answer: "use" });
	assert.equal(done.result, "The order is changed.");
	assert.equal((await its()).amount, 125050 + 84711);
});

test("what a change does to the price is said for more, for less, for nothing and for what isn't known", () => {
	const said = (price: number | null) => sayPrice({ price, currency: "USD" });
	assert.deepEqual([said(null), said(0), said(1), said(-1050)], ["To be agreed", "Nothing", "$0.01 more", "$10.50 back, as credit"]);
});

test("another banner has the size of the one it takes the place of, or twice that", async () => {
	const { db, sqlite, order, placement, creative, back, asked } = await changing();
	await add(db, "placements", { formats: ["text", "banner"], sizes: ["300x250"] }, placement);
	await add(db, "creatives", { format: "banner", img: "01JQ0000000000000000000001.png", alt: "A wide one", img_width: "728", img_height: "90" }, creative);
	const { bucket } = storage();
	const path = new URL(back).pathname;
	const send = async (width: number, height: number) => {
		const png = new Uint8Array(200).fill(7);
		png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
		new DataView(png.buffer).setUint32(16, width);
		new DataView(png.buffer).setUint32(20, height);
		const body = new FormData();
		for (const [name, value] of Object.entries({ do: "picture", ad: String(creative) })) body.set(name, value);
		body.set("picture", new File([png], "new.png", { type: "image/png" }));
		const request = new Request(`${SERVER}${path}`, { method: "POST", headers: { Origin: SERVER }, body });
		return orderPage(request, db, "order", path.split("/")[2], async () => false, NOW, stripe().send, bucket);
	};
	// It was made for another placement, so the sizes of this one aren't its own.
	const refused = await send(300, 250);
	assert.equal(refused.status, 422);
	assert.match(await refused.text(), /300 × 250\. It needs to be 728 × 90/);
	assert.equal(await asked(), undefined);
	assert.equal((await send(1456, 180)).status, 303);
	assert.equal((await asked()).order_id, order);
	// One that has a size of its placement can take any of them.
	sqlite.prepare("UPDATE creatives SET img_width = 600, img_height = 500 WHERE id = ?").run(creative);
	assert.match(await (await send(728, 90)).text(), /728 × 90\. It needs to be 300 × 250/);
	assert.equal((await send(300, 250)).status, 303);
});

test("the operator is told which change that waits is in the way of another booking", async () => {
	const said = async (theirs: number, wish: Wish) => {
		const { db, order, other, ask } = await changing({ voice_most: 40 });
		if (theirs > 0) await other(theirs);
		assert.equal((await ask(wish)).did, "waits");
		return (await waitingOn(db, order, NOW)).map((one) => one.crowded);
	};
	assert.deepEqual([await said(50, share(60)), await said(30, share(60)), await said(0, share(60))], [[true], [false], [false]]);
});

test("a booking without a last day, or with a goal, has no break its sponsor can ask for", async () => {
	const goal = await changing();
	await add(goal.db, "flights", { ...goal.flightValues, voice: 10, goal: 5000 });
	assert.match(String(await goal.quote(pause("2027-01-15", 5))), /until it was shown a number of times/, "one of its two flights has a goal");
	const open = await changing({}, { ends: "" });
	assert.match(String(await open.quote(pause("2027-01-15", 5))), /no last day/);
	const off = await changing({}, {}, { enabled: false });
	assert.equal(typeof (await off.quote(pause("2027-01-15", 5))), "string");
});

test("the page says in which direction a share needs no answer", async () => {
	const said = async (pack: Values) => {
		const { db, back } = await changing(pack);
		const path = new URL(back).pathname;
		const page = await orderPage(new Request(`${back}?change=1`), db, "order", path.split("/")[2], async () => false, NOW, stripe().send);
		return /((?:From|Down|Up)[^<]*? needs no answer|Shop answers this\.)/.exec(await page.text())?.[1];
	};
	assert.deepEqual(
		[await said({ voice_most: 0 }), await said({ voice_least: 0 }), await said({ voice_least: 0, voice_most: 0 })],
		["Down to 20% needs no answer", "Up to 60% needs no answer", "Shop answers this."],
	);
});
