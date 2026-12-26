/** What came of the clicks: sales a sponsor's system reports, and what the page behind a house ad says. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { KEPT, LEFT_OUT } from "../src/flight/backup.ts";
import { decide } from "../src/flight/decide.ts";
import { readGoals, traced } from "../src/flight/goals.ts";
import { linksOf } from "../src/flight/links.ts";
import { forgetTold, MOST_A_DAY, outcomes, readSale, setTeller, type Teller, tellerOf } from "../src/flight/outcomes.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, remove } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";
import { onPage } from "./page.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");
const SERVER = "https://ads.example";
const SHOP = "https://shop.example";
const today = () => new Date().toISOString().slice(0, 10);

/** A server whose order can be told about sales, and a house ad for a page of the site. */
async function world() {
	const records = await setUp();
	const { db, sponsor, orderValues, flightValues, site, order } = records;
	await add(db, "sites", { goals: "signup Sign-ups\nupgrade" }, site);
	records.sqlite.exec("UPDATE sites SET ceiling = 3");
	const env = { FLIGHT_DB: db, FLIGHT_LIMIT: { limit: async () => ({ success: true }) }, FLIGHT_CROWD: { limit: async () => ({ success: true }) } };
	const ask = (path: string, init?: RequestInit) => handleFlight(new Request(SERVER + path, init), env as unknown as FlightEnv) as Promise<Response>;
	const sell = async (teller: Teller, body: unknown, secret: string | null = teller.secret) => {
		const headers: Record<string, string> = secret ? { Authorization: `Bearer ${secret}` } : {};
		return (await ask(`/sold/${teller.address}`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) })).status;
	};
	const turnOn = async (now = NOW) => {
		await setTeller(db, order, true, ACTOR, now);
		return (await tellerOf(db, order)) as Teller;
	};
	const own = await add(db, "orders", { ...orderValues, kind: "house", amount: "" });
	const page = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "Shop", desc: "Join us.", ctatext: "Join", url: `${SHOP}/join?a=1#form` });
	const flight = await add(db, "flights", { ...flightValues, order_id: String(own), creative_id: String(page), tier: "house" });
	const reach = (goal: string, { from = `${flight}-${page}`, origin = SHOP, agent = "Mozilla/5.0", more = {} } = {}) =>
		ask("/v1/reached", { method: "POST", headers: { Origin: origin, "User-Agent": agent }, body: JSON.stringify({ v: 1, site: "shop", from, goal, ...more }) });
	const kept = (table: "sales" | "reached") =>
		records.sqlite
			.prepare(`SELECT * FROM ${table} ORDER BY times DESC`)
			.all()
			.map((one) => ({ ...one }));
	return { ...records, ask, sell, turnOn, reach, kept, own, page, house: flight };
}

test("a sale is read by its kind and number, and the rest is left where it is", () => {
	assert.deepEqual(readSale({}), { what: "sale", times: 1 });
	assert.deepEqual(readSale({ what: "trial", times: "3", email: "a@b.example" }), { what: "trial", times: 3 });
	for (const bad of [{ what: "toString" }, { times: 0 }, { times: 1.5 }, { times: 1001 }, { times: "x" }, { what: 4 }]) assert.equal(readSale(bad), null);
});

test("a sponsor's system reports sales with its secret, and only the day's total is kept", async () => {
	const { sell, turnOn, kept, order, ask } = await world();
	const teller = await turnOn();
	assert.equal(await sell(teller, { what: "sale", customer: "jo@buyer.example", amount: 99 }), 200);
	assert.equal(await sell(teller, { what: "sale", times: 2, secret: teller.secret }, null), 200, "the secret can come in the body");
	assert.equal(await sell(teller, { what: "lead" }), 200);
	const [sale, ...rest] = kept("sales");
	assert.deepEqual([Object.keys(sale).sort(), sale.order_id, sale.what, sale.times], [["day", "order_id", "times", "what"], order, "sale", 3]);
	assert.equal(rest.length, 1);
	assert.equal(await sell(teller, { what: "sale" }, "wrong"), 403);
	assert.equal(await sell(teller, { what: "sale" }, null), 403);
	assert.equal(await sell({ ...teller, address: "a".repeat(32) }, {}), 403, "nobody learns which of the two is wrong");
	assert.equal(await sell(teller, { what: "refund" }), 400);
	assert.equal((await ask(`/sold/${teller.address}`)).status, 405);
	assert.equal(kept("sales").length, 2);
});

test("a sale that comes again with the same ID counts once, for a week", async () => {
	const { sell, turnOn, kept, sqlite, db } = await world();
	const teller = await turnOn();
	const times = () => kept("sales").map((one) => [one.what, one.times]);
	for (const id of ["1047", 1047, "1047"]) assert.equal(await sell(teller, { id, times: 2 }), 200);
	assert.deepEqual(times(), [["sale", 2]]);
	assert.equal(await sell(teller, { id: "1047", what: "lead" }), 200);
	assert.equal(await sell(teller, { id: "1048" }), 200);
	assert.deepEqual(times(), [
		["sale", 3],
		["lead", 1],
	]);
	assert.equal(await sell(teller, { id: "x".repeat(201) }), 400);
	assert.equal(await sell(teller, { id: { a: 1 } }), 400);
	assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM told_sales").all()), /1047/);
	// One that found the day full isn't remembered, so it can be sent again.
	sqlite.exec(`UPDATE sales SET times = ${MOST_A_DAY}`);
	assert.equal(await sell(teller, { id: "1049" }), 429);
	assert.equal(await sell(teller, { id: "1048" }), 200);
	sqlite.exec("UPDATE sales SET times = 1");
	assert.equal(await sell(teller, { id: "1049" }), 200);
	assert.equal(times()[0][1], 2);
	await forgetTold(db, Date.now() / 1000 + 8 * 86400);
	assert.equal(sqlite.prepare("SELECT 1 FROM told_sales").get(), undefined);
});

test("a flood of sales stops counting, and a new secret ends the old one", async () => {
	const { sell, turnOn, kept, sqlite, db, order } = await world();
	const teller = await turnOn();
	assert.equal(await sell(teller, { times: 1000 }), 200);
	sqlite.exec(`UPDATE sales SET times = ${MOST_A_DAY}`);
	assert.equal(await sell(teller, {}), 429);
	assert.equal(kept("sales")[0].times, MOST_A_DAY);
	const next = await turnOn();
	assert.notDeepEqual([next.address, next.secret], [teller.address, teller.secret]);
	assert.equal(await sell(teller, { what: "lead" }), 403);
	assert.equal(await sell(next, { what: "lead" }), 200);
	await setTeller(db, order, false, ACTOR, NOW);
	assert.equal(await sell(next, { what: "lead" }), 403);
	assert.equal(kept("sales").length, 2, "what was reported stays");
	await assert.rejects(setTeller(db, order, false, ACTOR, NOW), /already off/);
	const said = JSON.stringify(await history(db, "orders", order));
	assert.match(said, /Address for sales replaced/);
	assert.equal(said.includes(next.secret) || said.includes(teller.secret), false);
	assert.ok(LEFT_OUT.includes("tellers") && KEPT.sales && KEPT.reached);
});

test("the link of a house ad says which ad it was, only on the site's own domain", async () => {
	const { house, page, own, db, flight } = await world();
	const shop = { domains: ["shop.example"], goals: "signup" };
	assert.equal(traced(`${SHOP}/join?a=1#form`, shop, 7, 9), `${SHOP}/join?a=1&flight-from=7-9#form`);
	assert.equal(traced("https://other.example/", shop, 7, 9), "https://other.example/");
	assert.equal(traced(`${SHOP}/`, { ...shop, goals: "" }, 7, 9), `${SHOP}/`);
	const shown = async () => {
		const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, SHOP, NOW);
		return (answer?.placements[0] as { fields?: { url: string } }).fields?.url;
	};
	assert.equal((await shown())?.includes("flight-from"), false, "a sponsor's link never has it");
	await add(db, "flights", { enabled: false }, flight);
	assert.equal(
		await shown(),
		`${SHOP}/join?a=1&utm_source=shop&utm_medium=sponsorship&utm_campaign=order-${own}&utm_content=top&flight-from=${house}-${page}#form`,
	);
});

test("a goal counts once it is listed, for a house ad of this site, up to the daily limit", async () => {
	const { reach, kept, house, page, flight, creative, db, own } = await world();
	assert.equal((await reach("signup", { more: { email: "jo@reader.example", id: "abc" } })).status, 200);
	const [one] = kept("reached");
	assert.deepEqual(Object.keys(one).sort(), ["creative_id", "day", "flight_id", "goal", "times"]);
	await reach("nothing");
	await reach("signup", { origin: "https://evil.example" });
	await reach("signup", { from: `${flight}-${creative}` });
	await reach("signup", { from: `${house}-${creative}` });
	await reach("signup", { from: "1 OR 1" });
	await reach("signup", { agent: "Googlebot/2.1" });
	assert.equal(kept("reached")[0].times, 1);
	assert.equal(kept("reached").length, 1);
	for (let again = 0; again < 5; again++) await reach("signup");
	assert.equal(kept("reached")[0].times, 3, "a site's daily limit holds here too");
	const [came] = await outcomes(db, { creative: page });
	assert.deepEqual([came.by, came.what, came.times, came.clicks, came.order_id], ["page", "Sign-ups", 3, 0, own]);
	assert.deepEqual(await outcomes(db, { sites: [999] }), []);
});

test("goals are typed one on a line", async () => {
	assert.deepEqual(readGoals(" signup  Sign-ups \n\nupgrade"), { goals: "signup Sign-ups\nupgrade", bad: undefined });
	for (const bad of ["Sign up", "a\na", Array.from({ length: 11 }, (_, at) => `g${at}`).join("\n")]) assert.ok(readGoals(bad).bad, bad);
	const { db, site } = await setUp();
	await assert.rejects(add(db, "sites", { goals: "Sign up!" }, site), /Sign up!/);
});

test("the page an ad led to says a goal once, and nothing about its reader", async () => {
	const sent: object[] = [];
	const serve = async (body: object) => {
		if ("goal" in body) sent.push(body);
		return null;
	};
	const said = "window.flight = { cmd: [() => { window.first = flight.reached('signup'); flight.reached('signup'); }] };";
	const { close } = await onPage(
		"<p>Welcome</p>",
		{},
		`history.replaceState(null, "", "/join?flight-from=7-9&email=jo"); document.cookie = "me=jo"; ${said}`,
		serve,
	);
	assert.deepEqual(sent, [{ v: 1, site: "shop", from: "7-9", goal: "signup" }]);
	close();
	const { close: end } = await onPage("<p>Welcome</p>", {}, said, serve);
	assert.equal(sent.length, 1, "a page that no ad opened says nothing");
	end();
});

test("clicks and what came of them stand side by side, with who says so", async () => {
	const { db, sqlite, sell, turnOn, reach, order, own, page, flight, site, placement, creative } = await world();
	const teller = await turnOn();
	await sell(teller, { times: 4 });
	await reach("signup");
	sqlite
		.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, 900, 800, 37)")
		.run(today(), site, placement, flight, creative);
	const links = await linksOf(db, order);
	const all = await everything(db);
	const came = await outcomes(db, { order });
	assert.deepEqual([came[0].clicks, came[0].times, came[0].by], [37, 4, "sponsor"]);
	const shown = (place: object, details: object) =>
		JSON.stringify(screen(place as never, all, { changes: [], days: [], images: [], ...details } as never, SERVER, NOW));
	const onOrder = shown({ view: "orders", id: order }, { came, links, teller });
	for (const words of ["What came of the clicks", "Counted on the website", "can’t check them", teller.address, "Replace both"])
		assert.ok(onOrder.includes(words), words);
	assert.ok(shown({ view: "creatives", id: page }, { came: await outcomes(db, { creative: page }) }).includes("The page behind the ad"));
	assert.equal(shown({ view: "orders", id: own }, { links: await linksOf(db, own), teller: null }).includes("Sales the sponsor reports"), false);

	const { results, order: key } = links as { results: string; order: string };
	const open = async (kind: "results" | "order", which: string) =>
		(await orderPage(new Request(`${SERVER}/${kind}/${which}`), db, kind, which, async () => false, Math.floor(Date.now() / 1000))).text();
	const [byAll, theirs] = [await open("results", results), await open("order", key)];
	for (const html of [byAll, theirs]) assert.match(html, /What came of the clicks[\s\S]*Reported by the sponsor[\s\S]*<td>4<\/td>/);
	assert.ok(theirs.includes(teller.secret) && theirs.includes(teller.address));
	assert.equal(byAll.includes(teller.secret) || byAll.includes(teller.address), false, "the page that is passed on has no secret");

	const call = (name: string, input: object): Promise<any> =>
		run(name, { db, library: db, bucket: r2().bucket, server: SERVER, actor: { name: "c", via: "mcp" }, now: NOW }, input);
	const told = JSON.stringify(await call("get", { kind: "orders", id: order }));
	assert.match(told, /"said_by":"the sponsor"/);
	assert.equal(told.includes(teller.secret), false, "a tool never says the secret");
});

test("an order's sales go with it", async () => {
	const { db, sell, turnOn, kept, order, flight, sqlite } = await world();
	await sell(await turnOn(), {});
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	assert.equal(kept("sales").length, 0);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM tellers").get()?.n, 0);
});
