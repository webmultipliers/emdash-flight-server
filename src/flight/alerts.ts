/**
 * Alerts: emails to the administrators about something that needs them.
 *
 * Whatever happens on a public address only adds an alert, in the same
 * transaction as what it is about, and a minute later the Worker's trigger
 * sends it. So a slow or broken mail service never holds up a page, and an
 * alert is there exactly when its cause is.
 *
 * EmDash does the sending, through the provider chosen in its settings.
 * Without one, alerts wait two days, then go.
 */

import { ready } from "./schema.ts";

export interface Alert {
	subject: string;
	/** Plain text. Never an address or a link that a stranger typed. */
	text: string;
}

/** What EmDash's email does, as far as alerts need it. */
export interface Mailer {
	isAvailable(): boolean;
	send(message: { to: string; cc?: string[]; replyTo?: string; subject: string; text: string }, source: string): Promise<void>;
}

/** How long an alert is worth sending, and the least time between two tries, in seconds. */
const KEEP = 2 * 86400;
const RETRY = 300;

/** The most alerts one email holds. */
const TOGETHER = 20;

/** EmDash's number for the role that runs the server. */
export const ADMINISTRATOR = 50;

/** Add an alert. Put it in the batch of what it is about, right after it: it is added only if that changed something. With a person, by EmDash's ID, it is for them alone. */
export function alerting(
	db: D1Database,
	{ subject, text }: Alert,
	now: number,
	only?: { sql: string; values: (string | number)[] },
	person = "",
): D1PreparedStatement {
	// Where it is about something that can happen often, `only` says when it is worth an email, with its values from ?4 on.
	const values = only?.values ?? [];
	return db
		.prepare(
			`INSERT INTO alerts (at, next, subject, text, person) SELECT ?1, ?1, ?2, ?3, ?${values.length + 4} WHERE changes() > 0${only ? ` AND (${only.sql})` : ""}`,
		)
		.bind(now, subject, text, ...values, person);
}

/** Whether any alert is due. One read, so the trigger can ask every minute. */
export async function due(db: D1Database, now: number): Promise<boolean> {
	await ready(db);
	return (await db.prepare("SELECT 1 FROM alerts WHERE next <= ? LIMIT 1").bind(now).first()) !== null;
}

/** Send what is due, as one email to every administrator, or to the one it is for. What can't be sent is tried again, less and less often. */
export async function sendAlerts(db: D1Database, users: D1Database, mailer: Mailer, now: number): Promise<void> {
	await ready(db);
	await db
		.prepare("DELETE FROM alerts WHERE at < ?")
		.bind(now - KEEP)
		.run();
	if (!mailer.isAvailable()) return;
	// One email a minute: to whoever has waited longest, or to every administrator.
	const first = await db.prepare("SELECT person FROM alerts WHERE next <= ? ORDER BY id LIMIT 1").bind(now).first<{ person: string }>();
	if (!first) return;
	const { person } = first;
	const { results: people } = await users
		.prepare("SELECT email FROM users WHERE CASE ?2 WHEN '' THEN role >= ?1 ELSE id = ?2 END AND disabled = 0 ORDER BY created_at")
		.bind(ADMINISTRATOR, person)
		.all<{ email: string }>();
	const [to, ...cc] = people.map((one) => one.email);
	if (!to) {
		// Someone who can't sign in any more has nothing to open.
		if (person) await db.prepare("DELETE FROM alerts WHERE person = ?").bind(person).run();
		return;
	}

	// Taken before they are sent, so a second trigger at the same time finds none.
	const { results: alerts } = await db
		.prepare(
			`UPDATE alerts SET tries = tries + 1, next = ?1 + ${RETRY} * (1 << MIN(tries, 6)) WHERE id IN (SELECT id FROM alerts WHERE next <= ?1 AND person = ?2 ORDER BY id LIMIT ${TOGETHER}) RETURNING id, subject, text`,
		)
		.bind(now, person)
		.all<Alert & { id: number }>();
	if (alerts.length === 0) return;
	const ids = JSON.stringify(alerts.map((one) => one.id));
	const which = "id IN (SELECT value FROM json_each(?))";
	try {
		await mailer.send(
			{
				to,
				...(cc.length > 0 && { cc }),
				subject: alerts.length === 1 ? alerts[0].subject : `${alerts.length} things need you on your ad server`,
				text: alerts.length === 1 ? alerts[0].text : alerts.map((one) => `${one.subject}\n\n${one.text}`).join("\n\n---\n\n"),
			},
			"flight",
		);
	} catch (error) {
		console.error("[flight] An alert couldn't be emailed:", error);
		await db
			.prepare(`UPDATE alerts SET error = ? WHERE ${which}`)
			.bind(String(error instanceof Error ? error.message : error).slice(0, 300), ids)
			.run();
		return;
	}
	const gone = () => db.prepare(`DELETE FROM alerts WHERE ${which}`).bind(ids).run();
	// Refused twice, it is sent again: for whoever runs the server, twice is better than never.
	await gone().catch(gone);
}

/** Why the latest email failed, while its alerts still wait. */
export async function alertError(db: D1Database): Promise<string> {
	await ready(db);
	return (await db.prepare("SELECT error FROM alerts WHERE error <> '' ORDER BY id DESC LIMIT 1").first<{ error: string }>())?.error ?? "";
}
