/**
 * A spreadsheet of bookings, saved as CSV, with a row for each. Everyone's is
 * laid out differently, so the operator can say which column is which, and what
 * can be read two ways is asked about, never guessed. Pure.
 */

import { decimals } from "../orders.ts";
import type { Placement } from "../store.ts";
import type { Site } from "../sites.ts";
import { addDays, isDay } from "../time.ts";
import { asKey, emptySource, type Source } from "./source.ts";

/** The most bookings one file can have. */
export const MOST_BOOKINGS = 2000;
/** The most columns that are read. */
const MOST_COLUMNS = 60;
/** How far down the names of the columns can be, under a title. */
const DEEPEST = 10;
/** The unknown placements that are asked about, so that a wrong column doesn't make a form without an end. */
export const MOST_PLACES = 25;

/** What a column can be, what it is called in the form, and what people call it. The first name is the one in the example. */
export const FIELDS = {
	sponsor: ["Sponsor", "sponsor, advertiser, client, company, brand, customer, account, business, sponsor name, company name"],
	website: ["Their website", "website, homepage, domain, sponsor website, company website"],
	contact: ["Contact, such as an email address", "contact, email, e mail, contact email, contact person, contact name"],
	name: ["Name of the booking, for your own lists", "campaign, order, deal, booking, campaign name, order name"],
	placement: ["Placement", "placement, slot, spot, position, zone, ad slot, ad spot, ad unit, ad space, location, where, inventory, product, package"],
	starts: [
		"First day. It can also hold both days, or a month",
		"first day, start, starts, start date, from, begin, begins, go live, dates, run dates, flight dates, period, month, date, when",
	],
	ends: [
		"Last day. It can also hold how long it runs, such as 2 weeks",
		"last day, end, ends, end date, until, to, through, finish, stop, duration, length, days, weeks, months",
	],
	amount: ["Price", "price, amount, fee, cost, rate, total, value, gross, budget"],
	currency: ["Currency of the price", "currency"],
	payment: ["Whether it is paid", "paid, payment, payment status, paid yet, is paid"],
	reference: ["Invoice number or other reference", "invoice, reference, ref, po, invoice number, invoice no, po number"],
	voice: ["Share of voice, in percent", "share of voice, share, sov"],
	title: ["Headline of the ad", "headline, title, ad title"],
	desc: ["Message of the ad", "message, copy, ad copy, ad text, text, body"],
	url: ["Link of the ad", "link, url, landing page, target url, destination, click url"],
} as const;
export type Field = keyof typeof FIELDS;
export const FIELD_NAMES = Object.keys(FIELDS) as Field[];

export interface Sheet {
	/** The names of its columns, and in which row of the file they are. */
	names: string[];
	at: number;
	/** The rows below, each with its number in the file. */
	rows: { row: number; cells: string[] }[];
}

/** What the operator says about a file. */
export interface SheetChoices {
	/** The number of each field's column, from 0. */
	columns: Partial<Record<Field, number>>;
	/** How 03/04 is read. */
	order: "" | "day" | "month";
	/** Of days without one. */
	year: string;
	/** How many days a booking runs that has no last day. */
	days: string;
	/** Of voice, for bookings that don't say. */
	voice: string;
	/** What a name that is no placement stands for: a placement's ID, `new:` and a site's ID, or nothing. */
	places: Record<string, string>;
}

/** What has to be said about a file before all of it can be read. */
export interface SheetAsks {
	/** A day in it that can be read two ways. */
	order: string;
	/** A day in it without a year. */
	year: string;
	/** Whether a booking has no last day. */
	days: boolean;
	/** The names that are no placement here. The empty one stands for rows without any. */
	places: string[];
	/** Whether any of them leaves a booking out. */
	without: boolean;
}

/** Words as they are compared: small, without accents and signs. */
export const plain = (words: string): string =>
	words
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
const tidy = (words: string): string => words.replace(/\s+/g, " ").trim();

/** The words of a file, however a spreadsheet wrote them. Excel still writes some in the old Windows letters. */
export function readText(file: Uint8Array): string {
	if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder("utf-16le").decode(file);
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(file);
	} catch {
		return new TextDecoder("windows-1252").decode(file);
	}
}

/** The cells of a CSV file. */
export function cellsOf(text: string, between: string, most = Infinity): string[][] {
	const rows: string[][] = [[]];
	let [cell, quoted] = ["", false];
	for (let at = 0; at < text.length; at++) {
		const one = text[at];
		if (quoted) {
			if (one !== '"') cell += one;
			else if (text[at + 1] === '"') cell += text[++at];
			else quoted = false;
		} else if (one === '"' && cell.trim() === "") [cell, quoted] = ["", true];
		else if (one === between || one === "\n") {
			(rows.at(-1) as string[]).push(cell.trim());
			cell = "";
			if (one === "\n") {
				if (rows.length >= most) return rows;
				rows.push([]);
			}
		} else cell += one;
	}
	(rows.at(-1) as string[]).push(cell.trim());
	return rows;
}

/** Which field each column is, by its name. First the ones named exactly so, then the ones whose name holds it. */
export function guess(names: string[]): Partial<Record<Field, number>> {
	const said = names.map(plain);
	const found: Partial<Record<Field, number>> = {};
	const free = (at: number) => at >= 0 && !Object.values(found).includes(at);
	for (const exact of [true, false])
		for (const field of FIELD_NAMES) {
			if (found[field] !== undefined) continue;
			for (const word of FIELDS[field][1].split(", ")) {
				const at = said.findIndex((name, column) => free(column) && (exact ? name === word : ` ${name} `.includes(` ${word} `)));
				if (at < 0) continue;
				found[field] = at;
				break;
			}
		}
	return found;
}

/** A file's bookings, or null when it is no table. */
export function readSheet(text: string): Sheet | null {
	const said = /^\uFEFF?sep=(.)\r?\n/.exec(text);
	const words = text
		.slice(said?.[0].length ?? 0)
		.replace(/^\uFEFF/, "")
		.replace(/\r\n?/g, "\n");
	if (words.includes("\0")) return null;
	const wide = (between: string) => cellsOf(words, between, DEEPEST * 2).reduce((sum, row) => sum + row.length - 1, 0);
	const between = said?.[1] ?? [",", ";", "\t", "|"].map((one) => [wide(one), one] as const).sort((a, b) => b[0] - a[0])[0][1];
	const cells = cellsOf(words, between).map((row) => row.slice(0, MOST_COLUMNS));
	const filled = (row: string[]) => row.filter(Boolean).length;
	// The names are in the row that most looks like them. Above it can be a title.
	const known = cells.slice(0, DEEPEST).map((row) => (filled(row) > 1 ? Object.keys(guess(row)).length : -1));
	const best = Math.max(...known);
	const at = best > 1 ? known.indexOf(best) : known.findIndex((one) => one >= 0);
	if (at < 0) return null;
	const rows = cells.flatMap((row, index) => (index > at && filled(row) > 0 ? [{ row: index + 1, cells: row }] : []));
	return rows.length > 0 ? { names: cells[at], at: at + 1, rows } : null;
}

/** Months as they are written in a few languages, long and short. */
let months: Map<string, number> | undefined;
function monthOf(word: string): number | undefined {
	if (!months) {
		months = new Map([["sept", 9]]);
		for (const language of ["en", "de", "fr", "es", "it", "nl", "pt"])
			for (const month of ["long", "short"] as const) {
				const format = new Intl.DateTimeFormat(language, { month, timeZone: "UTC" });
				for (let at = 0; at < 12; at++) {
					const name = plain(format.format(Date.UTC(2027, at, 1)));
					if (!months.has(name)) months.set(name, at + 1);
				}
			}
	}
	return months.get(word);
}

/** What one date says. Without a day it is a whole month, or `long` of them. */
interface Said {
	y?: number;
	m?: number;
	d?: number;
	long?: number;
}

const year = (typed: string | undefined): number | undefined => (typed === undefined ? undefined : Number(typed) + (typed.length < 3 ? 2000 : 0));

/** One date, null when it is none, or "order" when it can be read two ways and nobody said which. */
export function readOne(typed: string, order: SheetChoices["order"]): Said | null | "order" {
	const text = tidy(typed)
		.replace(/[T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?( ?[ap]m)?Z?$/i, "")
		.replace(/\b(mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun)(day)?\b[.,]*/gi, "")
		.trim();
	let its = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
	if (its) return { y: Number(its[1]), m: Number(its[2]), d: Number(its[3]) };
	its = /^(\d{4})[-/.](\d{1,2})$/.exec(text);
	if (its) return { y: Number(its[1]), m: Number(its[2]) };
	its = /^(\d{1,2})[-/.](\d{4})$/.exec(text);
	if (its) return { y: Number(its[2]), m: Number(its[1]) };
	its = /^(\d{1,2})([-/.])(\d{1,2})(?:\2(\d{4}|\d{2})?)?$/.exec(text);
	if (its) {
		const [one, two] = [Number(its[1]), Number(its[3])];
		const y = year(its[4]);
		if (one > 12 || (two <= 12 && order === "day") || one === two) return { y, m: two, d: one };
		if (two > 12 || order === "month") return { y, m: one, d: two };
		return "order";
	}
	// A spreadsheet's own number for a day, which is what it saves when a cell isn't shown as a date.
	if (/^[45]\d{4}$/.test(text)) {
		const [y, m, d] = addDays("1899-12-30", Number(text)).split("-").map(Number);
		return { y, m, d };
	}
	its = /^(\p{L}+)\.?[- ]?['’](\d{2})$/u.exec(text) ?? /^(\p{L}+)-(\d{2})$/u.exec(text);
	if (its && monthOf(plain(its[1]))) return { m: monthOf(plain(its[1])), y: year(its[2]) };
	const words = plain(text.replace(/(\d)(st|nd|rd|th)\b/gi, "$1")).replace(/\b(of|de|del)\b ?/g, "");
	its = /^q([1-4])(?: (\d{4}|\d{2}))?$/.exec(words);
	if (its) return { m: Number(its[1]) * 3 - 2, y: year(its[2]), long: 3 };
	its = /^(\p{L}+)(?: (\d{1,2}))?(?: (\d{4}|(?<= \d{1,2} )\d{2}))?$/u.exec(words);
	if (its && monthOf(its[1])) return { m: monthOf(its[1]), d: its[2] === undefined ? undefined : Number(its[2]), y: year(its[3]) };
	its = /^(\d{1,2}) (\p{L}+)(?: (\d{4}|\d{2}))?$/u.exec(words);
	if (its && monthOf(its[2])) return { d: Number(its[1]), m: monthOf(its[2]), y: year(its[3]) };
	its = /^(\d{1,2})(?: (\d{4}))?$/.exec(words);
	return its ? { d: Number(its[1]), y: year(its[2]) } : null;
}

/** One date, or a first and a last one in the same cell. */
function readBoth(typed: string, order: SheetChoices["order"]): [Said, Said | undefined] | null | "order" {
	const one = readOne(typed, order);
	if (one === "order" || one) return one === "order" ? one : [one, undefined];
	const cut = [/\s+(?:to|until|till|through|thru|bis|au|al)\s+/i, /\s*[–—→]\s*/, /\s+-+>?\s+/].find((between) => typed.split(between).length === 2);
	const halves = cut ? typed.split(cut) : typed.split("-").length === 2 ? typed.split("-") : [];
	if (halves.length !== 2) return null;
	const [from, to] = halves.map((half) => readOne(half, order));
	return from === "order" || to === "order" ? "order" : from && to ? [from, to] : null;
}

export const written = ({ y, m, d }: Said): string => {
	const day = [String(y).padStart(4, "0"), String(m).padStart(2, "0"), String(d).padStart(2, "0")].join("-");
	return isDay(day) ? day : "";
};
/** The day before the same day so many months later. */
const monthsOn = (day: string, many: number): string => {
	const [y, m, d] = day.split("-").map(Number);
	const last = new Date(Date.UTC(y, m - 1 + many + 1, 0)).getUTCDate();
	const next = new Date(Date.UTC(y, m - 1 + many, Math.min(d, last))).toISOString().slice(0, 10);
	return addDays(next, d > last ? 0 : -1);
};

/** How long a booking runs, as "2 weeks" says it, from its first day. The column's name says of what a bare number is. */
function readLength(typed: string, column: string, from: string): string | null {
	const its = /^(\d{1,3}) ?(\p{L}*)$/u.exec(plain(typed));
	const what = its && /(day|week|month|year)/.exec(its[2] || plain(column))?.[1];
	if (!its || !what || Number(its[1]) < 1) return null;
	const many = Number(its[1]);
	return what === "day" || what === "week" ? addDays(from, many * (what === "week" ? 7 : 1) - 1) : monthsOn(from, many * (what === "year" ? 12 : 1));
}

/** A booking's days, or why they can't be read. */
function readDays(first: string, last: string, column: string, choices: SheetChoices): { starts: string; ends: string } | { why: string } | "order" | "year" {
	const from = readBoth(first, choices.order);
	if (from === "order") return from;
	if (first === "") return { why: "It has no first day." };
	if (!from) return { why: `“${first.slice(0, 40)}” isn’t a day this can read.` };
	const start = { ...from[0] };
	let end = from[1] && { ...from[1] };
	const lasts = last !== "" && !/^(-+|–|—|n\/?a|tbd|tbc|open|ongoing|none)$/i.test(last);
	const length = lasts && /^\d{1,3}\s*\p{L}*$/u.test(last) && !monthOf(plain(last).replace(/^\d+ ?/, "")) ? last : "";
	if (lasts && length === "") {
		const to = readBoth(last, choices.order);
		if (to === "order") return to;
		if (!to) return { why: `“${last.slice(0, 40)}” isn’t a day this can read.` };
		end = { ...(to[1] ?? to[0]) };
	}
	// What one of the two leaves out is in the other: Jan 5 – 11, 2027.
	const said = Number(choices.year) || undefined;
	start.m ??= end?.m;
	if (start.y === undefined && end?.y !== undefined) start.y = end.y - (end.m !== undefined && (start.m ?? 0) > end.m ? 1 : 0);
	start.y ??= said;
	if (start.m === undefined) return { why: `“${first.slice(0, 40)}” isn’t a day this can read.` };
	if (start.y === undefined) return "year";
	if (end) {
		end.m ??= start.m;
		end.y ??= start.y + (end.m < start.m ? 1 : 0);
	} else if (start.d === undefined && length === "") end = { ...start };
	const starts = written({ ...start, d: start.d ?? 1 });
	if (starts === "") return { why: `“${first.slice(0, 40)}” isn’t a day there is.` };
	if (length !== "") {
		const ends = readLength(length, column, starts);
		return ends ? { starts, ends } : { why: `“${last.slice(0, 40)}” isn’t a day this can read.` };
	}
	if (!end) return { starts, ends: "" };
	const ends = end.d === undefined ? monthsOn(written({ ...end, d: 1 }), end.long ?? 1) : written(end);
	if (ends === "") return { why: `“${(last || first).slice(0, 40)}” isn’t a day there is.` };
	return ends < starts ? { why: `Its last day, ${ends}, is before its first, ${starts}.` } : { starts, ends };
}

/** A currency a price or a column's name says. A dollar sign alone doesn't. */
const currencyIn = (words: string): string =>
	words.includes("€")
		? "EUR"
		: words.includes("£")
			? "GBP"
			: (words
					.toUpperCase()
					.match(/\b[A-Z]{3}\b/g)
					?.find((one) => MONEY.has(one) && decimals(one) !== null) ?? "");
const MONEY = new Set(Intl.supportedValuesOf("currency"));

/**
 * A price as people write one: "$1,200.00", "1.200,00 €" or "1200". Null when it can't be read, or can be read two
 * ways: 2,500 of a currency with three decimals, such as the Kuwaiti dinar, is two and a half or two thousand five hundred.
 */
export function readPrice(typed: string, currency = ""): string | null {
	let number = typed.replace(/[^\d.,-]/g, "").replace(/^[.,]+|[.,-]+$/g, "");
	if (!/^\d/.test(number) || number.includes("-")) return null;
	const [dot, comma] = [number.lastIndexOf("."), number.lastIndexOf(",")];
	const mark = dot > comma ? "." : ",";
	// With one kind of sign, three digits behind it are thousands, but for a price below 1 and a currency with three decimals.
	const single = Math.min(dot, comma) < 0;
	const three = single && /^\d+[.,]\d{3}$/.test(number) && !/^0/.test(number);
	if (three && mark === "," && decimals(currency) === 3) return null;
	const whole = single && (number.split(mark).length > 2 || (three && decimals(currency) !== 3));
	number = whole ? number.replace(/[.,]/g, "") : number.replaceAll(mark === "." ? "," : ".", "").replace(",", ".");
	return /^\d{1,10}(\.\d+)?$/.test(number) ? number : null;
}

const YES = /^(yes|y|true|x|1|paid|paid in full|done|received|ok|✓|✔|☑|✅|ja|oui|si|full)$/;
const NO = /^(no|n|false|0|unpaid|not paid|not yet|pending|open|due|invoiced|sent|invoice sent|outstanding|nein|non|☐|❌)$/;
const NOTHING = /^(|-+|–|—|n\/?a|none)$/i;
const FREE = /^(free|comp|complimentary|trade|barter|swap|gratis)\b/i;

/** What a file says, with what the operator says about it, and what is still to be said. */
export function fromSheet(
	sheet: Sheet,
	choices: SheetChoices,
	here: { sites: Site[]; placements: Placement[]; currency?: string },
): { source: Source; asks: SheetAsks } {
	const source = emptySource("sheet");
	const asks: SheetAsks = { order: "", year: "", days: false, places: [], without: false };
	/** The rows that stay out for a reason many can have. They are said together. */
	const same = new Map<string, number[]>();
	const column = (field: Field) => sheet.names[choices.columns[field] ?? -1] ?? "";
	if (choices.columns.sponsor === undefined || choices.columns.starts === undefined) return { source, asks };

	const live = here.placements;
	const siteOf = (placement: Placement) => here.sites.find((one) => one.id === placement.site_id);
	const names = (placement: Placement) => {
		const [site, name] = [plain(siteOf(placement)?.name ?? ""), plain(placement.name)];
		return [name, plain(placement.key), `${site} ${name}`, `${name} ${site}`];
	};
	const needSite = (id: number): string => {
		const [ref, site] = [String(id), here.sites.find((one) => one.id === id) as Site];
		if (!source.sites.some((one) => one.ref === ref)) source.sites.push({ ref, name: site.name, domains: site.domains, here: id });
		return ref;
	};
	/** The placement a name stands for, as this file's source names it. Empty when there is none. */
	const placeOf = (typed: string): string => {
		const said = plain(typed);
		const its = said === "" ? [] : live.filter((one) => names(one).includes(said));
		if (its.length !== 1 && !asks.places.some((one) => plain(one) === said)) asks.places.push(tidy(typed));
		const chosen = choices.places[said] ?? "";
		const made = /^new:(\d+)$/.exec(chosen);
		if (its.length !== 1 && made && said !== "" && here.sites.some((one) => one.id === Number(made[1]))) {
			const ref = `new:${said}`;
			if (!source.placements.some((one) => one.ref === ref))
				source.placements.push({
					ref,
					site: needSite(Number(made[1])),
					key: asKey(typed, "placement"),
					name: tidy(typed),
					formats: ["text", "image"],
					sizes: [],
				});
			return ref;
		}
		const placement = its.length === 1 ? its[0] : live.find((one) => String(one.id) === chosen);
		if (!placement) return "";
		const ref = String(placement.id);
		if (!source.placements.some((one) => one.ref === ref))
			source.placements.push({
				ref,
				site: needSite(placement.site_id),
				key: placement.key,
				name: placement.name,
				formats: placement.formats.split(","),
				sizes: [],
				here: placement.id,
			});
		return ref;
	};
	/** One cell can name several: Header + Sidebar. */
	const placesOf = (typed: string): { name: string; ref: string }[] => {
		const whole = plain(typed);
		const several = typed.split(/\s*(?:[,;+&\n]|\band\b)\s*/).filter(Boolean);
		const split =
			!live.some((one) => names(one).includes(whole)) && several.length > 1 && several.every((each) => live.some((one) => names(one).includes(plain(each))));
		return (split ? several : [typed]).map((name) => ({ name: tidy(name), ref: placeOf(name) }));
	};
	const web = (typed: string): string => (typed === "" || /^[a-z]+:/i.test(typed) || !typed.includes(".") ? typed : `https://${typed}`);

	if (sheet.rows.length > MOST_BOOKINGS)
		source.left.push({
			what: `Rows after row ${sheet.rows[MOST_BOOKINGS - 1].row}`,
			why: `A file can have ${MOST_BOOKINGS.toLocaleString("en-US")} bookings. Put the others in a file of their own.`,
		});
	for (const { row, cells } of sheet.rows.slice(0, MOST_BOOKINGS)) {
		const cell = (field: Field): string => tidy(cells[choices.columns[field] ?? -1] ?? "");
		const sponsor = cell("sponsor");
		const at = `Row ${row}`;
		const together = (why: string) => same.set(why, [...(same.get(why) ?? []), row]);
		const leave = (why: string) => source.left.push({ what: sponsor ? `${at}, ${sponsor}` : at, why });
		if (sponsor === "") {
			leave("It has no sponsor.");
			continue;
		}
		const days = readDays(cell("starts"), choices.columns.ends === choices.columns.starts ? "" : cell("ends"), column("ends"), choices);
		if (days === "order" || days === "year") {
			const typed = [cell("starts"), cell("ends")].filter(Boolean).join(" to ");
			asks[days] ||= typed;
			together(days === "order" ? "Their days can be read two ways. Say above how they are written." : "Their days have no year. Say above which one it is.");
			continue;
		}
		if ("why" in days) {
			leave(days.why);
			continue;
		}
		if (days.ends === "") {
			asks.days = true;
			if (/^\d{1,3}$/.test(choices.days) && Number(choices.days) > 0) days.ends = addDays(days.starts, Number(choices.days) - 1);
		}
		const places = placesOf(cells[choices.columns.placement ?? -1] ?? "");
		for (const { name, ref } of places)
			if (ref === "") {
				asks.without = true;
				together(name === "" ? "No placement is named." : `You have no placement “${name}”.`);
			}
		const found = places.filter((one) => one.ref !== "");
		if (found.length === 0) continue;

		const said = plain(sponsor);
		const its = source.sponsors.find((one) => one.ref === said);
		const [website, contact] = [web(cell("website")), cell("contact")];
		if (!its) source.sponsors.push({ ref: said, name: sponsor, website, contact, notes: "", at });
		else {
			its.website ||= website;
			if (contact !== "" && !its.contact.split("\n").includes(contact)) its.contact = [its.contact, contact].filter(Boolean).join("\n");
		}

		const price = cell("amount");
		const currency = currencyIn(cell("currency")) || currencyIn(price) || currencyIn(column("amount"));
		const amount = NOTHING.test(price) || FREE.test(price) ? "" : readPrice(price, currency || here.currency);
		if (amount === null)
			source.left.push({
				what: `The price of ${at.toLowerCase()}, ${sponsor}`,
				why: `“${price.slice(0, 40)}” isn’t a price this can read in only one way. Add it to the order.`,
			});
		const free = FREE.test(price) || (amount !== null && amount !== "" && Number(amount) === 0);
		const paid = cell("payment");
		const state = plain(paid) || paid;
		const known = NOTHING.test(paid) || YES.test(state) || NO.test(state) || readOne(paid, "day") !== null;
		if (!known)
			source.left.push({ what: `Whether ${at.toLowerCase()}, ${sponsor}, is paid`, why: `“${paid.slice(0, 40)}” isn’t a yes or a no. Set it on the order.` });
		source.orders.push({
			...{ ref: at, sponsor: said, name: cell("name"), kind: free ? "comp" : "paid", status: "draft", ...days },
			amount: free ? "" : (amount ?? ""),
			currency,
			payment: free || NOTHING.test(paid) || !known ? "" : NO.test(state) ? "unpaid" : "paid",
			...{ due: "", reference: cell("reference"), at },
		});
		if (days.ends === "") source.left.push({ what: `${at}, ${sponsor}`, why: "It has no last day, so it keeps its placement until you set one." });

		const share = Number(cell("voice").replace("%", "").trim());
		const typedShare = cell("voice") !== "" && Number.isFinite(share) && share > 0;
		// A spreadsheet writes 25% as 0.25 when the cell isn't shown as one.
		const voice = typedShare ? Math.min(100, Math.max(1, Math.round(share <= 1 && !cell("voice").includes("%") ? share * 100 : share))) : Number(choices.voice);
		const words = { title: cell("title"), desc: cell("desc"), url: web(cell("url")) || web(cell("website")) || its?.website || "" };
		for (const { ref } of found) {
			const takes = source.placements.find((one) => one.ref === ref)?.formats ?? [];
			const format = takes.includes("text") || takes.length === 0 ? "text" : takes[0];
			// The same words are one ad, however often it was booked.
			const creative = JSON.stringify([said, format, words]);
			if (!source.creatives.some((one) => one.ref === creative))
				source.creatives.push({
					...{ ref: creative, sponsor: said, name: words.title ? "" : `${sponsor}, no words yet`, format, sponsored: sponsor.length <= 25 ? sponsor : "" },
					...{ ...words, ctatext: "", alt: "", img: "", icon: "", at },
				});
			source.flights.push({
				...{ ref: `${at} ${ref}`, order: at, placement: ref, ads: [{ creative, turns: 1 }], tier: "paid", voice, share: 1, goal: 0, ...days },
				...{ enabled: true, pages: [], except: [], devices: [], weekdays: [], hours: "", lost: [], at },
			});
		}
	}
	source.left.unshift(...[...same].map(([why, rows]) => ({ what: `${rows.length === 1 ? "Row" : "Rows"} ${rows.join(", ")}`, why })));
	if (asks.places.length > MOST_PLACES) asks.places.length = MOST_PLACES;
	return { source, asks };
}

/** How the form names what an unknown placement stands for. */
export const placeKey = (name: string): string => plain(name);

/** What is said about a file until the operator says something else. */
export const firstChoices = (sheet: Sheet): SheetChoices => ({ columns: guess(sheet.names), order: "", year: "", days: "", voice: "100", places: {} });

/** The example to fill in. Its columns are found without choosing, and its placements are the server's own. */
export function example(placements: string[], today: string): string[][] {
	const [one = "Header", two = one] = placements;
	const next = `${monthsOn(`${today.slice(0, 7)}-01`, 1)}`;
	const from = addDays(next, 1);
	const header = (Object.keys(FIELDS) as Field[]).map((field) => FIELDS[field][1].split(", ")[0]).map((name) => name[0].toUpperCase() + name.slice(1));
	return [
		header,
		[
			"Acme Tools",
			"https://acme.example/",
			"ana@acme.example",
			"Spring sale",
			one,
			from,
			addDays(from, 13),
			"450.00",
			"USD",
			"yes",
			"INV-101",
			"100",
			"Tools that last",
			"Hand tools with a lifetime guarantee.",
			"https://acme.example/spring",
		],
		["Birch & Co", "https://birch.example/", "sam@birch.example", "", two, addDays(from, 14), addDays(from, 27), "450.00", "USD", "no", "", "100", "", "", ""],
	];
}
