/** Builds the playground into dist-playground: two pages, their scripts and their styles, for any place that serves files. */

import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

import { smallerScripts } from "../scripts/smaller.mjs";

export default defineConfig({
	root: fileURLToPath(new URL(".", import.meta.url)),
	// It works under any address, such as example.github.io/emdash-flight-server/.
	base: "./",
	plugins: [smallerScripts],
	build: {
		outDir: "../dist-playground",
		emptyOutDir: true,
		rollupOptions: { input: ["index", "gallery"].map((name) => fileURLToPath(new URL(`${name}.html`, import.meta.url))) },
		assetsInlineLimit: 100_000,
		modulePreload: { polyfill: false },
	},
});
