/**
 * Reports: what was served, seen and clicked, by day, placement and message,
 * and the file a sponsor is sent. The file never holds money, a tier, a share
 * or another sponsor. Money has a table of its own, and its kinds are never
 * added together.
 */

import { byChannel, type ChannelKey, channelOf, channels, type Counts, ON_EMAIL, usedOf } from "./channels.ts";
import { BY_AD, DID } from "./sums.ts";
import { CLICKS_NOTE, PLACES, type Tracked, tracked } from "./clicks.ts";
import { type Ad, saying } from "./creative.ts";
import { bringing, BRINGS, fromUnits, owing, partOf, shared } from "./orders.ts";
import { asideOf, earnedBy, isPaid, type Lines, pricedLines, sumOf } from "./prices.ts";
import { type Aside, asides } from "./judged.ts";
import { listOf } from "./scope.ts";
import { ready } from "./schema.ts";
import type { Order, Placement } from "./store.ts";
import { asRead, BY_DAY } from "./days.ts";
import type { Page } from "./pages.ts";
import { dayIn, isDay } from "./time.ts";
import { type Part, partsOn } from "./traffic.ts";
import { asWords, locale, t, told } from "./words.ts";

/** What a report is about: one sponsor, or 0 for all of them, from one day to another. */
export interface Asked {
	sponsor: number;
	from: string;
	to: string;
	/** Only the rows and the total of these, or 0 for any. What is said beside them stays about everything. */
	order?: number;
	placement?: number;
	creative?: number;
}

export interface Row {
	day: string;
	site: string;
	placement: string;
	sponsor: string;
	/** What readers saw that day, not the name in the operator's own lists. On a day it was changed, the later words. */
	message: string;
	served: number;
	seen: number;
	clicks: number;
	/** The seconds its showings stayed in view once they were seen, and how many showings said so. Only on a site that counts it. */
	seconds: number;
	timed: number;
	/** Whether the placement is in an email. There, served is how often the picture was loaded, and nothing is seen. */
	email: boolean;
}

/**
 * How long an ad stayed in view on average, once it was seen, or nothing where
 * that wasn't counted. Each showing counts up to ten seconds.
 */
export function inView({ seconds, timed }: Pick<Row, "seconds" | "timed">): string {
	return timed > 0 ? `${(seconds / timed).toFixed(1)} s` : "";
}

export const TIME_NOTE =
	"Time in view: how long an ad stayed in view on average once it was seen, where the website counts it. Each showing counts up to 10 seconds.";

export interface Report extends Asked {
	rows: Row[];
	/** Every row of a website together, also the ones that aren't in it. */
	total: Pick<Row, "served" | "seen" | "clicks" | "seconds" | "timed">;
	/** What emails did on the same days. It is never added to the rest. */
	mail: MailDid;
	/** Whether there was more than a report holds. */
	more: boolean;
	refused: { reason: string; refused: number }[];
	/** How many of those served on websites came from networks of hosting companies, as far as we know them. */
	hosted: number;
	/** Each placement from request to click. Requests belong to no sponsor. */
	path: Path[];
	/** What each listed page, topic and word had of its placement's requests, the most first. */
	pages: { site: string; placement: string; page: string; part: Part }[];
	/** Posts and episodes. They are counted in a way of their own, and never added to the rest. */
	links: Tracked[];
	/** What was flagged because it doesn't look like readers, for every sponsor (judged.ts). */
	aside: Aside[];
}

export interface Path {
	channel: ChannelKey;
	site: string;
	placement: string;
	requests: number;
	filled: number;
	served: number;
	seen: number;
	clicks: number;
	/** How often a thank-you to sponsors was the answer. It isn't in what was filled, and nothing else about it is counted. */
	thanks: number;
	/** The same counts by what ran: sold for money, traded, given free, and the site's own. */
	did: Partial<Record<keyof typeof RAN, Pick<Row, "served" | "seen" | "clicks">>>;
}

/** What can run in a placement. The first three are sold space, and never one sum with the rest. */
export const RAN = { cash: "Paid", trade: "Traded", free: "Given free", house: "House ads", affiliate: "Affiliate’s ads", network: "Other companies’ tags" };
const OURS = ["house", "affiliate", "network"];

/** What became of every time a placement was asked for an ad: sold, the site's own, a thank-you or nothing, and what was chosen and never counted. */
export function splitOf(one: Path): { sold: number; house: number; affiliate: number; network: number; thanks: number; nothing: number; lost: number } {
	const sold = Object.entries(one.did).reduce((sum, [kind, did]) => sum + (OURS.includes(kind) ? 0 : did.served), 0);
	const [house, affiliate, network] = (["house", "affiliate", "network"] as const).map((kind) => one.did[kind]?.served ?? 0);
	const nothing = Math.max(0, one.requests - one.filled - one.thanks);
	return {
		sold,
		house,
		affiliate,
		network,
		thanks: one.thanks,
		nothing,
		lost: Math.max(0, one.requests - sold - house - affiliate - network - one.thanks - nothing),
	};
}

export const MOST_ROWS = 5000;

export const NOTE = asWords(
	"Served: the message was drawn on a page someone could see. Seen: at least half of it was in view for one second. Repeats, known bots and reports that couldn't be verified are left out. Only a bot that says what it is can be known. Readers who block ads aren't counted. The numbers are a guide and aren't independently accredited.",
);

/** What a load in an email is, and why nothing there is seen. */
export const MAIL_NOTE = asWords(
	"A load in an email is not a reader: some mail programs load pictures whether or not an email is read. So nothing in an email is counted as seen.",
);

/** What an ad did in emails, for its sponsor. */
export const saidInEmails = ({ served, clicks }: Pick<Row, "served" | "clicks">): string =>
	t`In emails, its picture was loaded ${served.toLocaleString(locale())} times and clicked ${clicks.toLocaleString(locale())} times.`;

/** Why something wasn't counted, for one of them and for more. */
const LEFT_OUT: Record<string, [string, string]> = asWords({
	bot: ["came from a known bot", "came from known bots"],
	repeat: ["repeated something already counted", "repeated something already counted"],
	"too-soon": ["was seen or clicked within a second, sooner than a reader could", "were seen or clicked within a second, sooner than a reader could"],
	expired: ["came too late", "came too late"],
	"another-site": ["came from a website the ad wasn’t sent to", "came from a website the ad wasn’t sent to"],
	"bad-token": ["had no proof that this server sent the ad", "had no proof that this server sent the ad"],
	unreadable: ["couldn’t be read", "couldn’t be read"],
	unlike: ["didn’t look like a reader of the website", "didn’t look like readers of the website"],
	hosting: ["came from a hosting company’s network, where programs run", "came from hosting companies’ networks, where programs run"],
	automated: ["came from a browser that says a program runs it", "came from browsers that say a program runs them"],
	blocked: ["came from someone the website blocks", "came from visitors the website blocks"],
	"quick-click": ["was a click sooner than the website counts one", "were clicks sooner than the website counts them"],
	"over-hour": ["was over the most the website counts in an hour", "were over the most the website counts in an hour"],
	ceiling: ["was over the most one ad counts in a day", "were over the most one ad counts in a day"],
});

/** What wasn't counted and why, the same everywhere it is said. */
export function leftOut(refused: Report["refused"]): string {
	const said = refused
		.filter((one) => one.refused > 0)
		.map(({ reason, refused: many }) => `${many.toLocaleString(locale())} ${told(LEFT_OUT[reason]?.[many === 1 ? 0 : 1]) || reason}`);
	return t`Left out of the counts: ${said.length === 0 ? t`nothing` : said.join("; ")}.`;
}

/** How many counted showings came from rented computers, the same everywhere it is said, or nothing where none is known. */
export function fromHosts(hosted: number, served: number): string {
	if (hosted === 0) return "";
	return t`At least ${hosted.toLocaleString(locale())} of the ${served.toLocaleString(locale())} served (${percent(hosted, served)}) came from networks of hosting companies, where programs that pretend to be readers often run. They are counted, because VPNs and offices use such networks too.`;
}

/** The report asked for. Without good dates, this month so far. */
export function readAsked(values: Record<string, unknown>, today: string): Asked {
	const [from, to] = [values.from, values.to].map((day) => (typeof day === "string" && isDay(day) ? day : ""));
	const good = from !== "" && to !== "" && from <= to;
	return { sponsor: Math.max(0, Math.trunc(Number(values.sponsor)) || 0), from: good ? from : `${today.slice(0, 8)}01`, to: good ? to : today };
}

type Words = Pick<Ad, "format" | "title" | "alt" | "desc" | (typeof BY_DAY)[number]>;
type Counted = Omit<Row, "message"> & Words & { creative_id: number; time_zone: string };
type Earlier = { creative_id: number; ended: number; ad: string };

/** What an ad said on a day: the first of its earlier wordings that lasted past that day where the site is, or what it says now. */
function wording(earlier: Earlier[]): (ad: Words & Pick<Counted, "creative_id" | "time_zone">, day: string) => string {
	const kept = new Map<number, { ended: number; ad: Ad }[]>();
	for (const { creative_id: id, ended, ad } of earlier) kept.set(id, [...(kept.get(id) ?? []), { ended, ad: JSON.parse(ad) as Ad }]);
	return (ad, day) => saying(asRead(kept.get(ad.creative_id)?.find((one) => dayIn(one.ended, ad.time_zone) > day)?.ad ?? ad, day));
}

/** What one ad did on websites, and in emails: how often it was loaded there and how often those were clicked. */
export type AdDid = { creative_id: number; loads: number; mail_clicks: number } & Counts;

const APART = `${(["served", "seen", "clicks"] as const).map((name) => `SUM(CASE WHEN f.mailed THEN 0 ELSE d.${name} END) AS ${name}`).join(", ")},
	SUM(CASE WHEN f.mailed THEN d.served ELSE 0 END) AS loads, SUM(CASE WHEN f.mailed THEN d.clicks ELSE 0 END) AS mail_clicks`;
/** Each flight, with whether it is in an email. */
const FLIGHTS = `(SELECT f.id, ${ON_EMAIL("p")} AS mailed FROM flights f JOIN placements p ON p.id = f.placement_id)`;

/** Ask what each ad of a flight or an order did, all days together. */
export const adsDid = (db: D1Database, of: "flight" | "order", id: number): D1PreparedStatement =>
	db
		.prepare(
			`SELECT d.creative_id, ${APART} FROM ${DID(of === "flight" ? "= ?1" : "IN (SELECT id FROM flights WHERE order_id = ?1)")} d JOIN ${FLIGHTS} f ON f.id = d.flight_id GROUP BY d.creative_id ORDER BY d.creative_id`,
		)
		.bind(id);

/** What some ads did themselves, by their IDs. An ad only ever ran in its sponsor's flights, so no other counts are read. */
export async function eachDid(db: D1Database, creatives: number[], sites?: number[]): Promise<Map<number, AdDid>> {
	if (creatives.length === 0) return new Map();
	const { results } = await db
		.prepare(
			`SELECT d.creative_id, ${APART} FROM ${DID("IN (SELECT f.id FROM creatives c JOIN orders o ON o.sponsor_id = c.sponsor_id JOIN flights f ON f.order_id = o.id WHERE c.id IN (SELECT value FROM json_each(?1)))")} d JOIN ${FLIGHTS} f ON f.id = d.flight_id
			WHERE d.creative_id IN (SELECT value FROM json_each(?1)) AND ${sites ? `d.site_id IN ${listOf(sites)}` : "1 = 1"} GROUP BY d.creative_id`,
		)
		.bind(JSON.stringify(creatives))
		.all<AdDid>();
	return new Map(results.map((one) => [one.creative_id, one]));
}

export async function report(db: D1Database, { sponsor, from, to, order = 0, placement: spot = 0, creative = 0 }: Asked, sites?: number[]): Promise<Report> {
	await ready(db);
	const of = (column: string) => (sites ? `${column} IN ${listOf(sites)}` : "1 = 1");
	const [rows, refused, path, earlier, ran, names, mailed] = await db.batch([
		db
			.prepare(
				`SELECT t.day, s.name AS site, s.time_zone, p.name AS placement, ${ON_EMAIL("p")} AS email, o.name AS sponsor, t.creative_id, c.format, c.title, c.alt, c.desc, ${BY_DAY.map((name) => `c.${name}`).join(", ")},
					SUM(t.served) AS served, SUM(t.seen) AS seen, SUM(t.clicks) AS clicks, SUM(t.seconds) AS seconds, SUM(t.timed) AS timed,
					${["served", "seen", "clicks", "seconds", "timed"].map((name) => `SUM(SUM(CASE WHEN ${ON_EMAIL("p")} THEN 0 ELSE t.${name} END)) OVER () AS all_${name}`).join(", ")}
				FROM ${BY_AD} t JOIN sites s ON s.id = t.site_id JOIN placements p ON p.id = t.placement_id
				JOIN creatives c ON c.id = t.creative_id JOIN sponsors o ON o.id = c.sponsor_id
				WHERE t.day BETWEEN ?1 AND ?2 AND (?3 = 0 OR o.id = ?3) AND ${of("t.site_id")}
					AND (?4 = 0 OR t.flight_id IN (SELECT id FROM flights WHERE order_id = ?4)) AND (?5 = 0 OR t.placement_id = ?5) AND (?6 = 0 OR t.creative_id = ?6)
				GROUP BY t.day, t.placement_id, t.creative_id ORDER BY t.day DESC, s.name, p.name LIMIT ${MOST_ROWS + 1}`,
			)
			.bind(from, to, sponsor, order, spot, creative),
		db
			.prepare(
				`SELECT reason, SUM(refused) AS refused FROM refused r
				WHERE day BETWEEN ?1 AND ?2 AND (?3 = 0 OR flight_id IN (SELECT f.id FROM flights f JOIN orders o ON o.id = f.order_id WHERE o.sponsor_id = ?3)) AND ${of("site_id")}
				GROUP BY reason ORDER BY refused DESC`,
			)
			.bind(from, to, sponsor),
		db
			.prepare(
				`SELECT p.id, p.position, s.name AS site, p.name AS placement, COALESCE(r.thanks, 0) AS thanks, COALESCE(r.requests, 0) AS requests, COALESCE(r.filled, 0) AS filled, COALESCE(t.served, 0) AS served, COALESCE(t.seen, 0) AS seen, COALESCE(t.clicks, 0) AS clicks
				FROM placements p JOIN sites s ON s.id = p.site_id
				LEFT JOIN (SELECT placement_id, SUM(requests) AS requests, SUM(filled) AS filled, SUM(thanks) AS thanks FROM requests WHERE day BETWEEN ?1 AND ?2 GROUP BY placement_id) r ON r.placement_id = p.id
				LEFT JOIN (SELECT placement_id, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM totals WHERE day BETWEEN ?1 AND ?2 GROUP BY placement_id) t ON t.placement_id = p.id
				WHERE (r.requests > 0 OR t.served > 0) AND ${of("p.site_id")} ORDER BY s.name, p.name`,
			)
			.bind(from, to),
		// A day starts at most 14 hours before it does in UTC.
		db
			.prepare(
				"SELECT creative_id, ended, ad FROM creative_words WHERE ended >= ?1 AND (?2 = 0 OR creative_id IN (SELECT id FROM creatives WHERE sponsor_id = ?2)) ORDER BY creative_id, ended",
			)
			.bind(Date.parse(`${from}T00:00:00Z`) / 1000 - 14 * 3600, sponsor),
		db
			.prepare(
				`SELECT t.placement_id, CASE WHEN f.tier IN ('affiliate', 'network') THEN f.tier WHEN o.kind = 'house' THEN o.kind WHEN o.kind = 'paid' THEN COALESCE(NULLIF(f.pays, ''), 'cash') WHEN o.trade <> '' OR o.trade_value IS NOT NULL THEN 'trade' ELSE 'free' END AS ran,
					SUM(t.served) AS served, SUM(t.seen) AS seen, SUM(t.clicks) AS clicks, SUM(CASE WHEN ?3 = 0 OR o.sponsor_id = ?3 THEN t.hosted ELSE 0 END) AS hosted
				FROM totals t JOIN flights f ON f.id = t.flight_id JOIN orders o ON o.id = f.order_id
				WHERE t.day BETWEEN ?1 AND ?2 AND ${of("t.site_id")} GROUP BY 1, 2`,
			)
			.bind(from, to, sponsor),
		db.prepare(
			"SELECT p.id, p.position, s.name AS site, p.name AS placement, s.pages FROM placements p JOIN sites s ON s.id = p.site_id ORDER BY s.name, p.name",
		),
		db
			.prepare(
				`SELECT ${MAILED} FROM email_totals WHERE day BETWEEN ?1 AND ?2 AND (?3 = 0 OR flight_id IN (SELECT f.id FROM flights f JOIN orders o ON o.id = f.order_id WHERE o.sponsor_id = ?3))
					AND (?4 = 0 OR flight_id IN (SELECT id FROM flights WHERE order_id = ?4)) AND (?5 = 0 OR placement_id = ?5) AND (?6 = 0 OR creative_id = ?6)
					AND placement_id IN (SELECT id FROM placements WHERE ${of("site_id")})`,
			)
			.bind(from, to, sponsor, order, spot, creative),
	]);
	const [parted, links, aside] = await Promise.all([
		partsOn(db, { from, to }, { sites }),
		tracked(db, { sponsor, sites }, from, to),
		asides(db, from, to, sites),
	]);
	const listing = names.results as { id: number; position: string; site: string; placement: string; pages: string }[];
	const channel = channels(listing);
	const did = ran.results as (Pick<Row, "served" | "seen" | "clicks"> & { placement_id: number; ran: string; hosted: number })[];
	const said = wording(earlier.results as Earlier[]);
	const all = (rows.results as Counted[]).map(({ day, site, placement, sponsor: name, served, seen, clicks, seconds, timed, email, ...ad }) => ({
		day,
		site,
		placement,
		sponsor: name,
		message: said(ad, day),
		served,
		seen,
		clicks,
		seconds,
		timed,
		email: Boolean(email),
	}));
	const [whole] = rows.results as { all_served: number; all_seen: number; all_clicks: number; all_seconds: number; all_timed: number }[];
	return {
		sponsor,
		from,
		to,
		total: {
			...{ served: whole?.all_served ?? 0, seen: whole?.all_seen ?? 0, clicks: whole?.all_clicks ?? 0 },
			...{ seconds: whole?.all_seconds ?? 0, timed: whole?.all_timed ?? 0 },
		},
		mail: (mailed.results as MailDid[])[0],
		rows: all.slice(0, MOST_ROWS),
		more: all.length > MOST_ROWS,
		refused: refused.results as Report["refused"],
		hosted: did.reduce((so, one) => so + (channel(one) === "web" ? one.hosted : 0), 0),
		path: (path.results as (Omit<Path, "did" | "channel"> & { id: number; position: string })[]).map(({ id, position, ...one }) => ({
			channel: channelOf({ position }),
			...one,
			did: Object.fromEntries(did.filter((each) => each.placement_id === id).map(({ ran: kind, served, seen, clicks }) => [kind, { served, seen, clicks }])),
		})),
		pages: [...parted].flatMap(([id, its]) => {
			const at = listing.find((one) => one.id === id);
			const names = new Map(at ? (JSON.parse(at.pages) as Page[]).map((one) => [one.key, one.name]) : []);
			return [...its]
				.map(([key, part]) => ({ site: at?.site ?? "", placement: at?.placement ?? "", page: names.get(key) ?? key, part }))
				.sort((a, b) => b.part.times - a.part.times);
		}),
		links,
		aside,
	};
}

/** A share of a whole, such as 12.5%. */
export const percent = (part: number, whole: number): string => (whole === 0 ? "" : `${Math.round((part / whole) * 1000) / 10}%`);

export function sum(rows: Counts[]): Counts {
	return rows.reduce((so, one) => ({ served: so.served + one.served, seen: so.seen + one.seen, clicks: so.clicks + one.clicks }), {
		served: 0,
		seen: 0,
		clicks: 0,
	});
}

/** One cell. A spreadsheet reads it as text, never as a formula. */
export function cell(value: string | number): string {
	const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The file for one sponsor. What emails did is a table of its own. */
export function csv(name: string, { from, to, rows, total, mail, more, refused, hosted, links }: Report): string {
	// Only a file with a timed showing in it has the column, so the others stay as they were.
	const timed = total.timed > 0;
	const numbers = (one: Pick<Row, "served" | "seen" | "clicks" | "seconds" | "timed">) => [
		...[one.served, one.seen, percent(one.seen, one.served), one.clicks, percent(one.clicks, one.served)],
		...(timed ? [inView(one)] : []),
	];
	const oldest = [...rows].reverse();
	const [pages, emails] = [oldest.filter((one) => !one.email), oldest.filter((one) => one.email)];
	const loaded = (one: { loads: number; clicks: number }) => [one.loads, one.clicks, percent(one.clicks, one.loads)];
	const isMail = emails.length > 0 || mail.loads + mail.clicks + mail.automatic > 0;
	const isWeb = pages.length > 0 || !isMail;
	const lines: (string | number)[][] = [
		["Sponsor", name],
		["Dates", `${from} to ${to}`],
		...(isWeb
			? [
					["How it is counted", timed ? `${NOTE} ${TIME_NOTE}` : NOTE],
					["Left out", leftOut(refused)],
				]
			: []),
		...(isWeb && hosted > 0 ? [["From hosting companies", fromHosts(hosted, total.served)]] : []),
		...(more ? [["Note", `This file holds the latest ${MOST_ROWS} rows. Choose fewer days to get the rest. The total counts them all.`]] : []),
		...(isWeb
			? [
					[],
					["Day", "Website", "Placement", "Message", "Served", "Seen", "Seen rate", "Clicks", "Click rate", ...(timed ? ["Time in view"] : [])],
					...pages.map((one) => [one.day, one.site, one.placement, one.message, ...numbers(one)]),
					["Total", "", "", "", ...numbers(total)],
				]
			: []),
		...(isMail
			? [
					[],
					["In emails", MAIL_NOTE],
					["Day", "From", "Placement", "Message", "Loads", "Clicks", "Click rate"],
					...emails.map((one) => [one.day, one.site, one.placement, one.message, ...loaded({ loads: one.served, clicks: one.clicks })]),
					["Total", "", "", "", ...loaded(mail)],
				]
			: []),
		...(links.length > 0
			? [
					[],
					["Posts and episodes", CLICKS_NOTE],
					["Day", "Kind", "Name", "Address", "Reached", "Clicks (estimate)", "Clicks that look automatic"],
					...[...links]
						.reverse()
						.map((one) => [...[one.day, PLACES[one.kind] ?? one.kind, one.name, one.url, one.reach || ""], ...[one.clicks, one.automatic]]),
				]
			: []),
	];
	// The mark at the start tells Excel that the file is UTF-8.
	return `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** One line of what orders are worth. */
export interface Worth {
	/** Cash, trades, what was given free, or the site's own. */
	what: string;
	orders: number;
	/** In full, and the part that falls in the days. */
	amount: string;
	part: string;
	paid: string;
	/** What was received for trades is worth, in full. */
	received: string;
}

/**
 * What the orders that run in these days are worth: cash, trades, what was
 * given free and the site's own apart, and each currency too. Nothing is added
 * from one to another. Those without an amount have a line that says so, never
 * a 0. One without a last day has no part. A draft or a cancelled order isn't
 * worth anything yet. A paid order that trades or gives away some of its lines
 * is in each of those lines with that part of it.
 */
export function money(all: Lines & { orders: Order[] }, { sponsor, from, to }: Asked): Worth[] {
	const { orders } = all;
	const within = (one: Order) => {
		const pieces = one.ends === "" ? null : pricedLines(one, all);
		return pieces ? earnedBy(pieces, { starts: from, ends: to }) : partOf(one, { starts: from, ends: to });
	};
	type Bit = Pick<Order, "amount" | "trade_value"> & { part: number | null; paid: number };
	const groups = new Map<string, Bit[]>();
	const kinds = Object.keys(BRINGS) as (keyof typeof BRINGS)[];
	for (const one of orders) {
		const days = shared(one, { starts: from, ends: to });
		if ((sponsor !== 0 && one.sponsor_id !== sponsor) || !["authorized", "paused", "completed"].includes(one.status) || days.starts > days.ends) continue;
		// The site's own ads need no price.
		if (one.kind === "house" && one.amount === null) continue;
		const add = (kind: keyof typeof BRINGS, bit: Bit) => {
			// A currency says nothing about an order without any amount.
			const none = bit.amount === null;
			const key = JSON.stringify([kinds.indexOf(kind), Number(none), none && bit.trade_value === null ? "" : one.currency]);
			groups.set(key, [...(groups.get(key) ?? []), bit]);
		};
		add(bringing(one), { amount: one.amount, trade_value: one.kind === "comp" ? one.trade_value : null, part: within(one), paid: owing(one, to).paid });
		for (const { pays, amount, pieces } of asideOf(one, all))
			add(pays, {
				...{ amount, trade_value: pays === "trade" ? one.trade_value : null, paid: 0 },
				part: one.ends === "" ? null : earnedBy(pieces, { starts: from, ends: to }),
			});
	}
	return [...groups]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([key, some]): Worth => {
			const [at, none, currency] = JSON.parse(key) as [number, number, string];
			const kind = kinds[at];
			const add = (of: (one: Bit) => number | null) =>
				`${fromUnits(
					some.reduce((so, one) => so + (of(one) ?? 0), 0),
					currency,
				)} ${currency}`;
			const unsaid = kind === "cash" ? "No price" : "No value stated";
			const valued = some.filter((one) => one.trade_value !== null).length;
			return {
				what: BRINGS[kind],
				orders: some.length,
				amount: none ? unsaid : add((one) => one.amount),
				part: none ? unsaid : add((one) => one.part),
				paid: kind === "cash" && !none ? add((one) => one.paid) : "",
				received:
					kind !== "trade"
						? ""
						: valued === 0
							? "No value stated"
							: `${add((one) => one.trade_value)}${valued < some.length ? `, and ${some.length - valued} without a value` : ""}`,
			};
		});
}

/** The trades that run in these days, with what was received for each. Of a paid order, only the lines that are traded. */
export const trades = (all: Lines & { orders: Order[] }, { sponsor, from, to }: Asked): (Pick<Order, "amount"> & { order: Order })[] =>
	all.orders.flatMap((order) => {
		const days = shared(order, { starts: from, ends: to });
		if ((sponsor !== 0 && order.sponsor_id !== sponsor) || !["authorized", "paused", "completed"].includes(order.status) || days.starts > days.ends) return [];
		if (bringing(order) === "trade") return [{ order, amount: order.amount }];
		return asideOf(order, all).flatMap(({ pays, amount }) => (pays === "trade" ? [{ order, amount }] : []));
	});

/** What an order's flat price came to so far on one channel, in its currency's smallest unit. Null where there is nothing to divide by. */
export interface Rate {
	/** For a thousand times served, or a thousand loads in an email. */
	served: number | null;
	seen: number | null;
	click: number | null;
}
export interface Rates {
	/** The price of the days that are over, today included. */
	earned: number;
	day: number;
	/** What that comes to on each channel it is on. */
	on: Partial<Record<ChannelKey, Rate>>;
	/** Whether it is on several, with one price for everything. Then nobody can say what part of it is for which, and there is no rate. */
	mixed: boolean;
}

/**
 * The effective rates of a paid or bartered order: for a thousand times served,
 * for a thousand seen, and for a click. Its price is spread evenly over its days,
 * so one that is still running isn't judged by days to come. Where its lines
 * have prices, only its flights' count, because only they are counted here.
 * A flight of a paid order that is traded or free has no part in it. A web page
 * and an email never share a rate. Null without a price or a last day, or before it starts.
 */
export function rates(order: Order, today: string, all: Lines & { placements: Pick<Placement, "id" | "position">[] }): Rates | null {
	const its = all.flights.filter((one) => one.order_id === order.id);
	const bought = its.filter((one) => isPaid(order, one));
	if (
		(its.length > 0 && bought.length === 0) ||
		order.amount === null ||
		order.kind === "house" ||
		!["authorized", "paused", "completed"].includes(order.status) ||
		order.ends === "" ||
		order.starts > today
	)
		return null;
	const last = order.ends < today ? order.ends : today;
	const days = (to: string) => Math.round((Date.parse(to) - Date.parse(order.starts)) / 86400000) + 1;
	const flights = pricedLines(order, all)?.filter((one) => one.flight !== 0);
	if (flights?.length === 0) return null;
	const day = (flights ? sumOf(flights) : order.amount) / days(order.ends);
	const until = { starts: order.starts, ends: last };
	const earned = flights ? earnedBy(flights, until) : day * days(last);
	const channel = channels(all.placements);
	const counts = byChannel(bought, channel);
	const used = bought.length > 0 ? [...new Set(bought.map(channel))].sort().reverse() : usedOf(counts);
	const mixed = used.length > 1 && !flights;
	const rate = (key: ChannelKey): Rate => {
		const part =
			used.length > 1 && flights
				? earnedBy(
						flights.filter((one) => channel({ placement_id: one.placement }) === key),
						until,
					)
				: earned;
		const each = (count: number, by = 1) => (count > 0 ? Math.round((part / count) * by) : null);
		return { served: each(counts[key].served, 1000), seen: each(counts[key].seen, 1000), click: each(counts[key].clicks) };
	};
	return { earned: Math.round(earned), day: Math.round(day), on: mixed ? {} : Object.fromEntries(used.map((key) => [key, rate(key)])), mixed };
}

/** What the pictures and links of ads in emails did (mail.ts). */
export interface MailDid {
	loads: number;
	/** Loads by a mail program that fetches pictures whether or not an email is read. */
	ahead: number;
	/** Loads without a reader's code. */
	unnamed: number;
	clicks: number;
	/** Clicks of bots, link checkers and hosting networks, which aren't among the clicks. */
	automatic: number;
}

const MAILED = (["loads", "ahead", "unnamed", "clicks", "automatic"] as const).map((name) => `COALESCE(SUM(${name}), 0) AS ${name}`).join(", ");

/** That, for an order, a flight or a placement. */
export const mailDid = (db: D1Database, of: "order" | "flight" | "placement", id: number): D1PreparedStatement =>
	db
		.prepare(
			`SELECT ${MAILED} FROM email_totals
			WHERE ${of === "order" ? "flight_id IN (SELECT id FROM flights WHERE order_id = ?)" : of === "flight" ? "flight_id = ?" : "placement_id = ?"}`,
		)
		.bind(id);

/** That in words, for whoever works here. Nothing where no email asked for anything. */
export function sayMail(did: MailDid | undefined): string {
	if (!did || did.loads + did.clicks + did.automatic === 0) return "";
	const many = (count: number) => count.toLocaleString("en-US");
	return [
		`In emails, its picture was loaded ${many(did.loads)} times and its link opened ${many(did.clicks)} times.`,
		"A load is not a reader, so nothing in an email counts as seen.",
		did.ahead > 0 ? `About ${many(did.ahead)} loads came from a mail program that fetches pictures whether or not an email is read, such as Apple Mail.` : "",
		did.unnamed > 0 ? `${many(did.unnamed)} came without a reader’s code, so those readers all got the same ad.` : "",
		did.automatic > 0 ? `${many(did.automatic)} more clicks looked automatic, and aren’t among the clicks.` : "",
	]
		.filter(Boolean)
		.join(" ");
}
