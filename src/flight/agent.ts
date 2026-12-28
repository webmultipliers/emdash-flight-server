/**
 * Whether an update turned the AI tools off. EmDash stops all of a plugin's
 * tools when one of them changes, until an administrator allows them again,
 * and tells nobody: on a server that updates by itself, the AI just stops.
 *
 * So once for each version the Worker's trigger asks EmDash, and says it in an
 * email and on the Overview. What was allowed before is kept as a hash, so
 * that the Overview stops saying it by itself once something else is allowed.
 */

import { alerting } from "./alerts.ts";
import { ready } from "./schema.ts";
import { hash } from "./tokens.ts";
import { VERSION } from "./updates.ts";

/** What EmDash's runtime says of the tools, as far as this needs it. */
export interface Tools {
	getPluginMcpTools(plugin: string): Promise<unknown[]>;
	getEnabledPluginMcpTools(): Promise<{ pluginId: string }[]>;
}

const PLUGIN = "flight";
/** How often one version tries. Starting EmDash takes computing, and Cloudflare's free plan can stop it halfway, with the emails of that minute. */
const TRIES = 3;

/** The databases that need no more looks from this started Worker. */
const looked = new WeakSet<D1Database>();
const keep = (db: D1Database, key: string, value: string) =>
	db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(key, value);

/** The version that last looked, and how often it began to. */
async function tries(db: D1Database, version: string): Promise<number> {
	await ready(db);
	const row = await db.prepare("SELECT value FROM meta WHERE key = 'tools_looked'").first<{ value: string }>();
	const [its, many] = (row?.value ?? "").split(" ");
	return its === version ? Number(many) : 0;
}

/** Whether this version hasn't looked yet. */
export async function toolsDue(db: D1Database, version = VERSION): Promise<boolean> {
	if (looked.has(db)) return false;
	const due = (await tries(db, version)) < TRIES;
	if (!due) looked.add(db);
	return due;
}

/** What an administrator allowed, or an empty text where the tools are off on purpose. */
async function allowed(library: D1Database): Promise<string> {
	const row = await library
		.prepare("SELECT mcp_tools_consent AS consent FROM _plugin_state WHERE plugin_id = ? AND status = 'active' AND mcp_tools_enabled = 1")
		.bind(PLUGIN)
		.first<{ consent: string | null }>();
	return row?.consent ?? "";
}

/** Look once for this version, and write an email when it turned the tools off. */
export async function lookAtTools(db: D1Database, library: D1Database, emdash: Tools, now: number, version = VERSION): Promise<void> {
	// Counted before, because what Cloudflare stops can't be counted after.
	await keep(db, "tools_looked", `${version} ${(await tries(db, version)) + 1}`).run();
	const consent = await allowed(library);
	const [all, on] = consent ? await Promise.all([emdash.getPluginMcpTools(PLUGIN), emdash.getEnabledPluginMcpTools()]) : [[], []];
	const isOff = all.length > 0 && !on.some((one) => one.pluginId === PLUGIN);
	const before = isOff ? await hash(consent) : "";
	const server = (await db.prepare("SELECT value FROM meta WHERE key = 'server'").first<{ value: string }>())?.value;
	await db.batch([
		keep(db, "tools_looked", `${version} ${TRIES}`),
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('tools_off', ?1) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(before),
		// Nothing changed where an older version said the same already.
		alerting(
			db,
			{
				subject: "Your AI app can’t use your ad server until you allow it again",
				text: `Version ${version} changed what an AI app can do here, so all of its tools are off until an administrator has allowed them again. Ads, the admin and the API go on without it.\n\n${server ? `Open ${server}${ALLOW}, open` : "In the admin, open Admin, AI apps and press Turn the tools on. There, open"} Flight with the arrow, and switch Agent access off and on.`,
			},
			now,
			{ sql: "?4 <> ''", values: [before] },
		),
	]);
	looked.add(db);
}

/** Where an administrator allows them. */
export const ALLOW = "/_emdash/admin/plugins-manager";

/** Whether they are off since an update, for the Overview. It reads what was allowed only while they are. */
export async function toolsOff(db: D1Database, library: D1Database): Promise<boolean> {
	await ready(db);
	const before = (await db.prepare("SELECT value FROM meta WHERE key = 'tools_off'").first<{ value: string }>())?.value;
	if (!before) return false;
	const consent = await allowed(library);
	return consent !== "" && (await hash(consent)) === before;
}
