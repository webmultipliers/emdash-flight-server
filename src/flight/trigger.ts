/** What the Worker's trigger does each minute, and which of it once an hour or so. */

import { tidyAccounts } from "./accounts.ts";
import { settle } from "./clicks.ts";
import { deliver } from "./connections.ts";
import { purge } from "./count.ts";
import { endCredits } from "./credits.ts";
import { closeMonths } from "./earned.ts";
import { tellFailed, writeFailed } from "./failed.ts";
import { tidyCode } from "./html.ts";
import { tidyImports } from "./import.ts";
import { attempt, type Job, tellStuck } from "./jobs.ts";
import { judgeCrowds } from "./judged.ts";
import { spread } from "./network.ts";
import { correspond, tellLate } from "./letters.ts";
import { lookAtAds } from "./look.ts";
import { lookForPayments } from "./pay.ts";
import { tidyPictures } from "./pictures.ts";
import { repair } from "./repairs.ts";
import { sumUp } from "./sums.ts";
import { summarize } from "./summary.ts";
import { checkForUpdate, noteVersion } from "./updates.ts";
import { metered, noteRequest, takeUsage } from "./usage.ts";
import { watch, watchWaiting } from "./watch.ts";

type Work = (db: D1Database, bucket: R2Bucket, now: number) => Promise<unknown>;

/**
 * Once an hour: what is old is deleted, the ads are checked, and what someone
 * should hear of is written. Each has a minute of its own, in this order from
 * the first one on, so that no run is long: the free plan stops one that is.
 */
const HOURLY: Partial<Record<Job, Work>> = {
	purge: (db, _, now) => purge(db, now),
	pictures: tidyPictures,
	code: tidyCode,
	imports: (db, _, now) => tidyImports(db, now),
	summary: (db, _, now) => summarize(db, now),
	accounts: (db, _, now) => tidyAccounts(db, now),
	watch: (db, _, now) => watch(db, now),
	waiting: (db, _, now) => watchWaiting(db, now),
	late: (db, _, now) => tellLate(db, now),
	months: (db, _, now) => closeMonths(db, now),
	credits: (db, _, now) => endCredits(db, now),
	letters: (db, _, now) => correspond(db, now),
	sums: (db, _, now) => sumUp(db, now),
	usage: (db, _, now) => takeUsage(db, now),
	look: lookAtAds,
	repairs: (db) => repair(db),
	network: (db, _, now) => spread(db, now),
	crowds: (db, _, now) => judgeCrowds(db, now),
};

/** The minute of the hour of each hourly job, by its place among them. Every tenth minute is left to the clicks and payments. */
const minuteOf = (at: number): number => at + 1 + Math.floor(at / 9);

/** The minute of the hour in which what stopped is told: after the jobs of that hour. */
export const TELLS = 20;

/**
 * Everything that is due in this minute. Each job runs by itself, so one that
 * fails stops no other.
 *
 * @param send Sends the emails that wait. It needs EmDash, which the Worker has.
 */
export function trigger(real: D1Database, bucket: R2Bucket, now: number, send: () => Promise<void>, hourly = HOURLY): Promise<unknown>[] {
	noteRequest(real, "jobs");
	const db = metered(real, "jobs");
	const time = new Date(now * 1000);
	const minute = time.getUTCMinutes();
	const onTheHour = minute === 0;
	const run = (name: Job, work: Work, keep = onTheHour) => attempt(db, name, now, keep, () => work(db, bucket, now));
	const log = (what: string) => (error: unknown) => console.error(`[flight] ${what}:`, error);
	return [
		// Stripe is asked every ten minutes while a sponsor is paying, and once an hour for refunds and disputes.
		...(minute % 10 === 0 ? [run("clicks", () => settle(db, now)), run("payments", () => lookForPayments(db, now, onTheHour))] : []),
		...(Object.entries(hourly) as [Job, Work][]).filter((_, at) => minute === minuteOf(at)).map(([name, work]) => run(name, work, true)),
		...(minute === TELLS ? [tellStuck(db, now).catch(log("What stopped wasn't told")), tellFailed(db, now).catch(log("What failed wasn't told"))] : []),
		// What this Worker couldn't write down with its last answer.
		writeFailed(db, now),
		noteVersion(db, now).catch(log("The version wasn't noted")),
		...(time.getUTCHours() === 9 && minute === 30 ? [checkForUpdate(db).catch((error) => console.warn("Couldn't look for a newer version.", error))] : []),
		run("connections", () => deliver(db, now)),
		run("emails", send),
	];
}
