/** What day it is: each website has its own, and nothing is late or over by another one's clock. */

import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { creditsOf, endCredits, giveCredit, useCredit } from "../src/flight/credits.ts";
import { deals } from "../src/flight/deals.ts";
import { plan } from "../src/flight/many.ts";
import { screen } from "../src/flight/screens.ts";
import { summary } from "../src/flight/summary.ts";
import { todayIn } from "../src/flight/today.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

/** 23:30 on January 20 in Los Angeles, when it is January 21 in Auckland for long. */
const LATE = Date.parse("2027-01-21T07:30:00Z") / 1000;

/** A website far east that comes first by name, and an order on the one in Los Angeles whose last day is January 20. */
async function apart() {
	const its = await setUp();
	const { db } = its;
	await add(db, "sites", { time_zone: "America/Los_Angeles" }, its.site);
	const east = await add(db, "sites", { name: "AAA", key: "aaa", domains: "aaa.example", time_zone: "Pacific/Auckland" });
	await add(db, "orders", { starts: "2027-01-01", ends: "2027-01-20", due: "2027-01-20" }, its.order);
	return { ...its, east };
}

test("an order is late and over by its own website's day", async () => {
	const { db, order, flight, placement, site, east } = await apart();
	const all = await everything(db);
	const today = todayIn(all, LATE);
	assert.deepEqual(
		[today.any, today.site(east), today.site(site), today.order(order), today.placement(placement)],
		[...["2027-01-21", "2027-01-21"], ...["2027-01-20", "2027-01-20", "2027-01-20"]],
	);
	assert.notEqual(deals(all, today).find((one) => one.order?.id === order)?.stage, "Ended");
	assert.doesNotMatch(summary(all, today, LATE)?.text ?? "", /overdue/);
	const show = (view: "orders" | "flights", id?: number) =>
		JSON.stringify(screen({ view, id }, all, { changes: [], days: [], images: [] }, "https://ads.example", LATE));
	assert.match(show("flights"), /Ends today/);
	assert.doesNotMatch(show("orders"), /Overdue/);
	assert.match(show("orders", order), /Payments: unpaid/);
	const told = (await run(
		"get",
		{ db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: ACTOR, now: LATE },
		{ kind: "orders", id: order },
	)) as { record: { payment: { next: { late: boolean } } } };
	assert.equal(told.record.payment.next.late, false);
	const [moved] = plan(all, "flights", [flight], { do: "move", days: 3, ends: "", label: "", name: "", value: "" }, LATE);
	assert.equal(moved.why, undefined, "its last day isn't over");
});

test("credit ends once its last day is over on every website", async () => {
	const { db, sponsor, order } = await apart();
	await giveCredit(db, { sponsor }, { amount: "10", currency: "USD", why: "x", ends: "2027-01-20" }, ACTOR, NOW);
	await endCredits(db, LATE);
	assert.equal((await creditsOf(db, sponsor)).length, 1);
	await useCredit(db, order, "5", ACTOR, LATE);
	await endCredits(db, LATE + 86400);
	assert.deepEqual(
		(await creditsOf(db, sponsor)).map((one) => [one.kind, one.amount]),
		[
			["ended", -500],
			["used", -500],
			["given", 1000],
		],
	);
});

test("nothing asks the first website what day it is on another one", () => {
	// What is made for no website yet, and a moment that belongs to none. A page for one order has its site alone.
	const fine = ["src/flight/leave.ts", "src/flight/screens/backup.ts", "src/flight/screens/forms.ts"];
	const asks = globSync("src/**/*.{ts,tsx}").filter((file) =>
		/(?<!booked\??|loadOrder\(db, order\)\))\.sites\[0\]\?\.time_zone/.test(readFileSync(file, "utf8")),
	);
	assert.deepEqual(
		asks.filter((file) => !fine.includes(file)),
		[],
		"ask todayIn() (today.ts) for the site, placement or order it is about",
	);
});
