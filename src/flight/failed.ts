/**
 * How often this server couldn't answer, by the hour, such as when the
 * database refuses. A failed answer looks to a reader like a place without an
 * ad, to a sponsor like a page that says to try again, and to an AI app like a
 * tool that doesn't work, so nobody would tell the operator.
 *
 * What Cloudflare stops itself, such as a request that took too much
 * computing, ends without a word to the Worker. Only Cloudflare's dashboard
 * counts those (docs/costs.md).
 *
 * The database can be what fails. So a started Worker adds up in memory, and
 * writes it down after the answer, or with a later one when that was refused
 * too. What a Worker still had when it stopped is lost, so it is "at least".
 * While every answer works, nothing of this asks or writes anything but one
 * read an hour.
 */

import { alerting } from "./alerts.ts";
import { ready } from "./schema.ts";

/** Whom an answer was for: a website and its readers, anyone who opens a page, a link or a program's address, or whoever works in the admin or through an AI app. */
export type For = "ads" | "pages" | "admin";
/** None of any. */
const NONE = { ads: 0, pages: 0, admin: 0 };
export type Failures = Record<For, number>;

/** The least time between two tries to write it down, in seconds. */
const EACH = 60;
/** The most hours that wait in memory. */
const MOST_HOURS = 48;
/** How long an hour is kept, in days. */
const KEPT_DAYS = 30;
/** How many in an hour are worth an email, and at least which part of the ads that were asked for. */
const MANY = 20;
const PART = 0.01;
/** How far back it looks, and how many hours without many end it. */
const LOOKS = 24;
const CALM = 2;

const waiting = new Map<number, Failures>();
let tried = 0;

const hourOf = (now: number): number => Math.floor(now / 3600);
const plus = (so: Failures, one: Failures): Failures => ({ ads: so.ads + one.ads, pages: so.pages + one.pages, admin: so.admin + one.admin });
const add = (hour: number, its: Failures) => {
	waiting.set(hour, plus(waiting.get(hour) ?? NONE, its));
	if (waiting.size > MOST_HOURS) waiting.delete(Math.min(...waiting.keys()));
};

/** Something went wrong: say what in the Worker's log, and count it. */
export function failed(error: unknown, its: For = "pages", what = "", now = Math.floor(Date.now() / 1000)): void {
	console.error(`[flight]${what && ` ${what}:`}`, error);
	add(hourOf(now), { ...NONE, [its]: 1 });
}

/** Pass on what EmDash answers at one of its own addresses, and count what failed there. */
export async function watched(answer: Response | Promise<Response>, path: string): Promise<Response> {
	try {
		const its = await answer;
		if (its.status >= 500) failed(new Error(`Answered ${its.status}`), "admin", path);
		return its;
	} catch (error) {
		failed(error, "admin", path);
		throw error;
	}
}

/** Whether anything waits to be written down. */
export const hasFailed = (): boolean => waiting.size > 0;

/** Write down what waits, once a minute at most. What is refused waits on. */
export async function writeFailed(db: D1Database, now: number): Promise<void> {
	if (!hasFailed() || Math.abs(now - tried) < EACH) return;
	tried = now;
	const rows = [...waiting];
	waiting.clear();
	try {
		await ready(db);
		await db
			.prepare(
				`INSERT INTO failures (hour, ads, pages, admin) SELECT value->>0, value->>1, value->>2, value->>3 FROM json_each(?) WHERE true
				ON CONFLICT DO UPDATE SET ads = ads + excluded.ads, pages = pages + excluded.pages, admin = admin + excluded.admin`,
			)
			.bind(JSON.stringify(rows.map(([hour, { ads, pages, admin }]) => [hour, ads, pages, admin])))
			.run();
	} catch (error) {
		// What failed is in the log already, and this most likely failed of the same.
		if (!isLost(error)) for (const [hour, its] of rows) add(hour, its);
	}
}

/** Whether the answer was lost on the way, so that the counts may be written already. They aren't tried again: too few is better than twice. */
export const isLost = (error: unknown): boolean => /connection|lost|time(d )?.?out|reset/i.test(error instanceof Error ? error.message : String(error));

/** Whether an hour had so many that the operator should know. A few of very many ads are no reason. Pure. */
export const isMany = ({ ads, pages, admin }: Failures, asked: number): boolean => (ads >= MANY && ads >= asked * PART) || pages >= MANY || admin >= MANY;

/** What failed in the last day. */
export interface Failing extends Failures {
	/** Whether an hour of it had many. */
	many: boolean;
}

interface Row extends Failures {
	hour: number;
	/** 0 is not told, 1 is told and going on, 2 is over. */
	told: number;
	/** How often ads were asked for around then (pulse.ts), or 0 where nobody knows. */
	asked: number;
}

async function lately(db: D1Database, now: number): Promise<Row[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT hour, ads, pages, admin, told, MAX(COALESCE((SELECT SUM(asked) FROM pulse WHERE hour = f.hour), 0), COALESCE((SELECT SUM(asked) FROM pulse WHERE hour = f.hour + 1), 0)) AS asked
			FROM failures f WHERE hour > ? OR told = 1 ORDER BY hour`,
		)
		.bind(hourOf(now) - LOOKS)
		.all<Row>();
	return results;
}

const sumOf = (rows: Row[]): Failures => rows.reduce<Failures>(plus, NONE);

/** What failed in the last day, for the Overview. */
export async function failing(db: D1Database, now: number): Promise<Failing> {
	const rows = (await lately(db, now)).filter((one) => one.hour > hourOf(now) - LOOKS);
	return { ...sumOf(rows), many: rows.some((one) => isMany(one, one.asked)) };
}

/** Those numbers in words. */
export function sayFailed({ ads, pages, admin }: Failures): string {
	const many = (count: number, one: string, more: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
	const said = [
		...(ads > 0 ? [many(ads, "answer to your websites", "answers to your websites")] : []),
		...(pages > 0
			? [many(pages, "answer on a page for sponsors, a link or to another program", "answers on pages for sponsors, links and to other programs")]
			: []),
		...(admin > 0 ? [many(admin, "answer in the admin or to an AI app", "answers in the admin or to an AI app")] : []),
	];
	return said.length > 2 ? `${said.slice(0, -1).join(", ")}, and ${said.at(-1)}` : said.join(" and ");
}

/** What it means, and what to do about it. */
const WHAT_FAILED =
	"Where an answer for an ad fails, its place stays empty or the ad isn’t counted, and nothing else on the page breaks. It is most often a limit of your Cloudflare plan that was reached, or an outage of Cloudflare. Look at the limits on the Overview and at cloudflarestatus.com. If it is neither, the Worker’s log in Cloudflare’s dashboard says what went wrong.";

/** Once an hour: one email when many failed, and one once it is over. */
export async function tellFailed(db: D1Database, now: number): Promise<void> {
	const [rows, hour] = [await lately(db, now), hourOf(now)];
	const bad = rows.filter((one) => isMany(one, one.asked));
	if (!rows.some((one) => one.told === 1)) {
		const fresh = bad.filter((one) => one.told === 0);
		if (fresh.length === 0) return;
		await db.batch([
			db.prepare("UPDATE failures SET told = 1 WHERE told = 0 AND hour IN (SELECT value FROM json_each(?))").bind(JSON.stringify(fresh.map((one) => one.hour))),
			alerting(
				db,
				{
					subject: "Your ad server couldn’t answer many times",
					text: `At least ${sayFailed(sumOf(fresh))} failed since ${new Date(fresh[0].hour * 3600_000).toISOString().slice(0, 16).replace("T", " ")} UTC.\n\n${WHAT_FAILED}\n\nYou get one more email when it is over.`,
				},
				now,
			),
		]);
		return;
	}
	if (bad.some((one) => one.hour > hour - CALM)) return;
	const all = rows.filter((one) => one.hour >= Math.min(...rows.filter((each) => each.told === 1).map((each) => each.hour)));
	await db.batch([
		db.prepare("UPDATE failures SET told = 2 WHERE told < 2 AND hour <= ?").bind(hour),
		alerting(db, { subject: "Over: your ad server answers again", text: `At least ${sayFailed(sumOf(all))} failed in all.` }, now),
	]);
}

/** Forget the hours nobody asks about any more. */
export const forgetFailed = (db: D1Database, now: number): Promise<unknown> =>
	db
		.prepare("DELETE FROM failures WHERE hour < ?")
		.bind(hourOf(now) - KEPT_DAYS * 24)
		.run();
