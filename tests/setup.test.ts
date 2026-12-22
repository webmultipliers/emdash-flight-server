import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { guardSetup } from "../src/setup.ts";
import { d1 } from "./helpers.ts";

const CODE = "correct horse battery";
const HOME = "https://ads.example/_emdash/admin/setup";

const get = (cookie = "", url = HOME) => new Request(url, { headers: { Cookie: cookie } });
const enter = (code: string) => new Request(HOME, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code }).toString() });
const claim = (cookie = "") => new Request("https://ads.example/_emdash/api/setup/admin", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}" });

function emdash() {
	const sqlite = new DatabaseSync(":memory:");
	return { sqlite, DB: d1(sqlite) };
}

test("a new installation opens only with its setup code", async () => {
	const { DB } = emdash();
	const env = { DB, SETUP_CODE: CODE };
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
	assert.equal((await guardSetup(claim(cookie), { DB, SETUP_CODE: "another code entirely" }))?.status, 403);
});

test("without a code, or with one that can be guessed, it stays closed", async () => {
	for (const SETUP_CODE of [undefined, "", "short"]) {
		const { DB } = emdash();
		const answer = (await guardSetup(get(), { DB, SETUP_CODE }))!;
		assert.equal(answer.status, 403);
		assert.match(await answer.text(), /choose a setup code/);
		assert.equal((await guardSetup(enter(SETUP_CODE ?? ""), { DB, SETUP_CODE }))?.headers.get("Set-Cookie"), null);
		assert.equal((await guardSetup(claim(), { DB, SETUP_CODE }))?.status, 403);
	}
});

test("a server with an administrator needs no code, and half a setup isn't one", async () => {
	const { sqlite, DB } = emdash();
	sqlite.exec("CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE users (id TEXT)");
	assert.equal((await guardSetup(claim(), { DB }))?.status, 403);
	sqlite.exec("INSERT INTO options VALUES ('emdash:setup_complete', 'true')");
	assert.equal((await guardSetup(claim(), { DB }))?.status, 403);
	sqlite.exec("INSERT INTO users VALUES ('one')");
	assert.equal(await guardSetup(claim(), { DB }), null);
	assert.equal(await guardSetup(get(), { DB }), null);
	// A branch preview has no database.
	assert.equal(await guardSetup(get(), {}), null);
});

test("a database that can't be read isn't taken for a new installation", async () => {
	const DB = { prepare: () => ({ first: async () => { throw new Error("D1_ERROR: overloaded"); } }) } as unknown as D1Database;
	await assert.rejects(guardSetup(get(), { DB, SETUP_CODE: CODE }), /overloaded/);
});
