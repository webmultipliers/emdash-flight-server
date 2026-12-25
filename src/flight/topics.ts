/**
 * Topics: the tags a page already has for search engines, as targeting such as
 * `topic:home-cooking`. Pure. The script reads the same ones in the browser
 * (client/flight.js) and sends only those on the site's list. Here a page is
 * read as its web server sends it, to offer its tags for that list.
 */

import { type Page, plain } from "./pages.ts";

export const TOPIC = "topic:";
export const isTopic = (key: string): boolean => key.startsWith(TOPIC);
/** As long as a value of targeting can be (pages.ts). */
const MOST = 80;

const slug = (name: string): string =>
	plain(name)
		.replace(/[^a-z0-9_]+/g, "-")
		.replace(/^[-_]+|-+$/g, "");

const ENTITIES: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
const decoded = (text: string): string =>
	text.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (whole, number, hex, name) =>
		name ? (ENTITIES[name.toLowerCase()] ?? whole) : String.fromCodePoint(Math.min(number ? Number(number) : Number.parseInt(hex, 16), 0x10ffff)),
	);

const named = (value: unknown): string[] =>
	[value].flat().flatMap((one) => (typeof one === "string" ? one.split(",") : one ? named((one as { name?: unknown }).name ?? []) : []));
/** Articles that a page only lists have their own tags. */
const OTHERS = ["itemListElement", "blogPost", "hasPart"];
const inData = (node: unknown): string[] =>
	node === null || typeof node !== "object"
		? []
		: Object.entries(node).flatMap(([key, value]) => (["articleSection", "keywords"].includes(key) ? named(value) : OTHERS.includes(key) ? [] : inData(value)));

const attribute = (tag: string, name: string): string => {
	const [, , quoted, bare] = new RegExp(`\\s${name}\\s*=\\s*(?:(["'])([\\s\\S]*?)\\1|([^\\s"'>]+))`, "i").exec(tag) ?? [];
	return decoded(quoted ?? bare ?? "");
};

/** The topics a page's own tags come to, each with its name as the page writes it. */
export function topicsIn(html: string): Page[] {
	const text = html.replace(/<!--[\s\S]*?-->/g, "");
	const metas = [...text.matchAll(/<meta\s[^>]*>/gi)]
		.map(([tag]) => tag)
		.filter((tag) => ["article:section", "article:tag"].includes(attribute(tag, "property")) || attribute(tag, "name").toLowerCase() === "keywords")
		.map((tag) => attribute(tag, "content"));
	const data = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
		.filter(([, attributes]) => /application\/ld\+json/i.test(attributes))
		.flatMap(([, , json]) => {
			try {
				return inData(JSON.parse(json));
			} catch {
				// Search engines can't read it either.
				return [];
			}
		});
	const found = new Map<string, Page>();
	for (const name of named([...metas, ...data]).map((one) => one.replace(/\s+/g, " ").trim())) {
		const value = slug(name);
		if (value !== "" && value.length <= MOST && !found.has(value)) found.set(value, { key: `${TOPIC}${value}`, name });
	}
	return [...found.values()];
}
