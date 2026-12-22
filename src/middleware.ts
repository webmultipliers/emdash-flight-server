/**
 * The admin opens on Flight, not on EmDash's content dashboard. The first time
 * an administrator opens it, it is also set up for that: the blog this server
 * was installed with is removed (blog.ts), and the menu starts with Flight.
 *
 * An app that connects is offered Flight's tools, not the whole server.
 */

import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { removeBlog } from "./blog.ts";
import { csv, readAsked, report } from "./flight/report.ts";
import type { FlightEnv } from "./flight/router.ts";
import { PAGES } from "./flight/screens.ts";
import { load } from "./flight/store.ts";
import { dayIn } from "./flight/time.ts";

const ADMIN = "/_emdash/admin";
const ADMINISTRATOR = 50;

/** The menu each person starts with. They can change their own under Settings, Sidebars. */
const MENU = {
	version: 1,
	nav: { order: ["/", ...PAGES.map(({ view }) => `/plugins/flight/${view}`)], hidden: ["/content-types", "/byline-schema", "/plugins-manager", "/plugins/registry"] },
	editor: { order: [], hidden: [] },
};

/** Where an app such as Claude reads what it can ask for when it connects. EmDash offers everything, administering the server included. */
const OFFERS = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server/_emdash"];

/** All that Flight's tools need: themselves, and the pictures ads use. */
const SCOPES = ["mcp:tools:flight", "media:read", "media:write"];

let blogRemoved: Promise<void> | undefined;

/** The file a sponsor is sent, for the Reports screen's button. */
async function sponsorFile(url: URL): Promise<Response> {
	const db = (env as unknown as FlightEnv).FLIGHT_DB;
	const { sites, sponsors } = await load(db);
	const asked = readAsked(Object.fromEntries(url.searchParams), dayIn(Math.floor(Date.now() / 1000), sites[0]?.time_zone ?? "UTC"));
	const sponsor = sponsors.find((one) => one.id === asked.sponsor);
	if (!sponsor) return new Response("Choose a sponsor.", { status: 404 });
	const name = sponsor.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
	return new Response(csv(sponsor.name, await report(db, asked)), {
		headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="flight-${name || asked.sponsor}-${asked.from}-${asked.to}.csv"`, "Cache-Control": "no-store" },
	});
}

export const onRequest = defineMiddleware(async ({ request, url, locals, redirect }, next) => {
	const path = url.pathname.replace(/\/+$/, "");
	if (request.method === "GET" && OFFERS.includes(path)) {
		const offer = await next();
		return offer.ok ? new Response(JSON.stringify({ ...(await offer.json<object>()), scopes_supported: SCOPES }), offer) : offer;
	}
	if (request.method !== "GET" || !(path === ADMIN || path.startsWith(`${ADMIN}/`))) return next();
	const { emdash, user } = locals;
	if (!emdash || !user) return next();

	if (path === `${ADMIN}/flight-report.csv`) return user.role >= ADMINISTRATOR ? sponsorFile(url) : new Response(null, { status: 403 });

	try {
		if (user.role >= ADMINISTRATOR) await (blogRemoved ??= removeBlog(emdash.db, (env as unknown as { DB: D1Database }).DB));
		if (user.data?.adminLayout === undefined) await new UserRepository(emdash.db).setDataKey(user.id, "adminLayout", MENU);
	} catch (error) {
		// The admin still works. The next visit tries again.
		blogRemoved = undefined;
		console.error("Setting up the admin failed", error);
	}
	return path === ADMIN ? redirect(`${ADMIN}/plugins/flight/overview`) : next();
});
