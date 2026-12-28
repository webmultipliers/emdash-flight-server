/** Screens that only show when something rare is there, drawn as the admin gets them. */

import { env as bindings } from "./platform.ts";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { NOW, setUp } from "./helpers.ts";
import type { Creative } from "../src/flight/store.ts";
import { versionsPage } from "../src/flight/versions.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

afterEach(() => mock.timers.reset());

/** The admin of a server, and what one of its screens says. */
async function admin() {
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const world = await setUp();
	world.sqlite.exec(
		"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);",
	);
	Object.assign(bindings, { FLIGHT_DB: world.db, DB: world.db });
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string; message: string }; at?: { view: string; id?: number | string } }>;
	};
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	return {
		...world,
		open: async (view: string, id?: number | "new", given?: object) => {
			const { blocks, at } = await send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } });
			return { says: JSON.stringify(blocks), at };
		},
		press: (action_id: string, value: unknown) => send({ type: "block_action", action_id, value }),
		submit: (action_id: string, values: object) => send({ type: "form_submit", action_id, values }),
	};
}

test("each answer says which screen it is, also when a record is gone", async () => {
	const { open, press, submit, order, sponsor } = await admin();
	assert.deepEqual((await open("orders", order)).at, { view: "orders", id: order });
	assert.deepEqual((await open("orders", 999)).at, { view: "orders", id: undefined });
	const made = await submit("save:sponsors:new", { name: "Contoso" });
	assert.equal(made.at?.view, "sponsors");
	assert.ok(Number(made.at?.id) > sponsor, "a new record's screen, and not its empty form");
	assert.equal((await press("go:sponsors", { view: "sponsors", id: "many", given: { ids: String(sponsor) } })).at, undefined);
});

test("a share is given on the Finances screen, and shows what holds now", async () => {
	const { open, submit, placement } = await admin();
	assert.match((await open("finances")).says, /What other people are due/);
	const given = await submit("share", { payee: "", name: "Ana", of: `placement:${placement}`, percent: "40", starts: "2027-01-01" });
	assert.equal(given.toast?.type, "success", given.toast?.message);
	const { says } = await open("finances");
	assert.ok(says.includes("Ana") && says.includes("40%"));
	assert.ok(says.includes("For your accounting program") && !(await open("reports")).says.includes("Ana"));
	const chosen = await submit("finances", { sponsor: "1", from: "2027-01-01", to: "2027-01-31" });
	assert.equal(chosen.at?.view, "finances");
	assert.ok(!JSON.stringify(chosen).includes("For your accounting program"), "the files are of every sponsor");
});

test("a political order says what its notice lacks until it is complete", async () => {
	const { db, open, submit, order } = await admin();
	await db.prepare("UPDATE orders SET political = 1, notice_key = ? WHERE id = ?").bind("a".repeat(32), order).run();
	assert.match((await open("orders", order)).says, /Its ads don’t run until this is complete/);
	const notice = {
		sponsor: "Friends of Ada",
		email: "ada@party.example",
		address: "1 Main Street",
		about: "None",
		method: "Fixed",
		report: "ads@shop.example",
	};
	const saved = await submit(`notice:orders:${order}`, { ...notice, money: "private", origin: "inside" });
	assert.equal(saved.toast?.type, "success", saved.toast?.message);
	const { says } = await open("orders", order);
	assert.ok(says.includes("The notice is complete") && says.includes(`https://ads.example/notice/${"a".repeat(32)}`));
});

test("a sponsor is asked whether an order's results can be public, and that can be taken back", async () => {
	const { db, open, press, order, flight } = await admin();
	await db.batch([
		db.prepare("UPDATE orders SET starts = '2026-12-01', ends = '2026-12-31', status = 'completed' WHERE id = ?").bind(order),
		db.prepare("UPDATE flights SET starts = '2026-12-01' WHERE id = ?").bind(flight),
	]);
	assert.match((await open("orders", order)).says, /Public page of its results/);
	await press("show-ask", { id: order });
	assert.match((await open("orders", order)).says, /waits for the sponsor|why|Ask the sponsor/);
	await press("show-off", { id: order });
	assert.doesNotMatch((await open("orders", order)).says, /waits for the sponsor/);
});

test("versions of an ad stand side by side, as wide as was asked, and what someone typed stays text", () => {
	const ad = { id: 7, name: "<b>Loaf</b>" } as Creative;
	const sights = [
		{ name: "As it is", address: "https://shop.example/#a" },
		{ name: '"Two"', address: "https://shop.example/#b" },
	];
	const wide = versionsPage(ad, [], sights, "https://shop.example/", "computer");
	assert.equal(wide.match(/<iframe /g)?.length, 2);
	assert.ok(wide.includes("width:1280px") || wide.includes("1280"));
	assert.ok(!wide.includes("<b>Loaf") && !wide.includes('title=""Two""'));
	assert.ok(versionsPage(ad, [], sights, "", "toString").includes("390"), "a width nobody offers is a phone");
	const none = versionsPage(ad, [], [], "https://else.example/", "", "Not one of your sites.");
	assert.ok(none.includes('role="alert"') && !none.includes("<iframe "));
});
