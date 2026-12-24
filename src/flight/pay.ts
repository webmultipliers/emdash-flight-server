/**
 * Payments through the operator's own Stripe account. A sponsor pays on
 * Stripe's page, reached from their private page, and the order says that it
 * is paid by itself.
 *
 * Stripe never has to reach this server, so there is nothing to set up there
 * but a key. The server asks: right away when a sponsor comes back from
 * paying, every ten minutes while a payment is on its way, and once an hour
 * for refunds and disputes, which are made in Stripe.
 *
 * Everything can be told twice, and is kept once: a payment, a refund and a
 * dispute by Stripe's name for it. Nothing here stops an ad that runs.
 */

import { alerting } from "./alerts.ts";
import { finishPaid, paidFor } from "./amend.ts";
import { authorizing } from "./billing.ts";
import { newKey } from "./links.ts";
import { loadOrder } from "./load.ts";
import { decimals, fromUnits, lapsed, missing, owing, priceIn } from "./orders.ts";
import { ready } from "./schema.ts";
import { type Actor, type Order, Problem, type Values } from "./store.ts";
import {
	type Checkout,
	closePage,
	isLive,
	isPayable,
	keyProblem,
	lacking,
	newsSince,
	openPage,
	placesOf,
	readPage,
	Refused,
	type Return,
	type Send,
} from "./stripe.ts";
import { addDays, dayIn, span } from "./time.ts";

export type { Send } from "./stripe.ts";

/** The account payments go to, without its key. */
export interface PayAccount {
	live: boolean;
	/** The end of its key, to tell it from another. */
	ending: string;
	/** When it was connected and last asked, in seconds. */
	at: number;
	looked: number;
	/** What is wrong with it, or empty. */
	error: string;
}

/** A page that was opened to pay on. */
export interface Attempt {
	ref: string;
	order_id: number;
	session: string;
	/** In the currency's smallest unit, as the rest of the server counts. */
	amount: number;
	currency: string;
	live: number;
	status: Checkout["state"];
	error: string;
	at: number;
	ends: number;
	/** The change of the order it is for (amend.ts), or 0 for what the order owes. */
	change_id: number;
}

interface Kept {
	secret: string;
	live: number;
	at: number;
	looked: number;
	tries: number;
	error: string;
}

/** How long a sponsor has to pay once the page is open, in seconds. Stripe takes 30 minutes to a day. */
const OPEN = 2 * 3600;
/** How far a look reaches back before the last one, in seconds, for what Stripe lists late. */
const AGAIN = 600;
/** Stripe keeps what happened for 30 days. */
const MONTH = 29 * 86400;
/** How long a bank payment that was sent holds its days, in days. */
const ON_ITS_WAY = 14;
/** After how many looks in a row that failed the operator is told. */
const TRIES = 6;
/** The most pages asked about one by one in a look. A Worker on the free plan can make 50 requests at a time. */
const FEW = 5;

const STRIPE: Actor = { name: "Stripe", via: "payment" };

async function kept(db: D1Database): Promise<Kept | null> {
	await ready(db);
	return db.prepare("SELECT * FROM pay_accounts WHERE id = 1").first<Kept>();
}

/** The account that is connected, for a screen. Its key stays here. */
export async function payAccount(db: D1Database): Promise<PayAccount | null> {
	const one = await kept(db);
	return one && { live: one.live === 1, ending: one.secret.slice(-4), at: one.at, looked: one.looked, error: one.error };
}

/** What was opened to pay an order, the latest first. */
export async function attemptsOf(db: D1Database, order: number): Promise<Attempt[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM checkouts WHERE order_id = ? ORDER BY at DESC LIMIT 5").bind(order).all<Attempt>()).results;
}

/** Whether a sponsor can pay an order here: something is owed, and the order has no link of its own. */
export const isPayableHere = (order: Order, today: string): boolean =>
	order.kind === "paid" &&
	order.pay_url === "" &&
	!lapsed(order, today) &&
	owing(order, today).now > 0 &&
	isPayable(toStripe(owing(order, today).now, order.currency), order.currency);

/** Stripe counts some currencies in another smallest unit than the rest of the world, such as Icelandic krónur. */
const scale = (currency: string): number => 10 ** (placesOf(currency) - (decimals(currency) ?? 2));
export const toStripe = (units: number, currency: string): number => units * scale(currency);
const fromStripe = (units: number, currency: string): number => Math.round(units / scale(currency));

/** The key is never in the log. */
const logged = (db: D1Database, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'server', 0, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, what);

const onOrder = (db: D1Database, order: number, what: string, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'order', ?, ? WHERE changes() > 0")
		.bind(now, STRIPE.name, STRIPE.via, order, what);

/** Connect an account, or give it another key. The key is tried first, and kept only when it can do what is needed. */
export async function connectPay(db: D1Database, values: Values, actor: Actor, now: number, send: Send = fetch): Promise<string> {
	const key = typeof values.key === "string" ? values.key.trim() : "";
	const wrong = keyProblem(key);
	if (wrong) throw new Problem(wrong);
	let missing: string[];
	try {
		missing = await lacking(key, send);
	} catch (error) {
		if (error instanceof Refused) throw new Problem(`Nothing was saved. ${error.message}`);
		throw error;
	}
	if (missing.length > 0)
		throw new Problem(
			`Nothing was saved. The key still needs ${missing.length === 1 ? "this permission" : "these permissions"} in Stripe: ${missing.join("; ")}.`,
		);
	await ready(db);
	const live = isLive(key) ? 1 : 0;
	await db.batch([
		db
			.prepare(
				// Another key of the same kind goes on from where the last one stopped, so nothing in between is missed.
				`INSERT INTO pay_accounts (id, secret, live, at, looked) VALUES (1, ?1, ?2, ?3, ?3)
				ON CONFLICT (id) DO UPDATE SET secret = ?1, live = ?2, at = ?3, looked = CASE WHEN live = ?2 THEN looked ELSE ?3 END, tries = 0, error = ''`,
			)
			.bind(key, live, now),
		logged(db, `Stripe connected${live ? "" : ", in a sandbox"}`, actor, now),
	]);
	return live ? "Connected. Sponsors can pay from their private page." : "Connected to a sandbox. Payments are only tests, and no money moves.";
}

/** Forget the key. Pages that are open are closed first, so that nobody pays on one this server no longer hears of. */
export async function disconnectPay(db: D1Database, actor: Actor, now: number, send: Send = fetch): Promise<string> {
	const account = await kept(db);
	if (!account) throw new Problem("Stripe isn’t connected.");
	const { results } = await db.prepare("SELECT * FROM checkouts WHERE status = 'open' ORDER BY at DESC LIMIT 20").all<Attempt>();
	// A key that no longer works can't close them. They end by themselves within two hours.
	for (const one of results) await close(db, account, one, now, send).catch((error) => console.error("[flight] A payment page wasn't closed:", String(error)));
	await db.batch([db.prepare("DELETE FROM pay_accounts WHERE id = 1"), logged(db, "Stripe disconnected", actor, now)]);
	return "Disconnected. What was paid stays on its orders. Delete the key in Stripe too.";
}

/** Close a page that was opened, and keep what came of it. */
async function close(db: D1Database, account: Kept, one: Attempt, now: number, send: Send): Promise<void> {
	// One that never got a name was never shown to anyone.
	if (one.session === "") return void (await db.prepare("UPDATE checkouts SET status = 'expired' WHERE ref = ? AND status = 'open'").bind(one.ref).run());
	await settle(db, await closePage(account.secret, one.session, now, send), now);
}

/**
 * Close the pages an order's sponsor can pay on, because what it owes is about
 * to change. False when one can't be, or was paid and the money isn't there yet.
 */
export async function closePages(db: D1Database, order: number, now: number, send: Send = fetch): Promise<boolean> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT * FROM checkouts WHERE order_id = ? AND (status = 'sent' OR (status = 'open' AND ends > ?))")
		.bind(order, now)
		.all<Attempt>();
	if (results.length === 0) return true;
	const account = await kept(db);
	if (!account || results.some((one) => one.status === "sent")) return false;
	try {
		for (const one of results) await close(db, account, one, now, send);
	} catch (error) {
		if (!(error instanceof Refused)) throw error;
		console.error("[flight] A payment page wasn't closed:", error.message);
		return false;
	}
	return (await db.prepare("SELECT 1 FROM checkouts WHERE order_id = ? AND status = 'sent'").bind(order).first()) === null;
}

/** Write down that Stripe didn't answer as it should, and tell the operator once. */
async function failed(db: D1Database, account: Kept, error: Refused, now: number): Promise<void> {
	const tries = error.kind === "key" ? TRIES : account.tries + 1;
	await db.batch([
		db.prepare("UPDATE pay_accounts SET tries = ?1 WHERE id = 1 AND secret = ?2").bind(tries, account.secret),
		db.prepare("UPDATE pay_accounts SET error = ?1 WHERE id = 1 AND secret = ?2 AND error = '' AND tries >= ?3").bind(error.message, account.secret, TRIES),
		alerting(
			db,
			{
				subject: "Sponsors can’t pay through Stripe right now",
				text: `${error.message}\n\nYour ads go on as they are. Look under Connections in the admin. Payments made in the meantime are found once it works again.`,
			},
			now,
		),
	]);
}

/** Words for a sponsor, and never why: that is for the operator. */
const later = (name: string): Problem => new Problem(`The payment page couldn’t be opened. Try again later, or ask ${name}.`);

/**
 * Open a page for exactly what an order owes now, and return its address. Null
 * when there is nothing to pay after all, because an earlier page was paid.
 *
 * @param back The sponsor's private page.
 * @param change A change of the order they pay for, which costs its own price and is made once that arrived (amend.ts).
 */
export async function openPayment(
	db: D1Database,
	id: number,
	name: string,
	back: string,
	now: number,
	send: Send = fetch,
	change?: { id: number; amount: number; what: string },
): Promise<string | null> {
	const account = await kept(db);
	if (!account) throw later(name);
	const { results: open } = await db.prepare("SELECT * FROM checkouts WHERE order_id = ? AND status IN ('open', 'sent')").bind(id).all<Attempt>();
	if (open.some((one) => one.status === "sent")) return null;
	const ref = newKey();
	try {
		// An earlier page goes first. If it was paid a moment ago, that is found here.
		for (const one of open) await close(db, account, one, now, send);
		const booked = await loadOrder(db, id);
		const order = booked.orders[0];
		const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
		const sent = await db.prepare("SELECT 1 FROM checkouts WHERE order_id = ? AND status = 'sent'").bind(id).first();
		if (sent || !order || !(change ? order.kind === "paid" : isPayableHere(order, today))) return null;
		const owed = change ? change.amount : owing(order, today).now;
		const ends = now + OPEN;
		// Kept before Stripe hears of it, so that a payment is known even when its answer gets lost.
		await db
			.prepare("INSERT INTO checkouts (ref, order_id, amount, currency, live, status, at, ends, change_id) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)")
			.bind(ref, id, owed, order.currency, account.live, now, ends, change?.id ?? 0)
			.run();
		const what = change ? `Your ad on ${name}: ${change.what}` : `Your ad on ${name}, ${span(order.starts, order.ends)}`;
		const made = await openPage(
			account.secret,
			{ ref, amount: toStripe(owed, order.currency), currency: order.currency, what, note: `Order #${id}: ad on ${name}`, back, ends },
			send,
		);
		await db.prepare("UPDATE checkouts SET session = ? WHERE ref = ?").bind(made.session, ref).run();
		if (!made.url.startsWith("https://")) throw new Refused("wrong", "Stripe gave no address to pay at.");
		return made.url;
	} catch (error) {
		if (!(error instanceof Refused)) throw error;
		console.error("[flight] A payment page wasn't opened:", error.message);
		if (error.kind !== "wrong") await failed(db, account, error, now);
		else {
			const told = await db
				.prepare("SELECT 1 FROM checkouts WHERE order_id = ? AND error <> '' AND at > ?")
				.bind(id, now - 86400)
				.first();
			await db.batch([
				db.prepare("UPDATE checkouts SET status = 'failed', error = ? WHERE ref = ?").bind(error.message, ref),
				...(told ? [] : [alerting(db, { subject: `Order #${id} can’t be paid through Stripe`, text: `Its sponsor pressed Pay. ${error.message}` }, now)]),
			]);
		}
		throw later(name);
	}
}

/** A sponsor comes back from paying. Whether it is known by now what came of it. */
export async function cameBack(db: D1Database, order: number, session: string, now: number, send: Send = fetch): Promise<boolean> {
	const account = await kept(db);
	const one = await db.prepare("SELECT * FROM checkouts WHERE order_id = ? AND session = ? AND session <> ''").bind(order, session).first<Attempt>();
	// An address someone made up changes nothing.
	if (one?.status !== "open") return true;
	if (!account) return false;
	try {
		await settle(db, await readPage(account.secret, session, now, send), now);
		return true;
	} catch (error) {
		console.error("[flight] A payment wasn't looked up:", error instanceof Refused ? error.message : error);
		return false;
	}
}

/** Keep what became of a page. The same thing told again changes nothing. */
async function settle(db: D1Database, { ref, state, payment, amount, currency, at }: Checkout, now: number): Promise<void> {
	// Whatever else is sold through the same account isn't ours.
	const one = /^[a-f0-9]{32}$/.test(ref) ? await db.prepare("SELECT * FROM checkouts WHERE ref = ?").bind(ref).first<Attempt>() : null;
	if (!one || one.status === state || one.status === "paid" || state === "open") return;
	const id = one.order_id;
	if (state === "expired") return void (await db.prepare("UPDATE checkouts SET status = 'expired' WHERE ref = ? AND status = 'open'").bind(ref).run());

	const booked = await loadOrder(db, id);
	const order = booked.orders[0];
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	const said = priceIn(fromStripe(amount, currency), currency);
	const test = one.live ? "" : " This was a test in a sandbox: no money moved.";
	if (state === "sent") {
		await db.batch([
			db.prepare("UPDATE checkouts SET status = 'sent' WHERE ref = ? AND status IN ('open', 'expired')").bind(ref),
			onOrder(db, id, `${said} is on its way through Stripe`, now),
			// The sponsor did their part, so nobody else gets their days while the bank does its own.
			db
				.prepare("UPDATE orders SET held_until = ?1 WHERE changes() > 0 AND id = ?2 AND status = 'draft' AND held_until <> '' AND held_until < ?1")
				.bind(addDays(today, ON_ITS_WAY), id),
		]);
		return;
	}
	if (state === "failed") {
		await db.batch([
			db.prepare("UPDATE checkouts SET status = 'failed' WHERE ref = ? AND status <> 'paid' AND status <> 'failed'").bind(ref),
			onOrder(db, id, `A payment of ${said} through Stripe didn’t arrive`, now),
			alerting(
				db,
				{
					subject: `A payment for order #${id} didn’t arrive`,
					text: `The sponsor paid ${said} from their bank, and the bank didn’t send it. Their page asks for it again.${test}`,
				},
				now,
			),
		]);
		return;
	}
	const units = fromStripe(amount, currency);
	const fits = order?.currency === currency;
	await db.batch([
		db.prepare("UPDATE checkouts SET status = 'paid' WHERE ref = ? AND status <> 'paid'").bind(ref),
		...(fits
			? [
					db
						.prepare("INSERT INTO payments (order_id, day, amount, source, external) SELECT ?, ?, ?, ?, ? WHERE changes() > 0 ON CONFLICT DO NOTHING")
						.bind(id, dayIn(at, booked.sites[0]?.time_zone ?? "UTC"), units, one.live ? "stripe" : "stripe-test", payment || one.session),
				]
			: []),
		onOrder(db, id, `Paid through Stripe: ${fromUnits(units, currency)} ${currency}${one.live ? "" : ", as a test"}`, now),
		// What a change of the order cost is told with what became of it.
		...(fits && one.change_id
			? []
			: [alerting(db, { subject: `Order #${id} was paid: ${said}`, text: `${whatNow(order, units, currency, today)}${test}` }, now)]),
		...(fits ? authorizing(db, id, today, STRIPE, now) : []),
	]);
	if (fits && one.change_id) await paidFor(db, one.change_id, STRIPE, now);
}

/** What a payment means for its order, for the operator. */
function whatNow(order: Order | undefined, units: number, currency: string, today: string): string {
	if (!order) return "That order was deleted in the meantime. Refund the payment in Stripe if it isn’t yours to keep.";
	if (order.currency !== currency)
		return `The order is in ${order.currency} now, so the payment isn’t counted on it. Refund it in Stripe, or put the order back in ${currency} and record it by hand.`;
	if (order.status === "cancelled") return "The order was cancelled, so refund it in Stripe if you agreed to that.";
	const { owed } = owing(order, today);
	const more = units > owed ? ` That is ${priceIn(units - owed, currency)} more than was owed. Refund the rest in Stripe if it was paid twice.` : "";
	if (units < owed) {
		const live = order.status === "draft" && order.prepaid && !lapsed(order, today) && missing({ ...order, received: order.received + units }) === 0;
		return `${live ? "That is enough for it to go live, so it is authorized now and runs on its days. " : ""}${priceIn(owed - units, currency)} is still owed.`;
	}
	if (order.status !== "draft") return `The order is paid in full.${more}`;
	if (!order.prepaid) return `The order is paid in full, and still a draft. Authorize it to run it.${more}`;
	return lapsed(order, today)
		? `The order is paid in full, but the hold on its days had ended, so it is still a draft. See whether they are free, then authorize it or refund it in Stripe.${more}`
		: `The order is paid in full, so it is authorized now and runs on its days.${more}`;
}

/** The payment on an order that something went back from. */
const paidWith = (db: D1Database, payment: string) =>
	payment === ""
		? null
		: db
				.prepare(
					"SELECT p.id, p.order_id, p.source, o.currency FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.external = ? AND p.source <> '' AND p.amount > 0",
				)
				.bind(payment)
				.first<{ id: number; order_id: number; source: string; currency: string }>();

/** Money went back for a payment. Below 0 is how payments say it. */
const goneBack = (db: D1Database, order: number, back: Return, source: string, zone: string) =>
	db
		.prepare("INSERT INTO payments (order_id, day, amount, source, external) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
		.bind(order, dayIn(back.at, zone), -fromStripe(back.amount, back.currency), source, back.id);

const zoneOf = async (db: D1Database, order: number): Promise<string> => (await loadOrder(db, order)).sites[0]?.time_zone ?? "UTC";

async function refunded(db: D1Database, back: Return, now: number): Promise<void> {
	const from = await paidWith(db, back.payment);
	if (!from || from.currency !== back.currency) return;
	const said = priceIn(fromStripe(back.amount, back.currency), back.currency);
	if (back.state === "gone") {
		await db.batch([
			goneBack(db, from.order_id, back, from.source, await zoneOf(db, from.order_id)),
			onOrder(db, from.order_id, `Refunded through Stripe: ${said}`, now),
		]);
		return;
	}
	await db.batch([
		db.prepare("DELETE FROM payments WHERE external = ?").bind(back.id),
		onOrder(db, from.order_id, `A refund of ${said} didn’t go through`, now),
		alerting(
			db,
			{ subject: `A refund for order #${from.order_id} didn’t go through`, text: `Stripe couldn’t give ${said} back. Look at the payment in Stripe.` },
			now,
		),
	]);
}

async function disputed(db: D1Database, dispute: Return, now: number): Promise<void> {
	const from = await paidWith(db, dispute.payment);
	if (!from) return;
	const order = from.order_id;
	const said = priceIn(fromStripe(dispute.amount, dispute.currency), dispute.currency);
	const [state, what, text] = {
		open: ["open", `Disputed at the sponsor’s bank: ${said}`, "Answer it in Stripe before its deadline. The ad goes on until you pause its order."],
		gone: ["lost", `Dispute lost: ${said}`, "The bank gave the money back to the sponsor. The ad goes on until you pause its order."],
		off: ["won", `Dispute over: ${said} stays yours`, "There is nothing more to do."],
	}[dispute.state];
	await db.batch([
		db.prepare("UPDATE payments SET disputed = ?1 WHERE id = ?2 AND disputed <> ?1").bind(`${dispute.id}:${state}`, from.id),
		onOrder(db, order, what, now),
		alerting(db, { subject: `Order #${order}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`, text }, now),
		...(dispute.state === "gone" && from.currency === dispute.currency ? [goneBack(db, order, dispute, from.source, await zoneOf(db, order))] : []),
	]);
}

/**
 * Ask Stripe what happened. Without an account it costs one read.
 *
 * @param hourly Whether to ask also when nobody is paying.
 */
export async function lookForPayments(db: D1Database, now: number, hourly: boolean, send: Send = fetch): Promise<void> {
	const account = await kept(db);
	if (!account) return;
	const waiting = await db.prepare("SELECT 1 FROM checkouts WHERE status IN ('open', 'sent') LIMIT 1").first();
	if (!hourly && !waiting) return;
	try {
		const news = await newsSince(account.secret, Math.max(account.looked - AGAIN, now - MONTH), send);
		let all = true;
		// Payments first, so that what went back finds its own.
		const steps = [
			...news.checkouts.map((one) => () => settle(db, one, now)),
			...news.refunds.map((one) => () => refunded(db, one, now)),
			...news.disputes.map((one) => () => disputed(db, one, now)),
		];
		for (const step of steps)
			await step().catch((error) => {
				all = false;
				console.error("[flight] A payment wasn't kept:", error);
			});
		if (waiting) await lookAtOld(db, account, now, send);
		await finishPaid(db, STRIPE, now);
		// What couldn't be kept is asked for again next time.
		await db
			.prepare("UPDATE pay_accounts SET looked = CASE WHEN ?1 THEN ?2 ELSE looked END, tries = 0, error = '' WHERE id = 1 AND secret = ?3")
			.bind(all ? 1 : 0, now, account.secret)
			.run();
	} catch (error) {
		if (!(error instanceof Refused)) throw error;
		await failed(db, account, error, now);
	}
	if (hourly)
		await db
			.prepare("DELETE FROM checkouts WHERE status = 'expired' AND at < ?")
			.bind(now - MONTH)
			.run();
}

/** Pages that should be over by now and weren't heard of again, such as after the key was gone for a while. */
async function lookAtOld(db: D1Database, account: Kept, now: number, send: Send): Promise<void> {
	const { results } = await db
		.prepare("SELECT * FROM checkouts WHERE (status = 'open' AND ends < ?1) OR (status = 'sent' AND at < ?2) ORDER BY at LIMIT ?3")
		.bind(now - AGAIN, now - ON_ITS_WAY * 86400, FEW)
		.all<Attempt>();
	const over = (one: Attempt) => db.prepare("UPDATE checkouts SET status = 'expired' WHERE ref = ? AND status <> 'paid'").bind(one.ref).run();
	for (const one of results) {
		if (one.session === "") {
			await over(one);
			continue;
		}
		try {
			const found = await readPage(account.secret, one.session, now, send);
			// No bank takes a month.
			await settle(db, found.state === "sent" && one.at < now - MONTH ? { ...found, state: "failed" } : found, now);
		} catch (error) {
			// It was opened in another account.
			if (!(error instanceof Refused) || error.kind !== "wrong") throw error;
			await over(one);
		}
	}
}
