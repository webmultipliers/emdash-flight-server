/** Ads between the items of a list, at the window's edge and as a reader leaves: where they go, how they close, and who may have one. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";

import { decide } from "../src/flight/decide.ts";
import { isBeside, isMarked, placeOf } from "../src/flight/positions.ts";
import { packageProblems } from "../src/flight/requests.ts";
import { type Package, type Placement, save, standing } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";
import { rest } from "./page.ts";

const read = (name: string) => smaller(fileURLToPath(new URL(`../src/flight/client/${name}.js`, import.meta.url)));
const AD = { format: "text", fields: { sponsored: "Acme", desc: "Knives.", ctatext: "See", url: "https://acme.example/" } };

const pages: { close(): void }[] = [];
afterEach(() => pages.splice(0).forEach((one) => one.close()));

/** A page with one placement, and what a browser has that jsdom doesn't. `kept` is what this tab already remembers. */
async function open(position: string, body: string, { selector = "", kept = "", empty = false, hash = "" } = {}) {
	const { window } = new JSDOM(`<style>body { background-color: rgb(1, 2, 3) }</style>${body}`, {
		url: `https://shop.example/${hash}`,
		runScripts: "outside-only",
	});
	pages.push(window);
	const { document } = window;
	const asked: string[][] = [];
	if (kept) window.sessionStorage.setItem("flight:closed", kept);
	Object.assign(window, {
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
		fetch: async (url: string, { body: sent }: { body: string }) => {
			const { placements = [] } = JSON.parse(sent);
			if (url.endsWith("/decide")) asked.push(placements.map((one: { id: string }) => one.id));
			if (url.endsWith("/preview")) return { json: async () => ({ ok: true, ...AD }) };
			return { json: async () => ({ ok: true, again: 300, placements: placements.map((_: object, at: number) => (empty ? {} : { token: `t${at}`, ...AD })) }) };
		},
	});
	// jsdom has the element, and not what opens and closes it.
	Object.assign(window.HTMLDialogElement.prototype, {
		showModal(this: HTMLDialogElement) {
			this.open = true;
		},
		close(this: HTMLDialogElement) {
			this.open = false;
			this.dispatchEvent(new window.Event("close"));
		},
	});
	Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
	const config = {
		...{ server: "https://ads.example", site: "shop", label: "Sponsored", pages: [] },
		placements: [{ id: "spot", selector, position, sizes: [], onlyBanners: false, height: 0 }],
	};
	window.eval(read("flight").replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest();
	const script = document.querySelector('script[src="https://ads.example/v1/places.js"]') as HTMLScriptElement;
	assert.ok(script, "it is loaded where a placement needs it");
	Object.defineProperty(document, "currentScript", { get: () => script, configurable: true });
	window.eval(read("places"));
	script.dispatchEvent(new window.Event("load"));
	await rest(300);
	const shadow = (name: string) => document.querySelector(name)?.shadowRoot as ShadowRoot;
	const press = (root: ShadowRoot) => (root.querySelector(".close") as HTMLElement).click();
	return { window, document, asked, shadow, press };
}

test("an ad comes after every few items, also of those that come later, and never last", async () => {
	const items = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => `<li>${from + at}</li>`).join("");
	const { document, asked } = await open("every:3", `<ul>${items(1, 6)}</ul>`, { selector: "ul" });
	const list = document.querySelector("ul") as HTMLElement;
	const says = () => [...list.children].map((one) => ((one as HTMLElement).dataset.flight ? "ad" : one.textContent)).join(" ");
	assert.equal(says(), "1 2 3 ad 4 5 6");
	assert.equal(list.querySelector("[data-flight]")?.localName, "li");
	list.insertAdjacentHTML("beforeend", items(7, 30));
	list.insertAdjacentHTML("afterbegin", "<li>0</li>");
	await rest(300);
	assert.equal(says().replace(/ 16.*/, ""), "0 1 2 3 ad 4 5 6 ad 7 8 9 ad 10 11 12 ad 13 14 15 ad");
	assert.equal(list.querySelectorAll("[data-flight]").length, 5);
	assert.equal(asked.flat().length, 5);
	// One the page takes out stays out.
	list.querySelector("[data-flight]")?.remove();
	await rest(200);
	assert.match(says(), /^0 1 2 3 4 5 6 ad/);
});

test("an ad at the edge has the page's colors, leaves room below the page, and stays closed in that tab", async () => {
	const { document, window, shadow, press, asked } = await open("edge:bottom", "<p>Words</p><button>Buy</button>");
	const bar = shadow("flight-edge").querySelector(".bar") as HTMLElement;
	assert.match(bar.className, /shown/);
	assert.equal((document.querySelector("flight-edge") as HTMLElement).style.background, "rgb(1, 2, 3)");
	assert.equal(document.querySelector("flight-edge")?.parentElement, document.documentElement);
	assert.equal(shadow("flight-edge").querySelector(".close")?.getAttribute("aria-label"), "Close this ad");
	press(shadow("flight-edge"));
	await rest(200);
	assert.equal(document.querySelector("[data-flight], flight-edge"), null);
	assert.equal(window.sessionStorage.getItem("flight:closed"), '["spot"]');
	assert.equal(window.localStorage.length, 0);
	assert.equal(asked.length, 1);

	const next = await open("edge:bottom", "<p>Words</p>", { kept: '["spot"]' });
	assert.deepEqual([next.asked, next.document.querySelector("flight-edge")], [[], null]);
	// Whoever previews an ad sees it whatever they closed, and nothing is remembered.
	const preview = await open("edge:bottom", "<p>Words</p>", { kept: '["other","spot"]', hash: "#flight-preview=1.2.abc" });
	press(preview.shadow("flight-edge"));
	assert.equal(preview.window.sessionStorage.getItem("flight:closed"), '["other","spot"]');
});

test("an ad at the edge goes above what the page keeps there, and away under a dialog", async () => {
	const { document, window, shadow } = await open("edge:corner", '<p>Words</p><div id="own" style="position: fixed"></div>');
	const bar = shadow("flight-edge").querySelector(".bar") as HTMLElement;
	const own = document.querySelector("#own") as HTMLElement;
	let top = 700;
	const box = (from: number, height: number) => ({ left: 0, width: 300, top: from, height, bottom: from + height }) as DOMRect;
	own.getBoundingClientRect = () => box(top, window.innerHeight - top);
	bar.getBoundingClientRect = () => box(window.innerHeight - (Number.parseFloat(bar.style.bottom) || 0) - 80, 80);
	document.elementsFromPoint = (_, y) => (y >= top ? [own] : []);
	const look = async () => {
		window.dispatchEvent(new window.Event("resize"));
		await rest(200);
		return [bar.className.replace("bar corner", "").trim(), bar.style.bottom];
	};
	assert.deepEqual(await look(), ["shown", `${window.innerHeight - 700}px`]);
	assert.equal((document.querySelector("flight-edge") as HTMLElement).style.height, `${window.innerHeight - 700 + 80}px`);
	top = 0;
	assert.equal((await look())[0], "away");
	own.remove();
	document.elementsFromPoint = () => [];
	assert.deepEqual(await look(), ["shown", "0px"]);
});

test("where nothing is sold the edge stays empty", async () => {
	const { document, shadow } = await open("edge:bottom", "<p>Words</p>", { empty: true });
	assert.equal(shadow("flight-edge").querySelector(".shown"), null);
	assert.equal(document.documentElement.style.scrollPaddingBottom, "");
});

test("as a reader leaves an ad shows once, after a while on the page, and not while they type", async () => {
	const { document, window, shadow, press, asked } = await open("leaving", "<p>Words</p><input>");
	const leave = async (clientY = -1) => {
		document.documentElement.dispatchEvent(new window.MouseEvent("mouseleave", { clientY }));
		await rest(100);
		return document.querySelector("flight-leaving") !== null;
	};
	assert.equal(await leave(), false);
	const now = window.Date.now();
	window.eval(`Date.now = () => ${now + 6000}`);
	assert.equal(await leave(300), false);
	(document.querySelector("input") as HTMLElement).focus();
	assert.equal(await leave(), false);
	(document.querySelector("input") as HTMLElement).blur();
	assert.deepEqual([asked.length, await leave(), asked.length], [0, true, 1]);
	assert.equal(shadow("flight-leaving").querySelector("dialog")?.open, true);
	press(shadow("flight-leaving"));
	assert.equal(await leave(), false);
	assert.equal(window.sessionStorage.getItem("flight:closed"), '["spot"]');
});

test("what shows as a reader leaves is for house ads only, in words and in decisions", async () => {
	const { db, site, placement, order, creative } = await setUp();
	const flight = await add(db, "flights", { order_id: order, creative_id: creative, placement_id: placement, tier: "exclusive", starts: "2027-01-01" });
	const ask = async () => (await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW, () => {}))?.placements[0];
	assert.ok(Object.hasOwn((await ask()) as object, "token"));
	await save(db, "placements", placement, { position: "leaving", selector: "h1" }, ACTOR, NOW);
	const all = await everything(db);
	const one = all.placements[0];
	assert.deepEqual([one.position, one.selector, isMarked(one), placeOf(one)], ["leaving", "", false, "As a reader leaves"]);
	const its = all.flights.find((each) => each.id === flight);
	assert.ok(its);
	assert.deepEqual(standing(its, all, NOW).problems, ["What shows as a reader leaves is for house ads only."]);
	assert.equal(Object.hasOwn((await ask()) as object, "token"), false);
	await add(db, "packages", { site_id: site, name: "Popup", placements: String(placement), days: 7, price: 10, currency: "USD" });
	const { packages, placements } = await everything(db);
	assert.match(packageProblems(packages[0], placements, "2027-01-10").join(), /house ads only/);
});

test("a place is one of those the script knows", () => {
	for (const good of ["afterend", "paragraph:3", "every:2", "every:12"]) assert.ok(isBeside(good), good);
	for (const bad of ["", "every:1", "every:0", "every:100", "every:", "edge:bottom", "edge:top", "leaving", "paragraph:0"]) assert.ok(!isBeside(bad), bad);
});

test("a package is kept off the page by the website of each of its placements that is off", () => {
	const spot = (id: number, site_id: number) =>
		({ id, site_id, name: `Spot ${id}`, enabled: 1, formats: "text", sizes: "", tier: "", position: "" }) as unknown as Placement;
	const site = (id: number, enabled: boolean) => ({ id, name: `Site ${id}`, enabled });
	const pack = { placements: "1,2", network: "", post: "", amount: 100, days: 7, pages: "", choose: 0, offers_until: "" } as unknown as Package;
	const said = (...sites: boolean[]) =>
		packageProblems(
			pack,
			[spot(1, 1), spot(2, 2), spot(3, 3)],
			"2027-01-10",
			sites.map((enabled, at) => site(at + 1, enabled)),
		).filter((one) => / is off\./.test(one));
	assert.deepEqual(
		[said(true, true, true), said(true, false, true), said(false, false, false), said(true, true, false)],
		[[], ["Site 2 is off."], ["Site 1 is off.", "Site 2 is off."], []],
	);
});
