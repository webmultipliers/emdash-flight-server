/**
 * Political ads. The label of one says so, names who is behind it and links to
 * a public notice (notice.ts). What the notice has to hold is what Articles 11
 * and 12 of Regulation (EU) 2024/900 ask for: some of it an order knows, and the
 * operator types the rest. One with a gap doesn't run. This says nothing about
 * whether an ad is political, or allowed: that is the operator's to know. Pure.
 */

import { isWebAddress } from "./limits.ts";
import { asWords, t } from "./words.ts";

/** What the operator types, by the name it is kept under. */
export const NOTICE = {
	sponsor: "The sponsor’s full name",
	email: "The sponsor’s email address",
	address: "Where the sponsor is established",
	controller: "Who controls the sponsor",
	payer: "Who pays",
	money: "Whether the money is public or private",
	origin: "Where the money is from",
	method: "How the amount was worked out",
	campaign: "What was paid for the whole campaign",
	about: "What it is about",
	voting: "The official page on how to vote",
	stopped: "Whether it was stopped before",
	report: "Where to report a problem with it",
} as const;
export type NoticeField = keyof typeof NOTICE;
export type Notice = Record<NoticeField, string>;

/** The ones without which the notice has a gap. The sponsor's name is on their record, and the others are said only where there is something to say. */
const NEEDED: NoticeField[] = ["email", "address", "money", "origin", "method", "about", "report"];

export const MONEY: Record<string, string> = asWords({ private: "Private", public: "Public", both: "Public and private" });
export const ORIGINS: Record<string, string> = asWords({ inside: "Inside the EU", outside: "Outside the EU", both: "Inside and outside the EU" });
/** The answer when an ad is about no vote or law. */
export const ABOUT_NONE = "None";

const LONGEST = { sponsor: 100, controller: 200, payer: 200, about: 150 } as Partial<Record<NoticeField, number>>;
const LONG = 500;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

/** A notice as it is kept, one field on a line. */
export function noticeOf(kept: string): Notice {
	const its = Object.fromEntries(Object.keys(NOTICE).map((name) => [name, ""])) as Notice;
	for (const line of kept.split("\n")) {
		const at = line.indexOf(":");
		const name = line.slice(0, at);
		if (Object.hasOwn(its, name)) its[name as NoticeField] = line.slice(at + 1).trim();
	}
	return its;
}

export const writeNotice = (its: Partial<Record<string, unknown>>): string =>
	Object.keys(NOTICE)
		.map((name) => [
			name,
			String(its[name] ?? "")
				.replace(/\s+/g, " ")
				.trim(),
		])
		.filter(([, value]) => value !== "")
		.map(([name, value]) => `${name}: ${value}`)
		.join("\n");

/** A notice as it was typed, or what is wrong with it. A gap isn't wrong: it is told on the order. */
export function readNotice(typed: string): { notice: string } | string {
	for (const line of typed.split(/\r?\n/).map((one) => one.trim())) {
		const name = line.slice(0, Math.max(0, line.indexOf(":")));
		if (line !== "" && !Object.hasOwn(NOTICE, name))
			return `“${line.slice(0, 60)}” can’t be read. Each line starts with one of: ${Object.keys(NOTICE).join(", ")}.`;
	}
	const its = noticeOf(typed.replace(/\r/g, ""));
	for (const name of Object.keys(its) as NoticeField[]) {
		const most = LONGEST[name] ?? LONG;
		if ([...its[name]].length > most) return `${NOTICE[name]} can have ${most} characters.`;
	}
	if (its.money && !Object.hasOwn(MONEY, its.money)) return "Choose whether the money is public or private.";
	if (its.origin && !Object.hasOwn(ORIGINS, its.origin)) return "Choose where the money is from.";
	if (its.email && !EMAIL.test(its.email)) return "Write the sponsor’s email address in full, such as office@example.org.";
	if (its.report && !EMAIL.test(its.report)) return "Problems are reported to an email address, such as ads@example.com.";
	if (its.voting && !isWebAddress(its.voting)) return "Write the official page as a full address, such as https://example.org/vote.";
	return { notice: writeNotice(its) };
}

/** What of an order its notice and its label are made of. */
export interface Marked {
	political: number;
	notice: string;
	kind: string;
	amount: number | null;
	trade_value: number | null;
}

/** What the notice of a political order still lacks. */
export function gapsIn(order: Marked): string[] {
	if (!order.political) return [];
	const its = noticeOf(order.notice);
	return [
		...NEEDED.filter((name) => its[name] === "").map((name) => NOTICE[name]),
		...(order.kind === "paid" && order.amount === null ? ["What was paid for it: the order has no price"] : []),
		...(order.kind === "comp" && order.amount === null && order.trade_value === null ? ["What it is worth: the order says nothing about that"] : []),
	];
}

/** The same as a problem of its flights, which don't run until it is put right. */
export function noticeProblems(order: Marked): string[] {
	const gaps = gapsIn(order);
	return gaps.length > 0 ? [`It is a political ad, and its notice lacks: ${gaps.map(lower).join("; ")}. Fill it in on its order, under Notice.`] : [];
}
export const lower = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);

/** Whether a flight is for readers in some places only, which their IP address says. */
export const isAimed = (flight: { countries: string; regions: string; cities: string; clock: string }): boolean =>
	[flight.countries, flight.regions, flight.cities, flight.clock].some((one) => one !== "");

/** What a website is told besides the ad: the words of its label, who is behind it, and the notice's key. */
export interface NoticeLabel {
	words: string;
	notice: { by: string; link: string; key: string };
}

export function labelOf(order: { notice: string; notice_key: string }, sponsor: string, aimed: boolean): NoticeLabel {
	const its = noticeOf(order.notice);
	const by = [
		t`Sponsored by ${its.sponsor || sponsor}${its.controller ? t`, controlled by ${its.controller}` : ""}.`,
		...(its.payer ? [t`Paid for by ${its.payer}.`] : []),
		...(its.about && !isNone(its.about) ? [t`About: ${its.about}.`] : []),
		...(aimed ? [t`Shown by where readers are.`] : []),
	].join(" ");
	return { words: t`Political advertisement`, notice: { by: by.replaceAll("..", "."), link: t`Transparency notice`, key: order.notice_key } };
}
export const isNone = (about: string): boolean => about.toLowerCase().replace(/\.$/, "") === ABOUT_NONE.toLowerCase();

/** How long a notice is kept after its order's last day, in years. The regulation asks for seven. */
export const KEPT_YEARS = 7;
