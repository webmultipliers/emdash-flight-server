/**
 * What a sponsor says about their ad on their private page: that it is good, or
 * how it should read instead. It never changes the ad by itself. A change waits
 * for the operator, and the ad stays as it is until they use it.
 */

import { alerting } from "./alerts.ts";
import { type Ad, isWebAddress, LIMITS } from "./creative.ts";
import { clean, LONGEST } from "./requests.ts";
import { ready } from "./schema.ts";
import { type Actor, type Creative, type Order, Problem, save } from "./store.ts";

/** The words of an ad a sponsor can change, by its format. */
const WORDS: Record<string, (keyof typeof NAMES)[]> = {
	text: ["sponsored", "desc", "ctatext", "url"],
	image: ["sponsored", "title", "desc", "ctatext", "url", "alt"],
	banner: ["sponsored", "url", "alt"],
	html: ["sponsored", "url", "alt"],
};
export const NAMES = {
	sponsored: "Business name",
	title: "Headline",
	desc: "Message",
	ctatext: "Link text",
	url: "Address it opens",
	alt: "What the image shows",
} as const;
export type Word = keyof typeof NAMES;
export const wordsOf = (ad: Pick<Ad, "format">): Word[] => WORDS[ad.format] ?? WORDS.text;

/** The most answers one order takes in a day. Each can be an email to the operator. */
const DAILY = 20;
const LONGEST_ALT = 250;

export interface Answer {
	id: number;
	order_id: number;
	creative_id: number;
	at: number;
	/** The ad as it was when they approved it, or as they want it, as JSON. */
	ad: string;
	/** What they added. */
	note: string;
	/** approved: good as it was. new: a change that waits. used, dropped: what became of one. */
	status: "approved" | "new" | "used" | "dropped";
	/** What the operator said when a change wasn't used. */
	reply: string;
}

/** What readers see of an ad, always written the same way, so two can be compared. */
export function shownAd(ad: Ad): string {
	const { format, img, icon } = ad;
	return JSON.stringify({
		format,
		...Object.fromEntries(wordsOf(ad).map((name) => [name, ad[name]])),
		img: format === "text" ? "" : img,
		icon: format === "image" ? icon : "",
		...(format === "html" && { code: ad.code ?? "", size: ad.size ?? "" }),
	});
}

/** What was said about an ad, the latest first. */
export async function answersOn(db: D1Database, creative: number): Promise<Answer[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM ad_answers WHERE creative_id = ? ORDER BY id DESC LIMIT 50").bind(creative).all<Answer>()).results;
}

/** What was said through one order, the latest first. */
export async function answersOf(db: D1Database, order: number): Promise<Answer[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM ad_answers WHERE order_id = ? ORDER BY id DESC LIMIT 100").bind(order).all<Answer>()).results;
}

/** What was said about some ads, through whatever order, the latest first. */
export async function answersFor(db: D1Database, creatives: number[]): Promise<Answer[]> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT * FROM ad_answers WHERE creative_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 500")
		.bind(JSON.stringify(creatives))
		.all<Answer>();
	return results;
}

export interface Said {
	/** The answer that agrees with the ad as it is now: an approval, or a change of theirs that was used. */
	good?: Answer;
	/** The change that waits. */
	change?: Answer;
	/** The latest change, when it wasn't used. */
	dropped?: Answer;
	/** Whether they approved it, and it was changed after that. */
	changed: boolean;
}

/** Where one ad stands with its sponsor. */
export function saidOf(ad: Creative, answers: Answer[]): Said {
	const its = answers.filter((one) => one.creative_id === ad.id);
	// With a note, they wanted more than the words say.
	const agreed = its.filter((one) => one.status === "approved" || (one.status === "used" && one.note === ""));
	const good = agreed.find((one) => one.ad === shownAd(ad));
	const change = its.find((one) => one.status === "new");
	const last = its[0];
	return { good, change, dropped: last?.status === "dropped" ? last : undefined, changed: !good && agreed.length > 0 };
}

/** Whether an order's ads can still be answered about. */
export const answerable = (order: Order): boolean => ["draft", "authorized", "paused"].includes(order.status);

/** Read a change that was sent, and say what is wrong with it. */
export function readChange(sent: URLSearchParams, ad: Creative): { values: Partial<Record<Word, string>>; note: string; problems: string[] } {
	const values: Partial<Record<Word, string>> = {};
	const problems: string[] = [];
	for (const name of wordsOf(ad)) {
		const value = clean(sent.get(name) ?? "");
		values[name] = value;
		const most = name in LIMITS ? LIMITS[name as keyof typeof LIMITS] : name === "alt" ? LONGEST_ALT : LONGEST.url;
		if (value === "" && !(name === "desc" && ad.format === "image")) problems.push(`${NAMES[name]}: fill this in.`);
		else if ([...value].length > most) problems.push(`${NAMES[name]}: use ${most} characters or fewer.`);
		else if (name === "url" && !isWebAddress(value)) problems.push(`${NAMES.url}: use a full web address, such as https://example.com/.`);
	}
	const note = clean(sent.get("note") ?? "", true);
	if (note.length > LONGEST.note) problems.push(`Your note: use ${LONGEST.note} characters or fewer.`);
	if (problems.length === 0 && note === "" && shownAd({ ...ad, ...values }) === shownAd(ad))
		problems.push("Nothing is different yet. Change a word, or write a note.");
	return { values, note, problems };
}

/** Keep what a sponsor said, and tell the operator. False when this order has had too many answers today. */
export async function say(
	db: D1Database,
	order: Order,
	ad: Creative,
	change: { values: Partial<Record<Word, string>>; note: string } | null,
	server: string,
	now: number,
): Promise<boolean> {
	await ready(db);
	const after = shownAd(change ? { ...ad, ...change.values } : ad);
	const [, kept] = await db.batch([
		// A new answer takes the place of a change that still waits.
		db
			.prepare(
				"UPDATE ad_answers SET status = 'dropped' WHERE creative_id = ?1 AND order_id = ?2 AND status = 'new' AND (SELECT COUNT(*) FROM ad_answers WHERE order_id = ?2 AND at > ?3) < ?4",
			)
			.bind(ad.id, order.id, now - 86400, DAILY),
		db
			.prepare(
				`INSERT INTO ad_answers (order_id, creative_id, at, ad, note, status) SELECT ?1, ?2, ?3, ?4, ?5, ?6
				WHERE (SELECT COUNT(*) FROM ad_answers WHERE order_id = ?1 AND at > ?7) < ?8`,
			)
			.bind(order.id, ad.id, now, after, change?.note ?? "", change ? "new" : "approved", now - 86400, DAILY),
		alerting(
			db,
			{
				subject: change ? `A sponsor asked for a change to their ad (order #${order.id})` : `A sponsor approved their ad (order #${order.id})`,
				text: change
					? `The ad stays as it is until you use the change: ${server}/_emdash/admin/plugins/flight/creatives\n\nIt is creative #${ad.id}.`
					: `It is creative #${ad.id}, as it is now.${order.status === "draft" ? " The order is still a draft, so it doesn’t run until you authorize it." : ""}`,
			},
			now,
		),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, 'The sponsor', 'link', 'creative', ?, ? WHERE changes() > 0")
			.bind(now, ad.id, `${change ? "Asked for a change" : "Approved"}, on the page of order #${order.id}`),
	]);
	return kept.meta.changes > 0;
}

/** Use a change a sponsor asked for, or leave the ad as it is and say why. */
export async function answerChange(db: D1Database, id: number, use: boolean, words: string, actor: Actor, now: number): Promise<number> {
	await ready(db);
	const change = await db.prepare("SELECT * FROM ad_answers WHERE id = ? AND status = 'new'").bind(id).first<Answer>();
	if (!change) throw new Problem("That change was answered, or the sponsor sent another one.");
	const creative = change.creative_id;
	if (use) {
		const ad = JSON.parse(change.ad) as Ad;
		await save(db, "creatives", creative, Object.fromEntries(wordsOf(ad).map((name) => [name, ad[name]])), actor, now);
	}
	const reply = clean(words, true);
	if (reply.length > LONGEST.note) throw new Problem(`Your note is over ${LONGEST.note} characters.`);
	await db.batch([
		db.prepare("UPDATE ad_answers SET status = ?, reply = ? WHERE id = ? AND status = 'new'").bind(use ? "used" : "dropped", reply, id),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'creative', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, creative, use ? "The sponsor’s change was used" : "The sponsor’s change wasn’t used"),
	]);
	return creative;
}
