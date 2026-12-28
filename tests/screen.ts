/**
 * The admin as a browser draws it: a window in memory with Flight's own pages of
 * React in it, which ask a real server of Flight. Import this before anything of
 * src/admin that draws.
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";

import { JSDOM } from "jsdom";
import type { ComponentType } from "react";
import { transformWithOxc } from "vite";

const ADMIN = new URL("../src/admin/", import.meta.url);

/** Node runs TypeScript but not the tags in it, so those are made into calls first. */
const made = new Map(
	await Promise.all(
		readdirSync(ADMIN)
			.filter((name) => name.endsWith(".tsx"))
			.map(async (name) => {
				const { href, pathname } = new URL(name, ADMIN);
				const { code } = await transformWithOxc(readFileSync(new URL(href), "utf8"), pathname, { jsx: { runtime: "automatic" }, sourcemap: false });
				return [href, code] as const;
			}),
	),
);
registerHooks({
	load(url, context, next) {
		const source = made.get(url);
		if (source !== undefined) return { format: "module", source, shortCircuit: true };
		return url.endsWith(".css") ? { format: "module", source: "", shortCircuit: true } : next(url, context);
	},
});

const { window } = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://ads.example/_emdash/admin", pretendToBeVisual: true });
/** What jsdom has no layout for. */
Object.assign(window, {
	ResizeObserver: class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
	IntersectionObserver: class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
	matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
	scrollTo() {},
	PointerEvent: class extends window.MouseEvent {
		pointerId: number;
		pointerType: string;
		constructor(type: string, given: PointerEventInit = {}) {
			super(type, given);
			this.pointerId = given.pointerId ?? 1;
			this.pointerType = given.pointerType ?? "mouse";
		}
	},
});
Object.assign(window.Element.prototype, {
	scrollIntoView() {},
	scrollTo() {},
	setPointerCapture() {},
	releasePointerCapture() {},
	hasPointerCapture: () => false,
	getAnimations: () => [],
});
// Everything a browser has and Node hasn't, so that what draws finds it.
for (const name of Object.getOwnPropertyNames(window))
	if (!(name in globalThis)) Object.defineProperty(globalThis, name, { get: () => (window as unknown as Record<string, unknown>)[name], configurable: true });
for (const name of [
	"window",
	"document",
	"navigator",
	"location",
	"history",
	"localStorage",
	"Event",
	"MouseEvent",
	"CustomEvent",
	"KeyboardEvent",
	"AbortController",
	"AbortSignal",
])
	Object.defineProperty(globalThis, name, {
		value: name === "window" ? window : (window as unknown as Record<string, unknown>)[name],
		configurable: true,
		writable: true,
	});
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
export { window };

const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { Toasty } = await import("@cloudflare/kumo");

/** What React or a part of the screen complains about, such as two rows with one key. Flight's own log and Node's aren't about the screen. */
const complaints: string[] = [];
console.error = (...said: unknown[]) => {
	const words = said.map(String).join(" ");
	if (!/^\[flight\]|^\(node:/.test(words)) complaints.push(words);
};

/** Do something, and wait until nothing more is drawn after it. */
export async function done(what: () => unknown = () => {}, ms = 20): Promise<void> {
	await act(async () => {
		await what();
		await new Promise((rest) => setTimeout(rest, ms));
	});
}

/** Wait until something is so, and say what wasn't when it takes too long. */
export async function until(isSo: () => unknown, what: string): Promise<void> {
	for (let tries = 0; tries < 250; tries++) {
		if (isSo()) return;
		await done();
	}
	assert.fail(`${what} never came: ${document.body.textContent?.slice(0, 600)}`);
}

/** Draw something of the admin in the window. */
export async function draw<Props extends object>(what: ComponentType<Props>, props: Props) {
	const box = document.body.appendChild(document.createElement("div"));
	const root = createRoot(box);
	const show = (its: Props) => done(() => root.render(createElement(Toasty, null, createElement(what, its))));
	await show(props);
	return {
		box,
		/** The same with something else in it. */
		show,
		close: async () => {
			await done(() => root.unmount());
			box.remove();
			assert.deepEqual(complaints.splice(0), []);
		},
	};
}

/** An element, or all of the screen. Cloudflare's types know another thing by the name of Element, so it is only what is asked of it. */
type Within = Pick<ParentNode, "querySelectorAll">;

/** What is on the screen, menus and questions over it included, by what someone reads on it or is told it is. */
export function find<Kind extends HTMLElement = HTMLElement>(which: string, words = "", within: Within = document): Kind {
	const all = [...within.querySelectorAll<Kind>(which)].filter((one) => !one.closest("[hidden]"));
	const by = (one: Kind) =>
		one
			.getAttribute("aria-labelledby")
			?.split(" ")
			.map((id) => document.getElementById(id)?.textContent)
			.join(" ");
	const named = (one: Kind) => (one.getAttribute("aria-label") ?? by(one) ?? one.textContent ?? "").trim();
	const its = all.find((one) => named(one) === words) ?? all.find((one) => named(one).startsWith(words));
	assert.ok(its, `no ${which} is called “${words}”, but ${all.map(named).join(" | ").slice(0, 800)}`);
	return its;
}
export const has = (which: string, words = "", within: Within = document): boolean => {
	try {
		return Boolean(find(which, words, within));
	} catch {
		return false;
	}
};
/** The same once it is there: a menu or a question comes a moment after it was asked for, and later on a busy computer. */
export async function shown<Kind extends HTMLElement = HTMLElement>(which: string, words = "", within: Within = document): Promise<Kind> {
	await until(() => has(which, words, within), `${which} “${words}”`);
	return find<Kind>(which, words, within);
}
/** The input under a name. */
export function field(label: string, within: Within = document): HTMLInputElement {
	const its = [...within.querySelectorAll<HTMLLabelElement>("label")].find((one) => one.textContent?.trim() === label && !one.closest("[hidden]"));
	const input = its && (its.control ?? its.querySelector("input") ?? document.getElementById(its.htmlFor));
	assert.ok(input, `no field is called “${label}”, but ${[...within.querySelectorAll("label")].map((one) => one.textContent).join(" | ")}`);
	return input as HTMLInputElement;
}

export const press = (what: HTMLElement) =>
	done(() => {
		const at = { bubbles: true, cancelable: true, button: 0 };
		what.dispatchEvent(new PointerEvent("pointerdown", at));
		what.dispatchEvent(new MouseEvent("mousedown", at));
		what.focus();
		what.dispatchEvent(new PointerEvent("pointerup", at));
		what.dispatchEvent(new MouseEvent("mouseup", at));
		what.click();
	});
export const type = (into: HTMLInputElement | HTMLTextAreaElement, words: string) =>
	done(() => {
		const kind = into instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement : window.HTMLInputElement;
		Object.getOwnPropertyDescriptor(kind.prototype, "value")?.set?.call(into, words);
		into.dispatchEvent(new Event("input", { bubbles: true }));
	});
export const key = (on: HTMLElement, name: string) =>
	done(() => on.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));
