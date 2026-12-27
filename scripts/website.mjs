#!/usr/bin/env node
/**
 * Builds the project's website, with the playground in it, into dist-website. Then it looks at every page:
 * a link has to lead somewhere, and nothing may be loaded from anyone else.
 */

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(ROOT, "dist-website");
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
for (const page of pages) {
	const html = readFileSync(join(OUT, page), "utf8");
	const at = new URL(page.replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, ""), HOME);
	for (const [, tag, name, value] of html.matchAll(/<(\w+)\b[^>]*?\s(href|src)="([^"]*)"/g)) {
		const to = new URL(value.replaceAll("&amp;", "&"), at);
		if (!to.href.startsWith(HOME)) {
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
console.log(`${pages.length} pages in dist-website, and every link leads somewhere.`);
