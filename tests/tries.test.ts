/** Seeing an ad on the website while it is still typed: the link, which page it opens, and that only the window it came from can fill it. */

import assert from "node:assert/strict";
import { rememberServer } from "../src/flight/address.ts";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";
import { DRAFT_MINUTES, drafting, preview, tryPage } from "../src/flight/preview.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";
import { rest } from "./page.ts";
import { save } from "../src/flight/store.ts";

const SERVER = "https://ads.example";
const read = (name: string) => smaller(fileURLToPath(new URL(`../src/flight/client/${name}.js`, import.meta.url)));

const pages: { close(): void }[] = [];
afterEach(() => pages.splice(0).forEach((one) => one.close()));

async function selling() {
	const its = await setUp();
	const { db, site, placement, sqlite } = its;
	await add(db, "sites", { selling: true }, site);
	const pack = await add(db, "packages", { name: "Top for a week", placements: [String(placement)], days: 7, amount: "300", currency: "usd" });
	const { bucket } = storage();
	const ask = (path: string) =>
		sponsorPage(
			new Request(SERVER + path),
			db,
			"shop",
			undefined,
			async () => "one",
			async () => false,
			NOW,
			bucket,
			fetch,
			"",
			undefined,
			"",
			"/* try */",
		);
	const link = async () => {
		const { address, places } = (await (await ask(`/shop/sponsor?try=${pack}`)).json()) as { address: string; places: { key: string }[] };
		return { address, places, token: address.split("=")[1] };
	};
	return { ...its, sqlite, pack, ask, link };
}

test("the form gives a link to its own website that lasts a short while, and nothing is written for it", async () => {
	const { db, ask, link, sqlite, site } = await selling();
	const written = () => (sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
	let before = written();
	const { address, places, token } = await link();
	const [{ domains }] = (await everything(db)).sites;
	assert.ok(address.startsWith(`https://${domains[0]}/#flight-preview=d${site}.`));
	assert.equal(places.length, 1);
	const body = { v: 1, site: "shop", token };
	const home = `https://${domains[0]}`;
	assert.deepEqual(await drafting(db, body, home, NOW), { ok: true, draft: true, from: [] });
	// The form can be at the site's own address, and its script come from the main one.
	await rememberServer(db, "https://ads.example");
	await add(db, "sites", { address: "sponsors.shop.example" }, site);
	assert.deepEqual((await drafting(db, body, home, NOW))?.from, ["https://sponsors.shop.example", "https://ads.example"]);
	before = written();
	assert.equal(await preview(db, body, home, NOW), null, "it is a link to no ad");
	assert.equal(await drafting(db, body, "https://evil.example", NOW), null);
	assert.equal(await drafting(db, body, home, NOW + DRAFT_MINUTES * 60), null);
	assert.equal(await drafting(db, { ...body, token: token.replace(/^d\d+/, "d99") }, home, NOW), null);
	for (const odd of [null, "x", {}, { v: 1, site: "shop", token: 5 }]) assert.equal(await drafting(db, odd, home, NOW), null);
	assert.equal(written(), before);
	assert.match(await (await ask("/shop/sponsor")).text(), /data-try hidden[\s\S]*\/\* try \*\//);
});

test("a site can turn it off, for links that are out already too", async () => {
	const { db, ask, link, site, pack } = await selling();
	const { token } = await link();
	await add(db, "sites", { tries: false }, site);
	const [{ domains }] = (await everything(db)).sites;
	assert.equal(await drafting(db, { v: 1, site: "shop", token }, `https://${domains[0]}`, NOW), null);
	assert.equal((await ask(`/shop/sponsor?try=${pack}`)).status, 404);
	assert.doesNotMatch(await (await ask("/shop/sponsor")).text(), /data-try/);
});

test("the page is the site's choice, unless the ad is for other pages", async () => {
	const site = { domains: ["shop.example"], pages: ["/blog/*", "/kitchen"].map((key) => ({ key, name: key })), try_page: "" };
	assert.equal(tryPage(site, []), "https://shop.example/");
	assert.equal(tryPage(site, ["/blog/*"]), "https://shop.example/blog");
	assert.equal(tryPage(site, ["topic:bread"]), "https://shop.example/");
	assert.equal(tryPage(site, ["/*/tips"]), "https://shop.example/");
	const chosen = { ...site, try_page: "https://shop.example/blog/rye" };
	assert.equal(tryPage(chosen, []), chosen.try_page);
	assert.equal(tryPage(chosen, ["/blog/*"]), chosen.try_page);
	assert.equal(tryPage(chosen, ["/kitchen"]), "https://shop.example/kitchen");
	const { db, site: id } = await setUp();
	await assert.rejects(save(db, "sites", id, { try_page: "https://evil.example/" }, ACTOR, NOW), /own domains/);
});

const AD = {
	...{ flight: "ad", format: "text", pictures: [] },
	fields: { sponsored: "Mill", desc: "<b>Flour</b>", ctatext: "Order", url: "javascript:alert(1)", title: "", alt: "" },
	places: [{ key: "top", formats: ["text"], sizes: [] }],
};

/** The page a form opened, and what it asked the window that opened it. */
async function website({ opener = true, from = [] as string[] } = {}) {
	const { window } = new JSDOM('<p>Words</p><div data-flight="top"></div><div data-flight="other"></div>', {
		url: "https://shop.example/#flight-preview=d1.2.abc",
		runScripts: "outside-only",
	});
	pages.push(window);
	const { document } = window;
	const asked: unknown[][] = [];
	const posted: string[] = [];
	const form = { postMessage: (...said: unknown[]) => asked.push(said) };
	Object.assign(window, {
		opener: opener ? form : null,
		IntersectionObserver: class {
			tell: (entries: object[]) => void;
			constructor(tell: (entries: object[]) => void) {
				this.tell = tell;
			}
			observe(target: Element) {
				setTimeout(() => this.tell([{ target, isIntersecting: true, intersectionRect: {}, boundingClientRect: {} }]));
			}
			unobserve() {}
			disconnect() {}
		},
		fetch: async (url: string) => {
			posted.push(new URL(url).pathname);
			return { json: async () => ({ ok: true, draft: true, from }) };
		},
	});
	window.Element.prototype.scrollIntoView = () => {};
	Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
	const placements = ["top", "other"].map((id) => ({ id, selector: "", position: "", sizes: [], onlyBanners: false, height: 0 }));
	const config = { server: SERVER, site: "shop", label: "Sponsored", pages: [], placements };
	window.eval(read("flight").replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest();
	const script = document.querySelector(`script[src="${SERVER}/v1/draft.js"]`) as HTMLScriptElement;
	assert.ok(script, "it is loaded for such a link");
	Object.defineProperty(document, "currentScript", { get: () => script, configurable: true });
	window.eval(read("draft"));
	script.dispatchEvent(new window.Event("load"));
	await rest();
	const hear = async (data: object, origin: string, source: unknown = form) => {
		const event = new window.MessageEvent("message", { data, origin });
		Object.defineProperty(event, "source", { value: source });
		window.dispatchEvent(event);
		await rest();
	};
	return { window, document, asked, posted, hear, ads: () => [...document.querySelectorAll("flight-message")] };
}

test("only the ad server's own page, in the window that opened this one, can put an ad there", async () => {
	const { document, asked, posted, hear, ads } = await website();
	assert.equal(JSON.stringify(asked), JSON.stringify([[{ flight: "ask" }, SERVER]]));
	await hear(AD, "https://evil.example");
	await hear(AD, SERVER, {});
	await hear(AD, "null");
	assert.equal(ads().length, 0);

	await hear(AD, SERVER);
	assert.equal(ads().length, 1, "only the place it is for");
	const { shadowRoot: root, parentElement: slot } = ads()[0];
	assert.equal(slot?.dataset.flight, "top");
	assert.match(root?.textContent ?? "", /Preview: only you see it.*<b>Flour<\/b>/s);
	assert.equal(root?.querySelector("b"), null, "words are words");
	assert.equal(root?.querySelector("a")?.href, "https://shop.example/", "a link never runs anything");
	assert.deepEqual([...new Set(posted)], ["/v1/preview"], "nothing is asked for or counted");
	assert.equal(document.querySelector("flight-note"), null);
});

test("a form at another address of this server is heard too, and no other", async () => {
	const own = "https://sponsors.shop.example";
	const { asked, hear, ads } = await website({ from: [own, SERVER] });
	assert.deepEqual(
		asked.map(([, to]) => to),
		[SERVER, own],
	);
	await hear(AD, "https://partners.bakery.example");
	assert.equal(ads().length, 0);
	await hear(AD, own);
	assert.equal(ads().length, 1);
});

test("without the window it was opened from, the link shows no ad and says why", async () => {
	const { document, ads } = await website({ opener: false });
	await rest(150);
	assert.equal(ads().length, 0);
	assert.match(document.querySelector("flight-note")?.shadowRoot?.textContent ?? "", /only when it is opened from the form/);
});

test("the form hands the ad only to the window it opened, and only on that website", async () => {
	const { window } = new JSDOM(
		`<form action="${SERVER}/shop/sponsor"><input type="radio" name="package" value="4" checked><input name="format" value="text">
		${["sponsored", "desc", "ctatext", "url"].map((name) => `<input name="${name}">`).join("")}<div data-try hidden><button type="button" data-width="full"></button><p role="status"></p></div></form>`,
		{ url: `${SERVER}/shop/sponsor`, runScripts: "outside-only" },
	);
	pages.push(window);
	const { document } = window;
	const got: unknown[][] = [];
	const went: string[] = [];
	const asked: string[] = [];
	const opened = { close() {}, location: { replace: (to: string) => went.push(to) }, postMessage: (...said: unknown[]) => got.push(said) };
	let opens = 0;
	Object.assign(window, {
		open: () => (++opens ? opened : null),
		fetch: async (url: string) => {
			asked.push(url);
			return { ok: true, json: async () => ({ address: "https://shop.example/#x", places: AD.places }) };
		},
	});
	window.eval(read("try"));
	const press = async () => {
		(document.querySelector("button") as HTMLButtonElement).click();
		await rest();
	};
	assert.equal((document.querySelector("[data-try]") as HTMLElement).hidden, false);
	await press();
	assert.equal(opens, 0, "there is nothing to show yet");
	assert.match(document.querySelector("[role=status]")?.textContent ?? "", /Write your ad first/);

	for (const name of ["sponsored", "desc", "ctatext"]) (document.querySelector(`[name=${name}]`) as HTMLInputElement).value = "Private words";
	await press();
	assert.deepEqual(went, ["https://shop.example/#x"]);
	assert.ok(
		asked.every((url) => !url.includes("Private")),
		"no word of it goes to the server",
	);
	const hear = (origin: string, source: unknown) => {
		const event = new window.MessageEvent("message", { data: { flight: "ask" }, origin });
		Object.defineProperty(event, "source", { value: source });
		window.dispatchEvent(event);
	};
	hear("https://evil.example", opened);
	hear("https://shop.example", {});
	assert.equal(got.length, 0);
	hear("https://www.shop.example", opened);
	assert.equal(got.length, 1);
	assert.equal(got[0][1], "https://www.shop.example");
	assert.match(JSON.stringify(got[0][0]), /Private words/);
});
