/** The admin as an app on a phone or a computer. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { HEAD, installable, named } from "../src/install.ts";
import { env } from "./platform.ts";

const { onRequest } = await import("../src/middleware.ts");
const file = (name: string) => readFileSync(new URL(`../public${name}`, import.meta.url));

test("the installed EmDash's page takes the lines a browser needs to install it", () => {
	const its = dirname(dirname(createRequire(import.meta.url).resolve("emdash")));
	const page = named(readFileSync(join(its, "src/astro/routes/admin.astro"), "utf8"));
	assert.equal(page.split(HEAD).length, 2, "EmDash's page is written differently now: see src/install.ts");
	assert.ok(page.indexOf(HEAD) < page.indexOf("</head>"));
	assert.ok(page.indexOf(HEAD) > page.indexOf("<head>"));
	assert.equal(named("<p>Another page</p>"), "<p>Another page</p>");
});

test("the app opens on the admin, has its icons, and keeps nothing for later", () => {
	const app = JSON.parse(String(file("/flight/admin.webmanifest")));
	assert.equal(app.start_url, "/_emdash/admin");
	assert.ok(app.start_url.startsWith(app.scope));
	assert.equal(app.display, "standalone");
	for (const { src, sizes } of app.icons as { src: string; sizes: string }[]) {
		const picture = file(src);
		assert.equal(`${picture.readUInt32BE(16)}x${picture.readUInt32BE(20)}`, sizes);
	}
	for (const [, address] of HEAD.matchAll(/href="([^"]+)"/g)) assert.ok(file(address).length > 0);
	for (const from of ["src/admin/index.tsx", "src/install.ts"])
		assert.doesNotMatch(readFileSync(new URL(`../${from}`, import.meta.url), "utf8"), /navigator\.serviceWorker/);
});

test("only the admin's pages get those lines, and an answer that is no page stays as it is", async () => {
	Object.assign(env, { FLIGHT_DB: {} });
	const html = "<html><head><title>Admin</title></head><body></body></html>";
	const visit = async (path: string) => {
		const url = new URL(path, "https://ads.example");
		const next = async () => new Response(html, { headers: { "Content-Type": "text/html", "Cache-Control": "private, no-store" } });
		const answer: Response = await (onRequest as any)({ request: new Request(url), url, locals: { emdash: { db: {} } } }, next);
		assert.equal(answer.headers.get("Cache-Control"), "private, no-store");
		return (await answer.text()).includes(HEAD);
	};
	assert.equal(await visit("/_emdash/admin/login"), true);
	assert.equal(await visit("/"), false);
	const moved = new Response(null, { status: 302, headers: { Location: "/_emdash/admin/login" } });
	assert.equal(await installable(moved), moved);
	const data = Response.json({ ok: true });
	assert.equal(await installable(data), data);
});
