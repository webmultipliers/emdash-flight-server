import { fileURLToPath } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { cloudflareEmail } from "@emdash-cms/cloudflare/plugins/cloudflare-email";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

import { PAGES } from "./src/flight/screens.ts";
import { VERSION } from "./src/flight/updates.ts";

// The address emails come from, when Cloudflare sends them (README.md). cloudflare.config.ts reads it too.
const from = process.env.EMAIL_FROM;
// Who they are from, as whoever gets one sees it. Sponsors get them too.
const sender = process.env.EMAIL_NAME || "EmDash Flight Server";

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
				siteName: "EmDash Flight Server",
				// EmDash's own content features. This server has no content, only the pictures its ads show.
				hiddenNavItems: ["calendar", "comments", "menus", "redirects", "widgets", "sections", "bylines", "import"],
			},
			plugins: [
				{
					id: "flight",
					displayName: "Flight",
					version: VERSION,
					// To say on the Requests screen whether emails can be sent.
					capabilities: ["email:send"],
					entrypoint: fileURLToPath(new URL("./src/flight/plugin.ts", import.meta.url)),
					adminPages: PAGES.map(({ view, label, icon }) => ({ path: `/${view}`, label, icon })),
					adminWidgets: [{ id: "overview", title: "Flight", size: "full" }],
				},
				...(from ? [cloudflareEmail({ from: { email: from, name: sender } })] : []),
			],
		}),
	],
	devToolbar: { enabled: false },
});
