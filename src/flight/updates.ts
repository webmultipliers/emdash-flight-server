/** Which version this server runs, and whether the template has a newer one. scripts/update.mjs brings it to a copy. */

import pkg from "../../package.json" with { type: "json" };
import settings from "../../updates.json" with { type: "json" };
import { alerting } from "./alerts.ts";
import { startAgain } from "./jobs.ts";
import { repair, repairsDue } from "./repairs.ts";
import { CHANNELS_AS_POSTS, NEW_KEY, ready } from "./schema.ts";
import { sinceNow } from "./traffic.ts";

/** The repository that copies get later versions from. */
export const UPSTREAM = "webmultipliers/emdash-flight-server";
export const VERSION: string = pkg.version;

/**
 * The oldest version a server can go back to by itself. One before 0.92.0 shows a political ad without its label,
 * one before 0.86.0 shows an ad for one language to everyone, and one before 0.83.0 can count an ad twice. Raise it to the version being released when what that version stores would break the ones before it.
 */
export const BACK_TO = "0.92.0";

/** What a server does when there is a new version: updates.json says it, and scripts/update.mjs does it. */
export type Mode = "offer" | "automatic" | "stay";
export const modeOf = ({ automatic, stay }: { automatic?: boolean; stay?: boolean }): Mode =>
	stay === true ? "stay" : automatic === true ? "automatic" : "offer";
export const MODE: Mode = modeOf(settings);

declare const __FLIGHT_REPOSITORY__: string | undefined;
declare const __FLIGHT_ASKS__: boolean | undefined;
declare const __FLIGHT_NOTES__: Notes[] | undefined;
const built = (typeof __FLIGHT_REPOSITORY__ === "string" && __FLIGHT_REPOSITORY__) || "";
/** This copy's repository on GitHub, when the build knew it (astro.config.mjs). Empty for the template, whose updates.json is every copy's. */
export const REPOSITORY = built === UPSTREAM ? "" : built;
/** Whether this is the template's own server, which runs whatever is merged there. */
export const IS_TEMPLATE = built === UPSTREAM;
/** Whether the repository has the workflow that answers the Version screen's buttons. An update can't bring it to a copy made before it. */
export const ASKS: boolean = typeof __FLIGHT_ASKS__ === "boolean" && __FLIGHT_ASKS__;

/** A version this server ran, and when it was first seen running, in seconds. */
export interface Ran {
	version: string;
	at: number;
}
const REMEMBERED = 20;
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

/** What the changelog says about one version. */
export interface Notes {
	version: string;
	text: string;
}

/** The changelog, version by version, the newest first. */
export const notesIn = (changelog: string): Notes[] =>
	changelog.split(/^(?=## )/m).flatMap((section) => {
		const version = /^## (\S+)/.exec(section)?.[1] ?? "";
		return parts(version) ? [{ version, text: section.slice(section.indexOf("\n") + 1).trim() }] : [];
	});

/** What came after one version, up to another. */
export const between = (notes: Notes[], from: string, to: string): Notes[] => notes.filter((one) => isNewer(one.version, from) && !isNewer(one.version, to));

/** What the versions before this one changed, for as far back as a server can go. astro.config.mjs puts it in the build. */
export const PAST: Notes[] = typeof __FLIGHT_NOTES__ === "object" ? __FLIGHT_NOTES__ : [];

/** Lines of the changelog that say more than what is new: a step for the operator, a security fix, and what going back to before it costs. */
export type Marker = "By hand" | "Security" | "Going back";
export const marked = (notes: Notes[], marker: Marker): string[] =>
	notes.flatMap((one) =>
		one.text
			.split("\n")
			.filter((line) => line.startsWith(`- **${marker}:`))
			.map((line) => line.replace(/^- \*\*[^*]*\*\*\s*/, "")),
	);

/** What the Version screen asks for, as the title of an issue. scripts/version.mjs reads it. */
export type Ask = { run: string } | { mode: Mode };
const TITLES: Record<Mode, string> = {
	offer: "Flight: offer me new versions",
	automatic: "Flight: install new versions by itself",
	stay: "Flight: stay on this version",
};
export const titleFor = (ask: Ask): string => ("run" in ask ? `Flight: run version ${ask.run}` : TITLES[ask.mode]);
export function askedIn(title: string): Ask | null {
	const run = /^Flight: run version (\d+\.\d+\.\d+)$/.exec(title.trim())?.[1];
	if (run) return { run };
	const mode = (Object.keys(TITLES) as Mode[]).find((one) => TITLES[one] === title.trim());
	return mode ? { mode } : null;
}

/** Why a version can't be gone back to. Empty when it can. */
export const tooOld = (version: string): string =>
	isNewer(BACK_TO, version)
		? `${BACK_TO} is the oldest version this server can go back to by itself. Updating, in the documentation, has the way by hand.`
		: "";

/**
 * Ask GitHub for the newest release and keep the answer. The page that
 * redirects to it is asked, not GitHub's API: the API's limit is by address,
 * and Workers share theirs. A renamed repository redirects once more. When it
 * is a newer one, its changelog is read too. Nothing about this server is sent.
 */
export async function checkForUpdate(db: D1Database, ask: typeof fetch = fetch): Promise<void> {
	const response = await ask(`https://github.com/${UPSTREAM}/releases/latest`, { method: "HEAD", signal: AbortSignal.timeout(10_000) });
	const version = /\/releases\/tag\/v([^/]+)$/.exec(response.url)?.[1];
	if (!version || !parts(version)) return;
	await ready(db);
	const keep = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value");
	await keep.bind("latest", version).run();
	if (!isNewer(version, VERSION)) return;
	const file = await ask(`https://raw.githubusercontent.com/${UPSTREAM}/v${version}/CHANGELOG.md`, { signal: AbortSignal.timeout(10_000) });
	if (!file.ok) return;
	await keep.bind("news", JSON.stringify(between(notesIn(await file.text()), VERSION, version))).run();
}

/** What the versions newer than this one change, as far as the last check read it. */
export async function newsOf(db: D1Database): Promise<Notes[]> {
	const newest = await newerVersion(db);
	if (!newest) return [];
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'news'").first<{ value: string }>();
	const news = between(row ? (JSON.parse(row.value) as Notes[]) : [], VERSION, newest);
	return news.some((one) => one.version === newest) ? news : [{ version: newest, text: "" }, ...news];
}

/** The newer version, when the last check found one. */
export async function newerVersion(db: D1Database): Promise<string | undefined> {
	await ready(db);
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'latest'").first<{ value: string }>();
	return row && isNewer(row.value, VERSION) ? row.value : undefined;
}

const noted = new WeakSet<D1Database>();

/** Keep when this version first ran. The trigger asks every minute, and the database once for each start of the Worker. */
export async function noteVersion(db: D1Database, now: number, version = VERSION, automatic = MODE === "automatic"): Promise<void> {
	if (noted.has(db)) return;
	const before = await versionsRun(db);
	noted.add(db);
	if (before[0]?.version === version) return;
	const list = JSON.stringify([{ version, at: now }, ...before].slice(0, REMEMBERED));
	const steps = [
		startAgain(db, now),
		// Pages that were listed before their traffic was counted, or by an older version after going back to it.
		sinceNow(db, now),
		// One made before 0.21.0, or by such a version after going back to it, has no tracked link.
		db.prepare(`UPDATE mentions SET key = ${NEW_KEY} WHERE key = ''`),
		db.prepare(CHANNELS_AS_POSTS),
		repairsDue(db),
		db.prepare("INSERT INTO meta (key, value) VALUES ('ran', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(list),
	];
	if (automatic && before[0] && isNewer(version, before[0].version))
		steps.push(
			alerting(
				db,
				{
					subject: `Your ad server was updated to ${version}`,
					text: `It ran ${before[0].version} before. What changed: https://github.com/${UPSTREAM}/releases/tag/v${version}\n\nIf something is wrong, you can go back under Server, Version in the admin.`,
				},
				now,
			),
		);
	try {
		await db.batch(steps);
	} catch (error) {
		// The next minute tries again.
		noted.delete(db);
		throw error;
	}
	// What fails here is tried again every hour (trigger.ts).
	await repair(db);
}

/** The versions this server ran, the newest first. */
export async function versionsRun(db: D1Database): Promise<Ran[]> {
	await ready(db);
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'ran'").first<{ value: string }>();
	return row ? (JSON.parse(row.value) as Ran[]) : [];
}

/** The moment to put the databases back to, to undo a version, as Cloudflare takes it. */
export const momentBefore = (one: Ran): string => new Date((one.at - MARGIN) * 1000).toISOString().replace(".000Z", "Z");
