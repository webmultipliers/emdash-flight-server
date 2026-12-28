/**
 * What a file becomes here: every record as it would be stored, and what
 * doesn't come or comes changed. The screen shows this and the import writes
 * it, so what was shown is what comes. Nothing is live by it: orders that ran
 * come as drafts, for the operator to authorize. Pure.
 */

import { writeMore } from "../ads.ts";
import { writePages } from "../pages.ts";
import { clean, type Order, type Placement, Problem, type Records, type Row, type Sponsor, type Table, type Values } from "../store.ts";
import { isAnEmail, type SiteRow, toSite } from "../sites.ts";
import { dayIn, isDay } from "../time.ts";
import type { PlaceChoices } from "./places.ts";
import type { SheetAsks, SheetChoices } from "./sheet.ts";
import { asKey, type Remark, type Source } from "./source.ts";

/** What an import makes, in the order it is written. */
export const MADE = ["sites", "placements", "sponsors", "creatives", "orders", "flights"] as const;
export type Made = (typeof MADE)[number];

/** What the file doesn't say. */
export interface Choices {
	time_zone: string;
	/** Of prices without one. */
	currency: string;
	/** Where Revive keeps its pictures, such as https://ads.example.com/www/images. */
	pictures: string;
	/** What is said about a spreadsheet. */
	sheet?: SheetChoices;
	/** What is said about the placements of a file that names no website. */
	where?: PlaceChoices;
}

/** A picture to fetch once its ad is here. */
export interface Fetching {
	creative: number;
	name: "img" | "icon";
	url: string;
}

export interface Plan {
	rows: Record<Made, (Row & { id: number })[]>;
	/** What is here already and is used as it is. */
	used: Remark[];
	left: Remark[];
	pictures: Fetching[];
	/** Which of what is asked matters for this file. */
	asks: { currency: boolean; pictures: boolean; sheet?: SheetAsks; places?: { name: string; is: string }[] };
}

export const NEEDS_PAGE = "for pages that your website has to name, such as category:news";

/** What a remark is about, with where that is in the file. */
const said = (at: string | undefined, what: string): string => (at ? `${at}: ${what[0].toLowerCase()}${what.slice(1)}` : what);

/** Whether the database takes two sponsors' names for the same one. */
const sameName = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** A day, from a day or a moment in UTC. Empty when it is neither. */
function dayOf(said: string, zone: string): string {
	if (said === "" || isDay(said)) return said;
	const moment = Date.parse(`${said.replace(" ", "T")}Z`);
	return Number.isNaN(moment) ? "" : dayIn(moment / 1000, zone);
}

export function plan(
	source: Source,
	choices: Choices,
	here: Pick<Records, "sites" | "placements" | "sponsors">,
	highest: Partial<Record<Made, number>>,
	now: number,
): Plan {
	const rows: Plan["rows"] = { sites: [], placements: [], sponsors: [], creatives: [], orders: [], flights: [] };
	const [used, left, pictures]: [Remark[], Remark[], Fetching[]] = [[], [...source.left], []];
	// Each record is checked by the same rules as one from a form, against what is here and what comes before it.
	const all = {
		...here,
		sites: [...here.sites],
		emails: here.sites.filter(isAnEmail),
		placements: [...here.placements],
		sponsors: [...here.sponsors],
		creatives: [],
		orders: [],
		flights: [],
		mentions: [],
	} as unknown as Records;
	const ids = Object.fromEntries(MADE.map((table) => [table, new Map<string, number>()])) as Record<Made, Map<string, number>>;

	/** Add a record. What is in `optional` is left out of it, and said, when it can't be stored. */
	const add = (table: Made, ref: string, what: string, values: Values, optional: Record<string, string> = {}): Row | null => {
		const tried = (some: string[]): Row | Problem => {
			try {
				return clean(table as Table, { ...values, ...Object.fromEntries(some.map((name) => [name, ""])) }, all);
			} catch (error) {
				if (error instanceof Problem) return error;
				throw error;
			}
		};
		const extra = Object.keys(optional).filter((name) => values[name]);
		let row = tried([]);
		for (const without of [...extra.map((name) => [name]), extra]) {
			if (!(row instanceof Problem) || without.length === 0) break;
			const next = tried(without);
			if (next instanceof Problem) continue;
			row = next;
			for (const name of without) left.push({ what: `The ${optional[name]} of ${what}`, why: `“${String(values[name]).slice(0, 80)}” can’t be used here.` });
		}
		if (row instanceof Problem) {
			left.push({ what, why: row.message });
			return null;
		}
		const id = (highest[table] ?? 0) + rows[table].length + 1;
		const made = { id, ...row };
		rows[table].push(made);
		(all[table] as unknown[]).push(table === "sites" ? toSite(made as unknown as SiteRow) : made);
		ids[table].set(ref, id);
		return row;
	};
	/** A name or key nothing else has yet. */
	const free = (name: string, taken: (name: string) => boolean, more: (at: number) => string): string => {
		if (!taken(name)) return name;
		for (let at = 2; ; at++) if (!taken(name + more(at))) return name + more(at);
	};

	for (const one of source.sites) {
		if (one.here) {
			ids.sites.set(one.ref, one.here);
			continue;
		}
		const found = here.sites.find((site) => one.domains.some((domain) => site.domains.includes(domain)));
		if (found) {
			ids.sites.set(one.ref, found.id);
			used.push({ what: `Site “${found.name}”`, why: "It has the same domain. Its settings stay as they are." });
			continue;
		}
		const key = free(
			asKey(one.name, "site"),
			(name) => all.sites.some((site) => site.key === name),
			(at) => `-${at}`,
		);
		const pages = source.pages.filter((page) => page.site === one.ref);
		add("sites", one.ref, `Site “${one.name}”`, {
			name: one.name,
			key,
			domains: one.domains.join(" "),
			time_zone: choices.time_zone,
			pages: writePages(pages),
		});
	}
	const siteOf = (ref: string) => all.sites.find((site) => site.id === ids.sites.get(ref));

	for (const one of source.placements) {
		const site = siteOf(one.site);
		const what = `Placement “${one.name}”`;
		if (!site) {
			left.push({ what, why: "Its site isn’t imported." });
			continue;
		}
		const found = here.placements.find((each) => (one.here ? each.id === one.here : each.site_id === site.id && each.key === one.key));
		if (found) {
			ids.placements.set(one.ref, found.id);
			used.push({
				what: `Placement “${found.name}”`,
				why: one.here ? `It is on ${site.name}, and stays as it is.` : `${site.name} has one with the same key, ${found.key}. It stays as it is.`,
			});
			continue;
		}
		const key = free(
			one.key,
			(name) => all.placements.some((each) => each.site_id === site.id && each.key === name),
			(at) => `-${at}`,
		);
		const many = all.placements.filter((each) => each.site_id === site.id).map((each) => each.name);
		const name = free(
			one.name,
			(each) => many.includes(each),
			(at) => ` (${at})`,
		);
		add("placements", one.ref, what, { site_id: site.id, key, name, formats: one.formats.join(","), sizes: one.sizes.join(",") });
	}

	for (const one of source.sponsors) {
		const found = here.sponsors.find((each) => sameName(each.name, one.name.trim()));
		if (found && !found.archived) {
			ids.sponsors.set(one.ref, found.id);
			used.push({ what: `Sponsor “${found.name}”`, why: "You have one with the same name. The orders and creatives in the file go under it." });
			continue;
		}
		const name = free(
			one.name.trim(),
			(each) => all.sponsors.some((other) => sameName(other.name, each)),
			(at) => ` (${at})`,
		);
		add("sponsors", one.ref, said(one.at, `Sponsor “${one.name}”`), { ...one, name }, { website: "website" });
	}

	for (const one of source.creatives) {
		const what = said(one.at, `Creative “${one.name || one.title || one.desc || one.ref}”`);
		const { ref, sponsor, img, icon, ...words } = one;
		if (!add("creatives", ref, what, { ...words, sponsor_id: ids.sponsors.get(sponsor) })) continue;
		for (const [name, said] of [
			["img", img],
			["icon", icon],
		] as const) {
			if (said === "") continue;
			const whole = said.startsWith("//") ? `https:${said}` : said;
			const url = /^https?:\/\//i.test(whole) ? whole : choices.pictures && `${choices.pictures.replace(/\/+$/, "")}/${encodeURIComponent(whole)}`;
			if (URL.canParse(url)) pictures.push({ creative: ids.creatives.get(ref) as number, name, url });
			else left.push({ what: `The picture of ${what}`, why: "Write in the form where Revive’s pictures are, or choose it here afterwards." });
		}
	}

	const [today, zone] = [dayIn(now, choices.time_zone), choices.time_zone];
	const orders = new Map<string, Pick<Order, "starts" | "ends">>();
	for (const one of source.orders) {
		const what = said(one.at, `Order “${one.name || source.sponsors.find((each) => each.ref === one.sponsor)?.name || one.ref}”`);
		const its = source.flights.filter((each) => each.order === one.ref);
		const ends = dayOf(one.ends, zone);
		// Without a first day, its first flight's. A file that has neither says it is running now.
		const starts =
			dayOf(one.starts, zone) ||
			its
				.map((each) => dayOf(each.starts, zone))
				.filter(Boolean)
				.sort()[0] ||
			(ends !== "" && ends < today ? ends : today);
		const { ref, sponsor, ...values } = one;
		const made = add(
			"orders",
			ref,
			what,
			{ ...values, sponsor_id: ids.sponsors.get(sponsor), starts, ends, due: dayOf(one.due, zone), currency: one.currency || choices.currency },
			{ amount: "price", payment: "payment state", reference: "reference" },
		);
		if (made) orders.set(ref, { starts, ends });
	}

	let named = 0;
	for (const one of source.flights) {
		const placement = all.placements.find((each) => each.id === ids.placements.get(one.placement)) as Placement | undefined;
		const order = all.orders.find((each) => each.id === ids.orders.get(one.order)) as Order | undefined;
		const sponsor = (all.sponsors as Sponsor[]).find((each) => each.id === order?.sponsor_id);
		const what = said(one.at, `Flight of “${order?.name || sponsor?.name || one.order}” in ${placement?.name ?? one.placement}`);
		const ads = one.ads.flatMap(({ creative, turns }) => (ids.creatives.has(creative) ? [{ creative: ids.creatives.get(creative) as number, turns }] : []));
		const missing = !order ? "Its order" : !placement ? "Its placement" : ads.length === 0 ? "Its creative" : "";
		if (missing) {
			left.push({ what, why: `${missing} isn’t imported.` });
			continue;
		}
		const [first, ...more] = ads;
		const days = orders.get(one.order) as Pick<Order, "starts" | "ends">;
		const site = all.sites.find((each) => each.id === placement?.site_id);
		const lost = [...one.lost];
		const unknown = [...one.pages, ...one.except].filter((key) => !site?.pages.some((page) => page.key === key));
		if (unknown.length > 0)
			lost.push(
				`${unknown.slice(0, 3).join(", ")} ${unknown.length > 1 ? "aren’t pages" : "isn’t a page"} on ${site?.name}’s list yet, so add ${unknown.length > 1 ? "them" : "it"} there`,
			);
		const values = {
			...{ order_id: order?.id, placement_id: placement?.id, creative_id: first.creative, turns: first.turns, more: writeMore(more) },
			...{ tier: one.tier, voice: one.voice ?? 0, share: one.share, goal: one.goal, enabled: one.enabled && lost.length === 0 },
			...{ starts: dayOf(one.starts, zone) || days.starts, ends: dayOf(one.ends, zone) || (one.starts === "" ? days.ends : "") },
			...{ pages: one.pages.join(","), except_pages: one.except.join(","), devices: one.devices.join(","), weekdays: one.weekdays.join(","), hours: one.hours },
		};
		if (!add("flights", one.ref, what, values)) continue;
		if (lost.length > 0) left.push({ what, why: `It comes turned off, because this can’t be kept as it was: ${lost.join("; ")}.` });
		else if (!one.enabled) left.push({ what, why: "It comes turned off, as it was." });
		if ([...one.pages, ...one.except].some((key) => !key.startsWith("/"))) named++;
	}
	if (named > 0)
		left.push({
			what: `${named} ${named === 1 ? "flight" : "flights"}`,
			why: `${named === 1 ? "It is" : "They are"} ${NEEDS_PAGE}. Until it does, they don’t show.`,
		});
	return {
		...{ rows, used, left, pictures },
		asks: {
			currency: source.orders.some((one) => one.amount !== "" && one.currency === ""),
			pictures: source.creatives.some((one) => one.img !== "" && !/^(https?:)?\/\//i.test(one.img)),
		},
	};
}
