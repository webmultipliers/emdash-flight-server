/**
 * Pages: what a page says it is, and which pages and devices a flight is
 * for. Pure.
 *
 * A page names itself with keys, such as `category:hosting`, in its head:
 * `<meta name="flight-keys" content="type:category category:hosting">`. One
 * placement can have keys of its own, in `data-flight-keys`, such as a list
 * filtered to another category. Only the keys are sent, never the address.
 */

/** A page that can be chosen on a site's flights. */
export interface Page {
	key: string;
	name: string;
}

export const PAGE_KEY = /^[a-z][a-z0-9-]{0,19}:[a-z0-9][a-z0-9_-]{0,79}$/;

/** The most keys one page may have. The script sends no more. */
export const MOST_KEYS = 40;

/** By the width of the reader's window, as the plugin does: a phone is below 768 pixels, a tablet up to 1024. */
export const DEVICES: Record<string, string> = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };

/** Which pages and devices a flight is for. An empty list is no limit. */
export interface Rules {
	pages: string[];
	except: string[];
	devices: string[];
}

export interface Visit {
	keys: string[];
	device: string;
}

/** A stored list. */
export const parts = (value: string): string[] => value.split(",").filter(Boolean);

/** The page keys among what a page sent. */
export function readKeys(sent: unknown): string[] {
	return Array.isArray(sent) ? sent.slice(0, MOST_KEYS).filter((key): key is string => typeof key === "string" && PAGE_KEY.test(key)) : [];
}

/**
 * Why a flight isn't for a visit, or null when it is. An exception always
 * wins, and a page that says nothing can't be told from one that is left out.
 */
export function ruledOut(rules: Rules, visit: Visit): "except" | "page" | "device" | null {
	const here = (key: string) => visit.keys.includes(key);
	if (rules.except.length > 0 && (visit.keys.length === 0 || rules.except.some(here))) return "except";
	if (rules.pages.length > 0 && !rules.pages.some(here)) return "page";
	if (rules.devices.length > 0 && !rules.devices.includes(visit.device)) return "device";
	return null;
}

/** A site's pages as they are typed: one to a line, `category:hosting Hosting`. Null names the first line that can't be read. */
export function readPages(typed: string): { pages: Page[]; bad: string | null } {
	const pages = new Map<string, Page>();
	for (const line of typed.split("\n").map((one) => one.trim()).filter(Boolean)) {
		const [key, ...words] = line.split(/\s+/);
		if (!PAGE_KEY.test(key)) return { pages: [], bad: line };
		pages.set(key, { key, name: words.join(" ") || key });
	}
	return { pages: [...pages.values()], bad: null };
}

export const writePages = (pages: Page[]): string => pages.map(({ key, name }) => `${key} ${name}`).join("\n");
