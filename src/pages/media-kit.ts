/** The media kit as visitors see it, for whoever is signed in: also of a site that isn't open to sponsors yet. */

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import { mediaKit } from "../flight/kit.ts";
import type { FlightEnv } from "../flight/router.ts";
import { whoIs } from "../flight/staff.ts";
import { metered } from "../flight/usage.ts";

export const GET: APIRoute = async ({ url, locals, redirect }) => {
	if (!locals.user) return redirect(`/${url.search}`);
	const db = metered((env as unknown as FlightEnv).FLIGHT_DB, "admin");
	const person = await whoIs(db, locals.user);
	// Whoever has no job here sees no more than a visitor.
	return mediaKit(db, url.searchParams.get("site"), Math.floor(Date.now() / 1000), url.origin, person ?? undefined);
};
