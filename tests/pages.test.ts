/** The server's own pages: a media kit for visitors, the guide for whoever is signed in and has a job. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { env } from "./platform.ts";
import { two } from "./two.ts";

const pages = {
	"/": await import("../src/pages/index.ts"),
	"/media-kit": await import("../src/pages/media-kit.ts"),
	"/guide/": await import("../src/pages/guide/[...path].ts"),
};
const PEOPLE = {
	ada: { id: "ada", role: 50, email: "ada@example.com" },
	sam: { id: "sam", role: 20, email: "sam@example.com" },
	kim: { id: "kim", role: 10, email: "" },
};

async function open(address: string, who?: keyof typeof PEOPLE, busy = false) {
	Object.assign(env, { FLIGHT_LIMIT: { limit: async () => ({ success: !busy }) } });
	const url = new URL(address, "https://ads.example");
	const guide = url.pathname.startsWith("/guide/");
	const { GET } = pages[(guide ? "/guide/" : url.pathname) as keyof typeof pages];
	const context = {
		...{ url, request: new Request(url), locals: { user: who && PEOPLE[who] } },
		params: guide ? { path: url.pathname.slice("/guide/".length) } : {},
		redirect: (to: string) => new Response(null, { status: 302, headers: { Location: to } }),
	};
	const answer: Response = await (GET as (context: object) => Promise<Response>)(context);
	return { status: answer.status, to: answer.headers.get("Location"), text: await answer.text() };
}

test("a visitor finds the media kit, and what is signed-in people's asks them to sign in", async () => {
	const { put, site } = await two();
	assert.doesNotMatch((await open("/")).text, /SECRET/, "a site that isn't selling isn't named");
	await put("sites", { selling: true, listing: true }, site);
	const kit = await open("/");
	assert.equal(kit.status, 200);
	assert.match(kit.text, /Shop/);
	assert.equal((await open("/", undefined, true)).status, 429);
	assert.equal((await open("/guide/start")).to, "/_emdash/admin/login?redirect=%2Fguide%2Fstart");
	assert.equal((await open("/media-kit?site=shop")).to, "/?site=shop");
});

test("whoever is signed in reads the guide, about their own sites only", async () => {
	const { job } = await two();
	await job("read");
	const hers = await open("/", "ada");
	assert.equal(hers.status, 200);
	assert.match(hers.text, /SECRET site/);
	const his = await open("/", "sam");
	assert.equal(his.status, 200);
	assert.doesNotMatch(his.text, /SECRET/);
	assert.doesNotMatch((await open("/", "kim")).text, /SECRET|Shop/, "someone without a job reads nothing of it");
	assert.equal((await open("/guide/no-such-page", "ada")).status, 404);
	assert.equal((await open("/", "ada", true)).status, 200, "the limit is for strangers");
});

test("a site's media kit can be looked at before it opens, by who works on it", async () => {
	const { job } = await two();
	await job("read");
	assert.match((await open("/media-kit?site=other", "ada")).text, /SECRET/);
	for (const who of ["sam", "kim"] as const) assert.doesNotMatch((await open("/media-kit?site=other", who)).text, /SECRET/);
	assert.match((await open("/media-kit?site=shop", "sam")).text, /Shop/);
});
