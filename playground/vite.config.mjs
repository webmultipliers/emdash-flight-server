/** Builds the playground into dist-playground: two pages, their scripts and their styles, for any place that serves files. */

import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

import { smallerScripts } from "../scripts/smaller.mjs";
import { kindsInWords, placesInWords, storyInWords } from "./words.ts";

/** Puts what the scripts show into the pages in words, where each names it. */
const inWords = {
	name: "playground-in-words",
	transformIndexHtml: (html) =>
		html.replace(/<!-- in words: (\w+) -->/g, (_, name) => ({ kinds: kindsInWords, places: placesInWords, story: storyInWords })[name]()),
};

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	// It works under any address, such as example.github.io/emdash-flight-server/.
	base: "./",
	plugins: [smallerScripts, inWords],
	build: {
		outDir: "../dist-playground",
		emptyOutDir: true,
		rollupOptions: { input: ["index", "gallery"].map((name) => fileURLToPath(new URL(`${name}.html`, import.meta.url))) },
		// Pictures go into the page, which asks no address for them. The typeface is a file, so that the page shows before it has come.
		assetsInlineLimit: (file) => !file.endsWith(".woff2"),
		modulePreload: { polyfill: false },
	},
});
