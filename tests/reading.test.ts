/** What an AI app reads: the same as the screens say, in one answer. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { propose } from "../src/flight/proposals.ts";
import { audit } from "../src/flight/audit.ts";
import { save } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, NOW, r2, setUp, emailOf } from "./helpers.ts";

const caller =
	(db: D1Database, sites?: number[]) =>
	async (name: string, input: object = {}): Promise<any> =>
		JSON.parse(
			JSON.stringify(
				await run(
					name,
					{ db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via: "mcp", sites }, now: NOW },
					input,
				),
			),
		);

test("a list has the views and sorts of its screen, and refuses one it doesn't have", async () => {
	const { db, ids, orderValues } = await setUp();
	const call = caller(db);
	await add(db, "orders", { ...orderValues, name: "Later", status: "draft" });
	const all = await call("list", { kind: "orders" });
	assert.equal(all.total, 2);
	assert.equal(all.views.drafts, 1);
	const drafts = await call("list", { kind: "orders", show: "drafts" });
	assert.deepEqual(
		drafts.records.map((one: { fields: { name: string } }) => one.fields.name),
		["Later"],
	);
	const live = await call("list", { kind: "flights", show: "live" });
	assert.deepEqual(
		live.records.map((one: { id: number }) => one.id),
		[ids.flight],
	);
	assert.equal((await call("list", { kind: "flights", show: "live", site_id: 99 })).total, 0);
	assert.match((await call("list", { kind: "orders", show: "lively" })).error, /views .*drafts/);
	assert.match((await call("list", { kind: "orders", sort: "color" })).error, /sorted by .*amount/);
	assert.equal((await call("list", { kind: "orders", sort: "-open" })).records[0].fields.name !== undefined, true);
});

test("one order says what its ad needs, what it got each day, and how its papers stand", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	sqlite.exec(`
		UPDATE changes SET at = ${NOW - 60 * 86400};
		INSERT INTO requests (day, placement_id, requests, filled) VALUES ('2027-01-08', ${ids.placement}, 1000, 1000);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-08', ${ids.placement}, ${ids.flight}, ${ids.site}, ${ids.creative}, 1000);
	`);
	await call("record_payment", { order_id: ids.order, amount: "50", day: "2027-01-10", reference: "r-1" });
	const got = await call("get", { kind: "orders", id: ids.order });
	assert.ok(got.still_needs.some((one: { what: string }) => one.what === "approved"));
	assert.match(got.agreement.stands, /wasn’t asked/);
	assert.deepEqual(got.payments[0], { id: 1, day: "2027-01-10", amount: "50.00 USD", receipt: "r-1", from: "typed by hand" });
	assert.ok(got.public_results.state);
	const [{ days }] = got.by_day.bookings;
	const known = (await audit(db, { order: ids.order }, NOW)).all[0];
	assert.equal(days.length, known.days.length);
	assert.equal(days.find((one: { day: string }) => one.day === "2027-01-08").served, 1000);
	const flight = await call("get", { kind: "flights", id: ids.flight });
	assert.deepEqual(flight.by_day.bookings[0].days, days);
});

test("an ad comes with what could be better, and a placement and a site with what to paste", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const vague = await call("save", { kind: "creatives", id: ids.creative, fields: { ctatext: "Click here" } });
	assert.equal(vague.error, undefined);
	const ad = await call("get", { kind: "creatives", id: ids.creative });
	assert.ok(ad.could_be_better.length > 0 && ad.could_be_better[0].says);
	const { to_paste: slot } = await call("get", { kind: "placements", id: ids.placement });
	const code = await call("website_code", { site_id: ids.site });
	assert.match(code.script, /^<script async .*\/flight\.js"><\/script>$/);
	assert.equal(code.placements[0].slot, slot.slot);
	assert.match(code.pages.for_sponsors, /^Off/);
	const mail = await add(db, "placements", { site_id: String(await emailOf(db, ids.site)), name: "Email", key: "email", formats: "banner", sizes: "300x250" });
	const tags = (await call("get", { kind: "placements", id: mail })).to_paste.email_tags;
	assert.ok(Object.values<{ code: string }>(tags).every((one) => one.code.includes("/v1/e/")));
});

test("a quote is what the site's own page would ask, and a wrong code is refused", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const offered = await add(db, "packages", {
		name: "Week",
		placements: [String(ids.placement)],
		days: 7,
		voice: 25,
		amount: "100",
		currency: "USD",
		early_days: 30,
		early_percent: 10,
	});
	await add(db, "codes", { site_id: ids.site, code: "SPRING", percent: 50 });
	const plain = await call("quote", { package_id: offered, starts: "2027-01-20" });
	assert.equal(plain.ends, "2027-01-26");
	assert.match(plain.price, /100/);
	const less = await call("quote", { package_id: offered, starts: "2027-01-20", code: "spring" });
	assert.match(less.price, /50/);
	assert.ok(less.steps.length > 0);
	assert.match((await call("quote", { package_id: offered, starts: "2027-01-20", code: "WINTER" })).error, /doesn’t work/);
	const open = await call("availability", { package_id: offered });
	assert.ok(open.can_start.length > 0);
	assert.match((await call("availability", {})).error, /placement or a package/);
});

test("a proposal's link is with its package, and the deals say what waits", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const offered = await add(db, "packages", { name: "Week", placements: [String(ids.placement)], days: 7, voice: 25, amount: "100", currency: "USD" });
	await propose(db, "packages", offered, { sponsor: "Contoso", note: "", starts: "2027-02-01", ends: "2027-01-24" }, ACTOR, NOW);
	const { proposals } = await call("get", { kind: "packages", id: offered });
	assert.match(proposals[0].private_link, /^https:\/\/ads\.example\/proposal\/[a-f0-9]{32}$/);
	await add(db, "prospects", { site_id: ids.site, name: "Fabrikam", next: "2027-01-09" });
	const told = await call("deals", { proposals: true });
	assert.equal(told.deals[0].sponsor, "Fabrikam");
	assert.match(told.deals[0].waits_for_you, /Follow up/);
	assert.equal(told.proposals[0].sponsor, "Contoso");
	assert.ok(!/[a-f0-9]{32}/.test(JSON.stringify(told.proposals)), "a list of them has no links");
});

test("a request in full says what is in its way, and what its sponsor agreed to", async () => {
	const { db, sqlite, ids, flightValues } = await setUp();
	await save(db, "flights", ids.flight, { ...flightValues, voice: 90 }, ACTOR, NOW);
	sqlite
		.prepare(
			`INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, agreed)
			VALUES ('k', ?, ?, 'Week', ?, '', 50, '2027-01-12', '2027-01-18', 'USD', 'Contoso', '', 'ada@contoso.example', 'x', 'x', 'https://contoso.example/', '', '{"price":"$100"}')`,
		)
		.run(ids.site, NOW, String(ids.placement));
	const one = await caller(db)("requests", { request_id: 1 });
	assert.equal(one.request.agreed.price, "$100");
	assert.equal(one.in_the_way[0].placement_id, ids.placement);
	assert.match((await caller(db)("requests", { request_id: 9 })).error, /no request 9/);
	assert.equal((await caller(db)("requests", { show: "booked" })).total, 0);
	assert.equal((await caller(db)("find", { words: "Contoso" })).found[0].kind, "requests");
});

test("a report can be narrowed to an order, a placement or an ad, and shortened", async () => {
	const { db, sqlite, ids, orderValues, flightValues } = await setUp();
	const call = caller(db);
	const order = await add(db, "orders", { ...orderValues, name: "Other" });
	const flight = await add(db, "flights", { ...flightValues, order_id: order });
	sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES
		('2027-01-08', ${ids.placement}, ${ids.flight}, ${ids.site}, ${ids.creative}, 40), ('2027-01-08', ${ids.placement}, ${flight}, ${ids.site}, ${ids.creative}, 2)`);
	const days = { from: "2027-01-01", to: "2027-01-09" };
	assert.equal((await call("report", days)).total.served, 42);
	const its = await call("report", { ...days, order_id: order });
	assert.equal(its.total.served, 2);
	assert.equal(its.rows.length, 1);
	const short = await call("report", { ...days, creative_id: ids.creative, totals_only: true });
	assert.equal(short.total.served, 42);
	assert.equal(short.rows, undefined);
	assert.equal((await call("report", { ...days, placement_id: 99 })).total.served, 0);
	assert.match((await call("report", { ...days, site_id: 99 })).error, /no site 99/);
});

test("the days ahead say who has them, and a day that is over can be tried another way", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	const ahead = await call("inventory", { from: "2027-01-10", to: "2027-01-20" });
	assert.equal(ahead.placements[0].bookings[0].flight_id, ids.flight);
	assert.ok(ahead.placements[0].days.length > 0);
	assert.match((await call("inventory", { from: "2026-01-01", to: "2026-01-20" })).error, /from today/);
	assert.match((await call("inventory", { from: "2027-01-10" })).error, /both days/);
	sqlite.exec(
		`UPDATE changes SET at = ${NOW - 60 * 86400}; INSERT INTO requests (day, placement_id, requests, filled) VALUES ('2027-01-09', ${ids.placement}, 100, 100)`,
	);
	const tried = await call("try_change", { placement_id: ids.placement, voice: 40 });
	assert.equal(tried.day, "2027-01-09");
	assert.equal(tried.asked, 100);
	assert.ok(tried.bookings.some((one: { flight_id: string; would_have: string }) => one.flight_id === "the one that is tried" && one.would_have === "40%"));
	assert.match((await call("try_change", { placement_id: ids.placement, day: "2026-01-01" })).error, /Try a day from/);
	assert.match((await call("try_change", { placement_id: ids.placement, flight_id: 99 })).error, /wasn’t booked/);
});

test("the log says who changed what, page by page, and the server how it is", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	await call("save", { kind: "orders", id: ids.order, fields: { name: "Renamed" } });
	const { changes } = await call("activity", { kind: "orders" });
	assert.equal(changes[0].who, "assistant@example.com");
	assert.equal(changes[0].through, "mcp");
	assert.equal(changes[0].id, ids.order);
	const server = await call("server");
	assert.match(server.version, /^\d+\.\d+\.\d+$/);
	assert.equal(server.plan.said_by_the_operator, false);
	assert.equal(server.plan.limits.length, 3);
	assert.equal(server.failed_in_the_last_day, "nothing");
});

test("a page is looked at for the script and its topics, and only one of the site's own", async (its) => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const { script } = await call("website_code", { site_id: ids.site });
	its.mock.method(globalThis, "fetch", async () => {
		const answer = new Response(`<html><head>${script}<meta property="article:section" content="Cooking"></head><body></body></html>`, {
			headers: { "Content-Type": "text/html" },
		});
		return answer;
	});
	const { fields } = (await call("get", { kind: "sites", id: ids.site })).record;
	const page = `https://${String(fields.domains).split(/[\s,]+/)[0]}/post`;
	const looked = await call("check_page", { site_id: ids.site, page });
	assert.equal(looked.topics[0].name, "Cooking");
	assert.equal(looked.topics[0].on_the_list, false);
	assert.match((await call("check_page", { site_id: ids.site, page: "https://elsewhere.example/" })).error, /on this site/);
});
