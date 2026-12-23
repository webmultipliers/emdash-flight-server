/**
 * Reads records for a screen, a tool or a save: what it asks for, and nothing
 * else. Whatever is read, what it names is read too, so an order always comes
 * with its sponsor and a flight with its ads.
 */

import { ADS_OF, adsOf, HOLDS, readMore } from "./ads.ts";
import { parts } from "./pages.ts";
import { ready } from "./schema.ts";
import { listOf, within } from "./scope.ts";
import type { Letter } from "./sending.ts";
import { type SiteRow, toSite } from "./sites.ts";
import type { Creative, Flight, Issue, Mention, Newsletter, Order, Package, Placement, Records, Sponsor, SponsorRequest, Table } from "./store.ts";
import { addDays } from "./time.ts";

/** The kinds of record there can be thousands of. The others are always read whole. */
type Many = "sponsors" | "creatives" | "orders" | "flights" | "issues" | "mentions" | "requests" | "letters";
/** What has a list. */
export type Listed = Table | "requests" | "letters";
type Ids = Partial<Record<Listed, number[]>>;

export const isListed = (view: string): view is Listed => Object.hasOwn(LISTS, view);

/** How many rows a list shows at a time. */
export const PAGE = 50;
/** How many of the newest records a form offers to choose from. */
export const CHOICES = 200;
/** How many of the newest flights a placement's screen shows. */
export const NEWEST = 200;
/** How long what is over still belongs to the present, in days. A deal that ended is worth a word for 30 of them (deals.ts). */
const AFTER = 35;

/** One page of a list. */
export interface Asking {
	table: Listed;
	/** From 1 on. */
	page?: number;
	search?: string;
	/** Whether to show the archived ones, and only those. */
	archived?: boolean;
	/** Only what belongs to this sponsor. */
	sponsor?: number;
	size?: number;
}

/** What to read. */
export interface Want {
	/** When, in seconds. */
	now: number;
	/** Only what has to do with these sites, whatever else is asked for. Without them, everything. */
	sites?: number[];
	/** What runs, is planned or was over a short while ago, and what waits for the operator. */
	current?: boolean;
	/** Orders that were billed and aren't paid. */
	owed?: boolean;
	/** Some records. */
	ids?: Ids;
	/** Some records, and everything their own screens show. */
	whole?: Ids;
	list?: Asking;
	/** Everything booked on the sites of the flights that were read, to see what is in their way. */
	beside?: boolean;
	/** Everything booked in some placements. */
	booked?: number[];
	/** The issues to come and who is in them. */
	ahead?: boolean;
	/** The newest of a kind, for a form to choose from. */
	choices?: Many[];
	/** Orders with a day in common with these. */
	during?: { from: string; to: string; sponsor: number };
}

/** The part of a list that was read. */
export interface Part {
	table: Listed;
	ids: number[];
	page: number;
	/** How many there are, on every page. */
	total: number;
	search: string;
	archived: boolean;
	/** Whether any of this kind is archived. */
	some: boolean;
}

/** The records of a page, in its order. Without one, all of them. */
export const onPage = <T extends { id: number }>(some: T[], part?: Part): T[] =>
	part ? part.ids.flatMap((id) => some.find((one) => one.id === id) ?? []) : some;

/** Flights with all they have counted. */
const counted = (
	which: string,
) => `SELECT f.*, COALESCE(SUM(t.served), 0) AS served, COALESCE(SUM(t.seen), 0) AS seen, COALESCE(SUM(t.clicks), 0) AS clicks, COALESCE(MAX(t.day), '') AS last_day,
	(SELECT COALESCE(SUM(served), 0) FROM totals WHERE flight_id = f.id AND day = (SELECT MAX(day) FROM totals WHERE flight_id = f.id)) AS last_served
	FROM flights f LEFT JOIN totals t ON t.flight_id = f.id ${which}
	GROUP BY f.id ORDER BY f.id DESC`;

/** Orders with what was recorded for them. */
export const billed = (which: string) => `SELECT o.*, (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE order_id = o.id AND amount > 0) AS received,
	(SELECT COALESCE(-SUM(amount), 0) FROM payments WHERE order_id = o.id AND amount < 0) AS refunded FROM orders o ${which}`;

/** How each kind is read, given which ones. Its own table is f for a flight, and o for an order. */
const READ: Record<Many, (which: string) => string> = {
	sponsors: (which) => `SELECT * FROM sponsors ${which}`,
	creatives: (which) => `SELECT * FROM creatives ${which}`,
	orders: billed,
	flights: counted,
	issues: (which) => `SELECT * FROM issues ${which}`,
	mentions: (which) => `SELECT * FROM mentions ${which}`,
	requests: (which) => `SELECT * FROM sponsor_requests ${which}`,
	// The key of the link that stops them stays out.
	letters: (which) => `SELECT id, kind, order_id, request_id, site_id, at, address, subject, text, status, next, error, sent FROM letters ${which}`,
};
const TABLE = (table: Listed): string => (table === "requests" ? "sponsor_requests" : table);
/** How a kind is read, given which ones: of these sites only, if there are any. */
const only = (table: Many, which: string, sites?: number[]): string =>
	sites ? `SELECT * FROM (${READ[table](which)}) WHERE id IN (${within(table, sites)})` : READ[table](which);
/** What can be put away. */
export const ARCHIVED: Listed[] = ["sponsors", "creatives", "orders"];

/** In SQL: an order that still matters. ?1 is some weeks ago. */
const CURRENT = `(archived = 0 AND CASE status WHEN 'cancelled' THEN 0 WHEN 'completed' THEN ends >= ?1 WHEN 'draft' THEN (ends = '' OR ends >= ?1) AND (held_until = '' OR held_until >= ?1) ELSE ends = '' OR ends >= ?1 END)`;
/** In SQL: an order, as o, that was billed and isn't paid. */
export const OWED = `(o.kind = 'paid' AND o.status <> 'cancelled' AND o.payment <> 'paid' AND o.amount > (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE order_id = o.id AND amount > 0)
	AND (o.payment <> '' OR o.due <> '' OR EXISTS (SELECT 1 FROM payments WHERE order_id = o.id)))`;
/** In SQL: a flight that holds days from ?1 on. */
const BOOKED = `f.enabled = 1 AND (f.ends = '' OR f.ends >= ?1) AND f.order_id IN (SELECT id FROM orders WHERE status IN ('draft', 'authorized', 'paused') AND (ends = '' OR ends >= ?1))`;

/** In SQL: a list sent as JSON. */
const IN = (at = "?1") => `IN (SELECT value FROM json_each(${at}))`;
const BY_ID = (table: Many) => `WHERE ${table === "flights" ? "f.id" : "id"} ${IN()}`;

/** What a search looks through, and the order of each list. */
const SPONSOR = "(SELECT name FROM sponsors WHERE id = x.sponsor_id)";
const ORDER = (what: string) => `(SELECT ${what} FROM orders o LEFT JOIN sponsors s ON s.id = o.sponsor_id WHERE o.id = x.order_id)`;
const LISTS: Record<Listed, { search: string[]; by: string }> = {
	sites: { search: ["name", "key", "domains"], by: "name" },
	placements: { search: ["name", "key", "(SELECT name FROM sites WHERE id = x.site_id)"], by: "site_id, name" },
	packages: { search: ["name", "(SELECT name FROM sites WHERE id = x.site_id)"], by: "site_id, id" },
	newsletters: { search: ["name"], by: "name" },
	sponsors: { search: ["name", "website", "contact", "categories"], by: "name" },
	creatives: { search: ["name", "sponsored", "title", '"desc"', "url", SPONSOR], by: "id DESC" },
	orders: { search: ["name", "reference", "campaign", SPONSOR], by: "id DESC" },
	flights: { search: [ORDER("s.name"), ORDER("o.name"), "(SELECT name FROM placements WHERE id = x.placement_id)"], by: "id DESC" },
	// The ones to come first, and the next of them at the top.
	issues: {
		search: ["name", "day", "(SELECT name FROM newsletters WHERE id = x.newsletter_id)"],
		by: "day < ?2, CASE WHEN day < ?2 THEN '' ELSE day END, day DESC, id DESC",
	},
	mentions: { search: ["name", "url", "key", ORDER("s.name"), ORDER("o.name")], by: "id DESC" },
	requests: { search: ["sponsored", "email", "website", "package"], by: "status = 'new' DESC, id DESC" },
	letters: { search: ["address", "subject", ORDER("s.name")], by: "status IN ('draft', 'failed') DESC, id DESC" },
};
const OWNED: Partial<Record<Listed, string>> = {
	sponsors: "id",
	creatives: "sponsor_id",
	orders: "sponsor_id",
	flights: ORDER("o.sponsor_id"),
	mentions: ORDER("o.sponsor_id"),
	letters: ORDER("o.sponsor_id"),
};

/** One page of a list: its IDs, and how many there are. */
async function listed(
	db: D1Database,
	{ table, page = 1, search = "", archived = false, sponsor = 0, size = PAGE }: Asking,
	day: string,
	sites?: number[],
): Promise<Part> {
	const { search: columns, by } = LISTS[table];
	const words = search.trim();
	const like = `%${words.replace(/[\\%_]/g, "\\$&")}%`;
	const id = /^#?\d+$/.test(words) ? Number(words.replace("#", "")) : 0;
	const puts = ARCHIVED.includes(table);
	const which = [
		// ?2 is in every statement, because a statement can't be given a value it has no place for.
		"?2 = ?2",
		`(?1 = '%%' OR id = ?3 OR ${columns.map((one) => `${one} LIKE ?1 ESCAPE '\\'`).join(" OR ")})`,
		`(?4 = 0 OR ${OWNED[table] ?? "0"} = ?4)`,
		...(puts ? ["archived = ?5"] : ["?5 = ?5"]),
		...(table === "letters" ? ["status <> 'skipped'"] : []),
		...(sites ? [`id IN (${within(table, sites)})`] : []),
	].join(" AND ");
	const from = `FROM ${TABLE(table)} x WHERE ${which}`;
	const at = Math.max(1, Math.trunc(page) || 1);
	const values = [like, day, id, sponsor, Number(archived)];
	const [ids, many, some] = await db.batch([
		db.prepare(`SELECT id ${from} ORDER BY ${by} LIMIT ?6 OFFSET ?7`).bind(...values, size, (at - 1) * size),
		db.prepare(`SELECT COUNT(*) AS many ${from}`).bind(...values),
		db.prepare(
			puts
				? `SELECT EXISTS (SELECT 1 FROM ${TABLE(table)} WHERE archived = 1${sites ? ` AND id IN (${within(table, sites)})` : ""}) AS put`
				: "SELECT 0 AS put",
		),
	]);
	return {
		...{ table, page: at, search: words, archived },
		ids: (ids.results as { id: number }[]).map((one) => one.id),
		total: (many.results as { many: number }[])[0].many,
		some: (some.results as { put: number }[])[0].put === 1,
	};
}

/** Every kind's records by ID, while they are gathered. */
type Found = { sponsors: Map<number, Sponsor> } & { creatives: Map<number, Creative> } & { orders: Map<number, Order> } & { flights: Map<number, Flight> } & {
	issues: Map<number, Issue>;
} & { mentions: Map<number, Mention> } & { requests: Map<number, SponsorRequest> } & { letters: Map<number, Letter> };
/** A statement, and the kind it reads. */
type Reads = [Many, D1PreparedStatement][];

const MANY = Object.keys(READ) as Many[];
const json = (ids: Iterable<number>) => JSON.stringify([...ids]);

/** Everything a record's own screen shows of others. */
const PARTS: Partial<Record<Listed, [Many, string][]>> = {
	sponsors: [
		["orders", `WHERE sponsor_id ${IN()}`],
		["creatives", `WHERE sponsor_id ${IN()}`],
		["flights", `WHERE f.order_id IN (SELECT id FROM orders WHERE sponsor_id ${IN()})`],
	],
	orders: [
		["flights", `WHERE f.order_id ${IN()}`],
		["mentions", `WHERE order_id ${IN()}`],
		["letters", `WHERE status <> 'skipped' AND order_id ${IN()}`],
		["requests", `WHERE order_id ${IN()}`],
		["orders", `WHERE follows ${IN()} OR id IN (SELECT follows FROM orders WHERE id ${IN()})`],
		["creatives", `WHERE sponsor_id IN (SELECT sponsor_id FROM orders WHERE id ${IN()}) AND archived = 0 ORDER BY id DESC LIMIT ${CHOICES}`],
	],
	creatives: [
		["flights", `WHERE f.id IN (SELECT flights.id FROM flights, json_each(?1) AS ad WHERE ${HOLDS("ad.value")})`],
		["mentions", `WHERE creative_id ${IN()}`],
	],
	// Another ad of the same sponsor can take turns in it.
	flights: [
		[
			"creatives",
			`WHERE sponsor_id IN (SELECT sponsor_id FROM orders WHERE id IN (SELECT order_id FROM flights WHERE id ${IN()})) AND archived = 0 ORDER BY id DESC LIMIT ${CHOICES}`,
		],
	],
	mentions: [
		[
			"creatives",
			`WHERE sponsor_id IN (SELECT sponsor_id FROM orders WHERE id IN (SELECT order_id FROM mentions WHERE id ${IN()})) AND archived = 0 ORDER BY id DESC LIMIT ${CHOICES}`,
		],
	],
	placements: [["flights", `WHERE f.id IN (SELECT id FROM flights WHERE placement_id ${IN()} ORDER BY id DESC LIMIT ${NEWEST})`]],
	issues: [["mentions", `WHERE issue_id ${IN()}`]],
	newsletters: [
		["issues", `WHERE newsletter_id ${IN()}`],
		["mentions", `WHERE issue_id IN (SELECT id FROM issues WHERE newsletter_id ${IN()})`],
	],
	requests: [],
	letters: [],
};

/** What a row in a list says about others. */
const ROWS: Partial<Record<Listed, [Many, string][]>> = {
	sponsors: PARTS.sponsors,
	orders: [["flights", `WHERE f.order_id ${IN()}`]],
	creatives: [["flights", `WHERE f.creative_id ${IN()}`]],
	issues: PARTS.issues,
};

/** The first records to read. What they name follows. */
function first(db: D1Database, want: Want, part: Part | undefined, today: string): Reads {
	const reads: Reads = [];
	const add = (table: Many, which: string, ...values: unknown[]) => {
		reads.push([table, db.prepare(only(table, which, want.sites)).bind(...values)]);
	};
	const some = (table: Listed, ids: number[] | undefined, others: [Many, string][] = []) => {
		if (!ids?.length) return;
		if (MANY.includes(table as Many)) add(table as Many, BY_ID(table as Many), json(ids));
		for (const [other, which] of others) add(other, which, json(ids));
	};
	const since = addDays(today, -AFTER);
	const ids = (table: Listed) => ({ ids: want.ids?.[table], whole: want.whole?.[table] });

	for (const table of Object.keys(LISTS) as Listed[]) {
		some(table, ids(table).ids);
		some(table, ids(table).whole, PARTS[table]);
	}
	if (part) some(part.table, part.ids, ROWS[part.table]);
	if (want.current) {
		add("orders", `WHERE ${CURRENT}`, since);
		add("flights", `WHERE f.order_id IN (SELECT id FROM orders WHERE ${CURRENT})`, since);
		add("mentions", `WHERE order_id IN (SELECT id FROM orders WHERE ${CURRENT})`, since);
		add("orders", `WHERE follows IN (SELECT id FROM orders WHERE ${CURRENT})`, since);
		// What a sponsor wrote in their own request needs no yes from them (letters.ts).
		add("requests", `WHERE status = 'new' OR answered >= ?2 OR order_id IN (SELECT id FROM orders WHERE ${CURRENT})`, since, Date.parse(since) / 1000);
		add("letters", "WHERE status IN ('draft', 'waiting', 'failed')");
	}
	if (want.owed) add("orders", `WHERE ${OWED}`);
	if (want.ahead) {
		add("issues", "WHERE day >= ?1", addDays(today, -1));
		add("mentions", "WHERE issue_id IN (SELECT id FROM issues WHERE day >= ?1)", addDays(today, -1));
	}
	const placed = want.booked ?? (part?.table === "placements" ? part.ids : []);
	if (placed.length > 0) add("flights", `WHERE f.placement_id ${IN("?2")} AND ${BOOKED}`, addDays(today, -1), json(placed));
	if (want.whole?.sites)
		add("flights", `WHERE f.placement_id IN (SELECT id FROM placements WHERE site_id ${IN("?2")}) AND ${BOOKED}`, addDays(today, -1), json(want.whole.sites));
	for (const table of want.choices ?? []) {
		const which = [...(ARCHIVED.includes(table) ? ["archived = 0"] : []), ...(want.sites ? [`id IN (${within(table, want.sites)})`] : [])];
		add(table, `${which.length > 0 ? `WHERE ${which.join(" AND ")} ` : ""}ORDER BY id DESC LIMIT ${CHOICES}`);
	}
	if (want.during) {
		const { from, to, sponsor } = want.during;
		add("orders", "WHERE starts <= ?1 AND (ends = '' OR ends >= ?2) AND (?3 = 0 OR sponsor_id = ?3)", to, from, sponsor);
	}
	return reads;
}

/** What the records read so far name, by kind. */
function namedBy(found: Found): Partial<Record<Many, Set<number>>> {
	const { flights, mentions, letters, requests, orders, creatives } = found;
	const ids = (...some: (number | null)[][]) => new Set(some.flat().filter((id): id is number => id !== null && id > 0));
	const each = <T>(map: Map<number, T>, of: (one: T) => (number | null)[]) => [...map.values()].flatMap(of);
	return {
		orders: ids(
			each(flights, (one) => [one.order_id]),
			each(mentions, (one) => [one.order_id]),
			each(letters, (one) => [one.order_id]),
			each(requests, (one) => [one.order_id]),
		),
		creatives: ids(
			each(flights, (one) => adsOf(one).map((ad) => ad.creative)),
			each(mentions, (one) => [one.creative_id]),
		),
		issues: ids(
			each(mentions, (one) => [one.issue_id]),
			each(requests, (one) => parts(one.issues).map(Number)),
		),
		requests: ids(each(letters, (one) => [one.request_id])),
		sponsors: ids(
			each(orders, (one) => [one.sponsor_id]),
			each(creatives, (one) => [one.sponsor_id]),
		),
	};
}

const byNewest = (a: { id: number }, b: { id: number }) => b.id - a.id;
const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** Read what is wanted. The sites, placements, packages and newsletters come whole. */
export async function load(db: D1Database, want: Want): Promise<Records> {
	await ready(db);
	const today = new Date(want.now * 1000).toISOString().slice(0, 10);
	const part = want.list ? await listed(db, want.list, today, want.sites) : undefined;
	const found = Object.fromEntries(MANY.map((table) => [table, new Map()])) as unknown as Found;
	const keep = (reads: Reads, results: D1Result[]) =>
		reads.forEach(([table], at) => {
			for (const one of results[at].results as { id: number }[]) (found[table] as Map<number, { id: number }>).set(one.id, one);
		});

	const of = (column: string) => (want.sites ? `${column} IN ${listOf(want.sites)}` : "1 = 1");
	const having = (table: Many, column = "id") => (want.sites ? `${column} IN (${within(table, want.sites)})` : "1 = 1");
	const reads = first(db, want, part, today);
	const [sites, placements, packages, newsletters, refused, proposed, facts, ...seeds] = await db.batch([
		db.prepare(`SELECT * FROM sites WHERE ${of("id")} ORDER BY name`),
		db.prepare(`SELECT * FROM placements WHERE ${of("site_id")} ORDER BY site_id, name`),
		db.prepare(`SELECT * FROM packages WHERE ${of("site_id")} ORDER BY site_id, id`),
		db.prepare(`SELECT * FROM newsletters WHERE ${of("site_id")} ORDER BY name`),
		db.prepare(`SELECT reason, SUM(refused) AS refused FROM refused WHERE ${of("site_id")} GROUP BY reason ORDER BY refused DESC`),
		db.prepare(`SELECT order_id, creative_id FROM ad_answers WHERE status = 'new' AND ${having("creatives", "creative_id")} ORDER BY id`),
		db.prepare(`SELECT (SELECT COALESCE(MAX(id), 0) FROM changes) AS version, EXISTS (SELECT 1 FROM sponsors WHERE ${having("sponsors")}) AS sponsors, EXISTS (SELECT 1 FROM creatives WHERE ${having("creatives")}) AS creatives,
			(SELECT COUNT(*) FROM (SELECT 1 FROM orders WHERE ${having("orders")} LIMIT 2)) AS orders, EXISTS (SELECT 1 FROM flights WHERE ${having("flights")}) AS flights, EXISTS (SELECT 1 FROM sponsor_requests WHERE ${of("site_id")}) AS requests,
			EXISTS (SELECT 1 FROM totals WHERE served > 0 AND ${of("site_id")}) AS served`),
		...reads.map(([, statement]) => statement),
	]);
	keep(reads, seeds);

	if (want.beside && found.flights.size > 0) {
		const which = `WHERE f.placement_id IN (SELECT id FROM placements WHERE site_id IN (SELECT site_id FROM placements WHERE id ${IN("?2")})) AND ${BOOKED}`;
		const beside: Reads = [
			[
				"flights",
				db.prepare(only("flights", which, want.sites)).bind(addDays(today, -1), json(new Set([...found.flights.values()].map((one) => one.placement_id)))),
			],
		];
		keep(beside, await db.batch(beside.map(([, statement]) => statement)));
	}

	// What was read names others, and those name more. A record that is gone is asked for once.
	const asked = new Map(MANY.map((table) => [table, new Set<number>()]));
	for (;;) {
		const missing: Reads = [];
		for (const [table, ids] of Object.entries(namedBy(found)) as [Many, Set<number>][]) {
			const left = [...ids].filter((id) => !found[table].has(id) && !asked.get(table)?.has(id));
			for (const id of left) asked.get(table)?.add(id);
			if (left.length > 0) missing.push([table, db.prepare(only(table, BY_ID(table), want.sites)).bind(json(left))]);
		}
		if (missing.length === 0) break;
		keep(missing, await db.batch(missing.map(([, statement]) => statement)));
	}

	const { version, ...has } = (facts.results as (Records["has"] & { version: number })[])[0];
	return {
		sites: (sites.results as SiteRow[]).map(toSite),
		placements: placements.results as Placement[],
		packages: packages.results as Package[],
		sponsors: [...found.sponsors.values()].sort(byName),
		creatives: [...found.creatives.values()].sort(byNewest),
		orders: [...found.orders.values()].sort(byNewest),
		flights: [...found.flights.values()].sort(byNewest),
		requests: [...found.requests.values()].sort((a, b) => Number(b.status === "new") - Number(a.status === "new") || byNewest(a, b)),
		refused: refused.results as Records["refused"],
		proposed: proposed.results as Records["proposed"],
		letters: [...found.letters.values()].sort(
			(a, b) => Number(["draft", "failed"].includes(b.status)) - Number(["draft", "failed"].includes(a.status)) || byNewest(a, b),
		),
		newsletters: newsletters.results as Newsletter[],
		issues: [...found.issues.values()].sort((a, b) => b.day.localeCompare(a.day) || byNewest(a, b)),
		mentions: [...found.mentions.values()].sort(byNewest),
		has,
		part,
		version,
	};
}

/** The records a form's fields name. */
export const naming = (values: Record<string, unknown>): Ids => {
	const id = (name: string) => [Number(values[name])].filter((one) => Number.isInteger(one) && one > 0);
	return {
		sponsors: id("sponsor_id"),
		orders: id("order_id"),
		creatives: [...id("creative_id"), ...(readMore(String(values.more ?? "")) ?? []).map((one) => one.creative)],
		issues: id("issue_id"),
	};
};

/** What a list, a record's own screen or the form for a new one needs. */
export function wantOf({ view, id, given = {} }: { view: Listed; id?: number | "new"; given?: Record<string, string> }, now: number): Want {
	if (id === undefined) {
		const { search = "", page = "1", archived = "" } = given;
		return { now, list: { table: view, search, page: Number(page), archived: archived === "1" }, owed: view === "orders", ahead: view === "newsletters" };
	}
	const choices: Partial<Record<Listed, Many[]>> = {
		sponsors: ["sponsors"],
		creatives: ["sponsors"],
		orders: ["sponsors"],
		flights: ["orders"],
		mentions: ["orders"],
		requests: ["sponsors"],
	};
	const ids = naming(given);
	const more = { now, ids, choices: choices[view], ahead: view === "mentions" || view === "requests" };
	if (id !== "new")
		// A request can meet anything that is booked.
		return { ...more, whole: { [view]: [id] }, beside: view === "orders" || view === "flights", current: view === "requests" };
	// Added from an order's screen, it starts with that sponsor's own ads.
	const order = view === "flights" || view === "mentions" ? (ids.orders ?? []) : [];
	return {
		...more,
		whole: { orders: order },
		choices: [...(choices[view] ?? []), ...(["flights", "mentions"].includes(view) && order.length === 0 ? ["creatives" as const] : [])],
	};
}

/** One order and what it runs, and nothing of anyone else's. */
export async function loadOrder(db: D1Database, id: number): Promise<Records> {
	await ready(db);
	const its = (column: string) => `(SELECT ${column} FROM flights WHERE order_id = ?1)`;
	const issuesOf = "SELECT issue_id FROM mentions WHERE order_id = ?1";
	const newslettersOf = `SELECT newsletter_id FROM issues WHERE id IN (${issuesOf})`;
	const [orders, flights, creatives, placements, sites, newsletters, issues, mentions] = await db.batch([
		db.prepare(billed("WHERE id = ?1")).bind(id),
		db.prepare(counted("WHERE f.order_id = ?1")).bind(id),
		db.prepare(`SELECT * FROM creatives WHERE id IN (${ADS_OF("f.order_id = ?1")}) OR id IN (SELECT creative_id FROM mentions WHERE order_id = ?1)`).bind(id),
		db.prepare(`SELECT * FROM placements WHERE id IN ${its("placement_id")}`).bind(id),
		db
			.prepare(
				`SELECT * FROM sites WHERE id IN (SELECT site_id FROM placements WHERE id IN ${its("placement_id")}) OR id IN (SELECT site_id FROM newsletters WHERE id IN (${newslettersOf})) OR id IN (SELECT site_id FROM mentions WHERE order_id = ?1)`,
			)
			.bind(id),
		db.prepare(`SELECT * FROM newsletters WHERE id IN (${newslettersOf})`).bind(id),
		db.prepare(`SELECT * FROM issues WHERE id IN (${issuesOf}) ORDER BY day`).bind(id),
		db.prepare("SELECT * FROM mentions WHERE order_id = ?1 ORDER BY id").bind(id),
	]);
	return {
		sites: (sites.results as SiteRow[]).map(toSite),
		placements: placements.results as Placement[],
		packages: [],
		sponsors: [],
		creatives: creatives.results as Creative[],
		orders: orders.results as Order[],
		flights: flights.results as Flight[],
		requests: [],
		refused: [],
		proposed: [],
		letters: [],
		newsletters: newsletters.results as Newsletter[],
		issues: issues.results as Issue[],
		mentions: mentions.results as Mention[],
		has: { sponsors: 0, creatives: 0, orders: 0, flights: 0, requests: 0, served: 0 },
		version: 0,
	};
}
