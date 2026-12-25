/** Who asks for a page of the guide, and what it is made of (flight/handbook.ts). */

import type { APIContext } from "astro";
import { env } from "cloudflare:workers";

import { docs } from "./docs.ts";
import { mainOf } from "./flight/address.ts";
import { handbook, noJob } from "./flight/handbook.ts";
import type { FlightEnv } from "./flight/router.ts";
import { say } from "./flight/sponsor.ts";
import { whoIs } from "./flight/staff.ts";
import { metered } from "./flight/usage.ts";

export async function guide({ url, locals, redirect }: APIContext, path: string): Promise<Response> {
	const { user, emdash } = locals;
	if (!user) return redirect(`/_emdash/admin/login?redirect=${encodeURIComponent(url.pathname)}`);
	const db = metered((env as unknown as FlightEnv).FLIGHT_DB, "admin");
	const person = await whoIs(db, user);
	if (!person) return noJob();
	const reader = {
		db,
		person,
		server: await mainOf(db, url.origin),
		now: Math.floor(Date.now() / 1000),
		docs: await docs(),
		emails: emdash?.email?.isAvailable() === true,
	};
	return (await handbook(path, reader)) ?? say(404, "There is no such page", "It may have been moved. The guide starts at this server’s own address.");
}
