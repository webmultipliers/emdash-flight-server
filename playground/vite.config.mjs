/** Builds the playground into dist-playground: a page, its script and its styles, for any place that serves files. */

import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

import { smallerScripts } from "../scripts/smaller.mjs";

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	// It works under any address, such as example.github.io/emdash-flight-server/.
	base: "./",
	plugins: [smallerScripts],
	build: { outDir: "../dist-playground", emptyOutDir: true, assetsInlineLimit: 100_000, modulePreload: { polyfill: false } },
});
