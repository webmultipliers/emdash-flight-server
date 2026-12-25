/**
 * Whether an ad's link works: open it as a reader would, and say where it ended.
 *
 * Strangers write these addresses, so what may be opened is narrow. Only a web
 * address on the public web, by its name and on its usual port, never a number,
 * a name of a local network or this server itself. Each redirect is checked the
 * same way before it is followed, there are few of them, and it all has to be
 * over in a few seconds. The page itself is never read: its body is dropped as
 * soon as the answer is there. A website that turns robots away isn't broken,
 * so that is said as it is. Nothing here ever stops an ad.
 */

import { isWebAddress } from "./creative.ts";
import { ready } from "./schema.ts";

/** How many addresses are opened for one link, and how long that may take in all, in milliseconds. */
const MOST_STEPS = 5;
const TIME_LIMIT = 5000;
/** How long an answer is good for, and how long it is kept, in seconds. */
const GOOD = 7 * 86400;
const KEEP = 30 * 86400;
/** How many links one screen opens at a time. */
const AT_ONCE = 4;

/** ok: it opened. away: it opened, on another website. broken: it doesn't open. unsure: nobody can tell from here. */
export type State = "ok" | "away" | "broken" | "unsure";
export interface Followed {
	state: State;
	/** What to know, in a sentence. */
	says: string;
}

/** Names that never belong to the public web (RFC 6761, 6762, 7686, 8375, 9476, and what routers and clouds use). */
const LOCAL = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|onion|test|example|invalid|alt|arpa)$/;

/** Whether an address may be opened from here. */
export function isPublic(address: string, server: string): boolean {
	if (!URL.canParse(address)) return false;
	const { protocol, hostname, port, username, password } = new URL(address);
	if (username !== "" || password !== "") return false;
	const host = hostname.replace(/\.$/, "").toLowerCase();
	if ((protocol !== "https:" && protocol !== "http:") || port !== "") return false;
	// However a number is written, URL() has made it four parts or brackets by now. A name's last part has a letter in it.
	if (host.startsWith("[") || !/\.[a-z][a-z0-9-]*$/.test(host)) return false;
	return !LOCAL.test(host) && host !== new URL(server).hostname.toLowerCase();
}

/** Whether an address is this server's own, which can't open itself. */
const isOwn = (address: string, server: string, others: Iterable<string>): boolean =>
	[new URL(server).host, ...others].includes(new URL(address).host.toLowerCase());

const plain = (address: string): string =>
	new URL(address).hostname
		.replace(/\.$/, "")
		.replace(/^www\./i, "")
		.toLowerCase();
/** Whether two addresses are of one website, as far as their names say. */
const isSame = (one: string, other: string): boolean => one === other || one.endsWith(`.${other}`) || other.endsWith(`.${one}`);

/** Open a link and say what became of it. @param others The hosts of this server's other addresses. */
export async function follow(address: string, server: string, get: typeof fetch = fetch, others: Iterable<string> = []): Promise<Followed> {
	const said = (state: State, says: string): Followed => ({ state, says });
	if (!isPublic(address, server)) return said("unsure", "Its link wasn’t opened, because its address isn’t one on the public web.");
	const own = said("unsure", "Its link leads to this server, which can’t open its own pages. Open it yourself.");
	if (isOwn(address, server, others)) return own;
	const signal = AbortSignal.timeout(TIME_LIMIT);
	let at = address;
	for (let step = 0; step < MOST_STEPS; step++) {
		let answer: Response;
		try {
			answer = await get(at, {
				redirect: "manual",
				signal,
				// No name of this server, its owner or the ad.
				headers: { Accept: "text/html,*/*;q=0.8", "User-Agent": "Mozilla/5.0 (compatible; LinkCheck/1.0)" },
			});
		} catch (error) {
			if (signal.aborted || /timeout|abort/i.test(String((error as Error)?.name)))
				return said("unsure", `Its link didn’t answer within ${TIME_LIMIT / 1000} seconds. Open it yourself.`);
			return said("broken", `Its link can’t be opened: nothing answers at ${plain(at)}.`);
		}
		// Only the status and the address of the next step matter.
		await answer.body?.cancel().catch(() => {});
		const { status } = answer;
		const next = answer.headers.get("Location");
		if (status >= 300 && status < 400 && next) {
			if (!URL.canParse(next, at)) return said("broken", "Its link sends readers on to an address that doesn’t exist.");
			at = new URL(next, at).href;
			if (isOwn(at, server, others)) return own;
			if (!isPublic(at, server)) return said("broken", "Its link sends readers on to an address that isn’t on the public web.");
			continue;
		}
		const [from, to] = [plain(address), plain(at)];
		// Workers of one account can't open each other at these addresses, and get this answer whatever is there.
		if (status === 404 && new URL(at).hostname.endsWith(".workers.dev"))
			return said("unsure", `Whether its link works couldn’t be told from here. Open it yourself.`);
		if (status === 404 || status === 410) return said("broken", `Its link opens a page that isn’t there (${status}).`);
		// Cloudflare's own answer when a name leads nowhere.
		if (status === 530) return said("broken", `Its link can’t be opened: nothing answers at ${to}.`);
		if (status === 500 || status === 502 || status === 504) return said("broken", `Its link opens an error (${status}). Try it again later.`);
		if (status < 200 || status >= 300)
			return said("unsure", `Whether its link works couldn’t be told: ${to} answered ${status}, as websites do that turn robots away. Open it yourself.`);
		return isSame(from, to) ? said("ok", "Its link opens.") : said("away", `Its link leads to another website: ${to}, not ${from}.`);
	}
	return said("unsure", `Its link sends readers on more than ${MOST_STEPS - 1} times. Open it yourself to see where it ends.`);
}

/** What is known about some links already. It opens nothing, so anyone's page may ask. */
export async function known(db: D1Database, links: string[], now: number): Promise<Map<string, Followed>> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT url, state, says FROM followed WHERE at > ? AND url IN (SELECT value FROM json_each(?))")
		.bind(now - GOOD, JSON.stringify(links))
		.all<Followed & { url: string }>();
	return new Map(results.map(({ url, state, says }) => [url, { state, says }]));
}

/** Forget what was found out over a month ago. */
export async function forgetFollowed(db: D1Database, now: number): Promise<void> {
	await db
		.prepare("DELETE FROM followed WHERE at < ?")
		.bind(now - KEEP)
		.run();
}

/**
 * What is known about some links. One that is new, or was opened over a week
 * ago, is opened now, because someone is looking at its ad.
 */
export async function followed(
	db: D1Database,
	links: string[],
	server: string,
	now: number,
	get: typeof fetch = fetch,
	others: string[] = [],
): Promise<Map<string, Followed>> {
	const wanted = [...new Set(links)].filter(isWebAddress);
	if (wanted.length === 0) return new Map();
	const found = await known(db, wanted, now);
	const fresh = await Promise.all(
		wanted
			.filter((one) => !found.has(one))
			.slice(0, AT_ONCE)
			.map(async (url) => ({ url, ...(await follow(url, server, get, others)) })),
	);
	if (fresh.length > 0)
		await db.batch([
			...fresh.map(({ url, state, says }) =>
				db
					.prepare(
						"INSERT INTO followed (url, at, state, says) VALUES (?, ?, ?, ?) ON CONFLICT (url) DO UPDATE SET at = excluded.at, state = excluded.state, says = excluded.says",
					)
					// What couldn't be told, or didn't work, is worth another look sooner.
					.bind(url, state === "ok" || state === "away" ? now : now - GOOD + 3600, state, says),
			),
		]);
	for (const { url, state, says } of fresh) found.set(url, { state, says });
	return found;
}

/** Forget what is known about a link, so that the next look opens it again. */
export async function forgetLink(db: D1Database, url: string): Promise<void> {
	await ready(db);
	await db.prepare("DELETE FROM followed WHERE url = ?").bind(url).run();
}
