/**
 * Consent: which ads carry another company's code, and whether a reader lets
 * that company in. The website asks its readers, with a tool of its own. The
 * script reads what the tool says (client/flight.js) and sends one word with the
 * question for an ad. It is used to choose, and never stored. Pure.
 */

import { parts } from "./pages.ts";

/** What the script says: anyone may, these companies may, nobody may or nobody answered yet, or the page has no consent tool. */
export type Said = "any" | "no" | "none" | number[];

/** What a request says about its reader. */
export interface Reader {
	said: Said;
	/** Whether the browser sends Global Privacy Control. */
	gpc: boolean;
	country: string;
}
/** A reader nobody asks about: for what isn't a request. */
export const ANYONE: Reader = { said: "any", gpc: false, country: "" };

/** The most companies one website's ads can need. */
export const MOST_COMPANIES = 100;

/** What was sent, or no when it can't be read: a script from before says nothing. */
export function readSaid(value: unknown): Said {
	if (value === "any" || value === "none") return value;
	return Array.isArray(value) ? value.slice(0, MOST_COMPANIES).filter((one): one is number => Number.isInteger(one) && one > 0) : "no";
}

/** Where the law wants a yes first: the European Economic Area, the United Kingdom and Switzerland. */
const ASKS_FIRST = "AT,BE,BG,CH,CY,CZ,DE,DK,EE,ES,FI,FR,GB,GR,HR,HU,IE,IS,IT,LI,LT,LU,LV,MT,NL,NO,PL,PT,RO,SE,SI,SK".split(",");
/** One whose country isn't known may be in one of them. */
export const asksFirst = (country: string): boolean => country === "" || ASKS_FIRST.includes(country);

/** A company nobody gave a number for. */
export const UNKNOWN = "?";

/** Whether a reader lets in every company an ad needs: numbers of the TCF vendor list, or `?`. */
export function lets(needs: string, { said, gpc, country }: Reader): boolean {
	if (needs === "") return true;
	if (gpc || said === "no") return false;
	if (said === "none") return !asksFirst(country);
	return said === "any" || parts(needs).every((one) => said.includes(Number(one)));
}

const HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
/** The companies an operator typed: "ads.example 755, fonts.example none". Bad names the first that can't be read. */
export function readCompanies(typed: string): { companies: string; bad: string | null } {
	const found = new Map<string, string>();
	for (const one of typed
		.split(/[,;\n]+/)
		.map((each) => each.trim().toLowerCase())
		.filter(Boolean)) {
		const [host, number, ...rest] = one.split(/[\s=:]+/);
		if (!HOST.test(host) || rest.length > 0 || !/^(?:none|[1-9]\d{0,4})$/.test(number ?? "")) return { companies: "", bad: one };
		found.set(host, number);
	}
	return { companies: [...found].map((one) => one.join(" ")).join(","), bad: null };
}

/** What was said of a website: its own line, or the one of the domain it belongs to. */
function lineOf(host: string, companies: string): string | undefined {
	return parts(companies)
		.map((one) => one.split(" "))
		.filter(([name]) => host === name || host.endsWith(`.${name}`))
		.sort(([one], [other]) => other.length - one.length)[0]?.[1];
}

/** What a reader has to allow for an ad: the number of each company, `?` for one without, and nothing for one that needs no consent. */
export function needed(hosts: string[], companies: string): string {
	const typed = parts(companies).map((one) => one.split(" ")[1]);
	const all = [...typed, ...hosts.map((host) => lineOf(host, companies) ?? UNKNOWN)].filter((one) => one !== "none");
	return [...new Set(all)].sort().join(",");
}
export const NEEDS = /^(?:(?:\?|\d{1,5})(?:,(?:\?|\d{1,5}))*)?$/;

/** The same in words, for each website an ad's code names. */
export const sayCompanies = (hosts: string[], companies: string): string[] =>
	hosts.map((host) => {
		const line = lineOf(host, companies);
		return line === "none" ? `${host}: needs no consent` : line ? `${host}: number ${line}` : `${host}: no number yet`;
	});

/** What turning on another company's tag changes for a website, for its operator. */
export const TAG_CHANGES =
	"The company behind the tag learns the IP address and browser of every reader who gets it, and may set out to learn more. In many countries readers have to agree first, so the tag waits for the answer your site’s own consent tool gives, unless you turn that off here.";
/** Words for the website's privacy policy. */
export const TAG_WORDS =
	"Where no sponsor has booked a place, our site can show an ad from another company, [name of the company]. That company then receives your IP address and details of your browser, and handles them under its own privacy policy: [link]. We load it only if you have agreed to this in our privacy choices, and you can change your answer there at any time.";
