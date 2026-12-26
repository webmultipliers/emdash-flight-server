/**
 * The weekly summary: one email on Monday morning with what waits for the
 * operator, and none when nothing does.
 */

import { type Alert, alerting } from "./alerts.ts";
import { deals, isDue } from "./deals.ts";
import { fromUnits, owing, PAYMENTS } from "./orders.ts";
import { ready } from "./schema.ts";
import { LETTERS } from "./sending.ts";
import { load } from "./load.ts";
import { type Records, standing } from "./store.ts";
import { addDays, brief, dayIn, hourIn, span } from "./time.ts";
import { todayIn, type Today } from "./today.ts";
import { toOffer } from "./waiting.ts";

/** When it is sent, where the first site is. */
const HOUR = 8;
const MONDAY = 1;
/** The most lines under one heading. */
const MOST = 20;

/** What waits, in words, or null when nothing does. A request's own words stay out of it: a stranger wrote them. */
export function summary(all: Records, today: Today, now: number): Alert | null {
	const sponsor = (id: number | undefined) => all.sponsors.find((one) => one.id === id)?.name ?? "A sponsor";
	const waiting = deals(all, today).filter((one) => one.waits !== "");
	const parts: [string, string[]][] = [
		[
			"Requests to answer",
			waiting.flatMap(({ request }) => (request ? [`Request #${request.id} on ${all.sites.find((one) => one.id === request.site_id)?.name ?? "a site"}`] : [])),
		],
		[
			"Days that came free for someone on your waiting list",
			toOffer(all, today).map(
				(one) =>
					`${all.packages.find((each) => each.id === one.package_id)?.name}, ${span(one.starts, one.ends)}, on ${all.sites.find((each) => each.id === one.site_id)?.name}. Their address is under Requests.`,
			),
		],
		[
			"Ads that should run and don’t",
			all.flights.flatMap((flight) => {
				const { state, problems } = standing(flight, all, now);
				return state === "Not running"
					? [`${sponsor(all.orders.find((one) => one.id === flight.order_id)?.sponsor_id)}, flight #${flight.id}: ${problems.join(" ")}`]
					: [];
			}),
		],
		["Deals that wait for you", waiting.flatMap(({ order, waits }) => (order ? [`${sponsor(order.sponsor_id)}, order #${order.id}: ${waits}`] : []))],
		// The ones of this week too, because the next email is a week away.
		[
			"People to follow up with",
			all.prospects.flatMap((one) =>
				isDue(one, addDays(today.site(one.site_id), 6)) ? [`${one.name}, ${brief(one.next)}${one.pitch ? `: ${one.pitch.replace(/\s+/g, " ")}` : ""}`] : [],
			),
		],
		[
			"Emails to sponsors to look at",
			all.letters.flatMap((one) =>
				one.status === "draft" || one.status === "failed"
					? [`${LETTERS[one.kind]}${one.order_id ? `, order #${one.order_id}` : `, request #${one.request_id}`}`]
					: [],
			),
		],
		[
			"To be paid",
			all.orders.flatMap((order) => {
				const day = today.order(order.id);
				const { owed, now: next, due, late, state } = owing(order, day);
				// One that is due later needs nothing yet.
				if (owed === 0 || state === PAYMENTS[""] || (!late && due > addDays(day, 7))) return [];
				return [
					`${sponsor(order.sponsor_id)}, order #${order.id}: ${fromUnits(next, order.currency)} ${order.currency}, ${late ? "overdue" : "not paid yet"}${due ? `, due ${due}` : ""}${next < owed ? `, of ${fromUnits(owed, order.currency)} still to come` : ""}`,
				];
			}),
		],
	];
	const said = parts.filter(([, lines]) => lines.length > 0);
	const many = said.reduce((sum, [, lines]) => sum + lines.length, 0);
	if (many === 0) return null;
	return {
		subject: many === 1 ? "This week: one thing waits for you on your ad server" : `This week: ${many} things wait for you on your ad server`,
		text: `${said
			.map(
				([heading, lines]) =>
					`${heading}\n${[...lines.slice(0, MOST), ...(lines.length > MOST ? [`And ${lines.length - MOST} more`] : [])].map((line) => `- ${line}`).join("\n")}`,
			)
			.join("\n\n")}\n\nThis comes on Mondays, and only when something waits.`,
	};
}

/** Send this week's summary when it is time. Asked every hour, it looks once a week, and again only when that failed. */
export async function summarize(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const zone = (await db.prepare("SELECT time_zone FROM sites ORDER BY name LIMIT 1").first<{ time_zone: string }>())?.time_zone;
	if (!zone || hourIn(now, zone) < HOUR) return;
	const today = dayIn(now, zone);
	if (new Date(`${today}T00:00:00Z`).getUTCDay() !== MONDAY) return;
	if (await db.prepare("SELECT 1 FROM meta WHERE key = 'summary' AND value = ?").bind(today).first()) return;
	const all = await load(db, { now, current: true, owed: true });
	const alert = summary(all, todayIn(all, now), now);
	await db.batch([
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('summary', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(today),
		...(alert ? [alerting(db, alert, now)] : []),
	]);
}
