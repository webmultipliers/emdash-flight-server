/** What the search of the whole admin finds, in words: records by their name, and what there is to do. Pure. */

import { PAGES } from "../places.ts";
import type { Finds } from "../load.ts";
import { STATUSES } from "../orders.ts";
import type { Place } from "../screens.ts";
import { ONE, type Records, type Table } from "../store.ts";
import { websOf } from "../sites.ts";
import { named, packageOn, when } from "./shared.ts";

/** One line of what was found, and where it leads. */
export interface Found {
	label: string;
	/** What it is, beside its name. */
	about: string;
	place: Place;
}

/** The records that were found, each with what tells it from others of its name. */
export function finding(all: Records, ids: Record<Finds, number[]>): Found[] {
	const name = named(all);
	const its = <T extends { id: number }>(view: Finds, list: T[], says: (one: T) => [string, string]): Found[] =>
		ids[view].flatMap((id) => {
			const one = list.find((each) => each.id === id);
			if (!one) return [];
			const [label, about] = says(one);
			return [{ label, about, place: { view, id } }];
		});
	const site = (id: number) => all.sites.find((one) => one.id === id)?.name ?? "";
	const facts = (...some: string[]) => some.filter(Boolean).join(", ").replaceAll("\u00a0", " ");
	return [
		...its("sponsors", all.sponsors, (one) => [one.name, facts("Sponsor", one.archived ? "archived" : "")]),
		...its("orders", all.orders, (one) => [
			name.order(one),
			facts("Order", one.name ? name.sponsor(one.sponsor_id) : "", (STATUSES[one.status] ?? one.status).toLowerCase(), when(one.starts, one.ends)),
		]),
		...its("flights", all.flights, (one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			return [
				`#${one.id} ${order ? name.sponsor(order.sponsor_id) : ""}`.trim(),
				facts("Flight", all.placements.find((each) => each.id === one.placement_id)?.name ?? "", when(one.starts, one.ends)),
			];
		}),
		...its("creatives", all.creatives, (one) => [`#${one.id} ${name.creative(one)}`, facts("Creative", name.sponsor(one.sponsor_id))]),
		...its("requests", all.requests, (one) => [`#${one.id} ${one.sponsored}`, facts("Request", one.package)]),
		...its("prospects", all.prospects, (one) => [one.name, "Prospect"]),
		...its("packages", all.packages, (one) => [one.name, facts("Package", packageOn(one, all))]),
		...its("placements", all.placements, (one) => [one.name, facts("Placement", site(one.site_id))]),
		...its("sites", websOf(all.sites), (one) => [one.name, "Site"]),
		...its("emails", all.emails, (one) => [one.name, "Email"]),
		...its("codes", all.codes, (one) => [one.code, facts("Discount code", site(one.site_id))]),
	];
}

/** What can be added from anywhere, the most common first. */
const ADDS: Table[] = ["orders", "sponsors", "creatives", "flights", "prospects", "packages", "placements", "codes", "sites", "emails"];

/** What there is to do and to open. Who asks gets only what their job includes. */
export const commands = (): Found[] => [
	...ADDS.map((view) => ({ label: `Add ${/^[aeiou]/.test(ONE[view]) ? "an" : "a"} ${ONE[view]}`, about: "Do", place: { view, id: "new" as const } })),
	...PAGES.map(({ view, label, group }) => ({ label, about: group ?? "Page", place: { view } })),
];
