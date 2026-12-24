/** What an email to a sponsor is, and what can be chosen about them. letters.ts writes and sends them. Pure, and asks for no other file. */

export type Kind = "booked" | "declined" | "approve" | "pay" | "late" | "live" | "renew" | "report" | "invoice";
export const LETTERS: Record<Kind, string> = {
	booked: "Request accepted",
	declined: "Request declined",
	approve: "Ad to approve",
	pay: "Payment due",
	late: "Payment late",
	live: "Ad is live",
	renew: "Time to renew",
	report: "Results",
	invoice: "Invoice",
};

/** What a site can choose, and what an order can. */
export const SENDING: Record<string, string> = {
	"": "No emails",
	check: "Write them for me, and I send each one",
	auto: "Send them by themselves, half an hour after they are written",
};
export const REPORTS: Record<string, string> = {
	"": "No",
	weekly: "Every Monday, for the week before",
	monthly: "On the first of the month, for the month before",
	end: "Once, the day after it ends",
};

export interface Letter {
	id: number;
	kind: Kind;
	/** The order and the request it is about, or 0. */
	order_id: number;
	request_id: number;
	site_id: number;
	/** When it was written, or put in line again, in seconds. */
	at: number;
	address: string;
	subject: string;
	text: string;
	/** draft: the operator looks first. waiting: it goes at its next try. skipped: it isn't sent. */
	status: "draft" | "waiting" | "sent" | "failed" | "skipped";
	next: number;
	/** Why it couldn't be sent. */
	error: string;
	/** When it was sent, in seconds, or 0. */
	sent: number;
}

/** How often a late payment can be followed up on, and how long after it was due, in days. */
export const MOST_STEPS = 6;
export const LATEST_STEP = 180;

/** An email address on its own. */
export const EMAIL = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:.]+$/;
