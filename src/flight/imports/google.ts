/**
 * Google Ad Manager, from a report saved as CSV. It has no file of its bookings,
 * but a report has their names, days and prices for each line item that showed
 * something. The columns are the ones Google documents, by the names its reports
 * show, the ones its API uses, or those of its older API. An order stays one, a
 * line item becomes a flight in each ad unit it showed in, and what was counted
 * stays behind. Pure.
 */

import { MOST_ADS } from "../ads.ts";
import { LIMITS, SIZE } from "../creative.ts";
import { Problem } from "../store.ts";
import { cellsOf, plain, readOne, readPrice, written } from "./sheet.ts";
import { asKey, emptySource, listed, type Remark, type Source, short } from "./source.ts";

/** What is read of a report, by the names a column can have. */
const COLUMNS = {
	advertiser: ["advertiser", "advertiser name"],
	contact: ["advertiser primary contact"],
	order: ["order", "order name"],
	orderId: ["order id"],
	po: ["order po number", "line item po number"],
	delivery: ["order delivery status", "order delivery status name"],
	line: ["line item", "line item name"],
	lineId: ["line item id"],
	type: ["line item type name", "line item type"],
	starts: ["line item start date", "line item start time", "line item start date time"],
	ends: ["line item end date", "line item end time", "line item end date time"],
	status: ["line item computed status name", "line item computed status"],
	costType: ["line item cost type name", "line item cost type"],
	rate: ["line item rate", "line item cost per unit"],
	quantity: ["line item contracted quantity", "contracted quantity", "line item goal quantity", "goal quantity"],
	booked: ["line item booked revenue exclude cpd", "line item non cpd booked revenue"],
	currency: ["line item currency code"],
	voice: ["sponsorship goal", "line item sponsorship goal percentage"],
	cap: ["line item frequency cap"],
	unit: ["ad unit all levels", "ad unit name all level", "ad unit", "ad unit name"],
	creative: ["creative", "creative name"],
	creativeId: ["creative id"],
	made: ["creative type name", "creative type"],
	url: ["creative click through url"],
	size: ["rendered creative size", "creative target ad unit size", "creative size"],
} as const;
type Column = keyof typeof COLUMNS;

/** What a report has to have, as Google names it. */
const NEEDED: [Column, string][] = [
	["advertiser", "Advertiser"],
	["order", "Order"],
	["line", "Line item"],
	["starts", "Line item start date"],
];
/** How far down the names of the columns can be, under what the report says about itself. */
const DEEPEST = 60;
/** The most line items one file can have. */
export const MOST_LINES = 5000;

/** What Google calls the line items a publisher sells or gives away. The others are sold by Google, and have no sponsor. */
const OURS = ["sponsorship", "standard", "bulk", "network", "price priority", "house", "click tracking"];
/** The kinds of creative that are one picture. */
const PICTURES = ["image", ""];
const NONE = /^(|-+|–|—|n\/?a|\(none\)|\(not applicable\)|unknown|total|totals)$/i;
const named = (cell: string): string => plain(cell).replace(/^(dimension|dimensionattribute|column) /, "");

/** One line item, over all the rows it has. */
interface Line {
	order: string;
	name: string;
	type: string;
	starts: string;
	ends: string;
	/** What it costs in all, or null where the report doesn't say. */
	price: number | null;
	goal: number;
	voice: number;
	lost: string[];
	units: Map<string, { creatives: Set<string>; more: number }>;
}

/** Read a report, or null when a file isn't one of Google Ad Manager's. */
export function readGoogle(text: string): Source | null {
	const words = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
	const top = words.split("\n", DEEPEST);
	const between = [",", "\t", ";"].find((one) =>
		top.some((row) => {
			const cells = cellsOf(row, one)[0].map(named);
			return cells.some((cell) => /^line item( name| id| type)?$/.test(cell)) && cells.filter((cell) => known.has(cell)).length > 2;
		}),
	);
	if (!between) return null;
	const rows = cellsOf(words, between);
	const at = rows.findIndex((row) => row.filter((cell) => known.has(named(cell))).length > 2 && row.some((cell) => named(cell).startsWith("line item")));
	if (at < 0) return null;
	const names = rows[at].map(named);
	const columns = Object.fromEntries(
		(Object.keys(COLUMNS) as Column[]).map((column) => [
			column,
			(COLUMNS[column] as readonly string[]).map((name) => names.indexOf(name)).find((place) => place >= 0) ?? -1,
		]),
	) as Record<Column, number>;
	const lacks = NEEDED.filter(([column]) => columns[column] < 0).map(([, name]) => name);
	if (lacks.length > 0)
		throw new Problem(
			`That is a report from Google Ad Manager, but it lacks ${lacks.length > 1 ? "these dimensions" : "a dimension"}: ${lacks.join(", ")}. Add ${lacks.length > 1 ? "them" : "it"} to the report and export it again.`,
		);

	const source = emptySource("google");
	const lines = new Map<string, Line>();
	const orders = new Map<string, Source["orders"][number] & { over: boolean }>();
	// A report by day has a row for each day of each ad, so what is there already is looked up, never searched for.
	const sponsors = new Set<string>();
	const places = new Map<string, Source["placements"][number]>();
	const kinds = new Map<string, string>();
	/** What many rows have in common, said once. */
	const same = new Map<string, Set<string>>();
	const together = (why: string, what: string) => same.set(why, (same.get(why) ?? new Set()).add(what));

	for (const cells of rows.slice(at + 1)) {
		const cell = (column: Column): string => {
			const said = (cells[columns[column]] ?? "").replace(/\s+/g, " ").trim();
			return NONE.test(said) ? "" : said;
		};
		const [advertiser, order, name] = [cell("advertiser"), cell("order"), cell("line")];
		if (order === "" && name === "") continue;
		const ref = cell("lineId") || `${advertiser}\n${order}\n${name}`;
		const type = plain(cell("type"));
		const what = `“${name || order}”`;
		if (type !== "" && !OURS.includes(type)) {
			together(`Google sells ${cell("type").toLowerCase().replaceAll("_", " ")} itself, so there is no sponsor to bring.`, what);
			continue;
		}
		if (advertiser === "") {
			together("The report names no advertiser for it.", what);
			continue;
		}
		if (type === "click tracking") {
			together("It only counts clicks, and shows no ad.", what);
			continue;
		}
		const sponsor = plain(advertiser) || advertiser;
		let line = lines.get(ref);
		if (!line) {
			if (lines.size >= MOST_LINES) {
				together(`A file can have ${MOST_LINES.toLocaleString("en-US")} line items. Export a report of fewer orders for the others.`, what);
				continue;
			}
			const [starts, ends] = [dayOf(cell("starts")), dayOf(cell("ends"))];
			if (starts === null || ends === null || starts === "") {
				together("Its days can’t be read.", what);
				continue;
			}
			const house = type === "house";
			// What an order sells and what is the site's own are never in one order here.
			const its = `${cell("orderId") || `${sponsor}\n${order}`}${house ? "\nhouse" : ""}`;
			line = { order: its, name, type, starts, ends, ...sold(cell, type, starts, ends), units: new Map() };
			lines.set(ref, line);
			if (!sponsors.has(sponsor)) source.sponsors.push({ ref: sponsor, name: advertiser, website: "", contact: cell("contact"), notes: "" });
			sponsors.add(sponsor);
			const over = /^(completed|canceled|cancelled)$/.test(plain(cell("status"))) || plain(cell("delivery")) === "completed";
			const old = orders.get(its);
			if (!old)
				orders.set(its, {
					...{ ref: its, sponsor, name: order, kind: house ? "house" : "paid", status: "draft", starts, ends, amount: "" },
					...{ currency: /^[A-Z]{3}$/.test(cell("currency")) ? cell("currency") : "", payment: "", due: "", reference: cell("po"), over },
				});
			else {
				old.over &&= over;
				if (starts < old.starts) old.starts = starts;
				old.ends = old.ends === "" || ends === "" ? "" : ends > old.ends ? ends : old.ends;
			}
		}

		const path = cell("unit");
		const unit = line.units.get(path) ?? { creatives: new Set<string>(), more: 0 };
		line.units.set(path, unit);
		let place = places.get(path);
		if (!place) {
			const short = unitName(path.split(LEVELS).at(-1) ?? "");
			place = { ref: `unit:${path}`, site: "", key: asKey(short, "placement"), name: short, formats: [], sizes: [] };
			source.placements.push(place);
			places.set(path, place);
		}
		const size = cell("size").replace(/\s*[x×]\s*/i, "x");
		const format = SIZE.test(size) ? "banner" : "image";
		const title = cell("creative");
		const creative = `${sponsor}\n${cell("creativeId") || title || ref}`;
		const kind = kinds.get(creative) ?? format;
		if (!kinds.has(creative)) {
			kinds.set(creative, format);
			source.creatives.push({
				...{ ref: creative, sponsor, name: title || `${name || order}, no picture yet`, format },
				...{ sponsored: short(advertiser, LIMITS.sponsored), title: "", desc: "", ctatext: "", url: cell("url"), alt: "", img: "", icon: "" },
			});
			const made = plain(cell("made"));
			if (!PICTURES.includes(made))
				together(`Its kind is “${cell("made")}” there, and a report doesn’t hold its code. Make it again here, such as an HTML ad.`, `“${title}”`);
		}
		if (!place.formats.includes(kind)) place.formats.push(kind);
		if (format === "banner" && !place.sizes.includes(size)) place.sizes.push(size);
		if (unit.creatives.has(creative)) continue;
		if (unit.creatives.size < MOST_ADS) unit.creatives.add(creative);
		else unit.more++;
	}

	for (const [ref, line] of lines) {
		const order = orders.get(line.order);
		for (const [path, { creatives, more }] of line.units) {
			source.flights.push({
				...{ ref: `${ref}\n${path}`, order: line.order, placement: `unit:${path}` },
				ads: [...creatives].map((creative) => ({ creative, turns: 1 })),
				...{ tier: line.type === "house" ? "house" : "paid", voice: line.voice, share: 1, goal: line.goal, starts: line.starts, ends: line.ends },
				...{ enabled: true, pages: [], except: [], devices: [], weekdays: [], hours: "" },
				// A goal for all of its ad units can't be a goal in each.
				lost: [
					...line.lost,
					...(line.goal > 0 && line.units.size > 1 ? [`its ${line.units.size} ad units share one goal of ${line.goal.toLocaleString("en-US")}`] : []),
				],
			});
			if (more > 0)
				source.left.push({
					what: `${more} more creatives of “${line.name}”`,
					why: `A flight has up to ${MOST_ADS} ads. They are imported, and aren’t in the flight.`,
				});
		}
		if (order && order.kind !== "house" && line.price === null)
			together("The report doesn’t say what it costs in all. Add the price to its order.", `“${order.name}”`);
	}
	const each = Map.groupBy(lines.values(), (one) => one.order);
	for (const { over, ...order } of orders.values()) {
		const its = each.get(order.ref) ?? [];
		const price = its.reduce<number | null>((sum, one) => (sum === null || one.price === null ? null : sum + one.price), 0);
		if (over) order.status = "completed";
		if (order.kind === "paid" && price === 0) order.kind = "comp";
		if (order.kind === "paid" && price !== null) order.amount = price.toFixed(2);
		source.orders.push(order);
	}
	// Two ad units with one name are told apart by what they are in.
	const levelsOf = (ref: string) => ref.slice("unit:".length).split(LEVELS).map(unitName);
	const leaves = source.placements.map((one) => levelsOf(one.ref).at(-1));
	for (const one of source.placements) {
		const levels = levelsOf(one.ref);
		if (levels.length > 1 && leaves.filter((each) => each === levels.at(-1)).length > 1) one.name = levels.slice(-2).join(" / ");
		one.key = asKey(one.name, "placement");
	}
	const full = [...lines.values()].filter((one) => one.type === "sponsorship" && columns.voice < 0).length;
	const said: Remark[] = [...same].map(([why, its]) => ({ what: listed([...its]), why }));
	source.left.push(...said);
	if (source.flights.length > 0) {
		if (full > 0)
			source.left.push({
				what: `${full} ${full === 1 ? "sponsorship" : "sponsorships"}`,
				why: "The report doesn’t say what part of the traffic was sold, so each gets the whole placement. Set its share of voice where it was less.",
			});
		source.left.push(
			{ what: "Every picture", why: "A report holds none. Upload each ad’s picture here before you authorize its order." },
			{
				what: "Whom each line item was for",
				why: "A report doesn’t say its targeting, such as countries, devices or key-values. Set it on the flights that had some.",
			},
		);
	}
	return source;
}

/** What is between the levels of an ad unit. */
const LEVELS = /\s*(?:»|>>)\s*/;
/** An ad unit's name, without the code that some reports have in brackets behind it. */
const unitName = (leaf: string): string => leaf.replace(/\s*\([^()]*\)$/, "") || leaf;

const known = new Set<string>(Object.values(COLUMNS).flat());

/** A day as a report writes it. Empty for none, and null for one that can't be read. */
function dayOf(typed: string): string | null {
	if (typed === "" || /^unlimited$/i.test(typed)) return "";
	// With a clock, it is the day it was there.
	const its = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(typed);
	const said = readOne(its?.[1] ?? typed, "");
	if (said === "order")
		throw new Problem(
			`The days in that report can be read two ways, such as “${typed}”. Set your language in Google Ad Manager to one that writes them another way, or change the column to days such as 2027-04-07, and send it again.`,
		);
	return said && said.y !== undefined && said.d !== undefined ? written(said) || null : null;
}

/** A number as a report writes one. Null when it isn't there. */
const numberOf = (typed: string): number | null => {
	const number = /^\d+(\.\d+)?$/.test(typed) ? typed : readPrice(typed);
	return number === null ? null : Number(number);
};

/** What a line item was sold for, and what of that can't be kept. */
function sold(cell: (column: Column) => string, type: string, starts: string, ends: string): Pick<Line, "price" | "goal" | "voice" | "lost"> {
	const cost = plain(cell("costType"));
	const [rate, quantity, booked] = [numberOf(cell("rate")), numberOf(cell("quantity")) ?? 0, numberOf(cell("booked"))];
	const days = ends === "" ? 0 : (Date.parse(ends) - Date.parse(starts)) / 86400000 + 1;
	const forViews = /^v?cpm$/.test(cost) || cost === "";
	const price =
		rate === 0
			? 0
			: cost === "cpd"
				? rate !== null && days > 0
					? rate * days
					: null
				: booked !== null && booked > 0
					? booked
					: rate !== null && quantity > 0 && cost !== ""
						? cost === "cpc"
							? rate * quantity
							: (rate * quantity) / 1000
						: null;
	const promised = type === "standard" || type === "bulk";
	const part = numberOf(cell("voice").replace("%", ""));
	return {
		price,
		goal: promised && forViews ? Math.round(quantity) : 0,
		voice: type === "sponsorship" ? Math.min(100, Math.max(1, Math.round(part ?? 100))) : 0,
		lost: [
			...(promised && cost === "cpc" && quantity > 0 ? [`it stops after ${quantity.toLocaleString("en-US")} clicks`] : []),
			...(cell("cap") !== "" ? [`how often one reader sees it (${cell("cap").slice(0, 60)}), which needs a cookie`] : []),
		],
	};
}
