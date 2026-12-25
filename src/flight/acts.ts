/**
 * What readers did in an ad besides opening it, such as pressing its second
 * card. Each is a total, and nothing says who it was. One showing counts each
 * of them once.
 *
 * There is one row for each, for as long as the ad runs, so a look at an ad's
 * results reads a few rows and never more with the years.
 */

import { cardsOf } from "./inside.ts";
import type { Ad } from "./creative.ts";
import { ready } from "./schema.ts";

/** What a message may say was done. The names are public, and only grow. */
export const ACT = /^card:[1-6]$/;

/** What one showing counts once: each card by itself. */
export const markOf = (act: string): string => act;

export interface Act {
	creative_id: number;
	act: string;
	times: number;
}

/** What was done in some ads, in all or only in the flights of one order or on some sites. */
export async function actsIn(db: D1Database, creatives: number[], { order = 0, sites }: { order?: number; sites?: number[] } = {}): Promise<Act[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT creative_id, act, SUM(times) AS times FROM acts WHERE creative_id IN (SELECT value FROM json_each(?1))
			AND (?2 = 0 OR flight_id IN (SELECT id FROM flights WHERE order_id = ?2))
			AND (?3 IS NULL OR flight_id IN (SELECT f.id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE p.site_id IN (SELECT value FROM json_each(?3)))) GROUP BY creative_id, act`,
		)
		.bind(JSON.stringify(creatives), order, sites ? JSON.stringify(sites) : null)
		.all<Act>();
	return results;
}

export interface Told {
	/** What the table is about. */
	title: string;
	rows: { what: string; says: string; times: number }[];
	/** What to know to read it. */
	note: string;
}

/** What was done in one ad, in the words of whoever reads its results, or null for a kind in which there is nothing else to do. Pure. */
export function tellActs(ad: Ad & { id: number }, acts: Act[]): Told | null {
	const times = (act: string) => acts.find((one) => one.creative_id === ad.id && one.act === act)?.times ?? 0;
	if (ad.format === "cards")
		return {
			title: "What each card did",
			rows: cardsOf(ad).map((one, at) => ({ what: `Card ${at + 1}`, says: one.title, times: times(`card:${at + 1}`) })),
			note: "Clicks on each card. A reader who opens two cards counts once for each, and once for the ad.",
		};
	return null;
}
