/**
 * The made-up website in its frame, with the script real websites load. The
 * script asks its server as always, and this page answers in the server's
 * place, so an ad is drawn exactly as it is elsewhere.
 */

import script from "../src/flight/client/flight.js?raw";
import { PAGES, SITE, type Words } from "./story.ts";

const STYLE = `
	:root { color-scheme: light; }
	body { margin: 0; padding: 1rem 1.25rem 1.5rem; background: #fffaf2; color: #33261b; font: 1rem/1.55 Georgia, serif; }
	header { border-bottom: 3px double #c9a227; margin-bottom: 0.75rem; font-variant: small-caps; letter-spacing: 0.04em; font-size: 1.1rem; }
	h1 { font-size: 1.35rem; line-height: 1.2; margin: 0 0 0.5rem; }
	i { display: block; height: 0.55rem; margin: 0.5rem 0; border-radius: 1rem; background: #eadfcd; }
	i:nth-of-type(3n) { width: 70%; }
	[data-flight] { margin: 1rem 0; min-height: 5.5rem; --flight-border: 1px solid #c9a227; --flight-background: #fff; --flight-label-color: #6b5a48; font-family: system-ui, sans-serif; font-size: 0.95rem; }`;

export interface Website {
	show(page: keyof typeof PAGES, words: Words): void;
}

export function website(frame: HTMLIFrameElement): Website {
	let ad: Words | null = null;
	let shown = 0;
	const page = frame.contentDocument as Document;
	page.open();
	page.write(
		`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${SITE}</title><style>${STYLE}</style></head><body><header>${SITE}</header><h1></h1><i></i><i></i><div data-flight="article"></div><i></i><i></i><i></i></body></html>`,
	);
	page.close();
	const inside = frame.contentWindow as Window & typeof globalThis & { flight: { request(): void } };
	inside.fetch = async (address) =>
		Response.json(
			String(address).endsWith("/v1/decide")
				? { ok: true, again: 86400, placements: [ad ? { token: `made-up-${++shown}`, format: "text", fields: { ...ad, url: "https://example.com/" } } : {}] }
				: { ok: true },
		);
	// The ad leads nowhere here.
	page.addEventListener("click", (event) => event.preventDefault(), true);
	const config = {
		...{ server: "", site: "daily-loaf", label: "Sponsored", pages: [] },
		placements: [{ id: "article", selector: "", position: "", sizes: [], onlyBanners: false, height: 0 }],
	};
	const heading = page.querySelector("h1") as HTMLHeadingElement;
	const start = () => {
		if (inside.flight) return;
		const element = page.createElement("script");
		element.textContent = script.replace("__FLIGHT_CONFIG__", () => JSON.stringify(config));
		page.head.appendChild(element);
	};
	return {
		show(which, words) {
			heading.textContent = PAGES[which].title;
			ad = words;
			if (inside.flight) inside.flight.request();
			else start();
		},
	};
}
