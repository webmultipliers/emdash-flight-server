/** The project's website, as files for GitHub Pages. A server has none of it. scripts/website.mjs builds it. */

import { defineConfig } from "astro/config";

import { smallerScripts } from "../scripts/smaller.mjs";

export default defineConfig({
	site: "https://webmultipliers.github.io",
	base: "/emdash-flight-server",
	srcDir: ".",
	outDir: "../dist-website",
	cacheDir: "../node_modules/.astro-website",
	trailingSlash: "never",
	// docs/start.html is served at docs/start, without a redirect.
	build: { format: "file" },
	// The ads on the home page are drawn by the script that websites load.
	vite: { plugins: [{ name: smallerScripts.name, apply: "build", enforce: "pre", load: smallerScripts.load }] },
	devToolbar: { enabled: false },
	markdown: { shikiConfig: { themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" }, defaultColor: "light-dark()" } },
});
