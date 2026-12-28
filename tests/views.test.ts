/** Saved views of a list, finding anything from anywhere, and the keys that do it. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { fitting, keyed } from "../src/admin/keys.ts";
import { isAsSaved, keptOf, namedList } from "../src/admin/table.ts";
import { search } from "../src/flight/load.ts";
import { commands } from "../src/flight/screens/find.ts";
import type { Listing } from "../src/flight/screens/shared.ts";
import { setJob } from "../src/flight/staff.ts";
import { dropView, type Looks, saveView, viewsFor } from "../src/flight/views.ts";
import { ACTOR, add, d1, NOW, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

const who = (id: string, some: Partial<Looks> = {}): Looks => ({ id, name: `${id}@example.com`, administrator: false, shares: true, ...some });
const ADA = who("ada", { administrator: true });
const SAM = who("sam");

test("a view is its maker's, or everyone's, and only an administrator deletes everyone's", async () => {
	const { db } = await setUp();
	const given = { search: "north", show: "running", sort: "ends:desc", page: "3", evil: "x" };
	await saveView(db, SAM, { list: "orders", name: "Mine", given, columns: { price: false } }, NOW);
	await saveView(db, SAM, { list: "orders", name: "Ours", given: { show: "ended" }, shared: true }, NOW);
	const [mine, ours] = await viewsFor(db, "orders", SAM);
	assert.deepEqual(mine, {
		...{ id: mine.id, name: "Mine", shared: false, yours: true },
		...{ given: { search: "north", show: "running", sort: "ends:desc" }, columns: { price: false } },
	});
	assert.deepEqual([ours.name, ours.shared, ours.yours], ["Ours", true, false]);
	assert.deepEqual(
		(await viewsFor(db, "orders", ADA)).map((one) => [one.name, one.yours]),
		[["Ours", true]],
	);
	assert.deepEqual(await viewsFor(db, "flights", SAM), []);
	await assert.rejects(dropView(db, SAM, ours.id), /only an administrator/);
	await assert.rejects(dropView(db, ADA, mine.id), /gone/);
	assert.equal(await dropView(db, ADA, ours.id), "orders");
	assert.equal(await dropView(db, SAM, mine.id), "orders");
	assert.deepEqual(await viewsFor(db, "orders", SAM), []);
});

test("the same name takes a view's place, but not one a colleague made for everyone", async () => {
	const { db } = await setUp();
	await saveView(db, SAM, { list: "flights", name: "Now", given: { show: "running" } }, NOW);
	await saveView(db, SAM, { list: "flights", name: " now ", given: { show: "ended" } }, NOW);
	assert.deepEqual(
		(await viewsFor(db, "flights", SAM)).map((one) => [one.name, one.given]),
		[["now", { show: "ended" }]],
	);
	await saveView(db, SAM, { list: "flights", name: "Team", shared: true }, NOW);
	await assert.rejects(saveView(db, who("kim"), { list: "flights", name: "team", shared: true }, NOW), /sam@example.com saved a view/);
	await saveView(db, ADA, { list: "flights", name: "team", shared: true }, NOW);
	await assert.rejects(saveView(db, who("kim", { shares: false }), { list: "flights", name: "All", shared: true }, NOW), /for yourself only/);
	await assert.rejects(saveView(db, SAM, { list: "flights", name: " " }, NOW), /a name/);
	await assert.rejects(saveView(db, SAM, { list: "flights", name: "x".repeat(41) }, NOW), /40 characters/);
	await assert.rejects(saveView(db, SAM, { list: "meta", name: "x" }, NOW), /list is gone/);
	for (let one = 1; one < 30; one++) await saveView(db, SAM, { list: "flights", name: `View ${one}` }, NOW);
	await assert.rejects(saveView(db, SAM, { list: "flights", name: "One more" }, NOW), /30 saved views already/);
	await saveView(db, SAM, { list: "flights", name: "View 4", given: { search: "a" } }, NOW);
});

test("the views someone saved for themselves go with their job", async () => {
	const { db, sqlite } = await setUp();
	sqlite.exec("CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT)");
	sqlite.exec("INSERT INTO users (id, name, email, role) VALUES ('sam', 'Sam', 'sam@example.com', 20)");
	await setJob(db, d1(sqlite), "sam", { job: "sell", all: true }, ACTOR, NOW);
	await saveView(db, SAM, { list: "orders", name: "Mine" }, NOW);
	await saveView(db, SAM, { list: "orders", name: "Ours", shared: true }, NOW);
	await setJob(db, d1(sqlite), "sam", { job: "" }, ACTOR, NOW);
	assert.deepEqual(
		(await viewsFor(db, "orders", SAM)).map((one) => one.name),
		["Ours"],
	);
});

test("anything is found by a part of its name or by its number, the newest first", async () => {
	const { db, sponsor, order, flight } = await setUp();
	const more: number[] = [];
	for (let one = 0; one < 6; one++) more.push(await add(db, "sponsors", { name: `Northern ${one}` }));
	const found = await search(db, " NORTH ");
	assert.deepEqual(found.sponsors, more.slice(1).reverse(), "five of a kind");
	assert.deepEqual([found.orders, found.flights], [[order], [flight]], "by their sponsor");
	assert.equal((await search(db, `#${sponsor}`)).sponsors[0], sponsor);
	assert.deepEqual(Object.values(await search(db, " ")).flat(), []);
	assert.deepEqual(Object.values(await search(db, "100%")).flat(), []);
});

test("the search answers with places, and offers only what someone's job includes", async () => {
	const { db, sqlite, site, order } = await setUp();
	sqlite.exec("CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT)");
	sqlite.exec("INSERT INTO users (id, name, email, role) VALUES ('sam', 'Sam', 'sam@example.com', 20)");
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ found: ReturnType<typeof commands> }> };
	const find = async (id: string, role: number, words = "") =>
		(
			await route.handler({
				input: { type: "block_action", action_id: "find", value: { words } },
				user: { id, role, email: `${id}@example.com` },
				request: new Request("https://ads.example/_emdash/api"),
			})
		).found;
	assert.deepEqual(await find("ada", 50), commands());
	const orders = (await find("ada", 50, "north")).filter((one) => one.about.startsWith("Order"));
	assert.deepEqual(
		orders.map((one) => one.place),
		[{ view: "orders", id: order }],
	);
	await setJob(db, d1(sqlite), "sam", { job: "read", sites: [String(site)] }, ACTOR, NOW);
	const theirs = await find("sam", 20);
	assert.ok(theirs.length > 5);
	assert.ok(!theirs.some((one) => one.label.startsWith("Add ") || one.place.view === "backup" || one.place.view === "staff"));
	await setJob(db, d1(sqlite), "sam", { job: "sell", sites: [String(site)] }, ACTOR, NOW);
	assert.ok((await find("sam", 20)).some((one) => one.label === "Add an order"));
});

test("a key does something only while nobody types and no other key is held", () => {
	const key = (name: string, some: object = {}) =>
		({
			key: name,
			ctrlKey: false,
			metaKey: false,
			altKey: false,
			repeat: false,
			defaultPrevented: false,
			isComposing: false,
			target: null,
			...some,
		}) as Parameters<typeof keyed>[0];
	assert.deepEqual(
		["/", "n", "N", "u", "x"].map((one) => keyed(key(one), false)),
		["find", "add", "add", "back", null],
	);
	for (const some of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }, { target: { isContentEditable: true } }])
		assert.equal(keyed(key("n", some), false), null, JSON.stringify(some));
	assert.equal(keyed(key("n", { target: { closest: () => ({}) } }), false), null);
	assert.equal(keyed(key("n"), true), null, "a menu or a question is open");
	const button = (value: object) => ({ type: "button" as const, label: "x", action_id: "go:orders", value });
	const blocks = [{ type: "actions" as const, elements: [button({ view: "orders" }), button({ view: "orders", id: "new" })] }];
	const leads = (one: ReturnType<typeof fitting>["add"]) => (one?.type === "block_action" ? one.value : null);
	assert.deepEqual(leads(fitting(blocks).add), { view: "orders", id: "new" });
	assert.deepEqual(leads(fitting(blocks).back), { view: "orders" });
	assert.deepEqual(fitting([]), { add: undefined, back: undefined });
});

test("a list knows which view it is showing", () => {
	const list = { view: "orders", page: 4, search: "north", show: "running", sort: "", site: 0, tag: "" } as unknown as Listing;
	const kept = keptOf(list);
	assert.deepEqual(kept, { search: "north", show: "running" });
	assert.ok(isAsSaved({ given: { show: "running", search: "north" }, columns: {} }, kept, {}));
	assert.ok(!isAsSaved({ given: kept, columns: { price: true } }, kept, {}));
	assert.deepEqual(
		[namedList("orders", { show: "owed" }), namedList("orders", {}), namedList("flights", { show: "owed" })],
		["orders-owed", "orders", "flights"],
	);
});
