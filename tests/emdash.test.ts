/** What Flight takes from EmDash without asking it: its tables, and its function that deletes a picture. Tested with the real EmDash. */

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { hashPrefixedToken } from "@emdash-cms/auth";
import { OptionsRepository, setSiteSettings } from "emdash";
import { runMigrations } from "emdash/db";
import { createDialect } from "emdash/db/sqlite";
import { z } from "zod";

import { lookAtTools, toolsDue, toolsOff } from "../src/flight/agent.ts";
import { ADMINISTRATOR, alerting, type Mailer, sendAlerts } from "../src/flight/alerts.ts";
import { settleAddress } from "../src/flight/address.ts";
import { askedPage, readAskedFor } from "../src/flight/asked.ts";
import { backup, restore, sizeOf } from "../src/flight/backup.ts";
import { images, sized } from "../src/flight/library.ts";
import { addToLibrary, fromLibrary } from "../src/flight/pictures.ts";
import { ready } from "../src/flight/schema.ts";
import { people } from "../src/flight/staff.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { ANSWER } from "../src/flight/tools/shared.ts";
import { guardSetup } from "../src/setup.ts";
import { add, d1, NOW, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { onRequest } = (await import("../src/middleware.ts")) as unknown as { onRequest: (context: object, next: () => Promise<Response>) => Promise<Response> };
const setup = (await import("emdash/internal/middleware/setup")) as unknown as { onRequest: typeof onRequest };
const EMDASH = "../node_modules/emdash/dist/astro/routes/api/";
type Route = (context: object) => Promise<Response>;
const { DELETE: deleteMedia } = (await import(`${EMDASH}media/_id_.mjs`)) as { DELETE: Route };
const { PUT: replaceMedia } = (await import(`${EMDASH}media/_id_/replace.mjs`)) as { PUT: Route };
const { POST: mcp } = (await import(`${EMDASH}mcp.mjs`)) as { POST: Route };

const folder = mkdtempSync(join(tmpdir(), "flight-emdash-"));
const { Kysely } = createRequire(realpathSync(fileURLToPath(import.meta.resolve("emdash/db"))))("kysely");
let made = 0;
const closing: (() => unknown)[] = [];
after(async () => {
	for (const close of closing) await close();
	rmSync(folder, { recursive: true });
});

/** EmDash's database as EmDash makes it, for EmDash (`kysely`) and for Flight (`DB`). */
async function emdash() {
	const file = join(folder, `${++made}.db`);
	const kysely = new Kysely({ dialect: createDialect({ url: `file:${file}` }) });
	const sqlite = new DatabaseSync(file);
	closing.push(
		() => kysely.destroy(),
		() => sqlite.close(),
	);
	return { kysely, sqlite, DB: d1(sqlite), migrate: () => runMigrations(kysely) };
}
const enroll = (sqlite: DatabaseSync, id: string, role: number, more: { disabled?: number; created_at?: string; name?: string | null } = {}) =>
	sqlite
		.prepare("INSERT INTO users (id, email, name, role, disabled, created_at) VALUES (?, ?, ?, ?, ?, ?)")
		.run(id, `${id}@example.com`, more.name ?? null, role, more.disabled ?? 0, more.created_at ?? "2027-01-01T00:00:00.000Z");

test("the people Flight emails and lists are read from EmDash's own table", async () => {
	const { sqlite, DB, migrate } = await emdash();
	await migrate();
	enroll(sqlite, "second", ADMINISTRATOR, { created_at: "2027-01-02T00:00:00.000Z" });
	enroll(sqlite, "first", ADMINISTRATOR, { name: "Ada" });
	enroll(sqlite, "gone", ADMINISTRATOR, { disabled: 1 });
	enroll(sqlite, "editor", 40);

	const { db } = await setUp();
	assert.deepEqual(
		(await people(db, DB)).map((one) => [one.id, one.name, one.email, one.administrator]),
		[
			["first", "Ada", "first@example.com", true],
			["second", "", "second@example.com", true],
			["editor", "", "editor@example.com", false],
		],
	);

	await db.batch([db.prepare("INSERT INTO meta (key, value) VALUES ('told', '')"), alerting(db, { subject: "An ad stopped", text: "About it" }, NOW)]);
	const sent: Parameters<Mailer["send"]>[0][] = [];
	await sendAlerts(db, DB, { isAvailable: () => true, send: async (message) => void sent.push(message) }, NOW);
	assert.equal(sent.length, 1);
	assert.deepEqual([sent[0].to, sent[0].cc], ["first@example.com", ["second@example.com"]]);
});

test("Flight and EmDash agree on when a server is set up", async () => {
	const { kysely, sqlite, DB, migrate } = await emdash();
	const url = new URL("https://ads.example/_emdash/admin");
	/** Whether each lets a request for the admin through. */
	const open = async () => {
		const emdashs = await setup.onRequest(
			{ url, locals: { emdash: { db: kysely, config: {} } }, redirect: () => new Response(null, { status: 302 }) },
			async () => new Response(),
		);
		const flights = await guardSetup(new Request(url), {
			DB,
			SETUP_CODE: "correct horse battery",
			SETUP_LIMIT: { limit: async () => ({ success: true }) } as unknown as RateLimit,
		});
		return [emdashs.status === 200, flights === null];
	};
	assert.deepEqual(await open(), [false, false], "before EmDash made its tables");
	await migrate();
	assert.deepEqual(await open(), [false, false], "with empty tables");
	sqlite.exec("INSERT INTO options (name, value) VALUES ('emdash:setup_complete', 'true')");
	assert.deepEqual(await open(), [false, false], "without anyone");
	enroll(sqlite, "first", ADMINISTRATOR);
	assert.deepEqual(await open(), [true, true]);
});

test("the Site URL is read as EmDash keeps it", async () => {
	const { kysely, DB, migrate } = await emdash();
	await migrate();
	const { db } = await setUp();
	const main = () => settleAddress(db, DB, "https://old.example");
	// The address of the setup isn't one that anybody chose.
	const options = new OptionsRepository(kysely);
	await options.set("emdash:site_url", "https://setup.example");
	assert.equal(await main(), "https://old.example");
	await setSiteSettings({ url: "https://sponsors.example.com" }, kysely);
	assert.equal(await main(), "https://sponsors.example.com");
});

test("pictures go into EmDash's own library, are found there, and come back from a backup", async () => {
	const { sqlite, DB: library, migrate } = await emdash();
	await migrate();
	const { bucket, files } = r2();
	const picture = { data: new Uint8Array([1, 2, 3]), type: "png", width: 300, height: 250 } as const;
	const put = (name: string) => addToLibrary({ library, bucket }, picture, { name, alt: "A sun" }, NOW);
	const [key, other] = [await put("sun"), await put("moon")];
	assert.deepEqual((await images(library)).map((one) => one.name).sort(), ["moon.png", "sun.png"]);
	assert.deepEqual(await sized(library, bucket, { img: key }), { img: key, img_width: 300, img_height: 250 });
	await fromLibrary({ library, bucket }, other);
	assert.deepEqual([(await images(library)).map((one) => one.key), [...files.keys()]], [[key], [key]]);

	const { db } = await setUp();
	assert.ok((await sizeOf(db, library, bucket)).files >= 3);
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "0.76.0", NOW)).arrayBuffer());
	const [next, shelf] = [await emdash(), r2()];
	await next.migrate();
	const fresh = d1(new DatabaseSync(":memory:"));
	await ready(fresh);
	assert.deepEqual((await restore(fresh, next.DB, shelf.bucket, file, NOW)).missing, 0);
	const row = (from: DatabaseSync) => ({ ...from.prepare("SELECT * FROM media").get(), author_id: null });
	assert.deepEqual(row(next.sqlite), row(sqlite));
	assert.deepEqual([...shelf.files.keys()], [key]);
});

/** EmDash's admin and its MCP server, each asked to delete a picture, with Flight's middleware in front as on a server. */
async function deletes(functions: (deleted: string[]) => object) {
	const { kysely, migrate } = await emdash();
	await migrate();
	const { db, creative } = await setUp();
	const key = `${"A".repeat(26)}.png`;
	await add(db, "creatives", { format: "image", title: "Stays up", img: key }, creative);
	Object.assign(env, { FLIGHT_DB: db });
	const user = { id: "one", role: ADMINISTRATOR };
	const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "media_delete", arguments: { id: "one" } } };
	const answers: { status: number; text: string; deleted: string[] }[] = [];
	for (const [path, route, init] of [
		["media/one", deleteMedia, { method: "DELETE" }],
		[
			"mcp",
			mcp,
			{
				method: "POST",
				headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
				body: JSON.stringify(call),
			},
		],
	] as const) {
		const deleted: string[] = [];
		const url = new URL(`https://ads.example/_emdash/api/${path}`);
		const context = {
			...{ url, params: { id: "one" }, request: new Request(url, init), cache: { enabled: false } },
			locals: { user, emdash: { db: kysely, config: {}, getEnabledPluginMcpTools: async () => [], ...functions(deleted) } },
		};
		const answer = await onRequest(context, () => route(context));
		answers.push({ status: answer.status, text: await answer.text(), deleted });
	}
	return answers;
}
const item = (storageKey: string) => async () => ({ success: true, data: { item: { id: "one", storageKey, mimeType: "image/png", authorId: "one" } } });
const deleting = (deleted: string[]) => async (id: string) => {
	deleted.push(id);
	return { success: true, data: { storageDeleted: false, storageKey: "", mimeType: "" } };
};

test("a picture an ad uses can't be deleted through EmDash's own addresses, and another can", async () => {
	const used = await deletes((deleted) => ({ handleMediaGet: item(`${"A".repeat(26)}.png`), handleMediaDelete: deleting(deleted) }));
	for (const { text, deleted } of used) {
		assert.match(text, /can’t be deleted, because an ad uses it: #1 Stays up \(Northwind\)/);
		assert.deepEqual(deleted, []);
	}
	const free = await deletes((deleted) => ({ handleMediaGet: item(`${"B".repeat(26)}.png`), handleMediaDelete: deleting(deleted) }));
	for (const { status, text, deleted } of free) assert.deepEqual([status, deleted], [200, ["one"]], text);
});

test("no picture is deleted where EmDash no longer has the function Flight looks through", async () => {
	for (const missing of ["handleMediaGet", "handleMediaDelete"]) {
		const all = await deletes((deleted) => ({ handleMediaGet: item(""), handleMediaDelete: deleting(deleted), [missing]: undefined }));
		for (const { status, text, deleted } of all) {
			assert.equal(status, 503);
			assert.match(JSON.parse(text).error.message, /Pictures can’t be deleted/);
			assert.deepEqual(deleted, []);
		}
	}
	// Everything else goes on.
	for (const [path, init] of [
		["mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }],
		["content/posts/one", { method: "DELETE" }],
	] as const) {
		const url = new URL(`https://ads.example/_emdash/api/${path}`);
		assert.equal((await onRequest({ url, request: new Request(url, init), locals: { emdash: {} } }, async () => new Response())).status, 200, path);
	}
});

test("the file of a picture an ad uses can't be replaced under it, and another's can", async () => {
	const { db, creative } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const [used, free] = [`${"A".repeat(26)}.png`, `${"B".repeat(26)}.png`];
	await add(db, "creatives", { format: "image", title: "Stays up", img: used }, creative);
	for (const [key, status] of [
		[used, 409],
		[free, 200],
	] as const) {
		const uploaded: string[] = [];
		const body = new FormData();
		for (const [name, value] of Object.entries({ width: "10", height: "10" })) body.set(name, value);
		body.set("file", new File([new Uint8Array([1])], "new.png", { type: "image/png" }));
		const url = new URL("https://ads.example/_emdash/api/media/one/replace");
		const found = { id: "one", storageKey: key, mimeType: "image/png", authorId: "one", status: "ready" };
		const context = {
			...{ url, params: { id: "one" }, request: new Request(url, { method: "PUT", body }), cache: { enabled: false } },
			locals: {
				user: { id: "one", role: ADMINISTRATOR },
				emdash: {
					...{ db: {}, config: {} },
					storage: { upload: async (file: { key: string }) => void uploaded.push(file.key) },
					handleMediaGet: async () => ({ success: true, data: { item: found } }),
					handleMediaDelete: deleting([]),
					handleMediaReplaceMetadata: async () => ({ success: true, data: { item: found } }),
				},
			},
		};
		const answer = await onRequest(context, () => replaceMedia(context));
		const text = await answer.text();
		assert.deepEqual([answer.status, uploaded], [status, status === 200 ? [key] : []], text);
		if (status === 409) assert.match(text, /can’t be replaced, because an ad uses it: #1 Stays up/);
	}
});

test("consent to the tools is worked out once, not once for every tool", async () => {
	const { kysely, sqlite, migrate } = await emdash();
	await migrate();
	const dist = new URL("../node_modules/emdash/dist/", import.meta.url);
	const file = readdirSync(dist).find((name) => /^emdash-runtime-.*\.mjs$/.test(name));
	const { prototype } = Object.values((await import(new URL(String(file), dist).href)) as object).find((one) => one.name === "EmDashRuntime");
	let read = 0;
	const tools = Object.entries(TOOLS).map(([name, { description, input, destructive }]) => {
		const { _zod: inside } = input as unknown as { _zod: { toJSONSchema?: () => undefined } };
		// Zod asks for this as it begins to put a schema in JSON, and goes on without it.
		inside.toJSONSchema = () => void read++;
		return {
			pluginId: "flight",
			name,
			description,
			destructive,
			route: `tools/${name}`,
			permission: "plugins:manage",
			inputSchema: input,
			outputSchema: ANSWER,
		};
	});
	const runtime = Object.assign(Object.create(prototype), { getPluginMcpTools: async () => tools, isPluginEnabled: () => true });
	Object.defineProperty(runtime, "db", { value: kysely });
	const allow = (consent: string) =>
		sqlite
			.prepare(
				"INSERT OR REPLACE INTO _plugin_state (plugin_id, version, status, mcp_tools_enabled, mcp_tools_consent) VALUES ('flight', '1.0.0', 'active', 1, ?)",
			)
			.run(consent);

	allow(runtime.serializePluginMcpConsent(tools, "flight"));
	for (let request = 0; request < 3; request++) assert.equal((await runtime.getEnabledPluginMcpTools()).length, tools.length);
	// Each request did this for every tool as often as there are tools, which was more computing than Cloudflare's free plan allows.
	assert.equal(read, tools.length);

	const { db, sqlite: records } = await setUp();
	const mails = () => (records.prepare("SELECT COUNT(*) AS n FROM alerts WHERE subject LIKE 'Your AI app%'").get() as { n: number }).n;
	/** One version looks, as a Worker that just started. */
	const look = async (version: string) => {
		assert.equal(await toolsDue(db, version), true);
		await lookAtTools(d1(records), d1(sqlite), runtime, NOW, version);
		return [await toolsOff(db, d1(sqlite)), mails()];
	};
	assert.deepEqual(await look("1.0.0"), [false, 0], "every tool is still allowed");
	assert.equal(await toolsDue(d1(records), "1.0.0"), false, "a version looks once");

	tools[0].description += " And more.";
	assert.deepEqual(await runtime.getEnabledPluginMcpTools(), [], "a tool that changed needs a new yes");
	assert.deepEqual(await look("1.1.0"), [true, 1]);
	assert.deepEqual(await look("1.2.0"), [true, 1], "the next version doesn't say it again");
	allow(runtime.serializePluginMcpConsent(tools, "flight"));
	assert.equal(await toolsOff(db, d1(sqlite)), false, "the Overview stops as soon as they are allowed");
	assert.deepEqual(await look("1.3.0"), [false, 1]);
	tools[0].description += " Even more.";
	sqlite.exec("UPDATE _plugin_state SET mcp_tools_enabled = 0");
	assert.deepEqual(await look("1.4.0"), [false, 1], "who turned them off knows");

	// Cloudflare can stop the Worker in the middle of it, so it doesn't try for ever.
	const broken = { ...runtime, getPluginMcpTools: () => Promise.reject(new Error("Stopped")), getEnabledPluginMcpTools: async () => [] };
	sqlite.exec("UPDATE _plugin_state SET mcp_tools_enabled = 1");
	for (let time = 0; time < 3; time++) {
		assert.equal(await toolsDue(db, "1.5.0"), true);
		await assert.rejects(lookAtTools(d1(records), d1(sqlite), broken, NOW, "1.5.0"));
	}
	assert.equal(await toolsDue(d1(records), "1.5.0"), false);
	for (const { input } of Object.values(TOOLS)) delete (input as unknown as { _zod: { toJSONSchema?: unknown } })._zod.toJSONSchema;
});

test("what an AI app asks EmDash for is kept with its app and its end, and EmDash's own log is behind it", async () => {
	const { kysely, sqlite, DB, migrate } = await emdash();
	await migrate();
	enroll(sqlite, "first", ADMINISTRATOR);
	const token = "ec_oat_of-an-app";
	sqlite.prepare("INSERT INTO _emdash_oauth_clients (id, name, redirect_uris) VALUES ('c1', 'Codex', '[]')").run();
	sqlite
		.prepare(
			"INSERT INTO _emdash_oauth_tokens (token_hash, token_type, user_id, scopes, client_type, expires_at, client_id) VALUES (?, 'access', 'first', '[]', 'mcp', '2099-01-01', 'c1')",
		)
		.run(hashPrefixedToken(token));
	sqlite
		.prepare(
			"INSERT INTO audit_logs (id, timestamp, actor_id, actor_ip, action, resource_type, resource_id, status) VALUES (?, datetime('now', '-1 day'), 'first', '198.51.100.1', 'plugin_tool_invoke', 'plugin_mcp_tool', 'flight__find', 'success')",
		)
		.run("01".padEnd(26, "0"));
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db, DB });
	const tool = { pluginId: "flight", name: "get", description: "", route: "tools/get", permission: "plugins:manage", destructive: false };
	const ask = async (name: string, tokenScopes: string[], data: object = {}) => {
		const url = new URL("https://ads.example/_emdash/api/mcp");
		const request = new Request(url, {
			method: "POST",
			headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
			body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: { kind: "orders", id: 9 } } }),
		});
		const context = {
			...{ url, request, params: {}, cache: { enabled: false } },
			locals: {
				...{ user: { id: "first", email: "first@example.com", role: ADMINISTRATOR }, tokenScopes },
				emdash: {
					...{ db: kysely, config: {}, handlePluginMcpDenied: async () => {} },
					getEnabledPluginMcpTools: async () => [{ ...tool, inputSchema: z.looseObject({}), outputSchema: z.looseObject({}) }],
					handlePluginMcpTool: async () => ({ success: true, data }),
				},
			},
		};
		return (await onRequest(context, () => mcp(context))).text();
	};
	assert.match(await ask("flight__get", ["mcp:tools:flight"], { record: {} }), /structuredContent/);
	await ask("flight__get", ["mcp:tools:flight"], { error: "There is no order 9." });
	await ask("flight__get", ["media:read"]);
	await ask("flight__gone", ["mcp:tools:flight"]);
	const look = () => askedPage(db, DB, readAskedFor({}), Math.floor(Date.now() / 1000));
	// What came of the last one is written after its answer.
	for (let turn = 0; turn < 100 && (await look()).lines.some((one) => one.came === "running"); turn++) await new Promise((done) => setTimeout(done, 10));
	assert.deepEqual(
		(await look()).lines.map((one) => [one.tool, one.came, one.app, one.who, one.sent]),
		[
			["flight__gone", "failed", "Codex", "first@example.com", '{"kind":"orders","id":9}'],
			["flight__get", "denied", "Codex", "first@example.com", '{"kind":"orders","id":9}'],
			["flight__get", "refused", "Codex", "first@example.com", '{"kind":"orders","id":9}'],
			["flight__get", "done", "Codex", "first@example.com", '{"kind":"orders","id":9}'],
			["flight__find", "done", "", "first@example.com", ""],
		],
	);
});
