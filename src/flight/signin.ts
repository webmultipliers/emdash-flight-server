/**
 * Signing in to a sponsor's account (accounts.ts) with a passkey, and nothing
 * else: there is no password to guess and no email that lets someone in. The
 * first passkey, and one after a lost passkey or a new address of this server,
 * is made with a link from an administrator, who knows who they give it to.
 *
 * What a browser answers is checked by EmDash's own package, the one that signs
 * in the people who run this server. Their passkeys and these are kept apart:
 * neither opens what the other does.
 *
 * What is kept can't let anyone in: a link and a session by their hash, a
 * passkey by its public key.
 */

import type { AuthenticationResponse, ChallengeStore, PasskeyConfig, RegistrationResponse } from "@emdash-cms/auth/passkey";

import { type Account, newSecret } from "./accounts.ts";
import { alerting } from "./alerts.ts";
import { keyOf, ours } from "./key.ts";
import { ready } from "./schema.ts";
import { Problem } from "./store.ts";
import { hash, hex, sign } from "./tokens.ts";
import { asWords, t, told } from "./words.ts";

/** How long a session lasts, in seconds, whatever is done in it. */
export const SESSION = 30 * 86400;
/** How lately someone signed in who changes what lets them in, in seconds. */
export const LATELY = 600;
/** How long a browser has to answer, in seconds. */
const ANSWER = 300;
export const MOST_PASSKEYS = 10;

const SECRET = /^[a-f0-9]{64}$/;

export interface Session {
	account: Account;
	/** What it is kept by. */
	hash: string;
	/** The passkey it was opened with. */
	passkey: string;
	at: number;
}

/** What a question is for, so that an answer to one can't be used for another. */
type Purpose = "in" | `new.${string}` | `add.${number}`;

/** `__Host-` makes a browser refuse one that another address of the same domain tries to set. It needs HTTPS, which a server on your own computer hasn't. */
const cookieName = (url: URL): string => (url.protocol === "https:" ? "__Host-flight_account" : "flight_account");
const setCookie = (url: URL, value: string, seconds: number): string =>
	`${cookieName(url)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`;
export const cookieFor = (url: URL, key: string): string => setCookie(url, key, SESSION);
export const noCookie = (url: URL): string => setCookie(url, "", 0);

/** Who is signed in, or null. Asked each time, so that signing out or turning an account off works at once. */
export async function sessionOf(request: Request, db: D1Database, now: number): Promise<Session | null> {
	const name = `${cookieName(new URL(request.url))}=`;
	const key = (request.headers.get("Cookie") ?? "")
		.split(";")
		.map((one) => one.trim())
		.find((one) => one.startsWith(name))
		?.slice(name.length);
	if (!key || !SECRET.test(key)) return null;
	await ready(db);
	const kept = await hash(key);
	const found = await db
		.prepare(
			`SELECT a.*, s.at AS since, s.passkey FROM account_sessions s JOIN accounts a ON a.id = s.account_id JOIN account_passkeys p ON p.id = s.passkey AND p.account_id = a.id
			WHERE s.hash = ?1 AND s.ends > ?2 AND a.enabled = 1`,
		)
		.bind(kept, now)
		.first<Account & { since: number; passkey: string }>();
	if (!found) return null;
	const { since, passkey, ...account } = found;
	return { account, hash: kept, passkey, at: since };
}

/** The account a link makes a passkey for, or null. Looking at it uses nothing up: mail services open links by themselves. */
export async function invited(db: D1Database, key: unknown, now: number): Promise<{ account: Account; hash: string } | null> {
	if (typeof key !== "string" || !SECRET.test(key)) return null;
	await ready(db);
	const kept = await hash(key);
	const account = await db
		.prepare("SELECT a.* FROM account_invites i JOIN accounts a ON a.id = i.account_id WHERE i.hash = ?1 AND i.ends > ?2 AND a.enabled = 1")
		.bind(kept, now)
		.first<Account>();
	return account && { account, hash: kept };
}

const config = ({ hostname, origin }: URL): PasskeyConfig => ({
	rpName: hostname,
	rpId: hostname,
	origins: [origin],
	// The device asks for a face, a finger or its code. So whoever only holds the device can't get in.
	userVerification: "required",
});

const base64url = (bytes: Uint8Array): string =>
	btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
const fromBase64url = (text: string): string => atob(text.replaceAll("-", "+").replaceAll("_", "/"));

/**
 * A question for a browser. It is signed instead of kept, so that a stranger who
 * asks for many writes nothing here. An answer is written down once it counts.
 */
async function question(db: D1Database, purpose: Purpose, now: number): Promise<string> {
	const body = `${now + ANSWER}.${hex(crypto.getRandomValues(new Uint8Array(16)))}`;
	return base64url(new TextEncoder().encode(`${body}.${await sign(`passkey.${purpose}.${body}`, await keyOf(db))}`));
}

/** The questions we asked for one purpose, as the package takes them. */
const asked = (db: D1Database, purpose: Purpose, now: number): ChallengeStore => ({
	set: async () => {},
	delete: async () => {},
	get: async (challenge) => {
		const [, body, ends, signature] = /^((\d{1,12})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(fromBase64url(challenge)) ?? [];
		if (!body || Number(ends) <= now || !(await ours(db, `passkey.${purpose}.${body}`, signature))) return null;
		// The time is checked above, by the clock everything else here goes by.
		return { type: purpose === "in" ? "authentication" : "registration", expiresAt: Date.now() + 60_000 };
	},
});

/** The question in an answer, to write down that it was answered. */
const challengeIn = (response: { response: { clientDataJSON: string } }): string =>
	String((JSON.parse(fromBase64url(response.response.clientDataJSON)) as { challenge?: unknown }).challenge);

const REFUSED = asWords("That didn’t work. Try again.");

/** Whether something looks like what a browser sends, before the package reads it. */
function isResponse(value: unknown, names: string[]): boolean {
	const { id, response } = (value ?? {}) as { id?: unknown; response?: Record<string, unknown> };
	return (
		typeof id === "string" &&
		/^[\w-]{1,1400}$/.test(id) &&
		typeof response === "object" &&
		response !== null &&
		names.every((name) => typeof response[name] === "string")
	);
}

/** What a browser needs to sign in. It lists no passkey, so nobody learns which there are. */
export async function askToEnter(db: D1Database, url: URL, now: number): Promise<object> {
	return { challenge: await question(db, "in", now), rpId: url.hostname, userVerification: "required", timeout: ANSWER * 1000 };
}

interface Passkey {
	id: string;
	account_id: number;
	public_key: string;
	algorithm: number;
	counter: number;
}

const opening = (db: D1Database, key: string, passkey: string, now: number) =>
	db
		.prepare(
			`INSERT INTO account_sessions (hash, account_id, passkey, at, ends)
			SELECT ?1, p.account_id, p.id, ?3, ?4 FROM account_passkeys p JOIN accounts a ON a.id = p.account_id WHERE p.id = ?2 AND a.enabled = 1`,
		)
		.bind(key, passkey, now, now + SESSION);

/** Sign someone in who answered with their passkey. Returns the key of their session. */
export async function enter(db: D1Database, url: URL, response: unknown, now: number): Promise<string> {
	if (!isResponse(response, ["clientDataJSON", "authenticatorData", "signature"])) throw new Problem(told(REFUSED));
	const answer = response as AuthenticationResponse;
	await ready(db);
	const passkey = await db
		.prepare("SELECT p.* FROM account_passkeys p JOIN accounts a ON a.id = p.account_id WHERE p.id = ? AND a.enabled = 1")
		.bind(answer.id)
		.first<Passkey>();
	if (!passkey) throw new Problem(t`That passkey opens nothing here. Choose another one, or ask for a new link.`);
	const { verifyAuthenticationResponse } = await import("@emdash-cms/auth/passkey");
	let counter: number;
	try {
		const known = { id: passkey.id, algorithm: passkey.algorithm, counter: passkey.counter, publicKey: bytes(passkey.public_key) };
		counter = (await verifyAuthenticationResponse(config(url), answer, known, asked(db, "in", now))).newCounter;
	} catch (error) {
		console.warn("[flight] A sign-in was refused:", error instanceof Error ? error.message : error);
		throw new Problem(told(REFUSED));
	}
	const key = newSecret();
	try {
		const [, , opened] = await db.batch([
			// An answer counts once. A second one breaks this, and all of it.
			db.prepare("INSERT INTO account_answers (hash, ends) VALUES (?, ?)").bind(await hash(challengeIn(answer)), now + ANSWER),
			db.prepare("UPDATE account_passkeys SET counter = MAX(counter, ?1), used = ?2 WHERE id = ?3").bind(counter, now, passkey.id),
			opening(db, await hash(key), passkey.id, now),
			db.prepare("UPDATE accounts SET used = ?1 WHERE id = ?2").bind(now, passkey.account_id),
		]);
		if (opened.meta.changes === 0) throw new Problem(told(REFUSED));
	} catch (error) {
		if (error instanceof Problem || !String(error).includes("UNIQUE")) throw error;
		throw new Problem(told(REFUSED));
	}
	return key;
}

const bytes = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** Who makes a passkey: someone with a link, or someone who just signed in and wants one more. */
export type Maker = { invite: { account: Account; hash: string } } | { session: Session };
const purposeOf = (by: Maker): Purpose => ("invite" in by ? `new.${by.invite.hash}` : `add.${by.session.account.id}`);
const accountOf = (by: Maker): Account => ("invite" in by ? by.invite.account : by.session.account);

/** What a browser needs to make a passkey. */
export async function askToMake(db: D1Database, url: URL, by: Maker, now: number): Promise<object> {
	const { id, name, handle } = accountOf(by);
	const { results } = await db.prepare("SELECT id FROM account_passkeys WHERE account_id = ? AND host = ?").bind(id, url.hostname).all<{ id: string }>();
	return {
		challenge: await question(db, purposeOf(by), now),
		rp: { id: url.hostname, name: url.hostname },
		user: { id: base64url(bytes(handle)), name, displayName: name },
		// ES256 and RS256, which every device has one of.
		pubKeyCredParams: [-7, -257].map((alg) => ({ type: "public-key", alg })),
		authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
		attestation: "none",
		timeout: ANSWER * 1000,
		// A device that has one already says so. One that comes with a link takes the place of all of them.
		excludeCredentials: "invite" in by ? [] : results.map((one) => ({ type: "public-key", id: one.id })),
	};
}

/**
 * Keep the passkey someone made. One made with a link takes the place of every
 * other, which may be lost or stolen, and signs them in. The administrators are
 * told, in case it wasn't who they gave it to.
 */
export async function make(db: D1Database, url: URL, by: Maker, response: unknown, now: number): Promise<string | null> {
	if (!isResponse(response, ["clientDataJSON", "attestationObject"])) throw new Problem(told(REFUSED));
	const answer = response as RegistrationResponse;
	const { verifyRegistrationResponse } = await import("@emdash-cms/auth/passkey");
	let made: { credentialId: string; publicKey: Uint8Array; algorithm: number; counter: number };
	try {
		made = await verifyRegistrationResponse(config(url), answer, asked(db, purposeOf(by), now));
	} catch (error) {
		console.warn("[flight] A passkey was refused:", error instanceof Error ? error.message : error);
		throw new Problem(told(REFUSED));
	}
	const { id: account, name } = accountOf(by);
	const kept = [made.credentialId, account, hex(made.publicKey), made.algorithm, made.counter, url.hostname, now];
	const insert = (when: string, value: string | number) =>
		db
			.prepare(
				`INSERT INTO account_passkeys (id, account_id, public_key, algorithm, counter, host, at, used) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7 WHERE ${when} ON CONFLICT DO NOTHING`,
			)
			.bind(...kept, value);
	if ("session" in by) {
		// Asked again here, because the account may have been turned off or signed out while the device was asking.
		const [added] = await db.batch([
			insert(
				`EXISTS (SELECT 1 FROM account_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ?8 AND s.account_id = ?2 AND s.ends > ?7 AND s.at > ?7 - ${LATELY} AND a.enabled = 1)
				AND (SELECT COUNT(*) FROM account_passkeys WHERE account_id = ?2) < ${MOST_PASSKEYS}`,
				by.session.hash,
			),
			alerting(
				db,
				{
					subject: `Another passkey for ${name}`,
					text: `${name} added a passkey to their account on your ad server. If that wasn’t them, open Sales, Sponsor accounts, and turn the account off.`,
				},
				now,
			),
		]);
		if (added.meta.changes === 0) throw new Problem(t`It wasn’t kept. Sign in again and try once more. An account has ${MOST_PASSKEYS} passkeys at most.`);
		return null;
	}
	const { hash: link } = by.invite;
	const key = newSecret();
	const valid =
		"EXISTS (SELECT 1 FROM account_invites i JOIN accounts a ON a.id = i.account_id WHERE i.hash = ?8 AND i.account_id = ?2 AND i.ends > ?7 AND a.enabled = 1)";
	// The link goes last. Until then, it and the new passkey together say that this is the one that counts.
	const counts = "EXISTS (SELECT 1 FROM account_invites i JOIN account_passkeys p ON p.account_id = i.account_id WHERE i.hash = ?1 AND p.id = ?2)";
	const results = await db.batch([
		insert(valid, link),
		alerting(
			db,
			{
				subject: `${name} can sign in now`,
				text: `Someone used the link you made for ${name} on your ad server and made a passkey. If that wasn’t them, open Sales, Sponsor accounts, and turn the account off.`,
			},
			now,
		),
		db.prepare(`DELETE FROM account_sessions WHERE account_id = ?3 AND ${counts}`).bind(link, made.credentialId, account),
		db.prepare(`DELETE FROM account_passkeys WHERE account_id = ?3 AND id <> ?2 AND ${counts}`).bind(link, made.credentialId, account),
		db
			.prepare(`INSERT INTO account_sessions (hash, account_id, passkey, at, ends) SELECT ?4, ?3, ?2, ?5, ?6 WHERE ${counts}`)
			.bind(link, made.credentialId, account, await hash(key), now, now + SESSION),
		db.prepare("UPDATE accounts SET used = ?1 WHERE id = ?2 AND changes() > 0").bind(now, account),
		db.prepare(`DELETE FROM account_invites WHERE hash = ?1 AND ${counts}`).bind(link, made.credentialId),
	]);
	if (results[4].meta.changes === 0) throw new Problem(t`This link was used already, or is too old. Ask for a new one.`);
	return key;
}

/** Sign out here, or everywhere else. */
export async function leave(db: D1Database, { account, hash: here }: Session, others: boolean): Promise<void> {
	await db
		.prepare(`DELETE FROM account_sessions WHERE account_id = ?1 AND hash ${others ? "<>" : "="} ?2`)
		.bind(account.id, here)
		.run();
}

/** An account's passkeys, for whoever is signed in to it. */
export async function passkeysOf(db: D1Database, account: number): Promise<{ id: string; host: string; at: number; used: number }[]> {
	return (
		await db
			.prepare("SELECT id, host, at, used FROM account_passkeys WHERE account_id = ? ORDER BY at, id")
			.bind(account)
			.all<{ id: string; host: string; at: number; used: number }>()
	).results;
}

/** Forget a passkey, and sign out whoever came in with it. The one someone is signed in with stays, so that they can come back. */
export async function dropPasskey(db: D1Database, session: Session, id: string, now: number): Promise<void> {
	if (session.at <= now - LATELY) throw new Problem(t`Sign out and in again first. It shows that it is you.`);
	if (id === session.passkey) throw new Problem(t`You are signed in with that one. Sign in with another to remove it.`);
	await db.batch([
		db.prepare("DELETE FROM account_passkeys WHERE id = ? AND account_id = ?").bind(id, session.account.id),
		db.prepare("DELETE FROM account_sessions WHERE passkey = ? AND account_id = ?").bind(id, session.account.id),
	]);
}
