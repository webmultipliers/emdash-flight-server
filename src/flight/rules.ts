/**
 * What the operator chose about whose views count: what becomes of views from
 * hosting companies and of browsers that a program runs, who is blocked, the
 * limits there are, and how flagged views are dealt with.
 *
 * One set is for every website, and a website can have its own in its place.
 * No limit is set until someone sets one: how much is too much depends on the
 * website, so nothing here guesses it.
 */

import { countryName, readCountries } from "./countries.ts";
import { ready } from "./schema.ts";
import { type Actor, Problem, type Values } from "./store.ts";

/** What becomes of a kind of visitor's views. */
export const FATES = { out: "They see ads, and their views don’t count", none: "They see no ads", count: "They see ads, and their views count" } as const;
export type Fate = keyof typeof FATES;
/** How rare something has to be to be flagged: by chance alone it would come once in so many years. */
export const SURE = {
	very: { name: "Very sure: flags the least", years: 100 },
	sure: { name: "Sure", years: 1 },
	fairly: { name: "Fairly sure: flags the most", years: 1 / 12 },
} as const;
export const FLAGGED = { wait: "Count them until I decide", out: "Take them out right away, and I can put them back" } as const;

export interface Rules {
	hosting: Fate;
	automated: Fate;
	/** What the blocked ones below get. */
	blocked: "out" | "none";
	networks: number[];
	/** Single addresses, and ranges such as 203.0.113.0/24. */
	addresses: string[];
	countries: string[];
	/** Pieces of a browser's name for itself, in lower case. */
	agents: string[];
	/** Networks whose views always count, and are never flagged. */
	trusted: number[];
	/** Each limit is off at 0. */
	day_most: number;
	click_after: number;
	network_hour: number;
	placement_hour: number;
	judging: boolean;
	sure: keyof typeof SURE;
	flagged: keyof typeof FLAGGED;
	emails: boolean;
}

export const DEFAULTS: Rules = {
	hosting: "out",
	automated: "out",
	blocked: "out",
	networks: [],
	addresses: [],
	countries: [],
	agents: [],
	trusted: [],
	day_most: 0,
	click_after: 0,
	network_hour: 0,
	placement_hour: 0,
	judging: true,
	sure: "very",
	flagged: "wait",
	emails: true,
};

/** The limits, with the most each can be. */
export const LIMITS = { day_most: 1_000_000_000, click_after: 60, network_hour: 1_000_000_000, placement_hour: 1_000_000_000 } as const;
/** The most of one kind in a list, because every ad looks through it. */
const MOST = 200;

/** The rules of a site in a query about it, where `s` is its row: its own, or everyone's. */
export const RULES_OF = "(SELECT rules FROM traffic_rules WHERE site_id IN (0, s.id) ORDER BY site_id DESC LIMIT 1) AS rules";

/** What is stored, with what was added since at its default. */
export const readRules = (stored: string | null | undefined): Rules => (stored ? { ...DEFAULTS, ...(JSON.parse(stored) as Partial<Rules>) } : DEFAULTS);

/** An address as its bits, or null: 32 of them, or 128. One of the old kind written as a new one is the old one. */
function bitsOf(address: string): { bits: bigint; long: 32 | 128 } | null {
	const old = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(address);
	if (old) {
		const parts = old.slice(1).map(Number);
		return parts.some((one) => one > 255) ? null : { bits: parts.reduce((so, one) => so * 256n + BigInt(one), 0n), long: 32 };
	}
	if (!address.includes(":") || !URL.canParse(`http://[${address}]/`)) return null;
	// The browser's own reading writes it one way: in full but for one run of zeros.
	const [front, back] = new URL(`http://[${address}]/`).hostname.slice(1, -1).split("::");
	const [first, last] = [front, back ?? ""].map((part) => part.split(":").filter(Boolean));
	const groups = [...first, ...new Array(8 - first.length - last.length).fill("0"), ...last];
	return { bits: groups.reduce((so, one) => so * 65536n + BigInt(`0x${one}`), 0n), long: 128 };
}

interface Range {
	start: bigint;
	/** How many bits at its end are free. */
	free: bigint;
	long: 32 | 128;
}

/** An address or a range as it is typed, or null when it is neither. */
export function rangeOf(typed: string): Range | null {
	const [address, part, ...more] = typed.split("/");
	const its = bitsOf(address);
	if (!its || more.length > 0 || (part !== undefined && !/^\d{1,3}$/.test(part))) return null;
	const kept = part === undefined ? its.long : Number(part);
	if (kept > its.long) return null;
	const free = BigInt(its.long - kept);
	return { start: its.bits >> free, free, long: its.long };
}

/** Whether an address is one of those listed. */
export function isListed(address: string, list: string[]): boolean {
	if (list.length === 0) return false;
	const its = bitsOf(address);
	if (!its) return false;
	return list.some((one) => {
		const range = rangeOf(one);
		return range?.long === its.long && its.bits >> range.free === range.start;
	});
}

/** Who asks, as far as a request says. It is used here and kept nowhere. */
export interface Sender {
	network?: number;
	address?: string;
	country?: string;
	agent?: string;
	/** Whether the browser says that a program runs it. */
	automated?: boolean;
}

export type Barred = "hosting" | "automated" | "blocked";

/**
 * Whether the rules keep someone's views out of the counts, and why. What
 * names them closest goes first: their address or browser, then a network that
 * always counts, and then the rest. Pure.
 */
export function barred(rules: Rules, { network = 0, address = "", country = "", agent = "", automated = false }: Sender, isHost: (network: number) => boolean) {
	const named = agent.toLowerCase();
	const as = (reason: Barred, fate: Fate): { reason: Barred; ads: boolean } | null => (fate === "count" ? null : { reason, ads: fate === "out" });
	if (isListed(address, rules.addresses) || rules.agents.some((one) => named.includes(one))) return as("blocked", rules.blocked);
	const trusted = rules.trusted.includes(network);
	if (!trusted && (rules.networks.includes(network) || rules.countries.includes(country))) return as("blocked", rules.blocked);
	return (automated ? as("automated", rules.automated) : null) ?? (!trusted && isHost(network) ? as("hosting", rules.hosting) : null);
}

const listed = (value: unknown): string[] =>
	(Array.isArray(value) ? value.map(String) : typeof value === "string" ? value.split(/[,;\n]+/) : []).map((one) => one.trim()).filter(Boolean);

/** Networks as they are typed, "AS16509, 7922", as their numbers. */
function networksIn(value: unknown): number[] {
	const all = listed(value).map((one) => {
		const number = Number(/^(?:asn?\s*)?(\d{1,10})$/i.exec(one)?.[1]);
		if (!(number > 0 && number < 2 ** 32)) throw new Problem(`“${one}” isn’t the number of a network. One looks like AS7922.`);
		return number;
	});
	return [...new Set(all)];
}

function limitIn(value: unknown, name: keyof typeof LIMITS): number {
	const number = value === "" || value === null ? 0 : Number(typeof value === "string" ? value.replaceAll(",", "").trim() : value);
	if (!Number.isInteger(number) || number < 0 || number > LIMITS[name])
		throw new Problem(`${LABELS[name]} is a whole number, up to ${LIMITS[name].toLocaleString("en-US")}. Leave it empty for no limit.`);
	return number;
}

/** What each choice is called, on its form and in what is said of it. */
export const LABELS: Record<keyof Rules, string> = {
	hosting: "Hosting companies",
	automated: "Browsers a program runs",
	blocked: "Blocked visitors",
	networks: "Blocked networks",
	addresses: "Blocked addresses",
	countries: "Blocked countries",
	agents: "Blocked browsers",
	trusted: "Networks that always count",
	day_most: "Most views of an ad a day",
	click_after: "Seconds before a click counts",
	network_hour: "Most views an hour from one network",
	placement_hour: "Most views an hour in a placement",
	judging: "Look for views that aren’t readers",
	sure: "How sure to be",
	flagged: "What happens to them",
	emails: "Email me about flagged views",
};

/** The rules with what was typed or sent in their place. What isn't named stays. */
export function changed(before: Rules, values: Values): Rules {
	const rules = { ...before };
	const pick = <Name extends "hosting" | "automated" | "blocked" | "sure" | "flagged">(name: Name, from: object) => {
		if (values[name] === undefined) return;
		if (!Object.hasOwn(from, String(values[name]))) throw new Problem(`Choose one of the options for “${LABELS[name]}”.`);
		rules[name] = values[name] as Rules[Name];
	};
	pick("hosting", FATES);
	pick("automated", FATES);
	pick("blocked", { out: 1, none: 1 });
	pick("sure", SURE);
	pick("flagged", FLAGGED);
	for (const name of ["judging", "emails"] as const) if (values[name] !== undefined) rules[name] = values[name] === true;
	for (const name of ["networks", "trusted"] as const) if (values[name] !== undefined) rules[name] = networksIn(values[name]);
	for (const name of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) if (values[name] !== undefined) rules[name] = limitIn(values[name], name);
	if (values.addresses !== undefined) {
		rules.addresses = [...new Set(listed(values.addresses).map((one) => one.toLowerCase()))];
		for (const one of rules.addresses) {
			const range = rangeOf(one);
			if (!range) throw new Problem(`“${one}” isn’t an address. One looks like 203.0.113.7, and a range like 203.0.113.0/24.`);
			if (range.long - Number(range.free) < (range.long === 32 ? 8 : 16)) throw new Problem(`“${one}” is too large a part of the internet to block.`);
		}
	}
	if (values.countries !== undefined) {
		const { countries, bad } = readCountries(listed(values.countries).join(","));
		if (bad !== null) throw new Problem(`“${bad}” isn’t a country. Use its two letters or its name, such as NL or Netherlands.`);
		rules.countries = countries.split(",").filter(Boolean);
	}
	if (values.agents !== undefined) {
		rules.agents = [...new Set(listed(values.agents).map((one) => one.toLowerCase()))];
		for (const one of rules.agents) {
			if (one.length < 4 || one.length > 100) throw new Problem(`“${one}” has to be 4 to 100 characters of a browser’s name.`);
			// Every browser says this of itself.
			if ("mozilla/5.0 (".includes(one)) throw new Problem(`“${one}” is in every browser’s name, so it would block everyone.`);
		}
	}
	for (const name of ["networks", "addresses", "countries", "agents", "trusted"] as const)
		if (rules[name].length > MOST) throw new Problem(`${LABELS[name]} can be up to ${MOST}.`);
	const twice = rules.networks.find((one) => rules.trusted.includes(one));
	if (twice !== undefined) throw new Problem(`AS${twice} can’t be blocked and always count.`);
	return rules;
}

/** One choice in words, for the log and the list of websites. */
export function inWords(rules: Rules, name: keyof Rules): string {
	const value = rules[name];
	if (name === "sure") return SURE[rules.sure].name;
	if (name === "flagged") return FLAGGED[rules.flagged];
	if (name === "hosting" || name === "automated" || name === "blocked") return FATES[rules[name]];
	if (name === "countries") return rules.countries.map(countryName).join(", ") || "none";
	if (name === "networks" || name === "trusted") return rules[name].map((one) => `AS${one}`).join(", ") || "none";
	if (Array.isArray(value)) return value.join(", ") || "none";
	if (typeof value === "boolean") return value ? "on" : "off";
	return value === 0 ? "no limit" : value.toLocaleString("en-US");
}

/** The names of what differs between two sets. */
export const differing = (one: Rules, other: Rules): (keyof Rules)[] =>
	(Object.keys(DEFAULTS) as (keyof Rules)[]).filter((name) => JSON.stringify(one[name]) !== JSON.stringify(other[name]));

/** Every set there is, by its site, with everyone's at 0. */
export async function rulesOf(db: D1Database): Promise<Map<number, Rules>> {
	await ready(db);
	const { results } = await db.prepare("SELECT site_id, rules FROM traffic_rules").all<{ site_id: number; rules: string }>();
	const found = new Map(results.map((one) => [one.site_id, readRules(one.rules)]));
	return found.has(0) ? found : found.set(0, DEFAULTS);
}

/** What the log says of a set: the numbers of networks and addresses stay on the screen. */
const said = (rules: Rules, names: (keyof Rules)[]): string =>
	names.map((name) => (Array.isArray(rules[name]) ? `${LABELS[name]}: ${rules[name].length}` : `${LABELS[name]}: ${inWords(rules, name)}`)).join("; ");

async function called(db: D1Database, site: number): Promise<string> {
	if (site === 0) return "every website";
	const row = await db.prepare("SELECT name FROM sites WHERE id = ?").bind(site).first<{ name: string }>();
	if (!row) throw new Problem("That site is gone.");
	return row.name;
}

/** Change the rules of a site, or everyone's at 0. A site without its own starts from everyone's. */
export async function saveRules(db: D1Database, site: number, values: Values, actor: Actor, now: number): Promise<string> {
	const all = await rulesOf(db);
	const name = await called(db, site);
	const before = all.get(site) ?? (all.get(0) as Rules);
	const rules = changed(before, values);
	const names = differing(before, rules);
	if (names.length === 0 && (site === 0 || all.has(site))) return "Nothing changed.";
	await db.batch([
		db.prepare("INSERT INTO traffic_rules (site_id, rules) VALUES (?, ?) ON CONFLICT DO UPDATE SET rules = excluded.rules").bind(site, JSON.stringify(rules)),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'server', 0, ?)")
			.bind(
				now,
				actor.name,
				actor.via,
				`Traffic quality on ${name} changed${names.length > 0 ? `. ${said(rules, names)}` : ". It has rules of its own from now on"}`,
			),
	]);
	return "Saved. It holds within a minute.";
}

/** Let a site go by everyone's rules again. */
export async function dropRules(db: D1Database, site: number, actor: Actor, now: number): Promise<string> {
	await ready(db);
	const name = site > 0 ? await called(db, site) : "";
	if (name === "") throw new Problem("Choose a website.");
	await db.batch([
		db.prepare("DELETE FROM traffic_rules WHERE site_id = ?").bind(site),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'server', 0, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, `Traffic quality on ${name} goes by the common rules again`),
	]);
	return `${name} goes by the same rules as every website.`;
}

/** What was left out in the last days of each reason, for the page the rules are on. */
export async function keptOut(db: D1Database, from: string): Promise<{ counted: number; refused: { reason: string; refused: number }[] }> {
	await ready(db);
	const [counted, refused] = await db.batch<Record<string, unknown>>([
		db.prepare("SELECT COALESCE(SUM(served), 0) AS counted FROM totals WHERE day >= ?").bind(from),
		db.prepare("SELECT reason, SUM(refused) AS refused FROM refused WHERE day >= ? GROUP BY reason HAVING SUM(refused) > 0 ORDER BY 2 DESC").bind(from),
	]);
	return { counted: Number(counted.results[0]?.counted ?? 0), refused: refused.results as { reason: string; refused: number }[] };
}
