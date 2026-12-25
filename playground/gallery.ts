/** Every kind of ad side by side, and the places they can go. Each is drawn by the script that websites load, and what a newsletter can carry of one by the server's own code. */

import { mailHtml } from "../src/flight/block.ts";
import { asRead } from "../src/flight/days.ts";
import { drawing } from "./drawings.ts";
import { type Kind, kindsOn, PLACES } from "./kinds.ts";
import { website } from "./website.ts";

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
	const element = document.createElement(tag);
	element.replaceChildren(...(text ? [text] : []), ...inside);
	return element;
}

/** A frame, and what is said under it. */
function framed(title: string, says: string, sandbox: string): { frame: HTMLIFrameElement; figure: HTMLElement } {
	const frame = make("iframe");
	frame.title = title;
	frame.setAttribute("sandbox", sandbox);
	return { frame, figure: make("figure", "", frame, make("figcaption", says)) };
}

/** As high as what is in it, which changes as a picture arrives or an answer is pressed. */
function fit(frame: HTMLIFrameElement): void {
	const { body } = frame.contentDocument as Document;
	new ResizeObserver(() => {
		frame.style.height = `${Math.ceil(body.getBoundingClientRect().height) + 2}px`;
	}).observe(body);
}

const today = new Date().toISOString().slice(0, 10);
const kinds = kindsOn(today);
/** What draws each frame again when the light changes. */
const draws: ((dark: boolean) => void)[] = [];
const isDark = () => new FormData(at<HTMLFormElement>("looks")).get("light") === "dark";

/** What a newsletter gets of an ad: the block that the admin gives to paste, in a mail app that is light or dark. */
function letter(frame: HTMLIFrameElement, { ad }: Kind): void {
	const page = frame.contentDocument as Document;
	const block = mailHtml(asRead(ad, today, true), "0".repeat(32), "Sponsored", "").replace(
		/src="\/v1\/image\/([^"]+)"/g,
		(_, key: string) => `src="${drawing(key)}"`,
	);
	page.open();
	page.write(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Newsletter</title><style>:root { color-scheme: light; } :root.dark { color-scheme: dark; } body { margin: 0; padding: 0.25rem 1.25rem; background: Canvas; color: CanvasText; font: 1rem/1.5 Arial, sans-serif; }</style></head><body>${block}</body></html>`,
	);
	page.close();
	page.addEventListener("click", (event) => event.preventDefault(), true);
	draws.push((dark) => page.documentElement.classList.toggle("dark", dark));
	fit(frame);
}

function showKind(kind: Kind): void {
	const { key, name, what, good, most, ad } = kind;
	const live = framed(`${name} on the website`, "On the website", "allow-same-origin allow-scripts");
	const { mail: carried } = kind;
	const mail = framed(`${name} in a newsletter`, "Pasted into a newsletter, the same for every reader", "allow-same-origin");
	const lost = make("p", "", make("strong", "Not for a newsletter as it is. "), carried === true ? "" : carried);
	lost.className = "lost";
	const open = make("a", "Open it in the playground");
	open.href = `./?kind=${key}#ads`;
	open.setAttribute("aria-label", `Open it in the playground: ${name}`);
	const title = make("h3", name);
	title.id = key;
	const pair = make("div", "", live.figure, carried === true ? mail.figure : lost);
	pair.className = "pair";
	const article = make(
		"article",
		"",
		title,
		make("p", `${what[0].toUpperCase()}${what.slice(1)}. ${good}`),
		pair,
		make(
			"p",
			`One showing is at most ${most.requests} requests, about ${most.rows} database rows and an answer of ${(most.bytes / 1000).toFixed(1)} KB. `,
			open,
		),
	);
	article.setAttribute("aria-labelledby", key);
	at("all").appendChild(article);
	const site = website(live.frame);
	draws.push((dark) => site.draw(ad, dark));
	fit(live.frame);
	if (carried === true) letter(mail.frame, kind);
}

function showPlace({ name, position, selector, kind, says }: (typeof PLACES)[number]): void {
	const fresh = () => framed(`${name}, on the website`, "On the website. Scroll in it.", "allow-same-origin allow-scripts");
	const { ad } = kinds.find(({ key }) => key === kind) as Kind;
	const id = position.replace(":", "-");
	const title = make("h3", name);
	title.id = id;
	const where = make("div");
	const article = make("article", "", title, make("p", says), where);
	article.setAttribute("aria-labelledby", id);
	at("spots").appendChild(article);
	/** A new frame each time, so that what was closed is there again. */
	const begin = () => {
		const { frame, figure } = fresh();
		where.replaceChildren(figure);
		website(frame, { position, selector }).draw(ad, isDark());
		return frame;
	};
	draws.push(begin);
	if (selector !== "") return;
	const again = make("button", position === "leaving" ? "Leave the page" : "Show it again");
	again.type = "button";
	again.addEventListener("click", () => {
		const frame = begin();
		if (position === "leaving") leave(frame);
	});
	article.appendChild(again);
}

/** Move the pointer out of the page at its top, once the script takes that for leaving: a reader has been there for a few seconds by then. */
function leave(frame: HTMLIFrameElement): void {
	const inside = frame.contentWindow as Window & typeof globalThis;
	setTimeout(() => {
		const now = inside.Date.now;
		inside.Date.now = () => now() + 10_000;
		inside.document.documentElement.dispatchEvent(new inside.MouseEvent("mouseleave", { clientY: -1 }));
	}, 300);
}

kinds.forEach(showKind);
PLACES.forEach(showPlace);
const draw = () => {
	draws.forEach((one) => one(isDark()));
};
at("looks").addEventListener("change", ({ target }) => {
	if ((target as HTMLInputElement).name === "light") draw();
	else document.body.classList.toggle("phone", new FormData(at<HTMLFormElement>("looks")).get("width") === "phone");
});
if (matchMedia("(prefers-color-scheme: dark)").matches) at<HTMLInputElement>("dark").checked = true;
draw();
// Its parts are made here, so the browser found none when it looked.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
