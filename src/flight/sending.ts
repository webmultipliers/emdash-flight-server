/** What an email to a sponsor is, and what can be chosen about them. letters.ts writes and sends them. Pure, and asks for no other file. */

export type Kind = "booked" | "declined" | "approve" | "talk" | "change" | "pay" | "late" | "ad" | "live" | "renew" | "report" | "invoice";
export const LETTERS: Record<Kind, string> = {
	booked: "Request accepted",
	declined: "Request declined",
	approve: "Ad to approve",
	talk: "News about the ad",
	change: "Answer about a change",
	pay: "Payment due",
	late: "Payment late",
	ad: "Ad still needs something",
	live: "Ad is live",
	renew: "Time to renew",
	report: "Results",
	invoice: "Invoice",
};

/** The emails whose words can be a template. The others are about numbers that are never the same twice. */
export const WORDED: Kind[] = ["booked", "declined", "approve", "talk", "change", "ad", "live", "renew"];
/** What stands in a template for what is different in each email. */
const BLANK = /\{(link|sponsor|website|days|last day)\}/;
export const blankIn = (text: string): string | null => BLANK.exec(text)?.[0] ?? null;

/** What someone at a sponsor can look after. It is written behind their address in brackets, such as [billing, ads]. */
export type Role = "billing" | "ads" | "results";
export const ROLES: Record<Role, string> = { billing: "payments and invoices", ads: "the ad and its deadlines", results: "results" };

/** Who each email is for. What isn't here is for whoever has no role. A request's answer goes to whoever sent it. */
export const FOR: Partial<Record<Kind, Role>> = {
	pay: "billing",
	late: "billing",
	invoice: "billing",
	approve: "ads",
	ad: "ads",
	talk: "ads",
	live: "ads",
	report: "results",
};

/** The most people one email goes to. */
export const MOST_PEOPLE = 5;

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
	/** Who it goes to, with commas between when they are several. */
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
	/** Who it came back from later and why, one to a line. */
	returned: string;
}

declare const __FLIGHT_QUEUE__: boolean | undefined;
/** Whether this server was built with the queue that says which emails came back (docs/emails.md). */
export const HEARS_BACK: boolean = typeof __FLIGHT_QUEUE__ === "boolean" && __FLIGHT_QUEUE__;

/** How often a late payment can be followed up on, and how long after it was due, in days. */
export const MOST_STEPS = 6;
export const LATEST_STEP = 180;

/** An email address on its own. */
export const EMAIL = /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:.]+$/;

/** The addresses in a field, or null when something in it isn't one, or there are too many. */
export function addressesIn(text: string): string[] | null {
	const list = [...new Set(text.split(",").map((one) => one.trim()))].filter(Boolean);
	return list.length > 0 && list.length <= MOST_PEOPLE && list.every((one) => EMAIL.test(one)) ? list : null;
}

/**
 * Who at a sponsor gets an email of some kind.
 *
 * Until someone has a role it is the first contact alone, as it always was.
 * From then on it goes to those who look after it and those without a role,
 * and to everyone where that is nobody: an email to the wrong person is read,
 * and one to nobody isn't.
 */
export function recipients(contacts: { email: string; roles: Role[] }[], kind: Kind): string[] {
	const people = contacts.filter((one) => EMAIL.test(one.email));
	if (!people.some((one) => one.roles.length > 0)) return people.slice(0, 1).map((one) => one.email);
	const role = FOR[kind];
	const its = people.filter((one) => one.roles.length === 0 || (role !== undefined && one.roles.includes(role)));
	return [...new Set((its.length > 0 ? its : people).map((one) => one.email))].slice(0, MOST_PEOPLE);
}
