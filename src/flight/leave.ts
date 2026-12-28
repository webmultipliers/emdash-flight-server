/**
 * Leaving for Revive Adserver: the sites, sponsors, ads and orders as SQL for the
 * database of a new, empty Revive, and what of them it can't hold. It reads only,
 * and everything is paused or over there, so nothing goes live by it. What
 * `imports/revive.ts` reads is what this writes.
 */

import { type Turn, adsOf } from "./ads.ts";
import { formatOf } from "./formats.ts";
import { listed, type Remark } from "./imports/source.ts";
import { fromUnits } from "./orders.ts";
import { AIMS } from "./pages.ts";
import { isEmail } from "./positions.ts";
import { type SiteRow, toSite, websOf } from "./sites.ts";
import { contactsOf, type Creative, type Flight, type Order, type Placement, type Records, type Sponsor } from "./store.ts";
import { addDays, dayIn, startOf } from "./time.ts";

type Leaving = Pick<Records, "sites" | "placements" | "sponsors" | "creatives" | "orders" | "flights">;
type Value = string | number | null;
type Line = Record<string, Value>;

export interface Left {
	sql: string;
	/** How many of each there will be in Revive, in its own words. */
	made: { what: string; many: number }[];
	left: Remark[];
}

/** Revive's numbers for these. */
const [PAUSED, EXPIRED] = [1, 3];
const [ON_PAGE, TEXT_ONLY] = [0, 3];
const [OVERRIDE, REMNANT, CONTRACT] = [-1, 0, 5];
const WHOLE_PRICE = 4;
/** An account of an empty Revive has a low number, so these stay clear of them. */
const FIRST_ACCOUNT = 1000;
/** The most its price column holds. */
const MOST_PRICE = 999_999;
const TYPES: Record<string, string> = { jpg: "jpeg", jpeg: "jpeg", png: "png", gif: "gif", webp: "webp", avif: "avif" };

/** Read everything that can leave. */
export async function leaving(db: D1Database, server: string, now: number): Promise<Left> {
	const [sites, placements, sponsors, creatives, orders, flights] = await db.batch<Record<string, unknown>>(
		["sites", "placements", "sponsors", "creatives", "orders", "flights"].map((table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`)),
	);
	const all = {
		sites: (sites.results as unknown as SiteRow[]).map(toSite),
		placements: placements.results as unknown as Placement[],
		sponsors: sponsors.results as unknown as Sponsor[],
		creatives: creatives.results as unknown as Creative[],
		orders: orders.results as unknown as Order[],
		flights: flights.results as unknown as Flight[],
	};
	return forRevive(all, server, now);
}

/** What Revive gets of some records. Pure. */
export function forRevive(all: Leaving, server: string, now: number): Left {
	const left: Remark[] = [];
	/** What many records have in common, said once. */
	const same = new Map<string, Set<string>>();
	const say = (what: string, why: string) => same.set(why, (same.get(why) ?? new Set()).add(what));
	/** A text as its column takes it: no longer, and without the characters its tables can't store. */
	const fit = (value: string, most: number, what: string): string => {
		const letters = [...value].filter((letter) => (letter.codePointAt(0) as number) < 0x10000);
		if (letters.length > most || letters.length < [...value].length)
			say(what, "Its words are too long for Revive, or have characters it can’t store, such as emoji. They come shortened.");
		return letters.slice(0, most).join("");
	};
	const updated = clock(now);
	const tables: Record<string, Line[]> = {
		...{ accounts: [], clients: [], affiliates: [], zones: [], campaigns: [], banners: [], placement_zone_assoc: [], ad_zone_assoc: [] },
	};
	const account = (type: string, name: string): number => {
		const id = FIRST_ACCOUNT + tables.accounts.length;
		tables.accounts.push({ account_id: id, account_type: type, account_name: name });
		return id;
	};

	for (const site of websOf(all.sites)) {
		const name = fit(site.name, 255, `“${site.name}”`);
		tables.affiliates.push({
			...{ affiliateid: site.id, agencyid: 1, name, email: "", website: `https://${site.domains[0] ?? ""}`, updated },
			account_id: account("TRAFFICKER", name),
		});
		if (site.domains.length > 1) left.push({ what: `The other domains of ${site.name}`, why: `A website has one address there. It gets ${site.domains[0]}.` });
	}

	/** The zones of each placement: one for pictures and one for text, because no zone there takes both. */
	const zones = new Map<number, { picture?: number; text?: number }>();
	for (const one of all.placements) {
		const what = `Placement “${one.name}”`;
		if (isEmail(one.position)) {
			left.push({ what, why: "It is in an email. Make an email zone in Revive yourself, and put its tag in your emails." });
			continue;
		}
		const formats = one.formats.split(",").filter(Boolean);
		const sizes = one.sizes.split(",").filter(Boolean);
		const [text, picture] = [formats.includes("text"), formats.some((format) => format !== "text")];
		const fixed = sizes.length === 1 && formats.every((format) => format === "text" || formatOf(format).picture === "sized");
		const [width, height] = fixed ? sizes[0].split("x").map(Number) : [-1, -1];
		if (picture && !fixed && sizes.length > 0)
			say(`“${one.name}”`, "A zone has one size there. This one takes ads of any size, so choose which ones you link to it.");
		if (text && picture) say(`“${one.name}”`, "No zone there takes both pictures and text, so it becomes two. Put both tags on your page, or the one you use.");
		const add = (name: string, delivery: number, size: [number, number]): number => {
			const id = tables.zones.length + 1;
			tables.zones.push({
				...{ zoneid: id, affiliateid: one.site_id, zonename: fit(name, 245, what), delivery, zonetype: 3, width: size[0], height: size[1] },
				...{ ad_selection: "", chain: "", prepend: "", append: "", what: "", updated },
			});
			return id;
		};
		zones.set(one.id, {
			...(picture && { picture: add(one.name, ON_PAGE, [width, height]) }),
			...(text && { text: add(picture ? `${one.name} (text)` : one.name, TEXT_ONLY, [0, 0]) }),
		});
	}

	for (const one of all.sponsors) {
		const [first, ...others] = contactsOf(one.contact);
		const name = fit(one.name, 255, `“${one.name}”`);
		const more = [one.website && `Website: ${one.website}`, ...others.map((each) => `Contact: ${[each.who, each.email].filter(Boolean).join(", ")}`)].filter(
			Boolean,
		);
		const long = (first?.email.length ?? 0) > 64;
		if (more.length > 0) say(`“${one.name}”`, "An advertiser has one contact there and no website. The others are in its comments.");
		tables.clients.push({
			...{ clientid: one.id, agencyid: 1, clientname: name, contact: fit([first?.who, long && first.email].filter(Boolean).join(", "), 255, `“${one.name}”`) },
			...{ email: long ? "" : (first?.email ?? ""), comments: fit([one.notes, ...more].filter(Boolean).join("\n"), 60_000, `“${one.name}”`), updated },
			account_id: account("ADVERTISER", name),
		});
	}

	const shown = new Set<number>();
	const currencies = new Set<string>();
	for (const order of all.orders) {
		const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id);
		const its = all.flights.filter((one) => one.order_id === order.id);
		const called = order.name || `${sponsor?.name ?? "Order"} #${order.id}`;
		const what = `“${called}”`;
		const over = order.status === "completed" || order.status === "cancelled";
		/** Flights that Revive can keep in one campaign, because what a campaign says is the same for each. */
		const campaigns = new Map<string, Flight[]>();
		for (const one of its) {
			const turns = [...adsOf(one)].sort((a, b) => a.creative - b.creative).map((each) => `${each.creative}:${each.turns}`);
			// Two flights with a goal each have two goals, and a campaign has one.
			const key = JSON.stringify([one.tier, one.voice, one.share, one.goal > 0 ? one.id : 0, one.starts, one.ends, one.enabled, turns]);
			campaigns.set(key, [...(campaigns.get(key) ?? []), one]);
		}
		if (campaigns.size > 1) say(what, "Its flights differ in days, share or ads, so it becomes a campaign for each kind. Its price is on the first.");
		const zone =
			all.sites.find((site) => all.placements.some((one) => one.site_id === site.id && one.id === its[0]?.placement_id))?.time_zone ??
			all.sites[0]?.time_zone ??
			"UTC";
		const said = [order.reference && `Reference: ${order.reference}`, order.payment && `Payment: ${order.payment}`, order.due && `Due: ${order.due}`].filter(
			Boolean,
		);
		const paid = order.kind === "paid" && order.amount !== null && order.amount > 0;
		const price = paid ? fromUnits(order.amount as number, order.currency) : "0";
		if (paid) currencies.add(order.currency);
		const fits = Number(price) <= MOST_PRICE;
		if (!fits)
			left.push({
				what: `The price of ${what}`,
				why: `It is ${price} ${order.currency}, and a campaign there holds up to ${MOST_PRICE.toLocaleString("en-US")}. It is in its comments.`,
			});
		if (order.status === "cancelled") say(what, "Revive has no cancelled campaigns. It is there as one that is over.");

		for (const [at, flights] of [...(campaigns.size > 0 ? campaigns.values() : [[] as Flight[]])].entries()) {
			const [one] = flights;
			const id = tables.campaigns.length + 1;
			const starts = one && one.starts > order.starts ? one.starts : order.starts;
			const last = [order.ends, one?.ends ?? ""].filter(Boolean).sort()[0] ?? "";
			// A campaign that ended before its last day would start again there, so it gets the day it ended.
			const ends = last === "" ? (over ? now - 1 : null) : over ? Math.min(now - 1, startOf(addDays(last, 1), zone) - 1) : startOf(addDays(last, 1), zone) - 1;
			const voice = one ? (one.tier === "exclusive" ? 100 : one.tier === "paid" ? one.voice : 0) : 0;
			const goal = one?.goal ?? 0;
			const sold = at === 0 && paid;
			if (voice > 0 && voice < 100)
				say(what, "Revive sells no share of voice. It goes before the others there, with its percent as its weight, so alone it gets everything.");
			if (goal > 0 && ends === null) say(what, "Its goal has no last day, so Revive can’t spread it. It stops at its goal.");
			if (!sold && voice === 0 && order.kind !== "house") say(what, "Without a price it looks like one of your own ads there. Set its priority yourself.");
			if (one && one.enabled === 0) say(what, "Some of its flights are turned off here, so their banners are paused too.");
			tables.campaigns.push({
				...{ campaignid: id, campaignname: fit(at === 0 ? called : `${called} (${at + 1})`, 255, what), clientid: order.sponsor_id },
				...{ views: goal > 0 ? goal : -1, clicks: -1, conversions: -1 },
				...{ priority: voice > 0 ? OVERRIDE : goal > 0 && ends !== null ? CONTRACT : REMNANT, weight: voice || (one?.share ?? 1) },
				comments: fit([...said, ...(sold && !fits ? [`Price: ${price} ${order.currency}`] : [])].join("\n"), 60_000, what),
				...{ revenue: sold && fits ? price : "0", revenue_type: WHOLE_PRICE, updated, status: over ? EXPIRED : PAUSED },
				...{ activate_time: starts ? clock(startOf(starts, zone)) : null, expire_time: ends === null ? null : clock(ends) },
			});

			const linked = new Set<number>();
			/** An ad is a banner of one campaign there, so one that is in several is there as often. */
			const made = new Map<number, number>();
			for (const flight of flights) {
				const placement = all.placements.find((each) => each.id === flight.placement_id);
				const aims = AIMS.filter((name) => flight[name] !== "" && name !== "clock");
				if (aims.length > 0)
					left.push({
						what: `Whom ${what} is for in ${placement?.name ?? "its placement"}`,
						why: `Add its delivery rules there yourself: ${aims.map((name) => `${AIM_WORDS[name]} ${flight[name].replaceAll(",", ", ")}`).join("; ")}.`,
					});
				for (const each of adsOf(flight)) {
					const creative = all.creatives.find((some) => some.id === each.creative);
					if (!creative) continue;
					const its = made.get(creative.id) ?? banner(creative, each, id, flight);
					if (its === null) continue;
					made.set(creative.id, its);
					const place = zones.get(flight.placement_id)?.[creative.format === "text" ? "text" : "picture"];
					if (place === undefined) continue;
					linked.add(place);
					tables.ad_zone_assoc.push({ zone_id: place, ad_id: its, link_type: 1 });
				}
			}
			for (const place of linked) tables.placement_zone_assoc.push({ zone_id: place, placement_id: id });
		}
	}

	/** Add a banner, or say why there can't be one. */
	function banner(one: Creative, { turns }: Turn, campaign: number, flight: Flight): number | null {
		const name = one.name || one.title || one.desc || one.alt || `Creative ${one.id}`;
		const what = `“${name}”`;
		const text = one.format === "text";
		const type = TYPES[/\.(\w+)$/.exec(one.img)?.[1].toLowerCase() ?? ""];
		if (!text && !PICTURES.includes(one.format)) {
			say(what, "Its kind of ad doesn’t go along. Make it again in Revive, such as from its HTML.");
			shown.add(one.id);
			return null;
		}
		if (!text && !type) {
			say(what, "It has no picture.");
			shown.add(one.id);
			return null;
		}
		if (shown.has(one.id)) say(what, "It is in several campaigns, and a banner belongs to one, so there is a copy in each.");
		shown.add(one.id);
		const words = [one.title, one.desc, one.ctatext].filter(Boolean);
		if (text && words.length > 1) say(what, "A text banner has one text there. Its title, words and button follow each other in it.");
		if (!text && one.format !== "banner") say(what, "Only its picture goes along. A banner has no words beside it there.");
		if (one.sponsored && one.sponsored !== all.sponsors.find((each) => each.id === one.sponsor_id)?.name)
			say(what, "Revive prints no sponsor’s name and no label. Say on your page that these are ads.");
		const id = tables.banners.length + 1;
		tables.banners.push({
			...{ bannerid: id, campaignid: campaign, contenttype: text ? "txt" : type, storagetype: text ? "txt" : "url", filename: "" },
			imageurl: text ? "" : `${server}/v1/image/${one.img}`,
			...{ htmltemplate: "", htmlcache: "", width: text ? 0 : one.img_width, height: text ? 0 : one.img_height, weight: turns },
			...{ url: one.url, alt: fit(one.alt, 255, what), bannertext: fit(words.join(" "), 60_000, what), description: fit(name, 255, what) },
			...{ compiledlimitation: "", acl_plugins: "", append: "", prepend: "", updated, status: flight.enabled ? 0 : PAUSED },
			ext_bannertype: text ? "bannerTypeText:oxText:genericText" : null,
		});
		// Each banner is linked to zone 0 too, which is how Revive finds it by its number.
		tables.ad_zone_assoc.push({ zone_id: 0, ad_id: id, link_type: 0 });
		return id;
	}

	for (const one of all.creatives)
		if (!shown.has(one.id))
			say(`“${one.name || one.title || one.desc || `Creative ${one.id}`}”`, "No flight uses it, and a banner there belongs to a campaign.");
	left.push(...[...same].map(([why, its]) => ({ what: listed([...its]), why })));
	if (currencies.size > 1)
		left.push({
			what: `Prices in ${[...currencies].join(", ")}`,
			why: "Revive has one currency for everything. The numbers are the same, whatever they were in.",
		});
	if (tables.banners.some((one) => one.storagetype === "url"))
		left.push({
			what: "Every picture",
			why: "It stays on this server, and the banners load it from here. Upload each one to Revive before you turn this server off.",
		});
	left.push(
		{ what: "What was counted, invoices and payments", why: "They stay here. Download a backup and the reports you need." },
		{ what: "Packages, requests, posts, credit, notes and tags", why: "Revive has nothing like them." },
	);
	const names = { affiliates: "Websites", zones: "Zones", clients: "Advertisers", campaigns: "Campaigns", banners: "Banners" };
	return {
		sql: write(tables, left, updated),
		made: Object.entries(names).map(([table, what]) => ({ what, many: tables[table].length })),
		left,
	};
}

/** The kinds of ad that are one picture. */
const PICTURES = ["image", "banner"];
const AIM_WORDS: Record<(typeof AIMS)[number], string> = {
	...{ pages: "pages", except_pages: "not on pages", devices: "devices", countries: "countries", regions: "regions", cities: "cities" },
	...{ languages: "languages", sources: "visits from", data: "readers who ask for less data", weekdays: "days", hours: "hours", clock: "" },
};

/** A moment as Revive's database keeps it, in UTC. */
const clock = (at: number): string => new Date(at * 1000).toISOString().slice(0, 19).replace("T", " ");

const ESCAPED: Record<string, string> = { "\\": "\\\\", "'": "\\'", "\n": "\\n", "\r": "\\r", "\0": "\\0", "\x1a": "\\Z" };
const quoted = (value: Value): string =>
	value === null ? "NULL" : typeof value === "number" ? String(value) : `'${[...value].map((one) => ESCAPED[one] ?? one).join("")}'`;

/** The most rows of one statement, so that none is too long for a server. */
const ROWS = 200;

function write(tables: Record<string, Line[]>, left: Remark[], at: string): string {
	const lines = [
		`-- For the database of a new, empty Revive Adserver. Written ${at} UTC.`,
		"-- Its tables start with rv_ here. Change that if yours start with something else.",
		"-- Every campaign is paused or over. Afterwards, rebuild the banner cache under Maintenance.",
		"--",
		"-- What doesn't go along, or goes along changed:",
		...left.map(({ what, why }) => `-- ${`${what}: ${why}`.replace(/\s+/g, " ")}`),
		"",
		"SET NAMES utf8mb4;",
		"SET SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO';",
		"START TRANSACTION;",
	];
	for (const [table, rows] of Object.entries(tables))
		for (let from = 0; from < rows.length; from += ROWS) {
			const some = rows.slice(from, from + ROWS);
			lines.push(
				`INSERT INTO rv_${table} (${Object.keys(some[0]).join(", ")}) VALUES`,
				`${some.map((row) => `(${Object.values(row).map(quoted).join(", ")})`).join(",\n")};`,
			);
		}
	return `${[...lines, "COMMIT;"].join("\n")}\n`;
}

/** What the file is called. */
export const fileOf = (now: number): string => `revive-${dayIn(now, "UTC")}.sql`;
