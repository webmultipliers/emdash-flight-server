/**
 * Other tools, such as a CRM, a spreadsheet or bookkeeping. One is told by a
 * signed message when a request arrives or an order changes, or has an address
 * where it can read (feeds.ts).
 *
 * Nothing is queued: the change log and the requests are there already, and
 * each connection remembers how far it was told. So a change never waits for
 * another program, none is skipped, and one that can't be reached is told in
 * the same order once it can. A message can come twice, with the same ID.
 *
 * They are signed as the Standard Webhooks specification says, which has
 * ready-made code to check them in most languages.
 */

import { alerting } from "./alerts.ts";
import { isPayLink } from "./creative.ts";
import { FILES, tell } from "./feeds.ts";
import { newKey } from "./links.ts";
import { ready } from "./schema.ts";
import { type Actor, Problem, type Values } from "./store.ts";

export type Kind = "send" | "read";

export interface Connection {
	id: number;
	/** Whether it is told ("send") or reads ("read"). */
	kind: Kind;
	name: string;
	/** Where messages go. Such an address can be a key itself, so only the Integrations screen shows it. */
	url: string;
	/** What messages are signed with, or the key in the address to read. */
	secret: string;
	/** What it is told about, or the files it can read, comma-separated. */
	covers: string;
	/** Whether it gets contact details too. */
	people: number;
	enabled: number;
	/** The newest change and request it was told about. */
	last_change: number;
	last_request: number;
	/** When it can be tried next, how often that failed since the last success, and why. */
	next: number;
	tries: number;
	error: string;
	/** When it last took a message, or read. */
	used: number;
}

/** What a tool can be told about. */
export const ABOUT: Record<string, string> = {
	requests: "A request arrives, or is booked, declined or deleted",
	orders: "An order is added, changed, paid or deleted",
};

/** The most connections, so that telling them fits in a minute's work. */
const MOST = 10;
/** The most messages one connection gets in a minute. */
const TOGETHER = 10;
/** How long a tool has to answer, in milliseconds. */
const PATIENCE = 10_000;
/** How long one Worker has a connection to itself, in seconds: longer than its messages can take. */
const HELD = TOGETHER * (PATIENCE / 1000) + 60;
/** The longest wait between two tries, in seconds, and how many tries there are: about two days of them. */
const LONGEST = 6 * 3600;
const TRIES = 16;

type Send = (url: string, init: RequestInit) => Promise<Response>;

const base64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
const newSecret = (kind: Kind): string => (kind === "read" ? newKey() : `whsec_${base64(crypto.getRandomValues(new Uint8Array(32)))}`);

/** Every connection, the oldest first. */
export async function connectionsOf(db: D1Database): Promise<Connection[]> {
	await ready(db);
	return (await db.prepare("SELECT * FROM connections ORDER BY id").all<Connection>()).results;
}

async function find(db: D1Database, id: number): Promise<Connection> {
	await ready(db);
	const found = await db.prepare("SELECT * FROM connections WHERE id = ?").bind(id).first<Connection>();
	if (!found) throw new Problem("That connection is gone.");
	return found;
}

/** Its name is in the log, and never its address or key. */
const logged = (db: D1Database, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'server', 0, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, what);

/** Add a connection, or change one. */
export async function saveConnection(db: D1Database, kind: string, id: number | null, values: Values, actor: Actor, now: number): Promise<string> {
	if (kind !== "send" && kind !== "read") throw new Problem("Choose what the tool does.");
	const [name, url] = [values.name, values.url].map((one) => (typeof one === "string" ? one.trim() : ""));
	if (name === "" || name.length > 60) throw new Problem("Give it a name of up to 60 characters, such as Bookkeeping.");
	if (kind === "send" && (!isPayLink(url) || url.length > 2000))
		throw new Problem("The address has to start with https:// and be the whole one your tool gave you.");
	const covers = Object.keys(kind === "send" ? ABOUT : FILES).filter((one) => Array.isArray(values.covers) && values.covers.includes(one));
	if (covers.length === 0) throw new Problem(kind === "send" ? "Choose what to tell it." : "Choose what it can read.");
	const people = values.people === true ? 1 : 0;
	if (id !== null) {
		const before = await find(db, id);
		if (before.kind !== kind) throw new Problem("That connection is gone.");
		await db.batch([
			// A corrected address is tried right away.
			db
				.prepare("UPDATE connections SET name = ?1, url = ?2, covers = ?3, people = ?4, next = 0, tries = 0, error = '' WHERE id = ?5")
				.bind(name, url, covers.join(","), people, id),
			logged(db, `Connection “${name}” changed`, actor, now),
		]);
		return "Saved.";
	}
	await ready(db);
	const [added] = await db.batch([
		db
			.prepare(
				`INSERT INTO connections (kind, name, url, secret, covers, people, last_change, last_request)
				SELECT ?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(id), 0) FROM changes), (SELECT COALESCE(MAX(id), 0) FROM sponsor_requests)
				WHERE (SELECT COUNT(*) FROM connections) < ${MOST}`,
			)
			.bind(kind, name, url, newSecret(kind), covers.join(","), people),
		logged(db, `Connection “${name}” added`, actor, now),
	]);
	if (added.meta.changes === 0) throw new Problem(`There can be ${MOST} connections. Delete one first.`);
	return kind === "send" ? "Added. It is told about what happens from now on." : "Added. Its addresses are ready to copy.";
}

/** Stop a connection, or go on with it. What happened in between is told then. */
export async function setConnected(db: D1Database, id: number, on: boolean, actor: Actor, now: number): Promise<string> {
	const one = await find(db, id);
	await db.batch([
		db.prepare("UPDATE connections SET enabled = ?1, next = 0, tries = 0, error = '' WHERE id = ?2").bind(on ? 1 : 0, id),
		logged(db, `Connection “${one.name}” turned ${on ? "on" : "off"}`, actor, now),
	]);
	if (!on) return "It is off.";
	return one.kind === "send" ? "On. Within a minute it is told what it missed." : "Its addresses work again.";
}

/** Give a connection a new key, so that whoever has the old one is out. */
export async function renewSecret(db: D1Database, id: number, actor: Actor, now: number): Promise<string> {
	const one = await find(db, id);
	await db.batch([
		db.prepare("UPDATE connections SET secret = ? WHERE id = ?").bind(newSecret(one.kind), id),
		logged(db, `Connection “${one.name}” has a new key`, actor, now),
	]);
	return one.kind === "send" ? "The new key signs from now on." : "The old addresses no longer work.";
}

export async function dropConnection(db: D1Database, id: number, actor: Actor, now: number): Promise<string> {
	const one = await find(db, id);
	await db.batch([db.prepare("DELETE FROM connections WHERE id = ?").bind(id), logged(db, `Connection “${one.name}” deleted`, actor, now)]);
	return "Deleted.";
}

interface Message {
	/** The same each time it is sent, so that a tool can leave out a repeat. */
	id: string;
	type: string;
	/** When it happened, in seconds. */
	at: number;
	data: object;
}

/** A message's signature, over its ID, the time it is sent and its body. */
async function signature(secret: string, id: string, now: number, body: string): Promise<string> {
	const raw = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (letter) => letter.charCodeAt(0));
	const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return `v1,${base64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${now}.${body}`))))}`;
}

/** Google's scripts take a message, then lead to a page with their answer. Any other redirect means that nobody took it. */
function taken(url: string, answer: Response): boolean {
	if (answer.ok) return true;
	const to = answer.headers.get("Location") ?? "";
	return answer.status === 302 && new URL(url).hostname === "script.google.com" && to.startsWith("https://script.googleusercontent.com/");
}

/** Send one message. Returns why it wasn't taken, or nothing. */
async function post({ url, secret }: Connection, { id, type, at, data }: Message, now: number, send: Send): Promise<string> {
	const body = JSON.stringify({ type, timestamp: new Date(at * 1000).toISOString(), data });
	try {
		const answer = await send(url, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"User-Agent": "EmDash-Flight-Server",
				"webhook-id": id,
				"webhook-timestamp": String(now),
				"webhook-signature": await signature(secret, id, now, body),
			},
			body,
			redirect: "manual",
			signal: AbortSignal.timeout(PATIENCE),
		});
		await answer.body?.cancel();
		if (taken(url, answer)) return "";
		return answer.status >= 300 && answer.status < 400 ? "The address leads to another one. Use that one." : `It answered with an error, ${answer.status}.`;
	} catch (error) {
		return error instanceof Error && error.name === "TimeoutError" ? "It didn’t answer within ten seconds." : "It couldn’t be reached.";
	}
}

/** Send a message with nothing in it, and say what came of it. */
export async function sendTest(db: D1Database, id: number, now: number, send: Send = fetch): Promise<string> {
	const one = await find(db, id);
	if (one.kind !== "send") throw new Problem("That connection reads. Open its address to try it.");
	const why = await post(one, { id: `msg_test_${id}_${now}`, type: "test", at: now, data: { message: "This is a test from your ad server." } }, now, send);
	if (why) throw new Problem(why);
	return "It took the test.";
}

type Logged = { id: number; at: number; record: "order" | "request"; record_id: number; what: string };

/** What there is to tell a connection, in the order it happened, and how far that goes. */
async function news(db: D1Database, one: Connection): Promise<{ changes: Logged[]; arrived: { id: number; at: number }[]; change: number }> {
	const [about, requests] = [one.covers.split(",").map((each) => each.slice(0, -1)), one.covers.includes("requests")];
	const [changes, arrived, newest] = await db.batch([
		db
			.prepare(
				`SELECT id, at, record, record_id, what FROM changes WHERE id > ?1 AND record IN (SELECT value FROM json_each(?2)) ORDER BY id LIMIT ${TOGETHER}`,
			)
			.bind(one.last_change, JSON.stringify(about)),
		db.prepare(`SELECT id, at FROM sponsor_requests WHERE id > ?1 AND ?2 ORDER BY id LIMIT ${TOGETHER}`).bind(one.last_request, requests ? 1 : 0),
		db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM changes"),
	]);
	return { changes: changes.results as Logged[], arrived: arrived.results as { id: number; at: number }[], change: (newest.results as { id: number }[])[0].id };
}

/** The message about one change, or null when its record is gone and a later one says so. */
async function about(db: D1Database, one: Connection, { id, at, record, record_id: which, what }: Logged, now: number): Promise<Message | null> {
	const its = { id: `msg_change_${id}`, at };
	const data = await tell(db, record, which, one.people === 1, now);
	if (data) return { ...its, type: `${record}.changed`, data: { what, [record]: data } };
	return what === "Deleted" ? { ...its, type: `${record}.deleted`, data: { what, [record]: { id: which } } } : null;
}

/** Tell one connection what it doesn't know yet. */
async function tellOne(db: D1Database, one: Connection, now: number, send: Send): Promise<void> {
	const { changes, arrived, change } = await news(db, one);
	// Past what isn't for it, so that the next look has less to read.
	const end = changes.length < TOGETHER ? change : (changes.at(-1) as Logged).id;
	const quiet = changes.length === 0 && arrived.length === 0;
	if (quiet && end === one.last_change) return;
	// Taken first, so that a second trigger at the same time leaves it alone.
	const took = await db
		.prepare(
			"UPDATE connections SET next = ?1, last_change = CASE WHEN ?2 THEN ?3 ELSE last_change END WHERE id = ?4 AND next = ?5 AND last_change = ?6 AND last_request = ?7",
		)
		.bind(quiet ? 0 : now + HELD, quiet ? 1 : 0, end, one.id, one.next, one.last_change, one.last_request)
		.run();
	if (quiet || took.meta.changes === 0) return;

	const steps: { message: () => Promise<Message | null>; column: "last_change" | "last_request"; to: number }[] = [
		// A request arrives before anything can become of it.
		...arrived.map((request) => ({
			message: async () => {
				const data = await tell(db, "request", request.id, one.people === 1, now);
				return data && { id: `msg_request_${request.id}`, type: "request.received", at: request.at, data: { what: "Received", request: data } };
			},
			column: "last_request" as const,
			to: request.id,
		})),
		...changes.map((each) => ({ message: () => about(db, one, each, now), column: "last_change" as const, to: each.id })),
	];
	for (const { message, column, to } of steps) {
		let made: Message | null;
		try {
			made = await message();
		} catch (error) {
			// It is tried again as one that didn't arrive is, so nobody waits for it without a word.
			console.error("[flight] A message to a connection couldn't be written:", error);
			return failed(db, one, "This server couldn’t write the message.", now);
		}
		const why = made ? await post(one, made, now, send) : "";
		if (why) return failed(db, one, why, now);
		await db
			.prepare(`UPDATE connections SET ${column} = ?1, tries = 0, error = ''${made ? ", used = ?3" : ""} WHERE id = ?2`)
			.bind(...(made ? [to, one.id, now] : [to, one.id]))
			.run();
	}
	await db.prepare("UPDATE connections SET next = 0, last_change = ?1 WHERE id = ?2").bind(end, one.id).run();
}

/** Try it again later and later, for about two days. Then it waits for the administrators, who are told. */
async function failed(db: D1Database, one: Connection, why: string, now: number): Promise<void> {
	const tries = (await find(db, one.id)).tries + 1;
	const over = tries >= TRIES;
	await db.batch([
		db
			.prepare("UPDATE connections SET tries = ?1, next = ?2, error = ?3, enabled = ?4 WHERE id = ?5 AND enabled = 1")
			.bind(tries, over ? 0 : now + Math.min(LONGEST, 60 * 2 ** tries), why, over ? 0 : 1, one.id),
		...(over
			? [
					alerting(
						db,
						{
							subject: `“${one.name}” no longer hears from your ad server`,
							text: `Your ad server tried to tell “${one.name}” about a change for about two days. ${why}\n\nNothing is lost. Open Integrations in the admin, correct it and turn it on again. It is then told everything it missed.`,
						},
						now,
					),
				]
			: []),
	]);
}

/** Tell every connection that is due. Without any, it costs a read a minute. */
export async function deliver(db: D1Database, now: number, send: Send = fetch): Promise<void> {
	const due = (await connectionsOf(db)).filter((one) => one.kind === "send" && one.enabled === 1 && one.next <= now);
	await Promise.all(due.map((one) => tellOne(db, one, now, send).catch((error) => console.error("[flight] A connection wasn't told:", error))));
}
