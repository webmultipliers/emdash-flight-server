/**
 * What readers did in an ad besides opening it, such as pressing its second
 * card. Each is a total, and nothing says who it was. One showing counts each
 * of them once.
 *
 * There is one row for each, for as long as the ad runs, so a look at an ad's
 * results reads a few rows and never more with the years.
 */

import { answersOf, cardsOf } from "./inside.ts";
import type { Ad } from "./creative.ts";
import { ready } from "./schema.ts";
import { Problem } from "./store.ts";
import { written } from "./time.ts";
import { t } from "./words.ts";

/** What a message may say was done. The names are public, and only grow. */
export const ACT = /^(card:[1-6]|copy|answer:[1-5]|play|end)$/;

/** What one showing counts once: each card by itself, and one answer. */
export const markOf = (act: string): string => act.replace(/^(answer):.*/, "$1");

export interface Act {
	creative_id: number;
	act: string;
	times: number;
	/** When it was typed, in seconds, for what this server didn't count. */
	at?: number;
}

/** Who says how often a code was redeemed. This server can't know it. */
export type Side = "sponsor" | "us";
const MOST_REDEEMED = 1_000_000_000;

/** Keep how often a code was redeemed so far, as one side typed it. Their earlier number is replaced. */
export async function redeem(db: D1Database, creative: number, side: Side, typed: string, now: number): Promise<void> {
	await ready(db);
	const times = Number(typed.replace(/[,\s]/g, "") || Number.NaN);
	if (!Number.isInteger(times) || times < 0 || times > MOST_REDEEMED) throw new Problem(t`Write how often it was redeemed so far, as a whole number.`);
	await db
		.prepare(
			`INSERT INTO redeemed (creative_id, side, times, at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM creatives WHERE id = ?1 AND format = 'coupon')
			ON CONFLICT DO UPDATE SET times = excluded.times, at = excluded.at`,
		)
		.bind(creative, side, times, now)
		.run();
}

/** What was done in some ads, in all or only in the flights of one order or on some sites. */
export async function actsIn(db: D1Database, creatives: number[], { order = 0, sites }: { order?: number; sites?: number[] } = {}): Promise<Act[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT creative_id, act, SUM(times) AS times, 0 AS at FROM acts WHERE creative_id IN (SELECT value FROM json_each(?1))
			AND (?2 = 0 OR flight_id IN (SELECT id FROM flights WHERE order_id = ?2))
			AND (?3 IS NULL OR flight_id IN (SELECT f.id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE p.site_id IN (SELECT value FROM json_each(?3)))) GROUP BY creative_id, act
			UNION ALL SELECT creative_id, 'redeemed:' || side, times, at FROM redeemed WHERE creative_id IN (SELECT value FROM json_each(?1))`,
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
			title: t`What each card did`,
			rows: cardsOf(ad).map((one, at) => ({ what: t`Card ${at + 1}`, says: one.title, times: times(`card:${at + 1}`) })),
			note: t`Clicks on each card. A reader who opens two cards counts once for each, and once for the ad.`,
		};
	if (ad.format === "poll")
		return {
			title: t`How readers answered`,
			rows: answersOf(ad).map((one, at) => ({ what: t`Answer ${at + 1}`, says: one.says, times: times(`answer:${at + 1}`) })),
			note: t`This is no survey. Whoever sees the ad again can answer again, and only those who wanted to did.`,
		};
	if (ad.format === "video" || ad.format === "audio")
		return {
			title: t`How often it was played`,
			rows: [
				{ what: t`Played`, says: ad.format === "video" ? t`A reader pressed play or turned on the sound` : t`A reader pressed play`, times: times("play") },
				{ what: t`To the end`, says: t`Of those`, times: times("end") },
			],
			note: t`Each counts once for each time the ad was shown. A film that began by itself, without sound, isn’t counted as played.`,
		};
	if (ad.format === "coupon") {
		const typed = (side: Side, who: string) =>
			acts
				.filter((one) => one.creative_id === ad.id && one.act === `redeemed:${side}`)
				.map((one) => ({
					what: t`Redeemed`,
					says: t`Typed by ${who} on ${written(new Date((one.at ?? 0) * 1000).toISOString().slice(0, 10))}`,
					times: one.times,
				}));
		return {
			title: t`What became of its code`,
			rows: [{ what: t`Copied`, says: t`Counted on the website`, times: times("copy") }, ...typed("sponsor", t`the sponsor`), ...typed("us", t`the website`)],
			note: t`A copy counts once for each time the ad was shown. A code can also be typed without copying it, so more can be redeemed than were copied. Only the shop knows how many were redeemed.`,
		};
	}
	return null;
}
