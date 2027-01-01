/** A list of each kind of record, as more than one screen shows them. */

import { holds } from "../ads.ts";
import type { Block } from "@emdash-cms/blocks/server";

import { creativeProblems, FORMATS } from "../creative.ts";
import { formatOf } from "../formats.ts";
import { isDue, PITCHED } from "../deals.ts";
import { KINDS, lapsed, owing, PAYMENTS, priceIn, shared, STATUSES } from "../orders.ts";
import { parts } from "../pages.ts";
import { POSTS } from "../pricing.ts";
import { isWide } from "../reach.ts";
import { type AdDid, rates } from "../report.ts";
import { packageProblems } from "../requests.ts";
import { type Code, contactsOf, type Creative, LATELY, type Lately, type Order, type Package, type Placement, type Prospect, type Records } from "../store.ts";
import { brief } from "../time.ts";
import type { Today } from "../today.ts";
import {
	type Column,
	counts,
	extra,
	type Listing,
	money,
	named,
	open,
	opens,
	pageNames,
	progress,
	RATED,
	sells,
	stats,
	type Stood,
	table,
	timing,
	total,
	where,
	yours,
	yoursIn,
	packageOn,
} from "./shared.ts";
import { sellers } from "../sites.ts";
import { placeOf } from "../positions.ts";

/** One fact in a column, six of them at first, and the others for who chooses them. */
export function flightTable(flights: Stood[], all: Records, empty: string, today: Today, placed = true, list?: Listing): Block {
	const name = named(all);
	const its = new Map(all.orders.map((one) => [one.id, one]));
	const [served, ...rates] = RATED;
	const spots = new Map(all.placements.map((one) => [one.id, one]));
	// The flights of one order can be on several websites, and two of those can call a placement the same.
	const wide = !list && new Set(flights.map((one) => spots.get(one.placement_id)?.site_id)).size > 1;
	return table(
		[
			opens("Flight"),
			{ key: "state", label: "Status", format: "badge" },
			...(placed ? [{ key: "placement", label: "Placement" }] : []),
			{ key: "dates", label: "Dates" },
			{ key: "progress", label: "Progress", bar: true },
			{ key: "problems", label: "Problem", long: true },
			...extra([
				{ key: "order", label: "Order" },
				...(placed && all.sites.length > 1 ? [{ key: "site", label: "Site" }] : []),
				{ key: "where", label: "Pages and limits", long: true },
				{ key: "tier", label: "Share" },
				{ key: "left", label: "Days left" },
				{ key: "goal", label: "Goal", format: "number" },
				served,
				...rates,
			]),
		],
		flights.map((one) => {
			const order = its.get(one.order_id);
			const placement = spots.get(one.placement_id);
			const day = today.placement(one.placement_id);
			// It runs on the days it has in common with its order.
			const days = order ? shared(one, order) : one;
			return {
				open: open("flights", one.id, order ? name.sponsor(order.sponsor_id) : ""),
				state: one.state,
				placement: placement ? (wide ? name.placement(placement) : placement.name) : "",
				...timing(days.starts, days.ends, day),
				progress: progress({ ...days, goal: one.goal, served: one.served }, day),
				problems: [...one.problems, ...one.notes].join(" "),
				order: order ? name.order(order) : "",
				site: all.sites.find((each) => each.id === placement?.site_id)?.name ?? "",
				where: where(one, all),
				tier: sells(one),
				goal: one.goal || "",
				...counts(total([one], all)),
			};
		}),
		empty,
		"flights",
		list,
	);
}

export function orderTable(orders: Order[], all: Records, today: Today, list?: Listing): Block {
	const name = named(all);
	const [served, ...more] = RATED;
	const due: Column[] = [
		{ key: "owed", label: "Still owed", format: "number" },
		{ key: "due", label: "Due" },
	];
	// What isn't paid is about money first.
	const owed = list?.show === "owed";
	return table(
		[
			opens("Order"),
			{ key: "status", label: "Status", format: "badge" },
			{ key: "amount", label: "Price", format: "number" },
			{ key: "payment", label: "Payment", format: "badge" },
			...(owed ? due : []),
			{ key: "dates", label: "Dates", ...(owed && { off: true }) },
			{ ...served, ...(owed && { off: true }) },
			...extra([
				{ key: "sponsor", label: "Sponsor" },
				{ key: "kind", label: "Kind" },
				{ key: "flights", label: "Flights", format: "number" },
				{ key: "held", label: "Held until" },
				{ key: "left", label: "Days left" },
				...(owed ? [] : due),
				...more,
				{ key: "come", label: "Per 1,000 served", format: "number" },
				{ key: "come_mail", label: "Per 1,000 loads", format: "number" },
			]),
			...yours(orders),
		],
		orders.map((one) => {
			const flights = all.flights.filter((flight) => flight.order_id === one.id);
			const sums = total(flights, all);
			const day = today.order(one.id);
			const come = rates(one, day, all)?.on;
			const { state, owed: units, due } = owing(one, day);
			const { by, ...days } = timing(one.starts, one.ends, day);
			const hold = one.status === "draft" && one.held_until !== "";
			return {
				open: open("orders", one.id, name.order(one)),
				status: hold ? (lapsed(one, day) ? "Hold ended" : "Held") : (STATUSES[one.status] ?? one.status),
				amount: one.kind === "paid" ? money(one) : "",
				payment: one.kind === "paid" && state !== PAYMENTS[""] ? state : "",
				...days,
				sponsor: name.sponsor(one.sponsor_id),
				kind: KINDS[one.kind] ?? one.kind,
				flights: flights.length,
				held: hold ? brief(one.held_until) : "",
				owed: units > 0 ? priceIn(units, one.currency) : "",
				due: due ? brief(due) : "",
				...counts(sums),
				come: come?.web?.served ? priceIn(come.web.served, one.currency) : "",
				come_mail: come?.email?.served ? priceIn(come.email.served, one.currency) : "",
				...yoursIn(one),
				by: {
					...by,
					amount: one.amount ?? 0,
					owed: units,
					due: due || "9",
					held: one.held_until,
					come: come?.web?.served ?? 0,
					come_mail: come?.email?.served ?? 0,
				},
			};
		}),
		"No orders yet.",
		owed ? "orders-owed" : "orders",
		list,
	);
}

/** What the orders that aren't paid add up to, in each currency. */
export function owedSums(all: Records, today: Today): Block {
	const sums = new Map<string, number>();
	for (const one of all.orders) {
		const { owed, state } = owing(one, today.order(one.id));
		if (owed > 0 && state !== PAYMENTS[""]) sums.set(one.currency, (sums.get(one.currency) ?? 0) + owed);
	}
	return stats([...sums].map(([currency, units]) => ({ label: `Owed to you, ${currency}`, value: priceIn(units, currency) })));
}

export function creativeTable(creatives: Creative[], all: Records, did: Map<number, AdDid>, list?: Listing): Block {
	const name = named(all);
	const [served, ...rates] = RATED;
	return table(
		[
			opens("Creative"),
			{ key: "format", label: "Kind" },
			{ key: "sponsor", label: "Sponsor" },
			{ key: "flights", label: "Flights", format: "number" },
			served,
			{ key: "problems", label: "Problem", long: true },
			...extra([{ key: "link", label: "Link", long: true }, ...rates]),
			...yours(creatives),
		],
		creatives.map((one) => ({
			open: open("creatives", one.id, name.creative(one)),
			format: FORMATS[one.format] ?? one.format,
			sponsor: name.sponsor(one.sponsor_id),
			link: one.url,
			flights: all.flights.filter((flight) => holds(flight, one.id)).length,
			...counts(did.get(one.id) ?? { served: 0, seen: 0, clicks: 0 }),
			problems: creativeProblems(one).join(" "),
			...yoursIn(one),
		})),
		"No creatives yet.",
		"creatives",
		list,
	);
}

export function placementTable(placements: Placement[], all: Records, did: Map<number, Lately>, list?: Listing): Block {
	return table(
		[
			opens("Placement"),
			{ key: "state", label: "Status", format: "badge" },
			...(sellers(all.sites).length > 1 ? [{ key: "site", label: "Site" }] : []),
			{ key: "takes", label: "Takes" },
			{ key: "requests", label: `Asked for, ${LATELY} days`, format: "number" },
			{ key: "flights", label: "Booked", format: "number" },
			...extra([
				{ key: "served", label: `Served, ${LATELY} days`, format: "number" },
				{ key: "seen", label: `Seen, ${LATELY} days`, format: "number" },
				{ key: "loads", label: `Loads, ${LATELY} days`, format: "number" },
				{ key: "how", label: "Where it goes", long: true },
				{ key: "key", label: "Key" },
			]),
		],
		placements.map((one) => {
			const its = did.get(one.id);
			return {
				open: open("placements", one.id, one.name),
				site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
				key: one.key,
				how: placeOf(one),
				takes: parts(one.formats)
					.map((format) => (formatOf(format).sized ? `${FORMATS[format]} ${parts(one.sizes).join(", ")}`.trim() : FORMATS[format]))
					.join(", "),
				state: one.enabled ? "On" : "Off",
				requests: its?.requests ?? "",
				...(its?.email ? { loads: its.served } : { served: its?.served ?? "", seen: its?.seen ?? "" }),
				flights: all.flights.filter((flight) => flight.placement_id === one.id).length,
			};
		}),
		"No placements yet.",
		"placements",
		list,
	);
}

export function codeTable(codes: Code[], all: Records, today: Today, list?: Listing): Block {
	return table(
		[
			opens("Code"),
			{ key: "state", label: "Status", format: "badge" },
			...(sellers(all.sites).length > 1 ? [{ key: "site", label: "Site" }] : []),
			{ key: "off", label: "Takes off", format: "number" },
			{ key: "used", label: "Used", format: "number" },
			{ key: "ends", label: "Last day" },
			{ key: "packages", label: "Packages", long: true },
			{ key: "note", label: "For", long: true },
		],
		codes.map((one) => ({
			open: open("codes", one.id, one.code),
			state: codeState(one, today.site(one.site_id)),
			site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
			off: one.amount === null ? `${one.percent}%` : money(one),
			used: one.uses ? `${one.used} of ${one.uses}` : String(one.used),
			ends: one.ends ? brief(one.ends) : "No end",
			packages: one.packages
				? all.packages
						.filter((each) => parts(one.packages).includes(String(each.id)))
						.map((each) => each.name)
						.join(", ")
				: "All",
			note: one.note,
			by: { off: one.amount ?? one.percent, used: one.used, ends: one.ends || "9" },
		})),
		"No discount codes yet.",
		"codes",
		list,
	);
}

/** Who is to be pitched what, and when to write to them. */
export function prospectTable(some: Prospect[], all: Records, today: Today, list?: Listing): Block {
	return table(
		[
			opens("Prospect"),
			{ key: "stage", label: "Stage" },
			{ key: "state", label: "Status", format: "badge" },
			{ key: "next", label: "Follow up" },
			{ key: "pitch", label: "To offer", long: true },
			{ key: "starts", label: "Could start" },
			...(sellers(all.sites).length > 1 ? [{ key: "site", label: "Site" }] : []),
			...extra([
				{ key: "touched", label: "Last touch" },
				{ key: "contact", label: "Contact" },
				{ key: "source", label: "Came from" },
			]),
		],
		some.map((one) => ({
			open: open("prospects", one.id, one.name),
			stage: PITCHED[one.step],
			state: prospectState(one, today.site(one.site_id)),
			next: one.next ? brief(one.next) : "",
			pitch: [all.packages.find((each) => each.id === one.package_id)?.name, one.pitch].filter(Boolean).join(": "),
			starts: one.starts ? brief(one.starts) : "",
			touched: one.touched ? brief(one.touched) : "",
			site: all.sites.find((each) => each.id === one.site_id)?.name ?? "",
			contact: contactsOf(one.contact)
				.map(({ who, email }) => who || email)
				.join(", "),
			source: one.source,
			by: { next: one.next || "9", starts: one.starts || "9", touched: one.touched },
		})),
		"No prospects yet. Add who you want to pitch, and when to write to them.",
		"prospects",
		list,
	);
}

/** Whether it is time to write to someone. */
export const prospectState = (one: Prospect, day: string): string =>
	one.step === "lost" ? "Lost" : isDue(one, day) ? "Follow up" : one.next ? "Planned" : "No follow-up";

/** Whether a code works, in a word or two. */
export const codeState = (one: Code, day: string): string =>
	!one.enabled ? "Off" : one.ends !== "" && one.ends < day ? "Ended" : one.uses > 0 && one.used >= one.uses ? "Used up" : "On";

export function packageTable(packages: Package[], all: Records, today: Today, list?: Listing): Block {
	return table(
		[
			opens("Package"),
			{ key: "state", label: "Status", format: "badge" },
			...(sellers(all.sites).length > 1 ? [{ key: "site", label: "Site" }] : []),
			{ key: "amount", label: "Price", format: "number" },
			{ key: "days", label: "Days", format: "number" },
			{ key: "placements", label: "Placements", long: true },
			{ key: "problems", label: "Problem", long: true },
			...extra([
				{ key: "post", label: "Post or episode" },
				{ key: "pages", label: "Pages", long: true },
				{ key: "voice", label: "Share of voice" },
				{ key: "offers", label: "Offers until" },
			]),
		],
		packages.map((one) => ({
			open: open("packages", one.id, one.name),
			site: packageOn(one, all),
			state: one.enabled ? "On" : "Off",
			offers: one.offers_until && brief(one.offers_until),
			...(one.placements !== "" && { days: one.days }),
			amount: money(one) || (one.offers_until ? "By offer" : "On request"),
			by: { amount: one.amount ?? 0, offers: one.offers_until },
			placements: all.placements
				.filter((placement) => parts(one.placements).includes(String(placement.id)))
				.map((placement) => (isWide(one, all.placements) ? named(all).placement(placement) : placement.name))
				.join(", "),
			post: POSTS[one.post] ?? "",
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
			problems: packageProblems(one, all.placements, today.site(one.site_id), all.sites).join(" "),
		})),
		"No packages yet.",
		"packages",
		list,
	);
}
