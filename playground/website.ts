/**
 * The made-up website in its frame, with the script real websites load. The
 * script asks its server as always, and this page answers in the server's
 * place, so an ad is drawn exactly as it is elsewhere.
 */

import frame from "../src/flight/client/frame.js?raw";
import places from "../src/flight/client/places.js?raw";
import kinds from "../src/flight/client/kinds.js?raw";
import script from "../src/flight/client/flight.js?raw";
import why from "../src/flight/client/why.js?raw";
import { type Ad, served } from "../src/flight/creative.ts";
import { framed } from "../src/flight/html.ts";
import { drawing, HTML, playable } from "./drawings.ts";
import { PAGES, SITE, type Words } from "./story.ts";

const STYLE = `
	:root { color-scheme: light; }
	body { margin: 0; padding: 1rem 1.25rem 1.5rem; background: #fffaf2; color: #33261b; font: 1rem/1.55 Georgia, serif; }
	header { border-bottom: 3px double #c9a227; margin-bottom: 0.75rem; font-variant: small-caps; letter-spacing: 0.04em; font-size: 1.1rem; }
	h1 { font-size: 1.35rem; line-height: 1.2; margin: 0 0 0.5rem; }
	i { display: block; height: 0.55rem; margin: 0.5rem 0; border-radius: 1rem; background: #eadfcd; }
	i:nth-of-type(3n) { width: 70%; }
	[data-flight] { margin: 1rem 0; min-height: 5.5rem; --flight-border: 1px solid #c9a227; --flight-background: #fff; --flight-label-color: #6b5a48; font-family: system-ui, sans-serif; font-size: 0.95rem; }
	:root.dark { color-scheme: dark; }
	.dark body { background: #1d1712; color: #efe4d6; }
	.dark i { background: #3a2f26; }
	ul { list-style: none; margin: 0; padding: 0; }
	li { padding: 0.75rem 0; border-top: 1px solid #eadfcd; }
	.dark li { border-color: #3a2f26; }
	li h2 { margin: 0; font-size: 1.05rem; }
	li p { margin: 0; }
	li[data-flight] { margin: 0; min-height: 0; }
	.dark [data-flight] { --flight-background: #14100c; --flight-label-color: #c9b8a4; }`;

/** Where the ad goes, if not in the article: a place that the script finds by itself, as a placement in the admin says it. */
export interface Place {
	position: string;
	selector: string;
}

export interface Website {
	show(page: keyof typeof PAGES, words: Words): void;
	/** A page with an ad in each of its spots, or with a spot that stays empty. */
	fill(page: keyof typeof PAGES, ads: Record<string, Ad | null>): void;
	/** Any kind of ad, on the page as it is or on a dark one. */
	draw(ad: Ad, dark: boolean): void;
}

/** What the page would load from the server is drawn here, because this page asks nobody for anything. */
function pretend(inside: Window & typeof globalThis): void {
	const swap = (of: { prototype: object }, set: (element: HTMLElement, address: string) => void) => {
		const { set: real } = Object.getOwnPropertyDescriptor(of.prototype, "src") as Required<PropertyDescriptor>;
		Object.defineProperty(of.prototype, "src", {
			configurable: true,
			set(this: HTMLElement, address: string) {
				if (address.startsWith("/v1/")) set(this, address);
				else real.call(this, address);
			},
		});
		return real;
	};
	const image = swap(inside.HTMLImageElement, (element, address) => image.call(element, drawing(address.slice("/v1/image/".length))));
	const film = swap(inside.HTMLMediaElement, (element, address) => film.call(element, playable(address.slice("/v1/film/".length))));
	const { set: still } = Object.getOwnPropertyDescriptor(inside.HTMLVideoElement.prototype, "poster") as Required<PropertyDescriptor>;
	Object.defineProperty(inside.HTMLVideoElement.prototype, "poster", {
		set(this: HTMLVideoElement, address: string) {
			still.call(this, drawing(address.slice("/v1/image/".length)));
		},
	});
	// A script put in the page as its own words runs at once, but never says that it loaded.
	swap(inside.HTMLScriptElement, (element, address) => {
		element.textContent = address.endsWith("/places.js") ? places : address.endsWith("/why.js") ? why : kinds;
		inside.setTimeout(() => element.dispatchEvent(new inside.Event("load")));
	});
	// What a reader closes stays closed until the tab is. Here that is until the page is made again.
	const kept = new Map<string, string>();
	const storage = { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, value: string) => kept.set(name, value) };
	Object.defineProperty(inside, "sessionStorage", { configurable: true, value: storage });
	// The same holds for the sponsors a reader hides: nothing is kept in the browser of whoever looks at this.
	const hid = new Map<string, string>();
	const lasting = {
		getItem: (name: string) => hid.get(name) ?? null,
		setItem: (name: string, value: string) => hid.set(name, value),
		removeItem: (name: string) => hid.delete(name),
	};
	Object.defineProperty(inside, "localStorage", { configurable: true, value: lasting });
	swap(inside.HTMLIFrameElement, (element) => {
		(element as HTMLIFrameElement).srcdoc = framed({ html: HTML, opens: 1 }, frame);
	});
}

/** What stands on the page around the ad: the lines of an article, or a list of them. */
const LINES = "<i></i><i></i><i></i>";
const LIST = `<ul class="articles">${["Rye, slowly", "What a crust is for", "Salt, and when", "A week with one starter", "The oven you have", "Flour from the mill next door"].map((title) => `<li><h2>${title}</h2><p>A few words about bread.</p></li>`).join("")}</ul>`;

/** @param spots The page's own slots, by their keys, where it has more than the one in its article: `top` is over its headline. */
/** An ad as the server tells a website about it. */
const told = (ad: Ad) => ({ format: ad.format, fields: served(ad, "", { day: new Date().toISOString().slice(0, 10), left: 86400 }) });

/** A website whose readers can ask why they see an ad: the name the server gives the ad's sponsor, and what shows to a reader who hid them. */
export interface Asking {
	code: string;
	instead: Words;
}

export function website(frame: HTMLIFrameElement, place?: Place, spots = ["article"], asking?: Asking): Website {
	let ads: Record<string, { format: string; fields: object } | null> = {};
	let shown = 0;
	const page = frame.contentDocument as Document;
	page.open();
	page.write(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${SITE}</title><style>${STYLE}</style></head><body><header>${SITE}</header>${spots.includes("top") ? '<div data-flight="top"></div>' : ""}<h1></h1>${!place ? `<i></i><i></i><div data-flight="article"></div>${LINES}` : place.position.startsWith("every") ? LIST : LINES.repeat(9)}</body></html>`,
	);
	page.close();
	const inside = frame.contentWindow as Window & typeof globalThis & { flight: { request(): void } };
	const asked = (body: unknown): { id: string }[] => (JSON.parse(String(body)) as { placements: { id: string }[] }).placements;
	/** The ad of a spot, as the server answers: with its sponsor's name where readers can hide one, and the house ad for a reader who did. */
	const answer = (id: string, body: unknown) => {
		if (!ads[id]) return {};
		if (!asking) return { token: `made-up-${++shown}`, ...ads[id] };
		const gone = ((JSON.parse(String(body)) as { hidden?: string[] }).hidden ?? []).includes(asking.code);
		return gone
			? { token: `made-up-${++shown}`, format: "text", fields: { ...asking.instead, url: "https://example.com/" }, sponsor: "house" }
			: { token: `made-up-${++shown}`, ...ads[id], sponsor: asking.code };
	};
	inside.fetch = async (address, sent) =>
		Response.json(
			String(address).endsWith("/v1/answer")
				? { ok: true, percents: [62, 27, 11], of: 1204 }
				: String(address).endsWith("/v1/decide")
					? { ok: true, again: 86400, placements: asked(sent?.body).map(({ id }) => answer(id, sent?.body)) }
					: { ok: true },
		);
	pretend(inside);
	// The ad leads nowhere here.
	page.addEventListener("click", (event) => event.preventDefault(), true);
	const config = {
		...{ server: "", site: "daily-loaf", label: "Sponsored", pages: [] },
		...(asking && { why: SITE }),
		placements: spots.map((id) => ({ id, selector: "", position: "", ...place, sizes: [], onlyBanners: false, height: 0 })),
	};
	const heading = page.querySelector("h1") as HTMLHeadingElement;
	const start = () => {
		if (inside.flight) return;
		const element = page.createElement("script");
		element.textContent = script.replace("__FLIGHT_CONFIG__", () => JSON.stringify(config));
		page.head.appendChild(element);
	};
	const again = () => (inside.flight ? inside.flight.request() : start());
	return {
		show(which, words) {
			heading.textContent = PAGES[which].title;
			ads = { article: { format: "text", fields: { ...words, url: "https://example.com/" } } };
			again();
		},
		fill(which, all) {
			heading.textContent = PAGES[which].title;
			ads = Object.fromEntries(Object.entries(all).map(([spot, ad]) => [spot, ad && told(ad)]));
			again();
		},
		draw(its, dark) {
			heading.textContent = PAGES.recipes.title;
			page.documentElement.classList.toggle("dark", dark);
			ads = { article: told(its) };
			again();
		},
	};
}
