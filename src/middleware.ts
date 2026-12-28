/**
 * The admin opens on Flight, not on EmDash's content dashboard, and each
 * person's menu leaves out what an ad server has no use for. It can be installed
 * as an app (install.ts).
 *
 * An app that connects is offered Flight's tools, not the whole server, and what
 * it asks for is kept (asked.ts).
 *
 * A picture that an ad uses can't be deleted, in the admin or by a tool.
 *
 * The backup is downloaded here, a new server made from one, and a file from
 * another ad server taken. An HTML ad's files are taken here too, and the ad shown.
 */

import { defineMiddleware } from "astro:middleware";
import { env, waitUntil } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { ADMINISTRATOR } from "./flight/alerts.ts";
import { answered, ASKED_AT } from "./flight/asked.ts";
import { booksFile } from "./flight/books.ts";
import { backup, isEmpty, MOST_FILE, restore } from "./flight/backup.ts";
import { frameAddress, hasCode, MOST_ZIP, SANDBOX, upload } from "./flight/html.ts";
import { MOST_FILE as MOST_TEMPLATES, readTemplates, templateFile } from "./flight/templates.ts";
import { TEMPLATES } from "./flight/screens/templates.ts";
import { exampleFile, MOST_IMPORT, readImport } from "./flight/import.ts";
import { settleAddress } from "./flight/address.ts";
import { fileOf, leaving } from "./flight/leave.ts";
import { keeps } from "./flight/library.ts";
import { csv, readAsked, report } from "./flight/report.ts";
import type { FlightEnv } from "./flight/router.ts";
import { EXPORT, LEAVE, RESTORE } from "./flight/screens/backup.ts";
import { EXAMPLE, GUIDE, IMPORT } from "./flight/screens/import.ts";
import { HTML_PAGE } from "./flight/screens/records.ts";
import { answersOn } from "./flight/approvals.ts";
import { FRAGMENT, LOOK_DAYS, lookToken } from "./flight/preview.ts";
import { onSites } from "./flight/sites.ts";
import { VERSIONS_PAGE, versionsPage } from "./flight/versions.ts";
import { load } from "./flight/load.ts";
import { canSee, permit, type Person, whoIs } from "./flight/staff.ts";
import { type Creative, Problem, save } from "./flight/store.ts";
import { VERSION } from "./flight/updates.ts";
import { metered } from "./flight/usage.ts";
import { installable } from "./install.ts";
import { menuFor } from "./menu.ts";
import { todayIn } from "./flight/today.ts";

const ADMIN = "/_emdash/admin";
/** Where an AI app reads what it can ask for when it connects. EmDash offers everything, administering the server included. */
const OFFERS = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server/_emdash"];

/** All that Flight's tools need: themselves, and the pictures ads use. */
const SCOPES = ["mcp:tools:flight", "media:read", "media:write"];

/** The file a sponsor is sent, for the Reports screen's button. */
async function sponsorFile(url: URL, db: D1Database, { sites: only }: Person): Promise<Response> {
	const now = Math.floor(Date.now() / 1000);
	const { sites, sponsors } = await load(db, { now, sites: only, ids: { sponsors: [Number(url.searchParams.get("sponsor")) || 0] } });
	const asked = readAsked(Object.fromEntries(url.searchParams), todayIn({ sites }, now).any);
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

/** A page as HTML. Its scripts name the word that this one answer lets run. */
type Html = (once: string) => string;

/** A page that takes a file, or that only says something. The file is sent as it is, because a form would hold it in memory twice. */
const filePage =
	({ title, before, after, label, accept, button, busy, failed, most, back }: Taking, form = true): Html =>
	(once) =>
		`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>:root{color-scheme:light dark}body{max-width:36rem;margin:3rem auto;padding:0 1.25rem;font:1rem/1.5 system-ui,sans-serif}h1{line-height:1.2}button{padding:.75rem 1.5rem;border:0;border-radius:.375rem;background:CanvasText;color:Canvas;font:inherit;font-weight:600}button:disabled{opacity:.6}input{display:block;margin:1rem 0;font:inherit;max-width:100%}</style></head>
<body><h1>${title}</h1>${before}${
			form
				? `
<form><label for="file">${label}</label><input id="file" type="file" accept="${accept}" required><button>${button}</button></form><p role="status"></p>
${after}
<script nonce="${once}">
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

const restorePage = (empty: boolean): Html =>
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

const importPage = (): Html =>
	filePage({
		title: "Import your bookings",
		before: `<p>Choose a spreadsheet with a row for each booking, saved as CSV (.csv), or a report of Google Ad Manager, Paved’s list of sponsorships, or a copy of Revive Adserver’s database as SQL (.sql). It takes a file of up to ${MOST_IMPORT / 1_000_000} MB.</p><p>The columns of your own spreadsheet can have any names and order. <a href="${EXAMPLE}">An example to fill in</a> needs no choosing afterwards.</p>`,
		after: "<p>Nothing is imported yet. You see first what the file would become.</p>",
		label: "The file",
		accept: ".csv,.tsv,.txt,.sql,text/csv,application/sql",
		button: "Read it",
		busy: "Reading. Keep this page open.",
		failed: "Something went wrong, and nothing was kept. Try again.",
		most: MOST_IMPORT,
		back: `${ADMIN}/plugins/flight/backup`,
	});

const PRIVATE = { "Cache-Control": "no-store" };
/** One of those pages. Nothing loads or runs on it but its own, and other websites only in the frames of a page that shows them. */
function page(html: Html, frames = "'self'"): Response {
	const once = crypto.randomUUID();
	return new Response(html(once), {
		headers: {
			...PRIVATE,
			"Content-Type": "text/html; charset=utf-8",
			"X-Frame-Options": "DENY",
			"Content-Security-Policy": `default-src 'none'; script-src 'nonce-${once}'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-src ${frames}; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
		},
	});
}
/** Where a sponsor's versions are shown: on a website, which can lead on to another address of its own. */
const WEBSITES = "https: http:";
const say = (status: number, message: string, next?: string): Response => Response.json({ ok: status === 200, message, next }, { status, headers: PRIVATE });

/** Why a file isn't taken, or null. Another website can't send this header, or its own address. */
function refusal(request: Request, url: URL, most: number): Response | null {
	if (request.headers.get("X-EmDash-Request") !== "1" || request.headers.get("Origin") !== url.origin)
		return say(403, "Send the file from this server’s own page.");
	return Number(request.headers.get("Content-Length") ?? Infinity) > most ? say(413, "That file is too large.") : null;
}

/** Keep what a file from another ad server says. The Backup and import screen shows it. */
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

/** What a new Revive would get, and what it wouldn't, or the file itself. */
async function forLeaving(url: URL, whole: boolean): Promise<Response> {
	const now = Math.floor(Date.now() / 1000);
	const { FLIGHT_DB: db, DB: library } = env as unknown as Bindings;
	const { sql, made, left } = await leaving(db, await settleAddress(db, library, url.origin), now);
	if (whole)
		return new Response(sql, {
			headers: { ...PRIVATE, "Content-Type": "application/sql; charset=utf-8", "Content-Disposition": `attachment; filename="${fileOf(now)}"` },
		});
	return page(
		filePage(
			{
				title: "Move to Revive Adserver",
				before: `<p>A file for the database of a new, empty Revive: ${made.map(({ what, many }) => `${what.toLowerCase()} ${many.toLocaleString("en-US")}`).join(", ")}. Nothing changes here, and every campaign in it is paused or over.</p><p><a href="${LEAVE}.sql" download>Download the file</a></p><p>It has your sponsors’ contact details in it, so keep it to yourself. <a href="${GUIDE}#leaving-for-revive-adserver">How to load it into Revive</a></p><h2>What doesn’t go along, or goes along changed</h2><p>The file has this list too.</p><ul>${left.map(({ what, why }) => `<li><strong>${esc(what)}</strong>: ${esc(why)}</li>`).join("")}</ul>`,
				...{ after: "", label: "", accept: "", button: "", busy: "", failed: "", most: 0 },
				back: `${ADMIN}/plugins/flight/backup`,
			},
			false,
		),
	);
}

const templatesPage = (): Html =>
	filePage({
		title: "Bring templates from a file",
		before: "<p>Choose a file that was downloaded under Templates, on this server or another one.</p>",
		after:
			"<p>Nothing is used yet. You read each one first, and then keep it or delete it. Pictures don’t come along: they stay on the server they are on.</p>",
		label: "The file",
		accept: ".json,application/json",
		button: "Read it",
		busy: "Reading. Keep this page open.",
		failed: "Something went wrong, and nothing was kept. Try again.",
		most: MOST_TEMPLATES,
		back: `${ADMIN}/plugins/flight/templates`,
	});

/** Give out templates as a file, to whoever works on every site, and take one from an administrator. */
async function templating(request: Request, url: URL, user: { id: string; role: number; email: string }): Promise<Response> {
	const db = (env as unknown as Bindings).FLIGHT_DB;
	const person = await whoIs(db, user);
	if (!person || !canSee(person, "templates")) return new Response(null, { status: 403 });
	const id = url.searchParams.get("id");
	try {
		if (request.method === "GET" && id !== null) {
			const { name, text } = await templateFile(db, Number(id));
			return new Response(text, {
				headers: { ...PRIVATE, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
			});
		}
		if (person.job !== undefined) return new Response(null, { status: 403 });
		if (request.method === "GET") return page(templatesPage());
		const refused = refusal(request, url, MOST_TEMPLATES);
		if (refused) return refused;
		await readTemplates(db, new Uint8Array(await request.arrayBuffer()), { name: user.email, via: "screen" }, Math.floor(Date.now() / 1000));
		return say(200, "Read. Opening what is in it.", `${ADMIN}/plugins/flight/templates`);
	} catch (error) {
		if (error instanceof Problem) return request.method === "POST" ? say(422, error.message) : new Response(error.message, { status: 404 });
		console.error("[flight] A file with templates couldn't be handled:", error);
		return say(500, "Something went wrong, and nothing was kept. Try again.");
	}
}

const esc = (value: string): string => value.replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** An HTML ad as it is, in the frame a website shows it in, and the form for its files. */
const htmlPage =
	(ad: Creative): Html =>
	(once) => {
		const [width, height] = ad.size ? ad.size.split("x") : ["100%", "150"];
		const shown = hasCode(ad)
			? `<p>${ad.size ? `${width} × ${height}` : "As wide as its slot"}. Nothing here is counted.</p>
<iframe title="${esc(ad.alt || "The ad")}" sandbox="${SANDBOX}" referrerpolicy="no-referrer" scrolling="no" width="${width}" height="${height}" style="border:0;color-scheme:light" src="${esc(frameAddress("", ad.code ?? "", ad.url))}"></iframe>${
					ad.size
						? ""
						: `<script nonce="${once}">addEventListener("message", ({ source, data }) => { const frame = document.querySelector("iframe"); if (source === frame.contentWindow && data?.step === "height") frame.height = Math.min(1200, data.height); });</script>`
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
		})(once);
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
		const { values, left } = await upload(db, bucket, new Uint8Array(await request.arrayBuffer()), now, ad.companies);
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

/** The versions of an ad that wait, beside it as it is, for whoever can answer them. */
async function versions(url: URL, user: { id: string; role: number; email: string }): Promise<Response> {
	const db = (env as unknown as Bindings).FLIGHT_DB;
	const now = Math.floor(Date.now() / 1000);
	const id = Number(url.searchParams.get("creative"));
	const person = await whoIs(db, user);
	if (!person) return new Response(null, { status: 403 });
	try {
		const all = Number.isInteger(id) && id > 0 ? await load(db, { now, sites: person.sites, ids: { creatives: [id] } }) : undefined;
		const ad = all?.creatives.find((one) => one.id === id);
		if (!all || !ad) return new Response("There is no such ad.", { status: 404 });
		await permit(db, person, { type: "form_submit", action_id: `save:creatives:${id}`, values: {} }, now);
		const domain = all.sites.find((site) => site.enabled)?.domains[0];
		const address = (url.searchParams.get("page") ?? "").trim() || ad.preview_page || (domain ? `https://${domain}/` : "");
		const waiting = (await answersOn(db, id)).filter((one) => one.creative_id === id && one.status === "new").sort((one, other) => one.id - other.id);
		if (!onSites(all.sites, address)) return page(() => versionsPage(ad, waiting, [], address, "", "Use the full address of a page on one of your sites."));
		const ends = now + LOOK_DAYS * 86400;
		const at = (token: string) => `${address.split("#")[0]}#${FRAGMENT}=${token}`;
		const sights = [
			{ name: "As it is now", address: at(await lookToken(db, "c", id, ends)) },
			...(await Promise.all(
				waiting.map(async (one) => ({
					name: waiting.length > 1 ? `Version ${one.version}` : "As they want it",
					address: at(await lookToken(db, "a", one.id, ends)),
				})),
			)),
		];
		return page(() => versionsPage(ad, waiting, sights, address, url.searchParams.get("on") ?? ""), WEBSITES);
	} catch (error) {
		if (error instanceof Problem) return new Response(error.message, { status: 403 });
		throw error;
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

/** Where EmDash's admin sends the file that takes a picture's place. */
const REPLACE = /^\/_emdash\/api\/media\/[^/]+\/replace$/;

/**
 * EmDash has no hook before a picture is deleted, so its own function for it is
 * wrapped: the admin and the MCP tool both go through it. When Flight's records
 * can't be read, nothing is deleted. False when EmDash has no such function any
 * more, so that nothing could be wrapped.
 */
function keepPictures(emdash: NonNullable<App.Locals["emdash"]>): boolean {
	const { handleMediaGet, handleMediaDelete } = emdash;
	if (!handleMediaGet || !handleMediaDelete) return false;
	emdash.handleMediaDelete = async (id) => {
		const found = await handleMediaGet(id);
		const kept = found.success ? await keeps((env as unknown as FlightEnv).FLIGHT_DB, found.data.item.storageKey) : null;
		return kept ? { success: false, error: { code: "CONFLICT", message: kept } } : handleMediaDelete(id);
	};
	return true;
}

/**
 * EmDash can put another file in a picture's place, under the same key. An ad
 * that uses it would change with no word in its changes and without its
 * sponsor's yes, and browsers would keep the old one for a year. EmDash looks
 * the picture up before it does so, and is told no there.
 */
function keepFile(emdash: NonNullable<App.Locals["emdash"]>): void {
	const { handleMediaGet } = emdash;
	if (!handleMediaGet) return;
	emdash.handleMediaGet = async (id) => {
		const found = await handleMediaGet(id);
		const kept = found.success ? await keeps((env as unknown as FlightEnv).FLIGHT_DB, found.data.item.storageKey, "replaced") : null;
		return kept ? { success: false, error: { code: "CONFLICT", message: kept } } : found;
	};
}

/** Whether a request deletes a picture, in the admin or as a tool. Only asked when it can't be seen from EmDash's function. */
const deletesPicture = async (request: Request, path: string): Promise<boolean> =>
	request.method === "DELETE"
		? path.startsWith("/_emdash/api/media/")
		: path === "/_emdash/api/mcp" && (await request.clone().text()).includes('"media_delete"');

export const onRequest = defineMiddleware(async ({ request, url, locals, redirect }, next) => {
	const path = url.pathname.replace(/\/+$/, "");
	if (locals.emdash && ["DELETE", "POST"].includes(request.method) && !keepPictures(locals.emdash) && (await deletesPicture(request, path))) {
		console.error("[flight] EmDash has no function to wrap that deletes a picture, so none is deleted.");
		const message = "Pictures can’t be deleted in this version, because Flight can’t see whether an ad uses one. A newer version may put this right.";
		return Response.json({ success: false, error: { code: "NOT_CONFIGURED", message } }, { status: 503 });
	}
	if (locals.emdash && request.method === "PUT" && REPLACE.test(path)) keepFile(locals.emdash);
	if (request.method === "GET" && OFFERS.includes(path)) {
		const offer = await next();
		return offer.ok ? new Response(JSON.stringify({ ...(await offer.json<object>()), scopes_supported: SCOPES }), offer) : offer;
	}
	const { emdash, user } = locals;
	if (path === ASKED_AT && request.method === "POST" && emdash && user) {
		const { FLIGHT_DB, DB: library } = env as unknown as Bindings;
		return answered(request, { db: metered(FLIGHT_DB, "admin"), library, who: user.email, later: waitUntil }, next);
	}
	if (path === EXAMPLE && request.method === "GET" && emdash && user)
		return user.role >= ADMINISTRATOR
			? new Response(await exampleFile((env as unknown as Bindings).FLIGHT_DB, Math.floor(Date.now() / 1000)), {
					headers: { ...PRIVATE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="bookings.csv"' },
				})
			: new Response(null, { status: 403 });
	if (path === IMPORT && ["GET", "POST"].includes(request.method) && emdash && user)
		return user.role >= ADMINISTRATOR ? reading(request, url, user) : new Response(null, { status: 403 });
	if ((path === LEAVE || path === `${LEAVE}.sql`) && request.method === "GET" && emdash && user)
		return user.role >= ADMINISTRATOR ? forLeaving(url, path !== LEAVE) : new Response(null, { status: 403 });
	if (path === TEMPLATES && ["GET", "POST"].includes(request.method) && emdash && user) return templating(request, url, user);
	if (path === HTML_PAGE && ["GET", "POST"].includes(request.method) && emdash && user) return htmlAd(request, url, user);
	if (path === VERSIONS_PAGE && request.method === "GET" && emdash && user) return versions(url, user);
	if (path === RESTORE && ["GET", "POST"].includes(request.method) && emdash && user)
		return user.role >= ADMINISTRATOR ? restoring(request, url) : new Response(null, { status: 403 });
	if (request.method !== "GET" || !(path === ADMIN || path.startsWith(`${ADMIN}/`))) return next();
	if (!emdash || !user) return installable(await next());
	if (path === EXPORT) return user.role >= ADMINISTRATOR ? backupFile() : new Response(null, { status: 403 });

	if (path === `${ADMIN}/flight-report.csv`) {
		const db = (env as unknown as FlightEnv).FLIGHT_DB;
		const person = await whoIs(db, user);
		return person ? sponsorFile(url, db, person) : new Response(null, { status: 403 });
	}

	if (path === `${ADMIN}/flight-books.csv`) {
		if (user.role < ADMINISTRATOR) return new Response(null, { status: 403 });
		const file = await booksFile((env as unknown as FlightEnv).FLIGHT_DB, url.searchParams, Math.floor(Date.now() / 1000));
		if (typeof file === "string") return new Response(file, { status: 404 });
		return new Response(file.text, {
			headers: {
				"Content-Type": "text/csv; charset=utf-8",
				"Content-Disposition": `attachment; filename="${file.name}"`,
				"Cache-Control": "no-store",
			},
		});
	}

	try {
		const menu = menuFor(user);
		if (menu) await new UserRepository(emdash.db).setDataKey(user.id, "adminLayout", menu);
	} catch (error) {
		// The admin still works. The next visit tries again.
		console.error("Setting up the menu failed", error);
	}
	return path === ADMIN ? redirect(`${ADMIN}/plugins/flight/overview`) : installable(await next());
});
