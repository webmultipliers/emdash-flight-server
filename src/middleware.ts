/**
 * The admin opens on Flight, not on EmDash's content dashboard, and each
 * person's menu starts with Flight.
 *
 * An app that connects is offered Flight's tools, not the whole server.
 *
 * A picture that an ad uses can't be deleted, in the admin or by a tool.
 *
 * The backup is downloaded here, a new server made from one, and a file from
 * another ad server taken. An HTML ad's files are taken here too, and the ad shown.
 */

import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { ADMINISTRATOR } from "./flight/alerts.ts";
import { backup, isEmpty, MOST_FILE, restore } from "./flight/backup.ts";
import { frameAddress, hasCode, MOST_ZIP, SANDBOX, upload } from "./flight/html.ts";
import { MOST_IMPORT, readImport } from "./flight/import.ts";
import { keeps } from "./flight/library.ts";
import { csv, readAsked, report } from "./flight/report.ts";
import type { FlightEnv } from "./flight/router.ts";
import { EXPORT, RESTORE } from "./flight/screens/backup.ts";
import { IMPORT } from "./flight/screens/import.ts";
import { HTML_PAGE } from "./flight/screens/records.ts";
import { PAGES } from "./flight/screens.ts";
import { load } from "./flight/load.ts";
import { permit, type Person, whoIs } from "./flight/staff.ts";
import { type Creative, Problem, save } from "./flight/store.ts";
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

/** What a page that takes a file says, and how large the file can be. */
interface Taking {
	title: string;
	/** Paragraphs above and below the form, as HTML. */
	before: string;
	after: string;
	label: string;
	accept: string;
	button: string;
	/** While it works, and when it fails. */
	busy: string;
	failed: string;
	most: number;
	back: string;
}

/** A page that takes a file, or that only says something. The file is sent as it is, because a form would hold it in memory twice. */
const filePage = ({ title, before, after, label, accept, button, busy, failed, most, back }: Taking, form = true): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>:root{color-scheme:light dark}body{max-width:36rem;margin:3rem auto;padding:0 1.25rem;font:1rem/1.5 system-ui,sans-serif}h1{line-height:1.2}button{padding:.75rem 1.5rem;border:0;border-radius:.375rem;background:CanvasText;color:Canvas;font:inherit;font-weight:600}button:disabled{opacity:.6}input{display:block;margin:1rem 0;font:inherit;max-width:100%}</style></head>
<body><h1>${title}</h1>${before}${
	form
		? `
<form><label for="file">${label}</label><input id="file" type="file" accept="${accept}" required><button>${button}</button></form><p role="status"></p>
${after}
<script>
const form = document.querySelector("form"), said = document.querySelector("[role=status]"), button = form.querySelector("button");
form.addEventListener("submit", async (event) => {
	event.preventDefault();
	const file = document.getElementById("file").files[0];
	if (file.size > ${most}) { said.textContent = "That file is too large."; return; }
	button.disabled = true;
	said.textContent = "${busy}";
	try {
		const answer = await fetch(location.href, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-EmDash-Request": "1" }, body: file });
		const { ok, message, next } = await answer.json();
		said.textContent = message;
		if (next) location.href = next;
		if (ok) form.remove(); else button.disabled = false;
	} catch {
		said.textContent = "${failed}";
		button.disabled = false;
	}
});
</script>`
		: ""
}<p><a href="${back}">Back to the admin</a></p></body></html>`;

const restorePage = (empty: boolean): string =>
	filePage(
		{
			title: "Restore a backup",
			before: empty
				? `<p>This server becomes the one in the file: its sites, sponsors, orders, counts and pictures. It takes a file of up to ${MOST_FILE / 1_000_000} MB.</p>`
				: "<p>This server has records already. A backup can only become a server with nothing in it.</p>",
			after: "<p>Afterwards, change the server’s address in the script on each of your websites.</p>",
			label: "The backup, a .zip file",
			accept: ".zip,application/zip",
			button: "Restore it",
			busy: "Restoring. Keep this page open.",
			failed: "Something went wrong, and no records were kept. Try again.",
			most: MOST_FILE,
			back: `${ADMIN}/plugins/flight/overview`,
		},
		empty,
	);

const importPage = (): string =>
	filePage({
		title: "Import from another ad server",
		before: `<p>Choose WordPress’s export (.xml) for the FreeWP Flight plugin, or Revive’s database as SQL (.sql). It takes a file of up to ${MOST_IMPORT / 1_000_000} MB.</p>`,
		after: "<p>Nothing is imported yet. You see first what the file would become.</p>",
		label: "The file",
		accept: ".xml,.sql,text/xml,application/sql",
		button: "Read it",
		busy: "Reading. Keep this page open.",
		failed: "Something went wrong, and nothing was kept. Try again.",
		most: MOST_IMPORT,
		back: `${ADMIN}/plugins/flight/backup`,
	});

const PRIVATE = { "Cache-Control": "no-store" };
const page = (html: string): Response => new Response(html, { headers: { ...PRIVATE, "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY" } });
const say = (status: number, message: string, next?: string): Response => Response.json({ ok: status === 200, message, next }, { status, headers: PRIVATE });

/** Why a file isn't taken, or null. Another website can't send this header, or its own address. */
function refusal(request: Request, url: URL, most: number): Response | null {
	if (request.headers.get("X-EmDash-Request") !== "1" || request.headers.get("Origin") !== url.origin)
		return say(403, "Send the file from this server’s own page.");
	return Number(request.headers.get("Content-Length") ?? Infinity) > most ? say(413, "That file is too large.") : null;
}

/** Keep what a file from another ad server says. The Backup screen shows it. */
async function reading(request: Request, url: URL, user: { email: string }): Promise<Response> {
	if (request.method === "GET") return page(importPage());
	const refused = refusal(request, url, MOST_IMPORT);
	if (refused) return refused;
	try {
		const file = new Uint8Array(await request.arrayBuffer());
		await readImport((env as unknown as Bindings).FLIGHT_DB, file, { name: user.email, via: "screen" }, Math.floor(Date.now() / 1000));
		return say(200, "Read. Opening what it would become.", `${ADMIN}/plugins/flight/backup`);
	} catch (error) {
		if (error instanceof Problem) return say(422, error.message);
		console.error("[flight] A file to import couldn't be read:", error);
		return say(500, "Something went wrong, and nothing was kept. Try again.");
	}
}

const esc = (value: string): string => value.replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** An HTML ad as it is, in the frame a website shows it in, and the form for its files. */
const htmlPage = (ad: Creative): string => {
	const [width, height] = ad.size ? ad.size.split("x") : ["100%", "150"];
	const shown = hasCode(ad)
		? `<p>${ad.size ? `${width} × ${height}` : "As wide as its slot"}. Nothing here is counted.</p>
<iframe title="${esc(ad.alt || "The ad")}" sandbox="${SANDBOX}" referrerpolicy="no-referrer" scrolling="no" width="${width}" height="${height}" style="border:0;color-scheme:light" src="${esc(frameAddress("", ad.code ?? "", ad.url))}"></iframe>${
				ad.size
					? ""
					: `<script>addEventListener("message", ({ source, data }) => { const frame = document.querySelector("iframe"); if (source === frame.contentWindow && data?.step === "height") frame.height = Math.min(1200, data.height); });</script>`
			}`
		: "";
	return filePage({
		title: esc(ad.name || ad.alt || `Creative ${ad.id}`),
		before: `${shown}<h2>${shown ? "Upload another" : "Upload its files"}</h2><p>A zip file with one HTML page and its scripts, styles and pictures, as Google Web Designer, Adobe Animate and agencies make them, or only the page. Up to ${MOST_ZIP / 1_000_000} MB.</p>`,
		after: `<p>${shown ? "It takes the place of the ad as it is now, everywhere it runs." : "You see it here before it runs."}</p>`,
		label: "The file",
		accept: ".zip,.html,.htm,application/zip,text/html",
		button: "Upload it",
		busy: "Uploading. Keep this page open.",
		failed: "Something went wrong, and the ad is as it was. Try again.",
		most: MOST_ZIP,
		back: `${ADMIN}/plugins/flight/creatives`,
	});
};

/** Show an HTML ad, and take its files, from whoever can change it. */
async function htmlAd(request: Request, url: URL, user: { id: string; role: number; email: string }): Promise<Response> {
	const { FLIGHT_DB: db, MEDIA: bucket } = env as unknown as Bindings;
	const now = Math.floor(Date.now() / 1000);
	const id = Number(url.searchParams.get("creative"));
	const person = await whoIs(db, user);
	if (!person) return new Response(null, { status: 403 });
	const posted = request.method === "POST";
	if (posted) {
		const refused = refusal(request, url, MOST_ZIP);
		if (refused) return refused;
	}
	try {
		const find = async () =>
			Number.isInteger(id) && id > 0
				? (await load(db, { now, sites: person.sites, ids: { creatives: [id] } })).creatives.find((one) => one.id === id && one.format === "html")
				: undefined;
		const ad = await find();
		if (!ad) return posted ? say(404, "That HTML ad is gone.") : new Response("There is no such HTML ad.", { status: 404 });
		await permit(db, person, { type: "form_submit", action_id: `save:creatives:${id}`, values: {} }, now);
		if (!posted) return page(htmlPage(ad));
		if (ad.archived) throw new Problem("This creative is archived. Bring it back first.");
		const { values, left } = await upload(db, bucket, new Uint8Array(await request.arrayBuffer()), now);
		await save(db, "creatives", id, values, { name: user.email, via: "screen", sites: person.sites }, now);
		return left.length === 0
			? say(200, "Uploaded. Showing it.", `${HTML_PAGE}?creative=${id}`)
			: say(
					200,
					`Uploaded. Left out, because an ad can’t use them: ${left.slice(0, 10).join(", ")}${left.length > 10 ? " and more" : ""}. Reload this page to see the ad.`,
				);
	} catch (error) {
		if (error instanceof Problem) return posted ? say(422, error.message) : new Response(error.message, { status: 403 });
		console.error("[flight] An HTML ad couldn't be taken:", error);
		return posted ? say(500, "Something went wrong, and the ad is as it was. Try again.") : new Response("Something went wrong. Try again.", { status: 500 });
	}
}

async function restoring(request: Request, url: URL): Promise<Response> {
	const { FLIGHT_DB: db, DB: library, MEDIA: bucket } = env as unknown as Bindings;
	if (request.method === "GET") return page(restorePage(await isEmpty(db)));
	const refused = refusal(request, url, MOST_FILE);
	if (refused) return refused;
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
	if (path === IMPORT && ["GET", "POST"].includes(request.method) && emdash && user)
		return user.role >= ADMINISTRATOR ? reading(request, url, user) : new Response(null, { status: 403 });
	if (path === HTML_PAGE && ["GET", "POST"].includes(request.method) && emdash && user) return htmlAd(request, url, user);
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
