/** Which version this server runs, and whether the template has a newer one. scripts/update.mjs brings it to a copy. */

import pkg from "../../package.json" with { type: "json" };
import { ready } from "./schema.ts";

/** The repository that copies get later versions from. */
export const UPSTREAM = "webmultipliers/freewp-flight-emdash";
export const VERSION: string = pkg.version;

/** A finished release's number. "1.2.0-beta" isn't one. */
const parts = (version: string): number[] | null => (/^\d+\.\d+\.\d+$/.test(version) ? version.split(".").map(Number) : null);

export function isNewer(version: string, than: string): boolean {
	const [a, b] = [parts(version), parts(than)];
	if (!a || !b) return false;
	const at = a.findIndex((number, index) => number !== b[index]);
	return at !== -1 && a[at] > b[at];
}

/**
 * Ask GitHub for the newest release and keep the answer. The page that
 * redirects to it is asked, not GitHub's API: the API's limit is by address,
 * and Workers share theirs. Nothing about this server is sent.
 */
export async function checkForUpdate(db: D1Database, ask: typeof fetch = fetch): Promise<void> {
	const response = await ask(`https://github.com/${UPSTREAM}/releases/latest`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000) });
	const version = /\/releases\/tag\/v([^/]+)$/.exec(response.headers.get("location") ?? "")?.[1];
	if (!version || !parts(version)) return;
	await ready(db);
	await db.prepare("INSERT INTO meta (key, value) VALUES ('latest', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(version).run();
}

/** The newer version, when the last check found one. */
export async function newerVersion(db: D1Database): Promise<string | undefined> {
	await ready(db);
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'latest'").first<{ value: string }>();
	return row && isNewer(row.value, VERSION) ? row.value : undefined;
}
