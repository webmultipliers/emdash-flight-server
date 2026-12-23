/**
 * Two checks, once an hour: an ad that should run but doesn't, and an order that
 * ends soon. Each is one email when it starts, and a stopped ad is one more when
 * it runs again.
 */

import { alerting, type Alert } from "./alerts.ts";
import { ready } from "./schema.ts";
import { type SiteRow, toSite } from "./sites.ts";
import { type Creative, type Flight, type Order, type Placement, type Records, type Sponsor, standing } from "./store.ts";
import { addDays, dayIn } from "./time.ts";

/** How long before its last day an order is worth an email, in days. A short one gets it halfway. */
const ENDS_SOON = 14;

/** The orders that run, and what they show. The counts aren't read: a goal that was reached is no problem. */
async function running(db: D1Database, today: string): Promise<Records> {
	const orders = "SELECT id FROM orders WHERE status = 'authorized' AND (ends = '' OR ends >= ?1)";
	const flights = `FROM flights WHERE enabled = 1 AND (ends = '' OR ends >= ?1) AND order_id IN (${orders})`;
	const day = addDays(today, -1);
	const [its, sold, creatives, placements, sites, sponsors, after] = await db.batch([
		db.prepare(`SELECT *, 0 AS served, 0 AS seen, 0 AS clicks, '' AS last_day, 0 AS last_served ${flights}`).bind(day),
		db.prepare(`SELECT * FROM orders WHERE id IN (${orders})`).bind(day),
		db.prepare(`SELECT * FROM creatives WHERE id IN (SELECT creative_id ${flights})`).bind(day),
		db.prepare(`SELECT * FROM placements WHERE id IN (SELECT placement_id ${flights})`).bind(day),
		db.prepare("SELECT * FROM sites"),
		db.prepare(`SELECT * FROM sponsors WHERE id IN (SELECT sponsor_id FROM orders WHERE id IN (${orders}))`).bind(day),
		db.prepare(`SELECT * FROM orders WHERE status <> 'cancelled' AND follows IN (${orders})`).bind(day),
	]);
	return {
		sites: (sites.results as SiteRow[]).map(toSite),
		placements: placements.results as Placement[],
		packages: [],
		sponsors: sponsors.results as Sponsor[],
		creatives: creatives.results as Creative[],
		orders: [...(sold.results as Order[]), ...(after.results as Order[])],
		flights: its.results as Flight[],
		requests: [],
		refused: [],
		version: 0,
	};
}

/** What is wrong now, by a key that stays the same while it is. */
async function problems(db: D1Database, all: Records, now: number): Promise<{ found: Map<string, Alert>; live: Set<string> }> {
	const found = new Map<string, Alert>();
	const live = new Set<string>();
	const latest = new Date(now * 1000).toISOString().slice(0, 10);
	// Two days back in UTC holds all of yesterday in every time zone.
	const { results } = await db
		.prepare("SELECT placement_id, MAX(day) AS day FROM requests WHERE day >= ? AND requests > 0 GROUP BY placement_id")
		.bind(addDays(latest, -2))
		.all<{ placement_id: number; day: string }>();
	const asked = new Map(results.map((one) => [one.placement_id, one.day]));
	const sponsor = (order: Order | undefined) => all.sponsors.find((one) => one.id === order?.sponsor_id)?.name ?? "A sponsor";

	for (const flight of all.flights) {
		const { state, problems: why } = standing(flight, all, now);
		const placement = all.placements.find((one) => one.id === flight.placement_id);
		const site = all.sites.find((one) => one.id === placement?.site_id);
		const order = all.orders.find((one) => one.id === flight.order_id);
		if (!placement || !site || !order) continue;
		const today = dayIn(now, site.time_zone);
		const starts = flight.starts > order.starts ? flight.starts : order.starts;
		const where = `${placement.name} on ${site.name}`;
		if (state === "Live") live.add(`flight:${flight.id}`);
		if (starts <= today && ["Not running", "Site off", "Placement off"].includes(state)) {
			const reason = state === "Site off" ? "The site is turned off." : state === "Placement off" ? "The placement is turned off." : why.join(" ");
			found.set(`flight:${flight.id}`, {
				subject: `${sponsor(order)}’s ad isn’t running`,
				text: `It should be showing in ${where}. ${reason}\n\nIt is flight #${flight.id}, of order #${order.id}. You get one more email when it runs again.`,
			});
		}
		const quiet = `placement:${placement.id}`;
		const last = asked.get(placement.id) ?? "";
		if (last >= addDays(today, -1)) live.add(quiet);
		else if (state === "Live" && starts < addDays(today, -1))
			found.set(quiet, {
				subject: `No page asks for ads in ${where}`,
				text: `An ad is booked there, but no page has asked for one since ${last === "" ? "two days ago or longer" : last}. The script or the element it goes next to may be gone from the website. The Overview checks a page for you.\n\nYou get one more email when pages ask again.`,
			});
	}
	for (const order of all.orders) {
		if (order.status !== "authorized" || order.ends === "" || order.kind === "house" || all.orders.some((one) => one.follows === order.id)) continue;
		const its = all.flights.find((one) => one.order_id === order.id);
		const site = all.sites.find((one) => one.id === all.placements.find((each) => each.id === its?.placement_id)?.site_id);
		if (!site) continue;
		const today = dayIn(now, site.time_zone);
		const long = Math.round((Date.parse(order.ends) - Date.parse(order.starts)) / 86400000);
		if (order.starts > today || order.ends < today || order.ends > addDays(today, Math.min(ENDS_SOON, Math.floor(long / 2)))) continue;
		found.set(`ending:${order.id}:${order.ends}`, {
			subject: `${sponsor(order)}’s order ends on ${order.ends}`,
			text: `Order #${order.id} on ${site.name} ends on ${order.ends}. If they want to go on, its screen under Orders renews it in one step.`,
		});
	}
	return { found, live };
}

/** Look at everything once, and add an alert for what is new and for what was put right. */
export async function watch(db: D1Database, now: number): Promise<void> {
	await ready(db);
	// The first day that isn't over somewhere.
	const all = await running(db, addDays(new Date(now * 1000).toISOString().slice(0, 10), -1));
	const { results: before } = await db.prepare("SELECT key, subject FROM watched").all<{ key: string; subject: string }>();
	if (all.flights.length === 0 && before.length === 0) return;
	const { found, live } = await problems(db, all, now);
	const steps = [
		// One that is there already changes nothing, so it adds no email.
		...[...found]
			.filter(([key]) => !before.some((one) => one.key === key))
			.flatMap(([key, alert]) => [
				db.prepare("INSERT INTO watched (key, subject) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(key, alert.subject),
				alerting(db, alert, now),
			]),
		...before
			.filter(({ key }) => !found.has(key))
			.flatMap(({ key, subject }) => [
				db.prepare("DELETE FROM watched WHERE key = ?").bind(key),
				// One that was paused, ended or cancelled since wasn't put right.
				...(live.has(key) ? [alerting(db, { subject: `Fixed: ${subject}`, text: "This is over. The ad can show again." }, now)] : []),
			]),
	];
	if (steps.length > 0) await db.batch(steps);
}
