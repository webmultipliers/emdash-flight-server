/** The records, as Flight's screens read and change them. Every change is logged in its own transaction. */

import { creativeProblems, type TextAd } from "./creative.ts";
import { ready } from "./schema.ts";
import { KEY, type Site, type SiteRow, toSite } from "./sites.ts";
import { dayIn, isDay, isTimeZone } from "./time.ts";

/** Something the operator has to put right before it can be saved. */
export class Problem extends Error {}

export interface Actor {
	name: string;
	via: "screen" | "mcp";
}

const POSITIONS = ["beforebegin", "afterbegin", "beforeend", "afterend"];

function logged(db: D1Database, actor: Actor, now: number, record: string, id: string, what: string): D1PreparedStatement {
	// The ID is one of the fixed expressions below, never anything typed.
	return db.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, ?, ${id}, ?)`).bind(now, actor.name, actor.via, record, what);
}

const NEWEST = (table: "sites" | "placements" | "orders") => `(SELECT MAX(id) FROM ${table})`;

function domain(value: string): string {
	try {
		const { host, hostname } = new URL(value.includes("://") ? value : `https://${value}`);
		if (hostname === "localhost" || /^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(hostname)) return host;
	} catch {
		// Said below.
	}
	throw new Problem(`“${value}” isn’t a domain. Use one such as example.com.`);
}

export async function addSite(db: D1Database, input: { key: string; name: string; domains: string; timeZone: string }, actor: Actor, now: number): Promise<void> {
	await ready(db);
	if (input.name === "") throw new Problem("The site needs a name.");
	if (!KEY.test(input.key)) throw new Problem("The site’s key must start with a letter and hold only small letters, numbers and dashes.");
	if (!isTimeZone(input.timeZone)) throw new Problem("That time zone isn’t known. Use one such as America/New_York.");
	const domains = [...new Set(input.domains.split(/[\s,]+/).filter(Boolean).map(domain))];
	if (domains.length === 0) throw new Problem("The site needs at least one domain.");
	if (await db.prepare("SELECT id FROM sites WHERE key = ?").bind(input.key).first()) throw new Problem("Another site already has that key.");
	await db.batch([
		db.prepare("INSERT INTO sites (key, name, domains, time_zone) VALUES (?, ?, ?, ?)").bind(input.key, input.name, JSON.stringify(domains), input.timeZone),
		logged(db, actor, now, "site", NEWEST("sites"), `Added ${input.name}`),
	]);
}

export async function addPlacement(
	db: D1Database,
	input: { site: number; key: string; name: string; selector: string; position: string },
	actor: Actor,
	now: number,
): Promise<void> {
	await ready(db);
	if (input.name === "") throw new Problem("The placement needs a name.");
	if (!KEY.test(input.key)) throw new Problem("The placement’s key must start with a letter and hold only small letters, numbers and dashes.");
	if (input.selector !== "" && !POSITIONS.includes(input.position)) throw new Problem("Choose where the placement goes, next to its element.");
	if (!(await db.prepare("SELECT id FROM sites WHERE id = ?").bind(input.site).first())) throw new Problem("Choose a site.");
	if (await db.prepare("SELECT id FROM placements WHERE site_id = ? AND key = ?").bind(input.site, input.key).first()) {
		throw new Problem("That site already has a placement with that key.");
	}
	await db.batch([
		db
			.prepare("INSERT INTO placements (site_id, key, name, selector, position) VALUES (?, ?, ?, ?, ?)")
			.bind(input.site, input.key, input.name, input.selector, input.selector === "" ? "" : input.position),
		logged(db, actor, now, "placement", NEWEST("placements"), `Added ${input.name}`),
	]);
}

export interface NewBooking extends TextAd {
	kind: string;
	starts: string;
	ends: string;
	share: number;
	placements: number[];
}

/**
 * Book one message in one or more placements, on any of the sites: a sponsor,
 * its message, an order and one flight for each placement, all or nothing. A
 * message with a problem is saved and doesn't run until it is fixed.
 */
export async function book(db: D1Database, input: NewBooking, actor: Actor, now: number): Promise<void> {
	await ready(db);
	if (input.sponsored === "") throw new Problem("The booking needs a sponsor.");
	if (!["paid", "house"].includes(input.kind)) throw new Problem("Choose Paid or House.");
	if (!isDay(input.starts)) throw new Problem("Choose the first day.");
	if (input.ends !== "" && !isDay(input.ends)) throw new Problem("The last day isn’t a date.");
	if (!Number.isInteger(input.share) || input.share < 1 || input.share > 100) throw new Problem("The share must be a whole number from 1 to 100.");
	const placements = [...new Set(input.placements)];
	if (placements.length === 0) throw new Problem("Choose at least one placement.");

	await db.batch([
		db.prepare("INSERT INTO sponsors (name) VALUES (?) ON CONFLICT DO NOTHING").bind(input.sponsored),
		db
			.prepare("INSERT INTO creatives (sponsor_id, format, sponsored, desc, ctatext, url) SELECT id, 'text', ?, ?, ?, ? FROM sponsors WHERE name = ?")
			.bind(input.sponsored, input.desc, input.ctatext, input.url, input.sponsored),
		db
			.prepare("INSERT INTO orders (sponsor_id, kind, status, starts, ends) SELECT id, ?, 'authorized', ?, ? FROM sponsors WHERE name = ?")
			.bind(input.kind, input.starts, input.ends, input.sponsored),
		...placements.map((placement) =>
			db
				.prepare(
					`INSERT INTO flights (order_id, creative_id, placement_id, tier, share, starts, ends)
					VALUES (${NEWEST("orders")}, (SELECT MAX(id) FROM creatives), ?, ?, ?, ?, ?)`,
				)
				.bind(placement, input.kind, input.share, input.starts, input.ends),
		),
		logged(db, actor, now, "order", NEWEST("orders"), `Booked ${input.sponsored}`),
	]);
}

/** Pause a booking everywhere it runs, or let it run again. */
export async function setPaused(db: D1Database, order: number, paused: boolean, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const [changed] = await db.batch([
		db.prepare("UPDATE orders SET status = ? WHERE id = ? AND status = ?").bind(paused ? "paused" : "authorized", order, paused ? "authorized" : "paused"),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, order, paused ? "Paused" : "Resumed"),
	]);
	if (changed.meta.changes === 0) throw new Problem(paused ? "That booking isn’t running." : "That booking isn’t paused.");
}

export interface PlacementView {
	id: number;
	site_id: number;
	key: string;
	name: string;
	selector: string;
}

export interface FlightView extends TextAd {
	id: number;
	order_id: number;
	status: string;
	kind: string;
	starts: string;
	ends: string;
	placement_id: number;
	served: number;
	seen: number;
	clicks: number;
}

export interface Overview {
	sites: Site[];
	placements: PlacementView[];
	flights: FlightView[];
	refused: { reason: string; refused: number }[];
}

/** Everything the screen shows. */
export async function overview(db: D1Database): Promise<Overview> {
	await ready(db);
	const [sites, placements, flights, refused] = await db.batch([
		db.prepare("SELECT * FROM sites ORDER BY name"),
		db.prepare("SELECT id, site_id, key, name, selector FROM placements ORDER BY id"),
		db.prepare(
			`SELECT f.id, f.order_id, f.placement_id, o.status, o.kind, f.starts, f.ends, c.sponsored, c.desc, c.ctatext, c.url,
				COALESCE(SUM(t.served), 0) AS served, COALESCE(SUM(t.seen), 0) AS seen, COALESCE(SUM(t.clicks), 0) AS clicks
			FROM flights f JOIN orders o ON o.id = f.order_id JOIN creatives c ON c.id = f.creative_id
			LEFT JOIN totals t ON t.flight_id = f.id
			GROUP BY f.id ORDER BY f.order_id DESC, f.id LIMIT 500`,
		),
		db.prepare("SELECT reason, SUM(refused) AS refused FROM refused GROUP BY reason ORDER BY refused DESC"),
	]);
	return {
		sites: (sites.results as SiteRow[]).map(toSite),
		placements: placements.results as PlacementView[],
		flights: flights.results as FlightView[],
		refused: refused.results as Overview["refused"],
	};
}

/** What a flight is doing today on its site, in one word, and what is wrong with it. */
export function standing(flight: FlightView, site: Site, now: number): { state: string; problems: string[] } {
	const today = dayIn(now, site.time_zone);
	const problems = creativeProblems(flight);
	if (flight.ends !== "" && flight.ends < flight.starts) problems.push("Its last day is before its first.");
	let state = "Live";
	if (flight.status === "paused") state = "Paused";
	else if (flight.ends !== "" && flight.ends < today) state = "Ended";
	else if (problems.length > 0) state = "Not running";
	else if (!site.enabled) state = "Site is off";
	else if (flight.starts > today) state = "Scheduled";
	return { state, problems };
}

