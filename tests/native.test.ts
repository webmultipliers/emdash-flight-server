/** An ad for a list of articles: the headline is its link, and its label can't be hidden. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { exampleOf, formatOf } from "../src/flight/formats.ts";
import { creativeProblems, served } from "../src/flight/creative.ts";
import { rest, shownOn } from "./page.ts";

test("a native ad is a picture, a headline that is the link, and who it is from", async () => {
	const ad = exampleOf("native");
	assert.deepEqual(creativeProblems(ad), []);
	assert.deepEqual(creativeProblems({ ...ad, alt: "" }), ["Its image has no description for people who can’t see it."]);
	assert.equal(formatOf("native").still(ad).title, ad.title);
	const { root, sent, close, window } = await shownOn("native", served(ad));
	const links = [...root().querySelectorAll("a")];
	const [over, main] = links;
	assert.deepEqual([over.tabIndex, over.getAttribute("aria-hidden"), over.hasAttribute("part")], [-1, "true", false]);
	assert.deepEqual([main.textContent, main.href, main.getAttribute("part")], [ad.title, ad.url, "link"]);
	assert.equal(root().querySelector("img")?.alt, ad.alt);
	// The label comes first, for the eye and for a screen reader.
	assert.equal(root().querySelector(".box")?.firstElementChild?.textContent, "Sponsored");
	assert.equal(root().host.getAttribute("aria-label"), "Sponsored");
	await rest(1050);
	main.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
	await rest();
	assert.ok(sent.at(-1)?.body.events?.includes("click"));
	close();
});
