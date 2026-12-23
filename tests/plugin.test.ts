/** Flight's screens as the admin uses them: a press or a form goes in, and the next screen comes out. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { save } from "../src/flight/store.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { VERSION } from "../src/flight/updates.ts";
import { everything, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

interface Answer {
	blocks: { type: string; text?: string; block_id?: string; fields?: { action_id: string; initial_value?: unknown }[] }[];
	toast?: { type: string; message: string };
}

async function admin() {
	const records = await setUp();
	records.sqlite.exec(
		"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, status TEXT, created_at TEXT); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT)",
	);
	Object.assign(env, { FLIGHT_DB: records.db, DB: records.db });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<Answer> };
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: { url: "https://ads.example/_emdash/api" } });
	const visit = (page: string) => send({ type: "page_load", page });
	const press = (action_id: string, value?: unknown) => send({ type: "block_action", action_id, value });
	const submit = (action_id: string, values: object, block_id?: string) => send({ type: "form_submit", action_id, values, block_id });
	return { ...records, visit, press, submit };
}
const heading = ({ blocks }: Answer) => blocks[0].text;
/** A record's own form on its screen. */
const form = ({ blocks }: Answer, view: string) => blocks.find((one) => one.type === "form" && one.block_id?.startsWith(`${view}-`));

test("every page of the menu opens, and an unknown one is the Overview", async () => {
	const { visit, press } = await admin();
	const { pages } = createPlugin().admin;
	assert.equal(pages?.length, 19);
	for (const { path, label } of pages ?? []) assert.equal(heading(await visit(path)), label);
	assert.equal(heading(await visit("/constructor")), "Overview");
	assert.equal(heading(await press("go:orders", { view: "nowhere" })), "Overview");
});

test("the plugin has the server's version, and a route for every tool", () => {
	const { version, routes } = createPlugin();
	assert.equal(version, VERSION);
	assert.deepEqual(Object.keys(routes ?? {}).sort(), ["admin", ...Object.keys(TOOLS).map((name) => `tools/${name}`)].sort());
});

test("every record opens on its own screen", async () => {
	const { press, ids } = await admin();
	const names = { site: "Shop", placement: "Shop: Top", sponsor: "Northwind", creative: "Managed hosting.", flight: "Northwind in Shop: Top" };
	for (const [one, name] of Object.entries(names)) {
		const view = `${one}s`;
		const shown = await press(`go:${view}`, { view, id: ids[one as keyof typeof ids] });
		assert.equal(heading(shown), name);
		assert.ok(form(shown, view), view);
	}
});

test("a form saves, and one opened before a pause can't undo it", async () => {
	const { db, order, orderValues, press, submit } = await admin();
	const before = form(await press("go:orders", { view: "orders", id: order }), "orders")?.block_id;
	const paused = await press("pause", order);
	assert.equal(paused.toast?.message, "Paused everywhere it runs.");

	const late = await submit(`save:orders:${order}`, { ...orderValues, name: "Late" }, before);
	assert.equal(late.toast?.type, "error");
	const kept = (await everything(db)).orders[0];
	assert.deepEqual([kept.status, kept.name], ["paused", ""]);
	// It shows the record as it is, not what was typed over the change it missed.
	assert.equal(form(late, "orders")?.fields?.find((one) => one.action_id === "status")?.initial_value, "paused");

	const saved = await submit(`save:orders:${order}`, { ...orderValues, status: "paused", name: "In time" }, form(late, "orders")?.block_id);
	assert.deepEqual([saved.toast?.message, (await everything(db)).orders[0].name], ["Saved.", "In time"]);
	assert.equal((await press("resume", order)).toast?.message, "Running again.");
	assert.equal((await everything(db)).orders[0].status, "authorized");
});

test("a form that can't be saved stays filled in", async () => {
	const { submit, db } = await admin();
	const refused = await submit("save:sponsors:new", { name: "", website: "https://contoso.example/" });
	assert.equal(refused.toast?.type, "error");
	assert.equal(form(refused, "sponsors")?.fields?.find((one) => one.action_id === "website")?.initial_value, "https://contoso.example/");
	assert.equal((await everything(db)).sponsors.length, 1);
	const added = await submit("save:sponsors:new", { name: "Contoso", website: "https://contoso.example/" });
	assert.deepEqual([added.toast?.message, heading(added)], ["Added.", "Contoso"]);
});

test("a form that names no kind of record saves nothing", async () => {
	const { submit } = await admin();
	for (const action of ["save:constructor:new", "save:changes:1", "other"]) {
		const { toast } = await submit(action, { name: "x" });
		assert.equal(toast, undefined, action);
	}
});

test("what is in use can't be deleted, and what isn't can", async () => {
	const { press, submit, db, sponsor } = await admin();
	const kept = await press("delete", { view: "sponsors", id: sponsor });
	assert.deepEqual([kept.toast?.type, heading(kept)], ["error", "Northwind"]);
	await submit("save:sponsors:new", { name: "Contoso" });
	const { id } = (await everything(db)).sponsors.find((one) => one.name === "Contoso")!;
	assert.equal((await press("delete", { view: "sponsors", id })).toast?.message, "Deleted.");
	assert.deepEqual(
		(await everything(db)).sponsors.map((one) => one.name),
		["Northwind"],
	);
});

test("a preview link is made only for a page on one of the sites, and can be turned off", async () => {
	const { submit, press, db, creative } = await admin();
	assert.equal((await submit(`preview:${creative}`, { page: "https://elsewhere.example/" })).toast?.type, "error");
	const made = await submit(`preview:${creative}`, { page: "https://shop.example/about" });
	assert.match(JSON.stringify(made.blocks), /https:\/\/shop\.example\/about#flight-preview=/);
	await press("preview-off", creative);
	assert.equal((await everything(db)).creatives[0].preview_ends, 0);
});

test("each row's button names its record", async () => {
	const { visit, db, creative } = await admin();
	await save(db, "creatives", creative, { name: "A very long name for a leaderboard" }, { name: "ada", via: "screen" }, 1);
	const buttons = async (page: string) =>
		(await visit(page)).blocks.flatMap((one) => (one as { rows?: { open: { label: string } }[] }).rows ?? []).map((row) => row.open.label);
	assert.deepEqual(await buttons("/creatives"), ["Open #1 A very long name for a…"]);
	assert.deepEqual(await buttons("/orders"), ["Open #1 Northwind, Paid"]);
	assert.deepEqual(await buttons("/flights"), ["Open #1 Northwind"]);
});

test("a slot to copy keeps its placement's height, and an address ad blockers stop is named", async () => {
	const { press, db, placement, site } = await admin();
	const shown = async () => JSON.stringify((await press("go:sites", { view: "sites", id: site })).blocks);
	assert.match(await shown(), /data-flight=\\"top\\"><\/div>/);
	await save(db, "placements", placement, { height: 120 }, { name: "ada", via: "screen" }, 1);
	assert.match(await shown(), /style=\\"min-height: 120px\\"/);
	// These tests' server is at ads.example.
	assert.match(await shown(), /stop addresses that start with “ads\.”/);
});

test("an order's screen has its links, to replace and turn off", async () => {
	const { press, ids } = await admin();
	const shown = async (one: Promise<Answer>) => JSON.stringify((await one).blocks);
	const key = (page: string) => /ads\.example\/results\/([a-f0-9]{32})/.exec(page)?.[1];
	const first = key(await shown(press("go:orders", { view: "orders", id: ids.order })));
	const second = key(await shown(press("link-new", { id: ids.order, kind: "results" })));
	assert.ok(first && second && first !== second);
	const off = await shown(press("link-off", { id: ids.order, kind: "results" }));
	assert.ok(key(off) === undefined && off.includes("Turn the results link on") && off.includes("ads.example/order/"));
	assert.equal((await press("link-off", { id: ids.order, kind: "results" })).toast?.type, "error");
});

test("a flight's screen adds an ad, sets its turns and takes the first one out", async () => {
	const { db, press, submit, creative, flight, sponsor } = await admin();
	const second = await save(
		db,
		"creatives",
		null,
		{ sponsor_id: sponsor, sponsored: "Northwind", desc: "Two.", ctatext: "Go", url: "https://northwind.example/2" },
		{ name: "a", via: "screen" },
		1,
	);
	const turns = async () => {
		const { creative_id: one, turns: often, more } = (await everything(db)).flights[0];
		return [one, often, more];
	};
	assert.ok(JSON.stringify(await press("go:flights", { view: "flights", id: flight })).includes("Add another ad"));
	const added = await submit(`ads:flights:${flight}`, { add: String(second), add_turns: 1 });
	assert.equal(added.toast?.message, "Saved.");
	assert.deepEqual(await turns(), [creative, 1, `${second}:1`]);
	await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 3, [`ad_${second}`]: 2 });
	assert.deepEqual(await turns(), [creative, 3, `${second}:2`]);
	const none = await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 0, [`ad_${second}`]: 0 });
	assert.deepEqual([none.toast?.type, heading(none)], ["error", "Northwind in Shop: Top"]);
	await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 0, [`ad_${second}`]: 2 });
	assert.deepEqual(await turns(), [second, 1, ""]);
});
