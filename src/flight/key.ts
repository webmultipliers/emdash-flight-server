/**
 * The key that signs what this server shows, and replacing it.
 *
 * A started Worker keeps the key, and looks for a newer one now and then. One
 * that meets a token it can't prove looks at once, so nothing is lost while
 * some have the new key and others don't yet. What the old key signed before
 * it was replaced counts for as long as it would have.
 */

import { type Meta, ready } from "./schema.ts";
import { isToken, LIFE, open, type Showing, sign, signed } from "./tokens.ts";

/** How long a started Worker keeps the key before it looks for a newer one, in seconds. */
const FRESH = 300;

/** How the row of a replaced key starts. The time of the last token it can have signed follows. */
const OLD = "secret.";

interface Keys {
	secret: string;
	old: { secret: string; until: number }[];
	/** What a sponsor's name for a reader's browser is made with. Replacing the key leaves it, so that what readers hid stays hidden. */
	hide: string;
	/** When the read of it began, by this Worker's clock. */
	at: number;
}

const kept = new WeakMap<D1Database, Keys>();

/** How often a started Worker looks for newer keys because it met a token it can't prove, and in how many seconds. Anyone can send made-up ones. */
const MOST_LOOKS = 5;
const LOOKS_IN = 10;
const looks = new WeakMap<D1Database, { since: number; so: number }>();

/** Whether it may look once more now. After a key was replaced one look is enough, because everyone after it has what it found. */
function mayLook(db: D1Database): boolean {
	const now = Date.now() / 1000;
	const before = looks.get(db);
	const its = before && now - before.since < LOOKS_IN && now >= before.since ? before : { since: now, so: 0 };
	looks.set(db, its);
	return its.so++ < MOST_LOOKS;
}

async function read(db: D1Database): Promise<Keys> {
	await ready(db);
	const at = Date.now() / 1000;
	const { results } = await db
		.prepare(`SELECT key, value FROM meta WHERE key IN ('secret', 'hide') OR (key > '${OLD}' AND key < 'secret/')`)
		.all<{ key: string; value: string }>();
	return keysIn({ values: Object.fromEntries(results.map((row) => [row.key, row.value])), at });
}

function keysIn({ values, at }: Meta): Keys {
	const { secret, hide = "" } = values;
	if (!secret) throw new Error("The Flight database has no token secret.");
	const old = Object.entries(values).filter(([key]) => key.startsWith(OLD));
	return { secret, hide, old: old.map(([key, value]) => ({ secret: value, until: Number(key.slice(OLD.length)) })), at };
}

/** Read the keys again. Each who asks reads for themselves, because nobody can wait for a request whose reader may leave. */
async function look(db: D1Database): Promise<Keys> {
	const next = await read(db).catch((error) => {
		// The ones it has still work.
		const have = kept.get(db);
		if (have) return have;
		throw error;
	});
	// A read that began later can say something newer, so it stays.
	if ((kept.get(db)?.at ?? 0) <= next.at) kept.set(db, next);
	return next;
}

async function keys(db: D1Database): Promise<Keys> {
	// The first ones are what the start read anyway. A reader who meets a Worker that just started waits for one trip less.
	const have = kept.get(db) ?? keysIn(await ready(db));
	if (Date.now() / 1000 - have.at >= FRESH) return look(db);
	if (!kept.has(db)) kept.set(db, have);
	return have;
}

/** The key that signs now. */
export const keyOf = async (db: D1Database): Promise<string> => (await keys(db)).secret;

/**
 * A sponsor's name for a reader's browser, which remembers the ones its reader
 * hid: it says no number of ours, and is the same for as long as this database
 * is. Null on a database that can't make one yet.
 */
export async function codeOf(db: D1Database, sponsor: number): Promise<string | null> {
	const { hide } = await keys(db);
	return hide === "" ? null : (await sign(`sponsor.${sponsor}`, hide)).slice(0, CODE);
}
const CODE = 16;
/** What this server is called when it asks whether an address leads to itself (own.ts). It names nobody. */
export async function serverId(db: D1Database): Promise<string> {
	const { hide, secret } = await keys(db);
	return (await sign("server", hide || secret)).slice(0, CODE);
}
/** A key that is never replaced, for what has to come out the same for as long as this database is: which ad a reader of an email gets (mail.ts). */
export async function lastingKey(db: D1Database): Promise<string> {
	const { hide, secret } = await keys(db);
	return hide || secret;
}
/** Whether something is such a name. */
export const isCode = (one: unknown): one is string => typeof one === "string" && /^[0-9a-f]{16}$/.test(one);

/** Whether one of our keys signed a text, now or before it was replaced. */
export async function ours(db: D1Database, text: string, signature: string): Promise<boolean> {
	const by = async ({ secret, old }: Keys) => {
		for (const one of [secret, ...old.map((each) => each.secret)]) if (await signed(text, signature, one)) return true;
		return false;
	};
	return (await by(await keys(db))) || (mayLook(db) && (await by(await look(db))));
}

/** Read a token this server made, or null. */
export const prove = (db: D1Database, token: unknown): Promise<Showing | null> => prover(db)(token);

/**
 * Reads the tokens of one request. However many of them nobody can prove, the
 * keys are read again once for all of them.
 */
export function prover(db: D1Database): (token: unknown) => Promise<Showing | null> {
	const by = async ({ secret, old }: Keys, token: string) => {
		const showing = await open(token, secret);
		if (showing) return showing;
		for (const one of old) {
			const before = await open(token, one.secret);
			// Whoever has the old key can't use it for anything later.
			if (before && before.issued <= one.until) return before;
		}
		return null;
	};
	let newer: Promise<Keys | null> | undefined;
	return async (token) => {
		if (!isToken(token)) return null;
		const showing = await by(await keys(db), token);
		if (showing) return showing;
		newer ??= mayLook(db) ? look(db) : Promise.resolve(null);
		const next = await newer;
		return next && by(next, token);
	};
}

/**
 * Sign with a new key from now on. What shows on pages already still counts,
 * for a day. Without `keep` it doesn't, and nor does anything a stolen key signs.
 */
export async function replaceKey(db: D1Database, now: number, keep: boolean): Promise<void> {
	const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
	await ready(db);
	await db.batch([
		keep
			? // Another started Worker can sign with it until it looks again.
				db.prepare("INSERT INTO meta (key, value) SELECT ?, value FROM meta WHERE key = 'secret' ON CONFLICT DO NOTHING").bind(`${OLD}${now + FRESH * 2}`)
			: db.prepare(`DELETE FROM meta WHERE key > '${OLD}' AND key < 'secret/'`),
		db.prepare("UPDATE meta SET value = ? WHERE key = 'secret'").bind(secret),
	]);
	await look(db);
}

/** Delete the replaced keys that nothing can need. */
export async function dropOldKeys(db: D1Database, now: number): Promise<void> {
	await ready(db);
	await db
		.prepare(`DELETE FROM meta WHERE key > '${OLD}' AND key < ?`)
		.bind(`${OLD}${now - LIFE}`)
		.run();
}
