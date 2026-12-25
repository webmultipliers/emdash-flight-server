/** A site's own CSS on the pages sponsors see: nothing in it leads anywhere, and turned off it is as if it weren't there. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { namedPage } from "../src/flight/named.ts";
import { MOST_STYLES, readStyles } from "../src/flight/styles.ts";
import { add, NOW, setUp } from "./helpers.ts";

const open = async (db: D1Database) => {
	const page = await namedPage(new Request("https://ads.example/shop/sponsors"), db, "shop", async () => false, NOW);
	return { html: await page.text(), header: page.headers.get("Content-Security-Policy") ?? "" };
};

test("CSS that could load something, or end where it stands, is refused by name", () => {
	const refused: [string, RegExp][] = [
		["body { background: url(https://spy.example/a.png) }", /url\(\)/],
		["body { background: URL ('//spy.example') }", /url\(\)/],
		['body { background: image-set("https://spy.example/a.png" 1x) }', /image-set\(\)/],
		['body { background: -webkit-image-set("//spy.example" 1x) }', /-webkit-image-set\(\)/],
		['a { content: image("https://spy.example/a.png") }', /image\(\)/],
		['@font-face { font-family: x; src: src("https://spy.example/x") }', /@font-face/],
		['@import "https://spy.example/a.css";', /@import/],
		['@IMPORT "//spy.example";', /@import/],
		["@-moz-document url-prefix() { }", /@-moz-document/],
		["@namespace x;", /@namespace/],
		["body { background: u\\72l(//spy.example) }", /backslashes/],
		["</style><script>alert(1)</script>", /without any HTML/],
		["<!-- a", /without any HTML/],
		// What comments hide or join is read as a browser reads it.
		['a { content: "/*"; background: url(//spy.example); content: "*/" }', /^$/],
		["/* a */ body { background: url(//spy.example) } /* b */", /url\(\)/],
		["a".repeat(MOST_STYLES + 1), /over 20,000/],
	];
	for (const [css, why] of refused) assert.match(readStyles(css).bad, why, css);
	// The part between two comment signs is gone from what is used, too.
	assert.doesNotMatch(readStyles('a { content: "/*"; background: url(//spy.example); content: "*/" }').css, /url/);
	assert.doesNotMatch(readStyles("//**/* { }").css, /\/\*/);

	const fine =
		":root { --brand: #0a4d3c; }\n@media (width < 40rem) { h1 { color: color-mix(in srgb, red, blue); width: calc(1px + 2vw); } }\nmain > p { margin: 0; }";
	assert.deepEqual(readStyles(`/* ours: url(x) */ ${fine}`), { css: fine, bad: "" });
});

test("a page has the site's styles until they are turned off, and never ones a backup brought that lead somewhere", async () => {
	const { db, site } = await setUp();
	await add(db, "sites", { listing: true }, site);
	const plain = await open(db);
	assert.match(plain.header, /default-src 'none'/);
	assert.doesNotMatch(plain.header, /https?:/, "nothing from elsewhere loads");

	await add(db, "sites", { styles: "h1 { color: rebeccapurple; }" }, site);
	const styled = await open(db);
	assert.match(styled.html, /<style>h1 \{ color: rebeccapurple; \}<\/style>/);
	assert.equal(styled.header, plain.header);

	await add(db, "sites", { styled: false }, site);
	assert.equal((await open(db)).html, plain.html, "off, the page is what it was");

	await assert.rejects(add(db, "sites", { styles: "a { background: url(https://spy.example) }" }, site), /can’t be used\. Leave out url\(\)/);
	await add(db, "sites", { styled: true }, site);
	await db.prepare("UPDATE sites SET styles = 'a { background: url(https://spy.example) }'").run();
	assert.equal((await open(db)).html, plain.html);

	const { results } = await db.prepare("SELECT what FROM changes WHERE record = 'site' ORDER BY id").all<{ what: string }>();
	assert.ok(results.some((one) => /its own styles$/i.test(one.what)));
	assert.ok(results.some((one) => /its own styles turned off/i.test(one.what)));
	assert.ok(!results.some((one) => /rebecca/.test(one.what)));
});
