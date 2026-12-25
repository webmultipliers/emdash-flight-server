/**
 * Pages: which pages, devices and hours a flight is for. Pure.
 *
 * A site lists the pages its flights can be for. Each is one of three kinds:
 *
 * - an address, such as `/blog/*`, `/pricing` or `/search?type=jobs`. It works
 *   on any website, with nothing to add to its pages.
 * - targeting, a key and a value such as `topic:cooking`, for what an address
 *   doesn't say. The page sets it, for all of its slots or for one.
 * - a word on the page, such as `word:sourdough`.
 *
 * The browser matches the addresses and the words, and sends only the ones that
 * fit. The address of the page itself and what it says are never sent.
 */

import { inPlace, parts, type Place, placesIn, plain } from "./regions.ts";
import { asWords, t, told } from "./words.ts";

export { parts, plain };

/** A page that can be chosen on a site's flights. */
export interface Page {
	key: string;
	name: string;
	/** The day it was listed, from which its traffic is counted (traffic.ts). */
	since?: string;
}

const TARGET = /^[a-z][a-z0-9-]{0,19}:[a-z0-9][a-z0-9_-]{0,79}$/;
/** As pageKey() writes one. A comma separates stored keys, so an address can't hold one. */
const ADDRESS = /^\/[^\s,#"'<>\\]{0,199}$/;
const MOST_STARS = 4;
/** A word or a few, with a dash for each space, in any script. */
const WORD = /^word:[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{0,79}$/u;

export const isAddress = (key: string): boolean => key.startsWith("/");
export const isWord = (key: string): boolean => key.startsWith("word:");
/** What the script finds out by itself for every page. Targeting is only known where a page sets it. */
const isFound = (key: string): boolean => isAddress(key) || isWord(key);
export const isPageKey = (key: string): boolean =>
	isWord(key) ? WORD.test(key) : TARGET.test(key) || (ADDRESS.test(key) && key.split("*").length - 1 <= MOST_STARS);

/** The most keys one page may have. The script sends no more. */
export const MOST_KEYS = 40;

/** A key as it is stored: an address the way browsers write it, without a slash at its end. Null when it isn't one. */
export function pageKey(typed: string): string | null {
	const word = typed.normalize("NFC").toLowerCase();
	if (isWord(word)) return isPageKey(word) ? word : null;
	if (!isAddress(typed)) return TARGET.test(typed) ? typed : null;
	if (typed.startsWith("//") || typed.includes("#") || !URL.canParse(typed, "https://site.example")) return null;
	const { pathname, search } = new URL(typed, "https://site.example");
	const key = bare(pathname) + search;
	return isPageKey(key) ? key : null;
}

const bare = (path: string): string => path.replace(/\/+$/, "") || "/";

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const pattern = (text: string): string => text.split("*").map(literal).join(".*");

/** An address as the script tests it: its key, a pattern for the path, and one for each part of the query it names. */
export type Matcher = [key: string, path: string, query: Record<string, string>];

/**
 * How the script tells that a page is at an address. `*` is anything, a slash
 * at the end makes no difference, and `/blog/*` is the blog's own page too.
 * Only the parts of a query that are named have to fit.
 */
export function matcher(key: string): Matcher {
	const [path, query = ""] = key.split("?");
	const section = path.endsWith("/*") ? `${pattern(path.slice(0, -2))}(?:\\/.*)?` : pattern(path);
	return [key, `^${section}\\/*$`, Object.fromEntries([...new URLSearchParams(query)].map(([name, value]) => [name, `^${pattern(value)}$`]))];
}

/** The keys of a page at an address, for a test of one. The script does the same in the browser. */
export function keysAt(pages: Page[], address: string): string[] {
	if (!URL.canParse(address, "https://site.example")) return [];
	const { pathname, searchParams } = new URL(address, "https://site.example");
	return pages
		.map((page) => page.key)
		.filter(isAddress)
		.map(matcher)
		.filter(
			([, path, query]) =>
				new RegExp(path).test(pathname) &&
				Object.entries(query).every(([name, value]) => searchParams.has(name) && new RegExp(value).test(searchParams.get(name) as string)),
		)
		.map(([key]) => key);
}

/** Scripts that write no spaces between words, so a word can be inside a longer run of letters. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** How the script finds a word in the plain text of a page: whole, and with any space or dash where the key has a dash. */
export function finder(key: string): [key: string, pattern: string] {
	const words = plain(key.slice("word:".length)).split(/[-_]+/).filter(Boolean).join("[\\s-]+");
	return [key, UNSPACED.test(words) ? words : `(?<![\\p{L}\\p{M}\\p{N}])${words}(?![\\p{L}\\p{M}\\p{N}])`];
}

/** How a reader got to the page, as far as their browser says. Only the kind is sent, never the address they came from. */
export const SOURCES: Record<string, string> = {
	search: "A search engine",
	social: "A social network",
	link: "Another website",
	site: "Another page of the same website",
	direct: "Nowhere the browser names, such as a bookmark, an app or an email",
};
/** The websites the script takes for the first two, as patterns for a host. */
export const CAME_FROM: [kind: string, hosts: string][] = [
	[
		"search",
		"^(www\\.)?google\\.[a-z.]{2,6}$|googlequicksearchbox|(^|\\.)search\\.(yahoo|brave|aol|naver)\\.|(^|\\.)(bing|duckduckgo|ecosia|baidu|yandex|qwant|startpage|kagi|seznam|sogou)\\.[a-z.]{2,6}$",
	],
	[
		"social",
		"(^|\\.)(facebook|instagram|threads|linkedin|reddit|pinterest|tiktok|youtube|tumblr|twitter|snapchat|vk)\\.[a-z.]{2,7}$|^(t\\.co|(www\\.)?x\\.com|bsky\\.app|mastodon\\.social|lnkd\\.in|t\\.me|youtu\\.be|news\\.ycombinator\\.com)$",
	],
];

/** Whether a flight is for readers whose browser asks for less data, or never for them. */
export const DATA: Record<string, string> = { less: "Only to them", full: "Never to them" };

/** Whose clock a flight's hours are on. */
export const CLOCKS: Record<string, string> = { "": "The site’s", reader: "The reader’s own" };

/** By the width of the reader's window: a phone is below 768 pixels, a tablet up to 1024. */
export const DEVICES: Record<string, string> = asWords({ phone: "Phone", tablet: "Tablet", desktop: "Desktop" });

/** From Monday, the first day of a week here. */
export const WEEKDAYS: Record<string, string> = asWords({
	mon: "Monday",
	tue: "Tuesday",
	wed: "Wednesday",
	thu: "Thursday",
	fri: "Friday",
	sat: "Saturday",
	sun: "Sunday",
});
/** The hours in a week. */
export const WEEK = 168;

/** The weekdays and hours a flight is for, as they are stored: "mon,tue" and "9-17". Empty is no limit. */
export interface Times {
	weekdays: string;
	hours: string;
	/** "reader" when they are the reader's own, or empty for the site's. */
	clock?: string;
}

/** Hours as they are typed, such as "9 - 17", as they are stored. Null when they can't be read. The whole day is no limit. */
export function readHours(typed: string): string | null {
	if (typed.trim() === "") return "";
	const [, from, to] = /^\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*$/.exec(typed) ?? [];
	if (from === undefined || Number(from) > 23 || Number(to) > 24 || Number(from) === Number(to)) return null;
	return Number(from) === 0 && Number(to) === 24 ? "" : `${Number(from)}-${Number(to)}`;
}

/** Whether a flight is for an hour of the week, from 0, midnight on Monday. Hours past midnight belong to the day they began. */
export function opens({ weekdays, hours }: Times, hour: number): boolean {
	const names = Object.keys(WEEKDAYS);
	const on = (day: number) => weekdays === "" || parts(weekdays).includes(names[(day + 7) % 7]);
	const [day, clock] = [Math.floor(hour / 24), hour % 24];
	if (hours === "") return on(day);
	const [from, to] = hours.split("-").map(Number);
	if (from < to) return on(day) && clock >= from && clock < to;
	return (on(day) && clock >= from) || (on(day - 1) && clock < to);
}

/** The hours a flight is for, in a few words, or empty for all. */
export function timesOf({ weekdays, hours, clock }: Times): string {
	const days = parts(weekdays);
	const names =
		days.join() === "mon,tue,wed,thu,fri" ? t`weekdays` : days.join() === "sat,sun" ? t`weekends` : days.map((one) => told(WEEKDAYS[one])).join(", ");
	const [from, to] = hours.split("-");
	const times = [names, hours && t`${from}:00 to ${to}:00`].filter(Boolean).join(", ");
	return times && clock === "reader" ? t`${times} where the reader is` : times;
}

/** The columns of a flight that say which pages, readers and hours it is for. Whatever copies or compares flights goes through them. */
export const AIMS = [
	"pages",
	"except_pages",
	"devices",
	"countries",
	"regions",
	"cities",
	"languages",
	"sources",
	"data",
	"weekdays",
	"hours",
	"clock",
] as const;
export type Aims = Record<(typeof AIMS)[number], string>;
/** A flight for everyone, everywhere. */
export const NO_AIMS = Object.fromEntries(AIMS.map((name) => [name, ""])) as Aims;

/** Those columns as the rules read them. Each ad has its own size. */
export const rulesOf = (row: Aims): Rules => ({
	pages: parts(row.pages),
	except: parts(row.except_pages),
	devices: parts(row.devices),
	countries: parts(row.countries),
	regions: placesIn(row.regions),
	cities: placesIn(row.cities),
	languages: parts(row.languages),
	sources: parts(row.sources),
	data: row.data,
	size: "",
	...((row.weekdays || row.hours) && { times: { weekdays: row.weekdays, hours: row.hours, clock: row.clock } }),
});

/** Somebody that rules are for: the first of each thing they name. */
export function someone({
	pages,
	devices,
	countries,
	regions = [],
	cities = [],
	languages,
	sources,
	data,
}: Rules): Omit<Visit, "keys" | "sizes"> & { pages: string[] } {
	const [place = countries?.[0] ?? ""] = [...regions, ...cities];
	const names = place.split(", ");
	return {
		...{ pages, device: devices[0] ?? "", country: names.at(-1), language: languages?.[0] ?? "", source: sources?.[0] ?? "", less: data === "less" },
		...(regions.length > 0 ? { region: [names[0]] } : cities.length > 0 && { city: names[0], region: names.slice(1, -1) }),
	};
}

/** Which pages and devices a flight is for. An empty list is no limit. */
export interface Rules {
	pages: string[];
	except: string[];
	devices: string[];
	/** The size of its banner, such as 728x90, or empty for an ad that fits anywhere. */
	size: string;
	/** The countries it is for, when it is for some. */
	countries?: string[];
	/** The regions and cities it is for, such as "Texas, US" (regions.ts). Any of them will do. */
	regions?: string[];
	cities?: string[];
	/** The languages of the pages it is for, such as nl. */
	languages?: string[];
	/** How its readers came, by the kinds of SOURCES. */
	sources?: string[];
	/** A kind of DATA, or empty. */
	data?: string;
	/** Its weekdays and hours, when it has some. */
	times?: Times;
}

export interface Visit extends Place {
	keys: string[];
	device: string;
	/** The language the page says it is in, or empty. */
	language?: string;
	/** How the reader came, or empty when it wasn't asked. */
	source?: string;
	/** Whether their browser asks for less data. */
	less?: boolean;
	/** The banner sizes there is room for on this page. */
	sizes: string[];
	/** The hour of the week at the site, from 0, midnight on Monday. */
	hour?: number;
	/** The same where the reader is, when that is known. */
	local?: number;
	/** Whose ads the page shows already, in its other placements. */
	beside?: Neighbor[];
	/** The sponsors this reader asked their browser not to show. */
	hidden?: number[];
}

/** A sponsor with an ad on the page. */
export interface Neighbor {
	sponsor: number;
	/** What they sell, such as hosting. Two who share one compete. */
	categories: string[];
	/** Whether their order has the whole page, with no other sponsor beside it. */
	whole: boolean;
}

/** The page keys among what a page sent. */
export function readKeys(sent: unknown): string[] {
	return Array.isArray(sent) ? sent.slice(0, MOST_KEYS).filter((key): key is string => typeof key === "string" && isPageKey(key)) : [];
}

const kind = (key: string) => (isAddress(key) ? "/" : key.split(":")[0]);
/** The first of a flight's pages of whose kind the visit has none. */
const lacking = ({ pages }: Rules, { keys }: Visit, word: boolean): boolean =>
	pages.some((key) => isWord(key) === word && !pages.some((other) => kind(other) === kind(key) && keys.includes(other)));
const outside = (list: string[] = [], value = ""): boolean => list.length > 0 && !list.includes(value);

/**
 * What can keep a flight from a visit, in the order it is said. Each looks at
 * its own part of the visit, so that availability can go through one after the other.
 *
 * An exception always wins. The rest works as in other ad servers: any of the
 * addresses, and for each targeting key any of its values. The script knows
 * every page's address and words, but a page that sets no targeting can't be
 * told from one that is left out.
 */
export const LIMITS_OF = {
	except: ({ except }, { keys }) => except.some((key) => keys.includes(key)) || (keys.every(isFound) && !except.every(isFound)),
	page: (rules, visit) => lacking(rules, visit, false),
	words: (rules, visit) => lacking(rules, visit, true),
	device: ({ devices }, { device }) => outside(devices, device),
	country: ({ countries }, { country }) => outside(countries, country),
	place: ({ regions = [], cities = [] }, visit) => regions.length + cities.length > 0 && !inPlace(regions, cities, visit),
	language: ({ languages }, { language }) => outside(languages, language),
	source: ({ sources }, { source }) => outside(sources, source),
	data: ({ data = "" }, { less = false }) => data === (less ? "full" : "less"),
	hours: ({ times }, { hour }) => times !== undefined && times.clock !== "reader" && hour !== undefined && !opens(times, hour),
	// Where the reader's own time isn't known, a flight that goes by it doesn't show.
	local: ({ times }, { local }) => times?.clock === "reader" && (local === undefined || !opens(times, local)),
	size: ({ size }, { sizes }) => size !== "" && !sizes.includes(size),
} satisfies Record<string, (rules: Rules, visit: Visit) => boolean>;
export type Limit = keyof typeof LIMITS_OF;

/** Why a flight isn't for a visit, or null when it is. */
export function ruledOut(rules: Rules, visit: Visit): Exclude<Limit, "local"> | null {
	const found = (Object.keys(LIMITS_OF) as Limit[]).find((one) => LIMITS_OF[one](rules, visit));
	return found === "local" ? "hours" : (found ?? null);
}

/** A site's pages as they are typed: one to a line, `/blog/* Blog`. Bad names the first line that can't be read. */
export function readPages(typed: string): { pages: Page[]; bad: string | null } {
	const pages = new Map<string, Page>();
	for (const line of typed
		.split("\n")
		.map((one) => one.trim())
		.filter(Boolean)) {
		const [first, ...words] = line.split(/\s+/);
		const key = pageKey(first);
		if (key === null) return { pages: [], bad: line };
		pages.set(key, { key, name: words.join(" ") || key });
	}
	return { pages: [...pages.values()], bad: null };
}

export const writePages = (pages: Page[]): string => pages.map(({ key, name }) => (name === key ? key : `${key} ${name}`)).join("\n");
