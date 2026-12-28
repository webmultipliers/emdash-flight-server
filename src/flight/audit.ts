/**
 * The audit: whether a booking got the part of the views it was sold, and why
 * not, day by day. It looks back and only says what the counts and the change
 * log hold. It forecasts nothing, changes nothing and proposes nothing.
 *
 * How a day was split is asked of explain() (engine.ts), with the bookings as
 * they were then. Requests are counted for a placement, not for each page, so
 * what is only for some pages, devices, countries or hours is an estimate, and
 * is named as one.
 *
 * Everything but audit() is pure.
 */

import { EACH_AD } from "./ads.ts";
import { type Candidate, compete, explain, type Fills, spentBy, stepsOf, voiceOf } from "./engine.ts";
import { type Moved, movedSql } from "./moved.ts";
import { kindFits, shared, SOLD } from "./orders.ts";
import { AIMS, type Aims, opens, parts, rulesOf, someone } from "./pages.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import { addDays, dayIn, hourIn, leftThisHour, weekday } from "./time.ts";
import { asWords, t, told } from "./words.ts";

/** Why a day went as it did. */
export type Why =
	| "paused"
	| "draft"
	| "off"
	| "site-off"
	| "placement-off"
	| "quiet"
	| "missing"
	| "goal"
	| "pace"
	| "ceiling"
	| "unlike"
	| "crowd"
	| "aimed"
	| "full"
	| "rival"
	| "own"
	| "consent"
	| "hidden"
	| "spare"
	| "unknown";

/** Kept from showing, whatever else happened that day. */
const STOPPED: Why[] = ["paused", "draft", "off", "site-off", "placement-off", "quiet", "missing", "goal", "full"];

/** How what it got stands to what it was sold. Loose is a part that can't be told, because requests aren't counted by page. */
export type Verdict = "as" | "more" | "less" | "early" | "loose";

export interface AuditDay {
	day: string;
	/** How often its placement was asked for. */
	asked: number;
	served: number;
	/** Its part of those, from 0 to 1: what it should have been, and what it was. Null when nothing was asked for. */
	due: number;
	got: number | null;
	/** What the rules gave it, with everyone who was there: less than its due where too much was sold, more where nobody took the rest. */
	part: number;
	why: Why[];
}

export interface Audited {
	flight: number;
	order: number;
	placement: number;
	site: number;
	from: string;
	to: string;
	/** The shares of voice it was sold on these days, in percent: the least and the most. Null for one that splits what is left. */
	sold: [number, number] | null;
	/** Whether it was for some pages, devices or countries, and whether for some hours of the day. */
	aimed: boolean;
	timed: boolean;
	asked: number;
	served: number;
	due: number;
	got: number;
	verdict: Verdict;
	/** The most frequent first, each with its days, and the other sponsors in it. */
	reasons: { why: Why; days: number; sponsors: string[] }[];
	days: AuditDay[];
}

export interface FlightThen extends Aims {
	id: number;
	order_id: number;
	placement_id: number;
	tier: string;
	voice: number;
	share: number;
	goal: number;
	starts: string;
	ends: string;
	enabled: number;
}

export interface OrderThen {
	id: number;
	sponsor_id: number;
	sponsor: string;
	kind: string;
	status: string;
	starts: string;
	ends: string;
	whole: number;
	/** When it was made. */
	made: number;
}

export interface Logged {
	at: number;
	record: string;
	record_id: number;
	what: string;
	/** What it moved, as data (moved.ts). Empty for nothing the audit reads, and for a line from before 0.99.13. */
	moved?: string;
}

export interface Facts {
	/** The flights to look at. */
	about: number[];
	/** The first and the last day, both over. */
	from: string;
	to: string;
	/** Holds is whether its ads with another company's code wait for the reader's consent. */
	site: { id: number; enabled: number; time_zone: string; holds?: number };
	placements: ({ id: number; enabled: number } & Partial<Fills>)[];
	/** Every flight of those placements that could show on these days, and their orders, as they are now. */
	flights: FlightThen[];
	orders: OrderThen[];
	/** What each sponsor with a category sells. */
	categories: { id: number; categories: string }[];
	/** What was changed since the first day, the newest first. */
	changes: Logged[];
	requests: { day: string; placement_id: number; requests: number; filled: number }[];
	totals: { day: string; placement_id: number; flight_id: number; served: number }[];
	/** More days on which another placement of the site was asked for. */
	busy?: string[];
	/** What the flights with a goal had served before the first day. */
	before: { flight_id: number; served: number }[];
	/** What was over the most one ad counts in a day. */
	ceiling: { day: string; flight_id: number; reason?: string }[];
	/** The days on which a reader's browser had been asked not to show its sponsor. */
	hidden: { day: string; flight_id: number }[];
	/** The flights with an ad that a reader has to let another company in for, as their ads are now. */
	needing?: number[];
	/** A flight, or an order, as someone tries it (trial.ts): so on every day, whatever the change log says. */
	tried?: { flight?: { id: number } & Partial<FlightThen>; order?: { id: number } & Partial<OrderThen> };
}

/** The longest an audit looks back, in days. */
export const MOST_BACK = 366;
/** The most bookings one report audits. */
export const MOST_AUDITED = 200;
/** With fewer requests than this, chance says more than any share. */
const FEW = 50;

/** What older lines of the change log call a field (LABELS in store.ts). An old line is never rewritten, so a new name for one is added here beside the old. */
export const FLIGHT_WORDS: Partial<Record<keyof FlightThen, string>> = {
	placement_id: "placement",
	tier: "tier",
	voice: "share of voice",
	share: "share",
	goal: "goal",
	starts: "first day",
	ends: "last day",
	pages: "pages",
	except_pages: "pages left out",
	devices: "devices",
	countries: "countries",
	regions: "regions",
	cities: "cities",
	languages: "languages",
	sources: "where readers come from",
	data: "readers who ask for less data",
	weekdays: "weekdays",
	hours: "hours",
	clock: "whose clock its hours are on",
};
export const PLACEMENT_WORDS: Partial<Record<keyof Fills, string>> = {
	fill_1: "what fills it first",
	fill_2: "what fills it second",
	fill_3: "what fills it third",
};
export const ORDER_WORDS: Partial<Record<keyof OrderThen, string>> = { kind: "kind", status: "status", starts: "first day", ends: "last day" };

/** A record as it was before a line of the change log: by its data where it has some, and by its words where it is older. */
export function undone<T extends object>(record: T, { what, moved }: Pick<Logged, "what" | "moved">, words: Partial<Record<keyof T, string>>): T {
	const before = { ...record } as Record<string, unknown>;
	if (moved) {
		for (const [name, [old]] of Object.entries(JSON.parse(moved) as Moved)) if (name in before) before[name] = old;
		return before as T;
	}
	for (const [field, word] of Object.entries(words)) {
		const [found, old = ""] = new RegExp(`(?:^|, )${word} from (?:“([^”]*)”|empty) to `, "i").exec(what) ?? [];
		if (found !== undefined) before[field] = typeof before[field] === "number" ? Number(old) : old;
	}
	const turned = /(?:^|, )turned (on|off)(?:,|$)/i.exec(what);
	if (turned && "enabled" in before) before.enabled = turned[1] === "on" ? 0 : 1;
	if ("holds" in before) {
		const [found, not] = /(?:^|, )ads with other companies’ code (no longer )?wait for consent/i.exec(what) ?? [];
		if (found !== undefined) before.holds = not ? 1 : 0;
	}
	if ("status" in before) {
		if (what === "Paused") before.status = "authorized";
		else if (what === "Resumed") before.status = "paused";
		else if (what.startsWith("Authorized, because")) before.status = "draft";
	}
	return before as T;
}

/** An hour of a site's calendar as a number that goes on from day to day. */
const hourOf = (day: string, hour = 0): number => (Date.parse(day) / 86400000) * 24 + hour;
/** The first hour a change counts for: its own, or the next one when most of it was over. */
const since = (at: number, zone: string): number => hourOf(dayIn(at, zone), hourIn(at, zone)) + (leftThisHour(at, zone) < 1800 ? 1 : 0);

/** A record at any hour, from how it is now and what was changed. */
function remembered<T extends object>(now: T, changes: Logged[], zone: string, words: Partial<Record<keyof T, string>>) {
	const kept: { from: number; is: T }[] = [];
	let is = now;
	for (const line of changes) {
		kept.push({ from: since(line.at, zone), is });
		is = undone(is, line, words);
	}
	return {
		at: (hour: number): T => kept.find((one) => one.from <= hour)?.is ?? is,
		/** The days it was changed on, and everything it was. */
		changed: kept.map((one) => Math.floor(one.from / 24)),
		was: [...kept.map((one) => one.is), is],
	};
}

/** The same, where someone tries this record another way. */
function trying<T extends object>(its: ReturnType<typeof remembered<T>>, id: number, tried?: { id: number } & Partial<T>): ReturnType<typeof remembered<T>> {
	return tried?.id === id ? { ...its, at: (hour) => ({ ...its.at(hour), ...tried }), was: its.was.map((one) => ({ ...one, ...tried })) } : its;
}

/** Whether it was for some of its placement's requests only, which nobody counted apart. Hours on the site's clock are known. */
const isAimed = (one: FlightThen): boolean =>
	AIMS.some((name) => !["weekdays", "hours", "clock"].includes(name) && one[name] !== "") || (one.clock === "reader" && one.hours + one.weekdays !== "");

/** A placement's steps when nothing is sold: house ads, where nobody says. */
const filled = <T extends Partial<Fills>>(one: T): T & Fills => ({ ...one, fill_1: one.fill_1 ?? "house", fill_2: one.fill_2 ?? "", fill_3: one.fill_3 ?? "" });

/** What each of some flights got on each day, against what it was sold. One that was never due on these days isn't in it. */
export function audited(facts: Facts): Audited[] {
	const { site, from, to } = facts;
	const zone = site.time_zone;
	const log = new Map<string, Logged[]>();
	for (const one of facts.changes) {
		const key = `${one.record} ${one.record_id}`;
		log.set(key, [...(log.get(key) ?? []), one]);
	}
	const logOf = (record: string, id: number) => log.get(`${record} ${id}`) ?? [];
	const orders = new Map(
		facts.orders.map((one) => [one.id, { ...one, ...trying(remembered(one, logOf("order", one.id), zone, ORDER_WORDS), one.id, facts.tried?.order) }]),
	);
	const flights = facts.flights.flatMap((one) => {
		const order = orders.get(one.order_id);
		// One that was booked with its order has no line of its own.
		const made = logOf("flight", one.id).find((each) => each.what === "Added")?.at ?? order?.made ?? 0;
		const tried = facts.tried?.flight?.id === one.id;
		const its = trying(remembered(one, logOf("flight", one.id), zone, FLIGHT_WORDS), one.id, facts.tried?.flight);
		return order ? [{ id: one.id, now: one, order, made: tried ? 0 : since(made, zone), ...its }] : [];
	});
	type Known = (typeof flights)[number];
	const open = remembered(site, logOf("site", site.id), zone, {});
	const placements = new Map(facts.placements.map((one) => [one.id, remembered(filled(one), logOf("placement", one.id), zone, PLACEMENT_WORDS)]));

	const totals = new Map(facts.totals.map((one) => [`${one.day} ${one.placement_id} ${one.flight_id}`, one.served]));
	const byDay = new Map<string, Facts["totals"]>();
	for (const one of facts.totals) byDay.set(one.day, [...(byDay.get(one.day) ?? []), one]);
	const asked = new Map(facts.requests.map((one) => [`${one.day} ${one.placement_id}`, one]));
	const busy = new Set([...facts.requests.filter((one) => one.requests > 0), ...facts.totals].map((one) => one.day).concat(facts.busy ?? []));
	const over = new Set(facts.ceiling.map((one) => `${one.day} ${one.flight_id} ${!one.reason || one.reason === "over-hour" ? "ceiling" : one.reason}`));
	const needing = new Set(facts.needing);
	const unwanted = new Set(facts.hidden.map((one) => `${one.day} ${one.flight_id}`));
	const sells = new Map(facts.categories.map((one) => [one.id, parts(one.categories)]));
	const neighbor = ({ sponsor_id: sponsor, whole }: OrderThen) => ({ sponsor, whole: whole === 1, categories: sells.get(sponsor) ?? [] });

	const days: string[] = [];
	for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
	// What each flight with a goal had served when a day began.
	const served = new Map(facts.before.map((one) => [one.flight_id, one.served]));
	const begun = new Map<string, Map<number, number>>();
	for (const day of days) {
		begun.set(day, new Map(served));
		for (const one of byDay.get(day) ?? []) served.set(one.flight_id, (served.get(one.flight_id) ?? 0) + one.served);
	}

	const candidate = (one: Known, hour: number, day: string, itself: boolean): Candidate => {
		const [flight, order] = [one.at(hour), one.order.at(hour)];
		return {
			id: one.id,
			order: flight.order_id,
			creative: one.id,
			tier: flight.tier,
			voice: flight.voice,
			share: flight.share,
			...shared(flight, order),
			rules: rulesOf(flight),
			// What it was sold is asked, not what its own goal left of it.
			spent: !itself && flight.goal > 0 && (begun.get(day)?.get(one.id) ?? 0) >= flight.goal ? "goal" : null,
			problems: kindFits(flight.tier, order.kind) ? [] : ["kind"],
		};
	};
	const runs = (one: Known, hour: number): boolean => one.made <= hour && one.at(hour).enabled === 1 && one.order.at(hour).status === "authorized";

	// Bookings alike ask the same thing of the same hour.
	const asking = new Map<string, Map<number, number>>();
	const chanceOf = (one: Known, near: Known[], hour: number, day: string): number => {
		const flight = one.at(hour);
		const { pages, ...its } = someone(rulesOf(flight));
		const on = runs(one, hour) && flight.goal === 0;
		const key = `${flight.placement_id} ${hour} ${JSON.stringify([pages, its])} ${on ? "" : one.id}`;
		let chances = asking.get(key);
		if (!chances) {
			const there = near.filter((each) => each === one || (each.at(hour).placement_id === flight.placement_id && runs(each, hour)));
			// A page that is any page, and also the ones this booking is for.
			const clock = (hour % 24) + weekday(day) * 24;
			const visit = { ...its, keys: ["?", ...pages], sizes: [], hour: clock, local: clock };
			chances = explain(
				there.map((each) => candidate(each, hour, day, each === one)),
				day,
				visit,
				[],
				stepsOf(placements.get(flight.placement_id)?.at(hour) ?? filled({})),
			).chances;
			asking.set(key, chances);
		}
		return chances.get(one.id) ?? 0;
	};

	const look = (one: Known): Audited | null => {
		const placement = one.now.placement_id;
		const near = flights.filter((each) => each.was.some((was) => was.placement_id === placement));
		const hourly = near.some((each) => each.was.some((was) => was.hours !== ""));
		const changed = new Set([one, ...near].flatMap((each) => [...each.changed, ...each.order.changed, Math.floor(each.made / 24)]));
		for (const each of [open, placements.get(placement)]) for (const day of each?.changed ?? []) changed.add(day);
		const voices: number[] = [];
		const found: (AuditDay & { count: number; sponsors: string[] })[] = [];
		let [aimed, timed, loose, split] = [false, false, false, false];

		for (const day of days) {
			// Where nothing changes in a day, one hour stands for all of them.
			const hours = hourly || changed.has(hourOf(day) / 24) ? Array.from({ length: 24 }, (_, hour) => hour) : [12];
			const why = new Set<Why>();
			let [due, part, spare, crowd, held] = [0, 0, false, false, false];
			let ran = false;
			for (const clock of hours) {
				const hour = hourOf(day, clock);
				const [flight, order] = [one.at(hour), one.order.at(hour)];
				const { starts, ends } = shared(flight, order);
				if (
					hour < one.made ||
					flight.placement_id !== placement ||
					day < starts ||
					(ends !== "" && day > ends) ||
					["completed", "cancelled"].includes(order.status)
				)
					continue;
				if (flight.hours !== "") timed = true;
				if (!opens(flight, weekday(day) * 24 + clock)) continue;
				ran = true;
				if (order.status !== "authorized") why.add(order.status === "paused" ? "paused" : "draft");
				if (flight.enabled !== 1) why.add("off");
				if (open.at(hour).enabled !== 1) why.add("site-off");
				if (placements.get(flight.placement_id)?.at(hour).enabled === 0) why.add("placement-off");
				const voice = voiceOf(flight);
				const chance = chanceOf(one, near, hour, day);
				const others = near.filter((each) => each !== one && each.at(hour).placement_id === flight.placement_id && runs(each, hour) && isAimed(each.at(hour)));
				part += chance / hours.length;
				if (isAimed(flight)) aimed = true;
				if (open.at(hour).holds === 1 && needing.has(one.id)) held = true;
				// Where a reader didn't let its company in, a tag took nothing.
				if (near.some((each) => each.at(hour).tier === "network" && each.at(hour).placement_id === flight.placement_id && runs(each, hour))) spare = true;
				if (voice > 0) {
					voices.push(voice);
					due += voice / 100 / hours.length;
					if (chance < voice / 100 - 0.001 && runs(one, hour)) crowd = true;
					if (chance > voice / 100 + 0.001) spare = true;
					if (others.reduce((sum, each) => sum + voiceOf(each.at(hour)), voice) > 100) why.add("aimed");
				} else {
					split = true;
					due += chance / hours.length;
					if (chance === 0) why.add("full");
					if (others.length > 0) loose = true;
				}
			}
			if (!ran) continue;

			const here = asked.get(`${day} ${placement}`);
			const all = (byDay.get(day) ?? []).filter((each) => each.placement_id === placement).reduce((sum, each) => sum + each.served, 0);
			const its = totals.get(`${day} ${placement} ${one.id}`) ?? 0;
			// Where nobody counted requests yet, what was served stands for them. Drawn and never counted says nothing.
			const count = here ? (all === 0 && here.filled > 0 ? 0 : here.requests) : all;
			const got = count === 0 ? null : here ? ((all === 0 ? 0 : its / all) * Math.min(here.filled, here.requests)) / here.requests : its / all;
			if (!here?.requests && all === 0 && !why.has("site-off") && !why.has("placement-off")) why.add(busy.has(day) ? "missing" : "quiet");
			const less = got !== null && got < due;
			const flight = one.at(hourOf(day, 23));
			const then = begun.get(day)?.get(one.id) ?? 0;
			const { ends } = shared(flight, one.order.at(hourOf(day, 23)));
			const spent = spentBy({ goal: flight.goal, served: then + its, last_day: day, last_served: its }, ends, day, flight.weekdays);
			if (then >= flight.goal && flight.goal > 0) why.add("goal");
			else if (spent && less) why.add(spent);
			for (const reason of ["ceiling", "unlike"] as const) if (over.has(`${day} ${one.id} ${reason}`)) why.add(reason);
			if (crowd && less) why.add("crowd");
			if (less && held) why.add("consent");
			if (less && unwanted.has(`${day} ${one.id}`)) why.add("hidden");
			if (spare && got !== null && got > due) why.add("spare");
			const sponsors: string[] = [];
			if (less) {
				const mine = one.order;
				for (const other of byDay.get(day) ?? []) {
					const known = other.served > 0 && other.flight_id !== one.id ? flights.find((each) => each.id === other.flight_id) : undefined;
					if (!known) continue;
					if (other.placement_id === placement) {
						if (known.now.order_id === mine.id) why.add("own");
					} else if (known.order.sponsor_id !== mine.sponsor_id && (mine.whole || known.order.whole || compete(neighbor(mine), neighbor(known.order)))) {
						why.add("rival");
						sponsors.push(known.order.sponsor);
					}
				}
			}
			found.push({ day, asked: count, served: its, due, got, part, why: [...why], count, sponsors });
		}
		if (found.length === 0) return null;

		const many = found.reduce((sum, each) => sum + each.count, 0);
		const wanted = found.reduce((sum, each) => sum + each.due * each.count, 0);
		const had = found.reduce((sum, each) => sum + (each.got ?? 0) * each.count, 0);
		// What a fair draw gives by chance, and a little for what was drawn and never counted. Hours aren't all as busy.
		const chance = 2.6 * Math.sqrt(found.reduce((sum, each) => sum + each.due * (1 - Math.min(1, each.due)) * each.count, 0));
		const slack = Math.max(chance, wanted * (timed ? 0.5 : 0.03));
		const verdict: Verdict = many < FEW ? "early" : had > wanted + slack ? "more" : had >= wanted - slack ? "as" : aimed || loose ? "loose" : "less";
		const counts = (why: Why) => STOPPED.includes(why) || (verdict === "more" && why === "spare") || (["less", "loose"].includes(verdict) && why !== "spare");
		const reasons = [...new Set(found.flatMap((each) => each.why))]
			.filter(counts)
			.map((why) => {
				const its = found.filter((each) => each.why.includes(why));
				return { why, days: its.length, sponsors: why === "rival" ? [...new Set(its.flatMap((each) => each.sponsors))] : [] };
			})
			.sort((a, b) => b.days - a.days);
		if (verdict === "less" && reasons.length === 0) reasons.push({ why: "unknown", days: found.length, sponsors: [] });
		return {
			...{ flight: one.id, order: one.order.id, placement, site: site.id, from: found[0].day, to: found[found.length - 1].day },
			sold: split ? null : [Math.min(...voices), Math.max(...voices)],
			...{ aimed, timed, asked: many, served: found.reduce((sum, each) => sum + each.served, 0) },
			...{ due: many > 0 ? wanted / many : 0, got: many > 0 ? had / many : 0, verdict, reasons },
			days: found.map(({ count: _, sponsors: __, ...each }) => each).reverse(),
		};
	};
	return facts.about.flatMap((id) => {
		const one = flights.find((each) => each.id === id);
		const its = one && look(one);
		return its ? [its] : [];
	});
}

/** Each reason, for the operator. */
const SAYS: Record<Why, string> = {
	paused: "Its order was paused",
	draft: "Its order was still a draft",
	off: "It was turned off",
	"site-off": "The website was turned off in Flight",
	"placement-off": "Its placement was turned off",
	quiet: "No page of the website asked for an ad",
	missing: "Its placement asked for nothing, and others on the website did",
	goal: "Its goal was reached",
	pace: "It had that day’s part of its goal",
	unlike: "Some of it didn’t look like readers, and was taken out of the counts",
	ceiling: "It reached the most that counts in a day or an hour, and what was over it isn’t counted",
	crowd: "More than 100% was sold, so everyone got less",
	aimed: "Bookings for some pages, devices or countries only were sold on top",
	full: "All of it was sold to others, so nothing was left to split",
	rival: "A sponsor it is never beside was on the website",
	consent: "It waits for readers to agree to another company’s code, and not all of them did",
	hidden: "Readers had asked their browser not to show this sponsor",
	own: "Another flight of its order showed there",
	spare: "Nobody else took the rest",
	unknown: "Nothing that was kept says why. The ad inspector shows what happens now",
};
/** The same for the sponsor, who never learns who else there was. */
const TELLS: Record<Why, string> = asWords({
	paused: "Your booking was paused",
	draft: "Your booking wasn’t confirmed yet",
	off: "Your ad was turned off",
	"site-off": "The website showed no ads",
	"placement-off": "This spot was turned off",
	quiet: "No visit to a page with this spot was recorded",
	missing: "No visit to a page with this spot was recorded",
	goal: "You had all the times served that you booked",
	pace: "You had that day’s part of what you booked",
	unlike: "Some didn’t look like readers",
	ceiling: "It reached the most that counts in a day or an hour",
	crowd: "The spot was shared with more advertisers than it had room for",
	aimed: "The spot was shared with more advertisers on some pages",
	full: "Nothing was left to share",
	rival: "An advertiser yours is never shown beside was on the website",
	consent: "Your ad loads files from another company, and not every reader agreed to that",
	hidden: "Some readers chose not to see your ads",
	own: "Another of your ads showed there",
	spare: "Part of the spot wasn’t sold, and you had it too",
	unknown: "The website can tell you more",
});

/** The words for a reason. The operator is told which sponsors were in it. */
export function sayWhy(why: Why, names: string[] = []): string {
	return names.length > 0
		? `${names.join(", ")} ${names.length > 1 ? "were on the website, and are" : "was on the website, and is"} never beside it`
		: SAYS[why];
}
const sayDays = (days: number): string => (days === 1 ? t`1 day` : t`${days} days`);

/** All of a booking's reasons in a line. */
export const sayReasons = ({ reasons }: Audited): string =>
	reasons.map(({ why, days, sponsors }) => `${sayWhy(why, sponsors)}${why === "unknown" ? "" : ` (${sayDays(days)})`}`).join(". ");
/** The same for its sponsor. */
export const tellReasons = ({ reasons }: Audited): string =>
	reasons.map(({ why, days }) => `${told(TELLS[why])}${why === "unknown" ? "" : ` (${sayDays(days)})`}`).join(". ");

export const VERDICTS: Record<Verdict, string> = asWords({
	as: "As sold",
	more: "More than sold",
	less: "Less than sold",
	early: "Too few views yet",
	loose: "Can’t be told",
});

/**
 * What came of a booking, in words. With hours of its own, anything from half to one and a half times its part counts
 * as sold, because no two hours are as busy. So that is said as the estimate it is.
 */
export const sayVerdict = ({ verdict, timed }: Pick<Audited, "verdict" | "timed">): string =>
	`${told(VERDICTS[verdict])}${verdict === "as" && timed ? t` (estimate)` : ""}`;

const share = (part: number): string => `${Math.round(part * 1000) / 10}%`;

/** What a booking was sold, in a few words. */
export function saySold({ sold, aimed, timed }: Audited): string {
	if (!sold) return t`Splits the rest`;
	const voice = sold[0] === sold[1] ? `${sold[0]}%` : t`${sold[0]}% to ${sold[1]}%`;
	return aimed ? t`${voice}, where it is for` : timed ? t`${voice} in its hours` : voice;
}
/** The part that comes to of everything asked for, and the part it got. */
export const sayDue = (one: Pick<Audited, "due" | "aimed" | "timed" | "asked">): string =>
	one.asked === 0 ? "" : one.aimed ? t`${share(one.due)} at most` : `${share(one.due)}${one.timed ? t` (estimate)` : ""}`;
export const sayGot = (one: Pick<Audited, "got" | "asked">): string => (one.asked === 0 ? "" : share(one.got));

export const AUDIT_NOTE =
	"Its part of the times its placement was asked for an ad, on days that are over. A small difference is chance, because every view is drawn. For some pages, devices, countries or hours it is an estimate: requests are counted by placement, not by page. With hours of its own, anything from half to one and a half times its part is said to be as sold.";

/** What to audit: a flight, an order, or what ran on some days, of one sponsor or of all of them (0). */
export type About = { flight: number } | { order: number } | { sponsor: number; from: string; to: string };

/**
 * Audit some bookings, on days that are over. House ads aren't sold anything.
 * More is whether there were more bookings than one report audits.
 */
export async function audit(db: D1Database, about: About, now: number, sites?: number[]): Promise<{ all: Audited[]; more: boolean }> {
	await ready(db);
	const of =
		"flight" in about
			? "f.id = ?1"
			: "order" in about
				? "f.order_id = ?1"
				: "(?1 = 0 OR o.sponsor_id = ?1) AND (f.ends = '' OR f.ends >= ?2) AND f.starts <= ?3 AND (o.ends = '' OR o.ends >= ?2) AND o.starts <= ?3";
	const period = "from" in about ? about : null;
	const { results: asked } = await db
		.prepare(
			`SELECT f.id, f.placement_id, MAX(f.starts, o.starts) AS starts, s.id AS site, s.enabled, s.time_zone, s.holds
			FROM flights f JOIN orders o ON o.id = f.order_id JOIN placements p ON p.id = f.placement_id JOIN sites s ON s.id = p.site_id
			WHERE ${of} AND ${SOLD("f.tier")} AND o.status <> 'draft' ${sites ? `AND s.id IN ${listOf(sites)}` : ""} ORDER BY f.id DESC LIMIT ${MOST_AUDITED + 1}`,
		)
		.bind("flight" in about ? about.flight : "order" in about ? about.order : about.sponsor, ...(period ? [period.from, period.to] : []))
		.all<{ id: number; placement_id: number; starts: string; site: number; enabled: number; time_zone: string; holds: number }>();
	const some = asked.slice(0, MOST_AUDITED);
	const all: Audited[] = [];
	for (const site of [...new Map(some.map((one) => [one.site, { id: one.site, enabled: one.enabled, time_zone: one.time_zone, holds: one.holds }])).values()]) {
		const its = some.filter((one) => one.site === site.id);
		const yesterday = addDays(dayIn(now, site.time_zone), -1);
		const to = period && period.to < yesterday ? period.to : yesterday;
		const [first] = its.map((one) => one.starts).sort();
		const from = [period?.from ?? "", first, addDays(to, 1 - MOST_BACK)].sort().at(-1) as string;
		if (from > to) continue;
		const facts = await factsOf(
			db,
			site,
			its.map((one) => one.id),
			from,
			to,
		);
		all.push(...audited(facts));
	}
	return { all, more: asked.length > some.length };
}

/**
 * What an audit of some flights needs, and not more: a site can have a year of
 * counts for each of its flights. So the counts of other placements are read
 * only for whoever could have kept these ads away, and for flights with a goal.
 * A placement is one to read also when none of the flights is in it.
 */
export async function factsOf(db: D1Database, site: Facts["site"], about: number[], from: string, to: string, placement?: number): Promise<Facts> {
	const days = Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1 }, (_, index) => addDays(from, index));
	const every = JSON.stringify(days);
	const ids = JSON.stringify(about);
	const PLACES = "(SELECT id FROM placements WHERE site_id = ?1)";
	const COUNTS = "SELECT day, placement_id, flight_id, served FROM totals";
	const [placements, theirs, sponsors, needing] = await db.batch([
		db.prepare("SELECT id, enabled, fill_1, fill_2, fill_3 FROM placements WHERE site_id = ?1").bind(site.id),
		db
			.prepare("SELECT f.placement_id, o.sponsor_id, o.whole FROM flights f JOIN orders o ON o.id = f.order_id WHERE f.id IN (SELECT value FROM json_each(?1))")
			.bind(ids),
		db.prepare("SELECT id, categories FROM sponsors WHERE categories <> ''"),
		db
			.prepare(
				`SELECT f.id FROM flights f WHERE f.id IN (SELECT value FROM json_each(?1)) AND EXISTS (SELECT 1 FROM creatives c WHERE c.needs <> '' AND c.id IN (SELECT CAST(value AS INTEGER) FROM ${EACH_AD("f")}))`,
			)
			.bind(ids),
	]);
	const categories = sponsors.results as Facts["categories"];
	const its = theirs.results as { placement_id: number; sponsor_id: number; whole: number }[];
	const spots = JSON.stringify([...new Set([...(placement ? [placement] : []), ...its.map((one) => one.placement_id)])]);
	// Who is never beside one of them, by what each sponsor sells. Someone with whole pages is beside nobody.
	const sells = categories.map((one) => ({ sponsor: one.id, whole: false, categories: parts(one.categories) }));
	const mine = [...new Set(its.map((one) => one.sponsor_id))].flatMap((id) => sells.find((one) => one.sponsor === id) ?? []);
	const rivals = sells.filter((one) => mine.some((each) => compete(each, one))).map((one) => one.sponsor);
	const anyone = its.some((one) => one.whole === 1);

	const [requests, there, beside, ceiling, hidden] = await db.batch([
		// Each day and placement is found by its key, so nothing else is read.
		db
			.prepare(
				"SELECT r.day, r.placement_id, r.requests, r.filled FROM json_each(?1) d CROSS JOIN json_each(?2) p CROSS JOIN requests r ON r.day = d.value AND r.placement_id = p.value",
			)
			.bind(every, spots),
		db
			.prepare(
				"SELECT t.day, t.placement_id, t.flight_id, t.served FROM json_each(?1) d CROSS JOIN json_each(?2) p CROSS JOIN totals t ON t.day = d.value AND t.placement_id = p.value",
			)
			.bind(every, spots),
		anyone
			? db
					.prepare(
						"SELECT t.day, t.placement_id, t.flight_id, t.served FROM json_each(?2) d CROSS JOIN placements p CROSS JOIN totals t ON t.day = d.value AND t.placement_id = p.id WHERE p.site_id = ?1",
					)
					.bind(site.id, every)
			: db
					.prepare(
						`${COUNTS} WHERE flight_id IN (SELECT id FROM flights WHERE order_id IN (SELECT id FROM orders WHERE whole = 1 UNION SELECT id FROM orders WHERE sponsor_id IN (SELECT value FROM json_each(?4)))) AND day BETWEEN ?2 AND ?3 AND site_id = ?1`,
					)
					.bind(site.id, from, to, JSON.stringify(rivals)),
		db
			.prepare(
				"SELECT r.day, r.flight_id, r.reason FROM json_each(?2) d CROSS JOIN json_each(?3) f CROSS JOIN refused r ON r.day = d.value AND r.site_id = ?1 AND r.flight_id = f.value AND r.reason IN ('ceiling', 'unlike', 'over-hour') AND r.refused > 0",
			)
			.bind(site.id, every, ids),
		db
			.prepare(
				"SELECT h.day, h.flight_id FROM json_each(?2) d CROSS JOIN json_each(?3) f CROSS JOIN hidden_totals h ON h.day = d.value AND h.site_id = ?1 AND h.flight_id = f.value",
			)
			.bind(site.id, every, ids),
	]);
	const counted = [...there.results, ...beside.results] as Facts["totals"];
	const known = JSON.stringify([...new Set([...about, ...counted.map((one) => one.flight_id)])]);
	const [flights] = await db.batch([
		db
			.prepare(
				`SELECT id, order_id, placement_id, tier, voice, share, goal, starts, ends, enabled, ${AIMS.join(", ")} FROM flights
				WHERE id IN (SELECT value FROM json_each(?2)) OR (placement_id IN ${PLACES} AND ends = '') OR (placement_id IN ${PLACES} AND ends >= ?3)`,
			)
			.bind(site.id, known, from),
	]);
	const rows = flights.results as unknown as FlightThen[];
	const near = JSON.stringify(rows.map((one) => one.id));
	const their = JSON.stringify([...new Set(rows.map((one) => one.order_id))]);
	// A day starts at most 14 hours before it does in UTC.
	const start = Date.parse(from) / 1000 - 14 * 3600;
	const LOG = "SELECT id, at, record, record_id, what, moved FROM changes";
	// Days on which these placements were asked for nothing. Then it matters whether the rest of the site was.
	const asked = new Set([...(requests.results as Facts["requests"]).filter((one) => one.requests > 0), ...counted].map((one) => one.day));
	const silent = JSON.stringify(days.filter((day) => !asked.has(day)));
	const [orders, before, changes, busy, elsewhere] = await db.batch([
		db
			.prepare(
				`SELECT id, sponsor_id, COALESCE((SELECT name FROM sponsors WHERE id = o.sponsor_id), '') AS sponsor, kind, status, starts, ends, whole, COALESCE((SELECT MIN(at) FROM changes WHERE record = 'order' AND record_id = o.id), 0) AS made
				FROM orders o WHERE id IN (SELECT value FROM json_each(?1)) AND starts <= ?2 AND (ends = '' OR ends >= ?3 OR EXISTS (SELECT 1 FROM changes WHERE record = 'order' AND record_id = o.id AND at >= ?4))`,
			)
			.bind(their, to, from, start),
		db
			.prepare(
				"SELECT flight_id, SUM(served) AS served FROM totals WHERE flight_id IN (SELECT id FROM flights WHERE goal > 0 AND id IN (SELECT value FROM json_each(?1))) AND day < ?2 GROUP BY flight_id",
			)
			.bind(near, from),
		db
			.prepare(
				`SELECT at, record, record_id, what, moved FROM (
					${LOG} WHERE record = 'flight' AND record_id IN (SELECT value FROM json_each(?1)) AND at >= ?4
					UNION ALL ${LOG} WHERE record = 'order' AND record_id IN (SELECT value FROM json_each(?2)) AND at >= ?4
					UNION ALL ${LOG} WHERE record = 'placement' AND record_id IN ${PLACES.replace("?1", "?3")} AND at >= ?4
					UNION ALL ${LOG} WHERE record = 'site' AND record_id = ?3 AND at >= ?4
				) ORDER BY id DESC`,
			)
			.bind(near, their, site.id, start),
		db
			.prepare(
				`SELECT d.value AS day FROM json_each(?2) d WHERE EXISTS (SELECT 1 FROM placements p CROSS JOIN requests r ON r.day = d.value AND r.placement_id = p.id WHERE p.site_id = ?1 AND r.requests > 0)
				OR EXISTS (SELECT 1 FROM placements p CROSS JOIN totals t ON t.day = d.value AND t.placement_id = p.id WHERE p.site_id = ?1)`,
			)
			.bind(site.id, silent),
		// A goal counts everywhere, also where its flight was before it was moved.
		db
			.prepare(
				`${COUNTS} WHERE flight_id IN (SELECT id FROM flights f WHERE id IN (SELECT value FROM json_each(?4))
					AND (goal > 0 OR EXISTS (SELECT 1 FROM changes WHERE record = 'flight' AND record_id = f.id AND (${movedSql("goal")} OR what LIKE '%goal from %')))
					AND (placement_id IN (SELECT value FROM json_each(?5)) OR EXISTS (SELECT 1 FROM changes WHERE record = 'flight' AND record_id = f.id AND (${movedSql("placement_id")} OR what LIKE '%placement from %'))))
				AND day BETWEEN ?2 AND ?3 AND placement_id IN ${PLACES}`,
			)
			.bind(site.id, from, to, near, spots),
	]);
	const totals = new Map([...counted, ...(elsewhere.results as Facts["totals"])].map((one) => [`${one.day} ${one.placement_id} ${one.flight_id}`, one]));
	return {
		...{ about, from, to, site, flights: rows, categories },
		placements: placements.results as Facts["placements"],
		orders: orders.results as unknown as OrderThen[],
		changes: changes.results as unknown as Logged[],
		requests: requests.results as Facts["requests"],
		totals: [...totals.values()].sort((a, b) => a.day.localeCompare(b.day) || a.placement_id - b.placement_id || a.flight_id - b.flight_id),
		busy: (busy.results as { day: string }[]).map((one) => one.day),
		before: before.results as Facts["before"],
		ceiling: ceiling.results as Facts["ceiling"],
		hidden: hidden.results as Facts["hidden"],
		needing: (needing.results as { id: number }[]).map((one) => one.id),
	};
}
