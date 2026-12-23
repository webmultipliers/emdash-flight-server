/**
 * Requests: what a sponsor asks for on a site's own page (sponsor.ts), and
 * what the operator makes of it.
 *
 * A request is not a record that runs. Until the operator books it, nothing a
 * stranger sent is in the sponsors, creatives or orders. Booking makes them
 * all at once, as a draft.
 */

import { alerting } from "./alerts.ts";
import { type Held, openings, type Span, taken } from "./availability.ts";
import { isWebAddress, LIMITS } from "./creative.ts";
import { newKey } from "./links.ts";
import { fromUnits, priceIn } from "./orders.ts";
import { parts } from "./pages.ts";
import { ready } from "./schema.ts";
import type { Site } from "./sites.ts";
import { type Actor, book, load, ORDER, type Package, type Placement, Problem, type SponsorRequest } from "./store.ts";
import { addDays, isDay } from "./time.ts";

/** The most one sender may ask for in a day, and the most that may wait on one site. */
export const DAILY = 10;
export const WAITING = 100;

/** How long a draft made from a request holds its days, in days, unless the operator says otherwise. */
export const HOLD = 14;

/** How far ahead a sponsor may start, in days. */
export const AHEAD = 365;

/** The longest each answer may be, in characters. The message's own limits are the ad's. */
export const LONGEST = { ...LIMITS, website: 300, email: 254, url: 1000, note: 1000 };

export const REQUEST_KEY = /^[a-f0-9]{32}$/;

/** How long a declined request is kept, in days. */
export const FORGET = 90;

/** What a sponsor fills in. */
export type Answers = Record<"package" | "page" | "starts" | "sponsored" | "website" | "email" | "desc" | "ctatext" | "url" | "note" | "agree", string>;

/** What keeps a package off its site's page. A sponsor writes a text ad, so every placement has to take one. */
export function packageProblems(one: Package, placements: Placement[]): string[] {
	const its = placements.filter((placement) => parts(one.placements).includes(String(placement.id)));
	const problems = its.filter((placement) => !placement.enabled).map((placement) => `${placement.name} is off.`);
	return [
		...problems,
		...its
			.filter((placement) => !parts(placement.formats).includes("text"))
			.map((placement) => `${placement.name} doesn’t take text ads, the kind a sponsor can write.`),
	];
}

/** The first days a package can start, on the pages it would be for. */
export function packageOpenings(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string): Span[] {
	const busy = placements
		.filter((placement) => parts(one.placements).includes(String(placement.id)))
		.flatMap((placement) => taken({ sponsor: 0, placement: placement.id, tier: "paid", voice: one.voice, pages, except: [], devices: [] }, bookings));
	return openings(busy, one.days, { starts: addDays(today, 1), ends: addDays(today, AHEAD) });
}

const written = (day: string): string =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

/**
 * The day after which a package could start on more days than now, because a
 * booking someone is still deciding about is only held until then. Or empty.
 */
export function heldUntil(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string): string {
	const open = (some: Held[]) => JSON.stringify(packageOpenings(one, pages, placements, some, today));
	const now = open(bookings);
	const ends = [...new Set(bookings.map((each) => each.until).filter(Boolean))].sort();
	return ends.find((end) => open(bookings.filter((each) => each.until === "" || each.until > end)) !== now) ?? "";
}

/** The first days that can be chosen, in words, or empty when every one can. */
export function sayOpenings(open: Span[], today: string, until = ""): string {
	const held = until ? `. Other days are on hold until ${written(until)}, and may come free after that` : "";
	const last = addDays(today, AHEAD);
	if (open.length === 0) return until ? `no free days right now${held}` : "fully booked for the next year";
	if (open.length === 1 && open[0].starts === addDays(today, 1) && open[0].ends === last) return "";
	const said = open
		.slice(0, 3)
		.map(({ starts, ends }) =>
			ends === last ? `from ${written(starts)} on` : starts === ends ? `on ${written(starts)}` : `from ${written(starts)} to ${written(ends)}`,
		);
	return `can start ${said.join(", or ")}${open.length > 3 ? ", or later" : ""}${held}`;
}

/** Typed words without characters that hide or turn others around. Only a note keeps its lines. */
export function clean(value: string, lines = false): string {
	const plain = value
		.normalize("NFC")
		.replace(/\r\n?/g, "\n")
		.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");
	return (lines ? plain.replace(/[^\P{Cc}\n]/gu, " ") : plain.replace(/[\p{Cc}\s]+/gu, " ")).trim();
}

/** Characters that take no room or can't be seen. */
const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** A name as people tell it from another: however it is typed, and without what can't be seen. */
export const nameKey = (name: string): string => name.normalize("NFKC").replace(UNSEEN, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Whether a mail app could make a link of it. */
const linkable = (words: string): boolean => /[^\s.][.\u3002\uFF0E\uFF61][^\s.]|:\/\/|@/u.test(words.normalize("NFKC"));

/** Read a sent form, and say what is wrong with each answer. */
export function readAnswers(
	sent: URLSearchParams,
	packages: Package[],
	today: string,
	open: (one: Package, pages: string[]) => Span[],
	terms = "",
): { answers: Answers; problems: Partial<Answers> } {
	const names = ["package", "starts", "sponsored", "website", "email", "desc", "ctatext", "url", "note", "agree"] as const;
	const answers = Object.fromEntries(names.map((name) => [name, clean(sent.get(name) ?? "", name === "note")])) as Answers;
	answers.sponsored = clean(answers.sponsored.replace(UNSEEN, ""));
	const chosen = packages.find((one) => String(one.id) === answers.package);
	// Each package that lets a sponsor pick a page has a list of its own.
	answers.page = chosen?.choose ? (sent.get(`page-${chosen.id}`) ?? "") : "";
	const problems: Partial<Answers> = {};
	const empty = {
		sponsored: "Enter your business’s name.",
		email: "Enter your email address.",
		desc: "Write your message.",
		ctatext: "Write your link’s text.",
		url: "Enter the address your ad opens.",
		website: "Enter your website’s address.",
	};
	for (const [name, problem] of Object.entries(empty) as [keyof typeof empty, string][]) if (answers[name] === "") problems[name] = problem;
	for (const [name, most] of Object.entries(LONGEST) as [keyof typeof LONGEST, number][]) {
		if (name !== "title" && [...answers[name]].length > most) problems[name] = `Use ${most} characters or fewer.`;
	}
	for (const name of ["website", "url"] as const)
		if (!problems[name] && !isWebAddress(answers[name])) problems[name] = "Use a full web address, such as https://example.com/.";
	if (!problems.email && !/^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:.]+$/.test(answers.email))
		problems.email = "Use an email address such as name@example.com.";
	if (!chosen) problems.package = "Choose a package.";
	if (terms !== "" && answers.agree !== terms)
		problems.agree =
			answers.agree === "" ? "Accept the terms to send your request." : "The terms changed since you opened this page. Read them again, then accept them.";
	if (!isDay(answers.starts) || answers.starts <= today || answers.starts > addDays(today, AHEAD))
		problems.starts = "Choose a day from tomorrow to a year from now.";
	if (chosen?.choose && !parts(chosen.pages).includes(answers.page)) problems.page = "Choose a page.";
	if (chosen && !problems.starts && !problems.page) {
		const free = open(chosen, pagesOf(chosen, answers.page));
		if (!free.some((one) => one.starts <= answers.starts && answers.starts <= one.ends))
			problems.starts = `Those days are taken. This package ${free.length === 0 ? "is " : ""}${sayOpenings(free, today)}.`;
	}
	return { answers, problems };
}

/** The pages a package is for, or the one that was picked. */
const pagesOf = (one: Package, page: string): string[] => (one.choose ? [page] : parts(one.pages));

const KEPT = [
	"package",
	"placements",
	"pages",
	"voice",
	"starts",
	"ends",
	"amount",
	"currency",
	"sponsored",
	"website",
	"email",
	"desc",
	"ctatext",
	"url",
	"note",
] as const;

/** What was asked for and agreed to, in the words the sponsor read. It is written once and never changed by a later edit. */
export interface Agreed {
	site: string;
	package: string;
	where: string;
	pages: string;
	starts: string;
	ends: string;
	voice: number;
	price: string;
	sponsored: string;
	website: string;
	email: string;
	desc: string;
	ctatext: string;
	url: string;
	note: string;
	/** The terms they accepted, or empty when there were none. */
	terms: string;
	/** When, in seconds. */
	at: number;
}

/** Which terms a form was opened with, so nobody accepts words they weren't shown. */
export async function termsMark(terms: string): Promise<string> {
	if (terms === "") return "";
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(terms)));
	return Array.from(hash.slice(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Keep a request, and return the key of its private link, or null when this
 * sender or this site has too many. Sent twice by the same form, it is kept
 * once.
 */
export async function ask(
	db: D1Database,
	site: Site,
	chosen: Package,
	answers: Answers,
	form: string,
	sender: string,
	server: string,
	now: number,
	placements: Placement[] = [],
): Promise<string | null> {
	await ready(db);
	const { sponsored, website, email, desc, ctatext, url, note, starts } = answers;
	const row = {
		package: chosen.name,
		placements: chosen.placements,
		pages: pagesOf(chosen, answers.page).join(","),
		voice: chosen.voice,
		starts,
		ends: addDays(starts, chosen.days - 1),
		amount: chosen.amount,
		currency: chosen.currency,
		sponsored,
		website,
		email,
		desc,
		ctatext,
		url,
		note,
	};
	const named = (keys: string[]) => keys.map((key) => site.pages.find((one) => one.key === key)?.name ?? key).join(", ");
	const agreed: Agreed = {
		...{ site: site.name, package: row.package, pages: named(parts(row.pages)), starts, ends: row.ends, voice: row.voice },
		where: placements
			.filter((one) => parts(chosen.placements).includes(String(one.id)))
			.map((one) => one.name)
			.join(", "),
		price: row.amount === null ? "Price on request" : priceIn(row.amount, row.currency),
		...{ sponsored, website, email, desc, ctatext, url, note, terms: site.terms, at: now },
	};
	const same = async () => {
		const found = REQUEST_KEY.test(form) ? await db.prepare("SELECT * FROM sponsor_requests WHERE form = ?").bind(form).first<SponsorRequest>() : null;
		return found && { key: found.key, is: found.site_id === site.id && KEPT.every((name) => found[name] === row[name]) };
	};
	const before = await same();
	if (before?.is) return before.key;
	const key = newKey();
	// The same form, filled in again with something else, is another request.
	const its = before || !REQUEST_KEY.test(form) ? "" : form;
	const who = linkable(sponsored) ? "A sponsor" : sponsored;
	try {
		const [, kept] = await db.batch([
			db
				.prepare(`INSERT INTO request_senders (day, sender, sent) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET sent = sent + 1 WHERE sent < ${DAILY}`)
				.bind(new Date(now * 1000).toISOString().slice(0, 10), sender),
			db
				.prepare(
					`INSERT INTO sponsor_requests (key, site_id, at, agreed, form, ${KEPT.join(", ")}) SELECT ?1, ?2, ?3, ?4, ?5, ${KEPT.map((_, place) => `?${place + 6}`).join(", ")}
					WHERE changes() > 0 AND (SELECT COUNT(*) FROM sponsor_requests WHERE status = 'new' AND site_id = ?2) < ${WAITING}`,
				)
				.bind(key, site.id, now, JSON.stringify(agreed), its, ...KEPT.map((name) => row[name])),
			alerting(
				db,
				{
					subject: `${who} wants to sponsor ${site.name}`,
					text: `${who} asked for “${chosen.name}” on ${site.name}, from ${starts} to ${row.ends}.\n\nNothing runs until you answer it: ${server}/_emdash/admin/plugins/flight/requests`,
				},
				now,
			),
		]);
		return kept.meta.changes > 0 ? key : null;
	} catch (error) {
		// Pressed twice at the same moment. The other one was kept.
		const theirs = String(error).includes("UNIQUE") ? await same() : null;
		if (theirs?.is) return theirs.key;
		throw error;
	}
}

async function find(db: D1Database, id: number): Promise<SponsorRequest> {
	await ready(db);
	const found = await db.prepare("SELECT * FROM sponsor_requests WHERE id = ?").bind(id).first<SponsorRequest>();
	if (!found) throw new Problem("That request is gone.");
	return found;
}

const reply = (words: string): string => {
	const plain = clean(words, true);
	if (plain.length > LONGEST.note) throw new Problem(`Your note is over ${LONGEST.note} characters.`);
	return plain;
};

const logged = (db: D1Database, id: number, what: string, actor: Actor, now: number, only = "") =>
	db
		.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'request', ?, ? ${only}`)
		.bind(now, actor.name, actor.via, id, what);

/**
 * Make a request a draft booking: the sponsor, its text ad, its order and a
 * flight in each placement. Returns the order's ID. One that was declined can
 * still be booked.
 *
 * @param sponsor The sponsor it is from, or null for a new one.
 * @param until The last day the draft holds its days, or empty for no end.
 */
export async function bookRequest(db: D1Database, id: number, sponsor: number | null, words: string, actor: Actor, now: number, until = ""): Promise<number> {
	const one = await find(db, id);
	if (one.status === "booked") throw new Problem("That request is already booked.");
	const all = await load(db);
	// Anyone can type any name, so whose it is is for the operator to say.
	if (sponsor === null && all.sponsors.some((other) => nameKey(other.name) === nameKey(one.sponsored)))
		throw new Problem(
			`There already is a sponsor named ${one.sponsored}. If this is from them, choose them. If not, give the other one a different name first.`,
		);
	const ids = parts(one.placements).map(Number);
	if (ids.some((placement) => !all.placements.some((other) => other.id === placement)))
		throw new Problem("One of its placements was deleted, so book it by hand.");
	const { sponsored, website, desc, ctatext, url, starts, ends, currency } = one;
	const values = {
		...{ booking: `request ${id}`, sponsored, website, contact: one.email, desc, ctatext, url, starts, ends, currency },
		...{
			name: one.package,
			kind: "paid",
			amount: one.amount === null ? "" : fromUnits(one.amount, currency),
			voice: one.voice,
			share: 1,
			placements: ids,
			pages: parts(one.pages),
			held_until: until,
		},
		...(sponsor !== null && { sponsor_id: sponsor }),
	};
	const { id: order } = await book(db, values, actor, now, "draft", [
		db.prepare(`UPDATE sponsor_requests SET status = 'booked', reply = ?, answered = ?, order_id = ${ORDER} WHERE id = ?`).bind(reply(words), now, id),
		logged(db, id, "Booked as a draft", actor, now),
	]);
	return order;
}

/** Say no to a request. The sponsor's link says so. */
export async function declineRequest(db: D1Database, id: number, words: string, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	const [declined] = await db.batch([
		db.prepare("UPDATE sponsor_requests SET status = 'declined', reply = ?, answered = ? WHERE id = ? AND status = 'new'").bind(reply(words), now, id),
		logged(db, id, "Declined", actor, now, "WHERE changes() > 0"),
	]);
	if (declined.meta.changes === 0) throw new Problem("That request was already answered.");
}

/** Say no to several at once, without a note. One that was answered since is left alone. */
export async function declineSeveral(db: D1Database, ids: number[], actor: Actor, now: number): Promise<number> {
	await ready(db);
	const answers = await db.batch(
		ids.flatMap((id) => [
			db.prepare("UPDATE sponsor_requests SET status = 'declined', answered = ? WHERE id = ? AND status = 'new'").bind(now, id),
			logged(db, id, "Declined", actor, now, "WHERE changes() > 0"),
		]),
	);
	return answers.filter((one, place) => place % 2 === 0 && one.meta.changes > 0).length;
}

/** Delete a request and what its sender told. Its link stops working, also where it became the order's. A booking made from it stays. */
export async function deleteRequest(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	await db.batch([
		db.prepare("UPDATE order_links SET key = NULL WHERE key = (SELECT key FROM sponsor_requests WHERE id = ?)").bind(id),
		db.prepare("DELETE FROM sponsor_requests WHERE id = ?").bind(id),
		logged(db, id, "Deleted", actor, now, "WHERE changes() > 0"),
	]);
}
