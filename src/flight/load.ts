/**
 * Reads records for a screen, a tool or a save: what it asks for, and nothing
 * else. Whatever is read, what it names is read too, so an order always comes
 * with its sponsor and a flight with its ads.
 */

import { ADS_OF, adsOf, HOLDS, holds, readMore } from "./ads.ts";
import { everyLabel } from "./labels.ts";
import { COUNTS, CREDITED, FOLLOWED, INVOICED, RECEIVED } from "./orders.ts";
import { PACKAGES, toPackages } from "./reach.ts";
import { stepOf } from "./deals.ts";
import { ready } from "./schema.ts";
import { listOf, within } from "./scope.ts";
import { TOTAL } from "./sums.ts";
import type { Letter } from "./sending.ts";
import { homed, isAnEmail, type SiteRow, toSite } from "./sites.ts";
import type { Code, Creative, Flight, Mention, Order, Placement, Prospect, Records, Sponsor, SponsorRequest, Table, Waiting } from "./store.ts";
import { LATELY, siteOf, USED_CODE } from "./store.ts";
import { addDays } from "./time.ts";
import type { Saved } from "./views.ts";

/** The kinds of record there can be thousands of. The others are always read whole. */
type Many = "sponsors" | "creatives" | "orders" | "flights" | "mentions" | "requests" | "letters" | "prospects";
/** What has a list. */
export type Listed = Table | "requests" | "letters";
export type Ids = Partial<Record<Listed, number[]>>;

export const isListed = (view: string): view is Listed => Object.hasOwn(LISTS, view);

/** How many rows a list shows at a time. */
export const PAGE = 25;
/** What there are few of comes as one page, and the browser sorts it. */
const FEW: Listed[] = ["sites", "emails", "placements", "packages", "codes"];
const ALL = 1000;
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
	/** Only what has to do with this site. */
	site?: number;
	/** A view of the list, such as what is live (LISTS). Without one, everything. */
	show?: string;
	/** The column to sort by, and a minus before it for the most first. */
	sort?: string;
	/** Only what has this tag (labels.ts). */
	tag?: string;
	/** Which records are in the views that only the rules can tell, by the view's name. */
	among?: Record<string, number[]>;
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
	/** What was left out of the counts lately. */
	refused?: boolean;
	/** Some records. */
	ids?: Ids;
	/** Some records, and everything their own screens show. */
	whole?: Ids;
	list?: Asking;
	/** Everything booked on the sites of the flights that were read, to see what is in their way. */
	beside?: boolean;
	/** Everything booked in some placements. */
	booked?: number[];
	/** The newest of a kind, for a form to choose from. */
	choices?: Many[];
	/** Orders with a day in common with these. */
	during?: { from: string; to: string; sponsor: number };
	/** What was read for the same sites a moment ago. What every screen needs is taken from there. */
	known?: Records;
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
	show: string;
	/** How many there are in each view, whatever was searched for. "all" is everything. */
	shows: Record<string, number>;
	sort: string;
	/** What the list can be sorted by. Without any, all of it is here. */
	sorts: string[];
	site: number;
	tag: string;
	/** The tags in use on this kind of record. */
	tags: string[];
	/** Whether whoever looks can change several at once (many.ts). */
	ticks?: boolean;
	/** How whoever looks, or everyone, has saved this list (views.ts). */
	saved?: Saved[];
	/** Whether whoever looks can save one for everyone. */
	shares?: boolean;
}

/** The records of a page, in its order. Without one, all of them. */
export const onPage = <T extends { id: number }>(some: T[], part?: Part): T[] =>
	part ? part.ids.flatMap((id) => some.find((one) => one.id === id) ?? []) : some;

/** Flights with all they have counted. */
const counted = (
	which: string,
) => `SELECT f.*, ${TOTAL("served", "= f.id")} AS served, ${TOTAL("seen", "= f.id")} AS seen, ${TOTAL("clicks", "= f.id")} AS clicks,
	(SELECT COALESCE(MAX(day), '') FROM totals WHERE flight_id = f.id) AS last_day,
	(SELECT COALESCE(SUM(served), 0) FROM totals WHERE flight_id = f.id AND day = (SELECT MAX(day) FROM totals WHERE flight_id = f.id)) AS last_served
	FROM flights f ${which} ORDER BY f.id DESC`;

/** Orders with what was recorded for them. */
export const billed = (which: string) => `SELECT o.*, ${RECEIVED("o.id")} AS received,
	(SELECT COALESCE(-SUM(amount), 0) FROM payments WHERE order_id = o.id AND amount < 0 AND ${COUNTS()}) AS refunded,
	(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE order_id = o.id AND NOT ${COUNTS()}) AS apart,
	${CREDITED("o.id")} AS credited,
	${INVOICED("o.id")} AS invoiced,
	${FOLLOWED} AS followed FROM orders o ${which}`;

/** How each kind is read, given which ones. Its own table is f for a flight, and o for an order. */
const READ: Record<Many, (which: string) => string> = {
	sponsors: (which) => `SELECT * FROM sponsors ${which}`,
	creatives: (which) => `SELECT * FROM creatives ${which}`,
	orders: billed,
	flights: counted,
	mentions: (which) => `SELECT * FROM mentions ${which}`,
	requests: (which) => `SELECT * FROM sponsor_requests ${which}`,
	// The key of the link that stops them stays out.
	prospects: (which) => `SELECT * FROM prospects ${which}`,
	letters: (which) => `SELECT id, kind, order_id, request_id, site_id, at, address, subject, text, status, next, error, sent, returned FROM letters ${which}`,
};
const TABLE = (table: Listed): string =>
	table === "requests"
		? "sponsor_requests"
		: table === "sites" || table === "emails"
			? `(SELECT * FROM sites WHERE channel = '${table === "emails" ? "email" : "web"}')`
			: table;
/** How a kind is read, given which ones: of these sites only, if there are any. */
const only = (table: Many, which: string, sites?: number[]): string =>
	sites ? `SELECT * FROM (${READ[table](which)}) WHERE id IN (${within(table, sites)})` : READ[table](which);
/** What can be put away. */
export const ARCHIVED: Listed[] = ["sponsors", "creatives", "orders"];

/** In SQL: an order that still matters. ?1 is some weeks ago. */
const CURRENT = `(archived = 0 AND CASE status WHEN 'cancelled' THEN 0 WHEN 'completed' THEN ends >= ?1 WHEN 'draft' THEN (ends = '' OR ends >= ?1) AND (held_until = '' OR held_until >= ?1) ELSE ends = '' OR ends >= ?1 END)`;
/** In SQL: an order, as o, that was billed and isn't paid. */
export const OWED = `(o.kind = 'paid' AND o.status <> 'cancelled' AND o.payment <> 'paid' AND o.amount > ${RECEIVED("o.id")} + ${CREDITED("o.id")}
	AND (o.payment <> '' OR o.due <> '' OR EXISTS (SELECT 1 FROM payments WHERE order_id = o.id AND ${COUNTS()})))`;
/** In SQL: a flight that holds days from ?1 on. */
const BOOKED = `f.enabled = 1 AND (f.ends = '' OR f.ends >= ?1) AND f.order_id IN (SELECT id FROM orders WHERE status IN ('draft', 'authorized', 'paused') AND (ends = '' OR ends >= ?1))`;

/** In SQL: a list sent as JSON. */
const IN = (at = "?1") => `IN (SELECT value FROM json_each(${at}))`;
const BY_ID = (table: Many) => `WHERE ${table === "flights" ? "f.id" : "id"} ${IN()}`;

const MONTHS = "January February March April May June July August September October November December".split(" ");

/** What a search looks through, and the order of each list. */
const SPONSOR = "(SELECT name FROM sponsors WHERE id = x.sponsor_id)";
const ORDER = (what: string) => `(SELECT ${what} FROM orders o LEFT JOIN sponsors s ON s.id = o.sponsor_id WHERE o.id = x.order_id)`;
/** In SQL: a record the rules put in a view, sent as JSON in ?6. */
const AMONG = (show: string) => `id IN (SELECT value FROM json_each(?6, '$.${show}'))`;
/** In SQL: a flight that can't show any more. */
const OVER = `((x.ends <> '' AND x.ends < ?2) OR ${ORDER("o.status IN ('completed', 'cancelled') OR (o.ends <> '' AND o.ends < ?2)")})`;
const RUNS = "status = 'authorized' AND (ends = '' OR ends >= ?2)";
const ENDED = "(status IN ('completed', 'cancelled') OR (ends <> '' AND ends < ?2))";
const PUT_AWAY = "archived = 1";
/** In SQL: all that was counted of some flights. */
const COUNTED = (flights: string) => Object.fromEntries((["served", "seen", "clicks"] as const).map((what) => [what, TOTAL(what, `IN (${flights})`)]));
const NAME = (what: string) => `${what} COLLATE NOCASE`;
/** A day's month as people write it: March 2027. */
const MONTH = (day: string) =>
	`(CASE substr(${day}, 6, 2) ${MONTHS.map((name, at) => `WHEN '${String(at + 1).padStart(2, "0")}' THEN '${name}'`).join(" ")} END || ' ' || substr(${day}, 1, 4))`;
const SITE = "(SELECT name FROM sites WHERE id = x.site_id)";

/** What a list looks through, its order, what else it can be sorted by, and its views. */
interface List {
	search: string[];
	by: string;
	sorts?: Record<string, string>;
	/** What a view is sorted by at first, where that isn't the list's own order. */
	first?: Record<string, string>;
	shows?: Record<string, string>;
}
const LISTS: Record<Listed, List> = {
	sites: { search: ["name", "key", "domains"], by: "name" },
	emails: { search: ["name", "key", "(SELECT name FROM sites WHERE id = x.sold_with)"], by: "name" },
	placements: {
		search: ["name", "key", "(SELECT name FROM sites WHERE id = x.site_id)"],
		by: "site_id, name",
		shows: { web: "position <> 'email'", email: "position = 'email'" },
	},
	packages: { search: ["name", "(SELECT name FROM sites WHERE id = x.site_id)"], by: "site_id, id" },
	codes: { search: ["code", "note"], by: "id DESC" },
	// The ones to follow up first. The month of the pitch can be searched for by its name.
	prospects: {
		search: ["name", "website", "contact", "source", "pitch", "notes", "(SELECT name FROM packages WHERE id = x.package_id)", MONTH("starts")],
		by: "step = 'lost', next = '', next, id DESC",
		sorts: {
			open: NAME("name"),
			pitch: NAME("pitch"),
			starts: "CASE starts WHEN '' THEN '9' ELSE starts END",
			next: "CASE next WHEN '' THEN '9' ELSE next END",
			touched: "touched",
			source: NAME("source"),
			site: NAME(SITE),
		},
		shows: { due: "next <> '' AND next <= ?2", planned: "next > ?2", none: "next = '' AND step <> 'lost'", lost: "step = 'lost'" },
	},
	sponsors: {
		search: ["name", "website", "contact", "categories", "labels", "facts"],
		by: "name",
		sorts: {
			open: NAME("name"),
			website: NAME("website"),
			orders: "(SELECT COUNT(*) FROM orders WHERE sponsor_id = x.id)",
			creatives: "(SELECT COUNT(*) FROM creatives WHERE sponsor_id = x.id)",
			...COUNTED("SELECT id FROM flights WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = x.id)"),
		},
		shows: { archived: PUT_AWAY },
	},
	creatives: {
		search: ["name", "sponsored", "title", '"desc"', "url", "labels", "facts", SPONSOR],
		by: "id DESC",
		// Not by its flights or what it served: a flight isn't found by its creative without reading them all.
		sorts: {
			open: NAME(`COALESCE(NULLIF(name, ''), NULLIF(title, ''), "desc")`),
			format: "format",
			sponsor: NAME(SPONSOR),
		},
		shows: { archived: PUT_AWAY },
	},
	orders: {
		search: ["name", "reference", "campaign", "labels", "facts", SPONSOR],
		by: "id DESC",
		sorts: {
			open: NAME(`COALESCE(NULLIF(name, ''), ${SPONSOR})`),
			sponsor: NAME(SPONSOR),
			status: "status",
			kind: "kind",
			amount: "amount",
			dates: "starts",
			left: "CASE ends WHEN '' THEN '9' ELSE ends END",
			due: "CASE due WHEN '' THEN '9' ELSE due END",
			flights: "(SELECT COUNT(*) FROM flights WHERE order_id = x.id)",
			...COUNTED("SELECT id FROM flights WHERE order_id = x.id"),
		},
		shows: {
			live: `${RUNS} AND starts <= ?2`,
			coming: `${RUNS} AND starts > ?2`,
			drafts: `status = 'draft' AND NOT ${ENDED}`,
			paused: `status = 'paused' AND NOT ${ENDED}`,
			owed: `id IN (SELECT o.id FROM orders o WHERE ${OWED})`,
			ended: ENDED,
			archived: PUT_AWAY,
		},
		first: { owed: "due" },
	},
	flights: {
		search: [ORDER("s.name"), ORDER("o.name"), "(SELECT name FROM placements WHERE id = x.placement_id)"],
		by: "id DESC",
		sorts: {
			open: NAME(ORDER("s.name")),
			order: "order_id",
			placement: NAME("(SELECT name FROM placements WHERE id = x.placement_id)"),
			dates: `MAX(starts, ${ORDER("o.starts")})`,
			left: `MIN(CASE ends WHEN '' THEN '9' ELSE ends END, ${ORDER("CASE o.ends WHEN '' THEN '9' ELSE o.ends END")})`,
			goal: "goal",
			...COUNTED("x.id"),
		},
		// standing() says which ones are in the others (store.ts).
		shows: {
			...Object.fromEntries(["attention", "live", "coming", "drafts", "paused"].map((show) => [show, AMONG(show)])),
			ended: `(${OVER} OR ${AMONG("ended")})`,
		},
	},
	mentions: {
		search: ["name", "url", "key", ORDER("s.name"), ORDER("o.name")],
		by: "id DESC",
		sorts: { open: NAME(ORDER("s.name")), order: "order_id", status: ORDER("o.status") },
	},
	requests: {
		search: ["sponsored", "email", "website", "package"],
		by: "status = 'new' DESC, id DESC",
		sorts: { open: NAME("sponsored"), status: "status", package: NAME("package"), site: NAME(SITE), dates: "starts", at: "at" },
		shows: { waiting: "status = 'new'", booked: "status = 'booked'", declined: "status = 'declined'" },
	},
	letters: {
		search: ["address", "subject", ORDER("s.name")],
		by: "status IN ('draft', 'failed') DESC, id DESC",
		sorts: { open: NAME("subject"), status: "status", kind: "kind", address: NAME("address"), at: "CASE WHEN sent > 0 THEN sent ELSE at END" },
		shows: { yours: "status IN ('draft', 'failed')", waiting: "status = 'waiting'", sent: "status = 'sent'", back: "returned <> ''" },
	},
};
const OWNED: Partial<Record<Listed, string>> = {
	sponsors: "id",
	creatives: "sponsor_id",
	orders: "sponsor_id",
	flights: ORDER("o.sponsor_id"),
	mentions: ORDER("o.sponsor_id"),
	letters: ORDER("o.sponsor_id"),
};

/** In SQL: the tags of a record. A flight and a mention have their order's. */
const TAGS: Partial<Record<Listed, string>> = {
	...{ sponsors: "x.labels", creatives: "x.labels", orders: "x.labels" },
	...{ flights: ORDER("o.labels"), mentions: ORDER("o.labels") },
};

/** One page of a list: its IDs, and how many there are. */
async function listed(
	db: D1Database,
	{
		table,
		page = 1,
		search = "",
		archived = false,
		sponsor = 0,
		site = 0,
		show = "",
		sort = "",
		tag = "",
		among = {},
		size = FEW.includes(table) ? ALL : PAGE,
	}: Asking,
	day: string,
	sites?: number[],
): Promise<Part> {
	const { search: columns, by, sorts = {}, shows = {}, first = {} } = LISTS[table];
	const shown = Object.hasOwn(shows, show) ? show : "";
	const known = (by = "") => (Object.hasOwn(sorts, by.replace(/^-/, "")) ? by : "");
	const sorted = known(sort) || known(first[shown]);
	const column = sorted.replace(/^-/, "");
	const words = search.trim();
	const id = /^#?\d+$/.test(words) ? Number(words.replace("#", "")) : 0;
	const puts = ARCHIVED.includes(table);
	const away = puts && (archived || shown === "archived");
	// Whose they are, for everything that is counted here.
	const ours = [
		// Each value is in every statement, because a statement can't be given one it has no place for.
		"?1 = ?1 AND ?2 = ?2 AND ?3 = ?3 AND ?6 = ?6",
		`(?4 = 0 OR ${OWNED[table] ?? "0"} = ?4)`,
		...(table === "letters" ? ["status <> 'skipped'"] : []),
		...(sites ? [`id IN (${within(table, sites)})`] : []),
		...(site > 0 ? [`id IN (${within(table, [site])})`] : []),
		TAGS[table] ? `(?7 = '' OR instr(',' || lower(${TAGS[table]}) || ',', ',' || lower(?7) || ',') > 0)` : "?7 = ?7",
	];
	const which = [
		...ours,
		// D1 takes no LIKE longer than 50 bytes, and what someone looks for can be a whole link.
		`(?1 = '' OR id = ?3 OR ${columns.map((one) => `instr(lower(${one}), lower(?1)) > 0`).join(" OR ")})`,
		puts ? "archived = ?5" : "?5 = ?5",
		...(shown && !away ? [shows[shown]] : []),
	].join(" AND ");
	const from = `FROM ${TABLE(table)} x WHERE ${which}`;
	const at = Math.max(1, Math.trunc(page) || 1);
	const values = [words, day, id, sponsor, Number(away), JSON.stringify(among), tag.trim()];
	const order = sorted ? `${sorts[column]} ${sorted.startsWith("-") ? "DESC" : "ASC"}, id DESC` : by;
	const here = puts ? "archived = 0" : "1 = 1";
	const counted = Object.entries(shows).map(
		([name, is]) => `COALESCE(SUM(CASE WHEN ${is === PUT_AWAY ? is : `${here} AND (${is})`} THEN 1 ELSE 0 END), 0) AS "${name}"`,
	);
	const tagged = ["flights", "mentions"].includes(table) ? "orders" : table;
	const [ids, many, each, tags] = await db.batch([
		db.prepare(`SELECT id ${from} ORDER BY ${order} LIMIT ?8 OFFSET ?9`).bind(...values, size, (at - 1) * size),
		db.prepare(`SELECT COUNT(*) AS many ${from}`).bind(...values),
		db
			.prepare(
				`SELECT ${[`COALESCE(SUM(CASE WHEN ${here} THEN 1 ELSE 0 END), 0) AS "all"`, ...counted].join(", ")} FROM ${TABLE(table)} x WHERE ?5 = ?5 AND ${ours.join(" AND ")}`,
			)
			.bind(...values),
		TAGS[table]
			? db.prepare(`SELECT DISTINCT labels FROM ${tagged} WHERE labels <> ''${sites ? ` AND id IN (${within(tagged as Listed, sites)})` : ""}`)
			: db.prepare("SELECT 1 LIMIT 0"),
	]);
	return {
		...{ tag: TAGS[table] ? tag.trim() : "", tags: everyLabel((tags.results as { labels: string }[]).map((one) => one.labels)) },
		...{ table, page: at, search: words, archived: away, show: away ? "archived" : shown, sort: sorted, sorts: Object.keys(sorts), site },
		ids: (ids.results as { id: number }[]).map((one) => one.id),
		total: (many.results as { many: number }[])[0].many,
		shows: (each.results as Record<string, number>[])[0],
	};
}

/** The first of what a list shows, however many pages that is. */
export async function firstOf(db: D1Database, { list, sites, now }: Want, many: number): Promise<number[]> {
	await ready(db);
	const today = new Date(now * 1000).toISOString().slice(0, 10);
	return list ? (await listed(db, { ...list, page: 1, size: many }, today, sites)).ids : [];
}

/** What can be found by its name from anywhere, in the order it is listed. */
export const FINDS = ["sponsors", "orders", "flights", "creatives", "requests", "prospects", "packages", "placements", "sites", "emails", "codes"] as const;
export type Finds = (typeof FINDS)[number];
/** How many of each kind are listed. */
const FOUND = 5;

/** The newest records of each kind with some words in them, or with that number. */
export async function search(db: D1Database, typed: string, sites?: number[]): Promise<Record<Finds, number[]>> {
	await ready(db);
	const words = typed.trim().slice(0, 200);
	const id = /^#?\d+$/.test(words) ? Number(words.replace("#", "")) : 0;
	const rows = await db.batch<{ id: number }>(
		FINDS.map((table) => {
			const has = LISTS[table].search.map((one) => `instr(lower(${one}), lower(?1)) > 0`).join(" OR ");
			// By its number first. Without one, the newest are found without reading the rest.
			const by = id > 0 ? "id = ?2 DESC, id DESC" : "id DESC";
			const ours = sites ? `id IN (${within(table, sites)}) AND ` : "";
			return db.prepare(`SELECT id FROM ${TABLE(table)} x WHERE ${ours}(id = ?2 OR ${has}) ORDER BY ${by} LIMIT ${FOUND}`).bind(words, id);
		}),
	);
	return Object.fromEntries(FINDS.map((table, at) => [table, words === "" ? [] : rows[at].results.map((one) => one.id)])) as Record<Finds, number[]>;
}

/** Every kind's records by ID, while they are gathered. */
type Found = { sponsors: Map<number, Sponsor> } & { creatives: Map<number, Creative> } & { orders: Map<number, Order> } & { flights: Map<number, Flight> } & {
	mentions: Map<number, Mention>;
} & { requests: Map<number, SponsorRequest> } & { letters: Map<number, Letter> } & { prospects: Map<number, Prospect> };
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
	requests: [],
	letters: [],
	prospects: [],
};

/** What a row in a list says about others. */
const ROWS: Partial<Record<Listed, [Many, string][]>> = {
	sponsors: PARTS.sponsors,
	orders: [
		["flights", `WHERE f.order_id ${IN()}`],
		["mentions", `WHERE order_id ${IN()} AND (price IS NOT NULL OR pays <> '')`],
	],
	// Only its sponsor's flights can hold an ad, so no others are looked at.
	creatives: [
		[
			"flights",
			`WHERE f.id IN (SELECT flights.id FROM creatives c JOIN orders o ON o.sponsor_id = c.sponsor_id JOIN flights ON flights.order_id = o.id WHERE c.id ${IN()} AND ${HOLDS("c.id")})`,
		],
	],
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
		add("prospects", `WHERE id IN (SELECT id FROM prospects ORDER BY step = 'lost', next = '', next, id DESC LIMIT ${CHOICES})`);
		add("letters", "WHERE status IN ('draft', 'waiting', 'failed')");
	}
	if (want.owed) {
		add("orders", `WHERE ${OWED}`);
		// Whose site it is for follows from these, also long after it ended.
		add("flights", `WHERE f.order_id IN (SELECT o.id FROM orders o WHERE ${OWED})`);
		add("mentions", `WHERE order_id IN (SELECT o.id FROM orders o WHERE ${OWED})`);
	}
	const placed = want.booked ?? (part?.table === "placements" ? part.ids : []);
	if (placed.length > 0) add("flights", `WHERE f.placement_id ${IN("?2")} AND ${BOOKED}`, addDays(today, -1), json(placed));
	const whole = [...(want.whole?.sites ?? []), ...(want.whole?.emails ?? [])];
	if (whole.length > 0)
		add("flights", `WHERE f.placement_id IN (SELECT id FROM placements WHERE site_id ${IN("?2")}) AND ${BOOKED}`, addDays(today, -1), json(whole));
	for (const table of want.choices ?? []) {
		const which = [...(ARCHIVED.includes(table) ? ["archived = 0"] : []), ...(want.sites ? [`id IN (${within(table, want.sites)})`] : [])];
		add(table, `${which.length > 0 ? `WHERE ${which.join(" AND ")} ` : ""}ORDER BY id DESC LIMIT ${CHOICES}`);
	}
	if (want.during) {
		const { from, to, sponsor } = want.during;
		const its = "starts <= ?1 AND (ends = '' OR ends >= ?2) AND (?3 = 0 OR sponsor_id = ?3)";
		add("orders", `WHERE ${its}`, to, from, sponsor);
		// What a part of a price comes to can depend on the prices of its lines.
		add("flights", `WHERE (f.price IS NOT NULL OR f.pays <> '') AND f.order_id IN (SELECT id FROM orders WHERE ${its})`, to, from, sponsor);
		add("mentions", `WHERE (price IS NOT NULL OR pays <> '') AND order_id IN (SELECT id FROM orders WHERE ${its})`, to, from, sponsor);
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
		requests: ids(each(letters, (one) => [one.request_id])),
		sponsors: ids(
			each(orders, (one) => [one.sponsor_id]),
			each(creatives, (one) => [one.sponsor_id]),
		),
	};
}

const byNewest = (a: { id: number }, b: { id: number }) => b.id - a.id;
const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** Read what is wanted. The sites, placements, packages, codes and the waiting list come whole. */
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
	const every = [
		db.prepare(`SELECT * FROM sites WHERE ${of("id")} ORDER BY name`),
		db.prepare(`SELECT * FROM placements WHERE ${of("site_id")} ORDER BY site_id, name`),
		db.prepare(`${PACKAGES}${want.sites ? ` WHERE k.id IN (${within("packages", want.sites)})` : ""} ORDER BY k.site_id, k.id`),
		db.prepare(`SELECT c.*, ${USED_CODE} AS used FROM codes c WHERE ${of("c.site_id")} ORDER BY c.id DESC`),
		db.prepare(`SELECT * FROM waitlist WHERE ${of("site_id")} ORDER BY id`),
		want.refused
			? db
					.prepare(`SELECT reason, SUM(refused) AS refused FROM refused WHERE day > ? AND ${of("site_id")} GROUP BY reason ORDER BY refused DESC`)
					.bind(addDays(today, -LATELY))
			: db.prepare("SELECT 1 LIMIT 0"),
		db.prepare(`SELECT order_id, creative_id FROM ad_answers WHERE status = 'new' AND ${having("creatives", "creative_id")} ORDER BY id`),
		db.prepare(`SELECT order_id FROM order_changes WHERE status = 'new' AND ${having("orders", "order_id")} ORDER BY id`),
		db.prepare(`SELECT DISTINCT order_id FROM proposals WHERE order_id <> 0 AND accepted > 0 AND ${having("orders", "order_id")}`),
		db.prepare("SELECT key FROM watched WHERE key LIKE 'ad:%'"),
		db.prepare(`SELECT (SELECT COALESCE(MAX(id), 0) FROM changes) AS version, EXISTS (SELECT 1 FROM sponsors WHERE ${having("sponsors")}) AS sponsors, EXISTS (SELECT 1 FROM creatives WHERE ${having("creatives")}) AS creatives,
			(SELECT COUNT(*) FROM (SELECT 1 FROM orders WHERE ${having("orders")} LIMIT 2)) AS orders, EXISTS (SELECT 1 FROM flights WHERE ${having("flights")}) AS flights, EXISTS (SELECT 1 FROM sponsor_requests WHERE ${of("site_id")}) AS requests,
			EXISTS (SELECT 1 FROM totals WHERE served > 0 AND ${of("site_id")}) AS served,
			EXISTS (SELECT 1 FROM sponsor_requests) OR EXISTS (SELECT 1 FROM orders WHERE kind <> 'house') AS sold, EXISTS (SELECT 1 FROM meta WHERE key = 'steps') AS hidden,
			(SELECT COALESCE(SUM(served), 0) FROM set_aside WHERE out = 0 AND back = 0 AND hour > ${Math.floor(want.now / 3600) - LATELY * 24} AND ${want.sites ? `placement_id IN (SELECT id FROM placements WHERE ${of("site_id")})` : "1 = 1"}) AS flagged`),
	];
	const asking = [...(want.known ? [] : every), ...reads.map(([, statement]) => statement)];
	const seeds = asking.length > 0 ? await db.batch(asking) : [];
	const known = want.known ?? forAll(seeds.splice(0, every.length));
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

	return {
		...known,
		prospects: [...found.prospects.values()]
			.map((one) => ({ ...one, step: stepOf(one) }))
			.sort((a, b) => Number(a.next === "") - Number(b.next === "") || a.next.localeCompare(b.next) || byNewest(a, b)),
		sponsors: [...found.sponsors.values()].sort(byName),
		creatives: [...found.creatives.values()].sort(byNewest),
		orders: [...found.orders.values()].sort(byNewest),
		flights: [...found.flights.values()].sort(byNewest),
		requests: [...found.requests.values()].sort((a, b) => Number(b.status === "new") - Number(a.status === "new") || byNewest(a, b)),
		letters: [...found.letters.values()].sort(
			(a, b) => Number(["draft", "failed"].includes(b.status)) - Number(["draft", "failed"].includes(a.status)) || byNewest(a, b),
		),
		mentions: [...found.mentions.values()].sort(byNewest),
		part,
	};
}

/** What every screen needs, whatever it shows, in the order that load() asks for it. */
function forAll([sites, placements, packages, codes, waiting, refused, proposed, amending, agreed, missed, facts]: D1Result[]) {
	const { version, ...has } = (facts.results as (Records["has"] & { version: number })[])[0];
	const both = (sites.results as SiteRow[]).map(toSite);
	return {
		sites: both,
		emails: both.filter(isAnEmail),
		placements: homed(placements.results as Placement[], both),
		packages: toPackages(packages.results),
		codes: codes.results as Code[],
		waiting: waiting.results as Waiting[],
		refused: refused.results as Records["refused"],
		proposed: proposed.results as Records["proposed"],
		amending: amending.results as Records["amending"],
		agreed: agreed.results as Records["agreed"],
		missed: (missed.results as { key: string }[]).map((one) => one.key),
		has,
		version,
	};
}

/** The records a form's fields name. */
export const naming = (values: Record<string, unknown>): Ids => {
	const id = (name: string) => [Number(values[name])].filter((one) => Number.isInteger(one) && one > 0);
	return {
		sponsors: id("sponsor_id"),
		orders: id("order_id"),
		creatives: [...id("creative_id"), ...id("email_creative_id"), ...(readMore(String(values.more ?? "")) ?? []).map((one) => one.creative)],
	};
};

/** IDs with commas between. */
export const idsIn = (typed = ""): number[] => [...new Set(typed.split(",").map(Number))].filter((id) => Number.isSafeInteger(id) && id > 0);

/** What a list, a record's own screen or the form for a new one needs. */
export function wantOf({ view, id, given = {} }: { view: Listed; id?: number | "new"; given?: Record<string, string> }, now: number): Want {
	if (id === undefined) {
		const { search = "", page = "1", archived = "", show = "", sort = "", site = "", tag = "" } = given;
		return {
			now,
			list: { table: view, search, page: Number(page), archived: archived === "1", show, sort, tag, site: Number(site) || 0 },
			owed: view === "orders" && show === "owed",
		};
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
	const all = await loadOrders(db, [id]);
	// The website it is kept with comes first: its language, its look and its time zone are the ones its sponsor sees.
	const first = all.orders[0] && siteOf(all.orders[0], all);
	if (!first) return all;
	// One that is only here because an email is sold with it is on none of the order's flights, but it is who sold them.
	return { ...all, sites: [first, ...all.sites.filter((one) => one !== first)] };
}

/** What was read of several orders, for one of them. */
export function onlyOrder(all: Records, id: number): Records {
	const flights = all.flights.filter((one) => one.order_id === id);
	const mentions = all.mentions.filter((one) => one.order_id === id);
	const placements = all.placements.filter((one) => flights.some((each) => each.placement_id === one.id));
	const on = new Set([...placements, ...mentions].map((one) => one.site_id));
	const sites = all.sites.filter((one) => on.has(one.id) || all.sites.some((each) => on.has(each.id) && each.sold_with === one.id));
	return {
		...all,
		...{ flights, mentions, placements },
		orders: all.orders.filter((one) => one.id === id),
		sites,
		emails: sites.filter(isAnEmail),
		creatives: all.creatives.filter((one) => flights.some((each) => holds(each, one.id)) || mentions.some((each) => each.creative_id === one.id)),
	};
}

/** Some orders and what they run, and nothing of anyone else's. */
export async function loadOrders(db: D1Database, ids: number[]): Promise<Records> {
	await ready(db);
	const these = "IN (SELECT value FROM json_each(?1))";
	const id = JSON.stringify(ids);
	const its = (column: string) => `(SELECT ${column} FROM flights WHERE order_id ${these})`;
	const on = `(SELECT site_id FROM placements WHERE id IN ${its("placement_id")} UNION SELECT site_id FROM mentions WHERE order_id ${these})`;
	const [orders, flights, creatives, placements, sites, mentions] = await db.batch([
		db.prepare(billed(`WHERE id ${these}`)).bind(id),
		db.prepare(counted(`WHERE f.order_id ${these}`)).bind(id),
		db
			.prepare(`SELECT * FROM creatives WHERE id IN (${ADS_OF(`f.order_id ${these}`)}) OR id IN (SELECT creative_id FROM mentions WHERE order_id ${these})`)
			.bind(id),
		db.prepare(`SELECT * FROM placements WHERE id IN ${its("placement_id")}`).bind(id),
		db
			// With each email comes the website it is sold with.
			.prepare(`SELECT * FROM sites WHERE id IN ${on} OR id IN (SELECT sold_with FROM sites WHERE id IN ${on})`)
			.bind(id),
		db.prepare(`SELECT * FROM mentions WHERE order_id ${these} ORDER BY id`).bind(id),
	]);
	const both = (sites.results as SiteRow[]).map(toSite);
	return {
		sites: both,
		emails: both.filter(isAnEmail),
		placements: homed(placements.results as Placement[], both),
		packages: [],
		codes: [],
		prospects: [],
		waiting: [],
		sponsors: [],
		creatives: creatives.results as Creative[],
		orders: orders.results as Order[],
		flights: flights.results as Flight[],
		requests: [],
		refused: [],
		proposed: [],
		amending: [],
		agreed: [],
		missed: [],
		letters: [],
		mentions: mentions.results as Mention[],
		has: { sponsors: 0, creatives: 0, orders: 0, flights: 0, requests: 0, served: 0, sold: 0, hidden: 0, flagged: 0 },
		version: 0,
	};
}
