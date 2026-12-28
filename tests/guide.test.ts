/** The way to a first ad: looking at a page for the script and its slot, and what the Overview says at each step. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { check, faults } from "../src/flight/check.ts";
import { everything, add, d1, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const SERVER = "https://sponsors.example";
const SCRIPT = `<script async src="${SERVER}/shop/flight.js"></script>`;
const SLOT = '<div data-flight="top"></div>';

async function shop() {
	const { db } = await setUp();
	const all = await everything(db);
	return { db, all, site: all.sites[0] };
}

test("a page with the script and the slot is right, however they are written", async () => {
	const { all, site } = await shop();
	const said = (html: string) => faults(html, site, all.placements, SERVER);
	assert.deepEqual(said(SCRIPT + SLOT), []);
	assert.deepEqual(said(`<script data-src=${SERVER}/shop/flight.js type=lazy></script><div class=ad data-flight=top></div>`), []);
	assert.deepEqual(said(`<script>load("https:\\/\\/sponsors.example\\/shop\\/flight.js")</script><p data-flight='top'></p>`), []);
});

test("each usual fault is named", async () => {
	const { all, site } = await shop();
	const said = (html: string) => faults(html, site, all.placements, SERVER).join(" ");
	assert.match(said(SLOT), /script isn’t on this page/);
	assert.match(said(`<!-- ${SCRIPT} -->${SLOT}`), /script isn’t on this page/);
	assert.match(said(SCRIPT), /slot isn’t on this page/);
	assert.match(said(SCRIPT + '<div data-flight="side"></div>'), /slot for “side”/);
	assert.match(said(SCRIPT.replace("shop", "blog") + SLOT), /another site’s script, “blog”/);
	assert.match(said(SCRIPT.replace("sponsors.example", "old.example") + SLOT), /another address, old\.example/);
	// A placement that finds its own spot needs no slot.
	const own = all.placements.map((one) => ({ ...one, selector: "h1", position: "afterend" }));
	assert.deepEqual(faults(SCRIPT, site, own, SERVER), []);
});

test("a page on another domain, one that fails and one that never answers are each said", async () => {
	const { all, site } = await shop();
	const answer = (body: string, status = 200, url = "") => {
		const response = new Response(body, { status });
		Object.defineProperty(response, "url", { value: url });
		return async () => response;
	};
	const look = async (address: string, get: () => Promise<Response>) => (await check(address, site, all.placements, SERVER, get)).problems.join(" ");
	assert.equal(await look("https://shop.example/", answer(SCRIPT + SLOT, 200, "https://www.shop.example/")), "");
	assert.match(await look("https://shop.example/", answer("", 200, "https://shop.test/")), /on shop\.test, which isn’t one of Shop’s domains/);
	assert.match(await look("https://shop.example/", answer("", 403)), /error \(403\)/);
	assert.match(await look("https://shop.example/", () => Promise.reject(new Error("timeout"))), /didn’t open/);
	// A page without an end is left where enough of it was read.
	let sent = 0;
	const endless = new ReadableStream<Uint8Array>({ pull: (to) => to.enqueue(new Uint8Array(500_000).fill(32 + (sent++ % 2))) });
	assert.match(await look("https://shop.example/", async () => new Response(endless)), /script/);
	assert.ok(sent < 8, `${sent} pieces were read`);
	// Nothing is fetched for an address that isn't the site's.
	const never = () => assert.fail("fetched");
	assert.match(await look("https://elsewhere.example/", never), /isn’t one of Shop’s domains/);
	assert.match(await look("shop.example", never), /full address/);
});

test("the Overview leads from nothing to an ad that a page asked for", async (t) => {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string } }> };
	const send = async (input: object) =>
		JSON.stringify(
			(await route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request(`${SERVER}/_emdash/api`) })).blocks,
		);
	const overview = () => send({ type: "page_load", page: "/overview" });

	assert.match(await overview(), /Add a site/);
	const site = await add(db, "sites", { name: "Shop", domains: "shop.example", time_zone: "UTC" });
	assert.match(await overview(), /Add a placement/);
	const placement = await add(db, "placements", { site_id: String(site), name: "Top", selector: "" });
	const steps = await overview();
	for (const one of ["sponsors.example/shop/flight.js", 'data-flight=\\"top', "Make a test ad", "Check this page"]) assert.ok(steps.includes(one), one);

	// Pressed twice, it is made once.
	for (let press = 0; press < 2; press++) assert.match(await send({ type: "block_action", action_id: "test-ad", value: placement }), /Done: an ad is live/);
	const { orders, flights } = await everything(db);
	assert.deepEqual([orders.length, orders[0].kind, orders[0].starts === orders[0].ends, flights[0].tier], [1, "house", true, "house"]);

	t.mock.method(globalThis, "fetch", async () => new Response(SLOT));
	const checked = () => send({ type: "form_submit", action_id: "check", values: { page: "https://shop.example/blog" } });
	assert.match(await checked(), /Something is missing on shop\.example.*script isn’t on this page/);
	t.mock.method(globalThis, "fetch", async () => new Response(SCRIPT + SLOT));
	assert.match(await checked(), /The page has what it needs.*open it in your browser/);

	const asked = (requests: number, filled: number) =>
		sqlite.prepare("INSERT OR REPLACE INTO requests (day, placement_id, requests, filled) VALUES ('2027-01-10', ?, ?, ?)").run(placement, requests, filled);
	asked(1, 0);
	assert.match(await overview(), /Your website is connected/);
	asked(2, 1);
	assert.match(await overview(), /Almost there/);
	sqlite
		.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-10', ?, ?, ?, ?, 1)")
		.run(placement, flights[0].id, site, flights[0].creative_id);
	const done = await overview();
	assert.match(done, /Your ad is showing on shop\.example/);
	assert.doesNotMatch(done, /Make a test ad/);
});
