/**
 * Emails to sponsors that came back after Cloudflare took them.
 *
 * Cloudflare tells it as an event, through a queue the operator connects
 * (docs/emails.md). A server without one works as before. EmDash does the
 * sending and keeps Cloudflare's number for an email to itself, so an event
 * finds its email by who it went to, its subject and when it was sent.
 *
 * The queue can bring the same event more than once, and anyone who can write
 * to it can put anything in: what isn't understood is dropped.
 */

import { alerting } from "./alerts.ts";
import { ready } from "./schema.ts";

/** Longer than any mail server goes on trying, or a reader waits before calling an email spam, in seconds. */
const LATEST = 30 * 86400;

interface Back {
	recipient: string;
	/** Empty where the event doesn't say it, as one about spam. */
	subject: string;
	why: string;
}

const PREFIX = "cf.email.sending.message.";

/** Why it came back, in our words: what the other mail server wrote can hold anything. */
function whyBack(code: string): string {
	if (/^5\.1\./.test(code)) return "There is no mailbox with this address.";
	if (/^[45]\.2\.2$/.test(code)) return "The mailbox is full.";
	if (/^[45]\.2\./.test(code)) return "The mailbox is turned off or takes no email.";
	if (/^[45]\.7\./.test(code)) return "Their mail server refused it as unwanted, or because it couldn’t tell that it is from you.";
	if (/^4\./.test(code)) return "Their mail server didn’t take it for days.";
	return "Their mail server refused it.";
}

/** What an event says, or null for anything but an email that came back or was marked as spam. */
export function readEvent(body: unknown): Back | null {
	const { type, payload } = (body ?? {}) as { type?: unknown; payload?: Record<string, unknown> };
	if (type !== `${PREFIX}bounced` && type !== `${PREFIX}complained`) return null;
	const { recipient, subject, delivery } = payload ?? {};
	if (typeof recipient !== "string" || !recipient.includes("@")) return null;
	const code = (delivery as { smtpEnhancedStatusCode?: unknown } | undefined)?.smtpEnhancedStatusCode;
	return {
		recipient: recipient.trim().toLowerCase(),
		subject: typeof subject === "string" ? subject : "",
		why: type === `${PREFIX}complained` ? "They marked it as spam." : whyBack(typeof code === "string" ? code : ""),
	};
}

/** Note what came back with its email, and tell the administrators once for each address. */
export async function takeReturned(db: D1Database, bodies: unknown[], now: number): Promise<void> {
	const backs = bodies.map(readEvent).filter((one) => one !== null);
	if (backs.length === 0) return;
	await ready(db);
	for (const { recipient, subject, why } of backs)
		await db.batch([
			db
				.prepare(
					`UPDATE letters SET returned = CASE returned WHEN '' THEN ?1 ELSE returned || char(10) || ?1 END
					WHERE id = (
						SELECT id FROM letters WHERE status = 'sent' AND sent >= ?2 AND instr(', ' || lower(address) || ',', ', ' || ?3 || ',') > 0 AND (?4 = '' OR subject = ?4)
						ORDER BY sent DESC, id DESC LIMIT 1
					) AND instr(char(10) || returned, char(10) || ?3 || ': ') = 0`,
				)
				.bind(`${recipient}: ${why}`, now - LATEST, recipient, subject),
			alerting(
				db,
				{
					subject: "An email to a sponsor came back",
					text: `${why}\n\nIt is in the Outbox in the admin, with the address it went to. Cloudflare may send nothing more to that address, so ask the sponsor for another one and send it again from there.`,
				},
				now,
			),
		]);
}
