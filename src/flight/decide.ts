/**
 * Decide: what each placement on a page shows. Every decision reads the
 * records themselves in one round trip, with no cached copy, so a paused
 * booking stops being chosen as soon as the pause is saved. The answer holds
 * only the winner.
 */

import { adsOf, EACH_AD } from "./ads.ts";
import { ANYONE, lets, type Reader, readSaid, type Said, UNKNOWN } from "./consent.ts";
import { type Ad, creativeProblems, type Fields, isSized, OWN, served, slotSize } from "./creative.ts";
import {
	adOf,
	type Candidate,
	type Delivery,
	draw,
	explain,
	type Fills,
	inOrder,
	outBy,
	pick,
	spentBy,
	stepsOf,
	THANKS,
	THANKS_ID,
	thanks,
	withAd,
} from "./engine.ts";
import { deadProblems } from "./found.ts";
import { DRAWN, minuteOf, openSince } from "./drawn.ts";
import { codeOf, isCode, keyOf, prover } from "./key.ts";
import { namedOn, type Thanked, thanked } from "./named.ts";
import { kindFits } from "./orders.ts";
import { AIMS, type Aims, DEVICES, type Neighbor, opens, parts, readKeys, rulesOf, SOURCES, type Visit, WEEK } from "./pages.ts";
import { LANGUAGE } from "./languages.ts";
import type { Place } from "./regions.ts";
import { isAimed, labelOf, type Marked, noticeProblems } from "./political.ts";
import { ready } from "./schema.ts";
import { TOTAL } from "./sums.ts";
import { sampled } from "./traffic.ts";
import { tracedAll } from "./goals.ts";
import { isHost } from "./networks.ts";
import { barred, readRules, RULES_OF, type Sender } from "./rules.ts";
import { allows, KEY, offerProblems, type Site, type SiteRow, toSite } from "./sites.ts";
import { overOn, versionOn } from "./days.ts";
import { speaking } from "./speaking.ts";
import { ASKED_EXACT, counts, REFUSED_EXACT, steps } from "./tally.ts";
import { addDays, dayIn, isTimeZone, leftThisHour, leftToday, weekHourIn } from "./time.ts";
import { issue, LIFE, type Showing } from "./tokens.ts";
import { campaignOf, linked } from "./utm.ts";
import { HOUSE_ONLY, isEmail, mailProblems, takesHouseOnly } from "./positions.ts";

export const MOST_PLACEMENTS = 20;
const MOST_SHOWN = 60;
const MOST_SIZES = 40;
const ASK_AGAIN = 300;
/** The most sponsors one reader's browser can ask not to see. */
export const MOST_HIDDEN = 30;
/** In SQL: how many times over a question for an ad counts, once a placement had very many on a day. */
const ASKED_STEPS = steps("requests", ASKED_EXACT);

interface Question {
	site: string;
	/** Each with the keys of the page it is on, or its own when it has some, and the sizes it has room for. */
	placements: { id: string; token: string; keys: string[]; sizes: string[] }[];
	device: string;
	/** The page's language, how the reader came and whether they ask for less data: only what a flight of the site is for. */
	about: Pick<Visit, "language" | "source" | "less">;
	shown: string[];
	/** Whom the reader lets in, as the website's own consent tool says. */
	said: Said;
	/** The sponsors the reader hid, by the names their browser was given for them. */
	hidden: string[];
	/** Whether the browser says that a program runs it. */
	automated: boolean;
}

/** What the script draws as a thank-you. It names no ad of anyone's, so nothing about it is counted. */
type Thanks = { keep: false; token: string; format: typeof THANKS; fields: Thanked };
/** `sponsor` is the winner's name for the reader's browser, where the site lets readers hide a sponsor. */
type Answer = { keep: boolean } | { keep: false; token: string; format: string; fields: Fields; sponsor?: string } | Thanks;

export interface Decision {
	ok: true;
	count: true;
	again: number;
	placements: Answer[];
}

/** What the script asked, or null when it can't be read. Pure. */
export function read(body: unknown): Question | null {
	if (typeof body !== "object" || body === null) return null;
	const { v, site, keys, device, placements, shown = [], hidden, consent, visit, automated } = body as Record<string, unknown>;
	if (v !== 1 || typeof site !== "string" || !KEY.test(site)) return null;
	if (!Array.isArray(placements) || placements.length === 0 || placements.length > MOST_PLACEMENTS || !Array.isArray(shown)) return null;

	const page = readKeys(keys);
	const asked: Question["placements"] = [];
	for (const one of placements as unknown[]) {
		if (typeof one !== "object" || one === null) return null;
		const { id, token = "", keys: own, sizes = [] } = one as Record<string, unknown>;
		if (typeof id !== "string" || !KEY.test(id) || typeof token !== "string" || !Array.isArray(sizes)) return null;
		asked.push({
			id,
			token,
			keys: own === undefined ? page : readKeys(own),
			sizes: sizes.slice(0, MOST_SIZES).filter((size): size is string => typeof size === "string"),
		});
	}
	return {
		site,
		placements: asked,
		device: typeof device === "string" && Object.hasOwn(DEVICES, device) ? device : "",
		about: readAbout(visit),
		shown: shown.filter((token): token is string => typeof token === "string").slice(0, MOST_SHOWN),
		said: readSaid(consent),
		hidden: Array.isArray(hidden) ? hidden.slice(0, MOST_HIDDEN).filter(isCode) : [],
		automated: automated === true,
	};
}

function readAbout(sent: unknown): Question["about"] {
	const { language, source, less } = (typeof sent === "object" && sent !== null ? sent : {}) as Record<string, unknown>;
	return {
		language: typeof language === "string" && LANGUAGE.test(language) ? language : "",
		source: typeof source === "string" && Object.hasOwn(SOURCES, source) ? source : "",
		less: less === true,
	};
}

/** The label of a political ad, in the language of its site. */
export const marked = (political: string, aimed: boolean, site: { language: string }) => {
	const its = JSON.parse(political) as Political;
	return speaking(site, () => labelOf(its, its.sponsor, aimed));
};

interface FlightRow extends Ad, Delivery, Aims {
	id: number;
	order: number;
	sponsor: number;
	whole: number;
	campaign: string;
	tags: number;
	placement: number;
	placement_key: string;
	/** Its first ad, which is the one in this row. */
	creative: number;
	turns: number;
	more: string;
	/** Its other ads, as JSON, when it has some. */
	others: string | null;
	formats: string;
	position: string;
	sizes: string;
	tier: string;
	kind: string;
	voice: number;
	share: number;
	starts: string;
	ends: string;
	/** What a reader has to allow for its ad, and whether the placement's tag and the site's ads wait for that. */
	needs: string;
	consent: number;
	holds: number;
	/** Of a political ad only (POLITICAL). */
	political: string | null;
}

/** What an ad is, by its columns. */
const AD = [
	"format",
	"sponsored",
	"title",
	"desc",
	"ctatext",
	"url",
	"img",
	"img_width",
	"img_height",
	"alt",
	"icon",
	"code",
	"size",
	"tags",
	"needs",
	"found",
];
/** Some columns as JSON. D1 takes 32 values in one function, so they come in two parts. */
const asJson = (table: string, ...parts: string[][]): string =>
	`json_patch(${parts.map((names) => `json_object(${names.map((name) => `'${name}', ${table}.${name}`).join(", ")})`).join(", ")})`;

/** What of an order its political ad's label is made of, as JSON, and nothing for any other order. */
export const POLITICAL = `CASE WHEN o.political = 1 THEN json_object('political', 1, 'notice', o.notice, 'notice_key', o.notice_key, 'kind', o.kind,
	'amount', o.amount, 'trade_value', o.trade_value, 'sponsor', (SELECT name FROM sponsors WHERE id = o.sponsor_id)) END`;
export type Political = Marked & { notice_key: string; sponsor: string };

/**
 * The flights in some placements whose order lets them run. A flight runs
 * only on days inside both its own dates and its order's, and only when its
 * order and its ads belong to the same sponsor. standing() in store.ts
 * says the same in words: change both. The first value is a minute, from which
 * on what was decided can still be served, and the second a day. A flight that ended before it isn't read, so old ones cost nothing. One
 * without a last day whose order ended before it costs two rows, its own and its order's. Neither are other ads looked for where a flight has none.
 *
 * CROSS JOIN is SQLite's way to keep the tables in this order, whatever it knows of their sizes: the order
 * has to be asked before the ad. Each half of the OR has the placement in it, so that both use flights_running.
 */
const PAGES = (count: number): string =>
	`p.site_id = (SELECT id FROM sites WHERE key = ?3) AND p.key IN (${Array.from({ length: count }, (_, at) => `?${at + 4}`).join(", ")})`;
const FLIGHTS = (which: string) => `
	SELECT f.id, o.id AS "order", o.sponsor_id AS sponsor, o.whole, o.campaign, ${POLITICAL} AS political, c.tags, c.needs, p.id AS placement, p.consent, (SELECT holds FROM sites WHERE id = p.site_id) AS holds, p.key AS placement_key, p.position, p.formats, p.sizes, f.tier, o.kind, f.voice, f.share, ${AIMS.map((name) => `f.${name}`).join(", ")}, f.goal,
		CASE WHEN f.goal > 0 THEN ${TOTAL("served", "= f.id")} ELSE 0 END AS served,
		CASE WHEN f.goal > 0 THEN (SELECT COALESCE(MAX(day), '') FROM totals WHERE flight_id = f.id) ELSE '' END AS last_day,
		CASE WHEN f.goal > 0 THEN (SELECT COALESCE(SUM(served), 0) FROM totals WHERE flight_id = f.id AND day = (SELECT MAX(day) FROM totals WHERE flight_id = f.id)) ELSE 0 END AS last_served,
		CASE WHEN f.goal > 0 THEN ${DRAWN("f.id", "?1")} ELSE 0 END AS drawn,
		MAX(f.starts, o.starts) AS starts,
		CASE WHEN f.ends = '' THEN o.ends WHEN o.ends = '' THEN f.ends ELSE MIN(f.ends, o.ends) END AS ends,
		f.turns, f.more, c.id AS creative, c.format, c.sponsored, c.title, c.desc, c.ctatext, c.url, c.img, c.img_width, c.img_height, c.alt, c.icon, c.code, c.size, c.found, ${OWN.map((name) => `c.${name}`).join(", ")},
		CASE WHEN f.more <> '' THEN (SELECT json_group_array(json_patch(${asJson("n", AD, [...OWN])}, json_object('creative', n.id))) FROM creatives n
			WHERE n.sponsor_id = o.sponsor_id AND n.id IN (SELECT CAST(value AS INTEGER) FROM ${EACH_AD("f")} WHERE key > 0)) END AS others
	FROM placements p
	CROSS JOIN flights f ON f.enabled = 1 AND ((f.placement_id = p.id AND f.ends = '') OR (f.placement_id = p.id AND f.ends >= ?2))
	CROSS JOIN orders o ON o.id = f.order_id AND o.status = 'authorized' AND (o.ends = '' OR o.ends >= ?2)
	CROSS JOIN creatives c ON c.id = f.creative_id AND c.sponsor_id = o.sponsor_id
	WHERE p.enabled = 1 AND ${which}
	ORDER BY f.id`;

/** One ad of a flight, as the rules see it. */
function contender(row: FlightRow, turns: number, today: string, site: Site, reader: Reader) {
	const size = slotSize(row, parts(row.sizes));
	const tag = row.tier === "network";
	// A placement's own tag waits as the placement says, also when its code names nobody. Any other ad waits as the site says.
	const needs = tag && row.needs === "" && row.format === "html" ? UNKNOWN : row.needs;
	return {
		row,
		creative: row.creative,
		turns,
		size,
		held: (tag ? row.consent : row.holds) === 1 && !lets(needs, reader),
		problems: [
			...creativeProblems(row),
			...overOn(row, today),
			...(parts(row.formats).includes(row.format) ? [] : ["Its placement doesn’t take its format."]),
			...(!isSized(row) || size !== "" ? [] : ["Its placement doesn’t take its size."]),
			...offerProblems(row.url, row.tier, site),
			...deadProblems(row, site),
		],
	};
}

/** What each sponsor with a category sells. It reads an index that has only those, so it costs nothing where there are none. */
export const CATEGORIES = "SELECT id, categories FROM sponsors WHERE categories <> ''";
type Sells = Map<number, string[]>;
const sellsOf = (rows: unknown[]): Sells => new Map((rows as { id: number; categories: string }[]).map((one) => [one.id, parts(one.categories)]));
/** Whoever is thanked is on the page as anyone is. And an order with the whole page was drawn before the thank-you, or it would get a second try beside one that names only its own sponsor. */
const thankedOnes = (sponsors: number[], sells: Sells): Neighbor[] => [NOBODY, ...sponsors].map((one) => neighbor(one, 0, sells));
/** A neighbor who is no sponsor. */
const NOBODY = 0;

const neighbor = (sponsor: number, whole: number, sells: Sells): Neighbor => ({ sponsor, categories: sells.get(sponsor) ?? [], whole: whole === 1 });

/** The flights as the rules see them on a day. */
function candidates(rows: FlightRow[], today: string, sells: Sells, site: Site, reader: Reader) {
	return rows.map((flight) => {
		const others = flight.others === null ? [] : (JSON.parse(flight.others) as Partial<FlightRow>[]);
		const its = [flight, ...others.map((ad) => ({ ...flight, ...ad }))];
		return {
			...flight,
			owner: neighbor(flight.sponsor, flight.whole, sells),
			ads: adsOf({ ...flight, creative_id: flight.creative }).flatMap(({ creative, turns }) => {
				const row = its.find((ad) => ad.creative === creative);
				return row ? [contender(row, turns, today, site, reader)] : [];
			}),
			rules: rulesOf(flight),
			spent: spentBy(flight, flight.ends, today, flight.weekdays),
			problems: [
				...(kindFits(flight.tier, flight.kind) ? [] : ["Its order is the wrong kind for its tier."]),
				...(flight.political === null ? [] : noticeProblems(JSON.parse(flight.political) as Political)),
				...(takesHouseOnly(flight.position) && flight.tier !== "house" ? [HOUSE_ONLY] : []),
				...(isEmail(flight.position) ? mailProblems(flight.political !== null, flight.tier) : []),
			],
		};
	});
}

/** The flights that one placement's request is matched against, with the ended ones, to say so. */
export async function booked(db: D1Database, site: Site, placement: string, today: string, now: number, reader = ANYONE) {
	const [flights, sponsors] = await db.batch([db.prepare(FLIGHTS(PAGES(1))).bind(openSince(now), "", site.key, placement), db.prepare(CATEGORIES)]);
	return candidates(flights.results as FlightRow[], today, sellsOf(sponsors.results), site, reader);
}

/**
 * In SQL: something of the placement in an email that an address names, by the keys of its site and its own.
 * The key is the email's own. That of the website it is sold with works too, because emails that were sent before it had
 * its own still ask with that (repairs.ts).
 */
const MAILED = (what: "id" | "site_id", site: string, placement: string): string => `(SELECT m.${what} FROM placements m JOIN sites n ON n.id = m.site_id
	WHERE m.position = 'email' AND m.key = ${placement} AND (n.key = ${site} OR n.sold_with = (SELECT id FROM sites WHERE key = ${site})) ORDER BY n.key <> ${site}, m.id LIMIT 1)`;

/** A placement in an email, as its row. */
export interface MailPlacement extends Fills {
	id: number;
	key: string;
	sizes: string;
}

/**
 * A placement in an email with its site and the flights booked in it, by the
 * rules of any other request, or null when there is none to answer for
 * (mail.ts). Nobody can be asked anything in an email, so the reader is anyone.
 * What a started Worker counted and hasn't written yet counts toward a goal.
 */
export async function mailable(db: D1Database, site: string, placement: string, now: number, unwritten: Map<number, number>) {
	await ready(db);
	const ITS = MAILED("site_id", "?1", "?2");
	const [sites, placements, flights, sponsors] = await db.batch([
		db
			.prepare(`SELECT s.*, h.domains AS beside, h.goals AS aims FROM sites s LEFT JOIN sites h ON h.id = s.sold_with WHERE s.id = ${ITS}`)
			.bind(site, placement),
		db
			.prepare(
				`SELECT id, key, sizes, fill_1, fill_2, fill_3, id = ${MAILED("id", "?1", "?2")} AS asked FROM placements WHERE enabled = 1 AND position = 'email' AND site_id = ${ITS} ORDER BY id`,
			)
			.bind(site, placement),
		db
			.prepare(FLIGHTS(`p.position = 'email' AND p.site_id = ${MAILED("site_id", "?3", "?4")}`))
			.bind(openSince(now), dayIn(now - 86400, "UTC"), site, placement),
		db.prepare(CATEGORIES),
	]);
	const row = (sites.results as (SiteRow & { beside: string | null; aims: string | null })[])[0];
	const spots = placements.results as unknown as (MailPlacement & { asked: number })[];
	const spot = spots.find((one) => one.asked === 1);
	if (!row || !spot) return null;
	const { beside, aims, ...own } = row;
	const its = toSite(own);
	if (!its.enabled) return null;
	// A click with no ad behind it, and a house ad's, go to the website it is sold with.
	if (beside !== null && its.domains.length === 0) its.domains = JSON.parse(beside) as string[];
	if (aims !== null) its.goals = aims;
	const today = dayIn(now, its.time_zone);
	const rows = (flights.results as unknown as FlightRow[]).map((one) => ({ ...one, drawn: unwritten.get(one.id) ?? 0 }));
	const booked = candidates(rows, today, sellsOf(sponsors.results), its, ANYONE);
	const inside = (one: MailPlacement) => booked.filter((flight) => flight.placement === one.id);
	return {
		site: its,
		placement: spot as MailPlacement,
		today,
		flights: inside(spot),
		/** Every placement of the email, this one too, because what one gives a reader keeps others out of the next (letter.ts). */
		letter: spots.map((one) => ({ placement: one as MailPlacement, flights: inside(one) })),
	};
}
export type Mailable = NonNullable<Awaited<ReturnType<typeof mailable>>>;

/** The most values D1 takes in one statement. */
const MOST_VALUES = 100;

/** Add rows to a table's totals, in as many statements as D1 needs and all of them or none. */
function insertAll(db: D1Database, into: string, rows: (string | number)[][], change: string): Promise<D1Result[]> {
	const many = Math.floor(MOST_VALUES / rows[0].length);
	const some = Array.from({ length: Math.ceil(rows.length / many) }, (_, at) => rows.slice(at * many, (at + 1) * many));
	return db.batch(
		some.map((part) =>
			db
				.prepare(`INSERT INTO ${into} VALUES ${part.map((row) => `(${row.map(() => "?").join(", ")})`).join(", ")} ON CONFLICT DO UPDATE SET ${change}`)
				.bind(...part.flat()),
		),
	);
}

/** Work that may finish after the answer is sent. */
export type Later = (work: Promise<unknown>) => void;

/** Where in its country a request comes from. */
export type Near = Pick<Place, "region" | "city"> & { zone?: string };

/** Decide every placement asked about, or null when the question or the asker isn't good. */
export async function decide(
	db: D1Database,
	body: unknown,
	origin: string | null,
	now: number,
	later: Later = () => {},
	random = draw,
	/** A known bot is answered as anyone is, and its requests aren't counted. */
	known = false,
	/** Where the request comes from, as Cloudflare says. It is used here and kept nowhere. */
	country = "",
	/** Whether the browser sends Global Privacy Control. It is kept nowhere either. */
	gpc = false,
	/** The region and city it comes from, and the clock there, as Cloudflare says. They are used here and kept nowhere. */
	near: Near = {},
	/** What else the request says of who asks, for the rules about whose views count (rules.ts). It is kept nowhere either. */
	from: Pick<Sender, "network" | "address" | "agent"> = {},
): Promise<Decision | null> {
	const asked = read(body);
	if (!asked) return null;
	await ready(db);

	// What the page shows is proven by its tokens: a made-up one is ignored.
	const proves = prover(db);
	const there = (await Promise.all(asked.shown.map(proves))).filter((one): one is Showing => one !== null);
	const shown = there.map((one) => one.creative);
	const names = [...new Set(asked.placements.map((one) => one.id))];
	const found = await db.batch([
		db.prepare(`SELECT s.*, ${RULES_OF} FROM sites s WHERE s.key = ?`).bind(asked.site),
		// The site's time zone isn't known yet. Yesterday in UTC is never later than today anywhere.
		db.prepare(FLIGHTS(PAGES(names.length))).bind(openSince(now), dayIn(now - 86400, "UTC"), asked.site, ...names),
		db
			.prepare(
				// A placement in an email is never a page's to ask about (mail.ts).
				`SELECT id, key, fill_1, fill_2, fill_3, thanks FROM placements WHERE enabled = 1 AND position <> 'email' AND site_id = (SELECT id FROM sites WHERE key = ?) AND key IN (${names.map(() => "?").join(", ")})`,
			)
			.bind(asked.site, ...names),
		// Only a page with more than one ad can show competitors.
		...(asked.placements.length + there.length > 1 ? [db.prepare(CATEGORIES)] : []),
		...(there.length > 0
			? [
					db
						.prepare(
							"SELECT DISTINCT o.sponsor_id AS id, o.whole FROM flights f JOIN orders o ON o.id = f.order_id WHERE f.id IN (SELECT value FROM json_each(?))",
						)
						.bind(JSON.stringify(there.map((one) => one.flight))),
				]
			: []),
	]);
	const [sites, flights, placements, sponsors, owners] = found;
	const row = (sites.results as (SiteRow & { rules: string | null })[])[0];
	const site = row && toSite(row);
	if (!site?.enabled || !allows(site, origin)) return null;
	const kept = known ? null : barred(readRules(row.rules), { ...from, country, automated: asked.automated }, isHost);
	if (kept?.ads === false) return { ok: true, count: true, again: ASK_AGAIN, placements: asked.placements.map(() => ({ keep: false })) };
	/** Whoever's views don't count isn't in the requests either. */
	const bot = known || kept !== null;

	const today = dayIn(now, site.time_zone);
	const hour = weekHourIn(now, site.time_zone);
	const sells = sellsOf(sponsors?.results ?? []);
	const rows = candidates(flights.results as FlightRow[], today, sells, site, { said: asked.said, gpc, country });
	const beside = ((owners?.results ?? []) as { id: number; whole: number }[]).map((one) => neighbor(one.id, one.whole, sells));
	// Its token doesn't say whom it names, so it counts as naming everyone it could.
	if (there.some((one) => one.flight === THANKS_ID))
		beside.push(
			...thankedOnes(
				(await namedOn(db, site.id, today, true)).map((one) => one.id),
				sells,
			),
		);
	const spots = new Map((placements.results as ({ id: number; key: string; thanks: string } & Fills)[]).map((one) => [one.key, one]));
	const stepsIn = (key: string) => {
		const spot = spots.get(key);
		return spot ? stepsOf(spot) : [];
	};
	const inPlacement = (key: string) => rows.filter((flight) => flight.placement_key === key && !isEmail(flight.position));
	// Only a site that lets readers ask about an ad gives sponsors a name for their browsers, and hears which ones a reader hid.
	const codes = new Map<number, string | null>();
	if (site.why) for (const sponsor of new Set(rows.map((flight) => flight.sponsor))) codes.set(sponsor, await codeOf(db, sponsor));
	const hidden = asked.hidden.length === 0 ? [] : [...codes].filter(([, code]) => code !== null && asked.hidden.includes(code)).map(([sponsor]) => sponsor);
	const unseen = new Map<number, number>();
	const local = near.zone && isTimeZone(near.zone) ? weekHourIn(now, near.zone) : undefined;
	const about = { ...asked.about, device: asked.device, country, region: near.region, city: near.city, hour, local, beside, hidden };
	const visit = (one: Question["placements"][number]): Visit => ({ ...about, keys: one.keys, sizes: one.sizes });
	let again = ASK_AGAIN;
	// A message whose last day is today, or whose hours end, is asked about again as they do.
	const until = (flight: Candidate, row?: FlightRow) => {
		const { times } = flight.rules;
		const [clock, zone] = times?.clock === "reader" ? [local ?? 0, near.zone ?? ""] : [hour, site.time_zone];
		if (times && !opens(times, (clock + 1) % WEEK)) again = Math.min(again, leftThisHour(now, zone) + 1);
		// What an ad says from tomorrow on is another answer.
		if (flight.ends === today || (row && versionOn(row, today) !== versionOn(row, addDays(today, 1))))
			again = Math.min(again, leftToday(now, site.time_zone) + 1);
	};

	const answers: Answer[] = [];
	/** The flights with a goal that something was decided for, once for each time. */
	const drawn: number[] = [];

	const thanking: { index: number; fits: boolean }[] = [];
	// What stays comes first, so the rest is chosen around it.
	for (const [index, one] of asked.placements.entries()) {
		const showing = one.token === "" ? null : await proves(one.token);
		const spot = spots.get(one.id);
		// A thank-you stays while nothing that was sold, and no step before it, has the placement.
		if (showing?.flight === THANKS_ID) {
			thanking.push({ index, fits: showing.placement === spot?.id && now - showing.issued <= LIFE });
			continue;
		}
		const flight = showing && inPlacement(one.id).find((each) => each.id === showing.flight && each.placement === showing.placement);
		const ad = flight?.ads.find((each) => each.creative === showing?.creative);
		const out = flight && ad && outBy(withAd(flight, ad), today, visit(one));
		// Past today's part of its goal, one already drawn stays. After a day nothing it does counts any more, so a page left open that long gets a new one.
		const same = ad && showing && versionOn(ad.row, dayIn(showing.issued, site.time_zone)) === versionOn(ad.row, today);
		if (flight && ad && same && now - showing.issued <= LIFE && (!out || out === "pace") && !hidden.includes(flight.sponsor)) {
			answers[index] = { keep: true };
			shown.push(ad.creative);
			beside.push(flight.owner);
			until(flight, ad.row);
		}
	}

	// Whom it names isn't known here, so nothing is chosen around one: it stays only where all the others do.
	const thankful =
		thanking.length + answers.filter(Boolean).length === asked.placements.length &&
		thanking.every(({ index, fits }) => {
			const one = asked.placements[index];
			return fits && explain([...inPlacement(one.id), thanks()], today, visit(one), shown, stepsIn(one.id)).chances.has(THANKS_ID);
		});
	if (thankful) for (const { index } of thanking) answers[index] = { keep: true };

	const left = [...asked.placements.keys()].filter((index) => !answers[index]);
	const order =
		sells.size > 0 || rows.some((flight) => flight.whole === 1)
			? inOrder(
					left.map((index) => ({ flights: inPlacement(asked.placements[index].id), visit: visit(asked.placements[index]) })),
					today,
				).map((at) => left[at])
			: left;
	for (const index of order) {
		const one = asked.placements[index];
		const here = inPlacement(one.id);
		// The audit of a booking says how often it could have shown and the reader didn't want it.
		if (hidden.length > 0)
			for (const flight of here)
				if (flight.ads.some((ad) => outBy(withAd(flight, ad), today, visit(one)) === "hidden")) unseen.set(flight.id, (unseen.get(flight.id) ?? 0) + 1);
		const steps = stepsIn(one.id);
		const chances = (all: Candidate[]) => explain(all, today, visit(one), shown, steps).chances;
		let chosen = pick(chances(steps.includes(THANKS) ? [...here, thanks()] : here), random);
		if (chosen === THANKS_ID) {
			const spot = spots.get(one.id);
			const made = spot && (await thanked(db, site.id, today, spot.thanks, { beside, sells, hidden: asked.hidden }, random));
			if (made) {
				beside.push(...thankedOnes(made.ids, sells));
				const token = await issue({ site: site.id, placement: spot.id, flight: THANKS_ID, creative: 0, issued: now }, await keyOf(db));
				answers[index] = { keep: false, token, format: THANKS, fields: made.says };
				continue;
			}
			// Nobody to thank today, so the next step has it.
			chosen = pick(chances(here), random);
		}
		const winner = here.find((flight) => flight.id === chosen);
		if (!winner) {
			answers[index] = { keep: false };
			continue;
		}
		const creative = adOf(winner, visit(one), shown, random);
		const { row, size } = winner.ads.find((ad) => ad.creative === creative) ?? winner.ads[0];
		shown.push(creative);
		beside.push(winner.owner);
		if (winner.goal > 0) drawn.push(winner.id);
		until(winner, row);
		const fields = linked(served(row, size, { day: today, left: leftToday(now, site.time_zone) }), row.tags ? site.utm : "", {
			site: site.key,
			placement: one.id,
			order: campaignOf({ id: winner.order, campaign: winner.campaign }),
		});
		answers[index] = {
			keep: false,
			token: await issue({ site: site.id, placement: winner.placement, flight: winner.id, creative, issued: now }, await keyOf(db)),
			format: row.format,
			...(codes.get(winner.sponsor) && { sponsor: codes.get(winner.sponsor) as string }),
			fields: {
				// The page behind an ad of the site's own can say what came of it.
				...(winner.tier === "house" ? tracedAll(fields, site, winner.id, creative) : fields),
				...(winner.political !== null && (await marked(winner.political, isAimed(winner), site))),
			},
		};
	}

	// What stays wasn't a new request.
	const requests = [...spots.values()].flatMap(({ id, key }) => {
		const fresh = answers.filter((one, index) => asked.placements[index].id === key && !one.keep);
		return fresh.length > 0
			? [
					[
						today,
						id,
						fresh.length,
						fresh.filter((one) => "token" in one && one.format !== THANKS).length,
						fresh.filter((one) => "token" in one && one.format === THANKS).length,
						0,
						0,
					],
				]
			: [];
	});
	if (requests.length > 0 && !bot) {
		// What this question cost, for usage.ts: one row says it for all of them.
		requests[0].splice(
			-2,
			2,
			1,
			found.reduce((so, one) => so + (one.meta.rows_read ?? 0), 0),
		);
		const listed = new Set(site.pages.map((page) => page.key));
		const pages = (id: number) =>
			answers.flatMap((one, index) => (spots.get(asked.placements[index].id)?.id === id && !one.keep ? [asked.placements[index].keys] : []));
		const some = requests.some(([, id]) => pages(id as number).some((keys) => keys.some((key) => listed.has(key))));
		later(
			insertAll(
				db,
				"requests (day, placement_id, requests, filled, thanks, trips, looked)",
				requests,
				// Past a number only one in so many is written, and counts for so many: Cloudflare's spending limit doesn't cover its databases, and a stranger can ask.
				`${["requests", "filled", "thanks", "trips", "looked"].map((name) => `${name} = ${name} + excluded.${name} * ${ASKED_STEPS}`).join(", ")} WHERE ${counts("requests", ASKED_EXACT)}${some ? ` RETURNING placement_id, requests, ${ASKED_STEPS} AS each` : ""}`,
			).then(async (done) => {
				// What wasn't written isn't among these, and its pages are counted with the next one that is.
				const tallied = done.flatMap((one) => one.results as { placement_id: number; requests: number; each: number }[]);
				const rows = some
					? sampled(
							tallied.map((one) => ({ placement: one.placement_id, so: one.requests, each: one.each, pages: pages(one.placement_id) })),
							listed,
							random,
						)
					: [];
				if (rows.length === 0) return done;
				const added = rows.map(([placement, page, times]) => [placement, page, today, times]);
				return [...done, ...(await insertAll(db, "page_totals (placement_id, page, day, times)", added, "times = times + excluded.times"))];
			}),
		);
	}
	if (drawn.length > 0 && !bot) {
		const minute = minuteOf(now);
		later(
			insertAll(
				db,
				"drawn (flight_id, minute, so)",
				[...Map.groupBy(drawn, (id) => id)].map(([id, all]) => [id, minute, all.length]),
				"so = so + excluded.so",
			),
		);
	}
	if (unseen.size > 0 && !bot) {
		later(
			insertAll(
				db,
				"hidden_totals (day, site_id, flight_id, times)",
				[...unseen].map(([flight, times]) => [today, site.id, flight, times]),
				`times = times + excluded.times * ${steps("times", REFUSED_EXACT)} WHERE ${counts("times", REFUSED_EXACT)}`,
			),
		);
	}
	return { ok: true, count: true, again, placements: answers };
}
