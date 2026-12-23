/**
 * Newsletters: which issues have a spot left, which ones a booking gets, and
 * planning a row of issues at once.
 *
 * A newsletter is sold by the issue, not by a share of the traffic, so nothing
 * here goes through engine.ts. A draft holds its spots as it holds its days,
 * until its hold ends. Like availability.ts this only warns: an issue can be
 * given more sponsors than it has spots, and its screen says so.
 */

import { compete } from "./engine.ts";
import { lapsed } from "./orders.ts";
import { parts } from "./pages.ts";
import type { Actor, Issue, Newsletter, Package, Records } from "./store.ts";
import { ready } from "./schema.ts";
import { Problem } from "./store.ts";
import { addDays, isDay, written } from "./time.ts";

/** Someone in an issue, with what says whether they keep their spot. */
export interface Taker {
	issue_id: number;
	status: string;
	held_until: string;
}

/** What became of an issue's spots. */
export interface Filled {
	sold: number;
	/** Promised by drafts. */
	held: number;
	open: number;
	/** How many sponsors it has more than spots. */
	over: number;
}

/** Everyone in the issues there are. */
export function takers(all: Records): Taker[] {
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	return all.mentions.flatMap(({ issue_id, order_id }) => {
		const order = orders.get(order_id);
		return order ? [{ issue_id, status: order.status, held_until: order.held_until }] : [];
	});
}

export function filled(issue: Issue, some: Taker[], today: string): Filled {
	const its = some.filter((one) => one.issue_id === issue.id && one.status !== "cancelled" && !lapsed(one, today));
	const held = its.filter((one) => one.status === "draft").length;
	const sold = its.length - held;
	return { sold, held, open: Math.max(0, issue.spots - its.length), over: Math.max(0, its.length - issue.spots) };
}

/** The issues that can still be sold, the next one first. Today's may have been sent already. */
export function openIssues(newsletters: Newsletter[], issues: Issue[], some: Taker[], today: string): Issue[] {
	const on = new Set(newsletters.filter((one) => one.enabled).map((one) => one.id));
	return issues.filter((one) => on.has(one.newsletter_id) && one.day > today && filled(one, some, today).open > 0).sort((a, b) => a.day.localeCompare(b.day));
}

/** The issues a package gets when it starts on a day: the next ones with a free spot. Fewer than it sells means it can't start then. */
export const issuesFrom = (one: Pick<Package, "newsletter_id" | "issues">, starts: string, open: Issue[]): Issue[] =>
	open.filter((issue) => issue.newsletter_id === one.newsletter_id && issue.day >= starts).slice(0, one.issues);

/** The last day a package can start and still get all of its issues. Empty when it never can, and null when it has none. */
export function lastStart(one: Pick<Package, "newsletter_id" | "issues">, open: Issue[]): string | null {
	if (one.newsletter_id === 0) return null;
	return open.filter((issue) => issue.newsletter_id === one.newsletter_id).at(-one.issues)?.day ?? "";
}

/** Some issues, as a sponsor reads them. */
export function sayIssues(issues: Issue[], newsletters: Newsletter[]): string {
	return [...new Set(issues.map((one) => one.newsletter_id))]
		.map((id) => {
			const its = issues.filter((one) => one.newsletter_id === id).sort((a, b) => a.day.localeCompare(b.day));
			return `${newsletters.find((one) => one.id === id)?.name ?? "A newsletter"}: ${its.map((one) => written(one.day)).join("; ")}`;
		})
		.join(". ");
}

/** What is wrong with an issue, for the operator. */
export function issueProblems(issue: Issue, all: Records, today: string): string[] {
	const { over } = filled(issue, takers(all), today);
	const holding = all.orders.filter((one) => one.status !== "cancelled" && !lapsed(one, today));
	const owners = [
		...new Set(all.mentions.filter((one) => one.issue_id === issue.id).flatMap((one) => holding.find((order) => order.id === one.order_id)?.sponsor_id ?? [])),
	].flatMap((id) => all.sponsors.find((one) => one.id === id) ?? []);
	const rivals = owners.flatMap((one, at) =>
		owners
			.slice(at + 1)
			.filter((other) =>
				compete({ sponsor: one.id, categories: parts(one.categories), whole: false }, { sponsor: other.id, categories: parts(other.categories), whole: false }),
			)
			.map((other) => `${one.name} and ${other.name} compete.`),
	);
	return [...(over > 0 ? [`It has ${over === 1 ? "one sponsor" : `${over} sponsors`} more than spots.`] : []), ...rivals];
}

/** How often a newsletter goes out, for planning its issues. */
export const EVERY: Record<string, string> = {
	week: "Every week",
	fortnight: "Every two weeks",
	month: "Every month",
	weekday: "Every weekday",
	day: "Every day",
};
export const MOST_ISSUES = 60;

/** The days of some issues in a row. A month without that day has it on its last one. */
export function plannedDays(starts: string, every: string, many: number): string[] {
	if (every === "month") {
		const [year, month, day] = starts.split("-").map(Number);
		return Array.from({ length: many }, (_, at) => {
			const last = new Date(Date.UTC(year, month + at, 0)).getUTCDate();
			return new Date(Date.UTC(year, month - 1 + at, Math.min(day, last))).toISOString().slice(0, 10);
		});
	}
	const step = { week: 7, fortnight: 14 }[every] ?? 1;
	const days: string[] = [];
	for (let next = starts; days.length < many; next = addDays(next, step)) {
		const weekday = new Date(`${next}T00:00:00Z`).getUTCDay();
		if (every !== "weekday" || (weekday !== 0 && weekday !== 6)) days.push(next);
	}
	return days;
}

/** Plan a row of issues at once. A day that has one already keeps it. Returns how many were added. */
export async function planIssues(
	db: D1Database,
	id: number,
	{ starts, every, many }: { starts: string; every: string; many: number },
	actor: Actor,
	now: number,
): Promise<number> {
	await ready(db);
	if (!isDay(starts)) throw new Problem("Choose the day of the first issue.");
	if (!Object.hasOwn(EVERY, every)) throw new Problem("Choose how often it goes out.");
	if (!Number.isInteger(many) || many < 1 || many > MOST_ISSUES) throw new Problem(`Plan from 1 to ${MOST_ISSUES} issues at a time.`);
	const days = plannedDays(starts, every, many);
	const [found, had] = await db.batch([
		db.prepare("SELECT spots FROM newsletters WHERE id = ?").bind(id),
		db.prepare("SELECT day FROM issues WHERE newsletter_id = ? AND day >= ?").bind(id, starts),
	]);
	const newsletter = (found.results as { spots: number }[])[0];
	if (!newsletter) throw new Problem("That newsletter is gone.");
	const taken = new Set((had.results as { day: string }[]).map((one) => one.day));
	const added = days.filter((day) => !taken.has(day));
	if (added.length === 0) return 0;
	await db.batch([
		// Checked as it is written, so pressing twice adds them once.
		...added.map((day) =>
			db
				.prepare(
					"INSERT INTO issues (newsletter_id, day, spots) SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM issues WHERE newsletter_id = ?1 AND day = ?2)",
				)
				.bind(id, day, newsletter.spots),
		),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'newsletter', ?, ?)")
			.bind(now, actor.name, actor.via, id, `${added.length === 1 ? "1 issue" : `${added.length} issues`} planned, from ${added[0]} to ${added.at(-1)}`),
	]);
	return added.length;
}
