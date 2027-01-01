/**
 * Backups: one file with every record, total and picture, and a new server made
 * from it. The file is a zip of JSON and pictures, so it can be read without
 * Flight.
 *
 * It holds sponsors' details and the keys of private links, so only
 * administrators get it (middleware.ts). It leaves out what proves that this
 * server sent an ad, people's accounts, which are EmDash's, and what lets a
 * sponsor sign in: who may is in it, and they get a new link.
 */

import { IMAGE_KEY, IMAGE_TYPES, isPayLink } from "./creative.ts";
import { FILM_TYPES, isFilm, SOUND_TYPES } from "./limits.ts";
import { FILE_KEY } from "./html.ts";
import { privateKeys } from "./pictures.ts";
import { sinceRestored } from "./pay.ts";
import { repair, repairsDue } from "./repairs.ts";
import { CHANNELS_AS_POSTS, MIGRATIONS, NEW_KEY, ready } from "./schema.ts";
import { Problem } from "./store.ts";
import { type Entry, unzip, zip } from "./zip.ts";

/** Every table in a backup, with the columns that put its rows in order. A new table goes here, or in LEFT_OUT. */
export const KEPT: Record<string, string[]> = {
	// The counts come first, so every record they name is in the file.
	totals: ["day", "placement_id", "flight_id"],
	ad_totals: ["day", "placement_id", "flight_id", "creative_id"],
	email_totals: ["day", "placement_id", "flight_id", "creative_id"],
	emails: ["id"],
	acts: ["creative_id", "flight_id", "act"],
	redeemed: ["creative_id", "side"],
	order_figures: ["id"],
	showcases: ["order_id"],
	sales: ["order_id", "what", "day"],
	reached: ["flight_id", "creative_id", "goal", "day"],
	refused: ["day", "site_id", "flight_id", "reason"],
	set_aside: ["id"],
	hidden_totals: ["day", "site_id", "flight_id"],
	reader_reports: ["day", "flight_id", "creative_id", "placement_id", "reason"],
	requests: ["day", "placement_id"],
	page_totals: ["placement_id", "page", "day"],
	page_visits: ["site_id", "page", "day"],
	changes: ["id"],
	creative_words: ["creative_id", "ended"],
	payments: ["id"],
	credits: ["id"],
	invoices: ["id"],
	earned: ["id"],
	months: ["month"],
	payees: ["id"],
	shares: ["id"],
	dues: ["id"],
	books: ["id"],
	checkouts: ["ref"],
	ad_answers: ["id"],
	order_changes: ["id"],
	ad_notes: ["id"],
	letters: ["id"],
	order_links: ["order_id", "kind"],
	bookings: ["name"],
	flights: ["id"],
	link_totals: ["mention_id", "day"],
	mentions: ["id"],
	orders: ["id"],
	creatives: ["id"],
	ad_code: ["key"],
	sponsor_requests: ["id"],
	sponsor_pictures: ["id"],
	waitlist: ["id"],
	proposals: ["id"],
	agreement_asks: ["order_id"],
	agreements: ["id"],
	codes: ["id"],
	prospects: ["id"],
	packages: ["id"],
	placements: ["id"],
	account_sponsors: ["account_id", "sponsor_id"],
	accounts: ["id"],
	sponsors: ["id"],
	sites: ["id"],
	traffic_rules: ["site_id"],
	views: ["id"],
	notes: ["id"],
	templates: ["id"],
	imports: ["id"],
};

/** What a backup doesn't need: secrets, what goes within days, and what is worked out again. */
export const LEFT_OUT = [
	// Nothing reads these any more.
	"newsletters",
	"issues",
	"channels",
	"meta",
	"sums",
	"used_tokens",
	"used_together",
	"drawn",
	"reported_tokens",
	"link_visits",
	"request_senders",
	"alerts",
	"watched",
	"jobs",
	"failures",
	// It says who asked from where, for some months.
	"ai_calls",
	"picks",
	// The secret of a sponsor's system. After a backup is restored, they get a new one.
	"tellers",
	"told_sales",
	"pulse",
	// Two weeks of which networks readers came from. A new server learns its own.
	"crowds",
	"crowd_sums",
	"usage",
	"staff",
	"connections",
	"api_keys",
	"pay_accounts",
	"followed",
	"account_passkeys",
	"account_invites",
	"account_sessions",
	"account_answers",
	// Which reader of an email got which ad: gone after 30 days anyway, and made with a key no backup has (mail.ts).
	"email_marks",
];

/** The rows in one file of a backup. */
const ROWS = 5000;
/** The same for a table whose rows can be large: up to half a million characters each. */
const FEW: Record<string, number> = { ad_code: 20 };
/** The most text one statement carries, in characters. D1 takes 2 MB. */
const MOST_TEXT = 400_000;
/** The largest file a server can be made from, in bytes. A Worker has 128 MB of memory for everything. */
export const MOST_FILE = 50_000_000;
/** How much of that can be records. Read, each takes a multiple of its size in the file, and pictures don't. */
export const MOST_RECORDS = 20_000_000;

/** What a file of the media library is, by its name. */
const typeOf = (key: string): string => ({ ...IMAGE_TYPES, ...FILM_TYPES, ...SOUND_TYPES })[key.split(".").at(-1)?.toLowerCase() ?? ""];

const FORMAT = 1;
type Rows = Record<string, string | number | null>[];

interface About {
	format: number;
	/** How many migrations the database had. */
	schema: number;
	version: string;
	made: string;
	/** The highest number each table has given out. A new record never gets the number of a deleted one, here or after a restore. */
	highest: Record<string, number>;
}

/** What EmDash's library says about a picture. */
const PICTURE = ["id", "filename", "mime_type", "size", "width", "height", "alt", "caption", "storage_key", "content_hash", "created_at", "status"];

const json = (name: string, value: unknown): Entry => ({ name, data: new TextEncoder().encode(`${JSON.stringify(value, null, "\t")}\n`) });

const README = `A backup of a Flight ad server.

flight.json     when it was made, and by which version
data/           every record and count, as JSON, one or more files for each table
pictures.json   what the media library says about each picture
pictures/       the pictures themselves
ads/            the files of HTML ads. Their pages are in data/ad_code
requests/       pictures sponsors sent with requests you haven't booked, by the names in data/sponsor_requests
sponsors/       pictures sponsors keep to use again or sent for an ad that runs, by the names in data/sponsor_pictures and data/order_changes

Amounts of money are in the currency's smallest unit, such as cents. Times are in seconds since 1970, in UTC.

It holds sponsors' contact details, and the keys of their private links. Keep it somewhere only you can open.
To make a new server from it, open Backup in the admin of a server that has nothing in it yet.
`;

async function* everything(db: D1Database, library: D1Database, bucket: R2Bucket, version: string, now: number): AsyncGenerator<Entry> {
	yield { name: "README.txt", data: new TextEncoder().encode(README) };
	const { results: given } = await db.prepare("SELECT name, seq FROM sqlite_sequence").all<{ name: string; seq: number }>();
	const highest = Object.fromEntries(given.filter(({ name }) => Object.hasOwn(KEPT, name)).map(({ name, seq }) => [name, seq]));
	yield json("flight.json", { format: FORMAT, schema: MIGRATIONS.length, version, made: new Date(now * 1000).toISOString(), highest } satisfies About);
	for (const [table, keys] of Object.entries(KEPT)) {
		const most = FEW[table] ?? ROWS;
		let last: Rows[number] | undefined;
		for (let part = 1; ; part++) {
			const after = last ? `WHERE (${keys.join(", ")}) > (${keys.map(() => "?").join(", ")})` : "";
			const { results } = await db
				.prepare(`SELECT * FROM ${table} ${after} ORDER BY ${keys.join(", ")} LIMIT ${most}`)
				.bind(...(last ? keys.map((key) => last?.[key] ?? null) : []))
				.all<Rows[number]>();
			if (results.length > 0 || part === 1) yield json(`data/${table}-${part}.json`, results);
			if (results.length < most) break;
			last = results.at(-1);
		}
	}
	const { results: pictures } = await library
		.prepare(`SELECT ${PICTURE.join(", ")} FROM media WHERE status = 'ready' AND mime_type LIKE 'image/%' ORDER BY id`)
		.all<Rows[number]>();
	const usable = pictures.filter((one) => IMAGE_KEY.test(String(one.storage_key)));
	// Of films and recordings, only the ones an ad plays: they are the largest files there are.
	const { results: played } = await db.prepare("SELECT DISTINCT film FROM creatives WHERE film <> ''").all<{ film: string }>();
	const { results: films } = await library
		.prepare(`SELECT ${PICTURE.join(", ")} FROM media WHERE storage_key IN (SELECT value FROM json_each(?)) ORDER BY id`)
		.bind(JSON.stringify(played.map(({ film }) => film)))
		.all<Rows[number]>();
	usable.push(...films.filter((one) => isFilm(String(one.storage_key))));
	yield json("pictures.json", usable);
	for (const one of usable) {
		const file = await bucket.get(String(one.storage_key));
		if (file) yield { name: `pictures/${one.storage_key}`, data: new Uint8Array(await file.arrayBuffer()) };
	}
	const { results: bundles } = await db.prepare("SELECT DISTINCT bundle, files FROM ad_code WHERE files <> '[]'").all<{ bundle: string; files: string }>();
	const names = new Set(bundles.flatMap(({ bundle, files }) => (JSON.parse(files) as [string, number][]).map(([name]) => `ads/${bundle}/${name}`)));
	for (const name of names) {
		const file = await bucket.get(name);
		if (file) yield { name, data: new Uint8Array(await file.arrayBuffer()) };
	}
	const asked = await db.batch<Rows[number]>([
		db.prepare("SELECT img, original, sizes, email_ad FROM sponsor_requests WHERE img <> '' OR email_ad <> '' ORDER BY id"),
		db.prepare("SELECT img FROM sponsor_pictures UNION ALL SELECT img FROM order_changes WHERE img <> ''"),
	]);
	for (const img of new Set(asked.flatMap(({ results }) => privateKeys(results)))) {
		const file = await bucket.get(img);
		if (file) yield { name: img, data: new Uint8Array(await file.arrayBuffer()) };
	}
}

/** The whole server's records, totals and pictures, as one file. */
export async function backup(db: D1Database, library: D1Database, bucket: R2Bucket, version: string, now: number): Promise<ReadableStream<Uint8Array>> {
	await ready(db);
	let records = 0;
	const entries = async function* () {
		for await (const one of everything(db, library, bucket, version, now)) {
			if (one.name.startsWith("data/")) records += one.data.length;
			yield one;
		}
	};
	return zip(entries(), async (size) => {
		await db
			.prepare("INSERT INTO meta (key, value) VALUES ('backup', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
			.bind(JSON.stringify({ size, records, at: now }))
			.run()
			.catch((error) => console.error("[flight] The size of a backup wasn't kept:", error));
	});
}

/** How big a backup is, in bytes. */
export interface Size {
	/** What its pictures and files come to now. Nothing in a backup is compressed, so the records come on top. */
	files: number;
	/** The last one that was downloaded whole, how much of it was records, and when. */
	last: { size: number; records?: number; at: number } | null;
}

/** How big a backup is, without making one: that reads every record there is. */
export async function sizeOf(db: D1Database, library: D1Database, bucket: R2Bucket): Promise<Size> {
	await ready(db);
	// Of films and recordings, only the ones an ad plays are in it.
	const { results: played } = await db.prepare("SELECT DISTINCT film FROM creatives WHERE film <> ''").all<{ film: string }>();
	const [pictures, last] = await Promise.all([
		library
			.prepare(
				"SELECT COALESCE(SUM(size), 0) AS size FROM media WHERE status = 'ready' AND mime_type LIKE 'image/%' OR storage_key IN (SELECT value FROM json_each(?))",
			)
			.bind(JSON.stringify(played.map(({ film }) => film)))
			.first<{ size: number }>(),
		db.prepare("SELECT value FROM meta WHERE key = 'backup'").first<{ value: string }>(),
	]);
	let files = pictures?.size ?? 0;
	for (const prefix of ["ads/", "requests/", "sponsors/"]) {
		let cursor: string | undefined;
		do {
			const found = await bucket.list({ prefix, cursor });
			files += found.objects.reduce((sum, one) => sum + one.size, 0);
			cursor = found.truncated ? found.cursor : undefined;
		} while (cursor);
	}
	return { files, last: last && (JSON.parse(last.value) as Size["last"]) };
}

function read<T>(files: Map<string, Uint8Array>, name: string): T {
	const file = files.get(name);
	if (!file) throw new Problem("That file isn’t a whole backup.");
	return JSON.parse(new TextDecoder().decode(file)) as T;
}

/** Rows in pieces that each fit in one statement. */
function pieces(rows: Rows): string[] {
	const found: string[][] = [[]];
	let size = 0;
	for (const row of rows) {
		const text = JSON.stringify(row);
		if (size + text.length > MOST_TEXT && size > 0) {
			found.push([]);
			size = 0;
		}
		found.at(-1)?.push(text);
		size += text.length + 1;
	}
	return found.filter((one) => one.length > 0).map((one) => `[${one.join(",")}]`);
}

/** Statements that write rows, each with as many as it can carry. */
export async function inserts(db: D1Database, table: string, rows: Rows, conflict = ""): Promise<D1PreparedStatement[]> {
	if (rows.length === 0) return [];
	const { results } = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
	// A file from an earlier version has fewer columns, and the rest get what a migration gives them.
	const columns = results.map((one) => one.name).filter((name) => Object.hasOwn(rows[0], name));
	const sql = `INSERT INTO ${table} (${columns.map((one) => `"${one}"`).join(", ")}) SELECT ${columns.map((one) => `json_extract(value, '$.${one}')`).join(", ")} FROM json_each(?) WHERE true ${conflict}`;
	return pieces(rows).map((part) => db.prepare(sql).bind(part));
}

/** Whether a server has nothing in it, so a backup can become it. */
export async function isEmpty(db: D1Database): Promise<boolean> {
	await ready(db);
	return (await db.prepare("SELECT 1 FROM changes LIMIT 1").first()) === null;
}

/**
 * Make an empty server what a backup says. The pictures go first, then all the
 * records at once or none of them, so one that was cut short can be tried again.
 */
export async function restore(
	db: D1Database,
	library: D1Database,
	bucket: R2Bucket,
	file: Uint8Array,
	now: number,
): Promise<{ records: number; pictures: number; missing: number }> {
	if (!(await isEmpty(db))) throw new Problem("This server has records already. A backup can only become a server with nothing in it.");
	const files = unzip(file);
	if (!files) throw new Problem("That file isn’t a backup, or it is damaged. Download it again.");
	let about: About;
	const tables: [string, Rows][] = [];
	let pictures: Rows;
	try {
		about = read<About>(files, "flight.json");
		for (const table of Object.keys(KEPT)) {
			const rows: Rows = [];
			// One there was no table for yet isn't in the file.
			for (let part = 1; files.has(`data/${table}-${part}.json`); part++) rows.push(...read<Rows>(files, `data/${table}-${part}.json`));
			tables.push([table, rows]);
		}
		pictures = read<Rows>(files, "pictures.json").filter((one) => IMAGE_KEY.test(String(one.storage_key)) || isFilm(String(one.storage_key)));
		if (about.format === FORMAT && about.schema <= MIGRATIONS.length && !Object.values(about.highest).every((one) => Number.isSafeInteger(one) && one >= 0))
			throw new Problem("That file isn’t a backup, or it was changed.");
		// The one address in it that a sponsor is sent to.
		const orders = tables.find(([table]) => table === "orders")?.[1] ?? [];
		if (orders.some((one) => one.pay_url && !isPayLink(String(one.pay_url))))
			throw new Problem("A payment link in that file isn’t a web address. It was changed.");
	} catch (error) {
		if (error instanceof Problem) throw error;
		throw new Problem("That file isn’t a backup, or it was changed.");
	}
	if (about.format !== FORMAT || about.schema > MIGRATIONS.length)
		throw new Problem(`That backup is from a newer version, ${about.version}. Update this server first.`);

	let missing = 0;
	for (const one of pictures) {
		const key = String(one.storage_key);
		const data = files.get(`pictures/${key}`);
		if (data) await bucket.put(key, data, { httpMetadata: { contentType: typeOf(key) } });
		else missing++;
	}
	for (const [name, data] of files) if (FILE_KEY.test(name)) await bucket.put(name, data, { httpMetadata: { contentType: "application/octet-stream" } });
	const asked = tables.filter(([table]) => ["sponsor_requests", "sponsor_pictures", "order_changes"].includes(table)).flatMap(([, rows]) => privateKeys(rows));
	for (const key of asked) {
		const data = files.get(key);
		if (data) await bucket.put(key, data, { httpMetadata: { contentType: IMAGE_TYPES[key.split(".").at(-1) ?? ""] } });
		else missing++;
	}
	// What a picture is follows from its name, not from what the file says.
	const kinds = pictures.map((one) => ({ ...one, mime_type: typeOf(String(one.storage_key)) }));
	const known = await inserts(library, "media", kinds, "ON CONFLICT DO NOTHING");
	if (known.length > 0) await library.batch(known);

	const steps = [
		// Checked as it is written: with anything there, this breaks, and nothing is kept.
		db
			.prepare(
				"INSERT INTO meta (key, value) VALUES ('restored', CASE WHEN EXISTS (SELECT 1 FROM changes) THEN NULL ELSE ? END) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
			)
			.bind(String(now)),
		// These counts aren't added up yet, whatever this server did before.
		db.prepare("DELETE FROM meta WHERE key = 'summed'"),
		// Sites and sponsors before what belongs to them.
		...(await Promise.all([...tables].reverse().map(([table, rows]) => inserts(db, table, rows)))).flat(),
		// Numbers go on from where they were. One given out again would join a new record to what is left of a deleted one, such as its private link.
		...Object.entries(about.highest)
			.filter(([table]) => Object.hasOwn(KEPT, table))
			.flatMap(([table, highest]) => [
				db.prepare("UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = ?").bind(highest, table),
				db
					.prepare("INSERT INTO sqlite_sequence (name, seq) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = ?1)")
					.bind(table, highest),
			]),
		...["order_links", "bookings", "order_changes", "ad_answers", "ad_notes", "agreement_asks", "agreements"].map((table) =>
			db.prepare(`DELETE FROM ${table} WHERE order_id NOT IN (SELECT id FROM orders)`),
		),
		// Whose a view was is known by EmDash's IDs, and the people here have others.
		db.prepare("DELETE FROM views WHERE person <> ''"),
		db.prepare("UPDATE notes SET person = '', address = '' WHERE done = 0"),
		db.prepare("DELETE FROM proposals WHERE order_id <> 0 AND order_id NOT IN (SELECT id FROM orders)"),
		db.prepare("UPDATE sponsor_requests SET order_id = NULL WHERE order_id NOT IN (SELECT id FROM orders)"),
		// One from before 0.21.0 has no tracked links yet.
		db.prepare(`UPDATE mentions SET key = ${NEW_KEY} WHERE key = ''`),
		db.prepare(CHANNELS_AS_POSTS),
		// What waited may have been sent since by the server the backup is from.
		db.prepare("UPDATE letters SET status = 'draft' WHERE status = 'waiting'"),
		// So that a server restored from an empty backup isn't restored again over something.
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, 'Backup', 'screen', 'server', 0, ?)")
			.bind(now, `Restored from ${about.made}`),
		// What was paid since the backup was made isn't in it, and neither is the key to Stripe.
		...(tables.some(([table, rows]) => table === "checkouts" && rows.length > 0) ? sinceRestored(db, Math.floor(Date.parse(about.made) / 1000), now) : []),
		repairsDue(db),
	];
	await db.batch(steps);
	// Everything is there by now, so one that fails is no reason to say that nothing was restored. It is tried again every hour.
	await repair(db).catch(() => {});
	return { records: tables.reduce((sum, [, rows]) => sum + rows.length, 0), pictures: pictures.length + asked.length - missing, missing };
}
