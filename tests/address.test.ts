/** A server with two addresses: what goes out has the main one, and what is opened stays where someone is. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { mainOf, readSiteUrl } from "../src/flight/address.ts";
import { linksOf } from "../src/flight/links.ts";
import { correspond } from "../src/flight/letters.ts";
import { ask, declineRequest } from "../src/flight/requests.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const { handleFlight } = await import("../src/flight/router.ts");
const OLD = "https://flight.someone.workers.dev";
const NEW = "https://sponsors.example.com";

/** Which of this server's addresses are in some words, each once. */
const serversIn = (text: string) =>
	[...new Set((text.match(/https:\/\/[\w.-]+/g) ?? []).map((one) => new URL(one).origin))].filter((one) => one === OLD || one === NEW);
const NO_LIMIT = { limit: async () => ({ success: true }) };
type Answer = { blocks: { type: string }[] };

async function server() {
	const records = await setUp();
	const { db, sqlite, order } = records;
	sqlite.exec(`
		CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT);
		CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT);
		CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT)`);
	Object.assign(env, { FLIGHT_DB: db, DB: db, MEDIA: r2().bucket, FLIGHT_LIMIT: NO_LIMIT, FLIGHT_CROWD: NO_LIMIT });
	const routes = createPlugin().routes as unknown as Record<string, { handler: (ctx: object) => Promise<Answer & Record<string, unknown>> }>;
	const user = { id: "ada", role: 50, email: "ada@example.com" };
	const send = async (at: string, input: object) =>
		JSON.stringify((await routes.admin.handler({ input, user, request: new Request(`${at}/_emdash/api/plugins/flight/admin`) })).blocks);
	const visit = (at: string, page: string) => send(at, { type: "page_load", page });
	const open = (at: string, view: string, id: number) => send(at, { type: "block_action", action_id: `go:${view}`, value: { view, id } });
	const tool = async (at: string, name: string, input: object) =>
		JSON.stringify(await routes[`tools/${name}`].handler({ input, user, request: new Request(`${at}/_emdash/api/mcp`) }));
	const move = (to: string) => sqlite.prepare("INSERT OR REPLACE INTO options (name, value) VALUES ('site:url', ?)").run(JSON.stringify(to));
	await linksOf(db, order);
	await add(db, "sponsors", { contact: "mai@northwind.example Mai" }, records.sponsor);
	return { ...records, visit, open, tool, move };
}

test("a server without a Site URL goes by the address its admin was opened at", async () => {
	const { db, visit, open, order } = await server();
	assert.match(await open(OLD, "orders", order), /workers\.dev\/results\//);
	assert.match(await open(NEW, "orders", order), /example\.com\/results\//);
	assert.doesNotMatch(await visit(OLD, "/overview"), /has moved/);
	assert.equal(await mainOf(db, OLD), OLD);
});

test("with one, scripts, links and emails have it, wherever the admin is opened", async () => {
	const { db, sqlite, visit, open, tool, move, site, placement, order } = await server();
	await visit(OLD, "/overview");
	move(`${NEW}/`);
	await add(db, "sites", { letters: "check", reply_to: "ads@shop.example" }, site);
	await add(db, "packages", { site_id: String(site), name: "Month", days: "30", price: "100", placements: String(placement) });

	const its = await open(OLD, "sites", site);
	assert.ok(its.includes(`${NEW}/shop/flight.js`));
	assert.ok(!its.includes(`${OLD}/shop/`));
	const booked = await open(OLD, "orders", order);
	assert.ok(booked.includes(`"code":"${NEW}/results/`));
	assert.ok((await tool(OLD, "get", { kind: "orders", id: order })).includes(`${NEW}/results/`));
	assert.equal(await mainOf(db, OLD), NEW);

	// What is opened stays where they are signed in.
	assert.ok((await visit(OLD, "/backup")).includes(`"url":"${OLD}/_emdash/admin/flight-backup.zip"`));
	assert.ok((await visit(NEW, "/backup")).includes(`"url":"${NEW}/_emdash/admin/flight-backup.zip"`));

	const old = await visit(OLD, "/overview");
	assert.match(old, /This server has moved to sponsors\.example\.com/);
	assert.ok(old.includes(`"url":"${NEW}/_emdash/admin"`));
	assert.doesNotMatch(await visit(NEW, "/overview"), /has moved/);
	assert.doesNotMatch(await visit(OLD, "/orders"), /has moved/);
	await correspond(db, NOW);
	const { sites, packages } = await everything(db);
	const ad = { sponsored: "Contoso", desc: "Hello there", ctatext: "Go", url: "https://contoso.example/", website: "", email: "kim@contoso.example", note: "" };
	await ask(db, sites[0], packages[0], { package: "1", page: "", agree: "", starts: "2027-01-12", ...ad }, "", "one", OLD, NOW);
	await declineRequest(db, 1, "Not this month.", ACTOR, NOW);
	await correspond(db, NOW);
	const { text } = sqlite.prepare("SELECT text FROM letters WHERE text <> ''").get() as { text: string };
	assert.ok(text.includes(`${NEW}/shop/sponsor/`), text);
	assert.deepEqual(serversIn(text), [NEW]);

	// Chosen no more, it is as before.
	sqlite.exec("DELETE FROM options");
	await visit(OLD, "/overview");
	assert.equal(await mainOf(db, OLD), OLD);
});

test("the old address goes on giving out its script, and an alert from a page there links to the main one", async () => {
	const { db, sqlite, visit, move, order } = await server();
	move(NEW);
	await visit(OLD, "/overview");
	const bindings = env as unknown as Parameters<typeof handleFlight>[1];
	const script = (await handleFlight(new Request(`${OLD}/shop/flight.js`), bindings)) as Response;
	assert.equal(script.status, 200);
	assert.deepEqual(serversIn(await script.text()), [OLD], "it asks the address it came from");
	const page = `${OLD}/order/${(await linksOf(db, order)).order}`;
	assert.equal(((await handleFlight(new Request(page), bindings)) as Response).status, 200);
	const words = new URLSearchParams({ do: "write", ad: "1", words: "Can the picture be brighter?" });
	const sent = new Request(page, { method: "POST", body: words, headers: { Origin: OLD } });
	assert.equal(((await handleFlight(sent, bindings)) as Response).status, 303);
	const { text } = sqlite.prepare("SELECT text FROM alerts ORDER BY id DESC").get() as { text: string };
	assert.ok(text.includes(`${NEW}/_emdash/admin/`), text);
	assert.deepEqual(serversIn(text), [NEW]);
});

test("a Site URL counts where EmDash would use it itself", () => {
	const read = (value: unknown) => readSiteUrl(JSON.stringify(value));
	assert.equal(read("https://sponsors.example.com/path"), NEW);
	assert.equal(read("http://localhost:4321"), "http://localhost:4321");
	for (const value of ["http://sponsors.example.com", "sponsors.example.com", "", null, 5]) assert.equal(read(value), null);
	for (const value of [undefined, null, "not JSON"]) assert.equal(readSiteUrl(value), null);
});
