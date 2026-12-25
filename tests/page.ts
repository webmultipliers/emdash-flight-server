/** A website's page in memory that gets one ad of a kind kinds.js draws, for the tests of those kinds. */

import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";

const read = (name: string) => smaller(fileURLToPath(new URL(`../src/flight/client/${name}.js`, import.meta.url)));

export const rest = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** What was sent to the server: where, and what. */
export interface Sent {
	to: string;
	body: Record<string, unknown> & { events?: string[]; act?: string };
}

/**
 * Open a page whose one slot gets an ad.
 *
 * @param format The kind of ad.
 * @param fields What the server says about it.
 * @param more The token, which a preview has none of, what the browser says to a question about media, what the server answers elsewhere, and what else to change in the browser first.
 */
export async function shownOn(
	format: string,
	fields: object,
	{
		token = "t",
		media = {},
		site = {},
		serve = {},
		prepare,
	}: {
		token?: string;
		media?: Record<string, boolean>;
		site?: object;
		serve?: Record<string, object>;
		prepare?: (window: Window & typeof globalThis) => void;
	} = {},
) {
	const { window } = new JSDOM('<p>Words</p><div data-flight="top"></div>', { url: "https://shop.example/", runScripts: "outside-only" });
	const { document } = window;
	const sent: Sent[] = [];
	/** What waits until it is in view, and what happens then. */
	const near = new Map<Element, () => void>();
	Object.assign(window, {
		IntersectionObserver: class {
			tell: (entries: object[]) => void;
			root: Element | undefined;
			constructor(tell: (entries: object[]) => void, options: { root?: Element } = {}) {
				this.tell = tell;
				this.root = options.root;
			}
			observe(target: Element) {
				const box = { width: 300, height: 100 };
				const seen = () => this.tell([{ target, isIntersecting: true, intersectionRect: box, boundingClientRect: box }]);
				if (this.root) near.set(target, seen);
				else setTimeout(seen);
			}
			unobserve() {}
			disconnect() {}
		},
		ResizeObserver: class {
			observe() {}
			disconnect() {}
		},
		matchMedia: (query: string) => ({ matches: media[query] ?? false, addEventListener() {} }),
		fetch: async (url: string, { body }: { body: string }) => {
			const to = new URL(url).pathname;
			if (to !== "/v1/decide") sent.push({ to, body: JSON.parse(body) });
			return { json: async () => serve[to] ?? { ok: true, again: 300, placements: [{ token, format, fields }] } };
		},
	});
	prepare?.(window as unknown as Window & typeof globalThis);
	Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
	const placements = [{ id: "top", selector: "", position: "", sizes: [], onlyBanners: false }];
	const config = { server: "https://ads.example", site: "shop", label: "Sponsored", pages: [], placements, ...site };
	window.eval(read("flight").replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest();
	const script = document.querySelector('script[src="https://ads.example/v1/kinds.js"]') as HTMLScriptElement;
	assert.ok(script, "what draws it is loaded once there is one");
	assert.equal(document.querySelector("flight-message"), null);
	Object.defineProperty(document, "currentScript", { get: () => script, configurable: true });
	window.eval(read("kinds"));
	script.dispatchEvent(new window.Event("load"));
	await rest();
	const slot = document.querySelector("[data-flight]") as HTMLElement;
	const root = () => document.querySelector("flight-message")?.shadowRoot as ShadowRoot;
	return { window, document, slot, root, sent, near, close: () => window.close() };
}

/** What a page asks about its ads, with some settings of its site. */
interface Question {
	placements: { id: string; keys: string[] }[];
}
export async function onPage(html: string, site: object, before = "", serve: (sent: Question) => Promise<object | null> = async () => null) {
	const { window } = new JSDOM(html, { url: "https://shop.example/", runScripts: "outside-only" });
	const asked: Question[] = [];
	Object.assign(window, {
		IntersectionObserver: class {
			tell: (entries: object[]) => void;
			constructor(tell: (entries: object[]) => void) {
				this.tell = tell;
			}
			observe(target: Element) {
				const box = { width: 300, height: 100 };
				setTimeout(() => this.tell([{ target, isIntersecting: true, intersectionRect: box, boundingClientRect: box }]));
			}
			unobserve() {}
			disconnect() {}
		},
		matchMedia: () => ({ matches: false, addEventListener() {} }),
		fetch: async (url: string, { body }: { body: string }) => {
			const sent = JSON.parse(body);
			if (url.endsWith("/v1/decide")) asked.push(sent);
			const answer = await serve(sent);
			return { json: async () => answer ?? { ok: true, again: 300, placements: sent.placements?.map(() => ({ keep: false })) } };
		},
	});
	Object.defineProperty(window.document, "visibilityState", { value: "visible", configurable: true });
	if (before) window.eval(before);
	const placements = [{ id: "top", selector: "", position: "", sizes: [], onlyBanners: false }];
	const config = { server: "https://ads.example", site: "shop", label: "Sponsored", pages: [], placements, ...site };
	window.eval(read("flight").replace("__FLIGHT_CONFIG__", () => JSON.stringify(config)));
	await rest(50);
	return { asked, window, close: () => window.close() };
}
