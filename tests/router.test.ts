/** The public addresses, as a website reaches them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { linksOf } from "../src/flight/links.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { add, setUp } from "./helpers.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");

const SERVER = "https://ads.example";
const KEY = `${"A".repeat(26)}.png`;

async function server() {
	const records = await setUp();
	let allowed = true;
	const env = {
		FLIGHT_DB: records.db,
		FLIGHT_LIMIT: { limit: async () => ({ success: allowed }) },
		MEDIA: { get: async (key: string) => (key === KEY ? { body: "picture", size: 7 } : null) },
	} as unknown as FlightEnv;
	const ask = (path: string, init?: RequestInit) => handleFlight(new Request(SERVER + path, init), env);
	const post = (path: string, body: unknown, origin = "https://shop.example") =>
		ask(path, { method: "POST", headers: { Origin: origin }, body: typeof body === "string" ? body : JSON.stringify(body) }) as Promise<Response>;
	return { ...records, ask, post, limit: () => (allowed = false) };
}

test("other addresses are left to EmDash", async () => {
	const { ask } = await server();
	assert.equal(ask("/_emdash/admin"), null);
	assert.equal(ask("/"), null);
});

test("a site's script holds its placements and nothing about sponsors", async () => {
	const { ask } = await server();
	const answer = (await ask("/shop/flight.js")) as Response;
	const script = await answer.text();
	assert.equal(answer.status, 200);
	assert.ok(script.includes('"site":"shop"') && script.includes('"id":"top"') && !script.includes("__FLIGHT_CONFIG__"));
	assert.equal(script.includes("Northwind"), false);
	assert.equal(((await ask("/nobody/flight.js")) as Response).status, 404);
});

test("only a site's own pages are answered, and nothing is cached", async () => {
	const { post } = await server();
	const question = { v: 1, site: "shop", placements: [{ id: "top" }] };
	// The flight's dates are in 2027, so the answer is empty, but it is an answer.
	const answer = await post("/v1/decide", question);
	assert.deepEqual([answer.headers.get("Cache-Control"), ((await answer.json()) as { ok: boolean }).ok], ["no-store", true]);
	for (const [body, origin] of [[question, "https://other.example"], ["not json"], [{ ...question, padding: "x".repeat(20001) }]] as [unknown, string?][]) {
		assert.deepEqual(await (await post("/v1/decide", body, origin)).json(), { ok: false });
	}
});

test("a sender over the limit gets no ad, and counting says the same whatever happened", async () => {
	const { post, limit } = await server();
	assert.deepEqual(await (await post("/v1/count", { v: 1, token: "made-up", events: ["served"] })).json(), { ok: true });
	limit();
	assert.deepEqual(await (await post("/v1/decide", { v: 1, site: "shop", placements: [{ id: "top" }] })).json(), { ok: false });
	assert.deepEqual(await (await post("/v1/count", {})).json(), { ok: true });
});

test("the addresses take only what they are for", async () => {
	const { ask } = await server();
	assert.equal(((await ask("/v1/decide")) as Response).status, 405);
	const picture = (await ask(`/v1/image/${KEY}`)) as Response;
	assert.deepEqual([picture.status, picture.headers.get("Content-Type"), picture.headers.get("X-Content-Type-Options")], [200, "image/png", "nosniff"]);
	for (const name of ["x", `${"A".repeat(26)}.svg`, `${"B".repeat(26)}.png`]) assert.equal(((await ask(`/v1/image/${name}`)) as Response).status, 404, name);
});

test("a private link is answered by its kind, and a sender over the limit gets none", async () => {
	const { ask, db, order, limit } = await server();
	const links = await linksOf(db, order);
	assert.equal(((await ask(`/results/${links.results}`)) as Response).status, 200);
	assert.equal(((await ask(`/order/${links.order}/`)) as Response).status, 200);
	assert.equal(((await ask(`/results/${"0".repeat(32)}`)) as Response).status, 404);
	assert.equal(ask("/results/"), null);
	limit();
	assert.equal(((await ask(`/results/${links.results}`)) as Response).status, 429);
});

test("a tracked link sends a reader on, also when they aren't counted", async () => {
	const { ask, db, order, creative, site, limit } = await server();
	const post = { order_id: String(order), kind: "post", site_id: String(site), name: "A post", day: "2026-01-01", creative_id: String(creative), key: "acme" };
	await add(db, "mentions", post);
	const go = (path: string, method = "GET") => ask(path, { method }) as Promise<Response>;
	for (const path of ["/go/acme", "/go/ACME/", "/go/acme/more"]) {
		const answer = await go(path);
		assert.deepEqual([answer.status, answer.headers.get("Cache-Control"), answer.headers.get("X-Robots-Tag")], [302, "no-store", "noindex"], path);
		assert.match(answer.headers.get("Location") as string, /^https:\/\/northwind\.example\/\?utm_source=shop/);
	}
	assert.equal((await go("/go/nobody")).status, 404);
	assert.equal((await go("/go/acme", "POST")).status, 405);
	assert.equal(ask("/go/acme/else"), null);
	limit();
	assert.equal((await go("/go/acme")).status, 302);
});
