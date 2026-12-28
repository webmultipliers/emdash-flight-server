/** What a sponsor is shown and can check: private links, tags on links, what was left out, and what a placement did. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { isBot } from "../src/flight/bots.ts";
import { count } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { linksOf, setLink } from "../src/flight/links.ts";
import { isHost } from "../src/flight/networks.ts";
import { preview, previewToken } from "../src/flight/preview.ts";
import { csv, fromHosts, leftOut, type MailDid, mailDid, report } from "../src/flight/report.ts";
import { ask, bookRequest } from "../src/flight/requests.ts";
import { saveRules } from "../src/flight/rules.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage, sponsorPage } from "../src/flight/sponsor.ts";
import { history, lately, remove, sayLately, setPreview, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { readTags, TAGS, tagged } from "../src/flight/utm.ts";
import { addDays } from "../src/flight/time.ts";
import { everything, ACTOR, add, NOW, setUp, r2 } from "./helpers.ts";

const SERVER = "https://ads.example";
const ORIGIN = "https://shop.example";
const never = async () => false;

async function serving() {
	const records = await setUp();
	const { db } = records;
	const open = (kind: "results" | "order", key: string | null, method = "GET") =>
		orderPage(new Request(`${SERVER}/${kind}/${key}`, { method }), db, kind, String(key), never, NOW);
	const shown = async () => {
		const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, ORIGIN, NOW);
		return answer?.placements[0] as { token: string; fields: { url: string } };
	};
	const call = async (name: string, input: object): Promise<any> =>
		run(name, { db, library: db, bucket: r2().bucket, server: SERVER, actor: { name: "c", via: "mcp" }, now: NOW }, input);
	return { ...records, open, shown, call };
}

const FILLING = { site: "shop", placement: "top", order: "order-1" };

test("tags go on a link without changing what is there", () => {
	const tags = "utm_source={site}&utm_campaign={order}&ref=ad";
	const cases: [string, string][] = [
		["https://a.example/", "https://a.example/?utm_source=shop&utm_campaign=order-1&ref=ad"],
		["https://a.example/p?x=1%20y&z", "https://a.example/p?x=1%20y&z&utm_source=shop&utm_campaign=order-1&ref=ad"],
		["https://a.example/?", "https://a.example/?utm_source=shop&utm_campaign=order-1&ref=ad"],
		["https://a.example/#/start?a=1", "https://a.example/?utm_source=shop&utm_campaign=order-1&ref=ad#/start?a=1"],
		["https://a.example/?ref=mine", "https://a.example/?ref=mine&utm_source=shop&utm_campaign=order-1"],
		["https://a.example/?UTM_source=mine", "https://a.example/?UTM_source=mine&ref=ad"],
	];
	for (const [url, want] of cases) assert.equal(tagged(url, tags, FILLING), want);
	assert.equal(tagged("https://a.example/", "", FILLING), "https://a.example/");
	assert.equal(
		tagged("https://a.example/", "utm_campaign={order}", { ...FILLING, order: "Früh & 50%#" }),
		"https://a.example/?utm_campaign=Fr%C3%BCh%20%26%2050%25%23",
	);
	assert.equal(tagged("https://a.example/", "utm_campaign={order}", { ...FILLING, order: "{site}$&" }), "https://a.example/?utm_campaign=%7Bsite%7D%24%26");
});

test("tags that can't be filled in are named", () => {
	assert.deepEqual(readTags(TAGS), { tags: TAGS, bad: undefined });
	assert.equal(readTags("?utm_source=x\n utm_medium=y ").tags, "utm_source=x&utm_medium=y");
	for (const bad of ["utm_source", "utm_source=", "utm source=x", "utm_source={sponsor}", "a=#b"]) assert.equal(readTags(bad).bad, bad);
});

test("an ad's link gets its site's tags, an order's campaign, or none", async () => {
	const { db, site, order, creative, shown } = await serving();
	const url = async () => (await shown()).fields.url;
	assert.equal(await url(), "https://northwind.example/?utm_source=shop&utm_medium=sponsorship&utm_campaign=order-1&utm_content=top");
	await add(db, "orders", { name: "Cheap deal", campaign: "spring sale" }, order);
	assert.match(await url(), /utm_campaign=spring%20sale/);
	await add(db, "creatives", { tags: false }, creative);
	assert.equal(await url(), "https://northwind.example/");
	await add(db, "creatives", { tags: true }, creative);
	await add(db, "sites", { utm: "" }, site);
	assert.equal(await url(), "https://northwind.example/");
	await assert.rejects(add(db, "sites", { utm: "utm_source={sponsor}" }, site), /can’t be used/);
	assert.match((await history(db, "creatives", creative))[0].what, /UTM tags on its link turned on/);
});

test("a preview's link has the tags it will have", async () => {
	const { db, creative, sponsor } = await serving();
	const shows = async (id: number) => {
		await setPreview(db, id, NOW + 1000, ACTOR, NOW);
		return (await preview(db, { v: 1, site: "shop", token: await previewToken(db, id, NOW + 1000) }, ORIGIN, NOW))?.fields.url;
	};
	assert.match(String(await shows(creative)), /utm_campaign=order-1&utm_content=top$/);
	const unbooked = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "N", desc: "x", ctatext: "y", url: "https://n.example/" });
	assert.match(String(await shows(unbooked)), /utm_campaign=preview&utm_content=preview$/);
});

test("known bots are told from readers", () => {
	const reader = [
		null,
		"",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
		"Mozilla/5.0 (Linux; Android 13; CUBOT KINGKONG 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
		"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0]",
	];
	const bots = [
		"Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36",
		"Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
		"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
		"Mozilla/5.0 (Macintosh) Chrome/131.0.0.0 Safari/537.36 Chrome-Lighthouse",
		"facebookexternalhit/1.1",
		"curl/8.5.0",
		"Mozilla/5.0 (compatible; Baiduspider/2.0)",
	];
	for (const one of reader) assert.equal(isBot(one), false, String(one));
	for (const one of bots) assert.equal(isBot(one), true, one);
});

test("a hosting company's network is known by its number, and one where readers come out isn't there", () => {
	for (const one of [16509, 24940, 14061]) assert.equal(isHost(one), true, String(one));
	for (const one of [13335, 15169, 7922, "16509", undefined]) assert.equal(isHost(one), false, String(one));
});

test("showings from hosting companies count where the operator lets them, and reports, files and the sponsor's page say how many", async () => {
	const { db, sqlite, sponsor, order, shown, open } = await serving();
	await saveRules(db, 0, { hosting: "count" }, ACTOR, NOW);
	const readers = [await shown(), await shown(), await shown()];
	const send = (at: number, events: string[], hosted: boolean) =>
		count(db, { v: 1, token: readers[at].token, events }, ORIGIN, NOW + 2, false, hosted ? 16509 : 7922);
	await send(0, ["served", "seen"], true);
	// The same showing again, and a click later on, are no other showing.
	await send(0, ["served", "seen"], true);
	await send(0, ["served", "seen", "click"], true);
	await send(1, ["served", "seen"], false);
	await send(2, ["served"], true);
	assert.deepEqual({ ...sqlite.prepare("SELECT served, seen, clicks, hosted FROM totals").get() }, { served: 3, seen: 2, clicks: 1, hosted: 2 });
	const [{ day }] = sqlite.prepare("SELECT day FROM totals").all() as { day: string }[];
	const its = await report(db, { sponsor, from: day, to: day });
	assert.equal(its.hosted, 2);
	const words = "At least 2 of the 3 served (66.7%) came from networks of hosting companies";
	assert.ok(fromHosts(its.hosted, its.total.served).startsWith(words));
	assert.ok(csv("Acme", its).includes(words));
	assert.equal((await report(db, { sponsor: sponsor + 1, from: day, to: day })).hosted, 0);
	assert.ok((await (await open("results", (await linksOf(db, order)).results)).text()).includes(words));
	// Nothing says so where none is known.
	assert.equal(fromHosts(0, 3), "");
});

test("a known bot gets an ad, isn't counted, and is reported as left out", async () => {
	const { db, sqlite, sponsor, order, shown, open } = await serving();
	const done: Promise<unknown>[] = [];
	const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, ORIGIN, NOW, (work) => done.push(work), undefined, true);
	assert.equal(done.length, 0);
	const { token } = answer?.placements[0] as { token: string };
	await count(db, { v: 1, token, events: ["served", "seen"] }, ORIGIN, NOW + 2, true);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM totals").get()?.n, 0);
	const reader = await shown();
	for (let turn = 0; turn < 3; turn++) await count(db, { v: 1, token: reader.token, events: ["served", "seen"] }, ORIGIN, NOW + 2);

	const said = "Left out of the counts: 2 repeated something already counted; 1 came from a known bot.";
	const results = await report(db, { sponsor, from: "2027-01-01", to: "2027-01-31" });
	assert.equal(leftOut(results.refused), said);
	assert.ok(csv("Northwind", results).includes(said));
	assert.ok(
		JSON.stringify(screen({ view: "reports" }, await everything(db), { changes: [], days: [], images: [], report: results }, SERVER, NOW)).includes(said),
	);
	assert.ok((await (await open("results", (await linksOf(db, order)).results)).text()).includes(said));
	assert.equal(leftOut([]), "Left out of the counts: nothing.");
	assert.match(leftOut([{ reason: "too-soon", refused: 1200 }]), /1,200 were seen or clicked within a second/);
});

test("every order has two links, and each opens its own page", async () => {
	const { db, sqlite, order, open } = await serving();
	const links = await linksOf(db, order);
	assert.deepEqual(await linksOf(db, order), links, "they stay the same");
	assert.match(`${links.results} ${links.order}`, /^[a-f0-9]{32} [a-f0-9]{32}$/);
	sqlite.exec("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-09', 1, 1, 1, 1, 1400, 700, 7)");

	const results = await open("results", links.results);
	const page = await results.text();
	assert.ok(page.includes("<td>1,400</td><td>700</td><td>7</td>") && page.includes("Northwind on Shop"));
	assert.ok(page.includes("utm_campaign=order-1"), "the link as readers open it");
	assert.deepEqual([results.headers.get("Referrer-Policy"), results.headers.get("Cache-Control")], ["same-origin", "no-store"]);
	assert.ok(page.includes('name="robots" content="noindex"'));
	for (const hidden of [links.order as string, "1,250", "<form", "tier"]) assert.equal(page.includes(hidden), false, hidden);

	const own = await (await open("order", links.order)).text();
	assert.ok(own.includes(`${SERVER}/results/${links.results}`) && own.includes("Your ad is showing."));
	assert.equal((await open("order", links.results)).status, 404, "one link never opens the other page");
	assert.equal((await open("results", links.order)).status, 404);
	assert.equal((await open("results", links.results, "POST")).status, 405);
});

test("a link that is replaced or turned off stops working, and the other one doesn't", async () => {
	const { db, order, open } = await serving();
	const first = await linksOf(db, order);
	const second = await setLink(db, order, "results", true, ACTOR, NOW);
	assert.notEqual(second.results, first.results);
	assert.deepEqual([(await open("results", first.results)).status, (await open("results", second.results)).status], [404, 200]);
	const off = await setLink(db, order, "results", false, ACTOR, NOW);
	assert.deepEqual([off.results, off.order], [null, first.order]);
	assert.equal((await open("results", second.results)).status, 404);
	assert.equal((await (await open("order", first.order)).text()).includes("/results/"), false);
	await assert.rejects(setLink(db, order, "results", false, ACTOR, NOW), /already off/);
	await assert.rejects(setLink(db, 99, "results", true, ACTOR, NOW), /gone/);
	assert.deepEqual(
		(await history(db, "orders", order)).slice(0, 2).map((one) => one.what),
		["Results link turned off", "Results link replaced"],
	);
});

test("a draft has no results yet, and a deleted order has no page", async () => {
	const { db, sponsor, open } = await serving();
	const draft = await add(db, "orders", { sponsor_id: String(sponsor), kind: "paid", status: "draft", payment: "", starts: "2027-01-01", ends: "" });
	const { results, order } = await linksOf(db, draft);
	assert.match(await (await open("results", results)).text(), /no results yet/);
	assert.match(await (await open("order", order)).text(), /Accepted/);
	await remove(db, "orders", draft, ACTOR, NOW);
	assert.equal((await open("order", order)).status, 404);
});

test("the link a sponsor got when they asked is their order's, until it is replaced", async () => {
	const { db, site, placement, open } = await serving();
	await add(db, "sites", { selling: true }, site);
	const pack = await add(db, "packages", { name: "Week", placements: [String(placement)], days: 7 });
	const all = await everything(db);
	const answers = {
		package: String(pack),
		page: "",
		agree: "",
		starts: "2027-01-12",
		sponsored: "Contoso",
		website: "https://c.example/",
		email: "a@c.example",
	};
	const words = { desc: "Fast.", ctatext: "See", url: "https://c.example/", note: "" };
	const chosen = all.packages[0];
	const key = (await ask(db, all.sites[0], chosen, { ...answers, ...words }, "", "me", SERVER, NOW)) as string;
	const asked = () => sponsorPage(new Request(`${SERVER}/shop/sponsor/${key}`), db, "shop", key, async () => "me", never, NOW, r2().bucket);
	const order = await bookRequest(db, 1, null, "Hello Ada.", ACTOR, NOW);
	assert.equal((await asked()).status, 200, "before anyone looked for the order's links");
	assert.equal((await linksOf(db, order)).order, key);
	assert.ok((await (await open("order", key)).text()).includes("Hello Ada.") && (await asked()).status === 200);
	await setLink(db, order, "order", true, ACTOR, NOW);
	assert.deepEqual([(await asked()).status, (await open("order", key)).status], [404, 404]);
});

test("an AI app reads an order's links and can turn one off", async () => {
	const { order, call } = await serving();
	const { links } = await call("get", { kind: "orders", id: order });
	assert.match(links.results, /^https:\/\/ads\.example\/results\/[a-f0-9]{32}$/);
	assert.equal((await call("order_link", { order_id: order, link: "results", action: "off" })).links.results, "off");
	assert.match((await call("order_link", { order_id: 99, link: "order", action: "replace" })).error, /gone/);
});

test("what a placement did in 30 days is there to price it, and sponsors see it only when it is turned on", async () => {
	const { db, sqlite, site, placement, call } = await serving();
	const spare = await add(db, "placements", { site_id: String(site), name: "Spare" });
	sqlite.exec(`INSERT INTO requests (day, placement_id, requests, filled) VALUES ('2026-12-11', 1, 5000, 1), ('2026-12-12', 1, 1000, 900), ('2027-01-10', 1, 500, 400);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2026-12-01', 1, 1, 1, 1, 9, 9, 9), ('2027-01-10', 1, 1, 1, 1, 1200, 800, 3)`);
	const did = await lately(db, "2027-01-10");
	assert.deepEqual(
		{ ...did.get(placement) },
		{
			since: "2026-12-12",
			requests: 1500,
			served: 1200,
			seen: 800,
			clicks: 3,
			whole: true,
			email: false,
			days: [
				{ day: "2026-12-12", served: 0, seen: 0, clicks: 0 },
				{ day: "2027-01-10", served: 1200, seen: 800, clicks: 3 },
			],
		},
	);
	assert.equal(did.get(spare), undefined);
	assert.match(sayLately([did.get(spare)]), /No history yet/);
	const words = /asked for an ad 1,500, served 1,200, seen 800\..*December 12, 2026.*not a promise/;
	assert.match(sayLately([did.get(placement), undefined]), words);
	assert.match((await call("get", { kind: "placements", id: placement })).last_30_days, words);

	await add(db, "sites", { selling: true }, site);
	const values: Values = { name: "Week", placements: [String(placement)], days: 7 };
	const pack = await add(db, "packages", values);
	const page = async () => (await sponsorPage(new Request(`${SERVER}/shop/sponsor`), db, "shop", undefined, async () => "me", never, NOW, r2().bucket)).text();
	assert.equal((await page()).includes("1,500"), false);
	await add(db, "packages", { history: true }, pack);
	assert.match(await page(), words);
	const details = { changes: [], days: [], images: [], lately: did };
	const listed = JSON.stringify(screen({ view: "placements" }, await everything(db), details, SERVER, NOW));
	assert.match(listed, /"requests":1500,"served":1200,"seen":800/);
	assert.match(listed, /"requests":"","served":"","seen":""/);
	for (const place of [
		{ view: "packages", id: "new" },
		{ view: "packages", id: pack },
		{ view: "placements", id: spare },
	] as const)
		assert.match(JSON.stringify(screen(place, await everything(db), details, SERVER, NOW)), /No history yet/);
});

test("a long order's results print by week, then by month, with the same total", async () => {
	const { db, sqlite, order, flight, open } = await serving();
	const { results: key } = await linksOf(db, order);
	const page = async () => (await open("results", key)).text();
	const fill = (from: string, days: number) => {
		for (let day = 0; day < days; day++)
			sqlite
				.prepare("INSERT OR REPLACE INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, 1, 1, ?, 1, 10, 5, 1)")
				.run(addDays(from, day), flight);
	};
	fill("2026-12-20", 20);
	assert.doesNotMatch(await page(), /aria-label="Results: (Week|Month)"/);
	fill("2026-10-05", 90);
	const weeks = await page();
	assert.match(weeks, /<div class="printed">.*Results: Week/s);
	assert.match(weeks, /October 5, 2026 to October 11, 2026<\/th><td>70</);
	assert.match(weeks, /print the page/);
	assert.equal(weeks.match(/<tr class="total"><th scope="row">All days<\/th><td>960</g)?.length, 2, "the same total on screen and paper");
	fill("2026-03-01", 300);
	assert.match(await page(), /October 2026<\/th><td>310</);
	assert.doesNotMatch(weeks, /USD|\$/);
});

test("what ads in emails did is told for an order, a flight and a placement, each with its own", async () => {
	const { db, sqlite, order, flight, flightValues, placement } = await setUp();
	const second = await add(db, "flights", flightValues);
	const put = sqlite.prepare("INSERT INTO email_totals (day, placement_id, flight_id, creative_id, loads, clicks) VALUES ('2027-01-05', ?, ?, 1, ?, ?)");
	put.run(placement, flight, 100, 10);
	put.run(placement, second, 20, 2);
	// The number of a flight is the number of a placement too.
	put.run(second, 999, 3, 1);
	const did = async (of: "order" | "flight" | "placement", id: number) => {
		const one = await mailDid(db, of, id).first<MailDid>();
		return [one?.loads, one?.clicks];
	};
	assert.deepEqual(await did("order", order), [120, 12]);
	assert.deepEqual(
		[await did("flight", flight), await did("flight", second)],
		[
			[100, 10],
			[20, 2],
		],
	);
	assert.deepEqual(
		[await did("placement", placement), await did("placement", second)],
		[
			[120, 12],
			[3, 1],
		],
	);
	assert.equal(leftOut([{ reason: "bot", refused: 0 }]), "Left out of the counts: nothing.");
});

test("what ran in a placement is told with that placement's own counts", async () => {
	const { db, sqlite, site, placement, flight, flightValues } = await setUp();
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side" });
	const second = await add(db, "flights", { ...flightValues, placement_id: String(side) });
	const put = sqlite.prepare(
		"INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', ?, ?, ?, 1, ?, ?, ?)",
	);
	put.run(placement, flight, site, 100, 50, 5);
	put.run(side, second, site, 30, 20, 1);
	const { path } = await report(db, { sponsor: 0, from: "2027-01-01", to: "2027-01-31" });
	const did = Object.fromEntries(path.map((one) => [one.placement, one.did]));
	assert.deepEqual(did, { Side: { cash: { served: 30, seen: 20, clicks: 1 } }, Top: { cash: { served: 100, seen: 50, clicks: 5 } } });
});
