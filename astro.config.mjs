import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { cloudflareEmail } from "@emdash-cms/cloudflare/plugins/cloudflare-email";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";

import { fewIcons } from "./scripts/icons.mjs";
import { flightFirst } from "./scripts/menu.mjs";
import { smallerScripts } from "./scripts/smaller.mjs";
import { adminPages } from "./src/flight/screens.ts";
import { notesIn, tooOld, VERSION } from "./src/flight/updates.ts";

// The address emails come from, when Cloudflare sends them (docs/emails.md). cloudflare.config.ts reads it too.
const from = process.env.EMAIL_FROM;
// Who they are from, as whoever gets one sees it. Sponsors get them too.
const sender = process.env.EMAIL_NAME || "Flight";

// This copy's repository on GitHub, as owner/name, so that the admin can link to it. Never the whole address, which can hold a token.
const repository = (() => {
	try {
		const remote = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
		return /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(remote)?.[1] ?? "";
	} catch {
		return "";
	}
})();

/** Thirty days, in seconds. */
const SIGNED_IN = 30 * 86_400;

const here = (path) => new URL(path, import.meta.url);
// What the Version screen says and offers: what each version changed that the server can go back past, and its buttons, once their workflow is there.
const notes = notesIn(readFileSync(here("CHANGELOG.md"), "utf8")).filter((one) => !tooOld(one.version));
const asks = existsSync(here(".github/workflows/version.yml"));

export default defineConfig({
	output: "server",
	adapter: cloudflare(),
	// Whoever signs in stays signed in for so long, also after the browser or the installed app is closed.
	session: { cookie: { maxAge: SIGNED_IN }, ttl: SIGNED_IN },
	integrations: [
		react(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			toolbar: false,
			admin: {
				siteName: "Flight",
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
					// Draws those screens (src/admin/). Without it, EmDash would, with its own tables.
					adminEntry: fileURLToPath(new URL("./src/admin/index.tsx", import.meta.url)),
					adminPages: adminPages(),
					adminWidgets: [{ id: "overview", title: "Flight", size: "full" }],
				},
				...(from ? [cloudflareEmail({ from: { email: from, name: sender } })] : []),
			],
		}),
	],
	vite: {
		plugins: [smallerScripts, flightFirst, fewIcons(adminPages().map(({ icon }) => icon))],
		define: {
			__FLIGHT_QUEUE__: JSON.stringify(Boolean(process.env.EMAIL_QUEUE)),
			__FLIGHT_REPOSITORY__: JSON.stringify(repository),
			__FLIGHT_ASKS__: JSON.stringify(asks),
			__FLIGHT_NOTES__: JSON.stringify(notes),
		},
	},
	devToolbar: { enabled: false },
});
