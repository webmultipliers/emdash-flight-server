/**
 * The playground's harder days: two sponsors who are never on one page, one who
 * has the whole page, an ad that stops at a goal, and readers who don't let
 * another company in. Each is a day or a week on the same made-up website,
 * decided by the server's own rules, and checked by its own audit. Pure.
 */

import { type Audited, audited, type FlightThen, type OrderThen, sayReasons, tellReasons, VERDICTS } from "../src/flight/audit.ts";
import { type Candidate, explain, inOrder, pick, type Reason, spentBy } from "../src/flight/engine.ts";
import { lets, type Reader as Asked } from "../src/flight/consent.ts";
import type { Ad } from "../src/flight/creative.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { NO_AIMS, type Neighbor } from "../src/flight/pages.ts";
import { percent } from "../src/flight/report.ts";
import { addDays } from "../src/flight/time.ts";
import { LONG, numbers, type Reader, READERS, readersOf, SITE, STARTS, visitOf, type Words } from "./story.ts";

/** The two places for an ad on a page, by the key a page names them with. */
export const SPOTS = {
	top: { id: 2, name: "Top of the page" },
	article: { id: 1, name: "In the article" },
};
export type SpotKey = keyof typeof SPOTS;

/** One booking: a flight of an order. */
export interface Booked {
	/** Its flight's number, and its ad's. */
	id: number;
	sponsor: number;
	name: string;
	spot: SpotKey;
	/** What it was sold, as this page says it. */
	sold: string;
	/** Its share of voice, in percent. 0 for the website's own ad. */
	voice: number;
	/** How often it is served at most, or 0. */
	goal?: number;
	/** What its sponsor sells. Two who share one are never on one page. */
	category?: string;
	/** Whether its order has the whole page. Its flights then share an order. */
	whole?: true;
	/** The company whose code its ad has, by its number, where it has some. */
	needs?: string;
	words: Words;
}

export interface Hard {
	key: string;
	name: string;
	/** The rule, in a line. */
	note: string;
	spots: SpotKey[];
	booked: Booked[];
	/** How many days it runs. */
	days: number;
	/** Whether the website shows ads with another company's code only to readers who agreed. */
	holds?: true;
	/** The bookings it is about, which the audit looks at. */
	about: number[];
	/** Why the first of those is out, where the rule keeps it out. */
	why: Reason;
}

const said = (sponsored: string, desc: string, ctatext: string): Words => ({ sponsored, desc, ctatext });
const HOUSE = said(SITE, "One good loaf every Sunday, by email.", "Get the letter");
const RYE = said("Rye & Sons", "Stone-milled rye, at your door on Friday.", "Order a bag");
const KETTLE = said("Copper Kettle", "Pots that outlive their owners.", "Look at the pots");
/** The website's own ad, in a spot. */
const own = (id: number, spot: SpotKey): Booked => ({ id, sponsor: 9, name: SITE, spot, sold: "Nothing: the website’s own ad", voice: 0, words: HOUSE });

export const HARD: Hard[] = [
	{
		...{ key: "rivals", name: "Two competitors", note: "Two sponsors who sell the same thing are never on one page", spots: ["top", "article"], days: 1 },
		booked: [
			{ id: 1, sponsor: 1, name: "Rye & Sons", spot: "top", sold: "40%", voice: 40, category: "flour", words: RYE },
			own(2, "top"),
			{
				...{ id: 3, sponsor: 3, name: "Millbrook Flour", spot: "article", sold: "20%", voice: 20, category: "flour" },
				words: said("Millbrook Flour", "Flour from a mill you can visit.", "Plan a visit"),
			},
			{ id: 4, sponsor: 4, name: "Copper Kettle", spot: "article", sold: "30%", voice: 30, words: KETTLE },
			own(5, "article"),
		],
		...{ about: [3], why: "rival" },
	},
	{
		...{ key: "whole", name: "A whole page", note: "One sponsor has every spot of a page, or none of it", spots: ["top", "article"], days: 1 },
		booked: [
			...(["top", "article"] as const).map(
				(spot, at): Booked => ({
					...{ id: 1 + at, sponsor: 1, name: "Hearth & Home", spot, sold: "The whole page, for 25% of the readers", voice: 25, whole: true },
					words: said(
						"Hearth & Home",
						at === 0 ? "Ovens for people who bake every day." : "An oven that holds its heat. Yours for 30 days to try.",
						"See the ovens",
					),
				}),
			),
			{ id: 3, sponsor: 3, name: "Rye & Sons", spot: "top", sold: "40%", voice: 40, words: RYE },
			own(4, "top"),
			{ id: 5, sponsor: 5, name: "Copper Kettle", spot: "article", sold: "30%", voice: 30, words: KETTLE },
			own(6, "article"),
		],
		...{ about: [1, 2], why: "alone" },
	},
	{
		...{ key: "goal", name: "A goal", note: "An ad that stops after a number of times, spread over its days", spots: ["article"], days: LONG },
		booked: [
			{
				...{ id: 1, sponsor: 1, name: "Saturday Market", spot: "article", sold: "40%, until it was served 1,400 times", voice: 40, goal: 1400 },
				words: said("Saturday Market", "Forty bakers, one square. Every Saturday from eight.", "See who is there"),
			},
			{ id: 2, sponsor: 2, name: "Rye & Sons", spot: "article", sold: "30%", voice: 30, words: RYE },
			own(3, "article"),
		],
		...{ about: [1], why: "pace" },
	},
	{
		...{
			key: "consent",
			name: "A reader says no",
			note: "An ad with another company’s code waits for the reader’s yes",
			spots: ["article"],
			days: 1,
			holds: true,
		},
		booked: [
			{
				...{ id: 1, sponsor: 1, name: "Acme Tools", spot: "article", sold: "30%", voice: 30, needs: "755" },
				words: said("Acme Tools", "Cuts clean. Every loaf.", "See the knives"),
			},
			{ id: 2, sponsor: 2, name: "Rye & Sons", spot: "article", sold: "30%", voice: 30, words: RYE },
			own(3, "article"),
		],
		...{ about: [1], why: "consent" },
	},
];

/** The first day of each, and its last. */
export const FROM = STARTS[0];
const lastOf = ({ days }: Hard): string => addDays(FROM, days - 1);

/** The order of a booking: its own, or the one its sponsor's whole page is. */
const orderOf = (one: Booked): number => (one.whole ? one.sponsor * 100 : one.id);
const isOwn = (one: Booked): boolean => one.sponsor === 9;
const ownerOf = (one: Booked): Neighbor => ({ sponsor: one.sponsor, categories: one.category ? [one.category] : [], whole: one.whole === true });

/** The ad of a booking, as a website is told about it. */
export const adOf = (one: Booked): Ad =>
	one.needs
		? { ...exampleOf("html"), sponsored: one.name }
		: { format: "text", title: "", ...one.words, url: "https://example.com/", img: "", img_width: 0, img_height: 0, alt: "", icon: "" };

/** What a reader's consent tool said: most agreed, some said no, and some browsers send Global Privacy Control. */
export const askedOf = (chance: number): Asked => ({ said: chance < 0.3 ? "no" : "any", gpc: chance >= 0.85, country: "" });
export const sayAsked = ({ said: its, gpc }: Asked): string =>
	gpc ? "their browser sends Global Privacy Control" : its === "no" ? "they said no to other companies" : "they agreed to other companies";

/** What one spot of one reader's page shows. */
export interface Chosen {
	spot: SpotKey;
	/** The booking that shows, or 0 for nothing. */
	winner: number;
	chances: Map<number, number>;
	reasons: Map<number, Reason>;
	/** The number it was drawn with, from 0 to 1. */
	draw: number;
}
export interface Seen {
	reader: Reader;
	asked: Asked;
	/** Its spots, in the order they chose. */
	spots: Chosen[];
}

export interface HardDay {
	day: string;
	seen: Seen[];
	/** How often each booking was served. */
	served: Map<number, number>;
}

/**
 * One day of it, reader by reader, as the server decides a page: the spots
 * choose in the order of inOrder(), and what one shows is beside the next.
 *
 * @param before What each booking had been served before this day.
 */
export function dayOf(hard: Hard, day: string, before = new Map<number, number>()): HardDay {
	const served = new Map<number, number>();
	// A second draw for the second spot, and what the reader's consent tool said.
	const more = numbers(Date.parse(day) / 86400000 + 7);
	const careful = hard.booked.some((one) => one.category || one.whole);
	const seen = readersOf(day).map((reader): Seen => {
		const draws = [reader.draw, more()];
		const asked = askedOf(more());
		const beside: Neighbor[] = [];
		const shown: number[] = [];
		const visit = () => ({ ...visitOf(reader, day), beside: [...beside] });
		const here = (spot: SpotKey) =>
			hard.booked
				.filter((one) => one.spot === spot)
				.map(
					(one): Candidate => ({
						...{ id: one.id, order: orderOf(one), owner: ownerOf(one), creative: one.id, tier: isOwn(one) ? "house" : "paid", voice: one.voice, share: 1 },
						...{ starts: FROM, ends: lastOf(hard), rules: { pages: [], except: [], devices: [], size: "" }, problems: [] },
						spent: spentBy(
							{ goal: one.goal ?? 0, served: (before.get(one.id) ?? 0) + (served.get(one.id) ?? 0), last_day: day, last_served: served.get(one.id) ?? 0 },
							lastOf(hard),
							day,
						),
						held: hard.holds === true && !lets(one.needs ?? "", asked),
					}),
				);
		const order = careful
			? inOrder(
					hard.spots.map((spot) => ({ flights: here(spot), visit: visit() })),
					day,
				)
			: hard.spots.map((_, at) => at);
		const spots = order.map((at): Chosen => {
			const spot = hard.spots[at];
			const all = here(spot);
			const { chances, reasons } = explain(all, day, visit(), shown);
			const winner = pick(chances, () => draws[at]) ?? 0;
			const its = hard.booked.find((one) => one.id === winner);
			if (its) {
				served.set(winner, (served.get(winner) ?? 0) + 1);
				shown.push(winner);
				beside.push(ownerOf(its));
			}
			return { spot, winner, chances, reasons, draw: draws[at] };
		});
		return { reader, asked, spots };
	});
	return { day, seen, served };
}

/** All of its days. */
export function daysOf(hard: Hard): HardDay[] {
	const before = new Map<number, number>();
	return Array.from({ length: hard.days }, (_, at) => {
		const one = dayOf(hard, addDays(FROM, at), new Map(before));
		for (const [id, many] of one.served) before.set(id, (before.get(id) ?? 0) + many);
		return one;
	});
}

/** Whether the bookings it is about got what they were sold, as the server's own audit says it. */
export function auditsOf(hard: Hard, days: HardDay[]): Audited[] {
	const flights = hard.booked.map(
		(one): FlightThen => ({
			...{ id: one.id, order_id: orderOf(one), placement_id: SPOTS[one.spot].id, tier: isOwn(one) ? "house" : "paid", voice: one.voice, share: 1 },
			...{ goal: one.goal ?? 0, starts: FROM, ends: lastOf(hard), enabled: 1 },
			...NO_AIMS,
		}),
	);
	const orders = [...new Map(hard.booked.map((one) => [orderOf(one), one])).entries()].map(
		([id, one]): OrderThen => ({
			...{ id, sponsor_id: one.sponsor, sponsor: one.name, kind: isOwn(one) ? "house" : "paid", status: "authorized" },
			...{ starts: FROM, ends: lastOf(hard), whole: one.whole ? 1 : 0, made: 0 },
		}),
	);
	return audited({
		...{ about: hard.about, from: FROM, to: lastOf(hard), site: { id: 1, enabled: 1, time_zone: "UTC", holds: hard.holds ? 1 : 0 } },
		placements: hard.spots.map((spot) => ({ id: SPOTS[spot].id, enabled: 1 })),
		...{ flights, orders, changes: [], before: [], ceiling: [], hidden: [] },
		categories: hard.booked.flatMap((one) => (one.category ? [{ id: one.sponsor, categories: one.category }] : [])),
		needing: hard.booked.filter((one) => one.needs).map((one) => one.id),
		requests: days.flatMap(({ day, seen }) =>
			hard.spots.map((spot) => ({
				...{ day, placement_id: SPOTS[spot].id, requests: READERS },
				filled: seen.filter((one) => one.spots.some((each) => each.spot === spot && each.winner !== 0)).length,
			})),
		),
		totals: days.flatMap(({ day, served }) =>
			[...served].map(([id, many]) => ({
				day,
				placement_id: SPOTS[(hard.booked.find((one) => one.id === id) as Booked).spot].id,
				flight_id: id,
				served: many,
			})),
		),
	});
}

/** Whether the rule changed what this reader got. */
export function happened(hard: Hard, { spots }: Seen): boolean {
	const [first] = hard.about;
	return hard.key === "whole" ? spots[0].winner === first : spots.some((one) => one.reasons.get(first) === hard.why);
}

const many = (count: number): string => count.toLocaleString("en-US");
export const clock = (minute: number): string => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, "0")}`;

/** What happened, in words, with the numbers of these very days. */
export function toldOf(hard: Hard, days: HardDay[]): string[] {
	const [first] = days;
	const hit = first.seen.filter((one) => happened(hard, one)).length;
	const got = (id: number) => percent(first.served.get(id) ?? 0, READERS) || "0%";
	if (hard.key === "rivals")
		return [
			"Rye & Sons and Millbrook Flour both sell flour, so no page shows both.",
			`The top of the page chooses first, because the largest share was sold there. Rye & Sons was drawn there for ${many(first.served.get(1) ?? 0)} of ${many(READERS)} readers, and on those pages Millbrook Flour was left out of the article.`,
			`Millbrook Flour was sold 20% and got ${got(3)}. Rye & Sons was sold 40% and got ${got(1)}.`,
		];
	if (hard.key === "whole")
		return [
			"Hearth & Home bought the whole page for 25% of the readers. A whole page is drawn once, in the first spot, and what it wins there it has everywhere.",
			`${many(hit)} of ${many(READERS)} readers got a page with Hearth & Home in both spots and no other sponsor. The other ${many(READERS - hit)} didn’t see it at all.`,
			`So its share is a share of pages, and no reader sees it next to anyone else. The others give way on those pages: Copper Kettle was sold 30% of the article and got ${got(5)}.`,
		];
	if (hard.key === "goal") {
		const part = first.served.get(1) ?? 0;
		const last = first.seen.findIndex((one) => happened(hard, one));
		const all = days.reduce((sum, one) => sum + (one.served.get(1) ?? 0), 0);
		return [
			`Saturday Market bought 40% of the views until its ad was served 1,400 times. A goal is spread over the days that are left: ${many(part)} on the first day.`,
			`Reader ${many(last)}, at ${clock(first.seen[last - 1].reader.minute)}, was number ${many(part)}. After that it stepped aside until midnight, and the others had its part.`,
			`After ${days.length} days it had been served ${many(all)} times, and stopped.`,
		];
	}
	return [
		"The ad of Acme Tools was built by an agency, and loads a file from another company. This website shows such an ad only to readers who agreed to that.",
		`${many(READERS - hit)} of ${many(READERS)} readers had agreed. For the other ${many(hit)}, the ad was no candidate, and the server chose among the others.`,
		`Acme Tools was sold 30% and got ${got(1)}. The server never learns who said no: the page sends one word with its question, and nothing is kept.`,
	];
}

/** What the audit says of a booking: to the website, and to its sponsor, who never learns who else was there. */
export const verdictOf = (one: Audited): { website: string; sponsor: string } => {
	const with_ = (reasons: string) => `${VERDICTS[one.verdict]}.${reasons ? ` ${reasons}.` : ""}`;
	return { website: with_(sayReasons(one)), sponsor: with_(tellReasons(one)) };
};
