/**
 * The admin opens on Flight, not on EmDash's content dashboard, and each
 * person's menu starts with Flight.
 *
 * An app that connects is offered Flight's tools, not the whole server.
 *
 * A picture that an ad uses can't be deleted, in the admin or by a tool.
 */

import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { ADMINISTRATOR } from "./flight/alerts.ts";
import { keeps } from "./flight/library.ts";
import { csv, readAsked, report } from "./flight/report.ts";
import type { FlightEnv } from "./flight/router.ts";
import { PAGES } from "./flight/screens.ts";
import { load } from "./flight/store.ts";
import { dayIn } from "./flight/time.ts";

const ADMIN = "/_emdash/admin";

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
async function sponsorFile(url: URL): Promise<Response> {
	const db = (env as unknown as FlightEnv).FLIGHT_DB;
	const { sites, sponsors } = await load(db);
	const asked = readAsked(Object.fromEntries(url.searchParams), dayIn(Math.floor(Date.now() / 1000), sites[0]?.time_zone ?? "UTC"));
	const sponsor = sponsors.find((one) => one.id === asked.sponsor);
	if (!sponsor) return new Response("Choose a sponsor.", { status: 404 });
	const name = sponsor.name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return new Response(csv(sponsor.name, await report(db, asked)), {
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="flight-${name || asked.sponsor}-${asked.from}-${asked.to}.csv"`,
			"Cache-Control": "no-store",
		},
	});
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
	if (request.method !== "GET" || !(path === ADMIN || path.startsWith(`${ADMIN}/`))) return next();
	const { emdash, user } = locals;
	if (!emdash || !user) return next();

	if (path === `${ADMIN}/flight-report.csv`) return user.role >= ADMINISTRATOR ? sponsorFile(url) : new Response(null, { status: 403 });

	try {
		if (user.data?.adminLayout === undefined) await new UserRepository(emdash.db).setDataKey(user.id, "adminLayout", MENU);
	} catch (error) {
		// The admin still works. The next visit tries again.
		console.error("Setting up the menu failed", error);
	}
	return path === ADMIN ? redirect(`${ADMIN}/plugins/flight/overview`) : next();
});
