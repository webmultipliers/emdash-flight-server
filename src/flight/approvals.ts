/**
 * What a sponsor says about their ad on their private page: that it is good, or
 * how it should read instead, in up to three versions. It never changes the ad by itself. A change waits
 * for the operator, and the ad stays as it is until they use it.
 */

import { alerting } from "./alerts.ts";
import { adsOf, holds, MOST_ADS, readMore, writeMore } from "./ads.ts";
import { type Ad, isWebAddress, LIMITS, ownOf, wordsIn } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { load } from "./load.ts";
import { clean, LONGEST } from "./requests.ts";
import { ready } from "./schema.ts";
import { type Actor, type Creative, type Order, Problem, remove, save, typed } from "./store.ts";
import { asWords, t, told } from "./words.ts";

export const NAMES = asWords({
	sponsored: "Business name",
	title: "Headline",
	desc: "Message",
	ctatext: "Link text",
	url: "Address it opens",
	alt: "What the image shows",
} as const);
export type Word = keyof typeof NAMES;
/** The words of an ad a sponsor can change. The name on one with words of its own goes to their analytics. */
export const wordsOf = ({ format }: Pick<Ad, "format">): Word[] => {
	const words = wordsIn(format);
	return [...(words.length > 0 ? words : (["sponsored"] as const)), "url", ...(formatOf(format).fields.includes("alt") ? (["alt"] as const) : [])];
};

/** The most answers one order takes in a day. Each can be an email to the operator. */
export const DAILY = 20;
const LONGEST_ALT = 250;

export interface Answer {
	id: number;
	order_id: number;
	creative_id: number;
	at: number;
	/** The ad as it was when they approved it, or as they want it, as JSON. */
	ad: string;
	/** What they added, in one from before 0.56.0. Now they write it under the ad (talk.ts). */
	note: string;
	/** approved: good as it was. new: a change that waits. used, dropped: what became of one. */
	status: "approved" | "new" | "used" | "dropped";
	/** What the operator said with their answer. */
	reply: string;
	/** Its number among those that were sent together, from 1. */
	version: number;
	/** The creative it was made into, or 0 when its words went in the ad it is about. */
	became: number;
	/** When the operator answered, in seconds, or 0. */
	answered: number;
}

/** What readers see of an ad, always written the same way, so two can be compared. */
export function shownAd(ad: Ad): string {
	const { format } = ad;
	const { fields } = formatOf(format);
	return JSON.stringify({
		format,
		...Object.fromEntries(wordsOf(ad).map((name) => [name, ad[name]])),
		img: fields.includes("img") ? ad.img : "",
		icon: fields.includes("icon") ? ad.icon : "",
		...ownOf(ad),
		...(fields.includes("code") && { code: ad.code ?? "", size: ad.size ?? "" }),
	});
}

/** The most versions of an ad a sponsor sends at once. */
export const MOST_VERSIONS = 3;

/** What was said about an ad, the latest first. */
export const answersOn = (db: D1Database, creative: number): Promise<Answer[]> => answersFor(db, [creative]);

/** What was said about some ads, through whatever order, the latest first. An ad made from a version has that version too. */
export async function answersFor(db: D1Database, creatives: number[]): Promise<Answer[]> {
	await ready(db);
	return (await asking(db, creatives).all<Answer>()).results;
}
export const asking = (db: D1Database, creatives: number[], most = 500): D1PreparedStatement =>
	db
		.prepare(
			`SELECT * FROM ad_answers WHERE id IN (
				SELECT id FROM ad_answers WHERE creative_id IN (SELECT value FROM json_each(?1))
				UNION SELECT id FROM ad_answers WHERE became > 0 AND became IN (SELECT value FROM json_each(?1))
			) ORDER BY id DESC LIMIT ?2`,
		)
		.bind(JSON.stringify(creatives), most);

export interface Said {
	/** The answer that agrees with the ad as it is now: an approval, or a change of theirs that was used. */
	good?: Answer;
	/** The change that waits, and all its versions, the first one first. */
	change?: Answer;
	versions: Answer[];
	/** The latest change, when nothing of it was used. */
	dropped?: Answer;
	/** Whether they approved it, and it was changed after that. */
	changed: boolean;
}

/** Whether two answers were sent together, as versions of one ad. They are written at once, so their numbers follow each other. */
export const sentTogether = (one: Answer, other: Answer): boolean => one.id - one.version === other.id - other.version;

/** Where one ad stands with its sponsor. */
export function saidOf(ad: Creative, answers: Answer[]): Said {
	const its = answers.filter((one) => one.creative_id === ad.id);
	// A version can have become an ad of its own. With a note, as older changes have, they wanted more than the words say.
	const agreed = answers.filter(
		(one) => (one.became || one.creative_id) === ad.id && (one.status === "approved" || (one.status === "used" && one.note === "")),
	);
	const good = agreed.find((one) => one.ad === shownAd(ad));
	const versions = its.filter((one) => one.status === "new").sort((one, other) => one.id - other.id);
	const last = its[0];
	const dropped = last?.status === "dropped" && !its.some((one) => one.status === "used" && sentTogether(one, last));
	return { good, change: versions[0], versions, dropped: dropped ? last : undefined, changed: !good && agreed.length > 0 };
}

/** Whether an order's ads can still be answered about. */
export const answerable = (order: Order): boolean => ["draft", "authorized", "paused"].includes(order.status);

export type Wanted = Partial<Record<Word, string>>;

/** How a word's field is named in the form: the first version's as the word, and a later one's with its number. */
export const fieldOf = (name: Word, version: number): string => (version === 1 ? name : `${name}.${version}`);

/** Read the versions that were sent, and say what is wrong with them. One that is empty, or the same as the ad or an earlier one, isn't a version. */
export function readChange(sent: URLSearchParams, ad: Creative): { typed: Wanted[]; versions: Wanted[]; problems: string[] } {
	const typed: Wanted[] = [];
	const versions: Wanted[] = [];
	const problems: string[] = [];
	const known = new Set([shownAd(ad)]);
	for (let version = 1; version <= MOST_VERSIONS; version++) {
		const values = Object.fromEntries(wordsOf(ad).map((name) => [name, clean(sent.get(fieldOf(name, version)) ?? "")])) as Wanted;
		typed.push(values);
		const mark = shownAd({ ...ad, ...values });
		if (known.has(mark) || (version > 1 && Object.values(values).every((one) => one === ""))) continue;
		known.add(mark);
		versions.push(values);
		const where = version === 1 ? "" : t`Version ${version}, `;
		for (const name of wordsOf(ad)) {
			const value = values[name] ?? "";
			const most = name in LIMITS ? LIMITS[name as keyof typeof LIMITS] : name === "alt" ? LONGEST_ALT : LONGEST.url;
			if (value === "" && formatOf(ad.format).words[name as "desc"] !== "may") problems.push(t`${where}${told(NAMES[name])}: fill this in.`);
			else if ([...value].length > most) problems.push(t`${where}${told(NAMES[name])}: use ${most} characters or fewer.`);
			else if (name === "url" && !isWebAddress(value)) problems.push(t`${where}${told(NAMES.url)}: use a full web address, such as https://example.com/.`);
		}
	}
	if (versions.length === 0)
		problems.push(t`Nothing is different yet. Change a word. To ask for something else, such as another picture, write it under the ad.`);
	return { typed, versions, problems };
}

/** Keep what a sponsor said, and tell the operator. Without versions, they approve the ad as it is. False when this order has had too many answers today. */
export async function say(db: D1Database, order: Order, ad: Creative, versions: Wanted[], server: string, now: number): Promise<boolean> {
	await ready(db);
	const change = versions.length > 0;
	const many = versions.length > 1 ? `, in ${versions.length} versions` : "";
	const [, kept] = await db.batch([
		// A new answer takes the place of a change that still waits.
		db
			.prepare(
				"UPDATE ad_answers SET status = 'dropped' WHERE creative_id = ?1 AND order_id = ?2 AND status = 'new' AND (SELECT COUNT(*) FROM ad_answers WHERE order_id = ?2 AND at > ?3 AND version = 1) < ?4",
			)
			.bind(ad.id, order.id, now - 86400, DAILY),
		db
			.prepare(
				`INSERT INTO ad_answers (order_id, creative_id, at, ad, status) SELECT ?1, ?2, ?3, ?4, ?5
				WHERE (SELECT COUNT(*) FROM ad_answers WHERE order_id = ?1 AND at > ?6 AND version = 1) < ?7`,
			)
			.bind(order.id, ad.id, now, shownAd({ ...ad, ...versions[0] }), change ? "new" : "approved", now - 86400, DAILY),
		alerting(
			db,
			{
				subject: change ? `A sponsor asked for a change to their ad (order #${order.id})` : `A sponsor approved their ad (order #${order.id})`,
				text: change
					? `The ad stays as it is until you use the change${many}: ${server}/_emdash/admin/plugins/flight/creatives\n\nIt is creative #${ad.id}.`
					: `It is creative #${ad.id}, as it is now.${order.status === "draft" ? " The order is still a draft, so it doesn’t run until you authorize it." : ""}`,
			},
			now,
		),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, 'The sponsor', 'link', 'creative', ?, ? WHERE changes() > 0")
			.bind(now, ad.id, `${change ? `Asked for a change${many}` : "Approved"}, on the page of order #${order.id}`),
		// The others are only there with the first.
		...versions.slice(1).map((one, at) =>
			db
				.prepare(
					`INSERT INTO ad_answers (order_id, creative_id, at, ad, status, version) SELECT ?1, ?2, ?3, ?4, 'new', ?5
					WHERE EXISTS (SELECT 1 FROM ad_answers WHERE order_id = ?1 AND creative_id = ?2 AND at = ?3 AND version = 1 AND status = 'new')
					AND (SELECT COUNT(*) FROM ad_answers WHERE order_id = ?1 AND creative_id = ?2 AND at = ?3 AND version = ?5 AND status = 'new') = 0`,
				)
				.bind(order.id, ad.id, now, shownAd({ ...ad, ...one }), at + 2),
		),
	]);
	return kept.meta.changes > 0;
}

/** What to do with a change that waits: which of its versions to use, and whether the ad as it is goes on beside them. */
export interface Choice {
	use: number[];
	keep: boolean;
}

/**
 * Use versions a sponsor sent, or leave the ad as it is and say why.
 *
 * The first one's words go in the ad itself, unless that goes on too. Every
 * other one becomes an ad of its own, which takes turns with it wherever this
 * order shows it, as often as the ad does.
 *
 * @param id Any version of the change.
 */
export async function answerChange(db: D1Database, id: number, choice: boolean | Choice, words: string, actor: Actor, now: number): Promise<number> {
	await ready(db);
	const change = await db.prepare("SELECT * FROM ad_answers WHERE id = ? AND status = 'new'").bind(id).first<Answer>();
	const gone = "That change was answered, or the sponsor sent another one.";
	if (!change) throw new Problem(gone);
	const reply = clean(words, true);
	if (reply.length > LONGEST.note) throw new Problem(`Your note is over ${LONGEST.note} characters.`);
	const { use, keep } = typeof choice === "boolean" ? { use: choice ? [id] : [], keep: false } : choice;
	const creative = change.creative_id;
	const round = saidOf(
		{ id: creative } as Creative,
		(await answersOn(db, creative)).filter((one) => one.order_id === change.order_id),
	).versions;
	const used = round.filter((one) => use.includes(one.id));
	if (used.length < new Set(use).size) throw new Problem(gone);
	const inPlace = keep ? undefined : used[0];
	const beside = used.filter((one) => one !== inPlace);

	const all = await load(db, { now, sites: actor.sites, ids: { creatives: [creative] }, whole: { orders: [change.order_id] } });
	const ad = all.creatives.find((one) => one.id === creative);
	if (!ad) throw new Problem("That creative is gone.");
	const flights = all.flights.filter((one) => one.order_id === change.order_id && holds(one, creative));
	if (beside.length > 0 && flights.length === 0) throw new Problem("This ad isn’t in a placement, so nothing can take turns with it. Use one version.");
	if (flights.some((one) => adsOf(one).length + beside.length > MOST_ADS))
		throw new Problem(`A flight has at most ${MOST_ADS} ads. Take one out of it, or use fewer versions.`);

	// Taken first, so that two people pressing at once don't make the ads twice.
	const ids = JSON.stringify(used.map((one) => one.id));
	const [taken] = await db.batch([
		db
			.prepare(
				`UPDATE ad_answers SET status = CASE WHEN id IN (SELECT value FROM json_each(?1)) THEN 'used' ELSE 'dropped' END, answered = ?2, reply = CASE id WHEN ?3 THEN ?4 ELSE '' END
				WHERE id IN (SELECT value FROM json_each(?5)) AND (SELECT COUNT(*) FROM ad_answers WHERE id IN (SELECT value FROM json_each(?5)) AND status = 'new') = ?6`,
			)
			.bind(ids, now, (used[0] ?? round[0]).id, reply, JSON.stringify(round.map((one) => one.id)), round.length),
	]);
	if (taken.meta.changes === 0) throw new Problem(gone);
	const wordsIn = (one: Answer) => {
		const wanted = JSON.parse(one.ad) as Ad;
		return Object.fromEntries(wordsOf(ad).flatMap((name) => (wanted[name] === undefined ? [] : [[name, wanted[name]]])));
	};
	const made: number[] = [];
	try {
		for (const one of beside) {
			const name = `${ad.name || `Creative ${ad.id}`}, version ${one.version}`;
			const id = await save(db, "creatives", null, { ...typed("creatives", ad), ...wordsIn(one), name }, actor, now);
			made.push(id);
			await db.prepare("UPDATE ad_answers SET became = ? WHERE id = ?").bind(id, one.id).run();
		}
		if (inPlace) await save(db, "creatives", creative, wordsIn(inPlace), actor, now);
		for (const one of made.length > 0 ? flights : []) {
			const turns = adsOf(one).find((each) => each.creative === creative)?.turns ?? 1;
			await save(db, "flights", one.id, { more: writeMore([...(readMore(one.more) ?? []), ...made.map((id) => ({ creative: id, turns }))]) }, actor, now);
		}
	} catch (error) {
		// Nothing was used, so it waits again.
		await db
			.prepare("UPDATE ad_answers SET status = 'new', answered = 0, reply = '', became = 0 WHERE id IN (SELECT value FROM json_each(?))")
			.bind(JSON.stringify(round.map((one) => one.id)))
			.run();
		for (const id of made) await remove(db, "creatives", id, actor, now).catch(() => {});
		throw error;
	}
	const numbers = used.map((one) => one.version).join(" and ");
	const what =
		round.length === 1 && !keep
			? used.length > 0
				? "The sponsor’s change was used"
				: "The sponsor’s change wasn’t used"
			: used.length > 0
				? `The sponsor’s version ${numbers} ${used.length > 1 ? "were" : "was"} used${keep ? ", beside the ad as it was" : ""}`
				: "None of the sponsor’s versions were used";
	await db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'creative', ?, ?)")
		.bind(now, actor.name, actor.via, creative, what)
		.run();
	return creative;
}
