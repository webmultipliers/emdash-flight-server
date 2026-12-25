/** What the Worker's trigger does each minute, and which of it once an hour or so. */

import { tidyAccounts } from "./accounts.ts";
import { settle } from "./clicks.ts";
import { deliver } from "./connections.ts";
import { purge } from "./count.ts";
import { endCredits } from "./credits.ts";
import { closeMonths } from "./earned.ts";
import { tidyCode } from "./html.ts";
import { tidyImports } from "./import.ts";
import { attempt, type Job, tellStuck } from "./jobs.ts";
import { correspond, tellLate } from "./letters.ts";
import { lookForPayments } from "./pay.ts";
import { tidyPictures } from "./pictures.ts";
import { summarize } from "./summary.ts";
import { checkForUpdate, noteVersion } from "./updates.ts";
import { watch, watchWaiting } from "./watch.ts";

type Work = (db: D1Database, bucket: R2Bucket, now: number) => Promise<unknown>;

/** Once an hour: what is old is deleted, the ads are checked, and what someone should hear of is written. */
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
};

/** The minute of the hour in which what stopped is told: after the jobs of that hour. */
const TELLS = 10;

/**
 * Everything that is due in this minute. Each job runs by itself, so one that
 * fails stops no other.
 *
 * @param send Sends the emails that wait. It needs EmDash, which the Worker has.
 */
export function trigger(db: D1Database, bucket: R2Bucket, now: number, send: () => Promise<void>, hourly = HOURLY): Promise<unknown>[] {
	const time = new Date(now * 1000);
	const minute = time.getUTCMinutes();
	const onTheHour = minute === 0;
	const run = (name: Job, work: Work) => attempt(db, name, now, onTheHour, () => work(db, bucket, now));
	const log = (what: string) => (error: unknown) => console.error(`[flight] ${what}:`, error);
	return [
		// Stripe is asked every ten minutes while a sponsor is paying, and once an hour for refunds and disputes.
		...(minute % 10 === 0 ? [run("clicks", () => settle(db, now)), run("payments", () => lookForPayments(db, now, onTheHour))] : []),
		...(onTheHour ? (Object.entries(hourly) as [Job, Work][]).map(([name, work]) => run(name, work)) : []),
		...(minute === TELLS ? [tellStuck(db, now).catch(log("What stopped wasn't told"))] : []),
		noteVersion(db, now).catch(log("The version wasn't noted")),
		...(time.getUTCHours() === 9 && minute === 30 ? [checkForUpdate(db).catch((error) => console.warn("Couldn't look for a newer version.", error))] : []),
		run("connections", () => deliver(db, now)),
		run("emails", send),
	];
}
