/**
 * Decide: what each placement on a page shows. Every decision reads the
 * records themselves in one round trip, with no cached copy, so a paused
 * booking stops being chosen as soon as the pause is saved. The answer holds
 * only the winner.
 */

import { type Ad, bannerSize, creativeProblems, type Fields, served } from "./creative.ts";
import { type Candidate, type Delivery, draw, explain, outBy, pick, spentBy } from "./engine.ts";
import { kindFits } from "./orders.ts";
import { DEVICES, opens, parts, readKeys, type Visit, WEEK } from "./pages.ts";
import { ready } from "./schema.ts";
import { allows, KEY, type SiteRow, toSite } from "./sites.ts";
import { dayIn, leftThisHour, leftToday, weekHourIn } from "./time.ts";
import { issue, open, type Showing } from "./tokens.ts";
import { campaignOf, tagged } from "./utm.ts";

export const MOST_PLACEMENTS = 20;
const MOST_SHOWN = 60;
const MOST_SIZES = 40;
const ASK_AGAIN = 300;

interface Question {
	site: string;
	/** Each with the keys of the page it is on, or its own when it has some, and the banner sizes it has room for. */
	placements: { id: string; token: string; keys: string[]; sizes: string[] }[];
	device: string;
	shown: string[];
}

type Answer = { keep: boolean } | { keep: false; token: string; format: string; fields: Fields };

export interface Decision {
	ok: true;
	count: true;
	again: number;
	placements: Answer[];
}

/** What the script asked, or null when it can't be read. Pure. */
export function read(body: unknown): Question | null {
	if (typeof body !== "object" || body === null) return null;
	const { v, site, keys, device, placements, shown = [] } = body as Record<string, unknown>;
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
		shown: shown.filter((token): token is string => typeof token === "string").slice(0, MOST_SHOWN),
	};
}

interface FlightRow extends Ad, Delivery {
	id: number;
	order: number;
	campaign: string;
	tags: number;
	placement: number;
	placement_key: string;
	creative: number;
	formats: string;
	sizes: string;
	tier: string;
	kind: string;
	voice: number;
	share: number;
	starts: string;
	ends: string;
	pages: string;
	except_pages: string;
	devices: string;
	weekdays: string;
	hours: string;
}

/**
 * The flights in some placements whose order lets them run. A flight runs
 * only on days inside both its own dates and its order's, and only when its
 * order and its creative belong to the same sponsor. standing() in store.ts
 * says the same in words: change both. The first value is a day: flights that
 * ended before it aren't read, so old ones cost nothing.
 */
const FLIGHTS = (count: number) => `
	SELECT f.id, o.id AS "order", o.campaign, c.tags, p.id AS placement, p.key AS placement_key, p.formats, p.sizes, f.tier, o.kind, f.voice, f.share, f.pages, f.except_pages, f.devices, f.weekdays, f.hours, f.goal,
		CASE WHEN f.goal > 0 THEN (SELECT COALESCE(SUM(served), 0) FROM totals WHERE flight_id = f.id) ELSE 0 END AS served,
		CASE WHEN f.goal > 0 THEN (SELECT COALESCE(MAX(day), '') FROM totals WHERE flight_id = f.id) ELSE '' END AS last_day,
		CASE WHEN f.goal > 0 THEN (SELECT COALESCE(SUM(served), 0) FROM totals WHERE flight_id = f.id AND day = (SELECT MAX(day) FROM totals WHERE flight_id = f.id)) ELSE 0 END AS last_served,
		MAX(f.starts, o.starts) AS starts,
		CASE WHEN f.ends = '' THEN o.ends WHEN o.ends = '' THEN f.ends ELSE MIN(f.ends, o.ends) END AS ends,
		c.id AS creative, c.format, c.sponsored, c.title, c.desc, c.ctatext, c.url, c.img, c.img_width, c.img_height, c.alt, c.icon
	FROM placements p
	JOIN flights f ON f.enabled = 1 AND f.id IN (
		SELECT id FROM flights WHERE placement_id = p.id AND ends = ''
		UNION ALL SELECT id FROM flights WHERE placement_id = p.id AND ends <> '' AND ends >= ?)
	JOIN orders o ON o.id = f.order_id AND o.status = 'authorized'
	JOIN creatives c ON c.id = f.creative_id AND c.sponsor_id = o.sponsor_id
	WHERE p.site_id = (SELECT id FROM sites WHERE key = ?) AND p.enabled = 1
		AND p.key IN (${Array(count).fill("?").join(", ")})
	ORDER BY f.id`;

/** The flights as the rules see them on a day. */
function candidates(rows: FlightRow[], today: string) {
	return rows.map((flight) => ({
		...flight,
		rules: {
			pages: parts(flight.pages),
			except: parts(flight.except_pages),
			devices: parts(flight.devices),
			size: flight.format === "banner" ? bannerSize(flight, parts(flight.sizes)) : "",
			times: flight,
		},
		spent: spentBy(flight, flight.ends, today, flight.weekdays),
		problems: [
			...creativeProblems(flight),
			...(kindFits(flight.tier, flight.kind) ? [] : ["Its order is the wrong kind for its tier."]),
			...(parts(flight.formats).includes(flight.format) ? [] : ["Its placement doesn’t take its format."]),
			...(flight.format !== "banner" || bannerSize(flight, parts(flight.sizes)) !== "" ? [] : ["Its placement doesn’t take its size."]),
		],
	}));
}

/** The flights that one placement's request is matched against, with the ended ones, to say so. */
export async function booked(db: D1Database, site: string, placement: string, today: string) {
	const { results } = await db.prepare(FLIGHTS(1)).bind("", site, placement).all<FlightRow>();
	return candidates(results, today);
}

/** Work that may finish after the answer is sent. */
export type Later = (work: Promise<unknown>) => void;

/** Decide every placement asked about, or null when the question or the asker isn't good. */
export async function decide(
	db: D1Database,
	body: unknown,
	origin: string | null,
	now: number,
	later: Later = () => {},
	random = draw,
	/** A known bot is answered as anyone is, and its requests aren't counted. */
	bot = false,
): Promise<Decision | null> {
	const asked = read(body);
	if (!asked) return null;
	const secret = await ready(db);

	const names = [...new Set(asked.placements.map((one) => one.id))];
	const [sites, flights, placements] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(asked.site),
		// The site's time zone isn't known yet. Yesterday in UTC is never later than today anywhere.
		db.prepare(FLIGHTS(names.length)).bind(dayIn(now - 86400, "UTC"), asked.site, ...names),
		db
			.prepare(
				`SELECT id, key FROM placements WHERE enabled = 1 AND site_id = (SELECT id FROM sites WHERE key = ?) AND key IN (${names.map(() => "?").join(", ")})`,
			)
			.bind(asked.site, ...names),
	]);
	const row = (sites.results as SiteRow[])[0];
	const site = row && toSite(row);
	if (!site?.enabled || !allows(site, origin)) return null;

	const today = dayIn(now, site.time_zone);
	const hour = weekHourIn(now, site.time_zone);
	const rows = candidates(flights.results as FlightRow[], today);
	const inPlacement = (key: string) => rows.filter((flight) => flight.placement_key === key);
	const visit = (one: Question["placements"][number]): Visit => ({ keys: one.keys, device: asked.device, sizes: one.sizes, hour });
	let again = ASK_AGAIN;
	// A message whose last day is today, or whose hours end, is asked about again as they do.
	const until = (flight: Candidate) => {
		if (flight.rules.times && !opens(flight.rules.times, (hour + 1) % WEEK)) again = Math.min(again, leftThisHour(now, site.time_zone) + 1);
		if (flight.ends === today) again = Math.min(again, leftToday(now, site.time_zone) + 1);
	};

	// What the page shows is proven by its tokens: a made-up one is ignored.
	const shown = (await Promise.all(asked.shown.map((token) => open(token, secret)))).filter((one): one is Showing => one !== null).map((one) => one.creative);
	const answers: Answer[] = [];

	// What stays comes first, so the rest is chosen around it.
	for (const [index, one] of asked.placements.entries()) {
		const showing = one.token === "" ? null : await open(one.token, secret);
		const flight =
			showing && inPlacement(one.id).find((each) => each.id === showing.flight && each.creative === showing.creative && each.placement === showing.placement);
		const out = flight && outBy(flight, today, visit(one));
		// Past today's part of its goal, one already drawn stays.
		if (flight && (!out || out === "pace")) {
			answers[index] = { keep: true };
			shown.push(flight.creative);
			until(flight);
		}
	}

	for (const [index, one] of asked.placements.entries()) {
		if (answers[index]) continue;
		const here = inPlacement(one.id);
		const drawn = pick(explain(here, today, visit(one), shown).chances, random);
		const winner = here.find((flight) => flight.id === drawn);
		if (!winner) {
			answers[index] = { keep: false };
			continue;
		}
		shown.push(winner.creative);
		until(winner);
		answers[index] = {
			keep: false,
			token: await issue({ site: site.id, placement: winner.placement, flight: winner.id, creative: winner.creative, issued: now }, secret),
			format: winner.format,
			fields: {
				...served(winner, winner.rules.size),
				url: tagged(winner.url, winner.tags ? site.utm : "", {
					site: site.key,
					placement: one.id,
					order: campaignOf({ id: winner.order, campaign: winner.campaign }),
				}),
			},
		};
	}

	// What stays wasn't a new request.
	const requests = (placements.results as { id: number; key: string }[]).flatMap(({ id, key }) => {
		const fresh = answers.filter((one, index) => asked.placements[index].id === key && !one.keep);
		return fresh.length > 0 ? [[today, id, fresh.length, fresh.filter((one) => "token" in one).length]] : [];
	});
	if (requests.length > 0 && !bot) {
		later(
			db
				.prepare(
					`INSERT INTO requests (day, placement_id, requests, filled) VALUES ${requests.map(() => "(?, ?, ?, ?)").join(", ")}
					ON CONFLICT DO UPDATE SET requests = requests + excluded.requests, filled = filled + excluded.filled`,
				)
				.bind(...requests.flat())
				.run(),
		);
	}
	return { ok: true, count: true, again, placements: answers };
}
