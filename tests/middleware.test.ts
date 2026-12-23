/** What the admin is given before EmDash answers: Flight first, a sponsor's file, and what an app may ask for. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { setUp } from "./helpers.ts";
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
	const { db, sponsor } = await setUp();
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
});
