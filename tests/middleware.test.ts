/** What the admin is given before EmDash answers: Flight first, a sponsor's file, and what an app may ask for. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { saveBooks } from "../src/flight/books.ts";
import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { add, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { onRequest } = await import("../src/middleware.ts");

type Handler = (context: object, next: () => Promise<Response>) => Promise<Response>;
const EMDASH = () => Promise.resolve(Response.json({ issuer: "emdash", scopes_supported: ["admin"] }));

const visit = (path: string, user?: object, method = "GET") => {
	const url = new URL(path, "https://ads.example");
	const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });
	return (onRequest as unknown as Handler)({ request: new Request(url, { method }), url, locals: { emdash: { db: {} }, user }, redirect }, EMDASH);
};
/** Someone who has a menu already. */
const person = (role: number) => ({ id: "one", role, data: { adminLayout: {} } });

test("the admin opens on Flight, and only its first page does", async () => {
	for (const path of ["/_emdash/admin", "/_emdash/admin/"]) {
		assert.equal((await visit(path, person(ADMINISTRATOR))).headers.get("Location"), "/_emdash/admin/plugins/flight/overview");
	}
	for (const [path, user] of [
		["/_emdash/admin", undefined],
		["/_emdash/admin/media", person(ADMINISTRATOR)],
		["/_emdash/administer", person(ADMINISTRATOR)],
		["/", person(ADMINISTRATOR)],
	] as const) {
		assert.equal((await visit(path, user)).status, 200, path);
	}
});

test("an app that connects is offered Flight's tools and the pictures, not the server", async () => {
	for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server/_emdash"]) {
		assert.deepEqual(await (await visit(path)).json(), { issuer: "emdash", scopes_supported: ["mcp:tools:flight", "media:read", "media:write"] });
	}
});

test("a sponsor's file is for administrators, and names a sponsor there is", async () => {
	const { db, sponsor, site } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const file = `/_emdash/admin/flight-report.csv?sponsor=${sponsor}&from=2027-01-01&to=2027-01-31`;
	assert.equal((await visit(file, person(ADMINISTRATOR - 1))).status, 403);
	// Without anyone signed in, it is EmDash's to refuse.
	assert.equal(((await (await visit(file)).json()) as { issuer: string }).issuer, "emdash");

	const sent = await visit(file, person(ADMINISTRATOR));
	assert.match(sent.headers.get("Content-Type") ?? "", /^text\/csv/);
	assert.equal(sent.headers.get("Content-Disposition"), 'attachment; filename="flight-northwind-2027-01-01-2027-01-31.csv"');
	assert.equal(sent.headers.get("Cache-Control"), "no-store");
	assert.equal((await visit("/_emdash/admin/flight-report.csv?sponsor=99", person(ADMINISTRATOR))).status, 404);

	// Someone with a job gets it for a sponsor of their own site, and only for that.
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	const givenTo = (site: number) =>
		db.prepare("INSERT INTO staff (person, job, sites) VALUES ('one', 'read', ?1) ON CONFLICT DO UPDATE SET sites = ?1").bind(String(site)).run();
	await givenTo(other);
	assert.equal((await visit(file, person(20))).status, 404);
	await givenTo(site);
	assert.equal((await visit(file, person(20))).status, 200);
	assert.equal((await visit("/_emdash/admin/flight-backup.zip", person(20))).status, 403);
});

test("deleting a picture an ad uses is refused, whoever asks EmDash to", async () => {
	const { db, creative } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const key = `${"A".repeat(26)}.png`;
	const deleted: string[] = [];
	/** EmDash's own part, reached by the admin's address and by the MCP server's. */
	const remove = async (path: string, method: string) => {
		const emdash: Record<string, any> = {
			db: {},
			handleMediaGet: async (id: string) =>
				id === "one" ? { success: true, data: { item: { storageKey: key } } } : { success: false, error: { code: "NOT_FOUND", message: "" } },
			handleMediaDelete: async (id: string) => {
				deleted.push(id);
				return { success: true };
			},
		};
		const url = new URL(path, "https://sponsors.example");
		let answer: unknown;
		await (onRequest as unknown as Handler)({ request: new Request(url, { method }), url, locals: { emdash, user: person(ADMINISTRATOR) } }, async () => {
			answer = [await emdash.handleMediaDelete("one"), await emdash.handleMediaDelete("other")];
			return new Response();
		});
		return answer as { success: boolean; error?: { code: string; message: string } }[];
	};
	await add(db, "creatives", { format: "image", title: "Stays up", img: key }, creative);
	for (const [path, method] of [
		["/_emdash/api/media/one", "DELETE"],
		["/_emdash/api/mcp", "POST"],
	] as const) {
		const [used, unknown] = await remove(path, method);
		assert.deepEqual([used.success, used.error?.code, unknown.success], [false, "CONFLICT", true]);
		assert.match(used.error?.message ?? "", /#1 Stays up \(Northwind\)/);
	}
	assert.deepEqual(deleted, ["other", "other"]);
	await add(db, "creatives", { img: "" }, creative);
	assert.equal((await remove("/_emdash/api/media/one", "DELETE"))[0].success, true);

	// When the ads can't be read, the picture stays.
	Object.assign(env, { FLIGHT_DB: {} });
	await assert.rejects(remove("/_emdash/api/media/one", "DELETE"));
	assert.deepEqual(deleted, ["other", "other", "one", "other"]);
});

test("a file from another ad server is taken from an administrator, on this server's own page", async () => {
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const path = "/_emdash/admin/flight-import";
	const send = (body: string, user: object | undefined, headers: Record<string, string> = {}) => {
		const url = new URL(path, "https://ads.example");
		const sent = { Origin: url.origin, "X-EmDash-Request": "1", "Content-Length": String(body.length), ...headers };
		return (onRequest as unknown as Handler)(
			{ request: new Request(url, { method: "POST", headers: sent, body }), url, locals: { emdash: { db: {} }, user }, redirect: () => new Response() },
			EMDASH,
		);
	};
	const waits = async () => (await db.prepare("SELECT COUNT(*) AS n FROM imports").first<{ n: number }>())?.n;
	const ada = { ...person(ADMINISTRATOR), email: "ada@example.com" };
	const revive = "INSERT INTO rv_clients (clientid, clientname) VALUES (1, 'Boats');\nINSERT INTO rv_campaigns (campaignid, clientid) VALUES (1, 1);";
	assert.match(await (await visit(path, ada)).text(), /Nothing is imported yet/);
	assert.equal((await visit(path, person(ADMINISTRATOR - 1))).status, 403);
	assert.equal((await send(revive, person(ADMINISTRATOR - 1))).status, 403);
	assert.equal((await send(revive, ada, { Origin: "https://elsewhere.example" })).status, 403);
	assert.equal((await send(revive, ada, { "X-EmDash-Request": "" })).status, 403);
	assert.equal((await send(revive, ada, { "Content-Length": "900000000" })).status, 413);
	assert.equal((await send("x", ada)).status, 422);
	assert.equal(await waits(), 0);
	assert.deepEqual(await (await send(revive, ada)).json(), {
		ok: true,
		message: "Read. Opening what it would become.",
		next: "/_emdash/admin/plugins/flight/backup",
	});
	assert.equal(await waits(), 1);
});

test("the files for an accounting program are for administrators", async () => {
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const file = "/_emdash/admin/flight-books.csv?file=journal&month=2026-01&currency=USD";
	assert.equal((await visit(file, person(ADMINISTRATOR - 1))).status, 403);
	assert.equal((await visit(file, person(ADMINISTRATOR))).status, 404);
	await saveBooks(db, { program: "xero", received: "1", balances: "2", income: "3", credits: "4", tax: "x" });
	const sent = await visit(file, person(ADMINISTRATOR));
	assert.equal(sent.headers.get("Content-Disposition"), 'attachment; filename="xero-journal-2026-01-usd.csv"');
	assert.equal(sent.headers.get("Cache-Control"), "no-store");
});

test("a page that takes a file runs its own script and nothing else", async () => {
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const names = new Set<string>();
	for (const path of ["flight-import", "flight-templates", "flight-restore"]) {
		const sent = await visit(`/_emdash/admin/${path}`, person(ADMINISTRATOR));
		assert.equal(sent.status, 200, path);
		const policy = sent.headers.get("Content-Security-Policy") ?? "";
		const once = /script-src 'nonce-([^']+)'/.exec(policy)?.[1] ?? "";
		assert.match(policy, /^default-src 'none';.*frame-src 'self';.*frame-ancestors 'none'/);
		const html = await sent.text();
		assert.deepEqual(
			[...html.matchAll(/<script([^>]*)>/gi)].map((one) => one[1]),
			html.includes("<form>") ? [` nonce="${once}"`] : [],
		);
		names.add(once);
	}
	assert.equal(names.size, 3, "another word each time");
});
