/**
 * The admin opens on Flight, not on EmDash's content dashboard. The first time
 * an administrator opens it, it is also set up for that: the blog this server
 * was installed with is removed (blog.ts), and the menu starts with Flight.
 */

import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { UserRepository } from "emdash";

import { removeBlog } from "./blog.ts";
import { PAGES } from "./flight/screens.ts";

const ADMIN = "/_emdash/admin";
const ADMINISTRATOR = 50;

/** The menu each person starts with. They can change their own under Settings, Sidebars. */
const MENU = {
	version: 1,
	nav: { order: ["/", ...PAGES.map(({ view }) => `/plugins/flight/${view}`)], hidden: ["/content-types", "/byline-schema", "/plugins-manager", "/plugins/registry"] },
	editor: { order: [], hidden: [] },
};

let blogRemoved: Promise<void> | undefined;

export const onRequest = defineMiddleware(async ({ request, url, locals, redirect }, next) => {
	const path = url.pathname.replace(/\/+$/, "");
	if (request.method !== "GET" || !(path === ADMIN || path.startsWith(`${ADMIN}/`))) return next();
	const { emdash, user } = locals;
	if (!emdash || !user) return next();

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
