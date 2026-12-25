/** What the website's pages share: the documents as they are in the repository, and what is said about each. */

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

const plain = (html: string): string =>
	html
		.replace(/<[^>]+>/g, "")
		.replace(/&#x27;|&#39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&")
		.replace(/\s+/g, " ")
		.trim();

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

/** What the README says before its first title: its claim, what this is, its picture and what it does. */
export function opening() {
	const html = documents.readme.html.split("<h2 ")[0];
	const claim = /^\s*<p><strong>(.*?)<\/strong>(.*?)<\/p>/s.exec(html);
	const picture = /<p><img src="([^"]+)"[^>]*?alt="([^"]*)"/.exec(html) ?? /<p><img [^>]*?alt="([^"]*)"[^>]*?src="([^"]+)"/.exec(html);
	const does = /<ul>.*?<\/ul>/s.exec(html);
	if (!claim || !picture || !does) throw new Error("README.md doesn't open with a claim, a picture and a list any more, and the website shows them.");
	return { claim: plain(claim[1]), lead: claim[2], more: html.slice(claim[0].length, picture.index), picture: picture[0].replace("<p>", ""), does: does[0] };
}
