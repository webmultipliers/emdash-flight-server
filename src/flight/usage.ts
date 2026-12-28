/**
 * How much of a Cloudflare plan this server uses: requests, and rows of the
 * database written and read. On the free plan the ads stop at a day's limit,
 * and on the paid one more than the month includes is billed, so the
 * administrators are told before.
 *
 * It is an estimate, and adds nothing to an ad. What ads used is worked out
 * from the counts that are kept anyway: a question notes what it read in the
 * row it writes. The database says itself what the admin, the pages for
 * sponsors and the trigger used, and a started Worker adds that up in memory
 * and writes it down once it is worth a row.
 *
 * It says what was used, and never what will be. Days are Cloudflare's, in UTC.
 */

import { alerting } from "./alerts.ts";
import { formatOf } from "./formats.ts";
import { ready } from "./schema.ts";
import { REFUSED_EXACT } from "./tally.ts";
import { addDays } from "./time.ts";
import { PAGE_ROWS } from "./traffic.ts";

const METERS = ["requests", "written", "read"] as const;
type Meter = (typeof METERS)[number];
export type Used = Record<Meter, number>;

/** What uses it. */
export const SOURCES = {
	ads: "Ads",
	admin: "The admin",
	pages: "Pages for sponsors, tracked links and other tools",
	jobs: "What the server does by itself",
} as const;
export type Source = keyof typeof SOURCES;

export const METER_NAMES: Record<Meter, string> = { requests: "Requests", written: "Database rows written", read: "Database rows read" };

/** What each plan has, as of December 2026: https://developers.cloudflare.com/workers/platform/pricing/ */
export const PLANS = {
	free: { name: "free plan", each: "day", has: { requests: 100_000, written: 100_000, read: 5_000_000 } },
	paid: { name: "$5 plan", each: "month", has: { requests: 10_000_000, written: 50_000_000, read: 25_000_000_000 } },
} as const;
export type Plan = keyof typeof PLANS;
export const isPlan = (value: unknown): value is Plan => typeof value === "string" && Object.hasOwn(PLANS, value);

/** The part of a limit that is worth an email, in percent, and the part that is as good as all of it, because this is an estimate. */
const NEAR = 80;
const ALL = 95;
/** The fewest days between two emails that a day came near its limit. */
const AGAIN = 7;

/** What one message about an ad writes and reads: the day's total and its token's row, and what is looked at first. tests/workerd.test.ts measures it. */
const MESSAGE = { written: 2, read: 7 };

const none = (): Used => ({ requests: 0, written: 0, read: 0 });
const plus = (one: Used, other: Used): Used => ({
	requests: one.requests + other.requests,
	written: one.written + other.written,
	read: one.read + other.read,
});
const utcDay = (now: number): string => new Date(now * 1000).toISOString().slice(0, 10);

/** When what was added up in memory is worth a row: so a flood of requests writes hardly any. */
const WORTH: Used = { requests: 20, written: 10, read: 500 };

interface Metered {
	db: D1Database;
	so: Used;
}
const meters = new WeakMap<D1Database, Map<Source, Metered>>();

function meterOf(real: D1Database, what: Source): Metered {
	const its = meters.get(real) ?? new Map<Source, Metered>();
	meters.set(real, its);
	let one = its.get(what);
	if (!one) {
		const so = none();
		one = { db: counting(real, so), so };
		its.set(what, one);
	}
	return one;
}

/** The same database, which adds up what is asked of it. */
function counting(real: D1Database, so: Used): D1Database {
	const originals = new WeakMap<object, D1PreparedStatement>();
	const note = <T extends { meta?: { rows_read?: number; rows_written?: number } }>(one: T): T => {
		so.read += one.meta?.rows_read ?? 0;
		so.written += one.meta?.rows_written ?? 0;
		return one;
	};
	const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
		const wrapped = {
			bind: (...values: unknown[]) => wrap(statement.bind(...values)),
			all: async () => note(await statement.all()),
			run: async () => note(await statement.run()),
			first: async () => note(await statement.all()).results[0] ?? null,
		} as unknown as D1PreparedStatement;
		originals.set(wrapped, statement);
		return wrapped;
	};
	return {
		prepare: (text: string) => wrap(real.prepare(text)),
		batch: async (all: D1PreparedStatement[]) => (await real.batch(all.map((one) => originals.get(one) ?? one))).map(note),
	} as unknown as D1Database;
}

/** The database for something that isn't an ad, so that what it uses is known. */
export const metered = (db: D1Database, what: Source): D1Database => meterOf(db, what).db;

/** One more request that Cloudflare counts. */
export const noteRequest = (db: D1Database, what: Source): void => void meterOf(db, what).so.requests++;

/** Write down what was added up, where there is enough of it. What is left goes with the Worker when it stops, and is little. */
export async function writeUsed(db: D1Database, now: number): Promise<void> {
	const due = [...(meters.get(db) ?? [])].filter(([, { so }]) => METERS.some((meter) => so[meter] >= WORTH[meter]));
	if (due.length === 0) return;
	const rows = due.map(([what, { so }]) => {
		const used = plus(so, { requests: 0, written: 1, read: 1 });
		Object.assign(so, none());
		return { what, used };
	});
	await ready(db);
	await db.batch(rows.map(({ what, used }) => adding(db, utcDay(now), what, used)));
}

const adding = (db: D1Database, day: string, what: Source, used: Used): D1PreparedStatement =>
	db
		.prepare(
			"INSERT INTO usage (day, what, requests, written, read) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET requests = requests + excluded.requests, written = written + excluded.written, read = read + excluded.read",
		)
		.bind(day, what, used.requests, used.written, used.read);

/** What ads used on each of the last days, all of it so far, from the counts. Days are the sites' own here. */
type SoFar = Record<string, Used>;

/** An email's ads aren't in this: a started Worker adds up what the database says of each of their queries, as for everything that isn't an ad on a page (mail.ts). */
const ON_PAGES = "placement_id NOT IN (SELECT id FROM placements WHERE position = 'email')";

async function adsSoFar(db: D1Database, now: number): Promise<SoFar> {
	// A day in any time zone is over within two days, and an ad counts for one more.
	const since = addDays(utcDay(now), -3);
	const [asked, counted, others, acts, refused, hidden, pages, reached] = await db.batch([
		db
			.prepare(`SELECT day, SUM(trips) AS trips, SUM(looked) AS looked, SUM(requests) AS requests FROM requests WHERE day >= ? AND ${ON_PAGES} GROUP BY day`)
			.bind(since),
		db
			.prepare(
				`SELECT t.day, c.format, SUM(t.messages) AS messages, SUM(t.served) AS served, SUM(CASE WHEN f.goal > 0 THEN t.served ELSE 0 END) AS towards FROM totals t LEFT JOIN creatives c ON c.id = t.creative_id LEFT JOIN flights f ON f.id = t.flight_id WHERE t.day >= ? AND t.${ON_PAGES} GROUP BY t.day, c.format`,
			)
			.bind(since),
		db.prepare(`SELECT day, SUM(served + clicks) AS many FROM ad_totals WHERE day >= ? AND ${ON_PAGES} GROUP BY day`).bind(since),
		db.prepare("SELECT COALESCE(SUM(times), 0) AS many FROM acts"),
		db
			.prepare(
				`SELECT day, SUM(refused) AS many, SUM(MIN(refused, ${REFUSED_EXACT})) AS rows FROM refused WHERE day >= ? AND reason NOT IN ('unlike', 'over-hour') GROUP BY day`,
			)
			.bind(since),
		db.prepare("SELECT day, SUM(times) AS many FROM hidden_totals WHERE day >= ? GROUP BY day").bind(since),
		db.prepare(PAGE_ROWS).bind(since),
		db.prepare("SELECT day, SUM(times) AS many FROM reached WHERE day >= ? GROUP BY day").bind(since),
	]);
	const so: SoFar = {};
	const add = (day: string, used: Partial<Used>) => (so[day] = plus(so[day] ?? none(), { ...none(), ...used }));
	const rows = <T>(result: D1Result) => result.results as T[];
	type Many = { day: string; many: number };
	// The script comes before the question, as if no browser had kept it. Each placement asked for is a row.
	for (const one of rows<{ day: string; trips: number; looked: number; requests: number }>(asked))
		if (one.trips > 0) add(one.day, { requests: one.trips * 2, written: one.requests, read: one.looked + one.requests });
	for (const one of rows<{ day: string; format: string | null; messages: number; served: number; towards: number }>(counted))
		if (one.messages > 0) {
			// What was decided for a goal is written down until it is served.
			add(one.day, { written: one.towards * 2, read: one.towards * 2 });
			add(one.day, { requests: one.messages, written: one.messages * MESSAGE.written, read: one.messages * MESSAGE.read });
			// The ad's files, as if every reader were new. The first three requests are the script, the question and the count.
			if (one.format) add(one.day, { requests: one.served * (formatOf(one.format).most.requests - 3) });
		}
	for (const one of rows<Many>(others)) add(one.day, { written: one.many });
	for (const one of rows<{ many: number }>(acts)) add("acts", { requests: one.many, written: one.many * 2, read: one.many * MESSAGE.read });
	for (const one of rows<Many & { rows: number }>(refused)) add(one.day, { requests: one.many, written: one.rows, read: one.many });
	for (const one of rows<Many>(hidden)) add(one.day, { written: one.many, read: one.many });
	for (const one of rows<Many>(pages)) add(one.day, { written: one.many, read: one.many });
	for (const one of rows<Many>(reached)) add(one.day, { requests: one.many, written: one.many, read: one.many * 6 });
	return so;
}

/** What came on top since the last look. Nothing says it at the first one. Pure. */
export function since(before: SoFar | null, now: SoFar): Used {
	let more = none();
	if (!before) return more;
	for (const [day, so] of Object.entries(now))
		for (const meter of METERS) more = { ...more, [meter]: more[meter] + Math.max(0, so[meter] - (before[day]?.[meter] ?? 0)) };
	return more;
}

async function keptOf(db: D1Database): Promise<{ plan: Plan | null; before: SoFar | null; told: Record<string, string> }> {
	const { results } = await db.prepare("SELECT key, value FROM meta WHERE key IN ('plan', 'used', 'used-told')").all<{ key: string; value: string }>();
	const value = (key: string) => results.find((one) => one.key === key)?.value;
	const plan = value("plan");
	return { plan: isPlan(plan) ? plan : null, before: JSON.parse(value("used") ?? "null"), told: JSON.parse(value("used-told") ?? "{}") };
}

/** How much of its plan the server used on one day, or in that day's month. */
export interface Usage {
	/** What the operator said. Until then the free plan is meant, which has the least. */
	plan: Plan | null;
	used: Record<Source, Used>;
}

const inPeriod = async (db: D1Database, plan: Plan, day: string): Promise<Record<Source, Used>> => {
	const first = PLANS[plan].each === "day" ? day : `${day.slice(0, 7)}-01`;
	const { results } = await db
		.prepare("SELECT what, SUM(requests) AS requests, SUM(written) AS written, SUM(read) AS read FROM usage WHERE day >= ? AND day <= ? GROUP BY what")
		.bind(first, day)
		.all<{ what: string } & Used>();
	const of = (what: Source): Used => {
		const { requests, written, read } = results.find((one) => one.what === what) ?? none();
		return { requests, written, read };
	};
	return { ads: of("ads"), admin: of("admin"), pages: of("pages"), jobs: of("jobs") };
};

/** For the Overview: up to this moment. */
export async function usage(db: D1Database, now: number): Promise<Usage> {
	await ready(db);
	const [{ plan, before }, so] = await Promise.all([keptOf(db), adsSoFar(db, now)]);
	const used = await inPeriod(db, plan ?? "free", utcDay(now));
	return { plan, used: { ...used, ads: plus(used.ads, since(before, so)) } };
}

export const setPlan = (db: D1Database, plan: Plan): Promise<unknown> =>
	db.prepare("INSERT INTO meta (key, value) VALUES ('plan', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(plan).run();

/** One limit: how much of it is used, in percent, and by what the most. */
export interface Share {
	meter: Meter;
	used: number;
	has: number;
	percent: number;
	most: Source | null;
}

/** Each limit of a plan, the fullest first. Pure. */
export function sharesOf({ plan, used }: Usage): Share[] {
	const { has } = PLANS[plan ?? "free"];
	return METERS.map((meter) => {
		const by = (Object.keys(SOURCES) as Source[]).toSorted((one, other) => used[other][meter] - used[one][meter]);
		const all = by.reduce((so, one) => so + used[one][meter], 0);
		return { meter, used: all, has: has[meter], percent: (all / has[meter]) * 100, most: all > 0 ? by[0] : null };
	}).toSorted((one, other) => other.percent - one.percent);
}

/** Once an hour: write down what ads used since the last time, and tell the administrators when a limit is near, or reached. */
export async function takeUsage(db: D1Database, now: number): Promise<void> {
	await ready(db);
	// The first look of a day is about the last hour of the one before.
	const day = utcDay(now - 1800);
	const [{ plan, before, told }, so] = await Promise.all([keptOf(db), adsSoFar(db, now)]);
	const ads = since(before, so);
	await db.batch([
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('used', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(JSON.stringify(so)),
		...(METERS.some((meter) => ads[meter] > 0) ? [adding(db, day, "ads", ads)] : []),
		db.prepare("DELETE FROM usage WHERE day < ?").bind(addDays(day, -70)),
	]);

	const [first] = sharesOf({ plan, used: await inPeriod(db, plan ?? "free", day) });
	const stage = first.percent >= ALL ? "all" : first.percent >= NEAR ? "near" : null;
	if (!stage) return;
	const { each } = PLANS[plan ?? "free"];
	const period = each === "day" ? day : day.slice(0, 7);
	// A limit that is reached was near before. Days that come near it one after the other are told once a week.
	const isKnown = stage === "all" ? told.all === period : told.all === period || (told.near ?? "") >= (each === "day" ? addDays(day, 1 - AGAIN) : period);
	if (isKnown) return;
	await db.batch([
		db
			.prepare("INSERT INTO meta (key, value) VALUES ('used-told', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value <> excluded.value")
			.bind(JSON.stringify({ ...told, [stage]: period })),
		alerting(db, warning(plan, first, stage), now),
	]);
}

function warning(plan: Plan | null, { meter, used, has, percent, most }: Share, stage: "near" | "all") {
	const { each, name } = PLANS[plan ?? "free"];
	const many = (count: number) => Math.round(count).toLocaleString("en-US");
	const its = each === "day" ? "today’s" : "this month’s";
	const what = METER_NAMES[meter].toLowerCase();
	const then =
		each === "day"
			? "At the limit Cloudflare stops every ad and the admin until midnight UTC. Counts and bookings are kept. The $5 plan has room for four times as many ads in a month, and doesn’t stop at a day’s limit."
			: "Ads go on past it, and Cloudflare bills what comes on top, unless you set a spending limit there: that stops them.";
	return {
		subject:
			stage === "near" ? `Your ad server used ${Math.floor(percent)}% of ${its} Cloudflare limit` : `Your ad server used up ${its} Cloudflare limit, or nearly`,
		text: `About ${many(used)} ${what} of the ${many(has)} that the ${name} has each ${each}. Most of it: ${most ? SOURCES[most].toLowerCase() : "unknown"}.

${then}

This is an estimate of what this server used. Other Workers in your Cloudflare account share the limit, and aren’t in it.${
			plan === null ? " Nobody has said which plan you have, so the free one is meant. If you are on the $5 plan, say so on the Overview." : ""
		} What an ad costs, and what else to do, is in the guide under Costs and limits.`,
	};
}
