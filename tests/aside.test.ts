/** A paid order with lines that are traded or given free: only what is paid is money, everywhere. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { dealOf, orderLines, pricesTold } from "../src/flight/agreements.ts";
import { quoting, type Weighed } from "../src/flight/amend.ts";
import type { Audited } from "../src/flight/audit.ts";
import { renew, setPrices } from "../src/flight/billing.ts";
import { shortfall, unknownPart } from "../src/flight/credits.ts";
import { closeMonths, earned, PRICED_IN } from "../src/flight/earned.ts";
import { invoicePage, invoicesOf, writeInvoice } from "../src/flight/invoices.ts";
import { linksOf } from "../src/flight/links.ts";
import { owing } from "../src/flight/orders.ts";
import { asideOf, sayPrices } from "../src/flight/prices.ts";
import { proposalPage, proposalsFrom, propose } from "../src/flight/proposals.ts";
import { money, rates, report, trades } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { setShare } from "../src/flight/shares.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, type Order, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const none = async () => false;

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;
const YEAR = { sponsor: 0, from: "2027-01-01", to: "2027-12-31" };

/** An ad for $100 from January 1 to March 31, and a post on February 10 for a trade. */
async function swap(typed: Values = {}, order: Values = {}) {
	const its = await setUp();
	const { db, site, sqlite } = its;
	await add(db, "orders", { ...its.orderValues, amount: "100", ends: "2027-03-31", ...order }, its.order);
	await add(db, "flights", its.flightValues, its.flight);
	const post = await add(db, "mentions", { order_id: String(its.order), kind: "post", site_id: String(site), name: "How we host", day: "2027-02-10" });
	const set = (values: Values) => setPrices(db, its.order, values, ACTOR, NOW);
	await set({ [`mention-${post}`]: "400", [`mention-${post}-pays`]: "trade", trade: "Two mentions", trade_value: "300", ...typed });
	const read = async (id = its.order) => {
		const all = await everything(db);
		return { all, order: all.orders.find((one) => one.id === id) as Order };
	};
	return { ...its, post, set, read, sqlite };
}

test("the ad is owed, and the post is a trade beside it, never in one sum", async () => {
	const { read, post, flight, set } = await swap();
	const { all, order } = await read();
	assert.equal(owing(order, "2027-01-02").owed, 10000);
	assert.deepEqual(
		money(all, YEAR).map(({ what, orders, amount, part, received }) => [what, orders, amount, part, received]),
		[
			["Cash", 1, "100.00 USD", "100.00 USD", ""],
			["Trades", 1, "400.00 USD", "400.00 USD", "300.00 USD"],
		],
	);
	// The post is in February alone.
	assert.deepEqual(
		money(all, { ...YEAR, to: "2027-01-31" }).map((one) => one.part),
		["34.44 USD", "0.00 USD"],
	);
	assert.deepEqual(
		trades(all, YEAR).map((one) => [one.order.id, one.amount]),
		[[order.id, 40000]],
	);
	assert.equal(sayPrices(order, all), "a part is traded");

	// Without a value it is said, never 0.
	await set({ [`mention-${post}`]: "" });
	assert.equal(money((await read()).all, YEAR)[1].amount, "No value stated");
	await set({ [`mention-${post}-pays`]: "free", [`flight-${flight}`]: "100" });
	const free = await read();
	assert.deepEqual(
		money(free.all, YEAR).map((one) => one.what),
		["Cash", "Given free"],
	);
	assert.equal(sayPrices(free.order, free.all), "they add up, a part is free");
	assert.equal(trades(free.all, YEAR).length, 0, "what was typed for a trade that is none any more is no trade");
});

test("the sponsor reads which part is a trade, and never what it would have cost", async () => {
	const { db, order: id, read } = await swap();
	const { all, order } = await read();
	assert.deepEqual(pricesTold(order, all), [
		["Top", "$100.00"],
		["Post Feb 10, 2027: How we host", "For a trade"],
		["Total", "$100.00"],
	]);
	const { order: key } = await linksOf(db, id);
	const page = await (await orderPage(new Request(`https://ads.example/order/${key}`), db, "order", key as string, none, NOW)).text();
	assert.ok(page.includes("How we host: For a trade") && page.includes("Top: $100.00"));
	assert.ok(!page.includes("$400") && !page.includes("300.00") && !page.includes("Two mentions"));

	const lines = Object.fromEntries(orderLines(order, all));
	assert.match(lines["Sponsored post"], /How we host\nFor a trade$/);
	assert.equal(lines["In return"], "Two mentions");
	await add(db, "orders", { status: "draft" }, id);
	await propose(db, "orders", id, { sponsor: "Northwind", ends: "2027-01-20" }, ACTOR, NOW);
	const [made] = await proposalsFrom(db, "orders", id);
	const offered = await (await proposalPage(new Request("https://ads.example/proposal/x"), db, made.key as string, none, NOW)).text();
	assert.ok(offered.includes("For a trade") && offered.includes("Two mentions") && !offered.includes("$400"));
});

test("a sponsor who accepted is asked again when a line becomes a trade, and not for its value", async () => {
	const { set, read, post } = await swap({}, {});
	const now = async () => {
		const { all, order } = await read();
		return dealOf(order, all);
	};
	const before = await now();
	await set({ [`mention-${post}`]: "450", trade_value: "10" });
	assert.equal(await now(), before);
	await set({ trade: "One mention" });
	assert.notEqual(await now(), before);
	await set({ trade: "Two mentions", [`mention-${post}-pays`]: "free" });
	assert.notEqual(await now(), before);
});

test("an invoice bills and lists only what is paid", async () => {
	const { db, site, order: id } = await swap();
	await add(db, "sites", { business: "Example Media" }, site);
	await writeInvoice(db, id, { what: "rest" }, ACTOR, NOW);
	const [doc] = await invoicesOf(db, id);
	assert.equal(doc.amount, 10000);
	const page = await (await invoicePage(new Request("https://ads.example/invoice/x"), db, doc.key as string, none)).text();
	assert.ok(page.includes("Top") && !page.includes("How we host") && !page.includes("Two mentions"));
});

test("months and shares go by what is paid, with prices or without", async () => {
	const { db, sqlite, order, post, placement, set } = await swap();
	await closeMonths(db, NOW);
	await setShare(db, { of: `placement:${placement}`, payee: "", name: "Ana", percent: "50", starts: "2027-01-01" }, "2027-01", ACTOR, NOW);
	const told = async (day: string) => {
		const all = await earned(db, { sponsor: 0, to: day }, at(day));
		return {
			months: Object.fromEntries(all.months.map((one) => [one.month, one.own + one.changed])),
			due: all.dues.reduce((sum, one) => sum + one.amount, 0),
		};
	};
	const first = await told("2027-04-10");
	assert.deepEqual(first.months, { "2027-03": 3444, "2027-02": 3112, "2027-01": 3444 });
	// All of what is paid is the ad's, so Ana has half of it, and not a quarter.
	assert.ok(first.due >= 4998 && first.due <= 5000, String(first.due));

	// The post is paid after all, and shares what the order earned: a correction for each month that is closed.
	await set({ [`mention-${post}-pays`]: "paid", [`mention-${post}`]: "" });
	sqlite.prepare("UPDATE changes SET at = ? WHERE id = (SELECT MAX(id) FROM changes)").run(at("2027-04-11"));
	const next = await told("2027-04-12");
	assert.equal(
		Object.values(next.months).reduce((sum, one) => sum + one, 0),
		10000,
	);
	assert.ok(next.due >= 2497 && next.due <= 2500, String(next.due));
	assert.match((await history(db, "orders", order))[0].what, /^Line prices set: mention #\d+ without one$/);
});

test("what is traded or free never moves which month the paid lines earn in", async () => {
	for (const line of ["flight", "mention", "later"] as const) {
		const { db, order, flight, flightValues, post, site, set } = await swap();
		const last = await add(db, "flights", { ...flightValues, starts: "2027-03-01", ends: "2027-03-31" });
		await add(db, "flights", { starts: "2027-01-01", ends: "2027-01-31" }, flight);
		// One is after the order's last day, so that month has nothing of it.
		const its = {
			flight: () => add(db, "flights", flightValues),
			mention: async () => post,
			later: () => add(db, "mentions", { order_id: String(order), kind: "post", site_id: String(site), name: "Later", day: "2027-05-10" }),
		};
		const id = `${line === "flight" ? "flight" : "mention"}-${await its[line]()}`;
		await set({ [`flight-${flight}`]: "70", [`flight-${last}`]: "30", [`mention-${post}`]: "", [`mention-${post}-pays`]: "free" });
		await set({ [id]: "400", [`${id}-pays`]: "trade" });
		const { months } = await earned(db, { sponsor: 0, to: "2027-06-30" }, at("2027-07-10"));
		assert.deepEqual(
			months.map((one) => [one.month, one.own + one.changed]),
			[
				["2027-03", 3000],
				["2027-01", 7000],
			],
			line,
		);
		const found = await db.prepare(PRICED_IN("'2027-05-01'", "'2027-05-31'")).all();
		assert.equal(found.results.length, 0, "no month looks for it");
	}
});

test("credit and effective rates leave a traded ad out", async () => {
	const { db, order: id, flight, post, creative, placement, set, read, flightValues } = await swap();
	const other = await add(db, "flights", { ...flightValues, creative_id: String(creative), placement_id: String(placement) });
	await set({ [`flight-${other}-pays`]: "trade" });
	const { all, order } = await read();
	const lost = (which: number): Audited => ({ flight: which, from: "2027-01-01", to: "2027-03-31", verdict: "less", due: 100, got: 50 }) as unknown as Audited;
	assert.equal(unknownPart(order, all), false, "the post isn't in the price");
	assert.equal(shortfall(order, [lost(flight), lost(other)], [], all), 5000);
	assert.equal(shortfall(order, [lost(other)], [], all), null);
	const did = {
		...all,
		flights: all.flights.map((one) => ({ ...one, served: one.id === flight ? 1000 : 9000, seen: 500, clicks: 1 })),
	};
	assert.equal(rates(order, "2027-03-31", did)?.on.web?.served, 10000, "only the paid ad's views are what the price came to");
	await set({ [`flight-${flight}-pays`]: "free", [`mention-${post}-pays`]: "" });
	const swapped = await read();
	assert.equal(rates(swapped.order, "2027-03-31", swapped.all), null);
	assert.equal(id, order.id);
});

test("a renewal trades the same again, and one that makes up for something is free as a whole", async () => {
	const { db, order: id, read } = await swap();
	const next = await renew(db, id, { starts: "2027-04-01" }, ACTOR, NOW);
	const again = await read(next.id);
	assert.deepEqual(
		asideOf(again.order, again.all).map((one) => [one.pays, one.amount]),
		[["trade", 40000]],
	);
	const good = await renew(db, id, { starts: "2027-08-01", free: true }, ACTOR, NOW);
	const { all } = await read();
	assert.ok([...all.flights, ...all.mentions].filter((one) => one.order_id === good.id).every((one) => one.pays === "" && one.price === null));
});

test("more of an ad that is traded costs nothing by itself, and waits for the operator", async () => {
	const { db, site, order: id, flight, placement, set, flightValues } = await swap();
	const pack = await add(db, "packages", {
		...{ site_id: String(site), name: "Top spot", placements: [String(placement)], voice: 25, currency: "USD", days: 90, open: true },
		...{ changing: true, voice_least: 10, voice_most: 80 },
	});
	await add(db, "flights", { ...flightValues, voice: "25" }, flight);
	await db.prepare("UPDATE orders SET package_id = ? WHERE id = ?").bind(pack, id).run();
	const ask = async () => (await quoting(db, id, { kind: "share", voice: 50 }, NOW)) as Weighed;
	const paid = await ask();
	assert.ok(typeof paid !== "string" && (paid.price ?? 0) > 0, JSON.stringify(paid));
	await set({ [`flight-${flight}-pays`]: "trade" });
	const traded = await ask();
	assert.deepEqual([traded.price, traded.way], [0, "ask"]);
});

test("the screens and the tools say it, and what can't be is refused", async () => {
	const { db, order: id, post, set, read } = await swap();
	const { all } = await read();
	const shown = await report(db, YEAR);
	const drawn = JSON.stringify(screen({ view: "finances" }, all, { changes: [], days: [], report: shown } as never, "https://ads.example", NOW));
	assert.ok(drawn.includes("Two mentions") && drawn.includes("$400.00"));
	await assert.rejects(set({ [`mention-${post}-pays`]: "beer" }), /paid, a trade or free/);
	await assert.rejects(set({ trade_value: "lots" }), /as a number/);
	assert.equal((await history(db, "orders", id)).filter((one) => /what was received/i.test(one.what)).length, 1);

	const call = async (name: string, input: object) =>
		JSON.parse(JSON.stringify(await run(name, { db, actor: ACTOR, now: NOW, server: "" } as never, input as Values)));
	const { record } = await call("get", { kind: "mentions", id: post });
	assert.deepEqual([record.fields.pays, record.fields.price], ["trade", "400.00"]);
});
