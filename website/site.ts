/** What the website's pages share: the documents as they are in the repository, and what is said about each. */

import { JSDOM } from "jsdom";

import { readDocs } from "../src/docs.ts";
import { UPSTREAM } from "../src/flight/updates.ts";

export const NAME = "EmDash Flight Server";
export const REPOSITORY = `https://github.com/${UPSTREAM}`;
export const DEPLOY = `https://deploy.workers.cloudflare.com/?url=${REPOSITORY}`;
export const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
/** A page's whole address, for search engines and for whoever shares it. */
export const whole = (path: string): string => new URL(BASE + path, import.meta.env.SITE).href;

export const documents = await readDocs(`${BASE}docs/`);

/** Where a document is in the repository. */
export const fileOf = (name: string): string => (name === "readme" || name === "changelog" ? `${name.toUpperCase()}.md` : `docs/${name}.md`);

const plain = (html: string): string => (JSDOM.fragment(html).textContent ?? "").replace(/\s+/g, " ").trim();

/** What a document is about: whole sentences of its first paragraph, as many as a search result shows. */
export function about(name: string): string {
	const first = plain(/<p>(.*?)<\/p>/s.exec(documents[name].html)?.[1] ?? "");
	let said = "";
	for (const sentence of first.split(/(?<=[.?!]) /)) {
		if (said && sentence.endsWith(":")) break;
		if (said && said.length + sentence.length > 160) break;
		said = `${said} ${sentence}`.trim();
	}
	return said;
}

/** A part of the README by its title's address, without the title. The build stops when it is gone. */
export function part(slug: string): string {
	const found = new RegExp(`<h2 id="${slug}"[^>]*>.*?</h2>(.*?)(?=<h2 |$)`, "s").exec(documents.readme.html)?.[1];
	if (!found) throw new Error(`README.md has no part "${slug}" any more, and the website shows it.`);
	return found;
}

/** What the README says before its first title: its claim, and its picture. */
export function opening() {
	const html = documents.readme.html.split("<h2 ")[0];
	const claim = /^\s*<p><strong>(.*?)<\/strong>/s.exec(html);
	const picture = /<img src="([^"]+)"/.exec(html) ?? /<img [^>]*?src="([^"]+)"/.exec(html);
	if (!claim || !picture) throw new Error("README.md doesn't open with a claim and a picture any more, and the website shows them.");
	return { claim: plain(claim[1]), picture: picture[1] };
}

/** The numbers of a part of the README, so that the home page never says older ones. */
export function costs() {
	const said = plain(part("what-it-costs"));
	const find = (what: RegExp) => {
		const found = what.exec(said)?.[1];
		if (!found) throw new Error(`README.md doesn't say ${what} under "What it costs" any more, and the website shows it.`);
		return found;
	};
	return { free: find(/about ([\d,]+) ads a day/), paid: find(/about ([\d.]+ million) ads a month/), more: find(/another million cost about (\$[\d.]+\d)/) };
}

/** What the README says it doesn't do, each in its first words. */
export const missing = (): string[] =>
	[...part("what-it-doesnt-do").matchAll(/<li>\s*(?:<p>)?<strong>(.*?)<\/strong>/gs)].map(([, said]) => plain(said).replace(/\.$/, ""));

/** The guides by what someone came to do. One that no group names is in the last. */
const GROUPS: [string, string[]][] = [
	["Start", ["start", "tour", "readme", "compare", "never", "costs"]],
	["Sell", ["selling", "bookings", "payments", "accounting", "emails"]],
	["Put ads on your website", ["ads", "wordpress", "ghost-and-emdash", "implementation", "client", "email-ads"]],
	["Look after your readers", ["consent", "privacy"]],
	["Connect other programs", ["importing", "connections", "api", "claude"]],
	["Run your server", ["admin", "own-domain", "backup", "updating", "changelog"]],
];
export const groups = GROUPS.map(([title, names], at) => ({
	title,
	names: [
		...names.filter((name) => name in documents),
		...(at === GROUPS.length - 1 ? Object.keys(documents).filter((name) => !GROUPS.some(([, some]) => some.includes(name))) : []),
	],
}));
