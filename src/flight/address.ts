/**
 * The server's main address: EmDash's Site URL, under Settings, General. A
 * server answers at every address it has, and what goes out into the world,
 * such as an email or a script to copy, has the main one. Only an
 * administrator changes it, and it is never taken from a request.
 *
 * The address noted when a server is set up isn't one that anybody chose, so a
 * server without a Site URL uses the address it is opened at, as it always did.
 */

import type { Block } from "@emdash-cms/blocks/server";

import { ready } from "./schema.ts";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The address in EmDash's setting, or null where there is none that EmDash would use itself. Pure. */
export function readSiteUrl(stored: string | null | undefined): string | null {
	try {
		const url = new URL(JSON.parse(stored ?? ""));
		return url.protocol === "https:" || (url.protocol === "http:" && LOCAL.has(url.hostname)) ? url.origin : null;
	} catch {
		return null;
	}
}

/** The main address as EmDash has it. @param library EmDash's own database. */
async function chosen(library: D1Database): Promise<string | null> {
	const row = await library
		.prepare("SELECT value FROM options WHERE name = 'site:url'")
		.first<{ value: string }>()
		// Without that table there is no such setting.
		.catch(() => null);
	return readSiteUrl(row?.value);
}

const put = (db: D1Database, key: string, value: string): D1PreparedStatement =>
	db
		.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
		.bind(key, value);

/** Where this server is, for what has no address of its own, such as the trigger that writes emails. */
export async function rememberServer(db: D1Database, server: string): Promise<void> {
	await ready(db);
	await put(db, "server", server).run();
}

/**
 * Someone works in the admin at some address. Returns the main one, and keeps
 * it for whatever can't read EmDash's settings.
 */
export async function settleAddress(db: D1Database, library: D1Database, opened: string): Promise<string> {
	const main = await chosen(library);
	await ready(db);
	await db.batch([put(db, "server", main ?? opened), main ? put(db, "main", main) : db.prepare("DELETE FROM meta WHERE key = 'main'")]);
	return main ?? opened;
}

/** The main address for a page that was opened at some address: that one, where nobody chose another. */
export async function mainOf(db: D1Database, opened: string): Promise<string> {
	await ready(db);
	// A site's own address (own.ts) is never the main one, so there it is the one the admin was last opened at.
	const kept = await db
		.prepare(
			`SELECT COALESCE((SELECT value FROM meta WHERE key = 'main'),
				(SELECT value FROM meta WHERE key = 'server' AND EXISTS (SELECT 1 FROM sites WHERE address = ?))) AS value`,
		)
		.bind(new URL(opened).host)
		.first<{ value: string | null }>();
	return kept?.value ?? opened;
}

/**
 * A screen's blocks for someone who opened the admin at another address. What
 * is there to copy keeps the main one. What is there to open stays where they
 * are signed in. Pure.
 */
export function openedAt<T>(blocks: T, main: string, opened: string): T {
	if (main === opened) return blocks;
	return JSON.parse(JSON.stringify(blocks), (key, value) =>
		key === "url" && typeof value === "string" && value.startsWith(`${main}/`) ? opened + value.slice(main.length) : value,
	);
}

/** That this isn't the server's main address, with the way there. Pure. */
export function moved(main: string, opened: string): Block[] {
	if (main === opened) return [];
	const { host } = new URL(main);
	return [
		{
			type: "banner",
			title: `This server has moved to ${host}`,
			description: `You opened it at its old address. That goes on working, and so do its scripts and links. Emails, and what you copy here, have the new one. If you never signed in there, you need a passkey for it first.`,
		} as Block,
		{
			type: "actions",
			elements: [{ type: "link", label: `Open ${host}`, appearance: "primary", target: { kind: "external", url: `${main}/_emdash/admin` } }],
		} as Block,
	];
}
