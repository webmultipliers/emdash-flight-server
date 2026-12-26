/** What AI apps asked for: what is kept of it and what never is, how each question ended, and the screen that lists them. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mock, test } from "node:test";

import { z } from "zod";

import { answered, askedPage, callsIn, endsOf, forgetNamed, isKept, KEPT, KEPT_FOR, PRIVATE, readAskedFor, shown, tidy } from "../src/flight/asked.ts";
import { purge } from "../src/flight/count.ts";
import { askedFor, sentIn } from "../src/flight/screens/asked.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { FIELDS } from "../src/flight/tools/shared.ts";
import { d1, NOW, setUp } from "./helpers.ts";

/** Every field of every tool that takes words, by the tool's name. A record's own are FIELDS. */
function fieldsOf(): [tool: string, field: string][] {
	const all: [string, string][] = Object.values(FIELDS).flatMap((some) => Object.keys(some).map((one): [string, string] => ["save", one]));
	for (const [tool, { input }] of Object.entries(TOOLS)) {
		const walk = (some: any, name: string): void => {
			if (!some || typeof some !== "object") return;
			for (const one of [...(some.anyOf ?? []), ...(some.oneOf ?? []), ...(some.allOf ?? []), some.items]) walk(one, name);
			for (const [one, inside] of Object.entries(some.properties ?? {})) walk(inside, one);
			if (some.type === "string") all.push([tool, name]);
		};
		walk(z.toJSONSchema(input, { io: "input" }), "");
	}
	return all.filter(([, field]) => field !== "");
}

test("every field of every tool is kept or private, and never both", () => {
	const all = fieldsOf();
	assert.ok(all.length > 200, "the fields are found");
	const unsaid = all.filter(([, field]) => !KEPT.has(field) && !PRIVATE.has(field)).map((one) => one.join("."));
	assert.deepEqual([...new Set(unsaid)], [], "say in KEPT or PRIVATE (src/flight/asked.ts) whether its words may be kept");
	assert.deepEqual(
		[...KEPT].filter((one) => PRIVATE.has(one)),
		[],
	);
	const fields = new Set(all.map(([, field]) => field));
	const THEIRS = ["collection", "status", "locale", "slug", "id", "password", "secret", "token"];
	assert.deepEqual(
		[...KEPT, ...PRIVATE].filter((one) => !fields.has(one) && !THEIRS.includes(one)),
		[],
		"no tool has such a field any more",
	);
});

test("what is about people, a letter, a file or a secret is never kept", () => {
	const sent = {
		kind: "sponsors",
		id: 4,
		dry_run: false,
		fields: {
			name: "Contoso",
			contact: "ada@contoso.example",
			billing: "1 Main Street",
			facts: { phone: 5551234 },
			website: "https://contoso.example/a?key=hush#x",
		},
		brand_new: "nobody said what this is",
	};
	assert.deepEqual(JSON.parse(shown("flight__save", sent)), {
		kind: "sponsors",
		id: 4,
		dry_run: false,
		fields: { name: "Contoso", contact: "(left out)", billing: "(left out)", facts: "(left out)", website: "https://contoso.example/a?…" },
		brand_new: "(left out)",
	});
	assert.equal(shown("flight__write_to_sponsor", { creative_id: 3, words: "Dear Ada" }), '{"creative_id":3,"words":"(left out)"}');
	assert.equal(shown("flight__connections", { url: "https://hooks.example/T0/secret" }), '{"url":"(left out)"}');
	assert.equal(shown("flight__agreement", { sponsor: "Ada, 1 Main Street" }), '{"sponsor":"(left out)"}');
	assert.equal(shown("flight__book", { sponsor: "Contoso" }), '{"sponsor":"Contoso"}');
	assert.equal(isKept("answer_email", "to"), false);
	assert.equal(shown("flight__list", { search: "<ada@contoso.example> in May" }), '{"search":"<(an email address)> in May"}');
	assert.equal(shown("flight__save", undefined), "{}");
	const long = JSON.parse(shown("flight__book", { title: "x".repeat(5000), placements: Array.from({ length: 80 }, (_, at) => at) }));
	assert.match(long.title, /^x{200}… \(5,000 letters\)$/);
	assert.equal(long.placements.length, 51);
	const huge = shown("flight__save", { fields: Object.fromEntries(Array.from({ length: 90 }, (_, at) => [`f${at}`, { title: "y".repeat(190) }])) });
	assert.match(huge, /too long to keep/);
	assert.equal(tidy("Write to a@b.example, or c@d.example."), "Write to (an email address), or (an email address).");
});

const asks = (name: string, sent: object = {}, id = 1) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: sent } });

test("only a message that asks for a tool is one, and of a file its tool is kept", () => {
	assert.deepEqual(callsIn(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })), []);
	assert.deepEqual(callsIn('{"method":"tools/call"'), [], "EmDash refuses it as well");
	const two = callsIn(JSON.stringify([asks("flight__list", { kind: "orders" }), asks("media_list", {}, 2)]));
	assert.deepEqual(
		two.map((one) => [one.id, one.tool, one.sent]),
		[
			[1, "flight__list", '{"kind":"orders"}'],
			[2, "media_list", "{}"],
		],
	);
	assert.equal(callsIn(JSON.stringify(asks("media_upload", { base64: "A".repeat(100) })).slice(0, 120), false)[0].tool, "media_upload");
});

test("how a question ended is read from its answer, as events and as one piece", () => {
	const calls = callsIn(JSON.stringify(asks("flight__save")));
	const event = (result: object) => `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result })}\n\n`;
	const came = (answer: string, status = 200) => Object.values(endsOf(calls, status, answer)[0]);
	assert.deepEqual(came(event({ structuredContent: { result: "Saved." } })), ["done", ""]);
	assert.deepEqual(came(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [] } })), ["done", ""]);
	assert.deepEqual(came(event({ structuredContent: { error: "There is no order 9." } })), ["refused", "There is no order 9."]);
	const wrong = (code: string) => event({ isError: true, content: [{ type: "text", text: "No" }], _meta: { code } });
	assert.deepEqual(came(wrong("INSUFFICIENT_SCOPE")), ["denied", "No"]);
	assert.deepEqual(came(wrong("INTERNAL_ERROR")), ["failed", "No"]);
	assert.deepEqual(came(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })), ["failed", "Parse error"]);
	assert.deepEqual(came("", 503), ["failed", "EmDash answered with 503."]);
	assert.deepEqual(came("data: {broken\n\n"), ["failed", "No answer came."]);
	const long = { text: "z".repeat(30_000) };
	assert.deepEqual(came(event({ structuredContent: long })), ["done", ""]);
	assert.deepEqual(came(event({ isError: true, content: [{ type: "text", text: "Broke" }, long] })), ["failed", "Broke"]);
});

/** A server where someone's app asks, with an EmDash whose log is empty. */
async function server() {
	const { db, sqlite, ids } = await setUp();
	const theirs = new DatabaseSync(":memory:");
	theirs.exec(`CREATE TABLE audit_logs (id TEXT PRIMARY KEY, timestamp TEXT, actor_id TEXT, actor_ip TEXT, action TEXT, resource_id TEXT, status TEXT);
		CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT);
		CREATE TABLE _emdash_oauth_tokens (token_hash TEXT PRIMARY KEY, client_id TEXT);
		CREATE TABLE _emdash_oauth_clients (id TEXT PRIMARY KEY, name TEXT);
		CREATE TABLE _emdash_api_tokens (token_hash TEXT PRIMARY KEY, name TEXT);
		INSERT INTO users VALUES ('one', 'ada@example.com')`);
	const library = d1(theirs);
	const ask = async (message: object, next: () => Promise<Response>) => {
		const works: Promise<unknown>[] = [];
		const request = new Request("https://ads.example/_emdash/api/mcp", {
			method: "POST",
			headers: { "CF-Connecting-IP": "203.0.113.9" },
			body: JSON.stringify(message),
		});
		const after = () => Promise.all(works);
		return { answer: await answered(request, { db, library, who: "ada@example.com", later: (work) => void works.push(work) }, next), after };
	};
	const rows = () => (sqlite.prepare("SELECT * FROM ai_calls ORDER BY id").all() as Record<string, unknown>[]).map((one) => ({ ...one }));
	const look = (given: Record<string, string> = {}, id?: number, now = Math.floor(Date.now() / 1000)) => askedPage(db, library, readAskedFor(given), now, id);
	const put = (many: number, more: Record<string, string | number> = {}) => {
		const one = { at: NOW, who: "ada@example.com", tool: "flight__list", sent: "{}", came: "done", ...more };
		const names = Object.keys(one);
		const insert = sqlite.prepare(`INSERT INTO ai_calls (${names}) VALUES (${names.map(() => "?")})`);
		for (let at = 0; at < many; at++) insert.run(...Object.values(one));
	};
	return { db, sqlite, theirs, ids, library, ask, rows, look, put };
}

test("a question is written down before its answer, and what came of it after", async () => {
	const { ask, rows } = await server();
	let during: Record<string, unknown>[] = [];
	const { answer, after } = await ask(asks("flight__pause", { order_id: 3 }), async () => {
		await new Promise((done) => setTimeout(done, 20));
		during = rows();
		return Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent: { result: "Paused." } } }, { headers: { "X-Kept": "1" } });
	});
	assert.deepEqual([during.length, during[0].came], [1, ""]);
	assert.equal(answer.headers.get("X-Kept"), "1");
	assert.match(await answer.text(), /Paused\./);
	await after();
	const [{ at, took, ...one }] = rows();
	assert.ok(Number(at) > 0 && Number(took) >= 15);
	assert.deepEqual(one, { id: 1, who: "ada@example.com", app: "", ip: "203.0.113.9", tool: "flight__pause", sent: '{"order_id":3}', came: "done", said: "" });
});

test("one that breaks, one without a body and one that isn't for a tool", async () => {
	const { ask, rows } = await server();
	const broke = ask(asks("flight__report"), async () => {
		throw new Error("broke");
	});
	await assert.rejects(broke, /broke/);
	await new Promise((done) => setTimeout(done, 20));
	assert.equal(rows()[0].came, "failed");
	await (await ask(asks("flight__report"), async () => new Response(null, { status: 503 }))).after();
	assert.equal(rows()[1].said, "EmDash answered with 503.");
	await (await ask({ jsonrpc: "2.0", id: 1, method: "tools/list" }, async () => new Response("{}"))).after();
	assert.equal(rows().length, 2);
});

test("a log that can't be written stops no tool", async () => {
	const said = mock.method(console, "error", () => {});
	const broken = {
		prepare: () => {
			throw new Error("D1_ERROR: overloaded");
		},
	} as unknown as D1Database;
	const works: Promise<unknown>[] = [];
	const request = new Request("https://ads.example/", {
		method: "POST",
		headers: { Authorization: "Bearer one" },
		body: JSON.stringify(asks("flight__pause")),
	});
	const answer = await answered(
		request,
		{ db: broken, library: broken, who: "ada", later: (work) => void works.push(work) },
		async () => new Response("Paused."),
	);
	assert.equal(await answer.text(), "Paused.");
	await Promise.all(works);
	assert.ok(said.mock.callCount() >= 1);
	said.mock.restore();
});

test("the list goes by who, app and how it ended, page by page, and one opens with all that was sent", async () => {
	const { look, put } = await server();
	put(60);
	put(1, {
		who: "bo@example.com",
		app: "Codex",
		came: "refused",
		said: "There is no order 9.",
		tool: "flight__save",
		sent: shown("flight__save", { kind: "orders", id: 9, fields: { name: "May", pages: ["a", "b"] } }),
		took: 1234,
	});
	put(1, { came: "" });
	put(1, { came: "", at: NOW - 900 });
	const all = await look({}, undefined, NOW);
	assert.deepEqual([all.lines.length, all.people, all.apps], [50, ["ada@example.com", "bo@example.com"], ["Codex"]]);
	assert.deepEqual(
		all.lines.slice(0, 3).map((one) => one.came),
		["lost", "running", "refused"],
	);
	const next = await look({ before: all.older }, undefined, NOW);
	assert.deepEqual([next.lines.length, next.older], [13, ""]);
	assert.equal((await look({ app: "Codex" }, undefined, NOW)).lines.length, 1);
	assert.equal((await look({ who: "bo@example.com", came: "done" }, undefined, NOW)).lines.length, 0);
	assert.equal((await look({ came: "lost" }, undefined, NOW)).lines.length, 1);

	const list = JSON.stringify(askedFor(all));
	assert.match(list, /"label":"save".*kind: orders; id: 9; name: May; pages: a, b.*"came":"Sent back"/);
	assert.match(list, /"label":"Older"/);
	assert.match(JSON.stringify(askedFor(next)), /The newest/);
	const one = JSON.stringify(askedFor(await look({}, 61, NOW), 61));
	for (const said of [/Sent back\. There is no order 9\./, /Codex/, /1\.2 seconds/, /"label":"name","value":"May"/, /Flight’s/]) assert.match(one, said);
	assert.match(JSON.stringify(askedFor(await look({}, 1, NOW), 1)), /without any values/);
	// One that is gone leads to the list.
	assert.match(JSON.stringify(askedFor(await look({}, 999, NOW), 999)), /"action_id":"asked"/);
	assert.match(JSON.stringify(askedFor(await look({ who: "nobody" }, undefined, NOW))), /No AI app asked/);
	assert.deepEqual(sentIn('{"a":true,"b":[{"title":"x"}],"c":[],"d":null}'), [
		["a", "yes"],
		["b, 1, title", "x"],
	]);
});

test("what EmDash kept from before is behind it, and a page that is full leads there", async () => {
	const { look, put, theirs } = await server();
	const old = (id: string, day: string, status = "success", action = "plugin_tool_invoke") =>
		theirs.prepare("INSERT INTO audit_logs VALUES (?, ?, 'one', '198.51.100.1', ?, 'flight__find', ?)").run(id.padEnd(26, "0"), day, action, status);
	const day = (back: number) => new Date((NOW - back * 86400) * 1000).toISOString().slice(0, 19).replace("T", " ");
	old("01A", day(KEPT_FOR + 5));
	old("01B", day(3), "denied");
	old("01C", day(2), "success", "login");
	old("01D", day(1));
	const before = await look({}, undefined, NOW);
	assert.deepEqual(
		before.lines.map((one) => [one.id, one.who, one.tool, one.came, one.at]),
		[
			[0, "ada@example.com", "flight__find", "done", NOW - 86400],
			[0, "ada@example.com", "flight__find", "denied", NOW - 3 * 86400],
		],
	);
	assert.match(JSON.stringify(askedFor(before)), /"open":"find","sent":"Not kept"/);
	// What both have is said once.
	old("01E", day(-1));
	put(50);
	const full = await look({}, undefined, NOW);
	assert.deepEqual([full.lines.length, full.older.length], [50, 26]);
	assert.equal((await look({ before: full.older }, undefined, NOW)).lines.length, 2);
	assert.equal((await look({ came: "denied" }, undefined, NOW)).lines.length, 1);
	assert.equal((await look({ came: "lost" }, undefined, NOW)).lines.length, 0);
	assert.equal((await look({ who: "bo@example.com" }, undefined, NOW)).lines.length, 0);
	for (let at = 0; at < 55; at++) old(`01${String(at).padStart(3, "0")}`, day(4));
	const further = await look({ before: full.older }, undefined, NOW);
	assert.equal(further.lines.length, 50);
	assert.equal((await look({ before: further.older }, undefined, NOW)).lines.length, 7);
	// An EmDash that keeps it another way takes nothing from the rest.
	const said = mock.method(console, "error", () => {});
	theirs.exec("DROP TABLE audit_logs");
	assert.equal((await look({}, undefined, NOW)).lines.length, 50);
	said.mock.restore();
});

test("it goes after some months, and what names a sponsor with their details", async () => {
	const { db, sqlite, put, rows, ids } = await server();
	put(1, { at: NOW - (KEPT_FOR + 1) * 86400 });
	put(1, { sent: shown("flight__book", { sponsor: "NORTHWIND" }) });
	put(1, { sent: shown("flight__book", { sponsor: "Contoso" }), said: "Contoso" });
	await purge(db, NOW);
	assert.equal(rows().length, 2);
	await forgetNamed(db, (sqlite.prepare("SELECT sponsor_id AS id FROM orders WHERE id = ?").get(ids.order) as { id: number }).id).run();
	assert.deepEqual(
		rows().map((one) => /removed with/.test(String(one.sent))),
		[true, false],
	);
});
