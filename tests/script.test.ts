/** The script a website loads, on a page in memory: what it draws, counts and tells the page. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { JSDOM } from "jsdom";

const SCRIPT = readFileSync(new URL("../src/flight/client/flight.js", import.meta.url), "utf8");
const WORDS = { sponsored: "Northwind", desc: "<b>Managed</b> hosting.", ctatext: "Try it", url: "https://northwind.example/" };
const BANNER = { sponsored: "Northwind", url: "https://northwind.example/", img: "A.png", alt: "Managed hosting", size: "300x250" };

const rest = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** A page with one slot, always in view (wholly, unless told otherwise), and a server that gives one answer. */
async function page(answer: object, inView = { width: 300, height: 100 }) {
	const { window } = new JSDOM('<div data-flight="top"></div>', { url: "https://shop.example/", runScripts: "outside-only" });
	const counted: string[][] = [];
	const told: string[] = [];
	Object.assign(window, {
		IntersectionObserver: class {
			tell: (entries: object[]) => void;
			constructor(tell: (entries: object[]) => void) { this.tell = tell; }
			observe(target: object) { setTimeout(() => this.tell([{ target, isIntersecting: true, intersectionRect: inView, boundingClientRect: { width: 300, height: 100 } }])); }
			unobserve() {}
			disconnect() {}
		},
		fetch: async (url: string, { body }: { body: string }) => {
			if (url.endsWith("/v1/count")) counted.push(JSON.parse(body).events);
			return { json: async () => ({ ok: true, again: 300, placements: [answer] }) };
		},
	});
	Object.defineProperty(window.document, "visibilityState", { value: "visible", configurable: true });
	for (const step of ["render", "empty", "seen", "click"]) window.document.addEventListener(`flight:${step}`, () => told.push(step));
	const config = { server: "https://ads.example", site: "shop", label: "Sponsored", pages: [], placements: [{ id: "top", selector: "", position: "", sizes: ["300x250"], onlyBanners: false }] };
	window.eval(SCRIPT.replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest(50);
	const slot = window.document.querySelector("[data-flight]") as HTMLElement;
	return { window, counted, told, slot, ad: () => slot.querySelector("flight-message")?.shadowRoot, close: () => window.close() };
}

test("a text ad is drawn as text, and counts as served and seen in one request", async () => {
	const { counted, told, slot, ad, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS });
	assert.equal(ad()?.querySelector(".desc")?.textContent, WORDS.desc);
	assert.equal(ad()?.querySelector("b"), null);
	assert.deepEqual([slot.hidden, counted, told], [false, [], ["render"]]);
	await rest(1100);
	assert.deepEqual([counted, told], [[["served", "seen"]], ["render", "seen"]]);
	close();
});

test("a click before the second is up was still seen", async () => {
	const { window, counted, ad, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS });
	const link = ad()?.querySelector("a") as HTMLAnchorElement;
	link.addEventListener("click", (event) => event.preventDefault());
	link.dispatchEvent(new window.MouseEvent("click", { cancelable: true }));
	assert.deepEqual(counted.at(-1), ["served", "seen", "click"]);
	close();
});

test("after a click the server may have refused as too soon, seen and a later click are sent again", async () => {
	const { window, counted, told, ad, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS });
	const link = ad()?.querySelector("a") as HTMLAnchorElement;
	link.addEventListener("click", (event) => event.preventDefault());
	const click = () => link.dispatchEvent(new window.MouseEvent("click", { cancelable: true }));
	click();
	await rest(1100);
	assert.deepEqual(counted.slice(1), [["served", "seen"]]);
	click();
	click();
	assert.deepEqual(counted.slice(2), [["served", "seen", "click"]]);
	assert.deepEqual(told, ["render", "click", "seen"]);
	close();
});

test("half of the area has to be in view, not half of the height", async () => {
	for (const [width, seen] of [[140, false], [160, true]] as const) {
		const { told, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS }, { width, height: 100 });
		await rest(1100);
		assert.equal(told.includes("seen"), seen, `${width} of 300`);
		close();
	}
});

test("a banner counts once its picture has loaded", async () => {
	const { window, counted, told, ad, close } = await page({ keep: false, token: "t", format: "banner", fields: BANNER });
	assert.deepEqual([counted, told], [[], []]);
	ad()?.querySelector("img")?.dispatchEvent(new window.Event("load"));
	assert.deepEqual([counted, told], [[], ["render"]]);
	window.dispatchEvent(new window.Event("pagehide"));
	assert.deepEqual(counted, [["served"]]);
	close();
});

test("an ad that was never in view counts as served when the page or the ad goes, once", async () => {
	const ways: ((window: { [name: string]: any }) => void)[] = [
		(window) => window.dispatchEvent(new window.Event("pagehide")),
		(window) => {
			Object.defineProperty(window.document, "visibilityState", { value: "hidden" });
			window.document.dispatchEvent(new window.Event("visibilitychange"));
		},
		(window) => window.flight.destroySlots(),
	];
	for (const leave of ways) {
		const { window, counted, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS }, { width: 0, height: 0 });
		assert.deepEqual(counted, []);
		leave(window);
		leave(window);
		assert.deepEqual(counted, [["served"]]);
		close();
	}
});

test("a banner whose picture can't be loaded counts nothing, and its slot closes", async () => {
	const { window, counted, told, slot, ad, close } = await page({ keep: false, token: "t", format: "banner", fields: BANNER });
	ad()?.querySelector("img")?.dispatchEvent(new window.Event("error"));
	await rest(1100);
	assert.deepEqual([counted, told, slot.hidden, slot.childElementCount], [[], ["empty"], true, 0]);
	close();
});

test("nothing booked, or a link that isn't a web address, leaves the slot closed", async () => {
	for (const answer of [{ keep: false }, { keep: false, token: "t", format: "text", fields: { ...WORDS, url: "javascript:alert(1)" } }]) {
		const { counted, told, slot, close } = await page(answer);
		assert.deepEqual([counted, told, slot.hidden], [[], ["empty"], true]);
		close();
	}
});
