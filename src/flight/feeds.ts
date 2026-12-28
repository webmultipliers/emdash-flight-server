/**
 * What another program is told about this server, as flat rows: a file at a
 * read-only address, and the same rows in the messages of connections.ts.
 *
 * An address is a random key, and it opens only the files that were ticked for
 * it. It changes nothing. Contact details are left out unless the
 * administrator turned them on for that connection.
 */

import { failed } from "./failed.ts";
import type { Credit } from "./credits.ts";
import { earnedLines, openMonth } from "./earned.ts";
import { invoicesIn } from "./invoices.ts";
import { billed } from "./load.ts";
import { figuresOf } from "./figures.ts";
import { outcomes } from "./outcomes.ts";
import { COUNTS, fromUnits, KINDS, owing, STATUSES } from "./orders.ts";
import { cell, MOST_ROWS, report } from "./report.ts";
import { ready } from "./schema.ts";
import { FOR_SITE } from "./scope.ts";
import { contactsOf, type Order, type SponsorRequest } from "./store.ts";
import { addDays, dayIn, isDay } from "./time.ts";

/** The files, and what the screens call them. The names are in addresses, so they never change. */
export const FILES: Record<string, string> = {
	results: "Results by day: served, seen and clicks of each ad",
	links: "Posts and episodes, with their clicks",
	outcomes: "What came of the clicks: sales sponsors report, and what your own ads led to",
	figures: "Numbers of your own that you added to orders",
	orders: "Orders, with what was paid and is owed",
	payments: "Payments recorded",
	credits: "Credit given to sponsors, used and ended",
	earned: "What each order earned, month by month",
	requests: "Requests from sponsors",
	invoices: "Invoices and credit notes",
};

/** One row, by column. The columns only grow: whatever reads them counts on their names. */
export type Told = Record<string, string | number>;

const amount = (units: number | null, currency: string): string | number => (units === null ? "" : Number(fromUnits(units, currency)));
const time = (seconds: number): string => (seconds > 0 ? new Date(seconds * 1000).toISOString() : "");
const contact = (text: string): string =>
	contactsOf(text)
		.map(({ who, email }) => (who && email ? `${who} <${email}>` : who || email))
		.join("; ");

type OrderRow = Order & {
	traded: number | null;
	given_free: number | null;
	sponsor: string;
	website: string;
	contact: string;
	site: string | null;
	sites: string | null;
	time_zone: string | null;
};

/** In SQL: what the lines of a paid order that are traded or free would have cost, or nothing while one of them has no value. */
const ASIDE = (pays: string): string =>
	`(SELECT CASE WHEN o.kind = 'paid' AND COUNT(*) = COUNT(price) THEN SUM(price) END FROM (SELECT price FROM flights WHERE order_id = o.id AND pays = '${pays}' UNION ALL SELECT price FROM mentions WHERE order_id = o.id AND pays = '${pays}'))`;

/** In SQL: every website an order is on, by name. */
const SITES = `(SELECT GROUP_CONCAT(name, '; ') FROM (SELECT DISTINCT s.name FROM sites s WHERE s.id IN (
	SELECT p.site_id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE f.order_id = o.id UNION SELECT site_id FROM mentions WHERE order_id = o.id) ORDER BY s.name))`;

/** Orders as they are told, the oldest first. `which` is the end of a statement about orders, as o. */
async function orders(db: D1Database, which: string, values: (string | number)[], people: boolean, now: number): Promise<Told[]> {
	const { results } = await db
		.prepare(
			`SELECT o.*, s.name AS sponsor, s.website, s.contact, ${FOR_SITE("name")} AS site, ${SITES} AS sites, ${FOR_SITE("time_zone")} AS time_zone, ${ASIDE("trade")} AS traded, ${ASIDE("free")} AS given_free
			FROM (${billed("")}) o JOIN sponsors s ON s.id = o.sponsor_id ${which}`,
		)
		.bind(...values)
		.all<OrderRow>();
	return results.map((one) => {
		const { state, paid, owed, now: next, due } = owing(one, dayIn(now, one.time_zone ?? "UTC"));
		return {
			id: one.id,
			name: one.name,
			sponsor_id: one.sponsor_id,
			sponsor: one.sponsor,
			website: one.website,
			...(people && { contact: contact(one.contact) }),
			site: one.site ?? "",
			kind: KINDS[one.kind] ?? one.kind,
			status: STATUSES[one.status] ?? one.status,
			starts: one.starts,
			ends: one.ends,
			amount: amount(one.amount, one.currency),
			currency: one.currency,
			paid: amount(paid, one.currency),
			owed: amount(owed, one.currency),
			payment: state,
			due: one.due,
			reference: one.reference,
			renews: one.follows || "",
			archived: one.archived ? "yes" : "no",
			trade: one.trade,
			trade_value: amount(one.trade_value, one.currency),
			credited: amount(one.credited, one.currency),
			next_due: due,
			next_owed: amount(next, one.currency),
			invoiced: amount(one.invoiced, one.currency),
			traded: amount(one.traded, one.currency),
			given_free: amount(one.given_free, one.currency),
			tags: one.labels,
			sites: one.sites ?? "",
			entire_network: one.network ? "yes" : "no",
			...(people && { fields: one.facts }),
		};
	});
}

const ANSWERS: Record<SponsorRequest["status"], string> = { new: "New", booked: "Booked", declined: "Declined" };

/** Requests as they are told, the oldest first. Never the key of their private page, or their picture's. */
async function requests(db: D1Database, which: string, values: (string | number)[], people: boolean): Promise<Told[]> {
	const { results } = await db
		.prepare(`SELECT r.*, s.name AS site FROM sponsor_requests r JOIN sites s ON s.id = r.site_id ${which}`)
		.bind(...values)
		.all<SponsorRequest & { site: string }>();
	return results.map((one) => ({
		id: one.id,
		received: time(one.at),
		status: ANSWERS[one.status] ?? one.status,
		answered: time(one.answered),
		order_id: one.order_id ?? "",
		sponsor: one.sponsored,
		website: one.website,
		...(people && { email: one.email, note: one.note }),
		site: one.site,
		package: one.package,
		starts: one.starts,
		ends: one.ends,
		amount: amount(one.amount, one.currency),
		currency: one.currency,
		post: one.post,
		...(people && { brief: one.brief }),
	}));
}

/** One order or request as it is now, or null once it is gone. */
export async function tell(db: D1Database, record: "order" | "request", id: number, people: boolean, now: number): Promise<Told | null> {
	const [found] = record === "order" ? await orders(db, "WHERE o.id = ?1", [id], people, now) : await requests(db, "WHERE r.id = ?1", [id], people);
	return found ?? null;
}

/** The days a file is about. */
interface Days {
	from: string;
	to: string;
}

/** What each file has when nobody says: the last 30 days of results, a year of the rest, and every order that is still to come. */
function daysOf(file: string, asked: URLSearchParams, today: string): Days | string {
	const [from, to, last] = ["from", "to", "days"].map((name) => asked.get(name) ?? "");
	if ([from, to].some((day) => day !== "" && !isDay(day))) return "Write from and to as days, such as 2027-01-31.";
	if (last !== "" && !/^[1-9]\d{0,3}$/.test(last)) return "Write days as a number, such as 90.";
	const end = to || (file === "orders" && last === "" ? "9999-12-31" : today);
	const start = from || addDays(end < today ? end : today, 1 - (Number(last) || (["results", "links", "outcomes"].includes(file) ? 30 : 365)));
	return start > end ? "The first day is after the last." : { from: start, to: end };
}

/** The rows of one file. One more than a file holds means that there are too many. */
export async function rows(db: D1Database, file: string, { from, to }: Days, people: boolean, now: number): Promise<Told[]> {
	const limit = MOST_ROWS + 1;
	switch (file) {
		case "orders":
			return orders(db, `WHERE o.starts <= ?2 AND (o.ends = '' OR o.ends >= ?1) ORDER BY o.id LIMIT ${limit}`, [from, to], people, now);
		case "requests":
			return requests(db, `WHERE r.at >= ?1 AND r.at < ?2 ORDER BY r.id LIMIT ${limit}`, [Date.parse(from) / 1000, Date.parse(addDays(to, 1)) / 1000], people);
		case "outcomes":
			return (await outcomes(db, { from, to }, { daily: true, limit })).reverse().map((one) => ({
				day: one.day,
				order_id: one.order_id,
				creative_id: one.creative_id || "",
				sponsor: one.sponsor,
				about: one.about,
				what: one.what,
				times: one.times,
				said_by: one.by,
				clicks: one.clicks,
			}));
		case "figures":
			return (await figuresOf(db, { from, to }, limit)).map(({ id, order_id, sponsor, name, number, starts, ends, source }) => ({
				...{ id, order_id, sponsor, name, number, starts, ends, source },
			}));
		case "payments": {
			const { results } = await db
				.prepare(
					`SELECT p.id, p.day, p.order_id, p.amount, p.reference, p.source, p.external, NOT ${COUNTS("p")} AS apart, o.currency, o.name, s.name AS sponsor FROM payments p JOIN orders o ON o.id = p.order_id JOIN sponsors s ON s.id = o.sponsor_id
					WHERE p.day BETWEEN ?1 AND ?2 ORDER BY p.day, p.id LIMIT ${limit}`,
				)
				.bind(from, to)
				.all<{
					id: number;
					day: string;
					order_id: number;
					amount: number;
					reference: string;
					source: string;
					external: string;
					apart: number;
					currency: string;
					name: string;
					sponsor: string;
				}>();
			return results.map((one) => ({
				id: one.id,
				day: one.day,
				order_id: one.order_id,
				order: one.name,
				sponsor: one.sponsor,
				// Below 0 when it was given back.
				amount: amount(one.amount, one.currency),
				currency: one.currency,
				reference: one.reference,
				service: one.source,
				service_id: one.external,
				// Paid for a change of the order that isn't made, so it isn't in what the order's own row says is paid.
				apart: one.apart ? "yes" : "no",
			}));
		}
		case "credits": {
			const { results } = await db
				.prepare(
					`SELECT c.*, s.name AS sponsor FROM credits c JOIN sponsors s ON s.id = c.sponsor_id WHERE c.day BETWEEN ?1 AND ?2 ORDER BY c.day, c.id LIMIT ${limit}`,
				)
				.bind(from, to)
				.all<Credit & { sponsor: string }>();
			return results.map((one) => ({
				id: one.id,
				day: one.day,
				what: one.kind,
				credit_id: one.of_id || one.id,
				sponsor_id: one.sponsor_id,
				sponsor: one.sponsor,
				order_id: one.order_id || "",
				// Below 0 where it takes from the balance.
				amount: amount(one.amount, one.currency),
				currency: one.currency,
				why: one.why,
				until: one.ends,
			}));
		}
		case "invoices":
			return (await invoicesIn(db, { from, to }, undefined, limit)).reverse().map((one) => {
				// Below 0 for a credit note, so that a sum is what was billed.
				const sign = one.kind === "invoice" ? 1 : -1;
				return {
					id: one.id,
					number: one.code,
					kind: one.kind === "invoice" ? "invoice" : "credit note",
					corrects: one.of,
					day: one.day,
					due: one.due,
					order_id: one.order_id,
					order: one.order,
					sponsor_id: one.sponsor_id,
					sponsor: one.sponsor,
					amount: amount(sign * one.amount, one.currency),
					tax: amount(sign * one.tax, one.currency),
					tax_name: one.tax_label,
					currency: one.currency,
				};
			});
		case "earned": {
			const lines = await earnedLines(db, from.slice(0, 7), to.slice(0, 7), now, undefined, limit);
			const { results } = await db
				.prepare("SELECT o.id, o.name, s.name AS sponsor FROM orders o JOIN sponsors s ON s.id = o.sponsor_id WHERE o.id IN (SELECT value FROM json_each(?))")
				.bind(JSON.stringify([...new Set(lines.map((one) => one.order_id))]))
				.all<{ id: number; name: string; sponsor: string }>();
			const known = new Map(results.map((one) => [one.id, one]));
			const open = openMonth(now);
			return lines.map((one) => ({
				month: one.month,
				order_id: one.order_id,
				order: known.get(one.order_id)?.name ?? "",
				sponsor: known.get(one.order_id)?.sponsor ?? "",
				amount: amount(one.amount, one.currency),
				currency: one.currency,
				of_month: one.of,
				why: one.why,
				closed: one.month < open ? "yes" : "no",
			}));
		}
		default: {
			const all = await report(db, { sponsor: 0, from, to });
			if (file === "links")
				return [...all.links].reverse().map((one) => ({
					day: one.day,
					sponsor: one.sponsor,
					kind: one.kind,
					name: one.name,
					address: one.url,
					reached: one.reach || "",
					clicks: one.clicks,
					automatic: one.automatic,
				}));
			const told = [...all.rows].reverse().map(({ message, email, ...one }) => ({
				...one,
				...(email ? { served: "", seen: "", loads: one.served } : { loads: "" }),
				ad: message,
				in_email: email ? "yes" : "no",
				channel: email ? "email" : "web",
			}));
			return all.more ? [...told, ...told.slice(0, 1)] : told;
		}
	}
}

/** The columns of each file, so that an empty one still has its first line. */
const COLUMNS: Record<string, string[]> = {
	results: ["day", "site", "placement", "sponsor", "ad", "served", "seen", "clicks", "seconds", "timed", "in_email", "channel", "loads"],
	links: ["day", "sponsor", "kind", "name", "address", "reached", "clicks", "automatic"],
	outcomes: ["day", "order_id", "creative_id", "sponsor", "about", "what", "times", "said_by", "clicks"],
	figures: ["id", "order_id", "sponsor", "name", "number", "starts", "ends", "source"],
	orders: [
		...["id", "name", "sponsor_id", "sponsor", "website", "contact", "site", "kind", "status", "starts", "ends", "amount", "currency", "paid", "owed"],
		...[
			"payment",
			"due",
			"reference",
			"renews",
			"archived",
			"trade",
			"trade_value",
			"credited",
			"next_due",
			"next_owed",
			"invoiced",
			"traded",
			"given_free",
			"tags",
			"sites",
			"entire_network",
			"fields",
		],
	],
	credits: ["id", "day", "what", "credit_id", "sponsor_id", "sponsor", "order_id", "amount", "currency", "why", "until"],
	earned: ["month", "order_id", "order", "sponsor", "amount", "currency", "of_month", "why", "closed"],
	invoices: ["id", "number", "kind", "corrects", "day", "due", "order_id", "order", "sponsor_id", "sponsor", "amount", "tax", "tax_name", "currency"],
	payments: ["id", "day", "order_id", "order", "sponsor", "amount", "currency", "reference", "service", "service_id", "apart"],
	requests: [
		...[
			"id",
			"received",
			"status",
			"answered",
			"order_id",
			"sponsor",
			"website",
			"email",
			"note",
			"site",
			"package",
			"starts",
			"ends",
			"amount",
			"currency",
			"post",
			"brief",
		],
	],
};
const PERSONAL = ["contact", "email", "note", "brief", "fields"];

/** How often a read is written down, in seconds. */
const NOTED = 3600;

/** Answer a read-only address, for whoever has it. */
export async function feed(
	request: Request,
	db: D1Database,
	key: string,
	file: string,
	type: string,
	tooMany: () => Promise<boolean>,
	now: number,
): Promise<Response> {
	const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
	const say = (status: number, text: string, more: Record<string, string> = {}) =>
		new Response(`${text}\n`, { status, headers: { ...headers, ...more, "Content-Type": "text/plain; charset=utf-8" } });
	if (request.method !== "GET" && request.method !== "HEAD") return say(405, "This address can only be read.", { Allow: "GET, HEAD" });
	try {
		if (await tooMany()) return say(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" });
		await ready(db);
		const found = await db
			.prepare("SELECT id, covers, people, used FROM connections WHERE secret = ? AND kind = 'read' AND enabled = 1")
			.bind(key)
			.first<{ id: number; covers: string; people: number; used: number }>();
		// The same answer for a file it doesn't open, so nobody learns which there are.
		if (!found?.covers.split(",").includes(file)) return say(404, "There is nothing here. Check the address, and whether this file is still turned on.");
		const site = await db.prepare("SELECT time_zone FROM sites ORDER BY name LIMIT 1").first<{ time_zone: string }>();
		const days = daysOf(file, new URL(request.url).searchParams, dayIn(now, site?.time_zone ?? "UTC"));
		if (typeof days === "string") return say(400, days);
		const people = found.people === 1;
		const all = await rows(db, file, days, people, now);
		// Part of a file would look like all of it.
		if (all.length > MOST_ROWS)
			return say(422, `That is over ${MOST_ROWS.toLocaleString("en-US")} rows. Ask for fewer days: add ?from=2027-01-01&to=2027-01-31 to the address.`);
		if (now - found.used >= NOTED) await db.prepare("UPDATE connections SET used = ? WHERE id = ?").bind(now, found.id).run();
		if (type === "json") return Response.json({ file, ...days, rows: all }, { headers });
		const columns = COLUMNS[file].filter((name) => people || !PERSONAL.includes(name));
		const lines = [columns, ...all.map((one) => columns.map((name) => one[name] ?? ""))];
		return new Response(lines.map((line) => `${line.map(cell).join(",")}\r\n`).join(""), {
			headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
		});
	} catch (error) {
		failed(error);
		return say(503, "Something went wrong. Try again in a few minutes.");
	}
}
