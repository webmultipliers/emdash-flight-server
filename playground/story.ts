/**
 * The playground's made-up week: a website about bread, who booked what on it,
 * and its readers. Everything is decided by the server's own rules. The same
 * seed gives the same week, so the tests see what a visitor sees. Pure.
 */

import { type Audited, audited, type FlightThen, type OrderThen } from "../src/flight/audit.ts";
import { adOf, type Candidate, explain, pick, type Reason } from "../src/flight/engine.ts";
import { parts, type Visit } from "../src/flight/pages.ts";
import { type Priced, type Quote, quote } from "../src/flight/pricing.ts";
import { addDays, weekday } from "../src/flight/time.ts";

export const SITE = "The Daily Loaf";
export const PLACEMENT = "In the article";
/** The day on which the visitor books. */
export const TODAY = "2027-03-01";
/** How many readers come on a day. A round number, so that nobody takes it for a real one. */
export const READERS = 1000;
export const LONG = 7;

/** What an ad says. */
export interface Words {
	sponsored: string;
	desc: string;
	ctatext: string;
}

export interface Pack {
	name: string;
	voice: number;
	price: Priced;
}
const priced = (amount: number): Priced => ({
	...{
		amount,
		currency: "USD",
		days: LONG,
		placements: "1",
		newsletter_id: 0,
		post: "",
		post_price: null,
		issues_price: null,
		bundle: 0,
		seasons: "",
		rises: "",
		early_days: 21,
		early_percent: 10,
	},
});
export const PACKAGES: Pack[] = [
	{ name: "A slice", voice: 10, price: priced(7000) },
	{ name: "A quarter", voice: 25, price: priced(15000) },
	{ name: "The big piece", voice: 40, price: priced(22000) },
];
/** The Mondays a booking can start on. */
export const STARTS = ["2027-03-08", "2027-03-29"];

export interface Booking {
	/** Its place in PACKAGES. */
	pack: number;
	starts: string;
	words: Words;
}
export const FIRST: Booking = {
	pack: 1,
	starts: STARTS[0],
	words: { sponsored: "Acme Tools", desc: "Bread knives that stay sharp for years.", ctatext: "See the knives" },
};

const daysFrom = (starts: string): string[] => Array.from({ length: LONG }, (_, at) => addDays(starts, at));
export const priceOf = ({ pack, starts }: Pick<Booking, "pack" | "starts">): Quote => quote(PACKAGES[pack].price, daysFrom(starts), TODAY) as Quote;

export const YOU = 1;
/** Everyone with a booking, by its number. The first is the visitor. */
export interface Sponsor {
	id: number;
	name: string;
	/** What they were sold, as this page says it. */
	sold: string;
	ads: { creative: number; turns: number; words: Words }[];
}

export interface Story {
	days: string[];
	sponsors: Sponsor[];
	/** The records, as the server's database has them. */
	flights: FlightThen[];
	orders: OrderThen[];
	candidates: Candidate[];
}

/** The records of the week, with the visitor's booking among them. */
export function storyOf({ pack, starts, words }: Booking): Story {
	const days = daysFrom(starts);
	const { voice } = PACKAGES[pack];
	const said = (sponsored: string, desc: string, ctatext: string): Words => ({ sponsored, desc, ctatext });
	const sponsors: Sponsor[] = [
		{ id: YOU, name: words.sponsored, sold: `${voice}%`, ads: [{ creative: 10, turns: 1, words }] },
		{
			...{ id: 2, name: "Rye & Sons", sold: "40%" },
			ads: [
				{ creative: 20, turns: 1, words: said("Rye & Sons", "Stone-milled rye, at your door on Friday.", "Order a bag") },
				{ creative: 21, turns: 1, words: said("Rye & Sons", "Your starter is hungry. We have rye.", "Feed it") },
			],
		},
		{
			...{ id: 3, name: "Copper Kettle", sold: "20% of the recipe pages" },
			ads: [{ creative: 30, turns: 1, words: said("Copper Kettle", "Pots that outlive their owners.", "Look at the pots") }],
		},
		{
			...{ id: 4, name: "Millbrook Flour", sold: "What is left, 7:00 to 19:00" },
			ads: [{ creative: 40, turns: 1, words: said("Millbrook Flour", "Flour from a mill you can visit.", "Plan a visit") }],
		},
		{
			...{ id: 5, name: SITE, sold: "Nothing: the website’s own ad" },
			ads: [{ creative: 50, turns: 1, words: said(SITE, "One good loaf every Sunday, by email.", "Get the letter") }],
		},
	];
	const flight = (id: number, more: Partial<FlightThen>): FlightThen => ({
		...{ id, order_id: id, placement_id: 1, tier: "paid", voice: 0, share: 1, goal: 0, starts, ends: days[LONG - 1], enabled: 1 },
		...{ pages: "", except_pages: "", devices: "", countries: "", weekdays: "", hours: "" },
		...more,
	});
	const flights = [
		flight(YOU, { voice }),
		flight(2, { voice: 40 }),
		flight(3, { voice: 20, pages: "topic:recipes" }),
		flight(4, { hours: "7-19" }),
		flight(5, { tier: "house" }),
	];
	const orders = sponsors.map(
		({ id, name }): OrderThen => ({
			...{ id, sponsor_id: id, sponsor: name, kind: id === 5 ? "house" : "paid", status: "authorized", starts, ends: days[LONG - 1], whole: 0, made: 0 },
		}),
	);
	const candidates = flights.map((one): Candidate => {
		const ads = (sponsors.find((each) => each.id === one.id) as Sponsor).ads;
		return {
			...{ id: one.id, order: one.order_id, creative: ads[0].creative, tier: one.tier, voice: one.voice, share: one.share, starts, ends: one.ends },
			ads: ads.map(({ creative, turns }) => ({ creative, turns, size: "", problems: [] })),
			rules: { pages: parts(one.pages), except: [], devices: [], size: "", times: { weekdays: one.weekdays, hours: one.hours } },
			...{ spent: null, problems: [] },
		};
	});
	return { days, sponsors, flights, orders, candidates };
}

export const PAGES = {
	recipes: { key: "topic:recipes", says: "a recipe", title: "A crust that sings" },
	news: { key: "topic:news", says: "the news", title: "The oven on Mill Lane reopens" },
};

export interface Reader {
	/** Minutes after midnight. */
	minute: number;
	page: keyof typeof PAGES;
	device: "phone" | "desktop";
	/** What is drawn for them, from 0 up to 1. */
	draw: number;
	turn: number;
	/** Whether the ad comes into view, and whether they press it. */
	sees: boolean;
	presses: boolean;
}

/** Numbers from 0 up to 1 that look random, and are the same each time. */
export function numbers(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000;
	};
}

/** How busy each hour is, from midnight on. */
const BUSY = [2, 1, 1, 1, 1, 3, 8, 14, 16, 13, 11, 11, 13, 12, 10, 10, 11, 14, 17, 18, 16, 13, 9, 5];

/** The readers of one day, in the order they come. */
export function readersOf(day: string): Reader[] {
	const random = numbers(Date.parse(day) / 86400000);
	const all = BUSY.reduce((sum, one) => sum + one, 0);
	return Array.from({ length: READERS }, (): Reader => {
		let left = random() * all;
		const hour = BUSY.findIndex((one) => {
			left -= one;
			return left < 0;
		});
		return {
			...{ minute: hour * 60 + Math.floor(random() * 60), page: random() < 0.55 ? "recipes" : "news", device: random() < 0.6 ? "phone" : "desktop" },
			...{ draw: random(), turn: random(), sees: random() < 0.7, presses: random() < 0.015 },
		};
	}).sort((a, b) => a.minute - b.minute);
}

/** What the script on the website would send. */
export const visitOf = (reader: Reader, day: string): Visit => ({
	...{ keys: [PAGES[reader.page].key], device: reader.device, sizes: [], hour: weekday(day) * 24 + Math.floor(reader.minute / 60) },
});

export interface Decided {
	/** Whose ad shows, and which. */
	winner: number;
	creative: number;
	chances: Map<number, number>;
	reasons: Map<number, Reason>;
}

/** One decision, as the server makes it. */
export function decided({ candidates }: Story, reader: Reader, day: string): Decided {
	const visit = visitOf(reader, day);
	const { chances, reasons } = explain(candidates, day, visit);
	const winner = pick(chances, () => reader.draw) as number;
	const creative = adOf(candidates.find((one) => one.id === winner) as Candidate, visit, [], () => reader.turn);
	return { winner, creative, chances, reasons };
}

/** What was counted on one day, by sponsor. */
export interface Counted {
	day: string;
	served: Map<number, number>;
	/** Of the visitor's ad. */
	seen: number;
	clicks: number;
}
export const nothing = (day: string): Counted => ({ day, served: new Map(), seen: 0, clicks: 0 });

/** Add one reader to a day's counts. */
export function count(counted: Counted, reader: Reader, { winner }: Decided): void {
	counted.served.set(winner, (counted.served.get(winner) ?? 0) + 1);
	if (winner !== YOU || !reader.sees) return;
	counted.seen++;
	if (reader.presses) counted.clicks++;
}

export function countDay(story: Story, day: string): Counted {
	const counted = nothing(day);
	for (const reader of readersOf(day)) count(counted, reader, decided(story, reader, day));
	return counted;
}

/** Whether the visitor got what they were sold, as the server's own audit says it. */
export function auditOf(story: Story, week: Counted[]): Audited {
	const [found] = audited({
		...{ about: [YOU], from: week[0].day, to: week[week.length - 1].day, site: { id: 1, enabled: 1, time_zone: "UTC" } },
		...{ placements: [{ id: 1, enabled: 1 }], flights: story.flights, orders: story.orders, categories: [], changes: [], before: [], ceiling: [], hidden: [] },
		requests: week.map(({ day }) => ({ day, placement_id: 1, requests: READERS, filled: READERS })),
		totals: week.flatMap(({ day, served }) => [...served].map(([flight_id, many]) => ({ day, placement_id: 1, flight_id, served: many }))),
	});
	return found;
}
