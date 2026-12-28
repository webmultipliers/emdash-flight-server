import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { guardSetup } from "../src/setup.ts";
import { d1 } from "./helpers.ts";

const CODE = "correct horse battery";
const HOME = "https://ads.example/_emdash/admin/setup";

/** Tries without end, or none. */
const limiter = (success = true) => ({ limit: async () => ({ success }) }) as unknown as RateLimit;
const SETUP_LIMIT = limiter();

const get = (cookie = "", url = HOME) => new Request(url, { headers: { Cookie: cookie } });
const enter = (code: string) =>
	new Request(HOME, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code }).toString() });
const claim = (cookie = "") =>
	new Request("https://ads.example/_emdash/api/setup/admin", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}" });

function emdash() {
	const sqlite = new DatabaseSync(":memory:");
	return { sqlite, DB: d1(sqlite) };
}

test("a new installation opens only with its setup code", async () => {
	const { DB } = emdash();
	const env = { DB, SETUP_CODE: CODE, SETUP_LIMIT };
	assert.match(await (await guardSetup(get(), env))!.text(), /name="code"/);
	assert.equal((await guardSetup(claim(), env))?.status, 403);
	// However the address is written.
	assert.equal((await guardSetup(new Request("https://ads.example/%5Femdash/api/%73etup", { method: "POST" }), env))?.status, 403);

	const wrong = (await guardSetup(enter("wrong horse battery"), env))!;
	assert.equal(wrong.status, 403);
	assert.equal(wrong.headers.get("Set-Cookie"), null);
	assert.match(await wrong.text(), /isn’t the setup code/);

	const right = (await guardSetup(enter(` ${CODE} `), env))!;
	assert.equal(right.status, 303);
	const set = right.headers.get("Set-Cookie")!;
	assert.match(set, /HttpOnly; SameSite=Strict; Secure$/);
	assert.equal(set.includes(CODE), false);
	const cookie = set.split(";")[0];
	assert.equal(await guardSetup(get(`other=1; ${cookie}`), env), null);
	assert.equal(await guardSetup(claim(cookie), env), null);
	// Another code makes the old proof worthless.
	assert.equal((await guardSetup(claim(cookie), { DB, SETUP_CODE: "another code entirely", SETUP_LIMIT }))?.status, 403);
});

test("a sender who tries too often is stopped, even with the right code", async () => {
	const { DB } = emdash();
	const answer = (await guardSetup(enter(CODE), { DB, SETUP_CODE: CODE, SETUP_LIMIT: limiter(false) }))!;
	assert.equal(answer.status, 429);
	assert.equal(answer.headers.get("Set-Cookie"), null);
	assert.match(await answer.text(), /Too many tries/);
});

test("the shortest code that is taken is the one the page asks for", async () => {
	const { DB } = emdash();
	const page = await (await guardSetup(get(), { DB, SETUP_CODE: "short", SETUP_LIMIT }))!.text();
	const least = Number(/Give it (\d+) characters or more/.exec(page)?.[1]);
	assert.ok(least >= 8, page);
	const opens = async (length: number) => (await guardSetup(enter("x".repeat(length)), { DB, SETUP_CODE: "x".repeat(length), SETUP_LIMIT }))?.status === 303;
	assert.deepEqual([await opens(least - 1), await opens(least)], [false, true]);
});

test("without a code, or with one that can be guessed, it stays closed", async () => {
	for (const SETUP_CODE of [undefined, "", "short"]) {
		const { DB } = emdash();
		const answer = (await guardSetup(get(), { DB, SETUP_CODE, SETUP_LIMIT }))!;
		assert.equal(answer.status, 403);
		const text = await answer.text();
		assert.match(text, /choose a setup code/);
		assert.equal(text.includes("is too short"), SETUP_CODE === "short");
		assert.equal((await guardSetup(enter(SETUP_CODE ?? ""), { DB, SETUP_CODE, SETUP_LIMIT }))?.headers.get("Set-Cookie"), null);
		assert.equal((await guardSetup(claim(), { DB, SETUP_CODE, SETUP_LIMIT }))?.status, 403);
	}
});

test("a server with an administrator needs no code, and half a setup isn't one", async () => {
	const { sqlite, DB } = emdash();
	sqlite.exec("CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE users (id TEXT)");
	assert.equal((await guardSetup(claim(), { DB, SETUP_LIMIT }))?.status, 403);
	sqlite.exec("INSERT INTO options VALUES ('emdash:setup_complete', 'true')");
	assert.equal((await guardSetup(claim(), { DB, SETUP_LIMIT }))?.status, 403);
	sqlite.exec("INSERT INTO users VALUES ('one')");
	assert.equal(await guardSetup(claim(), { DB, SETUP_LIMIT }), null);
	assert.equal(await guardSetup(get(), { DB, SETUP_LIMIT }), null);
	// A branch preview has no database.
	assert.equal(await guardSetup(get(), { SETUP_LIMIT }), null);
});

test("a database that can't be read isn't taken for a new installation", async () => {
	const DB = {
		prepare: () => ({
			first: async () => {
				throw new Error("D1_ERROR: overloaded");
			},
		}),
	} as unknown as D1Database;
	await assert.rejects(guardSetup(get(), { DB, SETUP_CODE: CODE, SETUP_LIMIT }), /overloaded/);
});

test("setup warns about an address that ad blockers stop", async () => {
	const env = { DB: d1(new DatabaseSync(":memory:")), SETUP_CODE: CODE, SETUP_LIMIT: limiter() };
	const says = async (host: string) =>
		(await (await guardSetup(get("", `https://${host}/_emdash/admin`), env))!.text()).includes("Ad blockers stop this address");
	for (const host of ["ads.example.com", "PROMO.example.com", "adserver.example.co.uk"]) assert.equal(await says(host), true, host);
	for (const host of ["sponsors.example.com", "flight.example.com", "example.com", "ads", "my.ads.example.com", "emdash.someone.workers.dev"])
		assert.equal(await says(host), false, host);
});
