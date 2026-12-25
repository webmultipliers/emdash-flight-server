/**
 * Once a day, look at each ad that runs as no reader has yet: whether its
 * pictures and files are still there, and whether its links open. A link that
 * leads nowhere is tried again half a day later, because a website can be down
 * for an hour, and it is called dead after a few tries in a row. One that only
 * turns robots away never is. What is found is kept with the ad
 * (found.ts), its flight's screen says so, and watch.ts tells the operator.
 *
 * It runs every hour and takes only the ads whose turn it is, a few at a time,
 * because the free plan lets one run make few requests.
 */

import { ADS_OF } from "./ads.ts";
import { follow, forgetLink, type Followed } from "./follow.ts";
import { deadIn, type Found, filesOf, readFound, TRIES } from "./found.ts";
import { goneFiles } from "./html.ts";
import { linksIn } from "./inside.ts";
import { ready } from "./schema.ts";
import { type Actor, type Creative, Problem } from "./store.ts";
import { addDays } from "./time.ts";

/** How long until an ad is looked at again, in seconds. It is a little under a day, because it waits for the next hour. */
const DAILY = 22.5 * 3600;
/** The same for one with a link that leads nowhere. */
const SOON = 11.5 * 3600;
/** For how long a link isn't opened after someone said that it works. */
const TRUSTED = 30 * 86400;
/** The most ads one run looks at, and after how many files it starts no other. */
const MOST_ADS = 30;
const MOST_FILES = 30;
/** After how many addresses a run opens no other. The free plan lets it make 50 requests, and one link is five at most. */
const MOST_OPENED = 40;

/** The ads that run today somewhere or begin tomorrow, and whose turn it is, the longest waiting first. */
async function due(db: D1Database, now: number): Promise<Creative[]> {
	const today = new Date(now * 1000).toISOString().slice(0, 10);
	const days = "(ends = '' OR ends >= ?2) AND starts <= ?3";
	const { results } = await db
		.prepare(
			`SELECT * FROM creatives WHERE look_next <= ?1 AND id IN (${ADS_OF(
				`f.id IN (SELECT id FROM flights WHERE enabled = 1 AND ${days} AND order_id IN (SELECT id FROM orders WHERE status = 'authorized' AND ${days}))`,
			)}) ORDER BY look_next, id LIMIT ${MOST_ADS}`,
		)
		.bind(now, addDays(today, -1), addDays(today, 1))
		.all<Creative>();
	return results;
}

/** What is known of an ad's links after one more try. */
async function links(db: D1Database, ad: Creative, now: number, open: (url: string) => Promise<Followed | null>): Promise<Found> {
	const { dead: before = {}, works: trusted = {} } = readFound(ad.found);
	const dead: NonNullable<Found["dead"]> = {};
	const works: NonNullable<Found["works"]> = {};
	for (const url of new Set(linksIn(ad).map((one) => one.url))) {
		if ((trusted[url] ?? 0) > now) {
			works[url] = trusted[url];
			continue;
		}
		const is = await open(url);
		const [tries, says] = before[url] ?? [0, ""];
		if (is?.state === "broken") {
			dead[url] = [tries + 1, is.says];
			// What was found out when someone last opened the ad's screen is no longer so.
			if (tries === 0) await forgetLink(db, url);
		}
		// Nobody can tell this time. A link that was told as dead stays that, and any other starts again.
		else if (is?.state === "unsure" && tries >= TRIES) dead[url] = [tries, says];
	}
	return { ...(Object.keys(dead).length > 0 && { dead }), ...(Object.keys(works).length > 0 && { works }) };
}

/** Look at the ads whose turn it is, and keep what was found. */
export async function lookAtAds(db: D1Database, bucket: R2Bucket, now: number, get: typeof fetch = fetch): Promise<void> {
	await ready(db);
	const { results: servers } = await db.prepare("SELECT value FROM meta WHERE key IN ('main', 'server') ORDER BY key").all<{ value: string }>();
	const { results: sites } = await db.prepare("SELECT address FROM sites WHERE address <> ''").all<{ address: string }>();
	const own = new Set([...servers.map((one) => new URL(one.value).host), ...sites.map((one) => one.address)]);
	let opened = 0;
	const counted: typeof fetch = (input, init) => {
		opened++;
		return get(input, init);
	};
	// Several ads often lead to one page.
	const known = new Map<string, Promise<Followed>>();
	const open = async (url: string) => {
		// A server can't open itself, and says elsewhere when its own page is off.
		if (!URL.canParse(url) || own.has(new URL(url).host)) return null;
		const its = known.get(url) ?? follow(url, servers[0]?.value ?? "https://localhost", counted, own);
		known.set(url, its);
		return its;
	};
	let files = 0;
	for (const ad of await due(db, now)) {
		if (files >= MOST_FILES || opened >= MOST_OPENED) break;
		const its = filesOf(ad);
		// When the storage doesn't answer, this fails, and the ad's turn is still to come.
		const there = await Promise.all(its.map(([key]) => bucket.head(key)));
		const gone: Found["gone"] = its.filter((_, at) => there[at] === null);
		if (ad.format === "html" && ad.code) {
			const lost = await goneFiles(db, bucket, ad.code);
			if (lost.length > 0) gone.push([ad.code, lost.join(", ")]);
			files++;
		}
		files += its.length;
		const found: Found = { ...(gone.length > 0 && { gone }), ...(await links(db, ad, now, open)) };
		await db
			.prepare("UPDATE creatives SET found = ?, look_next = ? WHERE id = ?")
			.bind(Object.keys(found).length > 0 ? JSON.stringify(found) : "", now + (found.dead ? SOON : DAILY), ad.id)
			.run();
	}
}

/** Someone opened the dead links of an ad and says that they work, so it shows again. They aren't opened here for a while. */
export async function trustLinks(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const ad = await db.prepare("SELECT * FROM creatives WHERE id = ?").bind(id).first<Creative>();
	if (!ad) throw new Problem("That creative is gone.");
	const { dead: _, ...found } = readFound(ad.found);
	const works = { ...found.works, ...Object.fromEntries(deadIn(ad).map((one) => [one.url, now + TRUSTED])) };
	if (Object.keys(works).length === 0) return;
	await db.batch([
		db.prepare("UPDATE creatives SET found = ? WHERE id = ? AND found = ?").bind(JSON.stringify({ ...found, works }), id, ad.found ?? ""),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'creative', ?, 'Said that its link works' WHERE changes() > 0")
			.bind(now, actor.name, actor.via, id),
	]);
}
