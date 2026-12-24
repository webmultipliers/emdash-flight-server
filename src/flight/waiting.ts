/**
 * The waiting list: sponsors who wanted days that were taken. When those days
 * come free, the operator gets one task, to offer them to the one who asked
 * first. Nothing is booked, held or sent to a sponsor by itself.
 */

import { alerting } from "./alerts.ts";
import type { Span } from "./availability.ts";
import { parts } from "./pages.ts";
import { AHEAD, clean, DAILY, FORGET, isEmail, LONGEST, pagesOf } from "./requests.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import type { Site } from "./sites.ts";
import { type Actor, type Package, Problem, type Waiting } from "./store.ts";
import { addDays, isDay, span } from "./time.ts";

/** The most that wait for one site. */
export const LISTED = 500;
/** How long the next one waits after the days were offered to someone, in seconds. */
const TURN = 3 * 86400;

/** What someone types to join: what they want is a package's number, and its page where they pick one. */
export type Wish = Record<"wanted" | "from" | "address", string>;

const day = (time: number): string => new Date(time * 1000).toISOString().slice(0, 10);

/** A package for issues alone has no days of its own: it takes the next ones, so it can wait longer. */
const issuesOnly = (one: Package): boolean => one.placements === "";

/** The first day it could still start, or null when that is over. */
function startOf(one: Waiting, wanted: Package, today: string): string | null {
	const next = addDays(today, 1);
	if (one.starts >= next) return one.starts;
	return issuesOnly(wanted) && addDays(one.starts, FORGET) >= next ? next : null;
}

const isIn = (first: string, open: Span[]): boolean => open.some((each) => each.starts <= first && first <= each.ends);

/** Whether some page of a package has days that can't be chosen, so that there is something to wait for. */
export const isTaken = (one: Package, open: Span[], today: string): boolean =>
	open.length === 0 || (!issuesOnly(one) && !(open.length === 1 && open[0].starts === addDays(today, 1) && open[0].ends === addDays(today, AHEAD)));

/** Whether two can't both have what they wait for. Those for other pages, places or days can. */
function compete(a: Waiting, b: Waiting, sold: Map<number, Package>): boolean {
	const [one, other] = [sold.get(a.package_id), sold.get(b.package_id)];
	if (!one || !other) return false;
	const pages = [pagesOf(one, a.page), pagesOf(other, b.page)];
	const apart = pages.every((some) => some.length > 0) && !pages[0].some((page) => pages[1].includes(page));
	const beside = !apart && parts(one.placements).some((id) => parts(other.placements).includes(id)) && a.starts <= b.ends && b.starts <= a.ends;
	return beside || (one.newsletter_id > 0 && one.newsletter_id === other.newsletter_id);
}

/** Whose turn it is: the ones whose days are free now, the first who asked before anyone else who wants the same. Who has a turn keeps it. */
export function turns(all: Waiting[], sold: Package[], open: (one: Package, pages: string[]) => Span[], today: string, now: number): Set<number> {
	const packages = new Map(sold.map((one) => [one.id, one]));
	// Someone the days were just offered to gets a while to answer.
	const first = all.filter((one) => one.offered > now - TURN);
	const its = new Set<number>();
	for (const one of all.filter((each) => each.offered === 0).sort((a, b) => Number(b.freed > 0) - Number(a.freed > 0) || a.id - b.id)) {
		const wanted = packages.get(one.package_id);
		const starts = wanted && startOf(one, wanted, today);
		if (!wanted || !starts || !isIn(starts, open(wanted, pagesOf(wanted, one.page))) || first.some((each) => compete(one, each, packages))) continue;
		its.add(one.id);
		first.push(one);
	}
	return its;
}

/** Where someone stands, for the operator. */
export function placeInLine(one: Waiting, all: { packages: Package[] }, today: string): "Offered" | "Over" | "Free now" | "On the list" {
	if (one.offered > 0) return "Offered";
	const wanted = all.packages.find((each) => each.id === one.package_id);
	if (!wanted || !startOf(one, wanted, today)) return "Over";
	return one.freed > 0 ? "Free now" : "On the list";
}

/** The ones to offer their days to now. */
export const toOffer = (all: { waiting: Waiting[]; packages: Package[] }, today: string): Waiting[] =>
	all.waiting.filter((one) => placeInLine(one, all, today) === "Free now");

/** Read the form for the list, and say what is wrong with each answer. */
export function readWish(
	sent: URLSearchParams,
	sold: Package[],
	open: (one: Package, pages: string[]) => Span[],
	today: string,
): { wish: Wish; problems: Partial<Wish>; wanted?: Package; page: string } {
	const wish = { wanted: sent.get("wanted") ?? "", from: clean(sent.get("from") ?? ""), address: clean(sent.get("address") ?? "") };
	const problems: Partial<Wish> = {};
	const at = wish.wanted.indexOf(" ");
	const [id, page] = at < 0 ? [wish.wanted, ""] : [wish.wanted.slice(0, at), wish.wanted.slice(at + 1)];
	const wanted = sold.find((one) => String(one.id) === id && (one.choose ? parts(one.pages).includes(page) : page === ""));
	if (!wanted) problems.wanted = "Choose what you want.";
	if (!isDay(wish.from) || wish.from <= today || wish.from > addDays(today, AHEAD)) problems.from = "Choose a day from tomorrow to a year from now.";
	else if (wanted && isIn(wish.from, open(wanted, pagesOf(wanted, page)))) problems.from = "It is free from that day. Ask for it with the form above.";
	if (!isEmail(wish.address) || wish.address.length > LONGEST.email) problems.address = "Use an email address such as name@example.com.";
	return { wish, problems, wanted, page };
}

/** Put someone on the list. False when this sender or this site has too many. Who is on it already stays once, and hears the same. */
export async function join(db: D1Database, site: Site, wanted: Package, page: string, { from, address }: Wish, sender: string, now: number): Promise<boolean> {
	await ready(db);
	const ends = issuesOnly(wanted) ? from : addDays(from, wanted.days - 1);
	const [, kept] = await db.batch([
		db
			.prepare(`INSERT INTO request_senders (day, sender, sent) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET sent = sent + 1 WHERE sent < ${DAILY}`)
			.bind(day(now), sender),
		db
			.prepare(
				`INSERT INTO waitlist (site_id, package_id, page, starts, ends, email, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
				WHERE changes() > 0 AND (SELECT COUNT(*) FROM waitlist WHERE site_id = ?1) < ${LISTED} ON CONFLICT DO NOTHING`,
			)
			.bind(site.id, wanted.id, page, from, ends, address, now),
	]);
	if (kept.meta.changes > 0) return true;
	return (
		(await db
			.prepare("SELECT 1 FROM waitlist WHERE package_id = ? AND page = ? AND starts = ? AND lower(email) = lower(?) AND offered = 0")
			.bind(wanted.id, page, from, address)
			.first()) !== null
	);
}

/** Note whose turn it is on one site, with one email for each new one. Days that were taken again are nobody's turn. */
export async function lookAgain(
	db: D1Database,
	{ site, sold, open, today }: { site: Site; sold: Package[]; open: (one: Package, pages: string[]) => Span[]; today: string },
	now: number,
): Promise<void> {
	const { results: all } = await db.prepare("SELECT * FROM waitlist WHERE site_id = ? ORDER BY id").bind(site.id).all<Waiting>();
	const its = turns(all, sold, open, today, now);
	const steps = all.flatMap((one) => {
		if (one.offered > 0 || its.has(one.id) === one.freed > 0) return [];
		if (!its.has(one.id)) return [db.prepare("UPDATE waitlist SET freed = 0 WHERE id = ?").bind(one.id)];
		const wanted = sold.find((each) => each.id === one.package_id) as Package;
		const days = issuesOnly(wanted) ? `the next issues from ${span(one.starts, "").replace("from ", "")} on` : span(one.starts, one.ends);
		return [
			db.prepare("UPDATE waitlist SET freed = ? WHERE id = ? AND freed = 0 AND offered = 0").bind(now, one.id),
			alerting(
				db,
				{
					subject: `Someone waits for days that are free now on ${site.name}`,
					text: `They wanted “${wanted.name}” for ${days}, and it was taken. Now it is free. Write to them and offer it: Requests has their address, under Waiting list.\n\nNobody holds the days for them, and nothing was sent to them.`,
				},
				now,
			),
		];
	});
	if (steps.length > 0) await db.batch(steps);
}

/** The sites with someone who still waits. */
export async function sitesWaiting(db: D1Database, now: number): Promise<string[]> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT key FROM sites WHERE enabled = 1 AND id IN (SELECT site_id FROM waitlist WHERE offered = 0 AND starts >= ?)")
		.bind(addDays(day(now), -FORGET - 1))
		.all<{ key: string }>();
	return results.map((one) => one.key);
}

/** Delete who is over, as declined requests are: that long after their days were offered, or their first day passed. */
export const forgetWaiting = (db: D1Database, now: number): Promise<D1Result> =>
	db
		.prepare("DELETE FROM waitlist WHERE (offered > 0 AND offered < ?1) OR starts < ?2")
		.bind(now - FORGET * 86400, addDays(day(now), -FORGET))
		.run();

const mine = ({ sites }: Actor): string => (sites ? ` AND site_id IN ${listOf(sites)}` : "");
const GONE = "That is gone, or belongs to a site you don’t work on.";
const logged = (db: D1Database, id: number, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'waiting', ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, id, what);

/** Note that the operator offered someone their days. Then the next one gets a turn, if they are still free after a while. */
export async function offered(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const [done] = await db.batch([
		db.prepare(`UPDATE waitlist SET offered = ? WHERE id = ? AND offered = 0${mine(actor)}`).bind(now, id),
		logged(db, id, "Days offered", actor, now),
	]);
	if (done.meta.changes === 0) throw new Problem(GONE);
}

/** Take some off the list, with what they typed. */
export async function unlist(db: D1Database, ids: number[], actor: Actor, now: number): Promise<number> {
	await ready(db);
	if (ids.length === 0) throw new Problem("Choose who to remove.");
	const results = await db.batch(
		ids.flatMap((id) => [db.prepare(`DELETE FROM waitlist WHERE id = ?${mine(actor)}`).bind(id), logged(db, id, "Removed from the waiting list", actor, now)]),
	);
	const many = results.filter((one, at) => at % 2 === 0 && one.meta.changes > 0).length;
	if (many === 0) throw new Problem(GONE);
	return many;
}
