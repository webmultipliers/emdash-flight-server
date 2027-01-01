/**
 * Changes a sponsor asks for on the page of an order that runs: more or less of
 * the views, some days off, and another picture.
 *
 * Its package says which of them are made without the operator. The rest wait
 * for an answer, and so does whatever would take a part from anyone else. That
 * is asked of the same split every request goes through (availability.ts), and
 * asked again at the moment a change is made: a page can be open for days, and
 * a payment takes a while. Two changes at once can't both take the last of a
 * placement, because each is written only if nothing was booked or changed
 * since it looked.
 *
 * More is paid first. Less becomes a credit, so the price of an order never
 * goes down and what was paid stays what was paid.
 */

import { mainOf } from "./address.ts";
import { alerting } from "./alerts.ts";
import { clashes, rivals } from "./availability.ts";
import { newKey } from "./links.ts";
import { load } from "./load.ts";
import { CAME_IN, movedIn } from "./moved.ts";
import { fromUnits, MOST_PARTS, owing, type Part, partsOf, priceIn, renewed, schedule, shared, toUnits } from "./orders.ts";
import { closePages, openPayment, payAccount, toStripe } from "./pay.ts";
import { fromLibrary, keepPicture, type Picture, type Shelf, toLibrary } from "./pictures.ts";
import { divide, isPaid, piecesOf, pricedLines, sumOf } from "./prices.ts";
import { clean, LONGEST } from "./requests.ts";
import { ready } from "./schema.ts";
import { inEnglish, speaking } from "./speaking.ts";
import { type Actor, type Flight, type Order, must, type Package, Problem, type Records, saveAll, sayChange, siteOf, type Step } from "./store.ts";
import { isPayable, type Send } from "./stripe.ts";
import { addDays, brief, dayIn, isDay } from "./time.ts";
import { AIMS } from "./pages.ts";
import { asWords, t, told } from "./words.ts";

export interface Amendment {
	id: number;
	order_id: number;
	at: number;
	kind: "share" | "pause" | "picture";
	/** The share they want, and the one it had. */
	voice: number;
	was: number;
	/** The first day off, and how many. */
	starts: string;
	days: number;
	/** The ad that gets another picture, and that picture, which is private until it is used. */
	creative_id: number;
	img: string;
	img_width: number;
	img_height: number;
	/** What it adds to the price, below 0 what it gives back, or null where the operator has to say. */
	price: number | null;
	currency: string;
	/** What the price was worked out from, as JSON. */
	basis: string;
	/** Whether its price was paid before it was made. */
	paid: number;
	/** new: waits for the operator. pay: waits for its payment. */
	status: "new" | "pay" | "done" | "dropped";
	reply: string;
	answered: number;
	/** Whether its sponsor doesn't know yet what came of it, because it happened without them. */
	tell: number;
}

/** What a sponsor asks for. */
export type Wish = { kind: "share"; voice: number } | { kind: "pause"; starts: string; days: number };

/** A price for a share of the views on some days, which other shares and days are priced from. */
interface Basis {
	amount: number;
	voice: number;
	days: number;
	/** The order's price once this change was made. While it is still that, the next change has the same basis. */
	after: number;
	/** What its flights cost then, where a post or an episode is in its price too. */
	ads?: number;
}

/** What a change would come to. */
export interface Weighed {
	order: Order;
	pack: Package;
	was: number;
	price: number | null;
	basis: Omit<Basis, "after" | "ads"> | null;
	/** How many days of the order it is for. */
	left: number;
	/** The order's last day after it. */
	ends: string;
	/** now: it is made when they say so. pay: once it is paid. ask: the operator says. */
	way: "now" | "pay" | "ask";
	/** What they were shown, to know whether it is still so. */
	mark: string;
}

/** The most changes one order's sponsor can ask for in a day. */
const DAILY = 10;
/** The longest pause that can be asked for, in days. */
export const LONGEST_PAUSE = 90;
/** How long after a change is made without a payment it is due, in days. */
const LATER = 14;
const DAY = 86400;
const SPONSOR: Actor = { name: "The sponsor", via: "link" };

const count = (days: number): string => (days === 1 ? t`1 day` : t`${days} days`);

/** A change in words for both sides. */
export function sayAmendment(one: Pick<Amendment, "kind" | "voice" | "was" | "starts" | "days">): string {
	if (one.kind === "share") return t`${one.voice}% of the views instead of ${one.was}%`;
	if (one.kind === "pause") return t`A break of ${count(one.days)} from ${brief(one.starts)}, and as many days more at the end`;
	return t`Another picture`;
}

/** What it does to the price, in words. */
export const sayPrice = ({ price, currency }: Pick<Amendment, "price" | "currency">): string =>
	price === null
		? t`To be agreed`
		: price === 0
			? t`Nothing`
			: price > 0
				? t`${priceIn(price, currency)} more`
				: t`${priceIn(-price, currency)} back, as credit`;

/** An order's flights that still have days to come. */
const running = (order: Order, all: Records, today: string): Flight[] =>
	all.flights.filter((one) => {
		if (one.order_id !== order.id || !one.enabled) return false;
		const { starts, ends } = shared(one, order);
		return ends === "" || (ends >= today && starts <= ends);
	});

/** On how many days, from one on, an order shows anywhere. Null when it has no end. */
function daysOf(order: Order, all: Records, from: string): number | null {
	const spans = all.flights
		.filter((one) => one.order_id === order.id && one.enabled)
		.map((one) => shared(one, order))
		.sort((a, b) => a.starts.localeCompare(b.starts));
	if (spans.some((one) => one.ends === "")) return null;
	let [days, next] = [0, from];
	for (const { starts, ends } of spans) {
		const first = starts > next ? starts : next;
		if (first > ends) continue;
		days += Math.round((Date.parse(ends) - Date.parse(first)) / (DAY * 1000)) + 1;
		next = addDays(ends, 1);
	}
	return days;
}

/** The share of the views an order has, where all of it that still runs has the same, or 0. */
export function shareOf(order: Order, all: Records, today: string): number {
	const flights = running(order, all, today);
	const [first] = flights;
	return first && flights.every((one) => one.tier === "paid" && one.voice === first.voice) ? first.voice : 0;
}

/** Whether an order's sponsor can ask for a change of it at all, and its package, which says so. */
export function packOf(order: Order | undefined, packages: Package[], today: string): Package | undefined {
	if (order?.status !== "authorized" || order.archived || order.kind === "house" || (order.ends !== "" && order.ends < today)) return undefined;
	return packages.find((one) => one.id === order.package_id && one.changing === 1);
}

/** Why an order can't have a pause its sponsor asks for, or empty. */
export function unpausable(order: Order, all: Records, today: string): string {
	const flights = running(order, all, today);
	if (flights.length === 0) return t`Nothing of this booking runs on days of its own.`;
	if (order.ends === "") return t`This booking has no last day.`;
	return flights.some((one) => one.goal > 0) ? t`This booking runs until it was shown a number of times.` : "";
}

/** What a pause does to each flight: the days it has then, and a second flight for what comes after the break. */
export function breaking(flights: Flight[], order: Order, { starts: from, days }: { starts: string; days: number }): { flight: Flight; days: Span[] }[] {
	const later = (day: string) => (day === "" ? "" : addDays(day, days));
	return flights.flatMap((flight) => {
		const its = shared(flight, order);
		if (its.ends !== "" && its.ends < from) return [];
		if (its.starts >= from) return [{ flight, days: [{ starts: later(flight.starts), ends: later(flight.ends) }] }];
		return [
			{
				flight,
				days: [
					{ starts: flight.starts, ends: addDays(from, -1) },
					{ starts: later(from), ends: later(flight.ends) },
				],
			},
		];
	});
}
interface Span {
	starts: string;
	ends: string;
}
const lengthOf = ({ starts, ends }: Span): number => Math.max(0, Math.round((Date.parse(ends) - Date.parse(starts)) / (DAY * 1000)) + 1);

/** The records as they would be with a change made. A flight that isn't there yet has a number below 0. */
function changed(all: Records, order: Order, wish: Wish, today: string): Records {
	const its = running(order, all, today);
	if (wish.kind === "share") {
		const ids = new Set(its.map((one) => one.id));
		return { ...all, flights: all.flights.map((one) => (ids.has(one.id) ? { ...one, voice: wish.voice } : one)) };
	}
	const parted = breaking(its, order, wish);
	const spans = new Map(parted.map((one) => [one.flight.id, one.days]));
	return {
		...all,
		orders: all.orders.map((one) => (one.id === order.id ? { ...one, ends: addDays(one.ends, wish.days) } : one)),
		flights: [
			...all.flights.map((one) => ({ ...one, ...spans.get(one.id)?.[0] })),
			...parted.flatMap(({ flight, days: [, after] }) => (after ? [{ ...flight, ...after, id: -flight.id }] : [])),
		],
	};
}

/**
 * Whether a change takes nothing from anyone. A sponsor's own other bookings
 * count too: they were sold apart, so each keeps its part.
 */
export function fits(all: Records, id: number, today: string): boolean {
	const order = all.orders.find((one) => one.id === id) as Order;
	return running(order, all, today).every((flight) => {
		// As if this flight were somebody else's, so that nothing of its own sponsor is passed over.
		const alone: Records = {
			...all,
			orders: [...all.orders, { ...order, id: -1, sponsor_id: -1 }],
			flights: all.flights.map((one) => (one.id === flight.id ? { ...one, order_id: -1 } : one)),
		};
		return clashes(flight.id, alone, today).length === 0 && rivals(flight.id, all, today).length === 0;
	});
}

/** Everything that decides about a change of an order: what is booked beside it, its package, and what was changed before. */
async function reading(db: D1Database, id: number, now: number, sites?: number[]) {
	const all = await load(db, { now, sites, whole: { orders: [id] }, beside: true });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	const today = dayIn(now, siteOf(order, all)?.time_zone ?? "UTC");
	return { all, order, today, before: await amendmentsOf(db, id), stripe: (await payAccount(db)) !== null };
}
type Read = Awaited<ReturnType<typeof reading>>;

/** Whether every flight of an order is a trade or free, or none is. Null when it has both, so that nobody knows what more of the views costs. */
function isAside(order: Order, all: Records): boolean | null {
	const its = all.flights.filter((one) => one.order_id === order.id && one.enabled);
	const aside = its.filter((one) => !isPaid(order, one)).length;
	return aside === 0 ? false : aside === its.length ? true : null;
}

/** What an order's flights cost: their own prices, or all of it when it is for nothing else. Null when nobody knows. */
function adPrice(order: Order, all: Records): number | null {
	if (isAside(order, all) !== false) return null;
	const pieces = pricedLines(order, all);
	if (pieces) return sumOf(pieces.filter((one) => one.flight !== 0));
	return all.mentions.some((one) => one.order_id === order.id && isPaid(order, one)) ? null : order.amount;
}

/** What an order's price is for, or null when nothing can be worked out from it. */
function basisOf({ all, order, before }: Read, voice: number): Weighed["basis"] {
	const ads = adPrice(order, all);
	if (order.kind !== "paid" || ads === null) return null;
	const last = before.find((one) => one.status === "done" && one.kind === "share" && one.basis !== "");
	const kept = last && (JSON.parse(last.basis) as Basis);
	// A price that was changed by hand since may hold what this server can't know, so the operator says.
	if (kept) return kept.after === order.amount && (kept.ads ?? kept.after) === ads ? { amount: kept.amount, voice: kept.voice, days: kept.days } : null;
	const days = daysOf(order, all, "");
	return days ? { amount: ads, voice, days } : null;
}

/** What a change comes to and who decides about it, or why it can't be asked for. Pure. */
export function weigh(read: Read, wish: Wish): Weighed | string {
	const { all, order, today, before, stripe } = read;
	const pack = packOf(order, all.packages, today);
	if (!pack) return t`This booking can’t be changed here.`;
	const tomorrow = addDays(today, 1);
	const was = shareOf(order, all, today);
	const marked = (one: Omit<Weighed, "order" | "pack" | "mark">): Weighed => ({
		...{ order, pack },
		...one,
		mark: [one.price ?? "", order.currency, one.way, one.ends].join(" "),
	});
	if (wish.kind === "pause") {
		const { starts, days } = wish;
		const not = unpausable(order, all, today);
		if (not) return not;
		if (!isDay(starts)) return t`Choose the first day off.`;
		if (!Number.isInteger(days) || days < 1 || days > LONGEST_PAUSE) return t`A break can be 1 to ${LONGEST_PAUSE} days long.`;
		if (starts < tomorrow) return t`The first day off can be tomorrow or later.`;
		if (starts <= order.starts) return t`The first day off has to be after your ad’s first day.`;
		if (starts > order.ends) return t`The first day off has to be before your last day, ${brief(order.ends)}.`;
		const had = before.reduce((sum, one) => sum + (one.kind === "pause" && one.status === "done" ? one.days : 0), 0);
		const own = had + days <= pack.pause_most && !renewed(order, all.orders) && fits(changed(all, order, wish, today), order.id, today);
		return marked({ was, price: 0, basis: null, left: days, ends: addDays(order.ends, days), way: own ? "now" : "ask" });
	}
	if (was === 0) return t`This booking has no share of the views that can be changed here.`;
	if (!Number.isInteger(wish.voice) || wish.voice < 1 || wish.voice > 100) return t`Write a share from 1 to 100.`;
	if (wish.voice === was) return t`Your share is ${was}% already.`;
	const left = daysOf(order, all, order.starts > tomorrow ? order.starts : tomorrow);
	if (left === 0) return t`Today is your ad’s last day, so there is nothing left to change.`;
	const basis = basisOf(read, was);
	const price =
		order.kind !== "paid" || isAside(order, all)
			? 0
			: basis === null || left === null
				? null
				: Math.round((basis.amount * (wish.voice - was) * left) / (basis.voice * basis.days));
	const own = (): Weighed["way"] => {
		if (price === null) return "ask";
		// Money that went back is no money to give credit for.
		if (wish.voice < was) return pack.voice_least > 0 && wish.voice >= pack.voice_least && order.refunded === 0 ? "now" : "ask";
		if (pack.voice_most === 0 || wish.voice > pack.voice_most || price === 0) return "ask";
		if (!stripe || order.pay_url !== "" || !isPayable(toStripe(price, order.currency), order.currency)) return "ask";
		return fits(changed(all, order, wish, today), order.id, today) ? "pay" : "ask";
	};
	return marked({ was, price, basis, left: left ?? 0, ends: order.ends, way: own() });
}

/** What was asked for on an order, the newest first. */
export async function amendmentsOf(db: D1Database, order: number): Promise<Amendment[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM order_changes WHERE order_id = ? ORDER BY id DESC LIMIT 100").bind(order).all<Amendment>()).results;
}

/** What a change would come to now, for its sponsor's page. */
export const quoting = async (db: D1Database, id: number, wish: Wish, now: number): Promise<Weighed | string> => weigh(await reading(db, id, now), wish);

/** For the operator: whether a change that waits would take a part from another booking. */
async function crowded(db: D1Database, one: Amendment, now: number, sites?: number[]): Promise<boolean> {
	const wish = wishOf(one);
	if (!wish) return false;
	const { all, order, today } = await reading(db, one.order_id, now, sites);
	if (wish.kind === "pause" && unpausable(order, all, today)) return false;
	return !(wish.kind === "share" && wish.voice < one.was) && !fits(changed(all, order, wish, today), order.id, today);
}

const wishOf = (one: Amendment): Wish | null =>
	one.kind === "share" ? { kind: "share", voice: one.voice } : one.kind === "pause" ? { kind: "pause", starts: one.starts, days: one.days } : null;

/** A line in an order's log, when the statement before it changed something. */
const onOrder = (db: D1Database, order: number, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, order, what);

const adminOf = (server: string, order: number) => `${server}/_emdash/admin/plugins/flight/orders?id=${order}`;

/** What came of something a sponsor sent. A page to pay on has its address. */
export type Sent = { did: "made" | "waits" } | { did: "pay"; to: string } | { did: "stale" } | { did: "enough" };

/**
 * Put away what waits of an order, but for what was paid, and add a new change.
 * Nothing is added when there were too many today, or when another one came
 * since the newest that was read: a button pressed twice asks once.
 */
const adding = (db: D1Database, order: number, row: Record<string, string | number | null>, newest: number, now: number): D1PreparedStatement[] => {
	const names = Object.keys(row);
	return [
		db
			.prepare(
				`UPDATE order_changes SET status = 'dropped', img = '' WHERE order_id = ?1 AND status IN ('new', 'pay') AND paid = 0 AND (kind = 'picture') = (?2 = 'picture')
				AND (?2 <> 'picture' OR creative_id = ?3) AND (SELECT COUNT(*) FROM order_changes WHERE order_id = ?1 AND at > ?4) < ?5
				AND NOT EXISTS (SELECT 1 FROM order_changes WHERE order_id = ?1 AND id > ?6)`,
			)
			.bind(order, row.kind, row.creative_id ?? 0, now - DAY, DAILY, newest),
		db
			.prepare(
				`INSERT INTO order_changes (order_id, at, ${names.join(", ")}) SELECT ?, ?, ${names.map(() => "?").join(", ")}
				WHERE (SELECT COUNT(*) FROM order_changes WHERE order_id = ? AND at > ?) < ? AND NOT EXISTS (SELECT 1 FROM order_changes WHERE order_id = ? AND id > ?)`,
			)
			.bind(order, now, ...Object.values(row), order, now - DAY, DAILY, order, newest),
	];
};

const PENDING = asWords("Your last change was paid for, and is on its way. You can ask for another one once it is made.");

/**
 * A sponsor asks for another share or a pause, at the price they were shown.
 * What their package allows is made at once, or once it is paid.
 *
 * @param seen The mark of what they were shown.
 * @param back Their private page.
 */
export async function amend(db: D1Database, id: number, wish: Wish, seen: string, name: string, back: string, now: number, send?: Send): Promise<Sent> {
	// A page that is open to pay asks for another sum, so it goes first. If it was paid a moment ago, that is found here.
	if (!(await closePages(db, id, now, send))) throw new Problem(t`A payment for this booking is on its way. Try again once it has arrived.`);
	const read = await reading(db, id, now);
	const found = weigh(read, wish);
	if (typeof found === "string") throw new Problem(found);
	if (found.mark !== seen) return { did: "stale" };
	if (read.before.some((one) => one.paid && one.status === "new")) throw new Problem(told(PENDING));
	const { way, was, price, basis, order } = found;
	const row = {
		...{ kind: wish.kind, was, price, currency: order.currency, basis: basis ? JSON.stringify(basis) : "" },
		...(wish.kind === "share" ? { voice: wish.voice } : { starts: wish.starts, days: wish.days }),
		status: way === "pay" ? "pay" : "new",
	};
	const asked = { voice: 0, starts: "", days: 0, ...wish, was };
	const said = inEnglish(() => sayAmendment(asked));
	const server = await mainOf(db, new URL(back).origin);
	const results = await db.batch([
		...adding(db, id, row, read.before[0]?.id ?? 0, now),
		...(way === "ask"
			? [
					alerting(
						db,
						{
							subject: `A sponsor asks to change their booking (order #${id})`,
							text: `They ask for this: ${said}. Price: ${inEnglish(() => sayPrice({ price, currency: order.currency }))}.\n\nNothing was changed. Answer it on the order’s screen: ${adminOf(server, id)}`,
						},
						now,
					),
					onOrder(db, id, `Its sponsor asked for a change: ${said}`, SPONSOR, now),
				]
			: []),
	]);
	if (results[1].meta.changes === 0) {
		const [latest] = await amendmentsOf(db, id);
		if ((latest?.id ?? 0) === (read.before[0]?.id ?? 0)) return { did: "enough" };
		// Pressed twice, the first one does it.
		const same =
			latest.kind === wish.kind && (wish.kind === "share" ? latest.voice === wish.voice : latest.starts === wish.starts && latest.days === wish.days);
		return { did: same ? "made" : "stale" };
	}
	const made = results[1].meta.last_row_id;
	if (way === "ask") return { did: "waits" };
	if (way === "pay") {
		const to = await openPayment(db, id, name, back, now, send, { id: made, amount: price as number, what: sayAmendment(asked) });
		if (!to) throw new Problem(t`A payment for this booking is on its way. Try again once it has arrived.`);
		return { did: "pay", to };
	}
	if ((await inEnglish(() => make(db, made, SPONSOR, now))) === "made") {
		await db.batch([
			db.prepare("UPDATE order_changes SET tell = 0 WHERE id = ?").bind(made),
			alerting(
				db,
				{
					subject: `A sponsor changed their booking (order #${id})`,
					text: `${said}. Price: ${inEnglish(() => sayPrice({ price, currency: order.currency }))}. Its package allows this without you, and it takes nothing from anyone else.\n\nThe order: ${adminOf(server, id)}`,
				},
				now,
			),
		]);
		return { did: "made" };
	}
	await waits(
		db,
		made,
		id,
		`They ask for this: ${said}. It could not be made by itself, because something else was booked or changed at that moment.`,
		server,
		now,
	);
	return { did: "waits" };
}

/** Leave a change for the operator, and tell them. */
const waits = (db: D1Database, id: number, order: number, why: string, server: string, now: number) =>
	db.batch([
		db.prepare("UPDATE order_changes SET status = 'new' WHERE id = ? AND status <> 'done'").bind(id),
		alerting(
			db,
			{
				subject: `A sponsor’s change waits for you (order #${order})`,
				text: `${why}\n\nAnswer it on the order’s screen${server ? `: ${adminOf(server, order)}` : "."}`,
			},
			now,
		),
	]);

/** A sponsor sends another picture for an ad. It always waits for the operator, as every change to an ad does. */
export async function sendPicture(
	db: D1Database,
	bucket: R2Bucket,
	order: Order,
	creative: number,
	picture: Picture,
	server: string,
	now: number,
): Promise<Sent> {
	const newest = (await amendmentsOf(db, order.id))[0]?.id ?? 0;
	const img = await keepPicture(bucket, picture, "sponsors/");
	const row = {
		kind: "picture",
		creative_id: creative,
		img,
		img_width: picture.width,
		img_height: picture.height,
		price: 0,
		currency: order.currency,
		status: "new",
	};
	const results = await db.batch([
		...adding(db, order.id, row, newest, now),
		alerting(
			db,
			{
				subject: `A sponsor sent another picture (order #${order.id})`,
				text: `It is for creative #${creative}. The ad stays as it is until you use it. Answer on the order’s screen: ${adminOf(server, order.id)}`,
			},
			now,
		),
		onOrder(db, order.id, `Its sponsor sent another picture for creative #${creative}`, SPONSOR, now),
	]);
	if (results[1].meta.changes > 0) return { did: "waits" };
	await bucket.delete(img);
	return { did: "enough" };
}

/** A sponsor takes back what they asked for. */
export async function takeBack(db: D1Database, order: number, id: number, now: number): Promise<void> {
	await ready(db);
	await db.batch([
		db.prepare("UPDATE order_changes SET status = 'dropped', img = '' WHERE id = ? AND order_id = ? AND status = 'new' AND paid = 0").bind(id, order),
		onOrder(db, order, "Its sponsor took back the change they asked for", SPONSOR, now),
	]);
}

/** An order's price in parts with more to pay. Paid already, it is due today, and else with the next part or in two weeks. */
export function partsWith(order: Order, more: number, paid: boolean, today: string): { parts: string; due: string } {
	const agreed = partsOf(order);
	const kept = { parts: order.parts, due: order.due };
	const later = addDays(today, LATER);
	if (agreed.length === 0) {
		// Without a day, or with one to come, it is all one payment.
		if (paid || order.due === "" || order.due >= today || !order.amount) return kept;
		return {
			parts: JSON.stringify([
				[order.due, order.amount],
				[later, more],
			]),
			due: later,
		};
	}
	const next = schedule(order).find((one: Part) => one.owed > 0 && one.day >= today)?.day;
	const day = paid ? today : (next ?? (later > agreed[agreed.length - 1][0] ? later : agreed[agreed.length - 1][0]));
	const at = agreed.findIndex(([each]) => each >= day);
	const same = at >= 0 && agreed[at][0] === day;
	const parts: [string, number][] = agreed.map(([each, amount]) => [each, amount]);
	if (same || parts.length >= MOST_PARTS) parts[at < 0 ? parts.length - 1 : at][1] += more;
	else parts.splice(at < 0 ? parts.length : at, 0, [day, more]);
	return { parts: JSON.stringify(parts), due: parts[parts.length - 1][0] };
}

/** How often a change is tried again when something else was written meanwhile. */
const TRIES = 5;
const ORDER_COLUMNS = ["ends", "amount", "parts", "due"] as const;
/** What the part of a flight after a break has from the part before it. */
export const COPIED = `order_id, creative_id, turns, more, placement_id, tier, voice, share, goal, enabled, pays, joined, ${AIMS.join(", ")}`;

/**
 * Make a change of share or a pause: all of it or none, and only while nothing
 * else was booked or changed since this looked.
 *
 * @param by What the operator said, who can also make one that is in the way of another booking.
 */
async function make(db: D1Database, id: number, actor: Actor, now: number, by?: { reply: string; price?: number }): Promise<"made" | "taken" | "gone"> {
	for (let tries = 0; tries < TRIES; tries++) {
		const one = await db.prepare("SELECT * FROM order_changes WHERE id = ? AND status IN ('new', 'pay')").bind(id).first<Amendment>();
		const wish = one && wishOf(one);
		if (!one || !wish) return "gone";
		const { all, order, today } = await reading(db, one.order_id, now, actor.sites);
		/** The operator reads why. A sponsor's change waits for them. */
		const stop = (why: string): "taken" => {
			if (by) throw new Problem(why);
			return "taken";
		};
		if (order.status === "cancelled" || order.archived || order.currency !== one.currency || (order.ends !== "" && order.ends < today))
			return stop("This order is over, or no longer what it was, so the change can’t be made.");
		const its = running(order, all, today);
		if (!by) {
			// Whatever was changed by hand since they asked is for the operator to look at.
			const still =
				wish.kind === "share"
					? shareOf(order, all, today) === one.was
					: unpausable(order, all, today) === "" && wish.starts > today && wish.starts <= order.ends;
			if (!still || order.status !== "authorized") return "taken";
			if (!(wish.kind === "share" && wish.voice < one.was) && !fits(changed(all, order, wish, today), order.id, today)) return "taken";
		}
		if (wish.kind === "pause" && by) {
			const not =
				unpausable(order, all, today) ||
				(wish.starts <= today || wish.starts > order.ends ? "The first day off has passed, or is no day of this order any more." : "");
			if (not) throw new Problem(`${not} Leave it, or change the days by hand.`);
		}
		if (wish.kind === "share" && its.length === 0) return stop("Nothing of this order runs any more.");

		if (by && by.price === undefined && one.price === null && order.kind === "paid")
			throw new Problem("Nobody knows yet what this costs. Say what it adds to the price, or 0.");
		const price = one.paid ? (one.price ?? 0) : (by?.price ?? one.price ?? 0);
		const row: Pick<Order, (typeof ORDER_COLUMNS)[number]> = { ends: order.ends, amount: order.amount, parts: order.parts, due: order.due };
		if (wish.kind === "pause") row.ends = addDays(order.ends, wish.days);
		if (price > 0) {
			if (order.kind !== "paid" || order.amount === null) return stop("Give the order its price first. Then the change can add to it.");
			if (!one.paid && order.payment === "paid")
				return stop("This order is set to Paid by hand, so what is added would count as paid too. Record its payment first, and take that setting off.");
			if (isAside(order, all))
				return stop("Its ad is a trade or free, so nothing can be added to its price for it. Change that under “What each line costs” first.");
			Object.assign(row, { amount: order.amount + price, ...partsWith(order, price, one.paid === 1, today) });
		}
		// What is added is for its flights, so their own prices go up by it. Credit leaves them as they are.
		const priced = piecesOf(order, all).length > 0;
		const bought = its.filter((flight) => isPaid(order, flight));
		const added = divide(
			priced ? Math.max(price, 0) : 0,
			bought.map((flight) => flight.price ?? 0),
		);
		const cost = (flight: Flight): number | null => {
			const more = added[bought.indexOf(flight)] ?? 0;
			return more > 0 ? (flight.price ?? 0) + more : flight.price;
		};
		const ads = adPrice(order, all);
		const basis = one.basis
			? JSON.stringify({ ...(JSON.parse(one.basis) as Basis), after: row.amount, ...(ads !== null && { ads: ads + Math.max(price, 0) }) })
			: "";

		const mark = newKey();
		const here = "EXISTS (SELECT 1 FROM order_changes WHERE mark = ?)";
		const log = (record: "order" | "flight", which: number | null, what: string, moved = "") =>
			db
				.prepare(
					`INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, ?, ${which === null ? "last_insert_rowid()" : "?"}, ?, ? WHERE changes() > 0`,
				)
				.bind(...[now, actor.name, actor.via, record, ...(which === null ? [] : [which]), what, moved]);
		const setFlight = (flight: Flight, to: Partial<Flight>): D1PreparedStatement[] => {
			const names = Object.keys(to) as (keyof Flight)[];
			return [
				db
					.prepare(`UPDATE flights SET ${names.map((name) => `${name} = ?`).join(", ")} WHERE id = ? AND ${here}`)
					.bind(...names.map((name) => to[name] as string | number | null), flight.id, mark),
				log("flight", flight.id, sayChange({ ...flight, currency: order.currency }, { ...to, currency: order.currency }), movedIn("flight", flight, to)),
			];
		};
		const steps = [
			db
				.prepare(
					`UPDATE order_changes SET status = 'done', mark = ?1, answered = ?2, reply = ?3, price = ?4, basis = ?5, tell = 1 WHERE id = ?6 AND status IN ('new', 'pay')
					AND NOT EXISTS (SELECT 1 FROM changes WHERE id > ?7 AND record IN ('order', 'flight', 'sponsor', 'placement', 'site'))`,
				)
				.bind(mark, now, by?.reply ?? "", price, basis, id, all.version),
			onOrder(db, order.id, `Changed as its sponsor asked: ${sayAmendment(one)}`, actor, now),
		];
		const costing = (flight: Flight, price: number | null) => price !== flight.price && { price };
		if (wish.kind === "share") for (const flight of its) steps.push(...setFlight(flight, { voice: wish.voice, ...costing(flight, cost(flight)) }));
		else
			for (const {
				flight,
				days: [first, after],
			} of breaking(its, order, wish)) {
				// Each of the two costs what its days do.
				const price = cost(flight);
				const until = { starts: order.starts, ends: row.ends };
				const [before, rest] =
					after && price !== null
						? divide(
								price,
								[first, after].map((one) => lengthOf(shared(one, until))),
							)
						: [price, null];
				if (after)
					steps.push(
						db
							.prepare(`INSERT INTO flights (${COPIED}, starts, ends, price) SELECT ${COPIED}, ?, ?, ? FROM flights WHERE id = ? AND ${here}`)
							.bind(after.starts, after.ends, rest, flight.id, mark),
						log("flight", null, "Added"),
					);
				const { starts, ends } = first;
				steps.push(...setFlight(flight, { ...(starts !== flight.starts && { starts }), ...(ends !== flight.ends && { ends }), ...costing(flight, before) }));
			}
		const moved = ORDER_COLUMNS.filter((name) => row[name] !== order[name]);
		if (moved.length > 0)
			steps.push(
				db
					.prepare(`UPDATE orders SET ${moved.map((name) => `${name} = ?`).join(", ")} WHERE id = ? AND ${here}`)
					.bind(...moved.map((name) => row[name]), order.id, mark),
				log(
					"order",
					order.id,
					sayChange(order, { ...Object.fromEntries(moved.map((name) => [name, row[name]])), currency: order.currency }),
					movedIn("order", order, row),
				),
			);
		if (price < 0 && order.kind === "paid")
			steps.push(
				...crediting(db, order, -price, await speaking(siteOf(order, all), () => t`Less of the views of order #${order.id}`), mark, today, actor, now),
			);
		const [taken] = await db.batch(steps);
		if (taken.meta.changes > 0) return "made";
	}
	if (by) throw new Problem("Something else was booked or changed at the same moment, so nothing was done. Try again.");
	return "taken";
}

/** Give credit for what an order has less of. What the order still owes uses it first, and the rest is the sponsor's for another booking. */
function crediting(db: D1Database, order: Order, amount: number, why: string, mark: string, today: string, actor: Actor, now: number): D1PreparedStatement[] {
	const here = "WHERE EXISTS (SELECT 1 FROM order_changes WHERE mark = ?)";
	const use = Math.min(amount, owing(order, today).owed);
	const said = (units: number) => `${fromUnits(units, order.currency)} ${order.currency}`;
	const log = (record: "order" | "sponsor", id: number, what: string, moved = "") =>
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, record, id, what, moved);
	return [
		// It names no order, because credit that does makes up for one that fell short (shortfall() in credits.ts).
		db
			.prepare(`INSERT INTO credits (sponsor_id, order_id, kind, amount, currency, why, day, at, actor) SELECT ?, 0, 'given', ?, ?, ?, ?, ?, ? ${here}`)
			.bind(order.sponsor_id, amount, order.currency, why, today, now, actor.name, mark),
		log("sponsor", order.sponsor_id, `Credit given: ${said(amount)}, for less of order #${order.id}`),
		...(use > 0
			? [
					db
						.prepare(
							`INSERT INTO credits (sponsor_id, order_id, of_id, kind, amount, currency, why, day, at, actor)
							SELECT ?, ?, (SELECT MAX(id) FROM credits WHERE kind = 'given'), 'used', ?, ?, ?, ?, ?, ? ${here}`,
						)
						.bind(order.sponsor_id, order.id, -use, order.currency, `Used on order #${order.id}`, today, now, actor.name, mark),
					log("order", order.id, `Credit used: ${said(use)}`, CAME_IN),
				]
			: []),
	];
}

/** The payment for a change arrived: make it, or leave it for the operator when its days were sold in the meantime. */
export const paidFor = (...asked: Parameters<typeof payFor>): Promise<void> => inEnglish(() => payFor(...asked));
async function payFor(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	const taken = await db.prepare("UPDATE order_changes SET paid = 1, status = 'pay' WHERE id = ? AND status IN ('pay', 'dropped') AND paid = 0").bind(id).run();
	const one = await db.prepare("SELECT * FROM order_changes WHERE id = ?").bind(id).first<Amendment>();
	// The order can be gone, or this was told before and is done.
	if (!one || (taken.meta.changes === 0 && one.status !== "pay")) return;
	const server = (await db.prepare("SELECT value FROM meta WHERE key = 'server'").first<{ value: string }>())?.value ?? "";
	const said = `${priceIn(one.price ?? 0, one.currency)} was paid for this change: ${sayAmendment(one)}.`;
	if ((await make(db, id, actor, now)) === "made") {
		await db.batch([
			db.prepare("UPDATE order_changes SET tell = 1 WHERE id = ?").bind(id),
			alerting(
				db,
				{
					subject: `A sponsor changed their booking (order #${one.order_id})`,
					text: `${said} It is made, and takes nothing from anyone else.${server ? `\n\nThe order: ${adminOf(server, one.order_id)}` : ""}`,
				},
				now,
			),
		]);
		return;
	}
	await waits(
		db,
		id,
		one.order_id,
		`${said} It can’t be made by itself any more: something else was booked or changed since they opened the page to pay. Make it anyway, or leave it and refund that payment in Stripe.`,
		server,
		now,
	);
}

/** Changes whose payment was kept and which were left there, such as when this server was stopped in between. And those nobody paid, after a month. */
export async function finishPaid(db: D1Database, actor: Actor, now: number): Promise<void> {
	const { results } = await db
		.prepare(
			"SELECT c.id FROM order_changes c WHERE c.status = 'pay' AND EXISTS (SELECT 1 FROM checkouts k WHERE k.order_id = c.order_id AND k.change_id = c.id AND k.status = 'paid') LIMIT 5",
		)
		.all<{ id: number }>();
	for (const one of results) await paidFor(db, one.id, actor, now);
	await db
		.prepare("UPDATE order_changes SET status = 'dropped' WHERE status = 'pay' AND paid = 0 AND at < ?")
		.bind(now - 30 * DAY)
		.run();
}

/** What a change adds to the price, as the operator typed it. Below 0 is credit, and nothing is nothing. */
export function readPrice(typed: string, currency: string): number {
	const [, minus, amount] = /^\s*([-−]?)\s*(.*?)\s*$/.exec(typed) as RegExpExecArray;
	if (amount === "") return 0;
	const units = toUnits(amount, currency);
	if (units === null) throw new Problem(`Write the price like 120.00, or like -120.00 for credit, in ${currency}.`);
	return minus ? -units : units;
}

/** What waits for the operator on an order, the oldest first, and what of it is in another booking's way. */
export async function waitingOn(db: D1Database, order: number, now: number, sites?: number[]): Promise<(Amendment & { crowded: boolean })[]> {
	const open = (await amendmentsOf(db, order)).filter((one) => one.status === "new").reverse();
	return Promise.all(open.map(async (one) => ({ ...one, crowded: await crowded(db, one, now, sites) })));
}

/** What the operator says to a change that waits. */
export interface Say {
	use: boolean;
	reply: string;
	/** What it does to the price, in the currency's smallest unit, where they say something else. */
	price?: number;
}

/** Make a change a sponsor asked for, or leave the order as it is and say why. Returns what was done, in words. */
export async function answerAmendment(
	db: D1Database,
	order: number,
	id: number,
	say: Say,
	actor: Actor,
	now: number,
	shelf?: Shelf,
	send?: Send,
): Promise<string> {
	await ready(db);
	const one = await db.prepare("SELECT * FROM order_changes WHERE id = ? AND order_id = ? AND status = 'new'").bind(id, order).first<Amendment>();
	const gone = "That change was answered, or the sponsor took it back.";
	if (!one) throw new Problem(gone);
	const reply = clean(say.reply, true);
	if (reply.length > LONGEST.note) throw new Problem(`Your note is over ${LONGEST.note} characters.`);
	if (!say.use) {
		const [left] = await db.batch([
			db
				.prepare("UPDATE order_changes SET status = 'dropped', img = '', answered = ?, reply = ?, tell = 1 WHERE id = ? AND status = 'new'")
				.bind(now, reply, id),
			onOrder(db, order, `Not changed as its sponsor asked: ${sayAmendment(one)}`, actor, now),
		]);
		if (left.meta.changes === 0) throw new Problem(gone);
		return one.paid
			? "It stays as it is. Refund their payment in Stripe. It never counted for the order, so what the order owes is what it was."
			: "It stays as it is.";
	}
	if (one.kind === "picture") return usePicture(db, one, reply, actor, now, shelf);
	const { price } = say;
	if (one.paid && price !== undefined && price !== one.price) throw new Problem("This change was paid for already, so its price stays.");
	if ((price ?? one.price ?? 0) !== 0 && !(await closePages(db, order, now, send)))
		throw new Problem("A payment for this order is on its way, or its payment page can’t be closed now. Try again once that is settled.");
	if ((await make(db, id, actor, now, { reply, price })) !== "made") throw new Problem(gone);
	return "The order is changed.";
}

async function usePicture(db: D1Database, one: Amendment, reply: string, actor: Actor, now: number, shelf?: Shelf): Promise<string> {
	const all = await load(db, { now, sites: actor.sites, ids: { creatives: [one.creative_id] } });
	const ad = all.creatives.find((each) => each.id === one.creative_id);
	if (!ad) throw new Problem("That creative is gone.");
	if (!shelf) throw new Problem("Pictures can’t be used from here.");
	const gone = "That change was answered, or the sponsor took it back.";
	if (one.status !== "new") throw new Problem(gone);
	const img = await toLibrary(shelf, one, { name: `order-${one.order_id}-${one.id}`, alt: ad.alt }, now);
	if (!img) throw new Problem("Their picture is gone. Ask them for it again.");
	try {
		const step: Step = { table: "creatives", id: ad.id, values: { img, img_width: one.img_width, img_height: one.img_height } };
		await saveAll(db, [step], all, actor, now, `${gone} Or someone else changed the ad meanwhile. Look at it again.`, {
			// The private picture isn't named any more, so it goes with the next tidying (tidyPictures()).
			first: [
				db
					.prepare("UPDATE order_changes SET status = 'done', answered = ?, reply = ?, tell = 1, img = '' WHERE id = ? AND status = 'new'")
					.bind(now, reply, one.id),
				must(db),
			],
		});
	} catch (error) {
		await fromLibrary(shelf, img);
		throw error;
	}
	return "The ad has the new picture.";
}
