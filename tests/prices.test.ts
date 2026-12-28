/** What each line of an order costs: a post and an ad in one deal are earned, credited, shared and changed by their own prices. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { askFor, orderLines, papersOf, pricesTold, standsAt } from "../src/flight/agreements.ts";
import { amend, answerAmendment, quoting, type Weighed, type Wish } from "../src/flight/amend.ts";
import type { Audited } from "../src/flight/audit.ts";
import { renew, setPrices } from "../src/flight/billing.ts";
import { shortfall, unknownPart } from "../src/flight/credits.ts";
import { closeMonths, earned } from "../src/flight/earned.ts";
import { invoicePage, invoicesOf, writeInvoice } from "../src/flight/invoices.ts";
import { linksOf } from "../src/flight/links.ts";
import { divide, pricedLines, sayPrices, sumOf } from "../src/flight/prices.ts";
import { proposalPage, proposalsFrom, propose as proposeOne } from "../src/flight/proposals.ts";
import { money, rates } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { setShare } from "../src/flight/shares.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, type Order, remove, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;

/** An order of $500 from January 1 to March 31: a post on February 10 and an ad for all of the 90 days. */
async function deal(prices: [string, string] | null = ["400", "100"], order: Values = {}, flight: Values = {}) {
	const its = await setUp();
	const { db, site, sqlite } = its;
	await add(db, "orders", { ...its.orderValues, amount: "500", ends: "2027-03-31", ...order }, its.order);
	await add(db, "flights", { ...its.flightValues, ...flight }, its.flight);
	const post = await add(db, "mentions", { order_id: String(its.order), kind: "post", site_id: String(site), name: "How we host", day: "2027-02-10" });
	const set = (values: Values, seen?: number) => setPrices(db, its.order, values, ACTOR, NOW, seen);
	if (prices) await set({ [`mention-${post}`]: prices[0], [`flight-${its.flight}`]: prices[1] });
	const read = async (id = its.order) => {
		const all = await everything(db);
		return { all, order: all.orders.find((one) => one.id === id) as Order };
	};
	/** What an order's lines cost, flights first, and whether they add up. */
	const lines = async (id = its.order) => {
		const { all, order } = await read(id);
		return [
			[...all.flights, ...all.mentions]
				.filter((one) => one.order_id === id)
				.sort((a, b) => Number("kind" in a) - Number("kind" in b) || a.id - b.id)
				.map((one) => one.price),
			pricedLines(order, all) !== null,
		];
	};
	/** Do something on a day, as the log says it. */
	const on = async (day: string, what: () => Promise<unknown>) => {
		const before = sqlite.prepare("SELECT MAX(id) AS id FROM changes").get()?.id as number;
		await what();
		sqlite.prepare("UPDATE changes SET at = ? WHERE id > ?").run(at(day), before);
	};
	const told = async (day: string) => {
		const all = await earned(db, { sponsor: 0, to: day }, at(day));
		return { months: Object.fromEntries(all.months.map((one) => [one.month, one.own + one.changed])), all };
	};
	const due = async (day: string) => (await told(day)).all.dues.map((one) => [one.month, one.of, one.amount]);
	return { ...its, post, set, read, lines, on, told, due };
}

test("an amount is divided to the last unit, as others are", () => {
	assert.deepEqual(divide(100, [1, 1, 1]), [33, 34, 33]);
	assert.deepEqual(divide(1000, [40000, 10000]), [800, 200]);
	assert.deepEqual(divide(5, [0, 0]), [3, 2]);
	assert.deepEqual(divide(0, []), []);
});

test("credit is for the ad's own price, and nothing is suggested where nobody knows it", async () => {
	const { read, flight, set } = await deal();
	const short = { verdict: "less", flight, from: "2027-01-01", to: "2027-03-31", due: 0.5, got: 0.25 } as Audited;
	const said = async () => {
		const { all, order } = await read();
		return [shortfall(order, [short], [], all), unknownPart(order, all)];
	};
	assert.deepEqual(await said(), [5000, false], "half of $100, and nothing of the post's $400");
	await set({ [`flight-${flight}`]: "" });
	assert.deepEqual(await said(), [null, true]);
});

test("a flight is earned over its days, and a post on its day", async () => {
	const { db, told, read, order } = await deal();
	await closeMonths(db, NOW);
	// $100 over 90 days, and $400 on February 10.
	assert.deepEqual((await told("2027-04-10")).months, { "2027-03": 3444, "2027-02": 43112, "2027-01": 3444 });
	const { all } = await read();
	const [cash] = money(all, { sponsor: 0, from: "2027-02-01", to: "2027-02-28" });
	assert.deepEqual([cash.amount, cash.part], ["500.00 USD", "431.12 USD"]);
	const its = all.orders.find((one) => one.id === order) as Order;
	const come = rates(its, "2027-03-31", { ...all, flights: all.flights.map((one) => ({ ...one, served: 1000, seen: 500, clicks: 1 })) });
	assert.deepEqual([come?.earned, come?.on.web?.served, come?.day], [10000, 10000, 111], "the ad space only");
});

test("a post outside its order's days is earned in its own month", async () => {
	const { db, told, post } = await deal(["400", "100"], { starts: "2027-02-01", ends: "2027-02-28" });
	await add(db, "mentions", { day: "2027-01-20" }, post);
	await closeMonths(db, NOW);
	assert.deepEqual((await told("2027-03-10")).months, { "2027-02": 10000, "2027-01": 40000 });
	const later = await deal(["400", "100"], { ends: "2027-01-31" });
	await closeMonths(later.db, NOW);
	assert.deepEqual((await later.told("2027-03-10")).months, { "2027-02": 40000, "2027-01": 10000 });
});

test("a share of the ad's placement is of the ad's price", async () => {
	const { db, placement, due } = await deal();
	await closeMonths(db, NOW);
	await setShare(db, { of: `placement:${placement}`, name: "Ana", percent: "20", starts: "2027-01-01" }, "2027-01", ACTOR, NOW);
	const all = await due("2027-04-10");
	assert.deepEqual(
		all.map((one) => one[2]),
		[688, 622, 688],
	);
	assert.ok(Math.abs(all.reduce((sum, one) => sum + Number(one[2]), 0) - 2000) <= 3, "$20.00, but for cents that don't divide");
});

test("prices that change after a month closed are corrected in the open one, for shares too", async () => {
	const { db, placement, due, told, on, set, post, flight, order } = await deal(null);
	await closeMonths(db, NOW);
	await setShare(db, { of: `placement:${placement}`, name: "Ana", percent: "20", starts: "2027-01-01" }, "2027-01", ACTOR, NOW);
	assert.deepEqual((await told("2027-02-05")).months, { "2027-02": 15556, "2027-01": 17222 });
	assert.deepEqual(await due("2027-02-05"), [
		["2027-01", "2027-01", 1722],
		["2027-02", "2027-02", 1555],
	]);
	await on("2027-02-06", () => set({ [`mention-${post}`]: "400", [`flight-${flight}`]: "100" }));
	// January earned $34.44 instead of $172.22, and Ana is due 20% of that.
	assert.deepEqual((await told("2027-02-07")).months, { "2027-02": 43112 + 3444 - 17222, "2027-01": 17222 });
	assert.match((await told("2027-02-07")).all.corrections[0].why, /^Line prices set/);
	assert.deepEqual(await due("2027-02-07"), [
		["2027-01", "2027-01", 1722],
		["2027-02", "2027-02", 622],
		["2027-02", "2027-01", 688 - 1722],
	]);
	const sum = async (day: string) => (await due(day)).reduce((so, one) => so + Number(one[2]), 0);
	assert.ok(Math.abs((await sum("2027-04-10")) - 2000) <= 3);
	// Taken away again in April, everybody is where they were with one price.
	await on("2027-04-11", () => set({ [`mention-${post}`]: "", [`flight-${flight}`]: "" }));
	const { months } = await told("2027-05-10");
	assert.equal(
		Object.values(months).reduce((so, one) => so + one),
		50000,
	);
	assert.ok(Math.abs((await sum("2027-05-10")) - 5000) <= 3, "20% of half the price");
	await on("2027-05-11", () => add(db, "orders", { status: "draft" }, order));
	assert.equal(await sum("2027-06-10"), 0);
});

test("what moves between two flights is no money, but moves what others are due", async () => {
	const { db, placement, site, due, told, on, set, post, flight, flightValues } = await deal(["0", "500"]);
	const other = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", selector: "" });
	const second = await add(db, "flights", { ...flightValues, placement_id: String(other) });
	await closeMonths(db, NOW);
	await setShare(db, { of: `placement:${placement}`, name: "Ana", percent: "50", starts: "2027-01-01" }, "2027-01", ACTOR, NOW);
	assert.deepEqual(await due("2027-02-05"), [
		["2027-01", "2027-01", 8611],
		["2027-02", "2027-02", 7778],
	]);
	await on("2027-02-06", () => set({ [`flight-${flight}`]: "0", [`flight-${second}`]: "500", [`mention-${post}`]: "" }));
	const { all, months } = await told("2027-02-07");
	assert.deepEqual([months["2027-02"], all.corrections], [15556, []]);
	assert.deepEqual(await due("2027-02-07"), [
		["2027-01", "2027-01", 8611],
		["2027-02", "2027-01", -8611],
	]);
	await closeMonths(db, at("2027-03-05"));
	assert.deepEqual(await due("2027-03-05"), [
		["2027-01", "2027-01", 8611],
		["2027-02", "2027-01", -8611],
	]);
});

test("prices count once they add up, and only then", async () => {
	const { read, set, flight, post, lines, db, order } = await deal(["400", "80"]);
	const said = async () => {
		const { all, order: its } = await read();
		return sayPrices(its, all);
	};
	assert.deepEqual([await said(), (await lines())[1]], ["$20.00 is missing", false]);
	await set({ [`flight-${flight}`]: "120" });
	assert.equal(await said(), "$20.00 too much");
	await set({ [`flight-${flight}`]: "100" });
	assert.equal(await said(), "they add up");
	await assert.rejects(set({ [`flight-${flight}`]: "a lot" }), /as a number.*“a lot”/);
	await assert.rejects(set({ [`flight-${flight}`]: "1" }, 1), /changed since you opened it/);
	assert.deepEqual(await lines(), [[10000, 40000], true]);
	await assert.rejects(add(db, "orders", { currency: "JPY", amount: "500" }, order), /Its lines have prices in USD/);
	await add(db, "orders", { currency: "EUR" }, order);
	assert.ok((await history(db, "orders", order)).some((one) => one.what === `Line prices set: flight #${flight} 100.00`));
	await add(db, "orders", { kind: "comp" }, order);
	await assert.rejects(set({ [`mention-${post}`]: "1" }), /Only a paid order/);
	assert.equal((await lines())[1], false);
});

test("a line's own changes are in its order's log, because they move what it earned", async () => {
	const { db, flight, post, order, flightValues } = await deal();
	const last = async () => (await history(db, "orders", order))[0].what;
	await add(db, "flights", { ends: "2027-02-28" }, flight);
	assert.equal(await last(), `Line prices changed with flight #${flight}`);
	await add(db, "mentions", { day: "2027-02-11" }, post);
	assert.equal(await last(), `Line prices changed with mention #${post}`);
	const free = await add(db, "flights", flightValues);
	assert.equal(await last(), `Line prices changed with mention #${post}`, "one without a price moves nothing");
	await add(db, "flights", { price: "5" }, free);
	assert.equal((await history(db, "flights", free))[0].what, "Price from empty to “5.00”");
	assert.equal(await last(), `Line prices changed with flight #${free}`);
	await remove(db, "flights", free, ACTOR, NOW);
	assert.equal(await last(), `Line prices changed: flight #${free} is gone`);
	assert.equal((await history(db, "flights", free))[0].what, "Deleted");
	const next = await add(db, "mentions", { order_id: String(order), kind: "post", site_id: "1", name: "A post", day: "2027-03-01", price: "7" });
	assert.equal(await last(), "Line prices changed with a new mention");
	await add(db, "mentions", { day: "2027-03-08" }, next);
	assert.equal(await last(), `Line prices changed with mention #${next}`);
});

test("a renewal costs the same line by line, and a flight that was turned off leaves its part to the others", async () => {
	const { db, order, flight, flightValues, lines, set, post } = await deal();
	const off = await add(db, "flights", { ...flightValues, enabled: false });
	await set({ [`flight-${flight}`]: "60", [`flight-${off}`]: "40" });
	const { id } = await renew(db, order, { starts: "2027-04-01" }, ACTOR, NOW);
	assert.deepEqual(await lines(id), [[10000, 40000], true]);
	const free = await renew(db, order, { starts: "2027-05-01", free: true }, ACTOR, NOW);
	assert.deepEqual(await lines(free.id), [[null, null], false]);
	await set({ [`mention-${post}`]: "1" });
	const odd = await renew(db, order, { starts: "2027-06-01" }, ACTOR, NOW);
	assert.deepEqual(await lines(odd.id), [[6000, 100], false], "prices that don't add up are copied as they are");
});

/** The same deal from a package that lets its sponsor change it, with 40% of the views. */
async function changing(prices: [string, string] | null = ["400", "100"]) {
	const its = await deal(prices, {}, { voice: 40 });
	const { db, site, placement, order, sqlite } = its;
	const pack = await add(db, "packages", {
		...{ site_id: String(site), name: "Top spot", placements: [String(placement)], voice: 40, price: "500", currency: "USD", days: 90, open: true },
		...{ changing: true, voice_least: 20, voice_most: 60, pause_most: 10 },
	});
	sqlite.prepare("UPDATE orders SET package_id = ?").run(pack);
	const quote = async (wish: Wish) => (await quoting(db, order, wish, NOW)) as Weighed;
	const back = `https://ads.example/order/${(await linksOf(db, order)).order}`;
	const ask = async (wish: Wish) => amend(db, order, wish, (await quote(wish)).mark, "Shop", back, NOW);
	const use = async (price?: number) => {
		const one = sqlite.prepare("SELECT MAX(id) AS id FROM order_changes").get()?.id as number;
		return answerAmendment(db, order, one, { use: true, reply: "", price }, ACTOR, NOW);
	};
	return { ...its, quote, ask, use };
}

test("a sponsor's change is priced by the ad alone, and its lines still add up after it", async () => {
	const { quote, ask, use, lines, read } = await changing();
	// $100 for 40% of 90 days: half as much again for the 80 days from tomorrow on.
	assert.equal((await quote({ kind: "share", voice: 60 })).price, 4444);
	assert.equal((await ask({ kind: "share", voice: 60 })).did, "waits");
	await use();
	assert.deepEqual([await lines(), (await read()).order.amount], [[[14444, 40000], true], 54444]);
	// Back again, for what it cost, as credit. What the lines cost stays.
	assert.equal((await quote({ kind: "share", voice: 40 })).price, -4444);
	assert.equal((await ask({ kind: "share", voice: 40 })).did, "made");
	assert.deepEqual(await lines(), [[14444, 40000], true]);
	assert.equal((await quote({ kind: "share", voice: 50 })).price, 2222, "still by what was first agreed");
	const unsaid = await changing(null);
	assert.equal((await unsaid.quote({ kind: "share", voice: 60 })).price, null, "nobody said what the ad costs");
});

test("prices set again by hand are for the operator to weigh", async () => {
	const { quote, ask, use, set, flight, post } = await changing();
	await ask({ kind: "share", voice: 60 });
	await use();
	await set({ [`flight-${flight}`]: "44.44", [`mention-${post}`]: "500" });
	assert.equal((await quote({ kind: "share", voice: 40 })).price, null);
});

test("a break splits a flight's price by its days", async () => {
	const { ask, lines, read } = await changing();
	assert.equal((await ask({ kind: "pause", starts: "2027-01-31", days: 5 })).did, "made");
	// 30 days before it and 60 after it.
	assert.deepEqual(await lines(), [[3333, 6667, 40000], true]);
	const { all, order } = await read();
	assert.deepEqual([order.ends, order.amount], ["2027-04-05", 50000]);
	assert.equal(sumOf((pricedLines(order, all) ?? []).filter((one) => one.flight !== 0)), 10000);
});

test("an AI app reads and sets a line's price in the order's currency", async () => {
	const { db, flight, lines } = await deal();
	const call = async (name: string, input: Values) => JSON.parse(JSON.stringify(await run(name, { db, actor: ACTOR, now: NOW, server: "" } as never, input)));
	assert.equal((await call("get", { kind: "flights", id: flight })).record.fields.price, "100.00");
	await call("save", { kind: "flights", id: flight, fields: { voice: "30" } });
	assert.deepEqual((await lines())[0], [10000, 40000], "what isn't said stays");
	await call("save", { kind: "flights", id: flight, fields: { price: "150" } });
	assert.deepEqual((await lines())[0], [15000, 40000]);
});

test("the order's screen says where its prices stand", async () => {
	const { read, order, set, flight, db } = await deal();
	const said = async () =>
		JSON.stringify(
			screen(
				{ view: "orders", id: order },
				(await read()).all,
				{
					changes: [],
					days: [],
					credits: [],
					audit: { all: [{ verdict: "less", flight, from: "2027-01-01", to: "2027-01-09", due: 0.5, got: 0.25, days: [], reasons: [] }], more: false },
				} as never,
				"",
				NOW,
			),
		);
	assert.match(await said(), /What each line costs: they add up/);
	await set({ [`flight-${flight}`]: "" });
	const text = await said();
	assert.match(text, /What each line costs: \$100\.00 is missing/);
	assert.match(text, /say how much of it is for the ad/);
	const alone = await setUp();
	const one = JSON.stringify(screen({ view: "orders", id: alone.order }, await everything(alone.db), { changes: [], days: [] } as never, "", NOW));
	assert.ok(!one.includes("What each line costs"), "one line costs what its order does");
	assert.ok(db);
});

/** An order's private page, and one of its documents, as text. */
async function reading(its: Awaited<ReturnType<typeof deal>>) {
	const { db, order } = its;
	const key = String((await linksOf(db, order)).order);
	const open = async (query = "", form?: Values) => {
		const init = form && {
			method: "POST",
			headers: { Origin: "https://ads.example", "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams(form as Record<string, string>).toString(),
		};
		return (await orderPage(new Request(`https://ads.example/order/${key}${query}`, init), db, "order", key, async () => false, NOW)).text();
	};
	const accept = async () => {
		const mark = /name="mark" value="(\w{64})"/.exec(await open("?agreement"))?.[1] ?? "";
		return open("", { do: "accept", mark, name: "Jo Doe" });
	};
	const stands = async () => {
		const { all, order: one } = await its.read();
		return standsAt(await papersOf(db, order), one, all);
	};
	const ask = async () => {
		const { all, order: one } = await its.read();
		await askFor(db, one, all, { publisher: "Loaf Ltd", sponsor: "Shop Inc" }, ACTOR, NOW);
	};
	const invoice = async (values: Values = {}) => {
		await add(db, "sites", { business: "Loaf Ltd", pay_to: "Bank 123" }, its.site);
		await writeInvoice(db, order, values, ACTOR, NOW);
		const last = (await invoicesOf(db, order)).at(-1);
		return (await invoicePage(new Request("https://ads.example/invoice/x"), db, last?.key as string, async () => false)).text();
	};
	const propose = async () => {
		await proposeOne(db, "orders", order, { sponsor: "Shop", ends: "2027-01-20" }, ACTOR, NOW);
		const [one] = await proposalsFrom(db, "orders", order);
		return (await proposalPage(new Request("https://ads.example/proposal/x"), db, one.key as string, async () => false, NOW)).text();
	};
	return { open, accept, stands, ask, invoice, propose };
}

/** What a page says of the prices: every amount of money on it, in order. */
const amounts = (page: string) => page.match(/\$[\d,.]*\d/g) ?? [];

test("a post at $400 and an ad at $100 say so on all four papers, with the total", async () => {
	const its = await deal(["400", "100"], { status: "draft" });
	const { open, ask, invoice, propose } = await reading(its);
	const page = await open();
	assert.match(page, /<dt>Price<\/dt><dd>Top: \$100\.00<br>[^<]*How we host: \$400\.00<br>Total: \$500\.00<\/dd>/);
	await ask();
	for (const paper of [await open("?agreement"), await propose()]) {
		assert.match(paper, /<dt>Top<\/dt><dd>[^/]*<br>\$100\.00<\/dd>/);
		assert.match(paper, /How we host<br>\$400\.00<\/dd>/);
		assert.deepEqual(amounts(paper), ["$100.00", "$400.00", "$500.00"]);
	}
	const bill = await invoice({ tax: "50" });
	assert.match(bill, /Top: [^<]*, \$100\.00 with tax<\/p>/);
	assert.match(bill, /How we host, \$400\.00 with tax<\/p>/);
	for (const each of [page, await open("?agreement"), bill]) assert.doesNotMatch(each, /per 1,000|a view cost|CPM/i);
});

test("prices that don't add up are the operator's alone, and so are those of a flight that is off", async () => {
	const its = await deal(["400", "80"]);
	const { open, ask } = await reading(its);
	await ask();
	const quiet = async () => {
		assert.doesNotMatch(await open(), /<dt>Price<\/dt>|\$400|\$80/);
		assert.deepEqual(amounts(await open("?agreement")), ["$500.00"]);
	};
	await quiet();
	await its.set({ [`mention-${its.post}`]: "420", [`flight-${its.flight}`]: "80" });
	assert.deepEqual(amounts(await open("?agreement")), ["$80.00", "$420.00", "$500.00"]);
	await add(its.db, "flights", { enabled: false }, its.flight);
	await quiet();
});

test("a new price for a line asks for a new acceptance, and the old one keeps its words", async () => {
	const its = await deal(null);
	const { ask, accept, stands } = await reading(its);
	await ask();
	await accept();
	assert.equal(await stands(), "accepted");
	const [old] = (await papersOf(its.db, its.order)).accepted;
	assert.doesNotMatch(old.words, /\$400|\$100/);
	// What was sold is written as it was before lines had prices, or everyone would be asked again.
	assert.equal(JSON.parse(old.deal).length, 3);
	await its.set({ [`mention-${its.post}`]: "400", [`flight-${its.flight}`]: "100" });
	assert.equal(await stands(), "changed");
	await accept();
	assert.equal(await stands(), "accepted");
	await its.set({ [`mention-${its.post}`]: "300", [`flight-${its.flight}`]: "200" });
	assert.equal(await stands(), "changed");
	const { accepted } = await papersOf(its.db, its.order);
	assert.deepEqual({ ...accepted.at(-1) }, { ...old });
	assert.match(accepted[0].words, /\$400\.00/);
});

test("an invoice for a part of the price lists every line, and keeps them when they change", async () => {
	const its = await deal(["400", "100"], { parts: "2027-01-15 250\n2027-02-15 250" });
	const { invoice } = await reading(its);
	const bill = await invoice();
	assert.match(bill, /\$250\.00 of \$500\.00/);
	assert.match(bill, /, \$100\.00<\/p>/);
	assert.match(bill, /, \$400\.00<\/p>/);
	const words = async () => (await invoicesOf(its.db, its.order))[0].words;
	const was = await words();
	await its.set({ [`mention-${its.post}`]: "300", [`flight-${its.flight}`]: "200" });
	assert.equal(await words(), was);
});

test("an order with one price reads as it did", async () => {
	const its = await deal(null);
	const { open, ask, invoice } = await reading(its);
	await ask();
	assert.doesNotMatch(await open(), /<dt>Price<\/dt>/);
	assert.deepEqual(amounts(await open("?agreement")), ["$500.00"]);
	const { all, order } = await its.read();
	assert.deepEqual(
		orderLines(order, all).map(([name, said]) => [name, /\$/.test(said)]),
		orderLines(order, all).map(([name]) => [name, false]),
	);
	assert.doesNotMatch(await invoice(), /\$100\.00|\$400\.00/);
});

test("a flight that a break divided is one line on its sponsor's page", async () => {
	const its = await deal(["400", "60"], {}, { ends: "2027-01-31" });
	await its.set({ [`mention-${its.post}`]: "400", [`flight-${its.flight}`]: "60" });
	const more = await add(its.db, "flights", { ...its.flightValues, starts: "2027-02-10", ends: "2027-03-31" });
	await its.set({ [`mention-${its.post}`]: "400", [`flight-${its.flight}`]: "60", [`flight-${more}`]: "40" });
	const { all, order } = await its.read();
	assert.deepEqual(
		pricesTold(order, all).map(([, said]) => said),
		["$100.00", "$400.00", "$500.00"],
	);
});

test("a flight that ends within a month is due to whoever had a share on its own days", async () => {
	const { db, placement, due, set, post, flight } = await deal(["500", "0"]);
	await add(db, "flights", { starts: "2027-01-01", ends: "2027-01-15" }, flight);
	await set({ [`flight-${flight}`]: "500", [`mention-${post}`]: "0" });
	await closeMonths(db, NOW);
	const give = (name: string, starts: string) => setShare(db, { of: `placement:${placement}`, name, percent: "50", starts }, "2027-01", ACTOR, NOW);
	await give("Ana", "2027-01-16");
	await give("Ben", "2027-01-11");
	assert.deepEqual(await due("2027-02-05"), [["2027-01", "2027-01", 8333]], "half of what 5 of its 15 days cost, and nothing for who came later");
});
