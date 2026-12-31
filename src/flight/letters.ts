/**
 * Emails to sponsors: their request was answered, their ad waits for a yes, a
 * payment is due, the ad is live, they can renew first, and their results.
 *
 * Which ones there should be follows from the records, looked at every hour and
 * after each change on a screen. Each has a key, so it is written once. One
 * whose reason is gone before it was sent goes too.
 *
 * A site chooses whether they are written at all, and whether the operator
 * sends each one or they go by themselves. Results are chosen for each order.
 * EmDash does the sending, as it does for alerts.ts.
 */

import type { Amendment } from "./amend.ts";
import { alerting, type Mailer } from "./alerts.ts";
import { adsOf } from "./ads.ts";
import { type Answer, asking, saidOf } from "./approvals.ts";
import { CLICKS_NOTE, type Tracked, tracked } from "./clicks.ts";
import { creativeProblems, isWorded, ownOf, wordsIn } from "./creative.ts";
import { type Invoice, invoiceAddress } from "./invoices.ts";
import { linkAddress, linksOf, newKey } from "./links.ts";
import { canRenew, lapsed, owing, type Part, priceIn, renewed, renewsUntil, schedule, shared } from "./orders.ts";
import { isEmail } from "./positions.ts";
import { fromHosts, leftOut, MAIL_NOTE, NOTE, percent, type Report, saidInEmails, sum } from "./report.ts";
import { adsIn, isOwn, lacking, type Need, needsOf, remindable, timeLeft } from "./needs.ts";
import { isPayableHere, payAccount } from "./pay.ts";
import { ready } from "./schema.ts";
import { addressesIn, blankIn, type Kind, type Letter, LETTERS, MOST_PEOPLE, recipients } from "./sending.ts";
import { homeOf, type Site } from "./sites.ts";
import { load } from "./load.ts";
import { speaking } from "./speaking.ts";
import { contactsOf, homeFor, type Order, Problem, type Records, type SponsorRequest, sayOn, siteOf, standing } from "./store.ts";
import type { Note } from "./talk.ts";
import { addDays, dayIn, hourIn, span, written } from "./time.ts";
import { locale, t, told } from "./words.ts";

/** The hour results go out, where the site is. */
const HOUR = 8;
/** How long one that goes by itself waits, so that it can still be stopped, in seconds. */
const PAUSE = 1800;
/** How long before its due date a payment gets one, in days. */
const BEFORE = 7;
/** How long after an order with a post or an episode its last results wait, in days. */
const AFTER = 7;
/** How long after a request was answered an email about it is still news, in seconds. */
const NEWS = 2 * 86400;
/** How many times one is tried, and the least time between two, in seconds. */
const TRIES = 5;
const RETRY = 300;
/** How long one may wait for a mail service, and how long its words and address are kept, in seconds. */
const STALE = 3 * 86400;
const KEEP = 90 * 86400;
/** The most that are sent in one go. The trigger runs every minute. */
const TOGETHER = 10;
export const LONGEST_SUBJECT = 200;
export const LONGEST_TEXT = 10000;

/** An email there should be. */
interface Wanted {
	key: string;
	kind: Kind;
	site: Site;
	order?: Order;
	request?: SponsorRequest;
	/** Whether it is still worth writing when there is none yet. */
	fresh: boolean;
	/** The days a report is for. */
	days?: { starts: string; ends: string };
	/** What it is about, when an order has several. */
	creative?: number;
	part?: Part;
	invoice?: Billed;
	needs?: Need[];
}

/** An invoice or a credit note, as its email needs it. */
type Billed = Pick<Invoice, "id" | "order_id" | "site_id" | "kind" | "code" | "key" | "amount" | "currency" | "due" | "at">;

/** A short mark of what an ad says, so each wording is asked about once. */
const markOf = (ad: string): string => {
	let mark = 5381;
	for (let at = 0; at < ad.length; at++) mark = (Math.imul(mark, 33) ^ ad.charCodeAt(at)) >>> 0;
	return mark.toString(36);
};

/** The days an order's next report is for, on the day it is sent. */
export function reportDays(order: Order, today: string, after = 0): { starts: string; ends: string } | null {
	const yesterday = addDays(today, -1);
	const from = {
		weekly: new Date(`${today}T00:00:00Z`).getUTCDay() === 1 ? addDays(today, -7) : "",
		monthly: today.endsWith("-01") ? `${yesterday.slice(0, 8)}01` : "",
		end: order.ends !== "" && addDays(order.ends, after) === yesterday ? order.starts : "",
	}[order.reports];
	if (!from) return null;
	const days = shared(order, { starts: from, ends: yesterday });
	return days.starts > days.ends ? null : days;
}

/** On which days after a payment was due its sponsor is emailed. */
const stepsOf = (site: Site): number[] => (site.chase === "" ? [1] : site.chase.split(",").map(Number));

/** What belongs to one order, sorted once for all of them, so that the work grows with the orders and not with their square. */
function byOrder(all: Records, answers: Answer[]): (order: Order) => { its: Records; said: Answer[]; next: Order[] } {
	const under = <T>(some: T[], keysOf: (one: T) => number[]) => {
		const found = new Map<number, T[]>();
		for (const one of some) for (const key of new Set(keysOf(one))) found.get(key)?.push(one) ?? found.set(key, [one]);
		return found;
	};
	const ofOrder = (one: { order_id: number | null }) => [one.order_id ?? 0];
	const [flights, mentions, requests] = [under(all.flights, ofOrder), under(all.mentions, ofOrder), under(all.requests, ofOrder)];
	const next = under(all.orders, (one) => [one.follows]);
	const said = under(answers, (one) => [one.creative_id, one.became]);
	const [ads, answered] = [new Map(all.creatives.map((one, at) => [one.id, { one, at }])), new Map(answers.map((one, at) => [one, at]))];
	return (order) => {
		const [flown, posts] = [flights.get(order.id) ?? [], mentions.get(order.id) ?? []];
		const ids = [...new Set([...flown.flatMap((one) => adsOf(one).map((ad) => ad.creative)), ...posts.map((one) => one.creative_id)])];
		const creatives = ids
			.flatMap((id) => ads.get(id) ?? [])
			.sort((a, b) => a.at - b.at)
			.map(({ one }) => one);
		return {
			its: { ...all, orders: [order], flights: flown, mentions: posts, requests: requests.get(order.id) ?? [], creatives },
			// In the order they were read: the first is the latest.
			said: [...new Set(ids.flatMap((id) => said.get(id) ?? []))].sort((a, b) => (answered.get(a) ?? 0) - (answered.get(b) ?? 0)),
			next: next.get(order.id) ?? [],
		};
	};
}

/**
 * Every email there should be now. Pure.
 *
 * @param onTheWay The orders someone may just have paid, so that nobody is asked for money they sent.
 */
export function wanted(
	all: Records,
	answers: Answer[],
	now: number,
	onTheWay = new Set<number>(),
	invoices: Billed[] = [],
	notes: Note[] = [],
	changes: Pick<Amendment, "id" | "order_id" | "answered">[] = [],
): Wanted[] {
	const list: Wanted[] = [];
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	for (const invoice of invoices) {
		const [site, order] = [all.sites.find((one) => one.id === invoice.site_id), orders.get(invoice.order_id)];
		if (site?.letters && order) list.push({ key: `invoice:${invoice.id}`, kind: "invoice", site, order, invoice, fresh: invoice.at > now - NEWS });
	}
	for (const request of all.requests) {
		const site = all.sites.find((one) => one.id === request.site_id);
		if (!site?.letters || request.status === "new" || request.email === "") continue;
		if (request.status === "booked" && !orders.has(request.order_id ?? 0)) continue;
		list.push({ key: `answer:${request.id}:${request.status}`, kind: request.status, site, request, fresh: request.answered > now - NEWS });
	}
	const about = byOrder(all, answers);
	for (const order of all.orders) {
		const { its, said, next } = about(order);
		const site = siteOf(order, its);
		if (!site || order.kind === "house" || order.status === "cancelled") continue;
		const today = dayIn(now, site.time_zone);
		const mentioned = its.mentions.length > 0;
		if (order.reports && (mentioned || its.flights.length > 0) && order.status !== "draft" && hourIn(now, site.time_zone) >= HOUR) {
			// People still open an email or a post for some days after the last one.
			const days = reportDays(order, today, mentioned ? AFTER : 0);
			if (days) list.push({ key: `report:${order.id}:${order.reports}:${days.ends}`, kind: "report", site, order, days, fresh: true });
		}
		if (!site.letters) continue;
		// What they saw happen on their own page is no news.
		for (const one of changes.filter((each) => each.order_id === order.id))
			list.push({ key: `change:${one.id}`, kind: "change", site, order, fresh: one.answered > now - NEWS });
		const ads = adsIn(order, its);
		for (const ad of ads) {
			// Only the latest thing said here, and not once they answered it. The email doesn't say what it is.
			const talk = notes.filter((one) => one.order_id === order.id && one.creative_id === ad.id);
			const at = Math.max(
				0,
				...talk.filter((one) => one.side === "us").map((one) => one.at),
				...said.filter((one) => one.order_id === order.id && one.creative_id === ad.id).map((one) => one.answered),
			);
			if (at > 0 && !talk.some((one) => one.side === "sponsor" && one.at > at))
				list.push({ key: `talk:${order.id}:${ad.id}:${at}`, kind: "talk", site, order, creative: ad.id, fresh: at > now - NEWS });
		}
		const flights = its.flights.filter((one) => one.enabled);
		// Once it shows, it is late to ask.
		if ((order.status === "draft" && !lapsed(order, today)) || (order.status === "authorized" && order.starts > today)) {
			const needs = needsOf(order, its, said, today);
			if (remindable(order, needs, today)) list.push({ key: `ad:${order.id}:${order.ad_due}`, kind: "ad", site, order, needs, fresh: true });
			for (const ad of ads) {
				// A renewal of an ad they approved needs no second yes.
				const { good, change } = saidOf(ad, said);
				// What they wrote in their own request needs no yes.
				if (good || change || isOwn(order, ad, its.requests) || creativeProblems(ad).length > 0) continue;
				const mark = markOf(
					JSON.stringify([ad.format, ad.sponsored, ad.title, ad.desc, ad.ctatext, ad.url, ad.alt, ad.img, ad.icon, ...Object.values(ownOf(ad))]),
				);
				list.push({ key: `approve:${order.id}:${ad.id}:${mark}`, kind: "approve", site, order, creative: ad.id, fresh: true });
			}
		}
		if (order.status === "draft") continue;
		for (const part of onTheWay.has(order.id) ? [] : schedule(order).filter((one) => one.day !== "" && one.owed > 0)) {
			// Only the latest step, so one that still waits for the operator gives way to the next.
			const step = stepsOf(site).findLast((days) => today >= addDays(part.day, days));
			if (step !== undefined)
				list.push({
					...{ key: `late:${order.id}:${part.day}${step === 1 ? "" : `:${step}`}`, kind: "late", site, order, part },
					fresh: today <= addDays(part.day, step + 2),
				});
			else if (today <= part.day && today >= addDays(part.day, -BEFORE))
				list.push({ key: `pay:${order.id}:${part.day}`, kind: "pay", site, order, part, fresh: true });
		}
		if (flights.some((one) => ["Live", "Done for today"].includes(standing(one, its, now).state)))
			list.push({ key: `live:${order.id}`, kind: "live", site, order, fresh: true });
		if (order.status === "authorized" && flights.length > 0 && canRenew(order, today) && !renewed(order, next))
			list.push({ key: `renew:${order.id}:${order.ends}`, kind: "renew", site, order, fresh: true });
	}
	return list;
}

/** Who an email goes to: the sponsor's contacts it is for (`recipients()`), or whoever sent the request. */
function addressOf({ kind, order, request }: Wanted, all: Records): string {
	if (request) return request.email;
	const contact = all.sponsors.find((one) => one.id === order?.sponsor_id)?.contact ?? "";
	return recipients(contactsOf(contact), kind).join(", ") || (all.requests.find((one) => one.order_id === order?.id)?.email ?? "");
}

interface Words {
	subject: string;
	text: string;
	/** The key of the link that stops them. */
	stop?: string;
}

/** Write one. Null when it can't be: a link it needs was turned off. */
async function compose(db: D1Database, one: Wanted, all: Records, server: string, now: number, stripe: boolean): Promise<Words | null> {
	const { kind, site, order, request } = one;
	const name = site.name;
	const letter = (subject: string, parts: string[]): Words => ({
		subject,
		text: [t`Hello,`, ...parts.filter(Boolean), t`To answer, reply to this email.\n${name}`].join("\n\n"),
	});
	if (request) {
		const what = `“${request.package}”, ${span(request.starts, request.ends)}`;
		const booked = all.orders.find((each) => each.id === request.order_id);
		const held =
			booked?.status === "draft" ? t`Your ad doesn’t run yet.${booked.held_until ? t` Your days are held until ${written(booked.held_until)}.` : ""}` : "";
		const pays = booked && (booked.pay_url ? owing(booked, dayIn(now, site.time_zone)).owed > 0 : stripe && isPayableHere(booked, dayIn(now, site.time_zone)));
		const own = `${homeOf(site, server)}/${site.key}/sponsor/${request.key}`;
		const said = request.reply ? t`They wrote:\n${request.reply}` : "";
		return kind === "booked"
			? letter(t`${name} accepted your request`, [
					t`${name} accepted your request to sponsor them: ${what}.${held ? ` ${held}` : ""}`,
					said,
					pays ? t`You can pay on the page below.${booked.prepaid && booked.status === "draft" ? t` Your ad runs once it is paid.` : ""}` : "",
					t`This page always says where your booking stands. It is for you alone, because anyone who has its address can see it:\n${own}`,
				])
			: letter(t`Your request to sponsor ${name}`, [t`${name} can’t run this one: ${what}.`, said, t`Your request, for as long as it is kept:\n${own}`]);
	}
	if (!order) return null;
	const links = await linksOf(db, order.id);
	const home = homeFor(order, all, server);
	const page = links.order ? linkAddress(home, "order", links.order) : "";
	const results = links.results ? linkAddress(home, "results", links.results) : "";
	const dates = span(order.starts, order.ends);
	// Every website it is on. The email is signed by the one the order is kept with.
	const on = sayOn(order, all);
	if (kind === "approve") {
		const ad = all.creatives.find((each) => each.id === one.creative);
		// They can only answer on their page.
		if (!page || !ad) return null;
		return letter(t`Please look at your ad on ${on}`, [
			t`Your ad on ${on} is ready for you to look at. It is booked for ${dates}.`,
			[...(isWorded(ad.format) ? wordsIn(ad.format).map((name) => ad[name]) : [ad.sponsored]), ad.url].filter(Boolean).join("\n"),
			t`${order.ad_due >= dayIn(now, site.time_zone) ? t`Please answer by ${written(order.ad_due)}. ` : ""}Approve it, or ask for a change, on your private page:\n${page}#ad-${ad.id}`,
		]);
	}
	if (kind === "talk") {
		if (!page) return null;
		return letter(t`There is news about your ad on ${on}`, [
			t`${name} wrote something about your ad, or answered a change you asked for. Read it on your private page, and answer there:\n${page}#ad-${one.creative}`,
		]);
	}
	if (kind === "change") {
		if (!page) return null;
		return letter(t`About the change to your booking on ${on}`, [
			t`There is an answer about a change to your booking on ${on}. Read it on your private page:\n${page}#change`,
		]);
	}
	if (kind === "ad") {
		const today = dayIn(now, site.time_zone);
		return letter(t`Your ad on ${on} is needed by ${written(order.ad_due)}`, [
			t`Your ad on ${on} is booked for ${dates}. The last day for it is ${written(order.ad_due)}: ${timeLeft(order.ad_due, today)}.`,
			t`What is still missing:\n${lacking(one.needs ?? [])
				.map((need) => `- ${need.what === "approved" ? t`Your yes` : need.name}. ${need.says}`)
				.join("\n")}`,
			page ? t`Your private page shows the ad, and you can write it, change it and approve it there:\n${page}` : "",
			t`A picture can be sent as an answer to this email.`,
		]);
	}
	if (kind === "pay" || kind === "late") {
		const { day, owed: units } = one.part as Part;
		const owed = priceIn(units, order.currency);
		return letter(kind === "pay" ? t`Payment for your ad on ${on}, due ${written(day)}` : t`Payment for your ad on ${on} was due ${written(day)}`, [
			`${kind === "pay" ? t`${owed} for your ad on ${on} (${dates}) is due on ${written(day)}.` : t`${owed} for your ad on ${on} (${dates}) was due on ${written(day)}.`}${order.reference ? t` The reference is ${order.reference}.` : ""}`,
			page && (order.pay_url || (stripe && isPayableHere(order, dayIn(now, site.time_zone)))) ? t`You can pay from your private page:\n${page}` : "",
			kind === "late" ? t`If you have paid it already, reply and say so.` : "",
		]);
	}
	if (one.invoice) {
		const { kind: what, code, key, amount, currency, due } = one.invoice;
		const said = priceIn(amount, currency);
		return letter(what === "invoice" ? t`Invoice ${code} from ${name}` : t`Credit note ${code} from ${name}`, [
			what === "invoice"
				? t`Here is invoice ${code}, for your ad on ${on} (${dates}). It comes to ${said}${due ? t`, and is due on ${written(due)}` : ""}.`
				: t`Here is credit note ${code}. It takes ${said} off an invoice for your ad on ${on} (${dates}).`,
			t`Read it, print it or save it as a PDF. You can pass this link on:\n${invoiceAddress(home, key ?? "")}`,
		]);
	}
	if (kind === "live")
		return letter(t`Your ad on ${on} is live`, [
			t`Your ad is showing on ${on}: ${dates}.`,
			results ? t`How it is doing, day by day. You can pass this link on:\n${results}` : "",
			page ? t`Where your booking stands, for you alone:\n${page}` : "",
		]);
	if (kind === "renew")
		return letter(t`Keep your place on ${on}?`, [
			t`Your ad on ${on} runs until ${written(order.ends)}.`,
			t`If you want to go on, you come first: the days after it aren’t offered to anyone else until ${written(renewsUntil(order))}.`,
			page ? t`Book the same again on your private page:\n${page}` : t`Reply to this email to keep them.`,
			results ? t`How it is doing so far:\n${results}` : "",
		]);
	return report(db, one, order, all, results, home, now, letter);
}

/** An order's results for some days, and since it started. */
async function report(
	db: D1Database,
	{ site, days }: Wanted,
	order: Order,
	all: Records,
	results: string,
	server: string,
	now: number,
	letter: (subject: string, parts: string[]) => Words,
): Promise<Words | null> {
	if (!days) return null;
	const its = "flight_id IN (SELECT id FROM flights WHERE order_id = ?1)";
	const read = (what: string) => db.prepare(what).bind(order.id, days.starts, days.ends);
	const sums = "SELECT placement_id, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks, SUM(hosted) AS hosted FROM totals WHERE";
	const [some, whole, left] = await db.batch([
		read(`${sums} day BETWEEN ?2 AND ?3 AND ${its} GROUP BY placement_id`),
		read(`${sums} ?2 <> '' AND day <= ?3 AND ${its} GROUP BY placement_id`),
		read(`SELECT reason, SUM(refused) AS refused FROM refused WHERE day BETWEEN ?2 AND ?3 AND ${its} GROUP BY reason ORDER BY refused DESC`),
	]);
	type Did = { placement_id: number; served: number; seen: number; clicks: number; hosted: number };
	const inEmails = new Set(all.placements.filter((one) => isEmail(one.position)).map((one) => one.id));
	const flights = all.flights.filter((one) => one.order_id === order.id);
	const placed = flights.length > 0;
	const onlyEmails = placed && flights.every((one) => inEmails.has(one.placement_id));
	/** What it did on the website, and in emails, where a picture is loaded and nothing is seen. */
	const split = (rows: unknown[]) => {
		const did = rows as Did[];
		return { web: did.filter((one) => !inEmails.has(one.placement_id)), mail: did.filter((one) => inEmails.has(one.placement_id)) };
	};
	const onWebsite = (rows: Did[]) => {
		const { served, seen, clicks } = sum(rows);
		const line = (label: string, many: number) => `${label}: ${many.toLocaleString(locale())}${served > 0 ? ` (${percent(many, served)})` : ""}`;
		return t`Served: ${served.toLocaleString(locale())}\n${line(t`Seen`, seen)}\n${line(t`Clicks`, clicks)}`;
	};
	const [these, since] = [split(some.results), split(whole.results)];
	const web = !onlyEmails || since.web.length > 0;
	const mail = onlyEmails || since.mail.length > 0;
	const say = (did: ReturnType<typeof split>) =>
		[web ? `${links.length > 0 || mail ? t`On the website\n` : ""}${onWebsite(did.web)}` : "", mail ? saidInEmails(sum(did.mail)) : ""]
			.filter(Boolean)
			.join("\n\n");
	const stop = newKey();
	const ran = { served: sum(some.results as Did[]).served, hosted: (some.results as Did[]).reduce((so, one) => so + one.hosted, 0) };
	const first = days.starts === order.starts;
	// They are told as a whole each time: a post is read in a day or two, and its clicks belong together.
	const links = await tracked(db, { order: order.id }, "", dayIn(now, site.time_zone));
	const link = (one: Tracked) => {
		const people = [one.reach && t`reached ${one.reach.toLocaleString(locale())}`];
		const clicks = `${one.clicks === 1 ? t`about 1 click` : t`about ${one.clicks.toLocaleString(locale())} clicks`}${one.automatic > 0 ? t`, and ${one.automatic.toLocaleString(locale())} more that look automatic` : ""}`;
		return `${one.name}, ${written(one.day)}: ${[...people, clicks].filter(Boolean).join(", ")}`;
	};
	const on = sayOn(order, all);
	const words = letter(t`Your ad on ${on}: ${span(days.starts, days.ends)}`, [
		t`How your ad did on ${on}, ${span(days.starts, days.ends)}:`,
		placed ? say(these) : "",
		first || !placed ? "" : t`Since it started on ${written(order.starts)}:\n${say(since)}`,
		links.length > 0 ? t`In posts and episodes, so far\n${links.map(link).join("\n")}` : "",
		results ? t`Day by day. You can pass this link on:\n${results}` : "",
		placed
			? [web ? told(NOTE) : "", mail ? told(MAIL_NOTE) : "", leftOut(left.results as Report["refused"]), fromHosts(ran.hosted, ran.served)]
					.filter(Boolean)
					.join(" ")
			: "",
		links.length > 0 ? told(CLICKS_NOTE) : "",
	]);
	if (order.reports === "end") return words;
	return {
		...words,
		stop,
		text: t`${words.text}\n\nYou get this every ${order.reports === "weekly" ? t`week` : t`month`} while your ad runs. To stop it:\n${server}/stop/${stop}`,
	};
}

/**
 * Write what should be written, and drop what no longer should be.
 *
 * When a site turns its emails on, whatever already happened stays without
 * one: a sponsor isn't told today what they have known for weeks.
 *
 * @param told Whether the operator is looking, so needs no email that one waits.
 */
export async function correspond(db: D1Database, now: number, told = false): Promise<void> {
	await ready(db);
	const { on, server } = (await db
		.prepare(
			`SELECT EXISTS (SELECT 1 FROM sites WHERE letters <> '') OR EXISTS (SELECT 1 FROM orders WHERE reports <> '') OR EXISTS (SELECT 1 FROM letters WHERE status IN ('draft', 'waiting')) AS "on",
			(SELECT value FROM meta WHERE key = 'server') AS server`,
		)
		.first<{ on: number; server: string | null }>()) as { on: number; server: string | null };
	// Kept for the privacy policy's sake, whether or not emails are still on. The plus keeps SQLite from finding them by status, which is nearly all of them.
	await db
		.prepare(
			// One that nobody sent in all that time is left out.
			"UPDATE letters SET address = '', subject = '', text = '', returned = '', error = '', status = CASE status WHEN 'draft' THEN 'skipped' ELSE status END WHERE at < ? AND +status IN ('sent', 'failed', 'skipped', 'draft') AND (address <> '' OR text <> '')",
		)
		.bind(now - KEEP)
		.run();
	if (!on || !server) return;
	const { results: invoices } = await db
		.prepare(
			`SELECT id, order_id, site_id, kind, code, key, amount, currency, due, at FROM invoices WHERE key IS NOT NULL
			AND (id > (SELECT COALESCE(MAX(id), 0) - 200 FROM invoices) AND at > ? OR id IN (SELECT CAST(substr(key, 9) AS INTEGER) FROM letters WHERE status IN ('draft', 'waiting') AND kind = 'invoice'))`,
		)
		.bind(now - NEWS)
		.all<Billed>();
	// One that waits stays for as long as it is true, so what it is about is read however long ago that was.
	const { results: waiting } = await db
		.prepare("SELECT key, kind, order_id, request_id FROM letters WHERE status IN ('draft', 'waiting')")
		.all<Pick<Letter, "kind" | "order_id" | "request_id"> & { key: string }>();
	const all = await load(db, {
		now,
		current: true,
		owed: true,
		ids: { orders: [...invoices, ...waiting].map((one) => one.order_id), requests: waiting.map((one) => one.request_id) },
	});
	const [answers, begun, brought, talk, changes] = await db.batch([
		asking(
			db,
			all.creatives.map((one) => one.id),
			50000,
		),
		db.prepare("SELECT key FROM meta WHERE key LIKE 'letters:%'"),
		db.prepare("SELECT o.value AS id FROM imports, json_each(NULLIF(imports.made, ''), '$.orders') o WHERE imports.done > 0"),
		db
			.prepare("SELECT * FROM ad_notes WHERE order_id IN (SELECT value FROM json_each(?1)) AND at > ?2 OR order_id IN (SELECT value FROM json_each(?3))")
			.bind(
				JSON.stringify(all.orders.map((one) => one.id)),
				now - NEWS,
				JSON.stringify(waiting.filter((one) => one.kind === "talk").map((one) => one.order_id)),
			),
		db
			.prepare(
				"SELECT id, order_id, answered FROM order_changes WHERE status IN ('done', 'dropped') AND tell = 1 AND (answered > ?1 OR id IN (SELECT value FROM json_each(?2)))",
			)
			.bind(now - NEWS, JSON.stringify(waiting.filter((one) => one.kind === "change").map((one) => Number(one.key.split(":")[1])))),
	]);
	const stripe = (await payAccount(db)) !== null;
	const imported = new Set((brought.results as { id: number }[]).map((one) => one.id));
	// An ad from another ad server has run already, and an order that was over there is nothing new to its sponsor.
	const old = ({ kind, order }: Wanted) => order !== undefined && imported.has(order.id) && (kind === "approve" || order.status === "completed");
	const list = wanted(all, answers.results as Answer[], now, await onTheWay(db, now), invoices, talk.results as Note[], changes.results as Amendment[]);
	// Every one ever written has a row, so only those that matter now are read.
	const { results: before } = await db
		.prepare(
			`SELECT key, kind, order_id, status FROM letters WHERE status IN ('draft', 'waiting')
			UNION SELECT key, kind, order_id, status FROM letters WHERE key IN (SELECT value FROM json_each(?))`,
		)
		.bind(JSON.stringify(list.map((one) => one.key)))
		.all<Pick<Letter, "kind" | "order_id" | "status"> & { key: string }>();
	const keys = new Set(before.map((one) => one.key));
	const started = new Set((begun.results as { key: string }[]).map((one) => one.key));
	const isNew = (site: Site) => !started.has(`letters:${site.id}`);

	const steps: D1PreparedStatement[] = [];
	for (const site of all.sites) {
		const key = `letters:${site.id}`;
		if (site.letters && isNew(site)) steps.push(db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(key, String(now)));
		if (!site.letters && started.has(key)) steps.push(db.prepare("DELETE FROM meta WHERE key = ?").bind(key));
	}
	const still = new Set(list.map((one) => one.key));
	for (const one of before) {
		if (one.status !== "draft" && one.status !== "waiting") continue;
		// A report's day passes while it waits, and the report is still good.
		const good = one.kind === "report" ? all.orders.some((order) => order.id === one.order_id && order.reports) : still.has(one.key);
		if (!good) steps.push(db.prepare("DELETE FROM letters WHERE key = ? AND status IN ('draft', 'waiting')").bind(one.key));
	}
	for (const one of list) {
		if (keys.has(one.key) || !one.fresh) continue;
		const past = one.kind !== "report" && (isNew(one.site) || old(one));
		const words = past ? { subject: "", text: "" } : await speaking(one.site, () => compose(db, one, all, server, now, stripe));
		if (!words) continue;
		const address = past ? "" : addressOf(one, all);
		const itself = one.kind === "report" || one.site.letters === "auto";
		const status = past ? "skipped" : !itself ? "draft" : address ? "waiting" : "failed";
		steps.push(
			db
				.prepare(
					"INSERT INTO letters (key, kind, order_id, request_id, site_id, at, address, subject, text, status, next, error, stop) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
				)
				.bind(
					...[
						one.key,
						one.kind,
						one.order?.id ?? one.request?.order_id ?? 0,
						one.request?.id ?? 0,
						one.site.id,
						now,
						address,
						words.subject,
						words.text,
						status,
					],
					...[one.kind === "report" ? now : now + PAUSE, past || address ? "" : NOBODY, ("stop" in words && words.stop) || ""],
				),
		);
		if (!told && (status === "draft" || status === "failed"))
			steps.push(
				alerting(
					db,
					{
						subject: status === "draft" ? "An email to a sponsor waits for you" : "An email to a sponsor couldn’t be sent",
						text: `${LETTERS[one.kind]}${one.order ? `, order #${one.order.id}` : ""}. ${status === "draft" ? "Read it, then send it or leave it" : NOBODY}: ${server}/_emdash/admin/plugins/flight/letters`,
					},
					now,
				),
			);
	}
	if (steps.length > 0) await db.batch(steps);
}

const NOBODY = "There is no email address to write to. Fill it in here, and add it to the sponsor’s contacts for the next one.";

/** Whether an email to a sponsor is due. */
export async function letterDue(db: D1Database, now: number): Promise<boolean> {
	await ready(db);
	return (await db.prepare("SELECT 1 FROM letters WHERE status = 'waiting' AND next <= ? LIMIT 1").bind(now).first()) !== null;
}

/** What a mail service said, in words where they are known, and whether trying again can help. */
function whyNot(error: unknown): { said: string; final: boolean } {
	const all: string[] = [];
	for (let one = error; one && all.length < 6; one = (one as { cause?: unknown }).cause)
		all.push(`${(one as { code?: unknown }).code ?? ""} ${one instanceof Error ? one.message : String(one)}`.trim());
	// It is kept and sent on for longer than the address is.
	const said = all.join(" ").replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, "the address");
	if (/E_RECIPIENT_SUPPRESSED/.test(said))
		return {
			said: "An earlier email to this address came back, or was marked as spam, so Cloudflare no longer sends to it. Ask the sponsor for another one.",
			final: true,
		};
	if (/E_RECIPIENT_(PLAN_RESTRICTED|NOT_ALLOWED)/.test(said))
		return { said: "Cloudflare only sends to people outside your account on its Workers Paid plan, or once your domain is set up for sending.", final: true };
	return { said: said.slice(0, 300) || "The mail service gave no reason.", final: /E_VALIDATION_ERROR|E_DELIVERY_FAILED/.test(said) };
}

/**
 * Orders whose sponsor may just have paid: the bank still sends the money, or
 * the page to pay on was open lately and Stripe wasn't asked yet, or can't be.
 */
async function onTheWay(db: D1Database, now: number): Promise<Set<number>> {
	const { results } = await db
		.prepare(
			`SELECT DISTINCT order_id FROM checkouts WHERE status = 'sent'
			OR (status = 'open' AND session <> '' AND (ends > ? OR EXISTS (SELECT 1 FROM pay_accounts WHERE tries > 0 OR error <> '')))`,
		)
		.bind(now - 3600)
		.all<{ order_id: number }>();
	return new Set(results.map((one) => one.order_id));
}

/** Look at emails about money once more right before they go: some were written half an hour ago, and it may be paid since. */
async function stillOwed(db: D1Database, now: number): Promise<void> {
	const { results } = await db
		.prepare("SELECT id, key, order_id FROM letters WHERE status = 'waiting' AND next <= ? AND kind IN ('pay', 'late')")
		.bind(now)
		.all<{ id: number; key: string; order_id: number }>();
	if (results.length === 0) return;
	const [{ orders }, sent] = await Promise.all([load(db, { now, ids: { orders: results.map((one) => one.order_id) } }), onTheWay(db, now)]);
	const steps = results.flatMap(({ id, key, order_id }) => {
		const order = orders.find((one) => one.id === order_id);
		const owed = order && schedule(order).some((one) => one.day === key.split(":")[2] && one.owed > 0);
		if (!owed) return db.prepare("DELETE FROM letters WHERE id = ? AND status = 'waiting'").bind(id);
		return sent.has(order_id) ? db.prepare("UPDATE letters SET next = ? WHERE id = ? AND status = 'waiting'").bind(now + PAUSE, id) : [];
	});
	if (steps.length > 0) await db.batch(steps);
}

/** Tell the administrators of a payment that is late for as many days as its site says, once for each. */
export async function tellLate(db: D1Database, now: number): Promise<void> {
	await ready(db);
	if (!(await db.prepare("SELECT 1 FROM sites WHERE chase_tell > 0 LIMIT 1").first())) return;
	const [all, sent, told] = await Promise.all([
		load(db, { now, owed: true }),
		onTheWay(db, now),
		db.prepare("SELECT key FROM meta WHERE key LIKE 'late:%'").all<{ key: string }>(),
	]);
	const before = new Set(told.results.map((one) => one.key));
	const still = new Set<string>();
	const steps: D1PreparedStatement[] = [];
	for (const order of all.orders) {
		const site = siteOf(order, all);
		if (!site || site.chase_tell === 0 || order.status === "draft") continue;
		const today = dayIn(now, site.time_zone);
		for (const part of schedule(order)) {
			if (part.owed === 0 || part.day === "" || today < addDays(part.day, site.chase_tell)) continue;
			const key = `late:${order.id}:${part.day}`;
			still.add(key);
			if (before.has(key) || sent.has(order.id)) continue;
			const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id)?.name ?? "A sponsor";
			steps.push(
				db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(key, String(now)),
				alerting(
					db,
					{
						subject: `${sponsor} still owes ${priceIn(part.owed, order.currency)}`,
						text: `It was due on ${written(part.day)}, for order #${order.id} on ${sayOn(order, all)}. The ad goes on until you pause the order. If it was paid another way, record it on the order’s screen, under Payments.`,
					},
					now,
				),
			);
		}
	}
	// What was paid is forgotten.
	for (const key of before) if (!still.has(key)) steps.push(db.prepare("DELETE FROM meta WHERE key = ?").bind(key));
	if (steps.length > 0) await db.batch(steps);
}

/** Send what is due. What can't be sent is tried again, less and less often, and then the operator is told. */
/** What a letter says of itself from when it is taken until what became of it is written down. */
const UNSURE =
	"It was handed to the email service, and then your server couldn’t write down what became of it. It may have arrived. Try again only if the sponsor didn’t get it.";

export async function sendLetters(db: D1Database, mailer: Mailer, now: number): Promise<void> {
	await ready(db);
	const failed = (id: number, why: string, subject = "An email to a sponsor couldn’t be sent") => [
		db.prepare("UPDATE letters SET status = 'failed', error = ? WHERE id = ? AND status = 'waiting'").bind(why, id),
		alerting(db, { subject, text: `${why}\n\nIt is in the Outbox in the admin, where you can change it and try again.` }, now),
	];
	const { results: old } = await db
		.prepare("SELECT id, error FROM letters WHERE status = 'waiting' AND (at < ?1 OR (error = ?2 AND next <= ?3)) LIMIT 50")
		.bind(now - STALE, UNSURE, now)
		.all<{ id: number; error: string }>();
	if (old.length > 0)
		await db.batch(
			old.flatMap(({ id, error }) =>
				error === UNSURE
					? failed(id, UNSURE, "An email to a sponsor may not have arrived")
					: failed(id, "It waited for three days and couldn’t be sent, so it may be out of date."),
			),
		);
	if (!mailer.isAvailable()) return;
	await stillOwed(db, now);
	// Taken before they are sent, so a second trigger at the same time finds none. One whose end nobody wrote down isn't sent twice.
	const { results } = await db
		.prepare(
			`UPDATE letters SET tries = tries + 1, error = ?2, next = ?1 + ${RETRY} * (1 << MIN(tries, 6)) WHERE id IN (SELECT id FROM letters WHERE status = 'waiting' AND next <= ?1 ORDER BY next LIMIT ${TOGETHER})
			RETURNING id, address, subject, text, tries, (SELECT reply_to FROM sites WHERE id = site_id) AS reply_to`,
		)
		.bind(now, UNSURE)
		.all<Pick<Letter, "id" | "address" | "subject" | "text"> & { tries: number; reply_to: string | null }>();
	const lost: unknown[] = [];
	for (const { id, address, subject, text, tries, reply_to: replyTo } of results) {
		try {
			if (!replyTo) {
				await db.batch(failed(id, "The site has no address for replies. Add it on the site’s screen."));
				continue;
			}
			try {
				const [to, ...cc] = address.split(", ");
				await mailer.send({ to, ...(cc.length > 0 ? { cc } : {}), replyTo, subject, text }, "flight");
			} catch (error) {
				console.error("[flight] An email to a sponsor couldn't be sent:", error);
				const { said, final } = whyNot(error);
				if (final || tries >= TRIES) await db.batch(failed(id, said));
				else await db.prepare("UPDATE letters SET error = ? WHERE id = ?").bind(said, id).run();
				continue;
			}
			await db.prepare("UPDATE letters SET status = 'sent', sent = ?, error = '' WHERE id = ?").bind(now, id).run();
		} catch (error) {
			// The others were taken too, so they have their turn.
			lost.push(error);
		}
	}
	if (lost.length > 0) throw lost[0];
}

const OPEN = "status IN ('draft', 'waiting', 'failed')";
/** One that came back can be sent again, to another address. */
const AGAIN = `(${OPEN} OR (status = 'sent' AND returned <> ''))`;
const GONE = "That email was sent, or isn’t needed any more.";

/** Send one as the operator wants it to read. The trigger does it within a minute. */
export async function sendLetter(db: D1Database, id: number, words: { address: string; subject: string; text: string }, now: number): Promise<void> {
	await ready(db);
	const address = addressesIn(words.address)?.join(", ");
	const [subject, text] = [words.subject.replace(/\s+/g, " ").trim(), words.text.replace(/\r\n?/g, "\n").trim()];
	if (!address) throw new Problem(`Use an email address, such as name@example.com, or up to ${MOST_PEOPLE} with commas between.`);
	if (subject === "" || text === "") throw new Problem("The email needs a subject and some words.");
	const blank = blankIn(subject) ?? blankIn(text);
	if (blank) throw new Problem(`“${blank}” still stands where something of this order goes. Write it, or take it out.`);
	if (subject.length > LONGEST_SUBJECT || text.length > LONGEST_TEXT)
		throw new Problem(`Use ${LONGEST_SUBJECT} characters or fewer in the subject, and ${LONGEST_TEXT.toLocaleString("en-US")} in the email.`);
	const { meta } = await db
		.prepare(
			`UPDATE letters SET address = ?, subject = ?, text = ?, status = 'waiting', at = ?, next = ?, tries = 0, error = '', returned = '' WHERE id = ? AND ${AGAIN}`,
		)
		.bind(address, subject, text, now, now, id)
		.run();
	if (meta.changes === 0) throw new Problem(GONE);
}

/** Leave one unsent. */
export async function skipLetter(db: D1Database, id: number): Promise<void> {
	await ready(db);
	const { meta } = await db.prepare(`UPDATE letters SET status = 'skipped', address = '', subject = '', text = '' WHERE id = ? AND ${OPEN}`).bind(id).run();
	if (meta.changes === 0) throw new Problem(GONE);
}

/** The order whose reports a link stops, and whether it still gets them. */
export async function stoppable(db: D1Database, key: string): Promise<{ order: number; on: boolean; site: number } | null> {
	await ready(db);
	const found = await db
		.prepare("SELECT o.id, o.reports, l.site_id FROM letters l JOIN orders o ON o.id = l.order_id WHERE l.stop = ? AND l.stop <> ''")
		.bind(key)
		.first<{ id: number; reports: string; site_id: number }>();
	return found && { order: found.id, on: found.reports !== "", site: found.site_id };
}

/** Stop an order's reports, as its sponsor asked. */
export async function stopReports(db: D1Database, order: number, now: number): Promise<void> {
	await ready(db);
	await db.batch([
		db.prepare("UPDATE orders SET reports = '' WHERE id = ? AND reports <> ''").bind(order),
		db
			.prepare(
				"INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, 'The sponsor', 'link', 'order', ?, 'Results by email stopped' WHERE changes() > 0",
			)
			.bind(now, order),
		alerting(
			db,
			{ subject: `A sponsor stopped their results by email (order #${order})`, text: "They used the link in the email. Everything else goes on as it was." },
			now,
		),
		db.prepare("DELETE FROM letters WHERE order_id = ? AND kind = 'report' AND status = 'waiting'").bind(order),
	]);
}
