import { fileURLToPath } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

import { PAGES } from "./src/flight/screens.ts";

export default defineConfig({
	output: "server",
	adapter: cloudflare(),
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			toolbar: false,
			admin: {
				siteName: "FreeWP Flight",
				// EmDash's own content features. This server has no content, only the pictures its ads show.
				hiddenNavItems: ["calendar", "comments", "menus", "redirects", "widgets", "sections", "bylines", "import"],
			},
			plugins: [
				{
					id: "flight",
					displayName: "Flight",
					version: "0.4.0",
					entrypoint: fileURLToPath(new URL("./src/flight/plugin.ts", import.meta.url)),
					adminPages: PAGES.map(({ view, label, icon }) => ({ path: `/${view}`, label, icon })),
					adminWidgets: [{ id: "overview", title: "Flight", size: "full" }],
				},
			],
		}),
	],
	devToolbar: { enabled: false },
});
