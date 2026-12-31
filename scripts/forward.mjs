#!/usr/bin/env node
/**
 * Makes what GitHub Pages serves, dist-forward: the website moved to serveflight.com, and each address the old one had
 * leads to the same page there. It takes them from the website as it was built (`pnpm website`), which that site is made from.
 *
 * GitHub Pages can't answer with a redirect, so a page is a small one that goes on by itself and names the new address
 * as its own, which search engines take as a move. A text for AI apps can only say where it went. The pictures that
 * older posts show of a page stay.
 */

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FROM = join(ROOT, "dist-website");
const OUT = join(ROOT, "dist-forward");
const NEW = "https://www.serveflight.com/";

/** A page that goes on to another, with the part of it that was asked for. */
const page = (to, title, head = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${head}<script>location.replace(${JSON.stringify(to)} + location.hash)</script>
<meta http-equiv="refresh" content="0; url=${to}">
<link rel="canonical" href="${to}">
</head>
<body><p>This page moved to <a href="${to}">${to}</a>.</p></body>
</html>
`;

const files = readdirSync(FROM, { recursive: true });
rmSync(OUT, { recursive: true, force: true });
const write = (name, text) => {
	mkdirSync(dirname(join(OUT, name)), { recursive: true });
	writeFileSync(join(OUT, name), text);
};

const pages = files.filter((name) => name.endsWith(".html") && name !== "404.html" && !name.includes("surfaces/"));
for (const name of pages) {
	const html = readFileSync(join(FROM, name), "utf8");
	const path = name.replace(/(?:^|\/)index\.html$|\.html$/, "");
	const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
	if (!title) throw new Error(`${name} has no title.`);
	// Google Search Console knows the old address by this line, and is told of the move there.
	const owner = name === "index.html" ? (/<meta name="google-site-verification"[^>]*>/.exec(html)?.[0] ?? "") : "";
	write(name, page(NEW + (path && `${path}/`), title, owner && `${owner}\n`));
}
const texts = files.filter((name) => name === "llms.txt" || /^docs\/[\w-]+\.md$/.test(name));
for (const name of texts) write(name, `# This page moved\n\nRead it at ${NEW}${name}\n`);
write("404.html", page(NEW, "Flight moved"));
cpSync(join(FROM, "share"), join(OUT, "share"), { recursive: true });

if (pages.length < 40 || texts.length < 20) throw new Error(`Only ${pages.length} pages and ${texts.length} texts lead to ${NEW}.`);
console.log(`${pages.length} pages and ${texts.length} texts in dist-forward lead to ${NEW}.`);
