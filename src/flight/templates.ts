/**
 * Templates: a package, an ad, a site's terms or an email's words, kept to start the next one from, here or on
 * another server. A template only fills in a form. What that form saves is checked like any other, and one from a
 * file waits until an administrator has read it.
 */

import { MOST_HTML, codeOf } from "./html.ts";
import { fieldsOf, numbersOf, scatter } from "./inside.ts";
import type { Placement, Records, Table, Values } from "./store.ts";
import { type Actor, clean, MOST_TERMS, Problem, typed } from "./store.ts";
import { ready } from "./schema.ts";
import { LONGEST_SUBJECT, LONGEST_TEXT } from "./letters.ts";
import { type Kind as Letter, LETTERS, WORDED } from "./sending.ts";
import { homeId } from "./sites.ts";
import { isEmail } from "./positions.ts";
import { span, written } from "./time.ts";

export const KINDS = { packages: "Package", creatives: "Ad", terms: "Terms", email: "Email" } as const;
export type Kind = keyof typeof KINDS;
export const isKind = (value: unknown): value is Kind => typeof value === "string" && Object.hasOwn(KINDS, value);

/** Where a template is kept from, by the screen it was on. */
export const FROM: Record<string, Kind> = { packages: "packages", creatives: "creatives", sites: "terms", letters: "email" };

export interface Template {
	id: number;
	kind: Kind;
	name: string;
	/** What it fills in, as a form sends it. */
	values: Values;
	at: number;
	actor: string;
	/** Whether it came in a file and nobody has said yes to it. */
	waits: number;
}

/** The largest file, in bytes, and the most templates in one. */
export const MOST_FILE = 1_800_000;
const MOST = 50;
const LONG_NAME = 100;
/** How long a file's templates wait for a yes, in seconds. */
const WEEK = 7 * 86400;
const MARK = "flight-templates";

/** What a record has that belongs to one server, one sponsor or one day. */
const LEFT: Record<"packages" | "creatives", string[]> = {
	packages: ["id", "site_id", "placements", "offers_until", "enabled"],
	creatives: [
		...["id", "sponsor_id", "archived", "preview_ends", "preview_page", "found", "code", "needs", "labels", "facts", "counts_to", "after", "coupon_ends"],
		...["img_width", "img_height", "film_size", "seconds", "made_for", "stretches", "look_next"],
	],
};
const PICTURES = ["img", "icon", "dark", "film"];

/** The fields of its other cards. What an ad says from a day on is about that day, so it stays behind. */
const CARDS = numbersOf("cards").flatMap((number) => fieldsOf("cards", number));

/** What a template of a kind can hold, by the names of its form's fields. */
const HOLDS: Record<Kind, string[]> = {
	packages: [
		...["about", "pages", "choose", "voice", "whole", "prepaid", "renew_days", "days", "amount", "currency", "rate", "seasons", "rises", "early_days"],
		...[
			"early_percent",
			"bundle",
			"history",
			"pictures",
			"changing",
			"voice_least",
			"voice_most",
			"pause_most",
			"post",
			"post_price",
			"email_price",
			"name",
			"spots",
			"network",
		],
	],
	creatives: [
		...["name", "format", "sponsored", "title", "desc", "ctatext", "url", "alt", "size", "companies", "tags", "html", "coupon", "answers", "captions"],
		...["silent", "spoken", ...PICTURES],
		...CARDS.map(([field]) => field),
	],
	terms: ["terms"],
	email: ["for", "subject", "text"],
};

type Row = Omit<Template, "values"> & { words: string };
const opened = ({ words, ...rest }: Row): Template => ({ ...rest, values: JSON.parse(words) as Values });

/** Every template, the newest first. What one holds can be long, so only the one that is looked at has it, and emails, whose kind is in it. */
export async function templatesOf(db: D1Database, whole = 0): Promise<Template[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			"SELECT id, kind, name, at, actor, waits, CASE WHEN id = ? OR kind = 'email' THEN words ELSE '{}' END AS words FROM templates ORDER BY waits DESC, id DESC LIMIT 200",
		)
		.bind(whole)
		.all<Row>();
	return results.map(opened);
}

async function one(db: D1Database, id: number): Promise<Template> {
	await ready(db);
	const found = await db.prepare("SELECT * FROM templates WHERE id = ?").bind(id).first<Row>();
	if (!found) throw new Problem("That template is gone.");
	return opened(found);
}

const naming = (value: unknown): string => {
	const name = String(value ?? "")
		.replace(/\s+/g, " ")
		.trim();
	if (name === "") throw new Problem("The template needs a name.");
	return name.slice(0, LONG_NAME);
};

const line = (db: D1Database, id: number | null, what: string, actor: Actor, now: number) =>
	db
		.prepare(
			`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'template', ${id === null ? "last_insert_rowid()" : "?"}, ? WHERE changes() > 0`,
		)
		.bind(now, actor.name, actor.via, ...(id === null ? [] : [id]), what);

async function add(db: D1Database, { kind, name, values }: Pick<Template, "kind" | "name" | "values">, actor: Actor, now: number): Promise<number> {
	const words = JSON.stringify(Object.fromEntries(Object.entries(values).filter(([field]) => HOLDS[kind].includes(field))));
	if (new TextEncoder().encode(words).length > MOST_FILE) throw new Problem("That is too long for a template.");
	const [{ meta }] = await db.batch([
		db.prepare("INSERT INTO templates (kind, name, words, at, actor) VALUES (?, ?, ?, ?, ?)").bind(kind, naming(name), words, now, actor.name),
		line(db, null, `Kept the template “${naming(name)}”`, actor, now),
	]);
	return meta.last_row_id;
}

/** The addresses in an email, in their order. A sentence's end isn't a part of one. */
const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g;
/** What an email says about its own order, by what stands for it in a template. The longest come first, so that no part of one is taken for another. */
function own(letter: { order_id: number; site_id: number; request_id: number }, all: Records): [blank: string, is: string][] {
	const order = all.orders.find((each) => each.id === letter.order_id);
	const request = all.requests.find((each) => each.id === letter.request_id);
	const its = order ?? request;
	return (
		[
			["{days}", its ? span(its.starts, its.ends) : ""],
			["{last day}", its?.ends ? written(its.ends) : ""],
			["{website}", all.sites.find((each) => each.id === letter.site_id)?.name ?? ""],
			["{sponsor}", request?.sponsored ?? all.sponsors.find((each) => each.id === order?.sponsor_id)?.name ?? ""],
		] as [string, string][]
	).filter(([, is]) => is !== "");
}

/** Keep what a record or a screen holds as a template. */
export async function keepTemplate(db: D1Database, view: string, id: number, all: Records, actor: Actor, now: number): Promise<number> {
	const gone = new Problem("That is gone.");
	switch (FROM[view]) {
		case "packages": {
			const its = all.packages.find((each) => each.id === id);
			if (!its) throw gone;
			// The network says itself which websites it has. The emails beside it were chosen.
			const spots = all.placements
				.filter((each) => its.placements.split(",").includes(String(each.id)) && (its.network === "" || isEmail(each.position)))
				.map(called);
			return add(db, { kind: "packages", name: its.name, values: { ...without("packages", typed("packages", its)), spots: spots.join(",") } }, actor, now);
		}
		case "creatives": {
			const its = all.creatives.find((each) => each.id === id);
			if (!its) throw gone;
			const code = its.format === "html" ? await codeOf(db, its.code ?? "") : null;
			if (code && code.files !== "[]") throw new Problem("An ad made from a zip file can’t be a template, because its files belong to it.");
			const values = { ...without("creatives", typed("creatives", its)), ...scatter(its), ...(code && { html: code.html }) };
			return add(db, { kind: "creatives", name: its.name || its.title || its.sponsored, values }, actor, now);
		}
		case "terms": {
			const its = all.sites.find((each) => each.id === id);
			if (!its?.terms) throw new Problem("That site has no terms yet. Write them, and save them first.");
			return add(db, { kind: "terms", name: `Terms of ${its.name}`, values: { terms: its.terms } }, actor, now);
		}
		case "email": {
			const its = all.letters.find((each) => each.id === id);
			if (!its?.text) throw gone;
			if (!WORDED.includes(its.kind)) throw new Problem("That email is about numbers of its own, so its words can’t be a template.");
			// Very short names are in other words too.
			const blanks = own(its, all).filter(([, is]) => is.length > 2);
			const blanked = (text: string) => blanks.reduce((said, [blank, is]) => said.replaceAll(is, blank), text);
			// A link opens one sponsor's own page, so it is never kept.
			const text = its.text
				.split(LINK)
				.map((part) => blanked(part))
				.join("{link}");
			return add(db, { kind: "email", name: LETTERS[its.kind], values: { for: its.kind, subject: blanked(its.subject), text } }, actor, now);
		}
		default:
			throw gone;
	}
}

const without = (kind: "packages" | "creatives", values: Values): Values =>
	Object.fromEntries(Object.entries(values).filter(([name, value]) => !LEFT[kind].includes(name) && value !== ""));

/** What the package form offers while there is no template of one. The price is always the operator's to say. */
export const STARTS: Record<string, { name: string; values: Values }> = {
	share: { name: "A share of one placement for 30 days", values: { name: "Sidebar for a month", voice: "25", days: "30", currency: "USD" } },
	page: { name: "The whole page for a week", values: { name: "The whole page for a week", voice: "100", whole: true, days: "7", currency: "USD" } },
	post: {
		name: "A sponsored post with a share of the sidebar",
		values: { name: "Sponsored post and sidebar", post: "post", voice: "25", days: "30", currency: "USD" },
	},
};

/** A placement by its key, which one on a website and one in its email can share. */
const called = (one: Placement): string => (isEmail(one.position) ? `email:${one.key}` : one.key);

/** The placements a package starts with: the ones it had, by their keys, where one site has them all. */
function placed(spots: string[], whole: boolean, placements: Placement[]): string {
	const sites = [...new Set(placements.map(homeId))];
	const on = (site: number) => placements.filter((each) => homeId(each) === site);
	if (spots.length === 0) return sites.length === 1 && (whole || placements.length === 1) ? placements.map((each) => each.id).join(",") : "";
	const site = sites.find((each) => spots.every((key) => on(each).some((place) => called(place) === key)));
	return site === undefined
		? ""
		: on(site)
				.filter((each) => spots.includes(called(each)))
				.map((each) => each.id)
				.join(",");
}

export interface Filled {
	/** Which template it is, as an address names it. */
	which: string;
	name: string;
	given: Record<string, string>;
}

/** What a template puts in a form. Null where there is no such template, or it is for something else. */
export function fill(which: string, view: string, id: number | undefined, templates: Template[], all: Records): Filled | null {
	const start = view === "packages" && Object.hasOwn(STARTS, which) ? STARTS[which] : undefined;
	const its = start ?? templates.find((each) => String(each.id) === which && each.waits === 0 && each.kind === FROM[view]);
	if (!its) return null;
	const { spots, for: kind, ...values } = its.values as Values & { spots?: string };
	const given: Record<string, string> = Object.fromEntries(
		Object.entries(values).map(([name, value]) => [name, typeof value === "boolean" ? String(Number(value)) : String(value ?? "")]),
	);
	if (view === "packages") {
		given.placements = given.network && !spots ? "" : placed(spots ? spots.split(",") : [], values.whole === true, all.placements);
		const known = all.sites.flatMap((site) => site.pages.map((page) => page.key as string));
		given.pages = (given.pages ?? "")
			.split(",")
			.filter((key) => known.includes(key))
			.join(",");
		if (given.pages === "") given.choose = "0";
	}
	if (view === "letters") {
		const letter = all.letters.find((each) => each.id === id);
		if (!letter || letter.kind !== kind) return null;
		const links = letter.text.match(LINK) ?? [];
		const said = (text: string) => own(letter, all).reduce((words, [blank, is]) => words.replaceAll(blank, is), text);
		given.subject = said(given.subject ?? "");
		// One link fewer leaves its blank, which can't be sent.
		given.text = said(given.text ?? "").replaceAll("{link}", () => links.shift() ?? "{link}");
	}
	return { which, name: its.name, given };
}

/** Change its name, and the words of one that is only words. */
export async function saveTemplate(db: D1Database, id: number, typedIn: Values, actor: Actor, now: number): Promise<void> {
	const its = await one(db, id);
	const name = naming(typedIn.name);
	const words = its.kind === "terms" || its.kind === "email" ? ["terms", "subject", "text"].filter((each) => typeof typedIn[each] === "string") : [];
	const values = checked(its.kind, { ...its.values, ...Object.fromEntries(words.map((each) => [each, String(typedIn[each]).replace(/\r\n?/g, "\n").trim()])) });
	await db.batch([
		db.prepare("UPDATE templates SET name = ?, words = ? WHERE id = ?").bind(name, JSON.stringify(values), id),
		line(db, id, `Changed the template “${name}”`, actor, now),
	]);
}

export async function dropTemplate(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	const { name } = await one(db, id);
	await db.batch([db.prepare("DELETE FROM templates WHERE id = ?").bind(id), line(db, id, `Deleted the template “${name}”`, actor, now)]);
}

/** Say yes to one from a file. */
export async function takeTemplate(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	const { name } = await one(db, id);
	await db.batch([
		db.prepare("UPDATE templates SET waits = 0 WHERE id = ? AND waits = 1").bind(id),
		line(db, id, `Kept the template “${name}” from a file`, actor, now),
	]);
}

/** One, or all of them, as a file for another server. Pictures stay here: they are in this server's library. */
export async function templateFile(db: D1Database, id: number): Promise<{ name: string; text: string }> {
	await ready(db);
	const some =
		id > 0 ? [await one(db, id)] : (await db.prepare("SELECT * FROM templates WHERE waits = 0 ORDER BY id LIMIT ?").bind(MOST).all<Row>()).results.map(opened);
	if (some.length === 0) throw new Problem("There are no templates yet.");
	const templates = some.map(({ kind, name, values }) => ({ kind, name, values: kind === "creatives" ? unpictured(values) : values }));
	const called =
		some.length === 1
			? some[0].name
					.toLowerCase()
					.replace(/[^a-z0-9]+/g, "-")
					.replace(/^-|-$/g, "")
			: "";
	return { name: `template${called ? `-${called}` : "s"}.json`, text: `${JSON.stringify({ [MARK]: 1, templates }, null, "\t")}\n` };
}

/** The fields that name a picture or a film: an ad's own, and those of its cards. */
const PICTURED = new Set([...PICTURES, ...CARDS.flatMap(([field, part]) => (["img", "dark"].includes(part) ? [field] : []))]);
const unpictured = (values: Values): Values => Object.fromEntries(Object.entries(values).filter(([name]) => !PICTURED.has(name)));

/** A server with one of each thing, so that a template is checked by the rules of its form. */
const MADE_UP = {
	...{ packages: [], codes: [], creatives: [], orders: [], flights: [], mentions: [], prospects: [], requests: [], letters: [] },
	sponsors: [{ id: 1, name: "Sponsor" }],
	placements: [{ id: 1, site_id: 1, key: "spot", name: "Spot" }],
};

/** What a template holds, as its form would take it. It refuses what the form refuses. */
function checked(kind: Kind, values: Values): Values {
	const kept = Object.fromEntries(Object.entries(values).filter(([name]) => HOLDS[kind].includes(name)));
	const text = (name: string) => String(kept[name] ?? "");
	if (kind === "terms") {
		if (text("terms") === "") throw new Problem("There are no terms in it.");
		if (text("terms").length > MOST_TERMS) throw new Problem(`The terms are over ${MOST_TERMS.toLocaleString("en-US")} characters.`);
		return kept;
	}
	if (kind === "email") {
		if (!WORDED.includes(text("for") as Letter)) throw new Problem("It is for an email this server doesn’t write.");
		if (text("subject") === "" || text("text") === "") throw new Problem("The email needs a subject and some words.");
		if (text("subject").length > LONGEST_SUBJECT || text("text").length > LONGEST_TEXT) throw new Problem("The email is too long.");
		return kept;
	}
	const pages = text("pages").split(",").filter(Boolean);
	const all = { ...MADE_UP, sites: [{ id: 1, name: "Site", key: "site", pages: pages.map((key) => ({ key, name: key, match: "" })) }] } as unknown as Records;
	if (text("html").length > MOST_HTML) throw new Problem(`Its HTML is over ${MOST_HTML.toLocaleString("en-US")} characters.`);
	clean(kind as Table, { ...kept, name: text("name") || "Template", placements: ["1"], sponsor_id: "1", pages }, all);
	return kept;
}

/** Read a file. What is in it waits, in place of what an earlier one left waiting. */
export async function readTemplates(db: D1Database, file: Uint8Array, actor: Actor, now: number): Promise<number> {
	await ready(db);
	const wrong = "That file has no templates in it. Choose one that was downloaded under Templates on a Flight server.";
	let said: { templates?: unknown };
	try {
		said = JSON.parse(new TextDecoder().decode(file)) as typeof said;
	} catch {
		throw new Problem(wrong);
	}
	if (typeof said !== "object" || said === null || !(MARK in said) || !Array.isArray(said.templates) || said.templates.length === 0) throw new Problem(wrong);
	if (said.templates.length > MOST) throw new Problem(`A file can have ${MOST} templates.`);
	const rows = said.templates.map((each: { kind?: unknown; name?: unknown; values?: unknown } | null, at) => {
		const which = `Template ${at + 1} in the file`;
		if (!isKind(each?.kind)) throw new Problem(`${which} is of a kind this server doesn’t know. A newer version may.`);
		const values = Object.entries(typeof each.values === "object" && each.values !== null ? each.values : {}).filter(([, value]) =>
			["string", "number", "boolean"].includes(typeof value),
		);
		try {
			const its = checked(each.kind, each.kind === "creatives" ? unpictured(Object.fromEntries(values)) : Object.fromEntries(values));
			return [each.kind, naming(each.name), JSON.stringify(its), now, actor.name] as const;
		} catch (error) {
			throw error instanceof Problem ? new Problem(`${which} can’t be used. ${error.message}`) : error;
		}
	});
	await db.batch([
		db.prepare("DELETE FROM templates WHERE waits = 1"),
		...rows.map((row) => db.prepare("INSERT INTO templates (kind, name, words, at, actor, waits) VALUES (?, ?, ?, ?, ?, 1)").bind(...row)),
	]);
	return rows.length;
}

/** What nobody said yes to within a week. */
export async function tidyTemplates(db: D1Database, now: number): Promise<void> {
	await ready(db);
	await db
		.prepare("DELETE FROM templates WHERE waits = 1 AND at < ?")
		.bind(now - WEEK)
		.run();
}
