/** A list of each kind of record, as more than one screen shows them. */

import type { Block } from "@emdash-cms/blocks/server";

import { creativeProblems, FORMATS } from "../creative.ts";
import { KINDS, lapsed, owing, PAYMENTS, priceIn, STATUSES } from "../orders.ts";
import { parts } from "../pages.ts";
import { rates } from "../report.ts";
import { packageProblems } from "../requests.ts";
import { type Creative, LATELY, type Lately, type Order, type Package, type Placement, type Records } from "../store.ts";
import { brief } from "../time.ts";
import { counts, lines, money, named, NUMBERS, open, opens, pageNames, sells, stats, type Stood, table, timing, total, where } from "./shared.ts";

/** Eight columns at most: what belongs together is one cell, and what is usual, such as every page, isn't said. */
export function flightTable(flights: Stood[], all: Records, empty: string, day: string, placed = true): Block {
	const name = named(all);
	const order = (one: Order) => {
		const its = one.name.replace(`${name.sponsor(one.sponsor_id)}, `, "");
		return `Order #${one.id}${its ? `, ${its}` : ""}`;
	};
	return table(
		[
			opens("Flight"),
			{ key: "state", label: "Status", format: "badge" },
			{ key: "where", label: placed ? "Where" : "Pages" },
			{ key: "dates", label: "Dates" },
			{ key: "tier", label: "Share" },
			...NUMBERS,
		],
		flights.map((one) => {
			const its = all.orders.find((each) => each.id === one.order_id);
			const placement = all.placements.find((each) => each.id === one.placement_id);
			const site = all.sites.length > 1 ? all.sites.find((each) => each.id === placement?.site_id)?.name : "";
			const only = where(one, all).replace(/^Every page(, )?/, "");
			return {
				open: open("flights", one.id, its ? name.sponsor(its.sponsor_id) : "", its && order(its)),
				state: lines(one.state, one.problems.join(" ")),
				where: placed ? lines(placement?.name, site, only && only[0].toUpperCase() + only.slice(1)) : where(one, all),
				dates: timing(one.starts, one.ends, day),
				tier: sells(one),
				...counts(one, one.goal > 0 ? `${Math.floor((one.served / one.goal) * 100)}% of ${one.goal.toLocaleString("en-US")}` : ""),
			};
		}),
		empty,
	);
}

export function orderTable(orders: Order[], all: Records, day: string): Block {
	const name = named(all);
	return table(
		[
			opens("Order"),
			{ key: "status", label: "Status", format: "badge" },
			{ key: "amount", label: "Price", format: "number" },
			{ key: "dates", label: "Dates" },
			{ key: "flights", label: "Flights", format: "number" },
			...NUMBERS,
		],
		orders.map((one) => {
			const flights = all.flights.filter((flight) => flight.order_id === one.id);
			const sums = total(flights);
			const come = rates(one, sums, day);
			const { state } = owing(one, day);
			return {
				open: open("orders", one.id, name.order(one), ordered(one, all)),
				status:
					one.status === "draft" && one.held_until
						? lapsed(one, day)
							? lines("Hold ended", brief(one.held_until))
							: lines("Held", `Until ${brief(one.held_until)}`)
						: (STATUSES[one.status] ?? one.status),
				amount: one.kind === "paid" ? lines(money(one), state === PAYMENTS[""] ? "" : state) : (KINDS[one.kind] ?? one.kind),
				dates: timing(one.starts, one.ends, day),
				flights: flights.length,
				...counts(sums, come?.served ? `${priceIn(come.served, one.currency)} per 1,000` : ""),
			};
		}),
		"No orders yet.",
	);
}

/** Whose an order is, when its name doesn't say so. */
function ordered(one: Order, all: Records): string {
	const sponsor = named(all).sponsor(one.sponsor_id);
	return one.name === "" || one.name.includes(sponsor) ? "" : sponsor;
}

/** The orders that aren't paid yet, the late ones first, how many they are, and what each currency adds up to. */
export function owedTable(all: Records, day: string): { many: number; blocks: Block[] } {
	const name = named(all);
	const owed = all.orders
		.map((one) => ({ one, ...owing(one, day) }))
		.filter((each) => each.owed > 0 && each.state !== PAYMENTS[""])
		.sort((a, b) => Number(b.late) - Number(a.late) || (a.one.due || "9").localeCompare(b.one.due || "9"));
	const sums = new Map<string, number>();
	for (const { one, owed: units } of owed) sums.set(one.currency, (sums.get(one.currency) ?? 0) + units);
	const blocks = [
		stats([...sums].map(([currency, units]) => ({ label: `Owed to you, ${currency}`, value: priceIn(units, currency) }))),
		table(
			[
				opens("Order"),
				{ key: "state", label: "Payment", format: "badge" },
				{ key: "owed", label: "Still owed", format: "number" },
				{ key: "due", label: "Due" },
			],
			owed.map(({ one, owed: units, state }) => ({
				open: open("orders", one.id, name.order(one), ordered(one, all)),
				state,
				owed: lines(priceIn(units, one.currency), units === one.amount ? "" : `Of ${money(one)}`),
				due: one.due ? brief(one.due) : "No date",
			})),
			"",
		),
	];
	return { many: owed.length, blocks };
}

export function creativeTable(creatives: Creative[], all: Records): Block {
	const name = named(all);
	return table(
		[
			opens("Creative"),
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
				format: FORMATS[one.format] ?? one.format,
				sponsor: name.sponsor(one.sponsor_id),
				link: one.url,
				flights: flights.length,
				...counts(total(flights)),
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
	return table(
		[
			opens("Placement"),
			{ key: "site", label: "Site" },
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
				site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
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
			opens("Package"),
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
