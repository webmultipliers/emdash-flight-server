/** Choosing a placement's spot by clicking on the website: what is clicked, what is sent, and what an administrator approves. */

import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";

import { approvePick, openPick, PICK_MINUTES, pick, pickOf } from "../src/flight/pick.ts";
import { everything, ACTOR, add, NOW, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const PICKER = smaller(fileURLToPath(new URL("../src/flight/client/pick.js", import.meta.url)));
const HOME = "https://shop.example";
const SPOT = { selector: "article h2", position: "afterend", page: "/blog/one" };

test("a link proposes a spot, and only approving it moves the ad", async () => {
	const { db, placement } = await setUp();
	const token = await openPick(db, placement, NOW);
	const send = (more: object = {}, origin = HOME, now = NOW) => pick(db, { v: 1, site: "shop", token, ...more }, origin, now);
	assert.deepEqual(await send(), { ok: true, name: "Top" });
	assert.equal((await pickOf(db, placement, NOW))?.selector, "");
	assert.deepEqual(await send(SPOT), { ok: true, name: "Top" });
	assert.equal((await everything(db)).placements[0].selector, "");

	// Another click after the administrator looked isn't what they approved.
	await send({ ...SPOT, selector: "h1" });
	await assert.rejects(approvePick(db, placement, "afterend article h2", ACTOR, NOW), /Another spot/);
	await approvePick(db, placement, "afterend h1", ACTOR, NOW);
	const [kept] = (await everything(db)).placements;
	assert.deepEqual([kept.selector, kept.position], ["h1", "afterend"]);
	// The link is used up.
	assert.equal(await send(SPOT), null);
	assert.equal(await pickOf(db, placement, NOW), null);
});

test("a link that is old, replaced, changed or for elsewhere does nothing", async () => {
	const { db, placement } = await setUp();
	await add(db, "sites", { name: "Blog", domains: "blog.example", time_zone: "UTC" });
	const first = await openPick(db, placement, NOW);
	const token = await openPick(db, placement, NOW + 1);
	const body = { v: 1, site: "shop", token, ...SPOT };
	for (const [sent, origin, now] of [
		[{ ...body, token: first }, HOME, NOW],
		[{ ...body, token: token.replace(/^\d+/, "9") }, HOME, NOW],
		[{ ...body, site: "blog" }, "https://blog.example", NOW],
		[body, "https://elsewhere.example", NOW],
		[body, null, NOW],
		[body, HOME, NOW + PICK_MINUTES * 60 + 1],
		[{ ...body, position: "replace" }, HOME, NOW],
		[{ ...body, selector: "a".repeat(301) }, HOME, NOW],
		[{ ...body, selector: "h1\nh2" }, HOME, NOW],
		[null, HOME, NOW],
	] as [object | null, string | null, number][])
		assert.equal(await pick(db, sent, origin, now), null, JSON.stringify([sent, origin, now]));
	assert.equal((await pickOf(db, placement, NOW))?.selector, "");
});

test("the admin makes the link for the placement's own site, shows the spot, and uses it", async () => {
	const { db, sqlite, placement } = await setUp();
	sqlite.exec("CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT)");
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string; message: string } }>;
	};
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	const make = (page: string) => send({ type: "form_submit", action_id: `pick:${placement}`, values: { page } });

	assert.equal((await make("https://elsewhere.example/")).toast?.type, "error");
	const [, token] = /https:\/\/shop\.example\/blog#flight-pick=([0-9a-f.]+)/.exec(JSON.stringify((await make("https://shop.example/blog#top")).blocks)) ?? [];
	assert.ok(token);
	await pick(db, { v: 1, site: "shop", token, ...SPOT }, HOME, Math.floor(Date.now() / 1000));
	const shown = JSON.stringify((await send({ type: "block_action", action_id: "go:placements", value: { view: "placements", id: placement } })).blocks);
	assert.match(shown, /After it: article h2\. It was clicked on the page \/blog\/one/);
	const used = await send({ type: "block_action", action_id: "pick-use", value: { id: placement, seen: "afterend article h2" } });
	assert.equal(used.toast?.type, "success");
	assert.equal((await everything(db)).placements[0].selector, "article h2");
});

const PAGE = `<header id="top"><a href="/">Shop</a></header>
<main><article class="post post-4711 css-1x2y is-open"><h1>Title</h1><h2>One</h2><p>a</p><p id="second">b <a id="link7" href="/away">c</a></p></article>
<aside class="sidebar"><div class="widget"><p>x</p></div><div class="widget"><p id="w2">y</p></div></aside></main>`;

/** A page opened with a link, and what it sends. */
async function open(ok = true, html = PAGE, more: object = {}) {
	const { window } = new JSDOM(html, { url: `${HOME}/blog/one`, runScripts: "outside-only" });
	const sent: { selector?: string; position?: string; page?: string }[] = [];
	Object.assign(window, {
		CSS: { escape: (text: string) => text },
		fetch: async (_: string, { body }: { body: string }) => {
			sent.push(JSON.parse(body));
			return { json: async () => ({ ok, name: "Top" }) };
		},
	});
	const { document } = window;
	Object.defineProperty(document, "currentScript", {
		value: { dataset: { server: "https://ads.example", site: "shop", token: "1.2.a" }, ...more },
		configurable: true,
	});
	window.eval(PICKER);
	await new Promise((resolve) => setTimeout(resolve, 10));
	const bar = [...document.documentElement.children].at(-1)?.shadowRoot as ShadowRoot;
	const click = (target: Element | null) => target?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
	const press = async (label: string) => {
		click([...bar.querySelectorAll("button")].find((one) => one.textContent === label) ?? null);
		await new Promise((resolve) => setTimeout(resolve, 5));
	};
	return { window, document, bar, sent, click, press };
}

test("a click is named so that it is found again, and nothing else happens on the page", async () => {
	for (const [target, selector] of [
		["h1", "h1"],
		["article", "article.post"],
		["#second", "#second"],
		["#link7", "#second a"],
		["#w2", "aside.sidebar > div:nth-of-type(2) > p"],
		["header", "#top"],
	]) {
		const { document, sent, click, press, bar } = await open();
		// A link isn't followed.
		assert.equal(click(document.querySelector(target)), false);
		assert.ok(document.body.textContent?.includes("Your ad goes here"));
		await press("Use this spot");
		assert.deepEqual([sent[1].selector, sent[1].position, sent[1].page], [selector, "afterend", "/blog/one"]);
		assert.match(bar.textContent ?? "", /Sent\. Go back/);
		await press("Close");
		assert.equal(document.documentElement.children.length, 2);
		assert.equal(document.querySelector(selector), document.querySelector(target));
		assert.equal(document.body.textContent?.includes("Your ad goes here"), false);
		// The page works again.
		assert.equal(click(document.querySelector("h1")), true);
	}
});

test("a larger part, another side and a link that has ended", async () => {
	const { document, bar, click, press, sent } = await open();
	click(document.querySelector("h1"));
	await press("Larger part");
	const first = bar.querySelector<HTMLInputElement>('input[value="afterbegin"]');
	first?.click();
	assert.equal(document.querySelector("article")?.firstElementChild?.textContent, "Your ad goes here");
	await press("Use this spot");
	assert.deepEqual([sent[1].selector, sent[1].position], ["article.post", "afterbegin"]);

	const ended = await open(false);
	assert.match(ended.bar.textContent ?? "", /This link has ended/);
	assert.equal(ended.click(ended.document.querySelector("h1")), true);
});

test("a paragraph of an article can stand for the same one in every article", async () => {
	const article = '<main><div class="entry"><p>1</p><p>2 <em>x</em></p><p>3</p><p>4</p></div><p id="foot">Foot</p></main>';
	// What flight.js gives it.
	const paragraphsOf = (one: Element) => [...one.querySelectorAll("p")];
	const { document, bar, sent, click, press } = await open(true, article, {
		paragraphsOf,
		spotAfter: (one: Element, number: number) => paragraphsOf(one)[number - 1],
	});
	const choice = bar.querySelector<HTMLInputElement>('input[value="paragraph"]');
	click(document.querySelector("em"));
	assert.match(choice?.parentElement?.textContent ?? "", /After paragraph 2, in every article/);
	choice?.click();
	assert.equal(document.querySelectorAll("p")[1].nextElementSibling?.textContent, "Your ad goes here");
	await press("Use this spot");
	assert.deepEqual([sent[1].selector, sent[1].position], ["div.entry", "paragraph:2"]);

	const { db, placement } = await setUp();
	const token = await openPick(db, placement, NOW);
	assert.ok(await pick(db, { ...sent[1], token }, HOME, NOW));
	await approvePick(db, placement, "paragraph:2 div.entry", ACTOR, NOW);
	assert.equal((await everything(db)).placements[0].position, "paragraph:2");
	await assert.rejects(add(db, "placements", { position: "paragraph:0" }, placement), /Choose where/);
});

test("an item stands for the list it is in, with an ad after every few", async () => {
	const items = Array.from({ length: 6 }, (_, at) => `<li><a href="/${at}">Story ${at + 1}</a></li>`).join("");
	const { document, bar, sent, click, press } = await open(true, `<main><h1>News</h1><ul class="stories">${items}</ul></main>`);
	const choice = bar.querySelector<HTMLInputElement>('input[value="every"]');
	click(document.querySelector("h1"));
	assert.equal(choice?.parentElement?.hidden, true);
	click(document.querySelectorAll("a")[1]);
	assert.equal(choice?.parentElement?.hidden, false);
	choice?.click();
	assert.equal(document.querySelectorAll("li")[3].nextElementSibling?.textContent, "Your ad goes here");
	await press("Use this spot");
	assert.deepEqual([sent[1].selector, sent[1].position], ["ul.stories", "every:4"]);
	const { db, placement } = await setUp();
	assert.ok(await pick(db, { ...sent[1], token: await openPick(db, placement, NOW) }, HOME, NOW));
});
