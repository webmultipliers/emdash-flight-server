/**
 * A site's own address, such as sponsors.one.com on a server that also has
 * two.com's. There, the front page is that site's media kit, and no other
 * site's pages for sponsors are found. The admin and sponsors' accounts stay
 * at the server's main address, because a passkey works at one address only.
 *
 * A link that names one record by its key opens at every address, so that one
 * already sent goes on working.
 */

import { newKey } from "./links.ts";
import { serverId } from "./key.ts";
import { mediaKit } from "./kit.ts";
import { ready } from "./schema.ts";
import { say } from "./shell.ts";

/** What is answered in another way at a site's own address. Nothing that an ad uses is among it, so no ad waits for this. */
const PLACED = /^\/(?:(?:media-kit|account(?:\/.*)?|_emdash\/admin(?:\/.*)?|([a-z][a-z0-9-]{0,39})\/sponsors?)\/?)?$/;
export const isPlaced = (request: Request): boolean => PLACED.test(new URL(request.url).pathname);

/** The site whose own address this is, and the main one. The main address is never a site's, or nobody could sign in there. */
async function siteAt(db: D1Database, { host }: URL): Promise<{ key: string; name: string; selling: number; main: string | null } | null> {
	await ready(db);
	const found = await db
		.prepare(
			`SELECT key, name, selling AND enabled AS selling,
				COALESCE((SELECT value FROM meta WHERE key = 'main'), (SELECT value FROM meta WHERE key = 'server')) AS main
			FROM sites WHERE address = ?`,
		)
		.bind(host)
		.first<{ key: string; name: string; selling: number; main: string | null }>();
	return found && !(found.main && new URL(found.main).host === host) ? found : null;
}

/** What a site's own address answers, or null where it is like any other. */
export async function atOwn(
	request: Request,
	db: D1Database,
	tooMany: () => Promise<boolean>,
	now: number,
	came?: (key: string) => void,
): Promise<Response | null> {
	const url = new URL(request.url);
	const [path, asked] = PLACED.exec(url.pathname) ?? [];
	if (path === undefined) return null;
	const site = await siteAt(db, url);
	if (!site) return null;
	// Its own pages are answered as anywhere.
	if (asked) return asked === site.key ? null : say(404, "There is no page here", "Check that you have the whole link.");
	if (/^\/(account|_emdash)\b/.test(path))
		return site.main
			? new Response(null, { status: 302, headers: { Location: `${site.main}${url.pathname}${url.search}`, "Cache-Control": "no-store" } })
			: null;
	if (await tooMany()) return say(429, "Too many requests", "Wait a minute, then try again.");
	if (!site.selling) return say(404, "There is nothing here yet", `${site.name} isn’t taking requests from sponsors.`);
	return mediaKit(db, site.key, now, url.origin, undefined, true, came);
}

/** Whether an address answers as this server, as far as that can be told from here. */
export async function answers(db: D1Database, address: string, get: typeof fetch = fetch): Promise<"yes" | "no" | "unsure"> {
	try {
		// Never one that something in between kept.
		const answer = await get(`https://${address}/v1/here?${newKey()}`, { redirect: "manual", signal: AbortSignal.timeout(5000) });
		if (!answer.ok) {
			await answer.body?.cancel().catch(() => {});
			// What Cloudflare says when a server asks itself, which isn't about the address.
			return answer.status >= 520 || answer.status === 403 ? "unsure" : "no";
		}
		const said = (await answer.text()).slice(0, 200);
		return said === JSON.stringify({ server: await serverId(db) }) ? "yes" : "no";
	} catch {
		return "unsure";
	}
}

/** That, in words for whoever typed the address. */
export async function sayAnswers(db: D1Database, address: string, get?: typeof fetch): Promise<string> {
	const its = await answers(db, address, get);
	return its === "yes"
		? `${address} answers as this server.`
		: its === "no"
			? `${address} doesn’t answer as this server, so sponsors can’t open its links. Add it to this Worker in Cloudflare, under Settings, Domains & Routes, as a Custom Domain.`
			: `Whether ${address} leads here couldn’t be told, because a server can’t always open itself. Open https://${address}/ in your browser: you should see this site’s media kit.`;
}
