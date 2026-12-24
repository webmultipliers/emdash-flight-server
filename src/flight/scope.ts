/**
 * What belongs to a site, in SQL, for people who work on some sites only.
 * A placement or a request says its site. An order, a sponsor and a creative
 * don't: they belong to the sites they are used on, or to the one they were
 * made for until then. Pure.
 */

import { ADS_OF } from "./ads.ts";
import type { Listed } from "./load.ts";

/** The records that can be used on more than one site. */
export type Shared = "sponsors" | "creatives" | "orders";
export const isShared = (table: string): table is Shared => ["sponsors", "creatives", "orders"].includes(table);

/** Some sites as a list in SQL. Only whole numbers get in. */
export const listOf = (sites: number[]): string => `(${sites.filter(Number.isSafeInteger).join(", ")})`;

/** Every kind that belongs to some sites, one after the other, because D1 allows a statement a hundred nested steps and no more. */
const ours = (
	list: string,
): string => `WITH our_flights AS (SELECT id, order_id FROM flights WHERE placement_id IN (SELECT id FROM placements WHERE site_id IN ${list})),
	our_issues AS (SELECT id FROM issues WHERE newsletter_id IN (SELECT id FROM newsletters WHERE site_id IN ${list})),
	our_mentions AS (SELECT id, order_id, creative_id FROM mentions WHERE CASE kind WHEN 'issue' THEN issue_id IN (SELECT id FROM our_issues) ELSE site_id IN ${list} END),
	our_orders AS (SELECT id, sponsor_id FROM orders WHERE made_for IN ${list} OR id IN (SELECT order_id FROM our_flights) OR id IN (SELECT order_id FROM our_mentions)),
	our_sponsors AS (SELECT id FROM sponsors WHERE made_for IN ${list} OR id IN (SELECT sponsor_id FROM our_orders))`;

/** The IDs of everything of a kind that has to do with these sites. */
export function within(table: Listed, sites: number[]): string {
	const list = listOf(sites);
	switch (table) {
		case "sites":
			return `SELECT id FROM sites WHERE id IN ${list}`;
		case "placements":
		case "packages":
		case "codes":
		case "prospects":
		case "newsletters":
		case "letters":
			return `SELECT id FROM ${table} WHERE site_id IN ${list}`;
		case "requests":
			return `SELECT id FROM sponsor_requests WHERE site_id IN ${list}`;
		case "creatives":
			// An ad of theirs that nothing uses says nothing about another site.
			return `${ours(list)} SELECT id FROM creatives WHERE made_for IN ${list} OR id IN (${ADS_OF("f.id IN (SELECT id FROM our_flights)")}) OR id IN (SELECT creative_id FROM our_mentions)
				OR (made_for = 0 AND sponsor_id IN (SELECT id FROM our_sponsors) AND id NOT IN (${ADS_OF("1 = 1")}) AND id NOT IN (SELECT creative_id FROM mentions))`;
		default:
			return `${ours(list)} SELECT id FROM our_${table}`;
	}
}

/** The IDs of what is also used outside these sites, so that a change to it would reach there. */
export function beyond(table: Shared, sites: number[]): string {
	const list = listOf(sites);
	const elsewhere = `made_for <> 0 AND made_for NOT IN ${list}`;
	const others = `${ours(list)},
	other_flights AS (SELECT id, order_id FROM flights WHERE id NOT IN (SELECT id FROM our_flights)),
	other_mentions AS (SELECT order_id, creative_id FROM mentions WHERE id NOT IN (SELECT id FROM our_mentions)),
	other_orders AS (SELECT id, sponsor_id FROM orders WHERE ${elsewhere} OR id IN (SELECT order_id FROM other_flights) OR id IN (SELECT order_id FROM other_mentions))`;
	switch (table) {
		case "orders":
			return `${others} SELECT id FROM other_orders`;
		case "sponsors":
			return `${others} SELECT id FROM sponsors WHERE ${elsewhere} OR id IN (SELECT sponsor_id FROM other_orders) OR id IN (SELECT sponsor_id FROM orders WHERE id NOT IN (SELECT id FROM our_orders))`;
		case "creatives":
			return `${others} SELECT id FROM creatives WHERE ${elsewhere} OR id IN (${ADS_OF("f.id IN (SELECT id FROM other_flights)")}) OR id IN (SELECT creative_id FROM other_mentions)`;
	}
}

/** In SQL: the site an order is on, by its first flight, or its first mention. */
export const FOR_SITE = (column: string) => `(SELECT ${column} FROM sites WHERE id = COALESCE(
	(SELECT p.site_id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE f.order_id = o.id ORDER BY f.id LIMIT 1),
	(SELECT COALESCE(n.site_id, m.site_id) FROM mentions m LEFT JOIN issues i ON i.id = m.issue_id LEFT JOIN newsletters n ON n.id = i.newsletter_id WHERE m.order_id = o.id ORDER BY m.id LIMIT 1)
))`;
