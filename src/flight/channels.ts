/**
 * Channels: whatever a site sells by the date and doesn't draw itself, such as
 * a podcast, a video show, posts on a social account, a community, an event or
 * a page in print. A channel says on which dates there is one, and how many
 * sponsors each has room for. What was sold on a date is a mention of an order.
 * Pure.
 */

import type { Span } from "./availability.ts";
import { lapsed } from "./orders.ts";
import { parts, WEEKDAYS } from "./pages.ts";
import { addDays, isDay, weekday, written } from "./time.ts";
import { asWords, listed, t, told } from "./words.ts";

/** What a mention or a channel can be, as sponsors read it. The names are stored, so they only grow. */
export const CHANNEL_KINDS: Record<string, string> = asWords({
	post: "Sponsored post",
	episode: "Podcast episode",
	video: "Video",
	social: "Social post",
	community: "Community post",
	event: "Event",
	print: "Print ad",
});
/** The same in a word or two, beside its day and name. */
export const SHORT: Record<string, string> = asWords({
	post: "Post",
	episode: "Episode",
	video: "Video",
	social: "Social post",
	community: "Community post",
	event: "Event",
	print: "Print ad",
});
/** One of each, inside a sentence. */
export const ONE_OF: Record<string, string> = asWords({
	post: "a sponsored post",
	episode: "a podcast episode",
	video: "a video",
	social: "a social post",
	community: "a community post",
	event: "an event",
	print: "a print ad",
});
/** Several of each, over the results of an order. */
export const SEVERAL: Record<string, string> = asWords({
	post: "Sponsored posts",
	episode: "Podcast episodes",
	video: "Videos",
	social: "Social posts",
	community: "Community posts",
	event: "Events",
	print: "Print ads",
});
/** What the operator's own number of people is, for each. */
export const REACHED: Record<string, string> = asWords({
	post: "Read by",
	episode: "Heard by",
	video: "Watched by",
	social: "Seen by",
	community: "Seen by",
	event: "Came",
	print: "Copies",
});
/** Where the tracked link goes, and how to say that it is sponsored. For the operator. */
export const PUTTING: Record<string, string> = {
	post: "Link to it in the post, and say near the top that the post is sponsored and by whom.",
	episode: "Say the link in the episode and put it in its notes. Say in the episode itself that it is sponsored.",
	video: "Put the link in the first lines of the description. Say in the video that it is sponsored, and turn on the platform’s own mark for paid promotion.",
	social: "Put the link in the post, or in the profile where posts have no links. Use the platform’s own label for paid partnerships.",
	community: "Post the link in the community, and say in the first line that the post is sponsored.",
	event: "Print the link as a code on the slide or the stand, and name the sponsor as one.",
	print: "Print the link as a code and as an address people can type, with the word “Advertisement” beside it.",
};

export interface Channel {
	id: number;
	site_id: number;
	name: string;
	kind: string;
	/** The days of the week it is out on, comma-separated, or empty where only its dates say. */
	weekdays: string;
	/** Dates of its own, one on a line, each with how many sponsors it has room for where that isn't the usual: "2027-03-01 2". 0 is none that day. */
	dates: string;
	/** How many sponsors one date has room for. */
	spots: number;
	enabled: number;
}

/** What is booked on a date of a channel, and whether it holds it. */
export interface Spot {
	id: number;
	channel_id: number;
	day: string;
	status: string;
	held_until: string;
}

/** One date a package or a request takes. */
export interface Taking {
	channel: number;
	day: string;
}

/** The most sponsors one date can have, and dates one package. */
export const MOST_SPOTS = 50;
export const MOST_DATES = 60;
const MOST_LINES = 400;

/** Read typed dates: each with its spots, or null for the usual. A string is what couldn't be read. */
export function readDates(typed: string): Map<string, number | null> | string {
	const dates = new Map<string, number | null>();
	for (const line of typed.split(/[\n,;]/).map((one) => one.trim())) {
		if (line === "") continue;
		const [, day, spots] = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}))?$/.exec(line) ?? [];
		if (!day || !isDay(day) || Number(spots ?? 0) > MOST_SPOTS) return line;
		dates.set(day, spots === undefined ? null : Number(spots));
	}
	return dates;
}

/** The same, written one way. It throws nothing away. */
export const writeDates = (dates: Map<string, number | null>): string | null =>
	dates.size > MOST_LINES
		? null
		: [...dates]
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([day, spots]) => (spots === null ? day : `${day} ${spots}`))
				.join("\n");

/** How many sponsors a channel has room for on any day. */
function roomOf(one: Channel): (day: string) => number {
	const read = readDates(one.dates);
	const dates = typeof read === "string" ? new Map<string, number | null>() : read;
	const on = new Set(parts(one.weekdays).map((name) => Object.keys(WEEKDAYS).indexOf(name)));
	return (day) => (dates.has(day) ? (dates.get(day) ?? one.spots) : on.has(weekday(day)) ? one.spots : 0);
}
export const spotsOn = (one: Channel, day: string): number => roomOf(one)(day);

/** Its dates from one day to another, each with its room. */
export function datesOf(one: Channel, from: string, to: string): { day: string; spots: number }[] {
	const room = roomOf(one);
	const dates: { day: string; spots: number }[] = [];
	for (let day = from; day <= to; day = addDays(day, 1)) if (room(day) > 0) dates.push({ day, spots: room(day) });
	return dates;
}

/** What takes a spot today: a draft does for as long as it holds its days. */
export const taking = (one: Spot, today: string): boolean => ["draft", "authorized", "paused", "completed"].includes(one.status) && !lapsed(one, today);

/** How many spots of a date are taken. */
export const takenOn = (channel: number, day: string, spots: Spot[], today: string): number =>
	spots.filter((one) => one.channel_id === channel && one.day === day && taking(one, today)).length;

/** What a package has of channels: how many dates of which. Stored as "3:4,5:1". */
export const readCounts = (stored: string): { channel: number; dates: number }[] =>
	parts(stored).flatMap((one) => {
		const [channel, dates] = one.split(":").map(Number);
		return channel > 0 && dates > 0 ? [{ channel, dates }] : [];
	});

/** The dates a request takes. Stored as "3@2027-03-01,3@2027-03-08". */
export const readTaking = (stored: string): Taking[] =>
	parts(stored).map((one) => ({ channel: Number(one.slice(0, one.indexOf("@"))), day: one.slice(one.indexOf("@") + 1) }));
export const writeTaking = (some: Taking[]): string => some.map((one) => `${one.channel}@${one.day}`).join(",");

/** The channels of a site, and what is booked on them. */
export interface Dated {
	channels: Channel[];
	spots: Spot[];
}
export const NO_DATES: Dated = { channels: [], spots: [] };

interface Dates {
	channels: string;
	days: number;
}

/** The free dates of each channel a package needs, from one day to another, or null where a channel is off or gone. */
function freeDates(
	one: Dates,
	{ channels, spots }: Dated,
	from: string,
	to: string,
	today: string,
): { channel: number; needs: number; free: string[] }[] | null {
	const its = readCounts(one.channels).map(({ channel, dates }) => {
		const found = channels.find((each) => each.id === channel && each.enabled === 1);
		return found && { channel, needs: dates, free: datesOf(found, from, to).filter((each) => takenOn(channel, each.day, spots, today) < each.spots) };
	});
	return its.every((each) => each !== undefined) ? its.map((each) => ({ ...each, free: each.free.map(({ day }) => day) })) : null;
}

/** The dates a package gets from a first day on: the next free ones among its days. Null when there are too few. */
export function datesFor(one: Dates, starts: string, dated: Dated, today: string): Taking[] | null {
	const its = freeDates(one, dated, starts, addDays(starts, one.days - 1), today);
	if (!its || its.some(({ needs, free }) => free.length < needs)) return null;
	return its.flatMap(({ channel, needs, free }) => free.slice(0, needs).map((day) => ({ channel, day }))).sort((a, b) => a.day.localeCompare(b.day));
}

/** The first days on which a package's channels have enough free dates. */
export function dateOpenings(one: Dates, dated: Dated, { starts, ends }: Span, today: string): Span[] {
	const its = freeDates(one, dated, starts, addDays(ends, one.days - 1), today);
	if (!its) return [];
	const open: Span[] = [];
	for (let day = starts; day <= ends; day = addDays(day, 1)) {
		const last = addDays(day, one.days - 1);
		if (!its.every(({ needs, free }) => free.filter((each) => each >= day && each <= last).length >= needs)) continue;
		const before = open.at(-1);
		if (before && addDays(before.ends, 1) === day) before.ends = day;
		else open.push({ starts: day, ends: day });
	}
	return open;
}

/** The days in both. */
export const meeting = (some: Span[], others: Span[]): Span[] =>
	some.flatMap((a) =>
		others.flatMap((b) => {
			const [starts, ends] = [a.starts > b.starts ? a.starts : b.starts, a.ends < b.ends ? a.ends : b.ends];
			return starts <= ends ? [{ starts, ends }] : [];
		}),
	);

/** Some dates in words, channel by channel. */
export const sayTaking = (some: Taking[], channels: Channel[]): string[] =>
	[...new Set(some.map((one) => one.channel))].map((id) => {
		const its = channels.find((one) => one.id === id);
		const days = listed(some.filter((one) => one.channel === id).map((one) => written(one.day)));
		return t`${its?.name ?? "?"}: ${days}`;
	});

/** What a package has of a channel, inside a sentence. */
export const sayPart = (one: Channel, dates: number): string => {
	const what = told(CHANNEL_KINDS[one.kind]);
	const kind = what.charAt(0).toLowerCase() + what.slice(1);
	return dates === 1 ? t`one date in ${one.name} (${kind})` : t`${dates} dates in ${one.name} (${kind})`;
};

/** What is wrong with a date on a channel, for the operator, or empty. It is only said: a promise to a sponsor is worth more than a list. */
export function dateProblem(one: Channel | undefined, day: string, spots: Spot[], today: string): string {
	if (!one) return "";
	const room = spotsOn(one, day);
	if (room === 0) return `${one.name} isn’t out on ${written(day)}. Choose one of its dates, or add this one to the channel.`;
	const taken = takenOn(one.id, day, spots, today);
	return taken > room ? `${taken} sponsors are booked in ${one.name} on ${written(day)}, and it has room for ${room}.` : "";
}
