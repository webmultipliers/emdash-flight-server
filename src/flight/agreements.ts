/**
 * Insertion orders: one order written down for its sponsor's finance
 * department, with both parties, the places, the days, the price and the
 * terms. The sponsor accepts it on their private page by typing their name,
 * and the exact words are kept with that name and the time.
 *
 * Until then it is written from the order each time it is read, so nobody
 * accepts words that no longer hold. An accepted one never changes. When what
 * was sold does, the page asks for a new one, and the old one stays.
 */

import { alerting } from "./alerts.ts";
import { answerable } from "./approvals.ts";
import { voiceOf } from "./engine.ts";
import { lapsed, partsOf, priceIn, renewTime } from "./orders.ts";
import { isPaid, PAID_BY, pricedLines, sumOf } from "./prices.ts";
import { clean } from "./requests.ts";
import { ready } from "./schema.ts";
import { named, where } from "./screens/shared.ts";
import type { Site } from "./sites.ts";
import { type Actor, type Flight, type Mention, type Order, Problem, type Records, sayOn, siteOf, type Values } from "./store.ts";
import { dayIn, span, written } from "./time.ts";
import type { Aims } from "./pages.ts";
import { asWords, locale, t, told } from "./words.ts";

/** The longest each party and a typed name can be, in characters. */
export const LONGEST = { party: 500, name: 100 };

/** Whom an order's document names, once the operator asks for an acceptance. */
export interface Ask {
	order_id: number;
	site_id: number;
	publisher: string;
	sponsor: string;
	at: number;
}

/** One that was accepted. */
export interface Agreement {
	id: number;
	order_id: number;
	/** What it says, as JSON, exactly as it was accepted, and the SHA-256 of that. */
	words: string;
	hash: string;
	/** What was sold then, to tell whether it changed since. */
	deal: string;
	/** Who typed their name, and when. The name is empty once personal details were removed. */
	name: string;
	at: number;
	/** Whether personal details were taken out of it, so that its words no longer give its hash. */
	cleared: number;
}

/** What a document says. */
export interface Words {
	number: string;
	site: string;
	publisher: string;
	sponsor: string;
	lines: [string, string][];
	price: string;
	terms: string;
	/** What it is, and what it isn't. */
	says: string[];
}

export const part = (voice: number, whole: boolean): string =>
	`${voice > 0 ? t`${voice}% of the views` : t`Taking turns with other sponsors`}${whole ? t`, with no other sponsor on the page` : ""}`;
export const renewing = (days: number): string =>
	days > 0 ? t`${days === 1 ? t`1 day` : t`${days} days`} to renew before others are offered the days after these` : "";
export const UNPRICED = asWords("To be agreed");
const MENTIONED: Record<string, string> = asWords({ post: "Sponsored post", episode: "Podcast episode" });

/** What is in an order as it was agreed: its flights that are on, and its mentions. One it got later, on a website that joined the network, is no part of that. */
export function soldIn(order: Order, { flights, mentions }: Pick<Records, "flights" | "mentions">): { flights: Flight[]; mentions: Mention[] } {
	const its = <T extends { id: number; order_id: number }>(some: T[]) => some.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id);
	return { flights: its(flights).filter((one) => one.enabled && !one.joined), mentions: its(mentions) };
}

export const orderPrice = (order: Order): string =>
	order.kind === "comp"
		? order.trade
			? t`No money. In return: ${order.trade}`
			: t`Free`
		: order.amount === null
			? told(UNPRICED)
			: priceIn(order.amount, order.currency);

/** When an order is paid, and in which parts. */
function paidHow(order: Order): string {
	const parts = order.kind === "paid" ? partsOf(order) : [];
	const before = order.prepaid ? (order.deposit && parts.length > 0 ? t`The first part before the ad runs` : t`Before the ad runs`) : "";
	if (parts.length > 0) return [before, ...parts.map(([day, amount]) => t`${priceIn(amount, order.currency)}, due ${written(day)}`)].filter(Boolean).join("\n");
	return [before, order.due ? t`Due ${written(order.due)}` : ""].filter(Boolean).join(". ");
}

/**
 * What each line costs, as its sponsor reads it, or null where they read the
 * total alone. That is also so where a flight that is turned off has a part of
 * the price: what is shown always adds up to the total. One line alone beside
 * others that are traded or free costs what the order does.
 */
function linePrices(
	order: Order,
	all: Records,
): {
	said: (one: Flight | Mention) => string;
	costs: (one: Flight | Mention) => number | null;
	sold: (number | null)[];
} | null {
	const { flights, mentions } = soldIn(order, all);
	const lines = [...flights, ...mentions];
	const bought = lines.filter((one) => isPaid(order, one));
	const costs = (one: Flight | Mention) =>
		!isPaid(order, one) ? null : lines.length > 1 && bought.length === 1 && one.price === null && order.kind === "paid" ? order.amount : one.price;
	if (!pricedLines(order, all) && !(bought.length < lines.length && bought.length === 1 && bought[0].price === null)) return null;
	const sold = lines.map(costs);
	if (order.amount === null || sumOf(sold.map((amount) => ({ amount: amount ?? 0 }))) !== order.amount) return null;
	return {
		said: (one) => {
			const amount = costs(one);
			return amount === null ? "" : priceIn(amount, order.currency);
		},
		costs,
		sold,
	};
}

/** What a line that isn't paid is instead, as its sponsor reads it. Never what it would have cost. */
const swap = (order: Order, one: Flight | Mention): string => (isPaid(order, one) ? "" : told(PAID_BY[one.pays]));

/** The prices of an order's lines for its sponsor's own page, the total last. None where it has one price. */
export function pricesTold(order: Order, all: Records): [string, string][] {
	const prices = linePrices(order, all);
	const { flights, mentions } = soldIn(order, all);
	if (!prices && [...flights, ...mentions].every((one) => isPaid(order, one))) return [];
	const name = named(all);
	const cost = (one: Flight | Mention) => prices?.costs(one) ?? null;
	// A break makes two flights of one, which is still one line to its sponsor.
	const spots = new Map<number, number>();
	const swapped = new Map<string, [string, string]>();
	for (const one of flights) {
		const amount = cost(one);
		if (amount !== null) spots.set(one.placement_id, (spots.get(one.placement_id) ?? 0) + amount);
		if (swap(order, one)) swapped.set(`${one.placement_id} ${one.pays}`, [placeNamed(one.placement_id, flights, all), swap(order, one)]);
	}
	return [
		...[...spots].map(([id, amount]): [string, string] => [placeNamed(id, flights, all), priceIn(amount, order.currency)]),
		...swapped.values(),
		...mentions.map((one): [string, string] => [name.mention(one), swap(order, one) || (prices?.said(one) ?? "")]).filter(([, said]) => said !== ""),
		[t`Total`, orderPrice(order)],
	];
}

/** What a placement is called to a sponsor: with its website where their flights are on several. */
function placeNamed(id: number, flights: Flight[], all: Records): string {
	const spot = (which: number) => all.placements.find((one) => one.id === which);
	const several = new Set(flights.map((one) => spot(one.placement_id)?.site_id)).size > 1;
	const its = spot(id);
	return (several && its ? named(all).placement(its) : its?.name) ?? t`A placement`;
}

/** What an order says to its sponsor, line by line. It holds nothing from the operator's own lists. A bill has only what is paid, and `taxed` follows each of its prices. */
export function orderLines(order: Order, all: Records, bill?: { taxed: string }): [string, string][] {
	const sold = soldIn(order, all);
	const [flights, mentions] = bill
		? [sold.flights.filter((one) => isPaid(order, one)), sold.mentions.filter((one) => isPaid(order, one))]
		: [sold.flights, sold.mentions];
	const traded = !bill && [...flights, ...mentions].some((one) => !isPaid(order, one) && one.pays === "trade");
	const prices = linePrices(order, all);
	const cost = (one: Flight | Mention) => {
		const said = prices?.said(one);
		return said ? said + (bill?.taxed ?? "") : swap(order, one);
	};
	const name = named(all);
	const long = order.ends === "" ? 0 : Math.round((Date.parse(order.ends) - Date.parse(order.starts)) / 86400000) + 1;
	return [
		[t`Dates`, span(order.starts, order.ends)] as [string, string],
		...flights.map((one): [string, string] => {
			const [starts, ends] = [one.starts > order.starts ? one.starts : order.starts, [one.ends, order.ends].filter(Boolean).sort()[0] ?? ""];
			return [
				placeNamed(one.placement_id, flights, all),
				[
					part(voiceOf(one), order.whole === 1),
					where(one, all, true),
					starts === order.starts && ends === order.ends ? "" : span(starts, ends),
					one.goal > 0 ? t`Until it was served ${one.goal.toLocaleString(locale())} times` : "",
					cost(one),
				]
					.filter(Boolean)
					.join("\n"),
			];
		}),
		...mentions.map((one): [string, string] => [told(MENTIONED[one.kind]) || t`Mention`, [name.mention(one), cost(one)].filter(Boolean).join("\n")]),
		[t`Network`, order.network && !bill ? t`Also on websites that are added while it runs, at no extra cost` : ""] as [string, string],
		[t`Label`, order.political ? t`Political advertisement, with a public notice that names who pays, how much and for what` : ""] as [string, string],
		[t`In return`, traded ? order.trade : ""] as [string, string],
		[t`Payment`, paidHow(order)] as [string, string],
		[t`Renewing`, flights.length > 0 && long > 0 ? renewing(renewTime(long, order.renew_days)) : ""] as [string, string],
	].filter(([, said]) => said !== "");
}

/**
 * What was sold, to compare: only what a sponsor would ask about again. A new
 * name for a placement, other terms for new sponsors or another ad change nothing here.
 */
export function dealOf(order: Order, all: Records): string {
	const { flights, mentions } = soldIn(order, all);
	const prices = linePrices(order, all);
	const aside = [...flights, ...mentions].map((one) => swap(order, one) && one.pays);
	return JSON.stringify([
		[
			order.sponsor_id,
			order.kind,
			order.starts,
			order.ends,
			order.amount,
			order.currency,
			order.whole,
			order.prepaid,
			order.due,
			order.renew_days,
			...(order.kind === "comp" && order.trade ? [order.trade] : []),
			...(partsOf(order).length > 0 ? [order.parts, order.deposit] : []),
			...(order.political ? ["political"] : []),
			...(order.network ? ["network"] : []),
		],
		flights.map((one) => [
			...[one.placement_id, voiceOf(one), one.starts, one.ends, one.goal],
			...[one.pages, one.except_pages, one.devices, one.countries, one.hours],
			// Only where there is something, so that what was accepted before these existed stays accepted.
			...["regions", "cities", "languages", "sources", "data", "clock"].map((name) => one[name as keyof Aims]).flatMap((each, at) => (each ? [at, each] : [])),
		]),
		mentions.map((one) => [one.kind, one.name, one.day]),
		// Only where there are some, so that what was accepted without them stays accepted.
		...(prices ? [prices.sold] : []),
		...(aside.some(Boolean) ? [aside, order.trade] : []),
	]);
}

/** Why an order can't have a document, or empty. */
function unfit(order: Order, all: Records): string {
	const { flights, mentions } = soldIn(order, all);
	if (order.kind === "house") return "A house ad has no sponsor to accept anything.";
	if (flights.length + mentions.length === 0) return "There is nothing in this order yet. Add a flight or a mention first.";
	if (orderPrice(order) === told(UNPRICED)) return "Give the order its price first.";
	return "";
}

/** Whether an order's sponsor can still accept one: it goes on, and has all it needs. */
export const acceptable = (order: Order, all: Records, today: string): boolean =>
	answerable(order) && !lapsed(order, today) && (order.ends === "" || order.ends >= today) && unfit(order, all) === "";

/** The document of an order as it is now. */
export function writeWords(order: Order, all: Records, site: Site, ask: Ask, accepted: number): Words {
	return {
		number: `${order.id}-${accepted + 1}`,
		site: sayOn(order, all),
		publisher: ask.publisher,
		sponsor: ask.sponsor,
		lines: orderLines(order, all),
		price: orderPrice(order),
		terms: site.terms,
		says: [
			// No names here: they are above, where they can be taken out.
			t`The sponsor orders this advertising from the publisher, for these days and at this price${site.terms ? t`, on the terms written here` : ""}.`,
			t`It is accepted by typing a name. That isn’t a certified signature, and nobody checks who types it.`,
			t`Accepting it pays nothing and starts no ad. If the booking changes later, this document stays as it is, and a new one can be asked for.`,
		],
	};
}

export async function hashOf(words: string): Promise<string> {
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(words)));
	return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What an order has: whom its document names, while the operator asks for one, and those that were accepted, the latest first. */
export interface Papers {
	ask: Ask | null;
	accepted: Agreement[];
}

export async function papersOf(db: D1Database, order: number): Promise<Papers> {
	await ready(db);
	const [asks, accepted] = await db.batch([
		db.prepare("SELECT * FROM agreement_asks WHERE order_id = ?").bind(order),
		db.prepare("SELECT * FROM agreements WHERE order_id = ? ORDER BY id DESC").bind(order),
	]);
	return { ask: (asks.results as Ask[])[0] ?? null, accepted: accepted.results as Agreement[] };
}

/** Where an order stands: nothing asked, waiting for its first acceptance, accepted as it is, or changed since. */
export function standsAt({ ask, accepted }: Papers, order: Order, all: Records): "none" | "waiting" | "accepted" | "changed" {
	if (accepted.length > 0 && accepted[0].deal === dealOf(order, all)) return "accepted";
	if (!ask) return "none";
	return accepted.length > 0 ? "changed" : "waiting";
}

/** Whom the last documents named: the publisher on this site, and this sponsor on it. */
export async function lastParties(db: D1Database, site: number, sponsor: number): Promise<{ publisher: string; sponsor: string }> {
	await ready(db);
	const [publishers, sponsors] = await db.batch([
		db.prepare("SELECT publisher FROM agreement_asks WHERE site_id = ? ORDER BY at DESC, order_id DESC LIMIT 1").bind(site),
		db
			.prepare(
				"SELECT sponsor FROM agreement_asks WHERE site_id = ? AND order_id IN (SELECT id FROM orders WHERE sponsor_id = ?) ORDER BY at DESC, order_id DESC LIMIT 1",
			)
			.bind(site, sponsor),
	]);
	return {
		publisher: (publishers.results as { publisher: string }[])[0]?.publisher ?? "",
		sponsor: (sponsors.results as { sponsor: string }[])[0]?.sponsor ?? "",
	};
}

const noted = (db: D1Database, order: number, what: string, actor: { name: string; via: string }, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, order, what);

/** Ask an order's sponsor to accept a document, or name the parties in it another way. */
export async function askFor(db: D1Database, order: Order | undefined, all: Records, values: Values, actor: Actor, now: number): Promise<void> {
	if (!order) throw new Problem("That order is gone.");
	const wrong = unfit(order, all);
	const site = siteOf(order, all);
	if (wrong) throw new Problem(wrong);
	if (!site || !acceptable(order, all, dayIn(now, site.time_zone))) throw new Problem("This order is over, or its hold has ended, so nobody can accept it.");
	const [publisher, sponsor] = ["publisher", "sponsor"].map((name) => clean(typeof values[name] === "string" ? values[name] : "", true));
	for (const [party, whose] of [
		[publisher, "your business"],
		[sponsor, "theirs"],
	]) {
		if (party === "") throw new Problem(`Write the name of ${whose}, as the document should say it.`);
		if (party.length > LONGEST.party) throw new Problem(`Keep each business to ${LONGEST.party} characters.`);
	}
	await db.batch([
		db
			.prepare(
				`INSERT INTO agreement_asks (order_id, site_id, publisher, sponsor, at) VALUES (?1, ?2, ?3, ?4, ?5)
				ON CONFLICT (order_id) DO UPDATE SET site_id = ?2, publisher = ?3, sponsor = ?4, at = ?5`,
			)
			.bind(order.id, site.id, publisher, sponsor, now),
		// The parties stay out of the log, because one can be a person.
		noted(db, order.id, "Insertion order: acceptance asked for", actor, now),
	]);
}

/** Stop asking. What was accepted stays. */
export async function stopAsking(db: D1Database, order: number, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const [done] = await db.batch([
		db.prepare("DELETE FROM agreement_asks WHERE order_id = ?").bind(order),
		noted(db, order, "Insertion order: no longer asked for", actor, now),
	]);
	if (done.meta.changes === 0) throw new Problem("Nobody is asked to accept this order.");
}

/** Keep an acceptance of exactly these words. False when another one was kept meanwhile, or it isn't asked for any longer. */
export async function accept(
	db: D1Database,
	order: Order,
	all: Records,
	words: Words,
	papers: Papers,
	name: string,
	server: string,
	now: number,
): Promise<boolean> {
	const kept = JSON.stringify(words);
	const [done] = await db.batch([
		db
			.prepare(
				`INSERT INTO agreements (order_id, words, hash, deal, name, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
				WHERE EXISTS (SELECT 1 FROM agreement_asks WHERE order_id = ?1) AND (SELECT COUNT(*) FROM agreements WHERE order_id = ?1) = ?7`,
			)
			.bind(order.id, kept, await hashOf(kept), dealOf(order, all), name, now, papers.accepted.length),
		alerting(
			db,
			{
				subject: `A sponsor accepted insertion order ${words.number}`,
				text: `It is for order #${order.id}: ${server}/_emdash/admin/plugins/flight/orders?id=${order.id}${order.status === "draft" ? "\n\nThe order is still a draft, so it doesn’t run until you authorize it." : ""}`,
			},
			now,
		),
		noted(db, order.id, `Insertion order ${words.number} accepted`, { name: "The sponsor", via: "link" }, now),
	]);
	return done.meta.changes > 0;
}
