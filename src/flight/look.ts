/**
 * Once a day, look at each ad that runs as no reader has yet: whether its
 * pictures and files are still there. What is found is kept with the ad
 * (found.ts), its flight's screen says so, and watch.ts tells the operator.
 *
 * It runs every hour and takes only the ads whose turn it is, a few at a time,
 * because the free plan lets one run make few requests.
 */

import { ADS_OF } from "./ads.ts";
import { type Found, filesOf } from "./found.ts";
import { goneFiles } from "./html.ts";
import { ready } from "./schema.ts";
import type { Creative } from "./store.ts";
import { addDays } from "./time.ts";

/** How long until an ad is looked at again, in seconds. It is a little under a day, because it waits for the next hour. */
const DAILY = 22.5 * 3600;
/** The most ads one run looks at, and after how many files it starts no other. */
const MOST_ADS = 30;
const MOST_FILES = 30;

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

/** Look at the ads whose turn it is, and keep what was found. */
export async function lookAtAds(db: D1Database, bucket: R2Bucket, now: number): Promise<void> {
	await ready(db);
	let files = 0;
	for (const ad of await due(db, now)) {
		if (files >= MOST_FILES) break;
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
		const found: Found = { ...(gone.length > 0 && { gone }) };
		await db
			.prepare("UPDATE creatives SET found = ?, look_next = ? WHERE id = ?")
			.bind(Object.keys(found).length > 0 ? JSON.stringify(found) : "", now + DAILY, ad.id)
			.run();
	}
}
