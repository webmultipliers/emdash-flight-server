/**
 * The admin opens on Flight, not on EmDash's content dashboard, and each
 * person's menu starts with Flight.
 *
 * An app that connects is offered Flight's tools, not the whole server.
 *
 * A picture that an ad uses can't be deleted, in the admin or by a tool.
 *
 * The backup is downloaded here, and a new server made from one.
 */

import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { ADMINISTRATOR } from "./flight/alerts.ts";
import { backup, isEmpty, MOST_FILE, restore } from "./flight/backup.ts";
import { keeps } from "./flight/library.ts";
import { csv, readAsked, report } from "./flight/report.ts";
import type { FlightEnv } from "./flight/router.ts";
import { EXPORT, RESTORE } from "./flight/screens/backup.ts";
import { PAGES } from "./flight/screens.ts";
import { load } from "./flight/load.ts";
import { type Person, whoIs } from "./flight/staff.ts";
import { Problem } from "./flight/store.ts";
import { dayIn } from "./flight/time.ts";
import { VERSION } from "./flight/updates.ts";

const ADMIN = "/_emdash/admin";
/** What only an administrator can open. */
const THEIRS = ["/plugins/flight/staff", "/plugins/flight/backup", "/plugins/flight/connections", "/plugins/flight/claude"];

/** The menu each person starts with. They can change their own under Settings, Sidebars. */
const MENU = {
	version: 1,
	nav: {
		order: ["/", ...PAGES.map(({ view }) => `/plugins/flight/${view}`)],
		hidden: ["/content-types", "/taxonomies/category", "/taxonomies/tag", "/byline-schema", "/plugins-manager", "/plugins/registry"],
	},
	editor: { order: [], hidden: [] },
};

/** Where an app such as Claude reads what it can ask for when it connects. EmDash offers everything, administering the server included. */
const OFFERS = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server/_emdash"];

/** All that Flight's tools need: themselves, and the pictures ads use. */
const SCOPES = ["mcp:tools:flight", "media:read", "media:write"];

/** The file a sponsor is sent, for the Reports screen's button. */
async function sponsorFile(url: URL, db: D1Database, { sites: only }: Person): Promise<Response> {
	const now = Math.floor(Date.now() / 1000);
	const { sites, sponsors } = await load(db, { now, sites: only, ids: { sponsors: [Number(url.searchParams.get("sponsor")) || 0] } });
	const asked = readAsked(Object.fromEntries(url.searchParams), dayIn(now, sites[0]?.time_zone ?? "UTC"));
	const sponsor = sponsors.find((one) => one.id === asked.sponsor);
	if (!sponsor) return new Response("Choose a sponsor.", { status: 404 });
	const name = sponsor.name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return new Response(csv(sponsor.name, await report(db, asked, only)), {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="flight-${name || asked.sponsor}-${asked.from}-${asked.to}.csv"`,
			"Cache-Control": "no-store",
		},
	});
}

type Bindings = FlightEnv & { DB: D1Database };

async function backupFile(): Promise<Response> {
	const { FLIGHT_DB: db, DB: library, MEDIA: bucket } = env as unknown as Bindings;
	const now = Math.floor(Date.now() / 1000);
	return new Response(await backup(db, library, bucket, VERSION, now), {
		headers: {
			"Content-Type": "application/zip",
			"Content-Disposition": `attachment; filename="flight-backup-${new Date(now * 1000).toISOString().slice(0, 10)}.zip"`,
			"Cache-Control": "no-store",
		},
	});
}

/** The page that takes a backup. The file is sent as it is, because a form would hold it in memory twice. */
const restorePage = (empty: boolean): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Restore a backup</title>
<style>:root{color-scheme:light dark}body{max-width:36rem;margin:3rem auto;padding:0 1.25rem;font:1rem/1.5 system-ui,sans-serif}h1{line-height:1.2}button{padding:.75rem 1.5rem;border:0;border-radius:.375rem;background:CanvasText;color:Canvas;font:inherit;font-weight:600}button:disabled{opacity:.6}input{display:block;margin:1rem 0;font:inherit;max-width:100%}</style></head>
<body><h1>Restore a backup</h1>${
	empty
		? `<p>This server becomes the one in the file: its sites, sponsors, orders, counts and pictures. It takes a file of up to ${MOST_FILE / 1_000_000} MB.</p>
<form><label for="file">The backup, a .zip file</label><input id="file" type="file" accept=".zip,application/zip" required><button>Restore it</button></form><p role="status"></p>
<p>Afterwards, change the server’s address in the script on each of your websites.</p>
<script>
const form = document.querySelector("form"), said = document.querySelector("[role=status]"), button = form.querySelector("button");
form.addEventListener("submit", async (event) => {
	event.preventDefault();
	const file = document.getElementById("file").files[0];
	if (file.size > ${MOST_FILE}) { said.textContent = "That file is too large."; return; }
	button.disabled = true;
	said.textContent = "Restoring. Keep this page open.";
	try {
		const answer = await fetch(location.href, { method: "POST", headers: { "Content-Type": "application/zip", "X-EmDash-Request": "1" }, body: file });
		const { ok, message } = await answer.json();
		said.textContent = message;
		if (ok) form.remove(); else button.disabled = false;
	} catch {
		said.textContent = "Something went wrong, and no records were kept. Try again.";
		button.disabled = false;
	}
});
</script>`
		: "<p>This server has records already. A backup can only become a server with nothing in it.</p>"
}<p><a href="${ADMIN}/plugins/flight/overview">Back to the admin</a></p></body></html>`;

async function restoring(request: Request, url: URL): Promise<Response> {
	const { FLIGHT_DB: db, DB: library, MEDIA: bucket } = env as unknown as Bindings;
	const headers = { "Cache-Control": "no-store" };
	if (request.method === "GET")
		return new Response(restorePage(await isEmpty(db)), { headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY" } });
	const say = (status: number, message: string) => Response.json({ ok: status === 200, message }, { status, headers });
	// Another website can't send this header, or its own address.
	if (request.headers.get("X-EmDash-Request") !== "1" || request.headers.get("Origin") !== url.origin)
		return say(403, "Send the file from this server’s own page.");
	if (Number(request.headers.get("Content-Length") ?? Infinity) > MOST_FILE) return say(413, "That file is too large.");
	try {
		const { records, pictures, missing } = await restore(db, library, bucket, new Uint8Array(await request.arrayBuffer()), Math.floor(Date.now() / 1000));
		const count = (many: number) => `${many.toLocaleString("en-US")} ${many === 1 ? "picture" : "pictures"}`;
		return say(
			200,
			`Restored: ${records.toLocaleString("en-US")} records and counts, and ${count(pictures)}.${missing > 0 ? ` Not in the file: ${count(missing)}.` : ""}`,
		);
	} catch (error) {
		if (error instanceof Problem) return say(422, error.message);
		console.error("[flight] A backup couldn't be restored:", error);
		return say(500, "Something went wrong, and no records were kept. Pictures may be in the media library already. Try again with the same file.");
	}
}

/**
 * EmDash has no hook before a picture is deleted, so its own function for it is
 * wrapped: the admin and the MCP tool both go through it. When Flight's records
 * can't be read, nothing is deleted.
 */
function keepPictures(emdash: NonNullable<App.Locals["emdash"]>): void {
	const { handleMediaGet, handleMediaDelete } = emdash;
	if (!handleMediaGet || !handleMediaDelete) return;
	emdash.handleMediaDelete = async (id) => {
		const found = await handleMediaGet(id);
		const kept = found.success ? await keeps((env as unknown as FlightEnv).FLIGHT_DB, found.data.item.storageKey) : null;
		return kept ? { success: false, error: { code: "CONFLICT", message: kept } } : handleMediaDelete(id);
	};
}

export const onRequest = defineMiddleware(async ({ request, url, locals, redirect }, next) => {
	const path = url.pathname.replace(/\/+$/, "");
	if (locals.emdash && ["DELETE", "POST"].includes(request.method)) keepPictures(locals.emdash);
	if (request.method === "GET" && OFFERS.includes(path)) {
		const offer = await next();
		return offer.ok ? new Response(JSON.stringify({ ...(await offer.json<object>()), scopes_supported: SCOPES }), offer) : offer;
	}
	const { emdash, user } = locals;
	if (path === RESTORE && ["GET", "POST"].includes(request.method) && emdash && user)
		return user.role >= ADMINISTRATOR ? restoring(request, url) : new Response(null, { status: 403 });
	if (request.method !== "GET" || !(path === ADMIN || path.startsWith(`${ADMIN}/`))) return next();
	if (!emdash || !user) return next();
	if (path === EXPORT) return user.role >= ADMINISTRATOR ? backupFile() : new Response(null, { status: 403 });

	if (path === `${ADMIN}/flight-report.csv`) {
		const db = (env as unknown as FlightEnv).FLIGHT_DB;
		const person = await whoIs(db, user);
		return person ? sponsorFile(url, db, person) : new Response(null, { status: 403 });
	}

	try {
		if (user.data?.adminLayout === undefined)
			await new UserRepository(emdash.db).setDataKey(
				user.id,
				"adminLayout",
				user.role >= ADMINISTRATOR ? MENU : { ...MENU, nav: { ...MENU.nav, hidden: [...MENU.nav.hidden, ...THEIRS] } },
			);
	} catch (error) {
		// The admin still works. The next visit tries again.
		console.error("Setting up the menu failed", error);
	}
	return path === ADMIN ? redirect(`${ADMIN}/plugins/flight/overview`) : next();
});
