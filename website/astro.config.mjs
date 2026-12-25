/** The project's website, as files for GitHub Pages. A server has none of it. scripts/website.mjs builds it. */

import { defineConfig } from "astro/config";

export default defineConfig({
	site: "https://webmultipliers.github.io",
	base: "/emdash-flight-server",
	srcDir: ".",
	outDir: "../dist-website",
	cacheDir: "../node_modules/.astro-website",
	trailingSlash: "never",
	// docs/start.html is served at docs/start, without a redirect.
	build: { format: "file" },
	devToolbar: { enabled: false },
	markdown: { shikiConfig: { themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" }, defaultColor: "light-dark()" } },
});
