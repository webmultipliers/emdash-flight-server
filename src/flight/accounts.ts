/**
 * Sponsors' accounts: one sign-in for someone who looks after one sponsor or
 * several, such as an agency. An administrator makes each and links it to its
 * sponsors. What an account opens is asked of the links each time, so taking
 * one away works at once.
 *
 * Nobody makes an account by themselves, and none reaches the admin: those are
 * EmDash's users (staff.ts). Private links go on working for everyone else.
 */

import type { LinkKind } from "./links.ts";
import { ready } from "./schema.ts";
import { type Actor, Problem, type Values } from "./store.ts";
import { hash, hex } from "./tokens.ts";
import { asWords } from "./words.ts";

/** What someone may do for a sponsor: what one of an order's two private links lets anyone do. */
export type Role = LinkKind;
export const ROLES: Record<Role, string> = asWords({ order: "Everything on the booking’s page", results: "Results only" });
const isRole = (value: unknown): value is Role => typeof value === "string" && Object.hasOwn(ROLES, value);

export interface Account {
	id: number;
	/** What the operator calls them. They read it too. */
	name: string;
	/** What their passkeys know them by. It says nothing about them. */
	handle: string;
	enabled: number;
	at: number;
	/** When they last signed in, or 0. */
	used: number;
}
export interface Linked {
	sponsor: number;
	name: string;
	role: Role;
}

/** How long a link to make a passkey works, in seconds. */
export const INVITED = 3 * 86400;
/** After how long without signing in an account is deleted, in seconds. */
const UNUSED = 365 * 86400;
const MOST = 1000;
const MOST_LINKED = 100;
const LONGEST_NAME = 80;

/** Random enough that nobody guesses it: 256 bits. */
export const newSecret = (): string => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Where an account opens an order's page. */
export const accountPage = (kind: Role, order: number): string => `/account/${kind === "order" ? "orders" : "results"}/${order}`;
export const inviteAddress = (server: string, key: string): string => `${server}/account/new/${key}`;

/**
 * The orders of a sponsor that their account shows, where `o` is the order. A
 * draft the operator is still working on isn't there until its sponsor has
 * something to do with it, and a draft that came to nothing never is.
 */
const SHOWN = `o.kind <> 'house' AND (
	o.status NOT IN ('draft', 'cancelled')
	OR EXISTS (SELECT 1 FROM sponsor_requests WHERE order_id = o.id)
	OR (o.status = 'draft' AND (o.prepaid = 1 OR EXISTS (SELECT 1 FROM agreement_asks WHERE order_id = o.id)))
	OR (o.status = 'cancelled' AND EXISTS (SELECT 1 FROM totals WHERE flight_id IN (SELECT id FROM flights WHERE order_id = o.id))))`;

/** Whoever only gets results has none of a draft, where `s` is the account's link. */
const FOR_ROLE = "(s.role = 'order' OR o.status <> 'draft')";

/** Whether an account opens this page of an order. */
export async function opens(db: D1Database, account: number, order: number, kind: Role): Promise<boolean> {
	await ready(db);
	const found = await db
		.prepare(
			`SELECT s.role FROM orders o JOIN account_sponsors s ON s.sponsor_id = o.sponsor_id JOIN accounts a ON a.id = s.account_id
			WHERE a.id = ?1 AND a.enabled = 1 AND o.id = ?2 AND ${FOR_ROLE} AND ${SHOWN}`,
		)
		.bind(account, order)
		.first<{ role: string }>();
	// Whoever sees a booking sees its results too.
	return found !== null && (found.role === "order" || (found.role === "results" && kind === "results"));
}

/** The sponsors an account is for. */
export async function linkedTo(db: D1Database, account: number): Promise<Linked[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			"SELECT s.id AS sponsor, s.name, l.role FROM account_sponsors l JOIN sponsors s ON s.id = l.sponsor_id WHERE l.account_id = ? ORDER BY lower(s.name), s.id",
		)
		.bind(account)
		.all<Linked>();
	return results.filter((one) => isRole(one.role));
}

/** The orders an account shows, the latest first, and whether there are earlier ones. */
export async function shownTo(db: D1Database, account: number, before: number, most: number): Promise<{ orders: number[]; more: boolean }> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT o.id FROM orders o JOIN account_sponsors s ON s.sponsor_id = o.sponsor_id
			WHERE s.account_id = ?1 AND (?2 = 0 OR o.id < ?2) AND ${FOR_ROLE} AND ${SHOWN} ORDER BY o.id DESC LIMIT ?3`,
		)
		.bind(account, before, most + 1)
		.all<{ id: number }>();
	return { orders: results.slice(0, most).map((one) => one.id), more: results.length > most };
}

/** Whether anyone has an account here. Without one, there is no page to sign in on. */
export async function anyone(db: D1Database): Promise<boolean> {
	await ready(db);
	return (await db.prepare("SELECT 1 FROM accounts WHERE enabled = 1 LIMIT 1").first()) !== null;
}

/** An account on the screens of the admin. */
export interface Listed extends Account {
	linked: Linked[];
	/** The passkeys it has: the address each works at, when it was made and when it was last used. */
	passkeys: { host: string; at: number; used: number }[];
	/** Until when a link waits to be used, or 0. */
	invited: number;
}

/** Every account, by name, or those of one sponsor. */
export async function accountsOf(db: D1Database, now: number, sponsor?: number): Promise<Listed[]> {
	await ready(db);
	const its = sponsor === undefined ? "SELECT id FROM accounts" : "SELECT account_id FROM account_sponsors WHERE sponsor_id = ?1";
	const bound = (sql: string) => (sponsor === undefined ? db.prepare(sql) : db.prepare(sql).bind(sponsor));
	const [accounts, linked, passkeys, invites] = await db.batch([
		bound(`SELECT * FROM accounts WHERE id IN (${its}) ORDER BY lower(name), id`),
		bound(
			`SELECT l.account_id, l.role, s.id AS sponsor, s.name FROM account_sponsors l JOIN sponsors s ON s.id = l.sponsor_id WHERE l.account_id IN (${its}) ORDER BY lower(s.name), s.id`,
		),
		bound(`SELECT account_id, host, at, used FROM account_passkeys WHERE account_id IN (${its}) ORDER BY at`),
		bound(`SELECT account_id, ends FROM account_invites WHERE account_id IN (${its})`),
	]);
	const of = <T>(some: D1Result, id: number) => (some.results as (T & { account_id: number })[]).filter((one) => one.account_id === id);
	return (accounts.results as Account[]).map((one) => ({
		...one,
		linked: of<Linked>(linked, one.id).map(({ sponsor: id, name, role }) => ({ sponsor: id, name, role })),
		passkeys: of<Listed["passkeys"][number]>(passkeys, one.id).map(({ host, at, used }) => ({ host, at, used })),
		invited: of<{ ends: number }>(invites, one.id).find((each) => each.ends > now)?.ends ?? 0,
	}));
}

/** It never says who someone is, because the log outlasts their account. */
const logged = (db: D1Database, account: number, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'account', ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, account, what);

const GONE = "That account is gone.";

async function find(db: D1Database, id: number): Promise<Account> {
	await ready(db);
	const found = await db.prepare("SELECT * FROM accounts WHERE id = ?").bind(id).first<Account>();
	if (!found) throw new Problem(GONE);
	return found;
}

const nameIn = (values: Values): string => {
	const name = typeof values.name === "string" ? values.name.trim() : "";
	if (name === "" || name.length > LONGEST_NAME) throw new Problem(`Give it a name of up to ${LONGEST_NAME} characters, such as Ana at Bright Media.`);
	return name;
};

/** The sponsor and the role in a form. */
function linkIn(values: Values): { sponsor: number; role: Role } {
	const sponsor = Number(values.sponsor);
	if (!Number.isInteger(sponsor) || sponsor <= 0) throw new Problem("Choose a sponsor.");
	if (!isRole(values.role)) throw new Problem("Choose what they can do for this sponsor.");
	return { sponsor, role: values.role };
}

const linking = (db: D1Database, account: string, sponsor: number, role: Role, values: (string | number)[]) =>
	db
		.prepare(
			`INSERT INTO account_sponsors (account_id, sponsor_id, role) SELECT ${account}, ?1, ?2 WHERE EXISTS (SELECT 1 FROM sponsors WHERE id = ?1)
			AND EXISTS (SELECT 1 FROM accounts WHERE id = ${account})
			AND (SELECT COUNT(*) FROM account_sponsors WHERE account_id = ${account} AND sponsor_id <> ?1) < ${MOST_LINKED}
			ON CONFLICT (account_id, sponsor_id) DO UPDATE SET role = excluded.role`,
		)
		.bind(sponsor, role, ...values);

/** Make an account for its first sponsor. It lets nobody in until it has a link, and the link was used. */
export async function addAccount(db: D1Database, values: Values, actor: Actor, now: number): Promise<number> {
	const name = nameIn(values);
	const { sponsor, role } = linkIn(values);
	await ready(db);
	const handle = newSecret();
	const mine = "(SELECT id FROM accounts WHERE handle = ?3)";
	const [made] = await db.batch<{ id: number }>([
		db
			.prepare(
				`INSERT INTO accounts (name, handle, at) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM sponsors WHERE id = ?4) AND (SELECT COUNT(*) FROM accounts) < ${MOST} RETURNING id`,
			)
			.bind(name, handle, now, sponsor),
		linking(db, mine, sponsor, role, [handle]),
		db
			.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?1, ?2, ?4, 'account', ${mine}, ?5 WHERE changes() > 0`)
			.bind(now, actor.name, handle, actor.via, `Added, for sponsor #${sponsor}: ${ROLES[role]}`),
	]);
	const id = made.results[0]?.id;
	if (!id) throw new Problem("That sponsor is gone, or there are too many accounts. Delete one nobody uses.");
	return id;
}

export async function renameAccount(db: D1Database, id: number, values: Values, actor: Actor, now: number): Promise<void> {
	const name = nameIn(values);
	await find(db, id);
	await db.batch([db.prepare("UPDATE accounts SET name = ?1 WHERE id = ?2 AND name <> ?1").bind(name, id), logged(db, id, "Renamed", actor, now)]);
}

/** Let an account do something for a sponsor, or something else. */
export async function linkSponsor(db: D1Database, id: number, values: Values, actor: Actor, now: number): Promise<void> {
	const { sponsor, role } = linkIn(values);
	await find(db, id);
	const [made] = await db.batch([linking(db, "?3", sponsor, role, [id]), logged(db, id, `For sponsor #${sponsor}: ${ROLES[role]}`, actor, now)]);
	if (made.meta.changes === 0) throw new Problem(`That sponsor is gone, or the account has ${MOST_LINKED} already.`);
}

export async function unlinkSponsor(db: D1Database, id: number, sponsor: number, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	await db.batch([
		db.prepare("DELETE FROM account_sponsors WHERE account_id = ? AND sponsor_id = ?").bind(id, sponsor),
		logged(db, id, `No longer for sponsor #${sponsor}`, actor, now),
	]);
}

/**
 * A link to make a passkey with, for once and for a few days. It is only shown
 * now: what is kept can't be turned back into it. A new one takes the place of
 * the one before.
 */
export async function invite(db: D1Database, id: number, actor: Actor, now: number): Promise<string> {
	const { enabled } = await find(db, id);
	if (!enabled) throw new Problem("Turn the account on first.");
	const key = newSecret();
	await db.batch([
		db
			.prepare(
				"INSERT INTO account_invites (account_id, hash, ends) SELECT id, ?2, ?3 FROM accounts WHERE id = ?1 AND enabled = 1 ON CONFLICT (account_id) DO UPDATE SET hash = excluded.hash, ends = excluded.ends",
			)
			.bind(id, await hash(key), now + INVITED),
		logged(db, id, "A link to sign in was made", actor, now),
	]);
	return key;
}

/** Everything that lets an account in. */
const shut = (db: D1Database, id: number) =>
	["account_sessions", "account_invites", "account_passkeys"].map((table) => db.prepare(`DELETE FROM ${table} WHERE account_id = ?`).bind(id));

/**
 * Turn an account off, or on again. Its passkeys go as it is turned off: one of
 * them may be why, and turning it on to make a new link would let that one in.
 */
export async function setAccount(db: D1Database, id: number, on: boolean, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	await db.batch([
		db.prepare("UPDATE accounts SET enabled = ?1 WHERE id = ?2 AND enabled <> ?1").bind(on ? 1 : 0, id),
		logged(db, id, on ? "Turned on" : "Turned off", actor, now),
		...(on ? [] : shut(db, id)),
	]);
}

export async function dropAccount(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	await db.batch([
		db.prepare("DELETE FROM accounts WHERE id = ?").bind(id),
		logged(db, id, "Deleted", actor, now),
		db.prepare("DELETE FROM account_sponsors WHERE account_id = ?").bind(id),
		...shut(db, id),
	]);
}

/** Once an hour: what is over, and accounts nobody has used for a year. */
export async function tidyAccounts(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const old = "MAX(at, used) < ?1";
	const gone = "account_id NOT IN (SELECT id FROM accounts)";
	await db.batch([
		db
			.prepare(
				`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?2, 'Flight', 'server', 'account', id, 'Deleted: nobody signed in for a year' FROM accounts WHERE ${old}`,
			)
			.bind(now - UNUSED, now),
		db.prepare(`DELETE FROM accounts WHERE ${old}`).bind(now - UNUSED),
		db.prepare(`DELETE FROM account_sponsors WHERE ${gone} OR sponsor_id NOT IN (SELECT id FROM sponsors)`),
		db.prepare(`DELETE FROM account_passkeys WHERE ${gone}`),
		db.prepare(`DELETE FROM account_invites WHERE ends <= ?1 OR ${gone}`).bind(now),
		db.prepare(`DELETE FROM account_sessions WHERE ends <= ?1 OR ${gone}`).bind(now),
		db.prepare("DELETE FROM account_answers WHERE ends <= ?1").bind(now),
	]);
}
