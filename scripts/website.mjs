#!/usr/bin/env node
/**
 * Builds the project's website, with the playground in it, into dist-website, and draws the picture that shows
 * where a page is shared. Then it looks at every page: a link has to lead somewhere, and nothing may be loaded from anyone else
 * but the script that counts visits, which every page has.
 */

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { share } from "../website/share.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "dist-website");
/** Counts visits to the website. The pages in the frames of the tour don't have it, or one visit would be two. */
const COUNTS = "https://cdn.usefathom.com/script.js";
const HOME = "https://webmultipliers.github.io/emdash-flight-server/";

const run = (...args) => execFileSync("pnpm", ["exec", ...args], { cwd: ROOT, stdio: "inherit" });
run("astro", "build", "--root", "website");
run("vite", "build", "--config", "playground/vite.config.mjs");
// GitHub Pages answers docs/ with the file in the folder, and docs with the one beside it.
// The same for every other page, so that an address with a slash at its end leads there too.
for (const page of readdirSync(OUT, { recursive: true }).filter((name) => name.endsWith(".html") && !/^(?:index|404)\.html$|surfaces/.test(name)))
	cpSync(join(OUT, page), join(OUT, page.replace(/\.html$/, "/index.html")));
cpSync(join(ROOT, "dist-playground"), join(OUT, "playground"), { recursive: true });

const isFile = (path) => existsSync(path) && statSync(path).isFile();
/** The file GitHub Pages answers an address with. */
const fileAt = (path) => [path, `${path}.html`, join(path, "index.html")].map((one) => join(OUT, one)).find(isFile);

const pages = readdirSync(OUT, { recursive: true }).filter((name) => name.endsWith(".html"));
const wrong = [];

/** What a page says of itself where it is shared. */
const told = (html, what) =>
	new RegExp(`<meta property="og:${what}" content="([^"]*)"`)
		.exec(html)?.[1]
		.replaceAll("&#39;", "'")
		.replaceAll("&#34;", '"')
		.replaceAll("&quot;", '"')
		.replaceAll("&amp;", "&");
const shared = new Map();
for (const page of pages) {
	const html = readFileSync(join(OUT, page), "utf8");
	const [picture, title] = [told(html, "image"), told(html, "title")];
	// A page that search engines leave out, and one in a frame of the tour, is nothing to share.
	if (!html.includes('rel="canonical"')) continue;
	if (!html.includes(`src="${COUNTS}"`)) wrong.push(`${page} doesn't count its visits`);
	if (!title || !picture?.startsWith(`${HOME}share/`)) wrong.push(`${page} has no picture for where it is shared`);
	else shared.set(picture.slice(HOME.length), { title, path: told(html, "url").slice(HOME.length) });
}
for (const [file, { title, path }] of shared) {
	mkdirSync(dirname(join(OUT, file)), { recursive: true });
	writeFileSync(join(OUT, file), await share(path, title));
}
for (const page of pages) {
	const html = readFileSync(join(OUT, page), "utf8");
	const at = new URL(page.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, ""), HOME);
	for (const [, tag, name, value] of html.matchAll(/<(\w+)\b[^>]*?\s(href|src)="([^"]*)"/g)) {
		const to = new URL(value.replaceAll("&amp;", "&"), at);
		if (!to.href.startsWith(HOME)) {
			if (value === COUNTS) continue;
			if (name === "src" || (tag === "link" && to.protocol !== "data:")) wrong.push(`${page} loads ${value}`);
			else if (to.origin === at.origin) wrong.push(`${page} links out of the website: ${value}`);
			continue;
		}
		const file = fileAt(decodeURIComponent(to.pathname.slice(new URL(HOME).pathname.length)));
		if (!file) wrong.push(`${page} links to ${value}, which isn't there`);
		else if (to.hash && !readFileSync(file, "utf8").includes(`id="${decodeURIComponent(to.hash.slice(1))}"`))
			wrong.push(`${page} links to ${value}, which has no such part`);
	}
}
if (wrong.length > 0) {
	console.error(wrong.join("\n"));
	process.exit(1);
}
console.log(`${pages.length} pages in dist-website, ${shared.size} pictures to share them with, and every link leads somewhere.`);
