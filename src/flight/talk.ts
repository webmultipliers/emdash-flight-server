/**
 * The talk about an ad, kept with the ad: what its sponsor and the people here
 * wrote to each other, and what became of each change, as one story that both
 * sides read. An email only says that there is something new, never what it is.
 *
 * The words come from people outside, so whoever shows them escapes them.
 */

import { alerting } from "./alerts.ts";
import { type Answer, DAILY, sentTogether } from "./approvals.ts";
import type { Ad } from "./creative.ts";
import { insideOf } from "./days.ts";
import { load } from "./load.ts";
import { adsIn } from "./needs.ts";
import { clean, LONGEST } from "./requests.ts";
import { ready } from "./schema.ts";
import { type Actor, type Creative, type Order, Problem } from "./store.ts";
import { t } from "./words.ts";

export interface Note {
	id: number;
	creative_id: number;
	/** The order they talk about. Its page is where the sponsor reads it. */
	order_id: number;
	at: number;
	side: "sponsor" | "us";
	/** Who of us wrote it. A sponsor never sees it. */
	name: string;
	words: string;
}

/** What an ad said before a change to it, and when that was, from `creative_words`. */
export interface Before {
	creative_id: number;
	ended: number;
	ad: string;
}

export interface Talk {
	notes: Note[];
	before: Before[];
}

/** Everything that was written about some ads, and how each of them read before. */
export async function talkOn(db: D1Database, creatives: number[]): Promise<Talk> {
	await ready(db);
	const ids = JSON.stringify(creatives);
	const [notes, before] = await db.batch([
		db.prepare("SELECT * FROM ad_notes WHERE creative_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 500").bind(ids),
		db
			.prepare("SELECT creative_id, ended, ad FROM creative_words WHERE creative_id IN (SELECT value FROM json_each(?)) ORDER BY ended DESC LIMIT 200")
			.bind(ids),
	]);
	return { notes: notes.results as Note[], before: before.results as Before[] };
}

/** One thing that happened. */
export interface Line {
	at: number;
	side: "sponsor" | "us";
	/** Who of us, where that is known. Never for the sponsor. */
	name: string;
	/** What was done, or empty where they only wrote something. */
	what: string;
	words: string;
}

/** An ad in one line, as readers see it. */
const inWords = (ad: Partial<Ad>): string =>
	[ad.title, ad.desc || ad.alt, ad.ctatext, ad.url, ...insideOf(ad as Ad).map((one) => `${one.name}: ${one.says}`)].filter(Boolean).join(" · ");

/** What became of one ad, the first thing first. Pure. */
export function story(ad: Creative, answers: Answer[], { notes, before }: Talk): Line[] {
	const lines: Line[] = [];
	const its = answers.filter((one) => one.creative_id === ad.id);
	const theirs = (at: number, what: string, words = ""): number => lines.push({ at, side: "sponsor", name: "", what, words });
	const ours = (at: number, what: string, words = "", name = ""): number => lines.push({ at, side: "us", name, what, words });
	for (const one of its) {
		if (one.status === "approved") theirs(one.at, t`Approved the ad`, one.note);
		if (one.status === "approved" || one.version > 1) continue;
		const round = its.filter((each) => sentTogether(each, one)).sort((each, other) => each.id - other.id);
		const several = round.length > 1;
		theirs(
			one.at,
			several ? t`Sent ${round.length} versions` : t`Asked for a change`,
			[...round.map((each) => `${several ? `${each.version}. ` : ""}${inWords(JSON.parse(each.ad) as Ad)}`), one.note].filter(Boolean).join("\n"),
		);
		const used = round.filter((each) => each.status === "used");
		const reply = round.map((each) => each.reply).find(Boolean) ?? "";
		// One without a time was sent again before it was answered, or is from before times were kept.
		if (used.length > 0)
			ours(
				one.answered || one.at,
				several ? t`Used version ${used.map((each) => each.version).join(t` and `)}${used.length > 1 ? t`, which take turns` : ""}` : t`Used the change`,
				reply,
			);
		else if (one.status === "dropped" && (one.answered > 0 || reply)) ours(one.answered || one.at, t`Left the ad as it was`, reply);
	}
	for (const one of notes) if (one.creative_id === ad.id) lines.push({ at: one.at, side: one.side, name: one.name, what: "", words: one.words });
	// What it said before anyone talked about it is nobody's business but ours.
	const first = Math.min(...lines.map((one) => one.at));
	for (const one of before) {
		if (one.creative_id !== ad.id || one.ended < first || its.some((each) => each.status === "used" && Math.abs(each.answered - one.ended) < 5)) continue;
		ours(one.ended, t`Changed the ad`, t`Before: ${inWords(JSON.parse(one.ad) as Ad)}`);
	}
	// What happened in the same second stays in the order it was found.
	return lines
		.map((one, at) => ({ one, at }))
		.sort((a, b) => a.one.at - b.one.at || a.at - b.at)
		.map(({ one }) => one);
}

const read = (words: string): string => {
	const text = clean(words, true);
	if (text === "") throw new Problem(t`Write something first.`);
	if (text.length > LONGEST.note) throw new Problem(t`Keep it to ${LONGEST.note} characters.`);
	return text;
};

/** Keep what a sponsor wrote about their ad, and tell the operator that they did. False when there was too much today. */
export async function theyWrote(db: D1Database, order: Order, ad: Creative, words: string, server: string, now: number): Promise<boolean> {
	const text = read(words);
	await ready(db);
	const [kept] = await db.batch([
		db
			.prepare(
				`INSERT INTO ad_notes (creative_id, order_id, at, side, words) SELECT ?1, ?2, ?3, 'sponsor', ?4
				WHERE (SELECT COUNT(*) FROM ad_notes WHERE order_id = ?2 AND side = 'sponsor' AND at > ?5) < ?6
				AND NOT EXISTS (SELECT 1 FROM ad_notes WHERE order_id = ?2 AND creative_id = ?1 AND side = 'sponsor' AND words = ?4 AND at > ?3 - 60)`,
			)
			.bind(ad.id, order.id, now, text, now - 86400, DAILY),
		alerting(
			db,
			{
				subject: `A sponsor wrote about their ad (order #${order.id})`,
				text: `Read it and answer on the ad’s screen. It is creative #${ad.id}: ${server}/_emdash/admin/plugins/flight/creatives?id=${ad.id}`,
			},
			now,
		),
	]);
	if (kept.meta.changes > 0) return true;
	// Sent twice, it is kept once.
	const { results } = await db
		.prepare("SELECT 1 FROM ad_notes WHERE order_id = ? AND creative_id = ? AND side = 'sponsor' AND words = ? AND at > ?")
		.bind(order.id, ad.id, text, now - 60)
		.all();
	return results.length > 0;
}

/** Write to a sponsor under their ad. Where the website emails its sponsors, letters.ts tells them that there is something new. */
export async function weWrote(db: D1Database, creative: number, words: string, actor: Actor, now: number): Promise<void> {
	const text = read(words);
	const all = await load(db, { now, sites: actor.sites, whole: { creatives: [creative] } });
	const ad = all.creatives.find((one) => one.id === creative);
	if (!ad) throw new Problem("That creative is gone.");
	const order = talkedOn(ad, all.orders, all);
	if (!order) throw new Problem("This ad isn’t in an order yet, so its sponsor has no page to read it on.");
	await db
		.prepare("INSERT INTO ad_notes (creative_id, order_id, at, side, name, words) VALUES (?, ?, ?, 'us', ?, ?)")
		.bind(creative, order.id, now, actor.name, text)
		.run();
}

/** The order whose page an ad is talked about on: the newest that isn't over, or else the newest. */
export function talkedOn(ad: Creative, orders: Order[], all: Parameters<typeof adsIn>[1]): Order | undefined {
	const its = orders.filter((order) => order.kind !== "house" && adsIn(order, all).some((one) => one.id === ad.id)).sort((one, other) => other.id - one.id);
	return its.find((one) => ["draft", "authorized", "paused"].includes(one.status)) ?? its[0];
}
