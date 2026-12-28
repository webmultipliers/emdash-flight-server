/**
 * What the Worker's trigger does by itself, and whether each of it still
 * works. A job that fails says so in the Worker's log, where nobody looks, so
 * when each one last worked is kept as well. Once one hasn't for two hours the
 * Overview says so and the administrators get one email, and one more when it
 * is put right.
 */

import { alerting } from "./alerts.ts";
import { ready } from "./schema.ts";

/** Each job, and what stops with it. */
export const JOBS = {
	clicks: "Clicks on tracked links aren’t added up.",
	payments: "Payments, refunds and disputes in Stripe aren’t looked for.",
	purge: "What this server promises to delete stays longer than it should.",
	pictures: "Pictures nobody needs any more aren’t deleted.",
	code: "The code of old HTML ads isn’t deleted.",
	imports: "Files you brought here to import aren’t deleted.",
	summary: "The weekly email with what waits for you isn’t written.",
	accounts: "Old sign-ins of sponsors aren’t deleted.",
	watch: "Nobody looks for ads that stopped, websites that went quiet and orders that end soon.",
	waiting: "Nobody looks whether days came free for your waiting list.",
	late: "You aren’t told about late payments.",
	months: "What orders earned isn’t written down when a month ends.",
	credits: "Credit that ran out isn’t ended.",
	letters: "Emails to sponsors aren’t written.",
	sums: "Results of days that are over aren’t added up, so screens read more of your database. The numbers stay right.",
	look: "Nobody looks whether the pictures and files of your ads are still there, and whether their links open.",
	repairs: "Old records aren’t brought up to date after an update or a restore, so some can show or count wrong.",
	network: "Bookings for the entire network aren’t put on websites and placements that join it.",
	crowds: "Nobody looks whether what was counted came from your readers.",
	usage: "Nobody looks how much of Cloudflare’s limits this server uses.",
	connections: "Other tools you connected aren’t told about changes.",
	emails: "Emails to you and to sponsors aren’t sent.",
} as const;
export type Job = keyof typeof JOBS;

/** How long a job may go without working before anyone is told, in seconds. */
export const TOO_LONG = 2 * 3600;
/** The most of an error that is kept, in characters. */
const LONGEST = 300;

/** A job that hasn't worked for too long. */
export interface Stuck {
	name: Job;
	/** When it last worked, or when this server first had it. */
	worked: number;
	/** What went wrong, if it could still say so. */
	error: string;
}

/**
 * Do one job, and keep how it went. It never fails itself, so the others go on.
 *
 * @param keep Whether to write down that it worked. One that runs every minute says so once an hour, because each row written is billed.
 */
export async function attempt(db: D1Database, name: Job, now: number, keep: boolean, work: () => Promise<unknown>): Promise<void> {
	try {
		await work();
		if (!keep) return;
		await ready(db);
		await db
			.prepare("INSERT INTO jobs (name, worked) VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET worked = excluded.worked, error = ''")
			.bind(name, now)
			.run();
	} catch (error) {
		console.error(`[flight] ${JOBS[name]}`, error);
		// Every minute the same error is one row, written once.
		await db
			.prepare(
				"INSERT INTO jobs (name, worked, error) VALUES (?1, ?2, ?3) ON CONFLICT (name) DO UPDATE SET error = excluded.error WHERE error <> excluded.error",
			)
			.bind(name, now, String(error instanceof Error ? error.message : error).slice(0, LONGEST))
			.run()
			.catch(() => {});
	}
}

/** The jobs that haven't worked for too long, for the Overview. */
export async function stuck(db: D1Database, now: number): Promise<Stuck[]> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT name, worked, error FROM jobs WHERE worked < ? ORDER BY worked, name")
		.bind(now - TOO_LONG)
		.all<Stuck>();
	// A job of another version isn't one that failed.
	return results.filter((one) => Object.hasOwn(JOBS, one.name));
}

/** Once an hour: tell the administrators what stopped, and what works again. */
export async function tellStuck(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const { results } = await db.prepare("SELECT name, worked, told FROM jobs").all<{ name: Job; worked: number; told: number }>();
	const known = results.filter((one) => Object.hasOwn(JOBS, one.name));
	const isStuck = (one: { worked: number }) => one.worked < now - TOO_LONG;
	const stopped = known.filter((one) => isStuck(one) && one.told === 0).map((one) => one.name);
	const fixed = known.filter((one) => !isStuck(one) && one.told === 1).map((one) => one.name);
	// One that is killed before it can say anything is missed only if it was here before.
	const missing = (Object.keys(JOBS) as Job[]).filter((name) => !known.some((one) => one.name === name));
	const list = (names: Job[]) => names.map((name) => `- ${JOBS[name]}`).join("\n");
	const tell = (names: Job[], told: number, subject: string, text: string) =>
		names.length === 0
			? []
			: [
					db.prepare("UPDATE jobs SET told = ?1 WHERE told <> ?1 AND name IN (SELECT value FROM json_each(?2))").bind(told, JSON.stringify(names)),
					alerting(db, { subject, text }, now),
				];
	const steps = [
		...missing.map((name) => db.prepare("INSERT INTO jobs (name, worked) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(name, now)),
		...tell(
			stopped,
			1,
			"Something your ad server does by itself stopped",
			`For over two hours, this hasn’t worked:\n${list(stopped)}\n\nAds go on as they are. The Overview says what went wrong. The server tries again every hour, and you get one more email when it works.`,
		),
		...tell(fixed, 0, "Fixed: something your ad server does by itself had stopped", `This works again:\n${list(fixed)}`),
	];
	if (steps.length > 0) await db.batch(steps);
}

/** For a version that just started: how long the one before didn't run a job says nothing about this one. */
export const startAgain = (db: D1Database, now: number): D1PreparedStatement => db.prepare("UPDATE jobs SET worked = ? WHERE told = 0").bind(now);
