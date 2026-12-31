/** Builds the playground into dist-playground: two pages, their scripts and their styles, for any place that serves files. */

import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

import { smallerScripts } from "../scripts/smaller.mjs";
import { kindsInWords, placesInWords } from "./words.ts";

/** Puts what the gallery’s script shows into its page in words, for whoever runs none. */
const inWords = {
	name: "playground-in-words",
	transformIndexHtml: (html) => html.replace(/<!-- in words: (\w+) -->/g, (_, name) => ({ kinds: kindsInWords, places: placesInWords })[name]()),
};

/** The playground runs the server's own code in a browser, which has nothing of Node's. */
const inBrowser = {
	name: "playground-in-browser",
	enforce: "pre",
	resolveId: (id) => (id === "node:async_hooks" ? fileURLToPath(new URL("spoken.ts", import.meta.url)) : null),
};

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	// It works under any address, such as example.github.io/emdash-flight-server/.
	base: "./",
	plugins: [inBrowser, smallerScripts, inWords],
	build: {
		outDir: "../dist-playground",
		emptyOutDir: true,
		rollupOptions: { input: ["index", "gallery"].map((name) => fileURLToPath(new URL(`${name}.html`, import.meta.url))) },
		// Pictures go into the page, which asks no address for them. The typeface is a file, so that the page shows before it has come.
		assetsInlineLimit: (file) => !file.endsWith(".woff2"),
		modulePreload: { polyfill: false },
	},
});
