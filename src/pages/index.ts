/** The server's own address: the media kit for visitors, and the guide for whoever is signed in. */

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import { mediaKit } from "../flight/kit.ts";
import { type FlightEnv, kitOpened, tooMany } from "../flight/router.ts";
import { say } from "../flight/shell.ts";
import { metered } from "../flight/usage.ts";
import { guide } from "../guide.ts";

export const GET: APIRoute = async (context) => {
	const { request, url, locals } = context;
	if (locals.user) return guide(context, "");
	const bindings = env as unknown as FlightEnv;
	if (await tooMany(request, bindings, "sponsor")) return say(429, "Too many requests", "Wait a minute, then try again.");
	return mediaKit(
		metered(bindings.FLIGHT_DB, "pages"),
		url.searchParams.get("site"),
		Math.floor(Date.now() / 1000),
		url.origin,
		undefined,
		false,
		kitOpened(request, bindings.FLIGHT_DB),
	);
};
