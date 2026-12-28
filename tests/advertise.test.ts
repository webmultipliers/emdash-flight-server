/** The "Advertise here" ad, and the steps from a first ad to a page where sponsors can buy one. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { advertise } from "../src/flight/advertise.ts";
import { inspect } from "../src/flight/inspect.ts";
import { LIMITS } from "../src/flight/creative.ts";
import { standing } from "../src/flight/store.ts";
import { ACTOR, add, d1, everything, NOW, setUp, storage } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const SERVER = "https://ads.example";
const PAGE = `${SERVER}/shop/sponsor`;

/** The usual site, with a package on a page that is open. */
async function selling() {
	const records = await setUp();
	const { db, site, placement } = records;
	const pack = await add(db, "packages", {
		name: "Top for a week",
		site_id: String(site),
		placements: [String(placement)],
		days: 7,
		amount: "50",
		currency: "USD",
	});
	await add(db, "sites", { selling: true }, site);
	const press = (id = placement) => advertise(db, id, SERVER, ACTOR, NOW);
	return { ...records, pack, press };
}

test("pressed twice, the ad is there once, as a house ad without an end", async () => {
	const { db, press, site } = await selling();
	assert.equal((await press()).again, false);
	assert.equal((await press()).again, true);
	const all = await everything(db);
	const ads = all.creatives.filter((one) => one.url === PAGE);
	const its = all.flights.filter((one) => one.creative_id === ads[0].id);
	assert.deepEqual([ads.length, its.length, its[0].tier, its[0].ends], [1, 1, "house", ""]);
	const order = all.orders.find((one) => one.id === its[0].order_id)!;
	assert.deepEqual([order.kind, order.amount], ["house", null]);
	assert.ok([...ads[0].desc].length <= LIMITS.desc && [...ads[0].sponsored].length <= LIMITS.sponsored);
	assert.doesNotMatch(`${ads[0].desc} ${ads[0].ctatext}`, /\d|\$|free/i, "it promises no price, readers or days");
	assert.equal(standing(its[0], all, NOW).state, "Live");

	// Once its order is over, a press makes a new one, with the same ad.
	await add(db, "orders", { status: "cancelled" }, order.id);
	assert.equal((await press()).again, false);
	assert.equal((await everything(db)).creatives.filter((one) => one.url === PAGE).length, 1);
	assert.equal(site, 1);
});

test("a sponsor's part stays the same, and only what is left says “Advertise here”", async () => {
	const { db, press, placement, flight } = await selling();
	const chances = async () => {
		const tested = await inspect(db, await everything(db), { placement }, NOW);
		return new Map(tested!.flights.map((one) => [one.id, one.chance]));
	};
	assert.equal((await chances()).get(flight), 1);
	await press();
	assert.deepEqual([...(await chances()).values()], [1, 0], "a sponsor without a share of their own keeps all of it");
	await add(db, "flights", { voice: 40 }, flight);
	const after = await chances();
	assert.equal(after.get(flight), 0.4);
	assert.deepEqual([...after.values()].map((one) => Math.round(one * 10)).sort(), [4, 6]);
	await add(db, "flights", { voice: 100 }, flight);
	assert.deepEqual(
		[...(await chances()).values()].filter((one) => one > 0),
		[1],
	);
});

test("while the page is off, the ad says so and shows to nobody", async () => {
	const { db, press, site, flight, shows } = await selling();
	await press();
	await add(db, "flights", { enabled: false }, flight);
	assert.ok((await shows())?.fields);
	await add(db, "sites", { selling: false }, site);
	assert.equal((await shows())?.fields, undefined);
	const all = await everything(db);
	const its = all.flights.find((one) => one.tier === "house")!;
	assert.match(standing(its, all, NOW).problems.join(" "), /page for sponsors, which is off/);
	await assert.rejects(press, /page for sponsors first/);
	// Someone else's page, and the same address on the website itself, are no business of that switch.
	await add(db, "creatives", { url: "https://shop.example/shop/sponsor" }, its.creative_id);
	assert.ok((await shows())?.fields);
});

test("a placement without text ads gets one that is drawn, and one for pictures says what to do", async () => {
	const { db, press, site } = await selling();
	const spot = (name: string, formats: string[], sizes = "") => add(db, "placements", { site_id: String(site), name, formats, sizes, selector: "" });
	const side = await spot("Side", ["html"], "300x250");
	assert.equal((await press(side)).again, false);
	const all = await everything(db);
	const ad = all.creatives.find((one) => one.format === "html")!;
	assert.equal(ad.size, "300x250");
	const its = all.flights.find((one) => one.creative_id === ad.id)!;
	assert.deepEqual([standing(its, all, NOW).state, standing(its, all, NOW).problems], ["Live", []]);
	const kept = await db.prepare("SELECT * FROM ad_code").all();
	assert.match(JSON.stringify(kept.results), /clickurl.*Advertise here/);
	const banner = await spot("Banner", ["banner"], "728x90");
	await assert.rejects(() => press(banner), /only pictures/);
});

test("the Overview goes on from the first ad to a page that sells", async () => {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	Object.assign(env, { FLIGHT_DB: db, DB: storage().library });
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string; message: string } }>;
	};
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request(`${SERVER}/_emdash/api`) });
	const press = async (action_id: string, value?: unknown) => JSON.stringify(await send({ type: "block_action", action_id, value }));
	const overview = async () => JSON.stringify((await send({ type: "page_load", page: "/overview" })).blocks);

	// What a step asks for leads back to the steps, also when it wasn't right the first time.
	const form = await press("go:sites", { view: "sites", id: "new", given: { back: "overview" } });
	assert.match(form, /save:sites:new:overview/);
	assert.match(form, /Back to the steps/);
	assert.match(JSON.stringify(await send({ type: "form_submit", action_id: "save:sites:new:overview", values: { name: "" } })), /save:sites:new:overview/);
	const values = { name: "Shop", key: "shop", domains: "shop.example", time_zone: "UTC", enabled: true };
	assert.match(JSON.stringify(await send({ type: "form_submit", action_id: "save:sites:new:overview", values })), /"text":"Overview"/);
	const { sites } = await everything(db);
	const site = sites[0].id;
	const placement = await add(db, "placements", { site_id: String(site), name: "Top", selector: "" });
	await press("test-ad", placement);
	const { flights } = await everything(db);
	sqlite
		.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-10', ?, ?, ?, ?, 1)")
		.run(placement, flights[0].id, site, flights[0].creative_id);

	const first = await overview();
	assert.match(first, /Your ad is showing on shop\.example/);
	assert.match(first, /Make a package/);
	assert.match(first, /after 30 days of visits/);
	assert.doesNotMatch(first, /"action_id":"(open-page|advertise)"/);
	assert.match(await press("open-page", site), /Add a package/);
	const given = { back: "overview", placements: String(placement) };
	assert.match(
		await press("go:packages", { view: "packages", id: "new", given }),
		new RegExp(`"initial_value":\\["${placement}"\\]|"initial_value":"${placement}"`),
	);

	await add(db, "packages", { site_id: String(site), name: "Top for a week", placements: [String(placement)], days: 7, amount: "50", currency: "USD" });
	const second = await overview();
	assert.match(second, /“Top for a week” is ready to sell/);
	assert.match(second, /which days are free.*media kit at https:\/\/ads\.example\//);
	assert.match(second, /"action_id":"open-page"/);
	assert.equal((await everything(db)).sites[0].selling, false, "nothing opens by itself");

	const third = await press("open-page", site);
	assert.match(third, /"code":"https:\/\/ads\.example\/shop\/sponsor"/);
	assert.match(third, /"action_id":"advertise"/);
	const said = await press("advertise", { id: placement, from: "overview" });
	assert.match(said, /“Advertise here” is in “Top”.*It is live/);
	assert.match(await press("go:placements", { view: "placements", id: placement }), /“Advertise here” is in “Top”/);

	// Hidden, and found again.
	const hidden = await press("steps-hide");
	assert.doesNotMatch(hidden, /Share it/);
	assert.match(hidden, /"action_id":"steps-show"/);
	assert.match(await press("steps-show"), /Share it/);

	// Once something is sold there is nothing left to lead to.
	const sponsor = await add(db, "sponsors", { name: "Northwind" });
	await add(db, "orders", { sponsor_id: String(sponsor), kind: "paid", status: "draft", starts: "2027-01-01", ends: "2027-01-31" });
	const sold = await overview();
	assert.doesNotMatch(sold, /Share it|steps-(hide|show)/);
});
