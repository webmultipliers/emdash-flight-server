/** What the admin is given before EmDash answers: Flight first, a sponsor's file, and what an app may ask for. */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { saveBooks } from "../src/flight/books.ts";
import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { add, d1, setUp, storage } from "./helpers.ts";
import { env } from "./platform.ts";
import { two } from "./two.ts";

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

/** Every address of Flight's own under the admin, with what it answers to an administrator, to someone who sells for every site and to someone without a job. */
const DOORS: [path: string, methods: string[], administrator: number, seller: number][] = [
	["flight-backup.zip", ["GET"], 200, 403],
	["flight-restore", ["GET", "POST"], 200, 403],
	["flight-import", ["GET", "POST"], 200, 403],
	["flight-import-example.csv", ["GET"], 200, 403],
	["flight-revive", ["GET"], 200, 403],
	["flight-revive.sql", ["GET"], 200, 403],
	["flight-books.csv?file=journal&month=2026-01&currency=USD", ["GET"], 200, 403],
	["flight-templates", ["GET", "POST"], 200, 403],
	["flight-templates?id=1", ["GET"], 200, 200],
	["flight-report.csv?sponsor=1&from=2027-01-01&to=2027-01-31", ["GET"], 200, 200],
	["flight-html?creative=1", ["GET", "POST"], 200, 200],
	["flight-versions?creative=1", ["GET"], 200, 200],
];

test("who can open each address of the admin that isn't a screen", async () => {
	const its = await two();
	const { db, creative } = its;
	Object.assign(env, { FLIGHT_DB: db, DB: db, MEDIA: storage().bucket });
	await add(db, "creatives", { format: "html", alt: "Hosting" }, creative);
	await saveBooks(db, { program: "xero", received: "1", balances: "2", income: "3", credits: "4", tax: "x" });
	await its.ada.press("template-keep", { view: "packages", id: its.theirs.packages });
	await its.job("sell", "all");
	const people = { ada: { id: "ada", role: 50 }, sam: { id: "sam", role: 20 }, kim: { id: "kim", role: 10 } };
	for (const [name, methods, administrator, seller] of DOORS) {
		const path = `/_emdash/admin/${name}`;
		for (const method of methods) {
			const posted = method === "POST";
			const status = async (who: keyof typeof people) => {
				const user = { ...people[who], email: `${who}@example.com`, data: { adminLayout: {} } };
				return (posted ? await send(path, "no such file", user) : await visit(path, user)).status;
			};
			// Whoever may send a file hears what is wrong with this one.
			const may = (is: number) => (posted && is === 200 ? 422 : is);
			assert.deepEqual([await status("ada"), await status("sam"), await status("kim")], [may(administrator), may(seller), 403], `${method} ${name}`);
			assert.equal(
				await (await visit(path, undefined, method)).text(),
				await (await EMDASH()).text(),
				`${method} ${name}: whoever isn't signed in is EmDash's to refuse`,
			);
		}
	}
	// One that is added to the code belongs in the list above.
	const known = new Set(DOORS.map(([name]) => name.split("?")[0]));
	const files = readdirSync(new URL("../src", import.meta.url), { recursive: true, encoding: "utf8" }).filter((one) => /\.tsx?$/.test(one));
	const named = files.flatMap((one) =>
		[...readFileSync(new URL(`../src/${one}`, import.meta.url), "utf8").matchAll(/(?:_emdash\/admin|\$\{ADMIN\})\/(flight-[\w.-]*\w)/g)].map(
			([, name]) => name,
		),
	);
	assert.deepEqual(
		[...new Set(named)].filter((one) => !known.has(one)),
		[],
	);
});

/** Send a file from the server's own page. */
const send = (path: string, body: Uint8Array | string, user: object) => {
	const url = new URL(path, "https://ads.example");
	const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
	const headers = { Origin: url.origin, "X-EmDash-Request": "1", "Content-Length": String(bytes.length) };
	const request = new Request(url, { method: "POST", headers, body: bytes as Uint8Array<ArrayBuffer> });
	return (onRequest as unknown as Handler)({ request, url, locals: { emdash: { db: {} }, user }, redirect: () => new Response() }, EMDASH);
};
const ADA = { ...person(ADMINISTRATOR), id: "ada", email: "ada@example.com" };
const quiet = async <T>(does: () => Promise<T>): Promise<T> => {
	const real = console.error;
	console.error = () => {};
	try {
		return await does();
	} finally {
		console.error = real;
	}
};

test("the backup that is downloaded makes an empty server the same, and no other", async () => {
	const old = await setUp();
	const shelf = storage();
	Object.assign(env, { FLIGHT_DB: old.db, DB: shelf.library, MEDIA: shelf.bucket });
	const sent = await visit("/_emdash/admin/flight-backup.zip", ADA);
	assert.match(sent.headers.get("Content-Disposition") ?? "", /^attachment; filename="flight-backup-\d{4}-\d\d-\d\d\.zip"$/);
	assert.equal(sent.headers.get("Cache-Control"), "no-store");
	const file = new Uint8Array(await sent.arrayBuffer());

	const path = "/_emdash/admin/flight-restore";
	assert.match(await (await visit(path, ADA)).text(), /has records already/);
	assert.equal((await send(path, file, ADA)).status, 422, "never over records that are there");
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	Object.assign(env, { FLIGHT_DB: db, DB: storage().library, MEDIA: storage().bucket });
	assert.match(await (await visit(path, ADA)).text(), /This server becomes the one in the file/);
	assert.equal((await send(path, "no zip", ADA)).status, 422);
	const done = await send(path, file, ADA);
	assert.equal(done.status, 200);
	assert.match(((await done.json()) as { message: string }).message, /^Restored: \d+ records and counts, and 0 pictures\.$/);
	const names = (one: DatabaseSync) => one.prepare("SELECT name FROM sponsors UNION SELECT name FROM orders ORDER BY 1").all();
	assert.deepEqual(names(sqlite), names(old.sqlite));

	Object.assign(env, { FLIGHT_DB: {} });
	const failed = await quiet(() => send(path, file, ADA).catch(() => new Response(null, { status: 500 })));
	assert.equal(failed.status, 500);
});

test("the file for Revive says what doesn't go along, and has the sponsors in it", async () => {
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db, DB: storage().library });
	const html = await (await visit("/_emdash/admin/flight-revive", ADA)).text();
	assert.match(html, /flight-revive\.sql" download/);
	assert.match(html, /What doesn’t go along/);
	assert.doesNotMatch(html, /<form/);
	const file = await visit("/_emdash/admin/flight-revive.sql", ADA);
	assert.match(file.headers.get("Content-Disposition") ?? "", /filename="revive-.*\.sql"/);
	assert.match(await file.text(), /INSERT INTO[\s\S]*Northwind/);
});

test("templates go out as a file and come back on another server, where nothing is used yet", async () => {
	const its = await two();
	Object.assign(env, { FLIGHT_DB: its.db, DB: its.db });
	await its.ada.press("template-keep", { view: "packages", id: its.theirs.packages });
	const path = "/_emdash/admin/flight-templates";
	const file = await (await visit(`${path}?id=1`, ADA)).text();
	assert.match(file, /SECRET package/);
	assert.equal((await visit(`${path}?id=99`, ADA)).status, 404);

	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	assert.equal((await send(path, "{}", ADA)).status, 422);
	assert.equal((await send(path, file, ADA)).status, 200);
	assert.deepEqual(
		(await db.prepare("SELECT waits FROM templates").all()).results.map((one) => one.waits),
		[1],
	);
});

test("an ad's versions stand beside it only on a website of ours, for who can answer them", async () => {
	const { db, creative, order } = await setUp();
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const path = `/_emdash/admin/flight-versions?creative=${creative}`;
	const ad = JSON.stringify({ sponsored: "New words" });
	await db
		.prepare("INSERT INTO ad_answers (creative_id, order_id, at, status, ad, note, reply) VALUES (?, ?, 1, 'new', ?, '', '')")
		.bind(creative, order, ad)
		.run();
	const shown = await visit(path, ADA);
	assert.match(shown.headers.get("Content-Security-Policy") ?? "", /frame-src https: http:;/);
	const html = await shown.text();
	assert.equal([...html.matchAll(/<iframe[^>]*src="https:\/\/shop\.example\/[^"]*flight-preview=/g)].length, 2);
	const away = await visit(`${path}&page=${encodeURIComponent("https://elsewhere.example/")}`, ADA);
	assert.match(away.headers.get("Content-Security-Policy") ?? "", /frame-src 'self';/);
	const refused = await away.text();
	assert.match(refused, /full address of a page on one of your sites/);
	assert.doesNotMatch(refused, /flight-preview=/);
	for (const id of ["99", "0", "x"]) assert.equal((await visit(`/_emdash/admin/flight-versions?creative=${id}`, ADA)).status, 404);
	await db.prepare("INSERT INTO staff (person, job, sites) VALUES ('one', 'read', '')").run();
	assert.equal((await visit(path, person(20))).status, 403);
});

test("the example to fill in is a spreadsheet, and the admin opens when a menu can't be kept", async () => {
	const { db } = await setUp();
	Object.assign(env, { FLIGHT_DB: db });
	const sent = await visit("/_emdash/admin/flight-import-example.csv", ADA);
	assert.equal(sent.headers.get("Content-Disposition"), 'attachment; filename="bookings.csv"');
	assert.ok((await sent.text()).split("\n").length > 1);
	const without = await quiet(() => visit("/_emdash/admin", { id: "one", role: ADMINISTRATOR }));
	assert.equal(without.headers.get("Location"), "/_emdash/admin/plugins/flight/overview");
});
