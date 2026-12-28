/** The Worker's own entry: who answers a request, what is written down after it, and what the trigger and the queue start. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

import type { Mailer } from "../src/flight/alerts.ts";
import { VERSION } from "../src/flight/updates.ts";
import { add, d1, setUp, storage } from "./helpers.ts";

/** What EmDash was asked, and the emails it sent. */
const emdash = { fetched: [] as string[], scheduled: 0, started: 0, sent: [] as { to: string; subject: string }[], fails: false };
const mailer: Mailer = { isAvailable: () => true, send: async (one) => void emdash.sent.push(one) };
Object.assign(globalThis, {
	testWorker: class {
		ctx: unknown;
		env: unknown;
		constructor(ctx: unknown, env: unknown) {
			Object.assign(this, { ctx, env });
		}
		async fetch(request: Request) {
			emdash.fetched.push(new URL(request.url).pathname);
			if (emdash.fails) throw new Error("EmDash fails");
			return new Response("EmDash");
		}
		scheduled() {
			emdash.scheduled++;
		}
	},
	testRuntime: async (work: (its: object) => Promise<void>) => {
		emdash.started++;
		await work({ email: mailer, getPluginMcpTools: async () => [], getEnabledPluginMcpTools: async () => [] });
	},
});
const STUBS: Record<string, string> = {
	"@emdash-cms/cloudflare/worker":
		"export const EmDashWorker = globalThis.testWorker; export class EmDashRoom {} export class EmDashRoomSite {} export class PluginBridge {}",
	"emdash/middleware": "export const withEmDashRuntime = globalThis.testRuntime;",
};
registerHooks({
	resolve: (name, context, next) => (Object.hasOwn(STUBS, name) ? { url: `emdash:${name}`, shortCircuit: true } : next(name, context)),
	load(url, context, next) {
		if (url.startsWith("emdash:")) return { format: "module", source: STUBS[url.slice("emdash:".length)], shortCircuit: true };
		if (!url.endsWith("/src/worker.ts")) return next(url, context);
		// The build says whether a server runs on someone's own computer.
		return { format: "module-typescript", source: readFileSync(new URL(url), "utf8").replace("import.meta.env.DEV", "false"), shortCircuit: true };
	},
});
await import("./platform.ts");
const { default: Worker } = await import("../src/worker.ts");

beforeEach(() => Object.assign(emdash, { fetched: [], scheduled: 0, started: 0, sent: [], fails: false }));

/** A server that is set up, or one whose setup nobody finished. */
async function server(claimed = true) {
	const its = await setUp();
	const { library, sqlite: users, bucket } = storage();
	users.exec(
		`CREATE TABLE options (name TEXT, value TEXT); CREATE TABLE _plugin_state (plugin_id TEXT, status TEXT, mcp_tools_enabled INTEGER, mcp_tools_consent TEXT);`,
	);
	if (claimed)
		users.exec(
			`INSERT INTO options VALUES ('emdash:setup_complete', 'true'); INSERT INTO users (id, name, email, role, disabled) VALUES ('ada', 'Ada', 'ada@example.com', 50, 0)`,
		);
	its.sqlite.exec(`INSERT INTO meta (key, value) VALUES ('tools_looked', '${VERSION} 9'), ('server', 'https://ads.example')`);
	const limit = { limit: async () => ({ success: true }) };
	const env = { FLIGHT_DB: its.db, DB: library, MEDIA: bucket, SETUP_LIMIT: limit, FLIGHT_LIMIT: limit, FLIGHT_CROWD: limit };
	const later: Promise<unknown>[] = [];
	const worker = new (
		Worker as unknown as new (
			ctx: object,
			env: object,
		) => {
			fetch(request: Request): Promise<Response>;
			scheduled(controller: object): void;
			queue(batch: object): Promise<void>;
		}
	)({ waitUntil: (one: Promise<unknown>) => void later.push(one) }, env);
	const all = async () => {
		while (later.length > 0) await later.shift();
	};
	return {
		...its,
		env,
		later,
		ask: async (path: string, init?: RequestInit, host = "ads.example") => {
			const answer = await worker.fetch(new Request(`https://${host}${path}`, init));
			await all();
			return answer;
		},
		tick: async (at: string) => {
			worker.scheduled({ scheduledTime: Date.parse(at) });
			await all();
		},
		queue: async (bodies: unknown[]) => {
			await worker.queue({ messages: bodies.map((body) => ({ body })) });
			await all();
		},
	};
}

/** Without the lines that a fault made on purpose writes to the log. */
async function quiet<T>(does: () => Promise<T>): Promise<T> {
	const real = console.error;
	console.error = () => {};
	try {
		return await does();
	} finally {
		console.error = real;
	}
}

test("Flight's addresses are answered before EmDash hears of them, and everything else is EmDash's", async () => {
	const { ask } = await server();
	assert.match(await (await ask("/v1/here")).text(), /^\{"server":"/);
	const body = JSON.stringify({ v: 1, site: "shop", placements: [{ id: "top" }] });
	const asked = await ask("/v1/decide", { method: "POST", body, headers: { Origin: "https://shop.example", "Content-Type": "text/plain" } });
	assert.equal(asked.status, 200);
	assert.deepEqual(emdash.fetched, []);
	assert.equal(await (await ask("/_emdash/admin")).text(), "EmDash");
	assert.deepEqual(emdash.fetched, ["/_emdash/admin"]);
});

test("a server that nobody set up answers ads, and keeps strangers from its setup", async () => {
	const { ask } = await server(false);
	assert.equal((await ask("/v1/here")).status, 200);
	const shut = await ask("/_emdash/admin/setup");
	assert.notEqual(shut.status, 200);
	assert.notEqual(await shut.text(), "EmDash");
	assert.deepEqual(emdash.fetched, []);
});

test("at a site's own address its media kit is the front page, and the admin is at the main one", async () => {
	const { ask, db, site, sqlite } = await server();
	sqlite.exec("INSERT INTO meta (key, value) VALUES ('main', 'https://ads.example')");
	await add(db, "sites", { address: "sponsors.shop.example" }, site);
	const kit = await ask("/", undefined, "sponsors.shop.example");
	assert.match(await kit.text(), /isn’t taking requests from sponsors/);
	const moved = await ask("/_emdash/admin?a=1", undefined, "sponsors.shop.example");
	assert.equal(moved.headers.get("Location"), "https://ads.example/_emdash/admin?a=1");
	assert.deepEqual(emdash.fetched, []);
	assert.equal(await (await ask("/")).text(), "EmDash");

	// When it can't be read whose address it is, it is answered as at any other.
	const broken = await server();
	const failing = d1(broken.sqlite, (text) => {
		if (/FROM sites WHERE address/.test(text)) throw new Error("D1_ERROR");
	});
	Object.assign(broken.env, { FLIGHT_DB: failing });
	assert.equal(await (await quiet(() => broken.ask("/"))).text(), "EmDash");
});

test("what a page of the admin used is written down after its answer, also when it failed", async () => {
	const { ask, sqlite, later } = await server();
	const used = () => sqlite.prepare("SELECT COALESCE(SUM(requests), 0) AS n FROM usage WHERE what = 'admin'").get() as { n: number };
	for (let at = 0; at < 20; at++) await ask("/_emdash/admin");
	assert.equal(used().n, 20);
	emdash.fails = true;
	await assert.rejects(
		quiet(() => ask("/_emdash/admin")),
		/EmDash fails/,
	);
	assert.ok(later.length > 0, "a failed answer is noted too");
});

test("the trigger does Flight's work and EmDash's, and starts EmDash only when an email waits", async () => {
	const { tick, sqlite } = await server();
	await tick("2027-01-10T17:03:00Z");
	assert.deepEqual([emdash.scheduled, emdash.started], [1, 0]);
	const at = Date.parse("2027-01-10T17:04:00Z") / 1000;
	sqlite.exec(`INSERT INTO alerts (at, next, subject, text) VALUES (${at - 60}, 0, 'Something stopped', 'Look')`);
	await tick("2027-01-10T17:04:00Z");
	assert.deepEqual([emdash.scheduled, emdash.started], [2, 1]);
	assert.deepEqual(
		emdash.sent.map((one) => [one.to, one.subject]),
		[["ada@example.com", "Something stopped"]],
	);
	await tick("2027-01-10T17:05:00Z");
	assert.equal(emdash.started, 1, "it was sent once");
	// After an update the AI tools are looked at once.
	sqlite.exec("DELETE FROM meta WHERE key = 'tools_looked'");
	const next = await server();
	next.sqlite.exec("DELETE FROM meta WHERE key = 'tools_looked'");
	for (const minute of ["06", "07"]) await next.tick(`2027-01-10T17:${minute}:00Z`);
	assert.equal(emdash.started, 2);
});

test("an email that came back is taken from the queue, and what isn't one stops nothing", async () => {
	const { queue, sqlite } = await server();
	const now = Math.floor(Date.now() / 1000);
	sqlite.exec(
		`INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next, sent) VALUES ('l', 'live', 1, 1, ${now - 60}, 'kim@contoso.example', 'It runs', 'Hello', 'sent', 0, ${now - 60})`,
	);
	const delivery = { status: "bounced", smtpStatusCode: "550", smtpEnhancedStatusCode: "5.1.1", smtpResponse: "550" };
	const payload = { eventId: "e", messageId: "m", sender: "ads@shop.example", recipient: "kim@contoso.example", subject: "It runs", terminal: true, delivery };
	await queue([null, "text", { type: "cf.email.sending.message.bounced", source: { type: "email.sending", zoneId: "z", domain: "shop.example" }, payload }]);
	assert.match((sqlite.prepare("SELECT returned FROM letters").get() as { returned: string }).returned, /no mailbox/);
});
