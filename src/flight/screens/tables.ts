/** A list of each kind of record, as more than one screen shows them. */

import type { Block } from "@emdash-cms/blocks/server";

import { creativeProblems, FORMATS } from "../creative.ts";
import { KINDS, fromUnits, lapsed, owing, PAYMENTS, priceIn, STATUSES } from "../orders.ts";
import { parts } from "../pages.ts";
import { rates } from "../report.ts";
import { packageProblems } from "../requests.ts";
import { type Creative, LATELY, type Lately, type Order, type Package, type Placement, type Records } from "../store.ts";
import { money, named, NUMBERS, OPEN, open, pageNames, sells, type Stood, table, total, when, where } from "./shared.ts";

export function flightTable(flights: Stood[], all: Records, empty: string): Block {
	const name = named(all);
	return table(
		[
			OPEN,
			{ key: "sponsor", label: "Sponsor" },
			{ key: "placement", label: "Placement" },
			{ key: "state", label: "Now", format: "badge" },
			{ key: "tier", label: "Share of voice" },
			{ key: "where", label: "Pages" },
			{ key: "dates", label: "Dates" },
			...NUMBERS,
			{ key: "goal", label: "Goal" },
			{ key: "problems", label: "Problems" },
		],
		flights.map((one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			const placement = all.placements.find((each) => each.id === one.placement_id);
			return {
				open: open("flights", one.id, order ? name.sponsor(order.sponsor_id) : ""),
				sponsor: order ? name.sponsor(order.sponsor_id) : "",
				placement: placement ? name.placement(placement) : "",
				state: one.state,
				tier: sells(one),
				where: where(one, all),
				dates: when(one.starts, one.ends),
				served: one.served,
				seen: one.seen,
				clicks: one.clicks,
				goal: one.goal > 0 ? `${Math.floor((one.served / one.goal) * 100)}% of ${one.goal}` : "",
				problems: one.problems.join(" "),
			};
		}),
		empty,
	);
}

export function orderTable(orders: Order[], all: Records, day: string): Block {
	const name = named(all);
	return table(
		[
			OPEN,
			{ key: "order", label: "Order" },
			{ key: "sponsor", label: "Sponsor" },
			{ key: "status", label: "Status", format: "badge" },
			{ key: "kind", label: "Kind" },
			{ key: "amount", label: "Amount" },
			{ key: "payment", label: "Payment" },
			{ key: "dates", label: "Dates" },
			{ key: "flights", label: "Flights", format: "number" },
			...NUMBERS,
			{ key: "cpm", label: "Per 1,000 served" },
		],
		orders.map((one) => {
			const flights = all.flights.filter((flight) => flight.order_id === one.id);
			const come = rates(one, total(flights), day);
			return {
				open: open("orders", one.id, name.order(one)),
				order: name.order(one),
				sponsor: name.sponsor(one.sponsor_id),
				status: lapsed(one, day)
					? "Hold ended"
					: one.status === "draft" && one.held_until
						? `Held until ${one.held_until}`
						: (STATUSES[one.status] ?? one.status),
				kind: KINDS[one.kind] ?? one.kind,
				amount: money(one),
				payment: owing(one, day).state === PAYMENTS[""] ? "" : owing(one, day).state,
				dates: when(one.starts, one.ends),
				flights: flights.length,
				...total(flights),
				cpm: come?.served ? priceIn(come.served, one.currency) : "",
			};
		}),
		"No orders yet.",
	);
}

/** The orders that aren't paid yet, the late ones first, and what each currency adds up to. */
export function owedTable(all: Records, day: string): Block[] {
	const name = named(all);
	const owed = all.orders
		.map((one) => ({ one, ...owing(one, day) }))
		.filter((each) => each.owed > 0 && each.state !== PAYMENTS[""])
		.sort((a, b) => Number(b.late) - Number(a.late) || (a.one.due || "9").localeCompare(b.one.due || "9"));
	if (owed.length === 0) return [];
	const sums = new Map<string, number>();
	for (const { one, owed: units } of owed) sums.set(one.currency, (sums.get(one.currency) ?? 0) + units);
	return [
		{ type: "section", text: `Owed to you: ${[...sums].map(([currency, units]) => `${fromUnits(units, currency)} ${currency}`).join(", ")}` },
		table(
			[
				OPEN,
				{ key: "sponsor", label: "Sponsor" },
				{ key: "state", label: "Payment", format: "badge" },
				{ key: "owed", label: "Still owed" },
				{ key: "amount", label: "Of" },
				{ key: "due", label: "Due" },
			],
			owed.map(({ one, owed: units, state }) => ({
				open: open("orders", one.id, name.order(one)),
				sponsor: name.sponsor(one.sponsor_id),
				state,
				owed: `${fromUnits(units, one.currency)} ${one.currency}`,
				amount: money(one),
				due: one.due || "No date",
			})),
			"",
		),
	];
}

export function creativeTable(creatives: Creative[], all: Records): Block {
	const name = named(all);
	return table(
		[
			OPEN,
			{ key: "creative", label: "Creative" },
			{ key: "format", label: "Kind" },
			{ key: "sponsor", label: "Sponsor" },
			{ key: "link", label: "Link" },
			{ key: "flights", label: "Flights", format: "number" },
			...NUMBERS,
			{ key: "problems", label: "Problems" },
		],
		creatives.map((one) => {
			const flights = all.flights.filter((flight) => flight.creative_id === one.id);
			return {
				open: open("creatives", one.id, name.creative(one)),
				creative: name.creative(one),
				format: FORMATS[one.format] ?? one.format,
				sponsor: name.sponsor(one.sponsor_id),
				link: one.url,
				flights: flights.length,
				...total(flights),
				problems: creativeProblems(one).join(" "),
			};
		}),
		"No creatives yet.",
	);
}

export function placementTable(placements: Placement[], all: Records, did: Map<number, Lately>): Block {
	const recent = (one: Lately | undefined) =>
		one
			? `Asked for ${[`${one.requests.toLocaleString("en-US")} times`, `${one.served.toLocaleString("en-US")} served`, `${one.seen.toLocaleString("en-US")} seen`].join(", ")}`
			: "No history yet";
	const name = named(all);
	return table(
		[
			OPEN,
			{ key: "placement", label: "Placement" },
			{ key: "key", label: "Key" },
			{ key: "how", label: "Where it goes" },
			{ key: "takes", label: "Takes" },
			{ key: "state", label: "State", format: "badge" },
			{ key: "recent", label: `Last ${LATELY} days` },
			{ key: "flights", label: "Booked now or later", format: "number" },
		],
		placements.map((one) => {
			return {
				open: open("placements", one.id, one.name),
				placement: name.placement(one),
				key: one.key,
				how:
					one.selector === ""
						? "Marked by hand"
						: one.position.startsWith("paragraph:")
							? `After paragraph ${one.position.split(":")[1]} of ${one.selector}`
							: `Next to ${one.selector}`,
				takes: parts(one.formats)
					.map((format) =>
						format === "banner"
							? `Banner ${parts(one.sizes).join(", ")}`
							: format === "html"
								? `HTML ad ${parts(one.sizes).join(", ")}`.trim()
								: FORMATS[format],
					)
					.join(", "),
				state: one.enabled ? "On" : "Off",
				recent: recent(did.get(one.id)),
				flights: all.flights.filter((flight) => flight.placement_id === one.id).length,
			};
		}),
		"No placements yet.",
	);
}

export function packageTable(packages: Package[], all: Records): Block {
	return table(
		[
			OPEN,
			{ key: "name", label: "Package" },
			{ key: "site", label: "Site" },
			{ key: "state", label: "State", format: "badge" },
			{ key: "days", label: "Days", format: "number" },
			{ key: "amount", label: "Price" },
			{ key: "placements", label: "Placements" },
			{ key: "newsletter", label: "Newsletter" },
			{ key: "pages", label: "Pages" },
			{ key: "voice", label: "Share of voice" },
			{ key: "problems", label: "Problems" },
		],
		packages.map((one) => ({
			open: open("packages", one.id, one.name),
			name: one.name,
			site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
			state: one.enabled ? "On" : "Off",
			...(one.placements !== "" && { days: one.days }),
			amount: money(one) || "On request",
			placements: all.placements
				.filter((placement) => parts(one.placements).includes(String(placement.id)))
				.map((placement) => placement.name)
				.join(", "),
			newsletter: one.newsletter_id
				? `${one.issues === 1 ? "1 issue" : `${one.issues} issues`} of ${all.newsletters.find((each) => each.id === one.newsletter_id)?.name ?? "one that is gone"}`
				: "",
			pages:
				one.placements === ""
					? ""
					: one.pages === ""
						? "Every page"
						: `${one.choose ? "One of " : ""}${
								parts(one.pages).length > 3
									? `${parts(one.pages).length} pages`
									: parts(one.pages)
											.map((key) => pageNames(all).get(key) ?? key)
											.join(", ")
							}`,
			voice: one.placements === "" ? "" : `${one.voice > 0 ? `${one.voice}%` : "Splits the rest"}${one.whole ? ", the whole page" : ""}`,
			problems: packageProblems(one, all.placements, all.newsletters).join(" "),
		})),
		"No packages yet.",
	);
}
