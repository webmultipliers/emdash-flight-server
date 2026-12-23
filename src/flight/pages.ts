/**
 * Pages: which pages and devices a flight is for. Pure.
 *
 * A site lists the pages its flights can be for. Each is one of two kinds:
 *
 * - an address, such as `/blog/*`, `/pricing` or `/search?type=jobs`. It works
 *   on any website, with nothing to add to its pages.
 * - targeting, a key and a value such as `topic:cooking`, for what an address
 *   doesn't say. The page sets it, for all of its slots or for one.
 *
 * The browser matches the addresses and sends only the ones that fit. The
 * address of the page itself is never sent.
 */

/** A page that can be chosen on a site's flights. */
export interface Page {
	key: string;
	name: string;
}

const TARGET = /^[a-z][a-z0-9-]{0,19}:[a-z0-9][a-z0-9_-]{0,79}$/;
/** As pageKey() writes one. A comma separates stored keys, so an address can't hold one. */
const ADDRESS = /^\/[^\s,#"'<>\\]{0,199}$/;
const MOST_STARS = 4;

export const isAddress = (key: string): boolean => key.startsWith("/");
export const isPageKey = (key: string): boolean => TARGET.test(key) || (ADDRESS.test(key) && key.split("*").length - 1 <= MOST_STARS);

/** The most keys one page may have. The script sends no more. */
export const MOST_KEYS = 40;

/** A key as it is stored: an address the way browsers write it, without a slash at its end. Null when it isn't one. */
export function pageKey(typed: string): string | null {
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

/** By the width of the reader's window: a phone is below 768 pixels, a tablet up to 1024. */
export const DEVICES: Record<string, string> = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };

/** Which pages and devices a flight is for. An empty list is no limit. */
export interface Rules {
	pages: string[];
	except: string[];
	devices: string[];
	/** The size of its banner, such as 728x90, or empty for an ad that fits anywhere. */
	size: string;
}

export interface Visit {
	keys: string[];
	device: string;
	/** The banner sizes there is room for on this page. */
	sizes: string[];
}

/** A stored list. */
export const parts = (value: string): string[] => value.split(",").filter(Boolean);

/** The page keys among what a page sent. */
export function readKeys(sent: unknown): string[] {
	return Array.isArray(sent) ? sent.slice(0, MOST_KEYS).filter((key): key is string => typeof key === "string" && isPageKey(key)) : [];
}

/**
 * Why a flight isn't for a visit, or null when it is. An exception always
 * wins. The rest works as in other ad servers: any of the addresses, and for
 * each targeting key any of its values. The script knows every page's address,
 * but a page that sets no targeting can't be told from one that is left out.
 */
export function ruledOut(rules: Rules, visit: Visit): "except" | "page" | "device" | "size" | null {
	const here = (key: string) => visit.keys.includes(key);
	const unknown = visit.keys.every(isAddress) && !rules.except.every(isAddress);
	if (unknown || rules.except.some(here)) return "except";
	const kind = (key: string) => (isAddress(key) ? "/" : key.split(":")[0]);
	if (rules.pages.some((key) => !rules.pages.some((other) => kind(other) === kind(key) && here(other)))) return "page";
	if (rules.devices.length > 0 && !rules.devices.includes(visit.device)) return "device";
	if (rules.size !== "" && !visit.sizes.includes(rules.size)) return "size";
	return null;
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
