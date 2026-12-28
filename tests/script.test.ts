/** The script a website loads, on a page in memory: what it draws, counts and tells the page. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";
import { decide } from "../src/flight/decide.ts";
import { CAME_FROM, finder } from "../src/flight/pages.ts";
import { book } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const SCRIPT = smaller(fileURLToPath(new URL("../src/flight/client/flight.js", import.meta.url)));
const WORDS = { sponsored: "Northwind", desc: "<b>Managed</b> hosting.", ctatext: "Try it", url: "https://northwind.example/" };
const BANNER = { sponsored: "Northwind", url: "https://northwind.example/", img: "A.png", alt: "Managed hosting", size: "300x250" };

const rest = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a request about ads holds. */
interface Asked {
	site: string;
	shown: string[];
	device: string;
	placements: { id: string; keys: string[]; sizes: string[] }[];
	hidden?: string[];
	visit?: object;
	automated?: boolean;
}

/** A page's own side of a test: its address, its markup, what runs before the script, and more of the site's settings. */
interface Setting {
	url?: string;
	/** The address the reader came from. */
	referrer?: string;
	html?: string;
	before?: string;
	site?: object;
	/** The server's whole answer, in place of one for each placement. */
	whole?: object;
	/** Answers in the server's place, from what was sent. */
	serve?: (sent: Asked) => Promise<object | null>;
}

/** A page with one slot, always in view (wholly, unless told otherwise), and a server that gives one answer. */
async function page(
	answer: object,
	inView = { width: 300, height: 100 },
	{ url: address = "https://shop.example/", html = '<div data-flight="top"></div>', before = "", referrer, site = {}, whole, serve }: Setting = {},
) {
	const { window } = new JSDOM(html, { url: address, referrer, runScripts: "outside-only" });
	const asked: Asked[] = [];
	const warned: string[] = [];
	window.console.warn = (text: string) => warned.push(text);
	const counted: string[][] = [];
	const told: string[] = [];
	Object.assign(window, {
		IntersectionObserver: class {
			tell: (entries: object[]) => void;
			constructor(tell: (entries: object[]) => void) {
				this.tell = tell;
			}
			observe(target: object) {
				setTimeout(() => this.tell([{ target, isIntersecting: true, intersectionRect: inView, boundingClientRect: { width: 300, height: 100 } }]));
			}
			unobserve() {}
			disconnect() {}
		},
		fetch: async (url: string, { body }: { body: string }) => {
			if (url.endsWith("/v1/count")) counted.push(JSON.parse(body).events);
			const sent = JSON.parse(body);
			if (url.endsWith("/v1/decide")) asked.push(sent);
			const served = url.endsWith("/v1/decide") && serve ? await serve(sent) : whole;
			return { json: async () => served ?? { ok: true, again: 300, placements: sent.placements?.map(() => answer) } };
		},
	});
	Object.defineProperty(window.document, "visibilityState", { value: "visible", configurable: true });
	for (const step of ["render", "empty", "seen", "click"]) window.document.addEventListener(`flight:${step}`, () => told.push(step));
	const config = {
		server: "https://ads.example",
		site: "shop",
		label: "Sponsored",
		pages: [],
		placements: [{ id: "top", selector: "", position: "", sizes: ["300x250"], onlyBanners: false }],
		...site,
	};
	if (before) window.eval(before);
	window.eval(SCRIPT.replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest(50);
	const slot = window.document.querySelector("[data-flight]") as HTMLElement;
	return { window, asked, warned, counted, told, slot, ad: () => slot.querySelector("flight-message")?.shadowRoot, close: () => window.close() };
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

test("where a site counts time in view, seen waits until the ad leaves view, and says how long it stayed", async () => {
	const sent = (window: { fetch: unknown }) => {
		const all: { events: string[]; time?: number }[] = [];
		const before = window.fetch as (url: string, init: { body: string }) => Promise<unknown>;
		window.fetch = async (url: string, init: { body: string }) => {
			if (url.endsWith("/v1/count")) all.push(JSON.parse(init.body));
			return before(url, init);
		};
		return all;
	};
	const answer = { keep: false, token: "t", format: "text", fields: WORDS };

	// The tab is hidden after two and a half seconds in view.
	const one = await page(answer, undefined, { site: { time: true } });
	const first = sent(one.window);
	await rest(1100);
	assert.deepEqual([first, one.told], [[], ["render", "seen"]], "the page hears at once, the server when it is over");
	await rest(1400);
	Object.defineProperty(one.window.document, "visibilityState", { value: "hidden", configurable: true });
	one.window.document.dispatchEvent(new one.window.Event("visibilitychange"));
	assert.deepEqual(
		first.map(({ events, time }) => ({ events, time })),
		[{ events: ["served", "seen"], time: 2 }],
	);
	await rest(100);
	assert.equal(first.length, 1, "once");
	one.close();

	// A click says how long it was until then, and nothing more comes after.
	const two = await page(answer, undefined, { site: { time: true } });
	const second = sent(two.window);
	await rest(1300);
	const link = two.ad()?.querySelector("a") as HTMLAnchorElement;
	link.addEventListener("click", (event) => event.preventDefault());
	link.click();
	assert.deepEqual(
		second.map(({ events, time }) => ({ events, time })),
		[{ events: ["served", "seen", "click"], time: 1 }],
	);
	two.window.dispatchEvent(new two.window.Event("pagehide"));
	assert.equal(second.length, 1);
	two.close();

	// The page goes while it is still timed.
	const three = await page(answer, undefined, { site: { time: true } });
	const third = sent(three.window);
	await rest(1200);
	three.window.dispatchEvent(new three.window.Event("pagehide"));
	assert.deepEqual(
		third.map(({ events, time }) => ({ events, time })),
		[{ events: ["served", "seen"], time: 1 }],
	);
	three.close();

	// A site that doesn't count it sends what it always did.
	const off = await page(answer);
	const plain = sent(off.window);
	await rest(1100);
	assert.deepEqual(plain, [{ v: 1, token: "t", events: ["served", "seen"] }]);
	off.close();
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
	for (const [width, seen] of [
		[140, false],
		[160, true],
	] as const) {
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

test("a page nobody sees asks for nothing, and what is drawn on it counts once someone does", async () => {
	const see = (window: { document: Document; Event: typeof Event }, value: string) => {
		Object.defineProperty(window.document, "visibilityState", { value, configurable: true });
		window.document.dispatchEvent(new window.Event("visibilitychange"));
	};
	const answer = { keep: false, token: "t", format: "text", fields: WORDS };
	// Loaded ahead by the browser, or in a tab behind another.
	const one = await page(
		answer,
		{ width: 0, height: 0 },
		{
			before:
				'window.flight = { cmd: [() => flight.setConfig({ load: "now" })] }; Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });',
		},
	);
	await rest(150);
	assert.deepEqual([one.asked.length, one.told], [0, []]);
	one.window.dispatchEvent(new one.window.Event("pagehide"));
	see(one.window as never, "visible");
	await rest(20);
	assert.deepEqual([one.asked.length, one.told, one.counted], [1, ["render"], []]);
	see(one.window as never, "hidden");
	assert.deepEqual(one.counted, [["served"]]);
	one.close();

	// The reader left while the answer was on its way.
	let answered = () => {};
	const two = await page(
		answer,
		{ width: 0, height: 0 },
		{
			serve: () => new Promise((resolve) => (answered = () => resolve({ ok: true, again: 300, placements: [answer] }))),
		},
	);
	see(two.window as never, "hidden");
	answered();
	await rest(20);
	assert.deepEqual(two.told, ["render"]);
	two.window.dispatchEvent(new two.window.Event("pagehide"));
	assert.deepEqual(two.counted, [], "nobody saw the page with it");
	see(two.window as never, "visible");
	two.window.dispatchEvent(new two.window.Event("pagehide"));
	assert.deepEqual(two.counted, [["served"]]);
	two.close();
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

const TEXT = { keep: false, token: "t", format: "text", fields: WORDS };
const IN_VIEW = { width: 300, height: 100 };

test("an image ad has its words beside its picture, and keeps them when the picture can't be loaded", async () => {
	const fields = { ...WORDS, title: "Hosting that stays up", img: "A.png", alt: "A server room", icon: "B.png" };
	const { window, ad, close } = await page({ keep: false, token: "t", format: "image", fields });
	const picture = ad()?.querySelector(".picture img") as HTMLImageElement;
	assert.deepEqual([picture.src, picture.alt], ["https://ads.example/v1/image/A.png", "A server room"]);
	assert.deepEqual(
		["title", "sponsor", "desc"].map((name) => ad()?.querySelector(`.${name}`)?.textContent),
		[fields.title, fields.sponsored, fields.desc],
	);
	assert.equal((ad()?.querySelector(".icon") as HTMLImageElement).src, "https://ads.example/v1/image/B.png");
	// The picture's own link is for the mouse. Its description stays for screen readers.
	const over = ad()?.querySelector(".picture a") as HTMLAnchorElement;
	assert.deepEqual([over.href, over.rel, over.getAttribute("aria-hidden"), over.childElementCount], [WORDS.url, "sponsored nofollow noopener", "true", 0]);
	assert.equal(picture.closest("[aria-hidden]"), null);
	// The keyboard stops at the link, not at the picture too.
	assert.deepEqual(
		[...(ad()?.querySelectorAll("a") ?? [])].map((one) => one.tabIndex),
		[-1, 0],
	);
	picture.dispatchEvent(new window.Event("error"));
	assert.deepEqual([ad()?.querySelector(".picture"), ad()?.querySelector(".title")?.textContent], [null, fields.title]);
	close();
});

test("a request says which listed addresses the page is at, and its targeting", async () => {
	const { asked, close } = await page(TEXT, IN_VIEW, {
		url: "https://shop.example/blog/a-post?utm=1",
		html: '<meta name="flight-targeting" content="topic:cooking level:new"><div data-flight="top" data-flight-targeting="topic:baking"></div><div data-flight="top"></div>',
		before: 'window.flight = { cmd: [] }; flight.cmd.push(() => flight.setConfig({ targeting: { Season: ["Late Spring"] } }));',
		site: {
			pages: [
				["/blog/*", "^/blog/", {}],
				["/about", "^/about$", {}],
			],
		},
	});
	// A slot's own value for a key takes the place of the page's. The address itself isn't sent.
	assert.deepEqual(
		asked.flatMap((one) => one.placements.map(({ keys }) => keys)),
		[
			["/blog/*", "level:new", "season:late-spring", "topic:baking"],
			["/blog/*", "topic:cooking", "level:new", "season:late-spring"],
		],
	);
	assert.equal(JSON.stringify(asked).includes("a-post"), false);
	close();
});

test("a placement can go next to an element, once, unless the page has marked it by hand", async () => {
	const site = { placements: [{ id: "top", selector: "h1", position: "afterend", sizes: [], onlyBanners: false }] };
	const placed = await page(TEXT, IN_VIEW, { html: "<h1>Shop</h1><p>Words</p>", site });
	const after = placed.window.document.querySelector("h1")?.nextElementSibling as HTMLElement;
	assert.deepEqual([after.dataset.flight, placed.told], ["top", ["render"]]);
	// The page took it out. It isn't put back.
	after.remove();
	await rest(150);
	assert.equal(placed.window.document.querySelectorAll("[data-flight]").length, 0);
	placed.close();

	const marked = await page(TEXT, IN_VIEW, { html: '<h1>Shop</h1><div data-flight="top"></div>', site });
	assert.equal(marked.window.document.querySelectorAll("[data-flight]").length, 1);
	marked.close();
});

test("a placement can go after a paragraph of an article, never into something else in it", async () => {
	const site = (number: number) => ({ placements: [{ id: "top", selector: "article", position: `paragraph:${number}`, sizes: [], onlyBanners: false }] });
	/** What is right before and after the ad, or nothing when there is none. */
	const around = async (inner: string, number: number) => {
		const { window, close } = await page(TEXT, IN_VIEW, { html: `<h1>Shop</h1><p>Lead</p><article>${inner}</article><p>Foot</p>`, site: site(number) });
		const slot = window.document.querySelector("[data-flight]");
		const said = slot && [slot.previousElementSibling?.textContent, slot.nextElementSibling?.textContent, slot.parentElement?.localName];
		close();
		return said;
	};
	const plain = "<p>1</p><p>2</p><p>3</p><p>4</p>";
	assert.deepEqual(await around(plain, 3), ["3", "4", "article"]);
	assert.equal(await around(plain, 4), null, "nothing would be left below it");
	assert.equal(await around("<p>1</p>", 1), null);
	// Empty ones, and those in a list, a quote, a table, a form or an aside, aren't the article's own.
	const mixed =
		"<p>1</p><p> </p><ul><li><p>x</p></li></ul><blockquote><p>x</p></blockquote><table><tr><td><p>x</p></td></tr></table><form><p>x</p></form><aside><p>x</p></aside><p>2</p><h2>Next</h2><p>3</p>";
	assert.deepEqual(await around(mixed, 2), ["2", "Next", "article"]);
	// It doesn't come between words and the list or picture they lead to.
	assert.deepEqual(await around("<p>1</p><ul><li>x</li></ul><p>2</p><figure>x</figure><p>3:</p><p>4</p><p>5</p>", 1), ["4", "5", "article"]);
	// Paragraphs in boxes of their own: after the box.
	assert.deepEqual(await around("<div><p>1</p></div><div><p>2</p></div><div><p>3</p></div>", 2), ["2", "3", "article"]);
	assert.equal(await around('<div style="display:flex"><p>1</p><p>2</p><p>3</p></div>', 1), null, "it would become a column");
});

test("an article on a grid gets its ad between paragraphs below each other, in their column, and none between columns", async () => {
	const inner = (second: string) =>
		`<article style="display:grid;grid-template-columns:1fr 600px 1fr"><p style="grid-column:2 / 3" data-box="0 0">1</p><p style="grid-column:2 / 3" data-box="${second}">2</p><p data-box="0 80">3</p></article>`;
	const put = async (second: string) => {
		const { window, close } = await page(TEXT, IN_VIEW, {
			html: inner(second),
			site: { placements: [{ id: "top", selector: "article", position: "paragraph:1", sizes: [], onlyBanners: false }] },
			// Each paragraph is 40 high, at the left and top it names.
			before: `const own = Element.prototype.getBoundingClientRect;
				Element.prototype.getBoundingClientRect = function () {
					if (!this.dataset?.box) return own.call(this);
					const [left, top] = this.dataset.box.split(" ").map(Number);
					return { left, top, right: left + 100, bottom: top + 40, width: 100, height: 40 };
				};`,
		});
		const slot = window.document.querySelector<HTMLElement>("[data-flight]");
		const said = slot && [slot.previousElementSibling?.textContent, slot.style.gridColumn];
		close();
		return said;
	};
	assert.deepEqual(await put("0 40"), ["1", "2 / 3"]);
	assert.equal(await put("100 0"), null, "the next one is beside it");
});

test("an article that grows gets its ad once it is long enough", async () => {
	const { window, close } = await page(TEXT, IN_VIEW, {
		html: "<article><p>1</p></article>",
		site: { placements: [{ id: "top", selector: "article", position: "paragraph:2", sizes: [], onlyBanners: false }] },
	});
	const { document } = window;
	assert.equal(document.querySelector("[data-flight]"), null);
	document.querySelector("article")?.insertAdjacentHTML("beforeend", "<p>2</p><p>3</p>");
	await rest(200);
	assert.equal(document.querySelector("[data-flight]")?.previousElementSibling?.textContent, "2");
	close();
});

test("a page can define a slot, ask again, listen, and take the slot out of use", async () => {
	const { window, asked, warned, close } = await page(TEXT, IN_VIEW, {
		html: '<div id="ad"></div>',
		before: `window.heard = []; window.flight = { cmd: [] };
			flight.cmd.push(() => { throw new Error("One that fails"); });
			flight.cmd.push(() => { flight.setConfig({ load: "manual" }); flight.on("render", (ad) => heard.push(ad.sponsor)); });
			flight.cmd.push(() => flight.defineSlot({ placement: "top", element: "#ad", targeting: { topic: "cooking" } }));
			flight.cmd.push(() => { heard.push(flight.defineSlot({ placement: "nowhere", element: "#ad" })); });
			console.error = () => {};`,
	});
	const { flight, heard } = window as unknown as { flight: { request(some?: string): void; destroySlots(): void }; heard: unknown[] };
	await rest(150);
	assert.deepEqual([asked, [...heard], warned.length], [[], [null], 1]);
	flight.request("#ad");
	await rest(10);
	assert.deepEqual([asked.map((one) => one.placements[0].keys), [...heard]], [[["topic:cooking"]], [null, "Northwind"]]);
	flight.destroySlots();
	const slot = window.document.querySelector("#ad") as HTMLElement;
	assert.deepEqual([slot.dataset.flight, slot.childElementCount], [undefined, 0]);
	close();
});

test("an app that swaps pages in place shows two rivals as often as they were sold", async () => {
	const { db, sponsor, flight, placement } = await setUp();
	await add(db, "sponsors", { categories: "hosting" }, sponsor);
	await add(db, "flights", { voice: 50 }, flight);
	const rival = { sponsored: "Contoso", desc: "Hello.", ctatext: "See it", url: "https://contoso.example/", kind: "paid" };
	await book(db, { ...rival, starts: "2027-01-01", ends: "2027-01-31", share: 1, voice: 50, placements: [placement] }, ACTOR, NOW);
	await db.prepare("UPDATE sponsors SET categories = 'hosting'").run();
	let turn = 0;
	const serve = (sent: Asked) => decide(db, sent, "https://shop.example", NOW, undefined, () => (turn++ % 2 ? 0.75 : 0.25));
	const { window, asked, slot, close } = await page({}, IN_VIEW, { html: '<main><div data-flight="top"></div></main>', serve });
	const shown = [slot];
	for (let change = 1; change < 12; change++) {
		const next = window.document.createElement("main");
		next.innerHTML = '<div data-flight="top"></div>';
		window.document.querySelector("main")?.replaceWith(next);
		shown.push(next.firstElementChild as HTMLElement);
		await rest(150);
	}
	const named = shown.map((one) => one.querySelector("flight-message")?.shadowRoot?.querySelector(".sponsor")?.textContent);
	close();
	assert.deepEqual([named.filter((name) => name === "Northwind").length, named.filter((name) => name === "Contoso").length], [6, 6]);
	assert.ok(
		asked.every((one) => one.shown.length === 0),
		"an ad that left the page is beside nothing",
	);
});

test("a page the server refuses says so in the console, once, and stays without ads", async () => {
	const { window, warned, slot, close } = await page({}, IN_VIEW, { whole: { ok: false } });
	(window as unknown as { flight: { request(): void } }).flight.request();
	await rest(10);
	assert.equal(slot.hidden, true);
	assert.equal(warned.length, 1);
	assert.match(warned[0], /shop\.example/);
	close();
});

test("a preview shows the creative, counts nothing, and leaves the page's address", async () => {
	const { window, asked, counted, told, ad, close } = await page({}, IN_VIEW, {
		url: `https://shop.example/about#flight-preview=1.2.${"a".repeat(64)}`,
		whole: { ok: true, format: "text", fields: WORDS },
	});
	assert.equal(window.location.href, "https://shop.example/about");
	assert.match(ad()?.querySelector(".preview")?.textContent ?? "", /nothing is counted/);
	await rest(1100);
	window.dispatchEvent(new window.Event("pagehide"));
	assert.deepEqual([asked, counted, told], [[], [], ["render"]]);
	close();
});

test("an ad the keyboard is on isn't replaced until it moves on", async () => {
	const { window, asked, slot, ad, close } = await page({ ...TEXT, again: 1 }, IN_VIEW, {
		html: '<div data-flight="top"></div><button>Next</button>',
		whole: { ok: true, again: 1, placements: [TEXT] },
	});
	const first = slot.querySelector("flight-message");
	(ad()?.querySelector(".words a, a") as HTMLElement).focus();
	await rest(2300);
	assert.equal(slot.querySelector("flight-message"), first);
	assert.equal(window.document.activeElement, first);
	assert.equal(asked.length, 1, "it doesn't keep asking");
	(window.document.querySelector("button") as HTMLElement).focus();
	await rest(50);
	assert.equal(asked.length, 2);
	assert.notEqual(slot.querySelector("flight-message"), first);
	assert.equal(window.document.activeElement?.tagName, "BUTTON");
	close();
});

test("when the page itself asks for a new ad, the keyboard keeps its place", async () => {
	const { window, slot, ad, close } = await page(TEXT, IN_VIEW, { html: '<div data-flight="top"></div><button>Next</button>' });
	(ad()?.querySelector("a") as HTMLElement).focus();
	(window as unknown as { flight: { request(): void } }).flight.request();
	await rest(50);
	assert.equal(window.document.activeElement, slot);
	assert.ok(slot.querySelector("flight-message"));
	(window.document.querySelector("button") as HTMLElement).focus();
	assert.equal(slot.hasAttribute("tabindex"), false);
	close();
});

test("a slot keeps its placement's height, and leaves one the page gave it alone", async () => {
	const top = { id: "top", selector: "", position: "", sizes: [], onlyBanners: false };
	const height = async (html: string, more: object, answer: object = TEXT) => {
		const { slot, close } = await page(answer, IN_VIEW, { html, site: { placements: [{ ...top, ...more }] } });
		const found = slot.style.minHeight;
		close();
		return found;
	};
	const [plain, own] = ['<div data-flight="top"></div>', '<div data-flight="top" style="min-height: 90px"></div>'];
	assert.equal(await height(plain, { height: 0 }), "");
	assert.equal(await height(plain, { height: 120 }), "120px");
	assert.equal(await height(own, { height: 120 }), "90px");
	assert.equal(await height(own, { height: 0 }), "90px");
	// A banner's own height is kept only until the answer.
	assert.equal(await height(plain, { height: 0, onlyBanners: true, sizes: ["1x250"] }, { keep: false }), "");
	assert.equal(await height(plain, { height: 60, onlyBanners: true, sizes: ["1x250"] }, { keep: false }), "60px");
});

const HTML = { sponsored: "Northwind", url: "https://northwind.example/?a=1", code: `0/${"a".repeat(32)}`, size: "", alt: "Hosting", img: "" };

/** A page with an HTML ad, and what its frame says. */
async function framedAd(fields: object = HTML) {
	const all = await page({ keep: false, token: "t", format: "html", fields });
	const frame = all.ad()?.querySelector("iframe") as HTMLIFrameElement;
	const say = (data: object, source: unknown = frame.contentWindow) =>
		all.window.dispatchEvent(new all.window.MessageEvent("message", { data: { flight: 1, ...data }, source: source as Window }));
	return { ...all, frame, say };
}

test("an HTML ad runs in a sandboxed frame, and counts once it says it is there", async () => {
	const { window, counted, told, frame, say, close } = await framedAd();
	assert.equal(frame.src, `https://ads.example/v1/html/${HTML.code}#?clickTag=${encodeURIComponent(HTML.url)}`);
	assert.equal(frame.getAttribute("sandbox"), "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation");
	assert.equal(frame.title, "Hosting");
	say({ step: "ready" }, window);
	say({ step: "click" });
	assert.deepEqual(told, [], "only its own frame is heard, and a click only once it shows");
	say({ step: "height", height: 91.2 });
	say({ step: "ready" });
	assert.deepEqual([frame.height, told], ["92", ["render"]]);
	say({ step: "height", height: 99999 });
	assert.equal(frame.height, "1200");
	say({ step: "click" });
	assert.deepEqual(
		[counted.at(-1), told],
		[
			["served", "seen", "click"],
			["render", "click"],
		],
	);
	close();
});

test("an HTML ad's click isn't taken where the reader pressed nothing yet", async () => {
	const { window, told, say, close } = await framedAd();
	const activation = { hasBeenActive: false };
	Object.defineProperty(window.navigator, "userActivation", { value: activation });
	say({ step: "ready" });
	say({ step: "click" });
	assert.deepEqual(told, ["render"]);
	activation.hasBeenActive = true;
	say({ step: "click" });
	assert.deepEqual(told, ["render", "click"]);
	close();
});

test("an HTML ad that doesn't come shows its picture, or closes", async () => {
	for (const img of ["A.png", ""]) {
		const { window, slot, told, ad, frame, close } = await framedAd({ ...HTML, size: "300x250", img });
		assert.deepEqual([frame.width, frame.height], ["300", "250"]);
		frame.dispatchEvent(new window.Event("load"));
		await rest(1600);
		assert.equal(ad()?.querySelector("iframe") ?? null, null);
		assert.equal(slot.hidden, img === "");
		if (img) {
			assert.equal(ad()?.querySelector("a")?.href, HTML.url);
			ad()?.querySelector("img")?.dispatchEvent(new window.Event("load"));
		}
		assert.deepEqual(told, img ? ["render"] : ["empty"]);
		close();
	}
});

test("an HTML ad that leaves for another page is taken down", async () => {
	const { window, slot, frame, say, close } = await framedAd({ ...HTML, img: "A.png" });
	say({ step: "ready" });
	for (let i = 0; i < 2; i++) frame.dispatchEvent(new window.Event("load"));
	await rest(1600);
	assert.deepEqual([slot.hidden, slot.querySelector("flight-message")], [true, null]);
	close();
});

const WHY = smaller(fileURLToPath(new URL("../src/flight/client/why.js", import.meta.url)));

test("where a site lets readers ask, the label is a button that says who the ad is from and sends a report", async () => {
	// Elsewhere it is the words it always was.
	const plain = await page({ keep: false, token: "t", format: "text", fields: WORDS });
	assert.equal(plain.ad()?.querySelector(".label")?.tagName, "SPAN");
	plain.close();

	const { window, ad, close } = await page({ keep: false, token: "t", format: "text", fields: WORDS }, undefined, { site: { why: "Shop <Daily>" } });
	const sent: { url: string; body: { v: number; token: string; reason: string } }[] = [];
	const decide = window.fetch;
	window.fetch = (async (url: string, init: { body: string }) => {
		if (!url.endsWith("/v1/report")) return decide(url, init);
		sent.push({ url, body: JSON.parse(init.body) });
		return {};
	}) as typeof window.fetch;
	const label = ad()?.querySelector(".label") as HTMLButtonElement;
	assert.deepEqual(
		[label.tagName, label.getAttribute("part"), label.textContent, label.getAttribute("aria-expanded")],
		["BUTTON", "label", "Sponsored", "false"],
	);
	assert.equal(window.document.querySelector("script[src]"), null, "nothing more is loaded until it is pressed");

	label.click();
	const loaded = window.document.querySelector('script[src="https://ads.example/v1/why.js"]') as HTMLScriptElement;
	assert.ok(loaded);
	// What a browser does with that script.
	Object.defineProperty(window.document, "currentScript", { get: () => loaded, configurable: true });
	window.eval(WHY);
	loaded.dispatchEvent(new window.Event("load"));
	await rest();
	const panel = ad()?.querySelector(".why") as HTMLElement;
	assert.equal(panel.getAttribute("part"), "why");
	assert.equal(label.getAttribute("aria-expanded"), "true");
	assert.match(panel.textContent ?? "", /^From Northwind, a sponsor of Shop <Daily>\. It was chosen without a profile of you: nothing about you is kept/);
	assert.match(panel.textContent ?? "", /nothing about you is kept, and no cookie is set/);
	assert.equal(panel.querySelector("daily"), null, "a name is written as text");
	assert.doesNotMatch(panel.textContent ?? "", /%|tier|share/i);

	const press = (words: string) => ([...panel.querySelectorAll("button")].find((one) => one.textContent === words) as HTMLButtonElement).click();
	press("Report");
	assert.deepEqual(
		[...panel.querySelectorAll("button")].map((one) => one.textContent),
		["It is misleading", "It is offensive", "It doesn’t work", "It doesn’t belong here", "Close"],
	);
	press("It doesn’t work");
	await rest();
	assert.deepEqual(sent, [{ url: "https://ads.example/v1/report", body: { v: 1, token: "t", reason: "broken" } }]);
	assert.match(panel.querySelector('[role="status"]')?.textContent ?? "", /^Thank you\. Shop <Daily> was told/);
	assert.deepEqual(
		[...panel.querySelectorAll("button")].map((one) => one.textContent),
		["Close"],
		"one report for a showing",
	);
	assert.equal(window.document.cookie, "");
	assert.equal(window.localStorage.length, 0);

	press("Close");
	assert.equal(ad()?.querySelector(".why"), null);
	assert.equal(label.getAttribute("aria-expanded"), "false");
	// Pressed again, it opens without loading anything, and Escape closes it.
	label.click();
	await rest();
	assert.equal(window.document.querySelectorAll("script[src]").length, 1);
	(ad()?.querySelector(".why") as HTMLElement).dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
	assert.equal(ad()?.querySelector(".why"), null);
	close();
});

test("a reader hides a sponsor: the browser remembers it, says so with each question, and forgets it when asked", async () => {
	const answer = { keep: false, token: "t", format: "text", fields: WORDS, sponsor: "0123456789abcdef" };
	const { window, asked, ad, close } = await page(answer, undefined, { site: { why: "Shop" } });
	assert.equal("hidden" in asked[0], false, "nothing is said while nothing is hidden");
	const open = async () => {
		(ad()?.querySelector(".label") as HTMLButtonElement).click();
		const loaded = window.document.querySelector("script[src]") as HTMLScriptElement;
		if (!("open" in loaded)) {
			Object.defineProperty(window.document, "currentScript", { get: () => loaded, configurable: true });
			window.eval(WHY);
			loaded.dispatchEvent(new window.Event("load"));
		}
		await rest();
		return ad()?.querySelector(".why") as HTMLElement;
	};
	const words = (panel: HTMLElement) => [...panel.querySelectorAll("button")].map((one) => one.textContent);
	const press = (panel: HTMLElement, text: string) =>
		([...panel.querySelectorAll("button")].find((one) => one.textContent === text) as HTMLButtonElement).click();

	let panel = await open();
	assert.deepEqual(words(panel), ["Report", "Hide Northwind", "Close"]);
	press(panel, "Hide Northwind");
	assert.match(panel.querySelector('[role="status"]')?.textContent ?? "", /You won’t see Northwind on Shop in this browser\. Only your browser remembers that/);
	assert.deepEqual(words(panel), ["Undo", "Close"]);
	// They may leave now, by a link or the back button. The ad stays until the panel closes.
	const kept = () => JSON.parse(window.localStorage.getItem("flight:hidden") ?? "[]");
	assert.deepEqual(kept(), [{ code: "0123456789abcdef", name: "Northwind" }]);
	assert.equal(asked.length, 1);
	// Undone, nothing is kept.
	press(panel, "Undo");
	press(panel, "Close");
	assert.equal(window.localStorage.length, 0);
	assert.equal(asked.length, 1);

	panel = await open();
	press(panel, "Hide Northwind");
	press(panel, "Close");
	await rest(50);
	assert.deepEqual(JSON.parse(window.localStorage.getItem("flight:hidden") ?? ""), [{ code: "0123456789abcdef", name: "Northwind" }]);
	assert.deepEqual(asked.at(-1)?.hidden, ["0123456789abcdef"], "its place is asked about again, with what is hidden");
	assert.equal(asked.length, 2);
	assert.deepEqual([...window.flight.hidden()], ["Northwind"]);
	assert.equal(window.document.cookie, "");
	close();

	// On another page of the website the browser still knows, and another sponsor's ad offers to show them again.
	const next = await page({ ...answer, sponsor: "f".repeat(16), fields: { ...WORDS, sponsored: "Contoso" } }, undefined, {
		site: { why: "Shop" },
		before: 'localStorage.setItem("flight:hidden", JSON.stringify([{ code: "0123456789abcdef", name: "Northwind" }, { code: 5 }, "x"]))',
	});
	assert.deepEqual(next.asked[0].hidden, ["0123456789abcdef"]);
	(next.ad()?.querySelector(".label") as HTMLButtonElement).click();
	const loaded = next.window.document.querySelector("script[src]") as HTMLScriptElement;
	Object.defineProperty(next.window.document, "currentScript", { get: () => loaded, configurable: true });
	next.window.eval(WHY);
	loaded.dispatchEvent(new next.window.Event("load"));
	await rest();
	panel = next.ad()?.querySelector(".why") as HTMLElement;
	assert.deepEqual(words(panel), ["Report", "Hide Contoso", "Show Northwind again", "Close"]);
	press(panel, "Show Northwind again");
	assert.equal(next.window.localStorage.length, 0);
	assert.deepEqual([...next.window.flight.hidden()], []);
	assert.deepEqual(words(panel), ["Report", "Hide Contoso", "Close"]);
	next.close();

	// A site that didn't turn it on never reads what the browser keeps.
	const off = await page(answer, undefined, {
		before: 'localStorage.setItem("flight:hidden", JSON.stringify([{ code: "0123456789abcdef", name: "Northwind" }]))',
	});
	assert.equal("hidden" in off.asked[0], false);
	off.close();
});

test("a preview's label isn't pressed: there is no showing to report", async () => {
	const { ad, close } = await page({}, IN_VIEW, {
		site: { why: "Shop" },
		url: `https://shop.example/about#flight-preview=1.2.${"a".repeat(64)}`,
		whole: { ok: true, format: "text", fields: WORDS },
	});
	assert.equal(ad()?.querySelector(".label")?.tagName, "SPAN");
	close();
});

test("a thank-you is drawn as names under its own words, and nothing about it is counted", async () => {
	const fields = {
		words: "Thanks to our sponsors",
		sponsors: [
			{ name: "<b>Northwind</b>", url: "https://northwind.example/" },
			{ name: "Contoso", url: "" },
		],
	};
	const { window, counted, told, close } = await page({ keep: false, token: "t", format: "thanks", fields }, undefined, { site: { why: "Shop" } });
	const root = window.document.querySelector("flight-message")?.shadowRoot as ShadowRoot;
	assert.equal(root.querySelector(".label")?.tagName, "SPAN", "there is no ad to ask about");
	assert.equal(root.querySelector(".label")?.textContent, "Thanks to our sponsors");
	assert.equal(root.querySelector(".names")?.textContent, "<b>Northwind</b> · Contoso");
	const [link, ...others] = root.querySelectorAll("a");
	assert.deepEqual([link.href, link.rel, others.length], ["https://northwind.example/", "sponsored nofollow noopener", 0]);
	link.click();
	await rest(1100);
	assert.deepEqual(counted, []);
	assert.ok(told.includes("render"));
	close();
});

/** A consent tool as a page has one: it answers whoever listens, now and with each change. */
const TOOL = (name: string, first: object) =>
	`(() => { const all = []; let said = ${JSON.stringify(first)}; window.${name} = (...given) => { const hear = given.find((one) => typeof one === "function"); all.push(hear); hear(said, true); }; window.say = (next) => { said = next; for (const one of all) one(said, true); }; })();`;
const tcf = (companies: number[], purposes = [1, 2], eventStatus = "tcloaded") => ({
	...{ gdprApplies: true, eventStatus, tcString: "CPx.YAA" },
	purpose: { consents: Object.fromEntries(purposes.map((one) => [one, true])) },
	vendor: { consents: Object.fromEntries(companies.map((one) => [one, true])) },
});
const gpp = (more: object) => ({ pingData: { signalStatus: "ready", gppString: "DBAB~x", ...more } });
const NONE = { keep: false };

test("the script says whom the reader lets in, only where the site's ads ask", async () => {
	const said = async (before: string, site: object = { consent: [755, 12] }) => {
		const one = await page(NONE, undefined, { before, site });
		one.close();
		return (one.asked[0] as unknown as { consent?: unknown }).consent;
	};
	assert.equal(await said(TOOL("__tcfapi", tcf([755])), {}), undefined);
	assert.equal(await said(""), "none");
	assert.deepEqual(await said(TOOL("__tcfapi", tcf([755, 99]))), [755]);
	assert.equal(await said(TOOL("__tcfapi", tcf([99]))), "no");
	assert.equal(await said(TOOL("__tcfapi", tcf([755], [2]))), "no", "storing on the device was refused");
	assert.equal(await said(TOOL("__tcfapi", tcf([755], [1, 2], "cmpuishown"))), "no", "they haven't answered");
	assert.equal(await said(TOOL("__tcfapi", { eventStatus: "tcloaded" })), "no", "the tool doesn't know yet whether it applies");
	assert.equal(await said(TOOL("__tcfapi", { gdprApplies: false, eventStatus: "tcloaded" })), "any");
	// GPP writes lists as numbers or as a yes or no for each in turn.
	const europe = { PurposeConsents: [1, 2, 3], VendorConsents: [755] };
	assert.deepEqual(await said(TOOL("__gpp", gpp({ applicableSections: [2], parsedSections: { tcfeuv2: [europe] } }))), [755]);
	const turns = { PurposeConsents: [true, true], VendorConsents: Array.from({ length: 12 }, (_, at) => at === 11) };
	assert.deepEqual(await said(TOOL("__gpp", gpp({ applicableSections: [2], parsedSections: { tcfeuv2: [turns] } }))), [12]);
	assert.equal(await said(TOOL("__gpp", gpp({ signalStatus: "not ready", applicableSections: [-1] }))), "no");
	assert.equal(await said(TOOL("__gpp", gpp({ applicableSections: [-1] }))), "any");
	assert.equal(await said(TOOL("__gpp", gpp({ applicableSections: [7], parsedSections: { usnat: [{ SaleOptOut: 2 }, { Gpc: false }] } }))), "any");
	assert.equal(await said(TOOL("__gpp", gpp({ applicableSections: [7], parsedSections: { usnat: [{ SaleOptOut: 1 }] } }))), "no");
	// With two tools, both have to allow it.
	assert.equal(await said(TOOL("__tcfapi", tcf([755])) + TOOL("__gpp", gpp({ applicableSections: [], parsedSections: {} }))), "no");
	assert.deepEqual(await said(TOOL("__tcfapi", tcf([755])) + TOOL("__gpp", gpp({ applicableSections: [-1] }))), [755]);
	// The page's own word goes first, and the browser's before everything.
	const tells = (yes: boolean) => `window.flight = { cmd: [() => flight.setConfig({ consent: ${yes} })] };`;
	assert.equal(await said(tells(true)), "any");
	assert.equal(await said(tells(false) + TOOL("__tcfapi", tcf([755]))), "no");
	assert.equal(await said(`${tells(true)} Object.defineProperty(navigator, "globalPrivacyControl", { value: true });`), "no");
});

test("a tag gets the consent tools' own words in its frame's address, after the part that is sent", async () => {
	const answer = {
		keep: false,
		token: "t",
		format: "html",
		fields: { sponsored: "N", url: "https://n.example/", code: "abc", size: "300x250", img: "", alt: "" },
	};
	const both = TOOL("__tcfapi", tcf([755])) + TOOL("__gpp", gpp({ applicableSections: [2, 6], parsedSections: {} }));
	const with_ = await page(answer, undefined, { before: both });
	const [, sent, kept] = /^([^#]*)#(.*)$/.exec(with_.ad()?.querySelector("iframe")?.src ?? "") ?? [];
	with_.close();
	assert.equal(sent, "https://ads.example/v1/html/abc");
	assert.equal(kept, "?clickTag=https%3A%2F%2Fn.example%2F&gdpr=1&gdpr_consent=CPx.YAA&gpp=DBAB~x&gpp_sid=2%2C6");
	assert.ok(!JSON.stringify(with_.asked).includes("CPx"), "no question holds it");
	const without = await page(answer);
	assert.ok(without.ad()?.querySelector("iframe")?.src.endsWith("#?clickTag=https%3A%2F%2Fn.example%2F"));
	without.close();
});

test("a reader who takes a yes back gets another ad in place of one with code of its own", async () => {
	const answer = {
		keep: false,
		token: "t",
		format: "html",
		fields: { sponsored: "N", url: "https://n.example/", code: "abc", size: "300x250", img: "", alt: "" },
	};
	const one = await page(answer, undefined, { before: TOOL("__tcfapi", tcf([755])), site: { consent: [755] } });
	assert.equal(one.asked.length, 1);
	one.window.eval(`say(${JSON.stringify(tcf([755], [1, 2], "cmpuishown"))})`);
	await rest(50);
	assert.equal(one.asked.length, 1, "opening the tool again says nothing yet");
	one.window.eval(`say(${JSON.stringify(tcf([], [], "useractioncomplete"))})`);
	await rest(80);
	assert.equal(one.asked.length, 2);
	assert.equal((one.asked[1] as unknown as { consent: string }).consent, "no");
	one.close();
});

test("a site that waits asks for nothing before a yes, and at once after it", async () => {
	const text = { keep: false, token: "t", format: "text", fields: { sponsored: "N", desc: "D", ctatext: "C", url: "https://n.example/" } };
	const site = { wait: true };
	const silent = await page(text, undefined, { site });
	assert.equal(silent.asked.length, 0, "a page without a tool never asks");
	silent.window.eval("flight.setConfig({ consent: true })");
	await rest(50);
	assert.equal(silent.asked.length, 1);
	silent.close();
	const tool = await page(text, undefined, { site, before: TOOL("__tcfapi", tcf([], [], "cmpuishown")) });
	assert.equal(tool.asked.length, 0);
	tool.window.eval(`say(${JSON.stringify(tcf([], [1, 2], "useractioncomplete"))})`);
	await rest(50);
	assert.equal(tool.asked.length, 1, "a text ad needs no company");
	assert.ok(tool.told.includes("render"));
	tool.close();
});

test("an ad's picture for dark pages shows where the page behind it is dark, whatever the reader's device says", async () => {
	const fields = { ...WORDS, title: "Hosting", img: "A.png", dark: "B.png", alt: "A server", icon: "" };
	const shown = async (style: string, format = "image") => {
		const its = await page({ keep: false, token: "t", format, fields: format === "banner" ? { ...BANNER, dark: "B.png" } : fields }, undefined, {
			html: `<html><body><main style="${style}"><div data-flight="top"></div></main></body></html>`,
		});
		return { ...its, src: () => its.ad()?.querySelector("img")?.getAttribute("src")?.slice(-5) };
	};
	for (const [style, name] of [
		["background-color: rgb(20, 20, 30)", "B.png"],
		["background-color: rgb(250, 250, 240)", "A.png"],
		["background-color: rgba(0, 0, 0, 0.2)", "A.png"],
		["", "A.png"],
	]) {
		const one = await shown(style);
		assert.equal(one.src(), name, style);
		one.close();
	}

	// The page turns dark while the ad is there.
	const one = await shown("", "banner");
	assert.equal(one.src(), "A.png");
	one.window.document.body.style.backgroundColor = "rgb(0, 0, 0)";
	await rest(250);
	assert.equal(one.src(), "B.png");
	// The dark one can't be loaded: the first one shows, and only without that the slot closes.
	one.ad()?.querySelector("img")?.dispatchEvent(new one.window.Event("error"));
	assert.equal(one.src(), "A.png");
	assert.equal(one.slot.hidden, false);
	one.ad()?.querySelector("img")?.dispatchEvent(new one.window.Event("error"));
	assert.equal(one.slot.hidden, true);
	one.close();
});

test("the page's words, language and kind of visit are found in the browser, and only what a flight needs is sent", async () => {
	const words = [finder("word:sourdough"), finder("word:café"), finder("word:rye-bread"), finder("word:pizza")];
	const html = `<title>Our Cafe</title><html lang="nl-BE"><nav>Pizza pizza</nav><main>Sourdough at home. A sourdough starter. One rye bread.<div data-flight="top"></div></main>`;
	const answer = { keep: false, token: "t", format: "text", fields: WORDS };
	const { asked, close } = await page(answer, undefined, { html, site: { words, visit: { language: true, source: CAME_FROM, less: true } } });
	assert.deepEqual(asked[0].placements[0].keys, ["word:sourdough", "word:café"], "a word in the title, or twice in the text");
	assert.deepEqual(asked[0].visit, { language: "nl", source: "direct", less: false });
	assert.equal(/starter|pizza/i.test(JSON.stringify(asked)), false, "what the page says isn't sent");
	close();

	const came = async (referrer: string) => {
		const { asked: sent, close: end } = await page(answer, undefined, { referrer, site: { visit: { source: CAME_FROM } } });
		end();
		assert.equal(JSON.stringify(sent).includes("secret"), false, "the address they came from isn't sent");
		return sent[0].visit;
	};
	assert.deepEqual(
		[
			await came("https://www.google.com/search?q=secret"),
			await came("https://t.co/secret"),
			await came("https://www.shop.example/secret"),
			await came("https://news.example/secret"),
		],
		[{ source: "search" }, { source: "social" }, { source: "site" }, { source: "link" }],
	);
	const plain = await page(answer);
	assert.equal("visit" in plain.asked[0], false);
	plain.close();
});

const TWO = '<div data-flight="top"></div><div data-flight="low"></div>';
const TWO_PLACES = { placements: ["top", "low"].map((id) => ({ id, selector: "", position: "", sizes: ["300x250"], onlyBanners: false })) };
const each = (answers: Record<string, object>) => async (sent: Asked) => ({ ok: true, again: 300, placements: sent.placements.map(({ id }) => answers[id]) });
const text = (token: string, fields: object = {}) => ({ keep: false, token, format: "text", fields: { ...WORDS, ...fields } });

test("an ad that can't be drawn closes its own slot, and the others go on", async () => {
	const { window, slot, told, close } = await page({}, undefined, {
		html: TWO,
		site: TWO_PLACES,
		before: "window.console.error = (error) => window.failed.push(error); window.failed = [];",
		// A link that is no text makes drawing it throw, as any mistake of ours would.
		serve: each({ top: { keep: false, token: "a", format: "image", fields: { ...WORDS, img: null } }, low: text("b") }),
	});
	const { failed } = window as unknown as { failed: unknown[] };
	assert.equal(slot.hidden, true);
	assert.ok(window.document.querySelector('[data-flight="low"] flight-message'));
	assert.deepEqual([failed.length > 0, told], [true, ["empty", "render"]]);
	(window as unknown as { flight: { request: () => void } }).flight.request();
	await rest(50);
	assert.equal(told.length, 4, "it still asks");
	close();
});

test("a script that never comes closes the slots that need it, and the others are asked for again", async () => {
	const { window, asked, told, close } = await page({}, undefined, {
		html: TWO,
		site: TWO_PLACES,
		serve: each({ top: { keep: false, token: "a", format: "cards", fields: { ...WORDS, title: "One", cards: [] } }, low: text("b") }),
	});
	assert.deepEqual(told, []);
	await rest(3100);
	assert.deepEqual(told, ["empty", "render"]);
	(window as unknown as { flight: { request: (one: string) => void } }).flight.request('[data-flight="low"]');
	await rest(50);
	assert.equal(asked.length, 3);
	close();
});

test("a countdown is filled in wherever the ad's words have it", async () => {
	const { ad, close } = await page(text("t", { ctatext: "Ends {countdown}", countdown: { days: 1, seconds: 3600 }, after: "Over" }));
	assert.equal(ad()?.querySelector("a")?.textContent, "Ends tomorrow");
	close();
});

test("an answer for a slot that left the page draws and counts nothing", async () => {
	let left = () => {};
	const { counted, told, slot, close } = await page(text("t"), undefined, {
		serve: async () => {
			left();
			return null;
		},
		before: "window.leave = () => document.querySelector('[data-flight]').remove();",
	}).then((one) => {
		left = () => one.slot.remove();
		(one.window as unknown as { flight: { request: () => void } }).flight.request();
		one.counted.length = 0;
		one.told.length = 0;
		return one;
	});
	await rest(1200);
	assert.deepEqual([slot.querySelector("flight-message"), counted.flat().includes("seen"), told.includes("render")], [null, false, false]);
	close();
});

test("a listed word that comes and goes asks once at an address", async () => {
	const site = { words: [finder("word:rye"), finder("word:oats")] };
	const { window, asked, slot, close } = await page(text("t"), undefined, { site, html: '<main><p></p><div data-flight="top"></div></main>' });
	const line = window.document.querySelector("p") as HTMLElement;
	const says = async (words: string) => {
		line.textContent = words;
		await rest(150);
	};
	for (const words of ["Rye. Rye.", "", "Rye. Rye.", "", "Rye. Rye."]) await says(words);
	assert.deepEqual(
		asked.map((one) => one.placements[0].keys),
		[[], ["word:rye"]],
	);
	await says("Oats. Oats.");
	assert.equal(asked.length, 3, "a word that is new asks again");
	window.history.pushState(null, "", "/next");
	await says("Rye. Rye.");
	assert.equal(asked.length, 4, "another page is new");
	assert.equal(slot.hidden, false);
	close();
});

test("with manual loading, what changed while the answer came is asked about again", async () => {
	let change = () => {};
	const { window, asked, told, close } = await page(text("t"), undefined, {
		before: "window.flight = { cmd: [() => flight.setConfig({ load: 'manual' })] };",
		serve: async () => {
			change();
			return null;
		},
	});
	const { flight } = window as unknown as { flight: { request: () => void; setConfig: (config: object) => void } };
	change = () => {
		change = () => {};
		flight.setConfig({ targeting: { level: "new" } });
	};
	flight.request();
	await rest(200);
	assert.deepEqual(
		asked.map((one) => one.placements[0].keys),
		[[], ["level:new"]],
	);
	assert.deepEqual(told, ["render"]);
	close();
});

test("a first answer that says no takes the ads with code of their own away", async () => {
	const html = { keep: false, token: "t", format: "html", fields: { code: "a", alt: "Ad", url: "https://example.com/", size: "300x250" } };
	const { window, asked, close } = await page(html, undefined, { site: { consent: [1] } });
	assert.equal(asked.length, 1);
	(window as unknown as { flight: { setConfig: (config: object) => void } }).flight.setConfig({ consent: false });
	await rest(50);
	assert.equal(asked.length, 2);
	assert.equal((asked[1] as unknown as { consent: string }).consent, "no");
	close();
});

test("no script or request tells the server the page's address", () => {
	const read = (name: string) => readFileSync(new URL(`../src/flight/client/${name}.js`, import.meta.url), "utf8");
	for (const name of ["flight", "why", "pick", "draft", "places", "kinds"]) {
		const code = read(name);
		const [asks, silent] = [/\bfetch\(|createElement\("script"\)/g, /referrerPolicy(?::| =) "no-referrer"/g].map((one) => (code.match(one) ?? []).length);
		assert.ok(silent >= asks, name);
	}
});

test("a page's words and tags are read once for all its slots, and again when they change", async () => {
	const many = 12;
	const { window, asked, close } = await page(TEXT, IN_VIEW, {
		html: `<title>Bread</title><main><p>All about bread.</p>${'<div data-flight="top"></div>'.repeat(many)}</main>`,
		before: `window.flight = { cmd: [() => flight.setConfig({ load: "now" })] }; window.reads = 0; const real = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
			Object.defineProperty(Node.prototype, "textContent", { ...real, get() { if (this.localName === "main") window.reads++; return real.get.call(this); } });`,
		site: {
			words: [
				["word:bread", "bread"],
				["word:cheese", "cheese"],
			],
		},
	});
	const reads = () => (window as unknown as { reads: number }).reads;
	assert.ok(asked[0].placements.length === many && asked[0].placements.every((each) => each.keys.includes("word:bread")));
	assert.ok(reads() < many, `${reads()} reads for ${many} slots`);
	(window.document.querySelector("main p") as HTMLElement).textContent = "Bread and cheese, and more cheese.";
	window.eval("flight.request()");
	await rest(50);
	assert.ok(
		asked.at(-1)?.placements.every((each) => each.keys.includes("word:cheese")),
		"what the page says now is read",
	);
	close();
});

test("a browser that a program runs says so with each question and each count, and no other does", async () => {
	for (const runs of [true, false]) {
		const bodies: { automated?: boolean }[] = [];
		const { asked, window, close } = await page(TEXT, IN_VIEW, {
			before: `window.sent = []; Object.defineProperty(navigator, "webdriver", { value: ${runs} });
				const plain = window.fetch; window.fetch = (url, init) => { window.sent.push(init.body); return plain(url, init); };`,
		});
		window.dispatchEvent(new window.Event("pagehide"));
		bodies.push(...(window as unknown as { sent: string[] }).sent.map((one) => JSON.parse(one)));
		assert.equal(asked.length, 1);
		assert.ok(bodies.length > 1, "the question, and what was counted");
		for (const body of bodies) assert.equal(body.automated, runs || undefined);
		close();
	}
});
