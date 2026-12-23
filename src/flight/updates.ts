/** Which version this server runs, and whether the template has a newer one. scripts/update.mjs brings it to a copy. */

import pkg from "../../package.json" with { type: "json" };
import settings from "../../updates.json" with { type: "json" };
import { alerting } from "./alerts.ts";
import { NEW_KEY, ready } from "./schema.ts";

/** The repository that copies get later versions from. */
export const UPSTREAM = "webmultipliers/emdash-flight-server";
export const VERSION: string = pkg.version;

/** Whether updates install by themselves (scripts/update.mjs). */
export const AUTOMATIC: boolean = settings.automatic === true;

declare const __FLIGHT_REPOSITORY__: string | undefined;
const built = (typeof __FLIGHT_REPOSITORY__ === "string" && __FLIGHT_REPOSITORY__) || "";
/** This copy's repository on GitHub, when the build knew it (astro.config.mjs). Empty for the template, whose updates.json is every copy's. */
export const REPOSITORY = built === UPSTREAM ? "" : built;

/** A version this server ran, and when it was first seen running, in seconds. */
export interface Ran {
	version: string;
	at: number;
}
const REMEMBERED = 5;
/** How long before a version was first seen its data is surely untouched by it, in seconds. */
const MARGIN = 300;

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
 * and Workers share theirs. A renamed repository redirects once more. Nothing
 * about this server is sent.
 */
export async function checkForUpdate(db: D1Database, ask: typeof fetch = fetch): Promise<void> {
	const response = await ask(`https://github.com/${UPSTREAM}/releases/latest`, { method: "HEAD", signal: AbortSignal.timeout(10_000) });
	const version = /\/releases\/tag\/v([^/]+)$/.exec(response.url)?.[1];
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

const noted = new WeakSet<D1Database>();

/** Keep when this version first ran. The trigger asks every minute, and the database once for each start of the Worker. */
export async function noteVersion(db: D1Database, now: number, version = VERSION, automatic = AUTOMATIC): Promise<void> {
	if (noted.has(db)) return;
	const before = await versionsRun(db);
	noted.add(db);
	if (before[0]?.version === version) return;
	const list = JSON.stringify([{ version, at: now }, ...before].slice(0, REMEMBERED));
	const steps = [
		// One made before 0.21.0, or by such a version after going back to it, has no tracked link.
		db.prepare(`UPDATE mentions SET key = ${NEW_KEY} WHERE key = ''`),
		db.prepare("INSERT INTO meta (key, value) VALUES ('ran', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(list),
	];
	if (automatic && before[0] && isNewer(version, before[0].version))
		steps.push(
			alerting(
				db,
				{
					subject: `Your ad server was updated to ${version}`,
					text: `It ran ${before[0].version} before. What changed: https://github.com/${UPSTREAM}/releases/tag/v${version}\n\nIf something is wrong, Backup in the admin says how to go back.`,
				},
				now,
			),
		);
	await db.batch(steps);
}

/** The versions this server ran, the newest first. */
export async function versionsRun(db: D1Database): Promise<Ran[]> {
	await ready(db);
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'ran'").first<{ value: string }>();
	return row ? (JSON.parse(row.value) as Ran[]) : [];
}

/** The moment to put the databases back to, to undo a version, as Cloudflare takes it. */
export const momentBefore = (one: Ran): string => new Date((one.at - MARGIN) * 1000).toISOString().replace(".000Z", "Z");
