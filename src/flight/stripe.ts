/**
 * Stripe, as pay.ts needs it: open a page to pay on, close one, look at one,
 * and list what happened. Another payment service would be a file like this
 * one. It knows nothing about orders, and keeps nothing.
 *
 * The key is a restricted one of the operator's own account. It can't refund
 * or pay out, and it is never in a message or a log.
 */

/** What Stripe calls the version of its answers this file reads. */
const VERSION = "2026-12-16.endive";
const API = "https://api.stripe.com/v1/";
/** How long Stripe has to answer, in milliseconds. */
const PATIENCE = 10_000;
/** The most pages of events one look reads, with 100 on each. */
const PAGES = 20;

export type Send = (url: string, init: RequestInit) => Promise<Response>;

/** A page to pay on. */
export interface Checkout {
	/** Stripe's name for it. */
	session: string;
	/** The name pay.ts gave it. */
	ref: string;
	/** "sent" is a payment that takes days to arrive, such as a bank debit. */
	state: "open" | "sent" | "paid" | "failed" | "expired";
	/** Where the sponsor pays, while it is open. */
	url: string;
	/** Stripe's name for the payment, once there is one. */
	payment: string;
	/** In the smallest unit, as Stripe counts it. */
	amount: number;
	currency: string;
	/** When, in seconds. */
	at: number;
}

/** Money that goes back, or that a bank wants back. */
export interface Return {
	id: string;
	payment: string;
	amount: number;
	currency: string;
	/** "off" is a refund that didn't go through, or a dispute that was won. "open" is a dispute nobody decided yet. */
	state: "gone" | "off" | "open";
	at: number;
}

/** What happened since a moment, each thing once, as it is now, the oldest first. */
export interface News {
	checkouts: Checkout[];
	refunds: Return[];
	disputes: Return[];
	/** Where it stopped reading, when there was more than one look reads: what happened before that moment isn't in it. 0 when all of it is. */
	missed: number;
}

/** Why Stripe didn't do something. */
export class Refused extends Error {
	/** What kind it is: the key doesn't work or may not do this, Stripe can't be reached or is too busy, or this one request is wrong. */
	readonly kind: "key" | "away" | "wrong";
	constructor(kind: "key" | "away" | "wrong", message: string) {
		super(message);
		this.kind = kind;
	}
}

type Row = Record<string, unknown>;

async function ask(key: string, path: string, body: Record<string, string> | null, send: Send, once = ""): Promise<Row> {
	let answer: Response;
	let said: Row;
	try {
		answer = await send(API + path, {
			method: body ? "POST" : "GET",
			headers: {
				Authorization: `Bearer ${key}`,
				"Stripe-Version": VERSION,
				...(body && { "Content-Type": "application/x-www-form-urlencoded" }),
				...(once && { "Idempotency-Key": once }),
			},
			...(body && { body: new URLSearchParams(body).toString() }),
			signal: AbortSignal.timeout(PATIENCE),
		});
		said = (await answer.json()) as Row;
	} catch {
		// The error itself could hold the request, so it isn't passed on.
		throw new Refused("away", "Stripe couldn’t be reached.");
	}
	if (answer.ok) return said;
	const { message, code } = (said.error ?? {}) as { message?: unknown; code?: unknown };
	if (answer.status === 401) throw new Refused("key", "Stripe doesn’t know the key. It was mistyped, deleted, or it expired.");
	if (answer.status === 403) throw new Refused("key", "The key may not do this. It lacks a permission, or it only works from some addresses.");
	if (answer.status === 429 || answer.status >= 500) throw new Refused("away", `Stripe answered with an error, ${answer.status}.`);
	const why = typeof code === "string" && Object.hasOwn(WHY, code) ? WHY[code] : typeof message === "string" ? `Stripe said: ${message.slice(0, 300)}` : "";
	throw new Refused("wrong", why || `Stripe answered with an error, ${answer.status}.`);
}

const WHY: Record<string, string> = {
	amount_too_small: "The amount is below the least Stripe takes, which is about half a dollar.",
	amount_too_large: "The amount is more than Stripe takes in one payment.",
	resource_missing: "Stripe has no such payment page.",
};

const word = (value: unknown): string => (typeof value === "string" ? value : "");
/** Something Stripe names by its ID alone, or whole. */
const idOf = (value: unknown): string => (typeof value === "object" && value !== null ? word((value as Row).id) : word(value));

function toCheckout(one: Row, at: number, failed = false): Checkout {
	const state = one.status === "open" ? "open" : one.status === "expired" ? "expired" : one.payment_status === "unpaid" ? (failed ? "failed" : "sent") : "paid";
	return {
		session: word(one.id),
		ref: word(one.client_reference_id),
		state,
		url: word(one.url),
		payment: idOf(one.payment_intent),
		amount: Number(one.amount_total ?? 0),
		currency: word(one.currency).toUpperCase(),
		at,
	};
}

/** What a key has to be allowed to do, by the names in Stripe's list of permissions. */
export const PERMISSIONS: { name: string; what: string }[] = [
	{ name: "Checkout Sessions", what: "Write" },
	{ name: "Charges and Refunds", what: "Read" },
	{ name: "Disputes", what: "Read" },
	{ name: "Events", what: "Read" },
];

/** What is wrong with a key as it was typed, or empty. */
export function keyProblem(key: string): string {
	if (/^rk_(live|test)_[A-Za-z0-9]{10,250}$/.test(key)) return "";
	if (key.startsWith("sk_"))
		return "That key can do everything in your Stripe account, so it isn’t kept here. Make a restricted key, which starts with rk_, as this screen says.";
	if (key.startsWith("pk_")) return "That is the publishable key. This needs a restricted key, which starts with rk_.";
	return "Paste the whole restricted key. It starts with rk_live_ or rk_test_.";
}

export const isLive = (key: string): boolean => key.startsWith("rk_live_");

/** The permissions a key lacks, by asking Stripe for something with each. Nothing is made or changed. */
export async function lacking(key: string, send: Send): Promise<string[]> {
	const none = `cs_${isLive(key) ? "live" : "test"}_none`;
	const tries = await Promise.all(
		[
			// Closing a page that doesn't exist: whoever may do it is told that it isn't there.
			() => ask(key, `checkout/sessions/${none}/expire`, {}, send),
			() => ask(key, "refunds?limit=1", null, send),
			() => ask(key, "disputes?limit=1", null, send),
			() => ask(key, "events?limit=1", null, send),
		].map((one) =>
			one().then(
				() => null,
				(error: unknown) => error as Refused,
			),
		),
	);
	const away = tries.find((one) => one !== null && one.kind !== "wrong" && (one.kind !== "key" || one.message.includes("doesn’t know")));
	if (away) throw away;
	return PERMISSIONS.filter((_, place) => tries[place]?.kind === "key").map(({ name, what }) => `${name}: ${what}`);
}

/** Open a page to pay one amount on. */
export async function openPage(
	key: string,
	wanted: { ref: string; amount: number; currency: string; what: string; note: string; back: string; ends: number },
	send: Send,
): Promise<Checkout> {
	const { ref, amount, currency, what, note, back, ends } = wanted;
	const made = await ask(
		key,
		"checkout/sessions",
		{
			mode: "payment",
			client_reference_id: ref,
			"line_items[0][quantity]": "1",
			"line_items[0][price_data][currency]": currency.toLowerCase(),
			"line_items[0][price_data][unit_amount]": String(amount),
			"line_items[0][price_data][product_data][name]": what,
			"payment_intent_data[description]": note,
			// The order's own currency and amount, and no other.
			"adaptive_pricing[enabled]": "false",
			success_url: `${back}?paid={CHECKOUT_SESSION_ID}`,
			cancel_url: back,
			expires_at: String(ends),
		},
		send,
		ref,
	);
	return toCheckout(made, 0);
}

export async function readPage(key: string, session: string, now: number, send: Send): Promise<Checkout> {
	return toCheckout(await ask(key, `checkout/sessions/${encodeURIComponent(session)}`, null, send), now);
}

/** Close a page, so that nobody can pay on it any more. One that was paid just now can't be closed, and is returned as it is. */
export async function closePage(key: string, session: string, now: number, send: Send): Promise<Checkout> {
	try {
		return toCheckout(await ask(key, `checkout/sessions/${encodeURIComponent(session)}/expire`, {}, send), now);
	} catch (error) {
		if (error instanceof Refused && error.kind === "wrong") return readPage(key, session, now, send);
		throw error;
	}
}

const CHECKOUTS = [
	"checkout.session.completed",
	"checkout.session.async_payment_succeeded",
	"checkout.session.async_payment_failed",
	"checkout.session.expired",
];
const REFUNDS = ["refund.created", "refund.updated", "refund.failed"];
const DISPUTES = ["charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed"];

/**
 * What happened between two moments. Stripe lists the newest first and keeps 30
 * days. Of several events about one thing only the last counts, so reading the
 * same hour twice comes to the same.
 */
export async function newsSince(key: string, since: number, until: number, send: Send): Promise<News> {
	const types = [...CHECKOUTS, ...REFUNDS, ...DISPUTES].map((one) => `types[]=${one}`).join("&");
	const last = new Map<string, { type: string; one: Row; at: number }>();
	let after = "";
	let missed = 0;
	for (let page = 0; page < PAGES; page++) {
		const { data, has_more: more } = await ask(
			key,
			`events?limit=100&created[gte]=${since}&created[lte]=${until}&${types}${after && `&starting_after=${after}`}`,
			null,
			send,
		);
		const events = (Array.isArray(data) ? data : []) as Row[];
		for (const event of events) {
			const one = ((event.data ?? {}) as Row).object as Row | undefined;
			if (one && !last.has(word(one.id))) last.set(word(one.id), { type: word(event.type), one, at: Number(event.created) });
		}
		after = word(events.at(-1)?.id);
		if (!more || !after) break;
		if (page === PAGES - 1) missed = Number(events.at(-1)?.created);
	}
	const all = [...last.values()].reverse();
	const of = (types: string[]) => all.filter((each) => types.includes(each.type));
	const back = ({ one, at }: { one: Row; at: number }, state: Return["state"]): Return => ({
		id: word(one.id),
		payment: idOf(one.payment_intent),
		amount: Number(one.amount ?? 0),
		currency: word(one.currency).toUpperCase(),
		state,
		at,
	});
	return {
		missed,
		checkouts: of(CHECKOUTS).map(({ type, one, at }) => toCheckout(one, at, type.endsWith("payment_failed"))),
		refunds: of(REFUNDS).map((each) => back(each, each.one.status === "failed" || each.one.status === "canceled" ? "off" : "gone")),
		disputes: of(DISPUTES).map((each) =>
			back(each, each.one.status === "lost" ? "gone" : ["won", "warning_closed", "prevented"].includes(word(each.one.status)) ? "off" : "open"),
		),
	};
}

/** Currencies without a smaller unit, and with a thousandth, as Stripe counts them. Every other one has hundredths, also where that isn't usual. */
const WHOLE = ["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "VND", "VUV", "XAF", "XOF", "XPF"];
const THOUSANDTHS = ["BHD", "JOD", "KWD", "OMR", "TND"];

/** How many decimals Stripe gives a currency. */
export const placesOf = (currency: string): number => (WHOLE.includes(currency) ? 0 : THOUSANDTHS.includes(currency) ? 3 : 2);
/** In a currency with thousandths, Stripe takes only whole hundredths. */
export const isPayable = (amount: number, currency: string): boolean => Number.isInteger(amount) && (placesOf(currency) !== 3 || amount % 10 === 0);

/** Where the operator sees a payment in Stripe. */
export const paymentPage = (payment: string, live: boolean): string => `https://dashboard.stripe.com/${live ? "" : "test/"}payments/${payment}`;
