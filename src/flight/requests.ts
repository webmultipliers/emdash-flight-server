/**
 * Requests: what a sponsor asks for on a site's own page (sponsor.ts), and
 * what the operator makes of it.
 *
 * A request is not a record that runs. Until the operator books it, nothing a
 * stranger sent is in the sponsors, creatives or orders. Booking makes them
 * all at once, as a draft.
 */

import { alerting } from "./alerts.ts";
import { type Held, leftOn, openings, type Span, taken } from "./availability.ts";
import {
	type Channel,
	type Dated,
	dateOpenings,
	dateProblem,
	datesFor,
	datesOf,
	CHANNEL_KINDS,
	meeting,
	NO_DATES,
	readCounts,
	readTaking,
	sayTaking,
	type Taking,
	writeTaking,
} from "./channels.ts";
import { bannerSize, FORMATS, isWebAddress, LIMITS } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { newKey } from "./links.ts";
import { fromUnits, priceIn, renewTime, toUnits } from "./orders.ts";
import { parts } from "./pages.ts";
import { type Cut, fromLibrary, keepPicture, MOST_PICTURE, MOST_SIDE, type Picture, readSizes, samePicture, type Shelf, toLibrary } from "./pictures.ts";
import { picturesOf, shelve } from "./shelf.ts";
import { MOST_ADS } from "./ads.ts";
import { askingPrice, quote, sayQuote } from "./pricing.ts";
import { ready } from "./schema.ts";
import type { Site } from "./sites.ts";
import { load } from "./load.ts";
import { type Actor, book, type Code, ELSEWHERE, ORDER, type Package, type Placement, Problem, type SponsorRequest, USED_CODE } from "./store.ts";
import { addDays, dayIn, isDay, written } from "./time.ts";
import { takesHouseOnly } from "./positions.ts";
import { listed, t, told } from "./words.ts";

/** The most one sender may ask for in a day. */
export const DAILY = 10;
/**
 * How many may wait on one site. Past the first number a sender's first
 * request of the day still gets in, up to the second, so a few who send many
 * don't keep everyone else out.
 */
export const WAITING = 100;
export const ROOM = 500;

/** How long a draft made from a request holds its days, in days, unless the operator says otherwise. */
export const HOLD = 14;

/** How far ahead a sponsor may start, in days. */
export const AHEAD = 365;

/** The longest each answer may be, in characters. The message's own limits are the ad's. */
export const LONGEST = { ...LIMITS, website: 300, email: 254, url: 1000, alt: 200, note: 1000, brief: 2000 };

/** The smallest picture an image ad can have, in pixels. */
export const LEAST = { width: 600, height: 314 };

export const REQUEST_KEY = /^[a-f0-9]{32}$/;

/** How long a declined request is kept, in days. */
export const FORGET = 90;

/** What a sponsor fills in. */
export type Answers = Record<"package" | "page" | "starts" | "sponsored" | "website" | "email" | "desc" | "ctatext" | "url" | "note" | "agree", string> &
	Partial<Record<"format" | "title" | "alt" | "picture" | "code" | "price" | "share" | "brief", string>>;

/** The most pictures read from one form. */
export const MOST_FILES = 24;

/** What one placement of a package takes: a banner in one of its sizes. */
export interface Wants {
	name: string;
	sizes: string[];
}

/** Whether a package shows no ad on the website: only a post, an episode or dates in channels. */
export const isPost = (one: Pick<Package, "placements">): boolean => one.placements === "";
/** Whether something is made with its sponsor, so that they say what it should be about. */
export const isBriefed = (one: Pick<Package, "post" | "channels">): boolean => one.post !== "" || one.channels !== "";

/** The kinds of ad a sponsor can send for a package: what all of its placements take. A banner comes in the sizes they have, one of them at least for each. */
export function kindsOf(one: Package, placements: Placement[]): { formats: string[]; sizes: string[]; wants: Wants[] } {
	if (isPost(one)) return { formats: [], sizes: [], wants: [] };
	const its = placements.filter((placement) => parts(one.placements).includes(String(placement.id)));
	const wants = its.map((placement) => ({ name: placement.name, sizes: parts(placement.sizes) }));
	const sizes = [...new Set(wants.flatMap((each) => each.sizes))];
	const takes = (format: string) => its.every((placement) => parts(placement.formats).includes(format));
	// A stranger can't send every kind: an HTML ad is a program.
	const formats = Object.keys(FORMATS).filter(
		(format) =>
			formatOf(format).asked &&
			takes(format) &&
			(format === "text" || one.pictures === 1) &&
			(format !== "banner" || (wants.length > 0 && wants.every((each) => each.sizes.length > 0))),
	);
	return formats.includes("banner") ? { formats, sizes, wants } : { formats, sizes: [], wants: [] };
}

/** The sizes one picture is cut into for a package, each with where it goes. A placement gets as many as one flight can hold. */
export function cutsOf(one: Package, placements: Placement[]): Record<"image" | "banner", [string, string][]> {
	const { formats, wants } = kindsOf(one, placements);
	const most = Math.max(1, Math.min(MOST_ADS, Math.floor(MOST_FILES / Math.max(1, wants.length))));
	const cuts = new Map<string, string[]>();
	for (const { name, sizes } of wants) for (const size of sizes.slice(0, most)) cuts.set(size, [...(cuts.get(size) ?? []), name]);
	const names = placements.filter((placement) => parts(one.placements).includes(String(placement.id))).map((placement) => placement.name);
	return {
		image: formats.includes("image") ? [[BEST, names.join(", ")]] : [],
		banner: [...cuts].map(([size, where]) => [size, where.join(", ")]),
	};
}

/** What keeps a package off its site's page, today. */
export function packageProblems(one: Package, placements: Placement[], today: string, channels: Channel[] = []): string[] {
	const its = placements.filter((placement) => parts(one.placements).includes(String(placement.id)));
	const problems = its.filter((each) => !each.enabled).map((each) => `${each.name} is off.`);
	if (its.length === 0 && !isBriefed(one)) problems.push("It has no placement, no post and no date in a channel, so there is nothing to sell.");
	for (const { channel, dates } of readCounts(one.channels)) {
		const found = channels.find((each) => each.id === channel);
		if (!found?.enabled) problems.push(`${found?.name ?? "One of its channels"} is off.`);
		else if (datesOf(found, addDays(today, 1), addDays(today, AHEAD + one.days)).length < dates)
			problems.push(`${found.name} has too few dates ahead for it. Add some, or choose the weekdays it is out on.`);
	}
	problems.push(...its.filter(({ position }) => takesHouseOnly(position)).map(({ name }) => `${name} shows as a reader leaves, which is for house ads only.`));
	if (one.offers_until !== "" && one.offers_until < today)
		problems.push(`Offers for it ended on ${written(one.offers_until)}. Choose one under Requests. To sell it again, change that day or empty it.`);
	if (isPost(one) || kindsOf(one, placements).formats.length > 0) return problems;
	if (kindsOf({ ...one, pictures: 1 }, placements).formats.length > 0)
		return [...problems, "Its placements don’t all take text ads. Turn on “Let sponsors send a picture”, or choose others."];
	return [
		...problems,
		`${its.map((placement) => placement.name).join(" and ")} ${its.length === 1 ? "takes no" : "have no"} kind of ad ${its.length === 1 ? "a sponsor can send" : "in common"}.`,
	];
}

/** The first days a package can start, on the pages it would be for: its ad space is free, and its channels have enough free dates. */
export function packageOpenings(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string, dated: Dated = NO_DATES): Span[] {
	const busy = placements
		.filter((placement) => parts(one.placements).includes(String(placement.id)))
		.flatMap((placement) => taken({ sponsor: 0, placement: placement.id, tier: "paid", voice: one.voice, pages, except: [], devices: [] }, bookings));
	const all = { starts: addDays(today, 1), ends: addDays(today, AHEAD) };
	const free = openings(busy, one.days, all);
	return one.channels === "" ? free : meeting(free, dateOpenings(one, dated, all, today));
}

/**
 * The day after which a package could start on more days than now, because a
 * booking someone is still deciding about is only held until then. Or empty.
 */
export function heldUntil(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string, dated: Dated = NO_DATES): string {
	const open = (some: Held[]) => JSON.stringify(packageOpenings(one, pages, placements, some, today, dated));
	const now = open(bookings);
	const ends = [...new Set(bookings.map((each) => each.until).filter(Boolean))].sort();
	return ends.find((end) => open(bookings.filter((each) => each.until === "" || each.until > end)) !== now) ?? "";
}

/** The first days that can be chosen, in words, or empty when every one can. */
export function sayOpenings(open: Span[], today: string, until = ""): string {
	const held = until ? t`. Other days are on hold until ${written(until)}, and may come free after that` : "";
	const last = addDays(today, AHEAD);
	if (open.length === 0) return until ? t`no free days right now${held}` : t`fully booked for the next year`;
	if (open.length === 1 && open[0].starts === addDays(today, 1) && open[0].ends === last) return "";
	const said = open
		.slice(0, 3)
		.map(({ starts, ends }) =>
			ends === last ? t`from ${written(starts)} on` : starts === ends ? t`on ${written(starts)}` : t`from ${written(starts)} to ${written(ends)}`,
		);
	return t`can start ${said.join(t`, or `)}${open.length > 3 ? t`, or later` : ""}${held}`;
}

/** Typed words without characters that hide or turn others around. Only a note keeps its lines. */
export function clean(value: string, lines = false): string {
	const plain = value
		.normalize("NFC")
		.replace(/\r\n?/g, "\n")
		.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");
	return (lines ? plain.replace(/[^\P{Cc}\n]/gu, " ") : plain.replace(/[\p{Cc}\s]+/gu, " ")).trim();
}

/** Characters that take no room or can't be seen. */
const UNSEEN = /[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** A name as people tell it from another: however it is typed, and without what can't be seen. */
export const nameKey = (name: string): string => name.normalize("NFKC").replace(UNSEEN, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Whether a mail app could make a link of it. */
const linkable = (words: string): boolean => /[^\s.][.\u3002\uFF0E\uFF61][^\s.]|:\/\/|@/u.test(words.normalize("NFKC"));

/** Whether it looks like one email address. */
export const isEmail = (value: string): boolean => /^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:.]+$/.test(value);

/** Read a sent form, and say what is wrong with each answer. */
export function readAnswers(
	sent: URLSearchParams,
	packages: Package[],
	placements: Placement[],
	today: string,
	open: (one: Package, pages: string[]) => Span[],
	terms = "",
	/** The pictures that came with it, each as its file when it isn't one. */
	pictures: (Picture | Uint8Array)[] = [],
): { answers: Answers; problems: Partial<Answers>; used: Picture[] } {
	const names = ["package", "starts", "sponsored", "website", "email", "title", "desc", "ctatext", "url", "alt", "brief", "note", "agree"] as const;
	const answers = Object.fromEntries(names.map((name) => [name, clean(sent.get(name) ?? "", name === "note" || name === "brief")])) as Answers;
	answers.sponsored = clean(answers.sponsored.replace(UNSEEN, ""));
	const chosen = packages.find((one) => String(one.id) === answers.package);
	// Each package that lets a sponsor pick a page has a list of its own.
	answers.page = chosen?.choose ? (sent.get(`page-${chosen.id}`) ?? "") : "";
	const offer = chosen !== undefined && chosen.offers_until !== "";
	if (offer) {
		answers.price = clean(sent.get(`price-${chosen.id}`) ?? "");
		// Only what is sold as a part of the views has a share to ask for.
		answers.share = sellsShare(chosen) ? clean(sent.get(`share-${chosen.id}`) ?? "") : "";
	}
	const { formats, sizes, wants } = chosen ? kindsOf(chosen, placements) : { formats: Object.keys(FORMATS), sizes: [], wants: [] };
	let used: Picture[] = [];
	// Where there is only one kind, the form doesn't ask.
	const asked = sent.get("format") ?? "";
	// A post alone has no ad, whatever kind another package on the form asked for.
	const adless = chosen !== undefined && isPost(chosen);
	const format = adless ? "text" : asked || (formats.length === 1 ? formats[0] : "text");
	const asks = adless ? [] : (ASKS[format] ?? []);
	answers.format = format;
	if (!chosen || !isBriefed(chosen)) answers.brief = "";
	const problems: Partial<Answers> = {};
	// What an ad of this kind doesn't show isn't kept.
	for (const name of ["title", "desc", "ctatext", "alt"] as const) if (!asks.includes(name)) answers[name] = "";
	const empty: Partial<Answers> = {
		sponsored: t`Enter your business’s name.`,
		email: t`Enter your email address.`,
		url: adless ? t`Enter the address it links to.` : t`Enter the address your ad opens.`,
		website: t`Enter your website’s address.`,
		...(chosen && isBriefed(chosen) && { brief: t`Write what it should be about.` }),
		...(asks.includes("title") && { title: t`Write your headline.` }),
		// An image ad says the most in its picture and headline.
		...(format === "text" && !adless && { desc: t`Write your message.` }),
		...(asks.includes("ctatext") && { ctatext: t`Write your link’s text.` }),
		...(asks.includes("alt") && { alt: t`Describe the picture for people who can’t see it.` }),
	};
	for (const [name, problem] of Object.entries(empty) as [keyof Answers, string][]) if (answers[name] === "") problems[name] = problem;
	for (const [name, most] of Object.entries(LONGEST) as [keyof typeof LONGEST, number][]) {
		if ([...(answers[name] ?? "")].length > most) problems[name] = t`Use ${most} characters or fewer.`;
	}
	if (chosen && !adless && !formats.includes(format)) problems.format = t`${chosen.name} takes ${sayKinds(formats, sizes)}. Choose one of those.`;
	else if (format !== "text") {
		const read = usedOf(format, pictures, wants);
		if (typeof read === "string") problems.picture = read;
		else used = read;
	}
	for (const name of ["website", "url"] as const)
		if (!problems[name] && !isWebAddress(answers[name])) problems[name] = t`Use a full web address, such as https://example.com/.`;
	if (!problems.email && !isEmail(answers.email)) problems.email = t`Use an email address such as name@example.com.`;
	if (!chosen) problems.package = t`Choose a package.`;
	if (terms !== "" && answers.agree !== terms)
		problems.agree =
			answers.agree === "" ? t`Accept the terms to send your request.` : t`The terms changed since you opened this page. Read them again, then accept them.`;
	if (!isDay(answers.starts) || answers.starts <= today || answers.starts > addDays(today, AHEAD))
		problems.starts = t`Choose a day from tomorrow to a year from now.`;
	if (chosen?.choose && !parts(chosen.pages).includes(answers.page)) problems.page = t`Choose a page.`;
	if (offer) {
		const units = toUnits(answers.price ?? "", chosen.currency);
		const least = askingPrice(chosen).amount;
		if (units === null || units === 0) problems.price = t`Write your price as a number in ${chosen.currency}, such as 250.`;
		else if (least !== null && units < least) problems.price = t`Offers start at ${priceIn(least, chosen.currency)}.`;
		if (sellsShare(chosen) && !(/^\d{1,3}$/.test(answers.share ?? "") && Number(answers.share) >= 1 && Number(answers.share) <= chosen.voice))
			problems.share = t`Write a whole number from 1 to ${chosen.voice}.`;
	}
	if (chosen && !problems.starts && !problems.page && !problems.share) {
		const free = open(offered(chosen, answers), pagesOf(chosen, answers.page));
		if (!free.some((one) => one.starts <= answers.starts && answers.starts <= one.ends)) {
			const taken =
				offer && sellsShare(chosen) ? t`${answers.share}% of the views isn’t free on those days. Ask for less, or choose others.` : t`Those days are taken.`;
			const openings = sayOpenings(free, today);
			problems.starts = `${taken} ${free.length === 0 ? t`This package is ${openings}.` : t`This package ${openings}.`}`;
		}
	}
	return { answers, problems, used };
}

/** Whether an offer for a package names a share of voice. */
export const sellsShare = (one: Package): boolean => one.placements !== "" && one.voice > 0;

/** A package as it was asked for: an offer names its own share. */
const offered = (one: Package, { share }: Answers): Package => (one.offers_until !== "" && sellsShare(one) ? { ...one, voice: Number(share) } : one);

/** What a sponsor writes for each kind of ad, besides its sponsor and link. */
const ASKS: Record<string, string[]> = { text: ["desc", "ctatext"], image: ["title", "desc", "ctatext", "alt"], banner: ["alt"] };

/** Some banner sizes, in words. */
export const saySizes = (sizes: string[]): string => sizes.map((size) => size.replace("x", " × ")).join(", ");

/** The kinds of ad a package takes, in words. */
export function sayKinds(formats: string[], sizes: string[]): string {
	const said = formats.map((format) => ({ text: t`text ads`, image: t`image ads`, banner: t`banners of ${saySizes(sizes)}` })[format] ?? format);
	return listed(said);
}

/** The size an image ad looks best in. */
const BEST = "1200x628";

/** The pictures an ad is made with: one, or a banner in each size that came. Or what is wrong with them. */
function usedOf(format: string, pictures: (Picture | Uint8Array)[], wants: Wants[]): Picture[] | string {
	const sizes = [...new Set(wants.flatMap((one) => one.sizes))];
	const read = pictures.slice(0, MOST_FILES);
	// One that doesn't fit is said, never left out without a word.
	const some = format === "banner" ? read : read.slice(0, 1);
	for (const one of some.length > 0 ? some : [null]) {
		const wrong = pictureProblem(format, one, sizes);
		if (wrong) return some.length > 1 ? t`One of the pictures can’t be used. ${wrong}` : wrong;
	}
	if (format !== "banner") return some as Picture[];
	const sizeOf = (one: Picture) => bannerSize({ img_width: one.width, img_height: one.height }, sizes);
	const its = [...new Map((some as Picture[]).map((one) => [sizeOf(one), one])).values()];
	const without = wants.find((one) => !its.some((each) => one.sizes.includes(sizeOf(each))));
	return without
		? t`There is no banner for ${without.name} yet. It takes ${saySizes(without.sizes)}, or twice that for sharp screens. Send one for each.`
		: its;
}

/** What is wrong with a picture for a kind of ad, or null. */
export function pictureProblem(format: string, picture: Picture | Uint8Array | null, sizes: string[]): string | null {
	if (!picture) return t`Choose a picture.`;
	const again = t`Choose another one.`;
	const data = picture instanceof Uint8Array ? picture : picture.data;
	if (data.byteLength > MOST_PICTURE) return t`That file is over ${MOST_PICTURE / 1_000_000} MB. ${again}`;
	if (picture instanceof Uint8Array) return t`That file isn’t a PNG, JPEG, GIF or WebP picture. ${again}`;
	const { width, height } = picture;
	const is = t`That picture is ${width} × ${height}`;
	if (width > MOST_SIDE || height > MOST_SIDE) return t`${is}, and ${MOST_SIDE} pixels is the most. ${again}`;
	if (format === "image") return width < LEAST.width || height < LEAST.height ? t`${is}. It needs to be at least ${LEAST.width} × ${LEAST.height}.` : null;
	return sizes.length > 0 && !bannerSize({ img_width: width, img_height: height }, sizes)
		? sizes.length === 1
			? t`${is}. It needs to be ${saySizes(sizes)}, or twice that for sharp screens.`
			: t`${is}. It needs to be one of these: ${saySizes(sizes)}, or twice that for sharp screens.`
		: null;
}

/** The pages a package is for, or the one that was picked. */
export const pagesOf = (one: Package, page: string): string[] => (one.choose ? [page] : parts(one.pages));

const KEPT = [
	"package",
	"package_id",
	"placements",
	"pages",
	"voice",
	"whole",
	"prepaid",
	"renew_days",
	"code_id",
	"offers_until",
	"offer_for",
	"starts",
	"ends",
	"placed_until",
	"post",
	"brief",
	"post_price",
	"dates",
	"amount",
	"currency",
	"sponsored",
	"website",
	"email",
	"format",
	"title",
	"desc",
	"ctatext",
	"url",
	"alt",
	"img",
	"img_width",
	"img_height",
	"sizes",
	"original",
	"focus",
	"sent_by",
	"note",
] as const;

/** What was asked for and agreed to, in the words the sponsor read. It is written once and never changed by a later edit. */
export interface Agreed {
	site: string;
	package: string;
	where: string;
	pages: string;
	starts: string;
	ends: string;
	voice: number;
	/** Whether it is the whole page. Requests from before 0.19.0 don't say. */
	whole?: boolean;
	/** Its post or episode with the day it is out, its dates in channels, and what they should be about. Requests from before 0.65.0, and those without one, don't say. */
	post?: string;
	brief?: string;
	price: string;
	/** How that price came about, rule by rule, in the words they read. Requests from before 0.43.0, and those without a rule, don't say. */
	steps?: string[];
	/** Whether they named the price themselves. Requests from before 0.50.0 don't say. */
	offer?: boolean;
	/** Whether the ad runs only once it is paid. Requests from before 0.31.0 don't say. */
	prepaid?: boolean;
	/** The days they really have to renew before others are offered the days after theirs. Requests from before 0.42.0 don't say. */
	renew_days?: number;
	sponsored: string;
	website: string;
	email: string;
	desc: string;
	ctatext: string;
	url: string;
	note: string;
	/** For an image ad or a banner. Requests from before 0.18.0 have none of these. */
	format?: string;
	title?: string;
	alt?: string;
	/** The picture's size, such as 300 × 250. */
	picture?: string;
	/** What its placements did in the 30 days before, where the package says so, as it was when this was sent. Requests from before 0.36.0 don't say. */
	past?: string;
	/** The terms they accepted, or empty when there were none. */
	terms: string;
	/** When, in seconds. */
	at: number;
}

/** Every day a package runs from a first one on, or that one alone where it has no ad on the website. */
export const daysOf = (one: Package, starts: string): string[] =>
	one.placements === "" ? [starts] : Array.from({ length: one.days }, (_, at) => addDays(starts, at));

/** How much of each day a package runs from a first one on (daysOf()) is still free, in percent, in the placement where the least is. Without an ad on the website, nothing of it gets scarce by the percent. */
export function leftOf(one: Package, pages: string[], starts: string, placements: Placement[], bookings: Held[]): number[] {
	const days = daysOf(one, starts);
	if (one.placements === "") return days.map(() => 100);
	const each = placements
		.filter((placement) => parts(one.placements).includes(String(placement.id)))
		.map((placement) => leftOn({ sponsor: 0, placement: placement.id, tier: "paid", voice: one.voice, pages, except: [], devices: [] }, bookings, days));
	return days.map((_, at) => Math.min(...each.map((left) => left[at])));
}

/** A post or an episode and the day it is out, in words. */
export const sayPost = (kind: string, day: string): string => t`${told(CHANNEL_KINDS[kind]) || kind}, out on ${written(day)}`;

/** All that is made with a sponsor, in words: a post on its day, and the dates in each channel. */
export const sayMade = (post: string, starts: string, dates: Taking[], channels: Channel[]): string =>
	[...(post ? [sayPost(post, starts)] : []), ...sayTaking(dates, channels)].join("; ");

/** Which terms a form was opened with, so nobody accepts words they weren't shown. */
export async function termsMark(terms: string): Promise<string> {
	if (terms === "") return "";
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(terms)));
	return Array.from(hash.slice(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Keep a request, and return the key of its private link, or null when this
 * sender or this site has too many. Sent twice by the same form, it is kept
 * once.
 */
export async function ask(
	db: D1Database,
	site: Site,
	chosen: Package,
	answers: Answers,
	form: string,
	sender: string,
	server: string,
	now: number,
	placements: Placement[] = [],
	/** Its pictures, the first of them the one that is shown first, and the one they were cut from where the page cut them. */
	sent?: { bucket: R2Bucket; pictures: Picture[]; original?: Picture | null; focus?: string },
	past = "",
	code?: Code,
	/** How much of each of its days is still free (leftOf()). */
	left: number[] = [],
	/** The sponsor whose private page it was sent from, or 0. */
	sentBy = 0,
	dated: Dated = NO_DATES,
): Promise<string | null> {
	await ready(db);
	const { sponsored, website, email, format = "text", title = "", desc, ctatext, url, alt = "", brief = "", note } = answers;
	const placed = chosen.placements === "" ? "" : addDays(answers.starts, chosen.days - 1);
	const { starts } = answers;
	const today = dayIn(now, site.time_zone);
	const dates = datesFor(chosen, starts, dated, today) ?? [];
	const last = [placed || starts, ...dates.map((one) => one.day)].sort().at(-1) as string;
	// Worked out here again. What the form said is never asked.
	const offer = chosen.offers_until !== "";
	const priced = offer ? null : quote(chosen, daysOf(chosen, starts), today, code, left);
	const row = {
		package: chosen.name,
		package_id: chosen.id,
		placements: chosen.placements,
		pages: pagesOf(chosen, answers.page).join(","),
		voice: offered(chosen, answers).voice,
		whole: chosen.whole,
		prepaid: chosen.prepaid,
		renew_days: chosen.placements === "" ? 0 : chosen.renew_days,
		code_id: code?.id ?? 0,
		offers_until: chosen.offers_until,
		offer_for: offer ? chosen.id : 0,
		starts,
		// Without an ad, it is over with the last of its dates.
		ends: last,
		placed_until: "",
		post: chosen.post,
		brief: isBriefed(chosen) ? brief : "",
		// An offer is one price for all of it.
		post_price: priced?.shares ? priced.shares.post : null,
		dates: writeTaking(dates),
		amount: offer ? toUnits(answers.price ?? "", chosen.currency) : (priced?.total ?? null),
		currency: chosen.currency,
		sponsored,
		website,
		email,
		format,
		title,
		desc,
		ctatext,
		url,
		alt,
		img: "",
		img_width: sent?.pictures[0].width ?? 0,
		img_height: sent?.pictures[0].height ?? 0,
		sizes: "",
		original: "",
		focus: sent?.focus ?? "",
		sent_by: sentBy,
		note,
	};
	const named = (keys: string[]) => keys.map((key) => site.pages.find((one) => one.key === key)?.name ?? key).join(", ");
	const agreed: Agreed = {
		...{
			site: site.name,
			package: row.package,
			pages: named(parts(row.pages)),
			starts,
			ends: row.ends,
			voice: row.voice,
			...(row.whole && { whole: true }),
			...(row.prepaid && { prepaid: true }),
			...(offer && { offer: true }),
			...(renewTime(chosen.days, row.renew_days) > 0 && { renew_days: renewTime(chosen.days, row.renew_days) }),
		},
		...(isBriefed(chosen) && { post: sayMade(chosen.post, starts, dates, dated.channels), brief }),
		where: placements
			.filter((one) => parts(chosen.placements).includes(String(one.id)))
			.map((one) => one.name)
			.join(", "),
		price: row.amount === null ? t`Price on request` : priceIn(row.amount, row.currency),
		...(priced && sayQuote(priced).length > 0 && { steps: sayQuote(priced) }),
		...{ sponsored, website, email, desc, ctatext, url, note, terms: site.terms, at: now },
		...(past && { past }),
		...(sent && { format, title, alt, picture: sent.pictures.map((one) => `${one.width} × ${one.height}`).join(", ") }),
	};
	const day = new Date(now * 1000).toISOString().slice(0, 10);
	if (sent) {
		// A look first, so that a flood is turned away before its pictures are kept. What counts is checked again below, as it is written.
		const room = await db
			.prepare(
				`SELECT COALESCE((SELECT sent FROM request_senders WHERE day = ?1 AND sender = ?2), 0) AS sent, (SELECT COUNT(*) FROM sponsor_requests WHERE status = 'new' AND site_id = ?3) AS waiting`,
			)
			.bind(day, sender, site.id)
			.first<{ sent: number; waiting: number }>();
		if (room && (room.sent >= DAILY || room.waiting >= (room.sent === 0 ? ROOM : WAITING))) return null;
		const keep = async (one: Picture): Promise<Cut> => ({ img: await keepPicture(sent.bucket, one), img_width: one.width, img_height: one.height });
		const [first, ...others] = await Promise.all(sent.pictures.map(keep));
		row.img = first.img;
		row.sizes = others.length > 0 ? JSON.stringify(others) : "";
		row.original = sent.original ? (await keep(sent.original)).img : "";
	}
	// One whose request isn't kept goes at once. tidyPictures() finds any this misses.
	const drop = async () => {
		if (sent) await sent.bucket.delete(namesOf(row)).catch((error) => console.error("[flight] A picture wasn't deleted yet:", error));
	};
	const same = async () => {
		const found = REQUEST_KEY.test(form) ? await db.prepare("SELECT * FROM sponsor_requests WHERE form = ?").bind(form).first<SponsorRequest>() : null;
		return (
			found && {
				key: found.key,
				is: found.site_id === site.id && sameOnes(namesOf(found), namesOf(row)) && KEPT.every((name) => PICTURES.has(name) || found[name] === row[name]),
			}
		);
	};
	const before = await same();
	if (before?.is) {
		await drop();
		return before.key;
	}
	const key = newKey();
	// The same form, filled in again with something else, is another request.
	const its = before || !REQUEST_KEY.test(form) ? "" : form;
	const who = linkable(sponsored) ? "A sponsor" : sponsored;
	try {
		const [, kept] = await db.batch([
			db
				.prepare(`INSERT INTO request_senders (day, sender, sent) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET sent = sent + 1 WHERE sent < ${DAILY}`)
				.bind(day, sender),
			db
				.prepare(
					`INSERT INTO sponsor_requests (key, site_id, at, agreed, form, ${KEPT.join(", ")}) SELECT ?1, ?2, ?3, ?4, ?5, ${KEPT.map((_, place) => `?${place + 6}`).join(", ")}
					WHERE changes() > 0 AND (SELECT COUNT(*) FROM sponsor_requests WHERE status = 'new' AND site_id = ?2)
						< (SELECT CASE sent WHEN 1 THEN ${ROOM} ELSE ${WAITING} END FROM request_senders WHERE day = ?${KEPT.length + 6} AND sender = ?${KEPT.length + 7})
						AND (?${KEPT.length + 8} = 0 OR EXISTS (SELECT 1 FROM codes c WHERE c.id = ?${KEPT.length + 8} AND c.enabled = 1 AND (c.ends = '' OR c.ends >= ?${KEPT.length + 9}) AND (c.uses = 0 OR ${USED_CODE} < c.uses)))`,
				)
				.bind(key, site.id, now, JSON.stringify(agreed), its, ...KEPT.map((name) => row[name]), day, sender, row.code_id, today),
			alerting(
				db,
				{
					subject: offer ? `${who} sent an offer to sponsor ${site.name}` : `${who} wants to sponsor ${site.name}`,
					text: `${who} ${offer ? "sent an offer for" : "asked for"} “${chosen.name}” on ${site.name}, from ${starts} to ${row.ends}.\n\n${offer ? `You take offers for it until ${written(chosen.offers_until)}. ` : ""}Nothing runs until you answer it: ${server}/_emdash/admin/plugins/flight/requests`,
				},
				now,
			),
		]);
		if (kept.meta.changes > 0) return key;
		await drop();
		// Pressed twice at the same moment, with the last use of a code.
		const theirs = row.code_id ? await same() : null;
		return theirs?.is ? theirs.key : null;
	} catch (error) {
		await drop();
		// Pressed twice at the same moment. The other one was kept.
		const theirs = String(error).includes("UNIQUE") ? await same() : null;
		if (theirs?.is) return theirs.key;
		throw error;
	}
}

/** What holds the names of pictures. Each has one of its own every time it is sent. */
const PICTURES = new Set<string>(["img", "sizes", "original"]);
const namesOf = (one: Pick<SponsorRequest, "img" | "sizes" | "original">): string[] =>
	[one.img, ...readSizes(one.sizes).map((cut) => cut.img), one.original].filter(Boolean);
const sameOnes = (some: string[], others: string[]): boolean => some.length === others.length && some.every((one, at) => samePicture(one, others[at]));

async function find(db: D1Database, id: number): Promise<SponsorRequest> {
	await ready(db);
	const found = await db.prepare("SELECT * FROM sponsor_requests WHERE id = ?").bind(id).first<SponsorRequest>();
	if (!found) throw new Problem("That request is gone.");
	return found;
}

const reply = (words: string): string => {
	const plain = clean(words, true);
	if (plain.length > LONGEST.note) throw new Problem(`Your note is over ${LONGEST.note} characters.`);
	return plain;
};

/** The sponsor with that name, however it is written. */
export async function sameName(db: D1Database, name: string): Promise<number | null> {
	const { results } = await db.prepare("SELECT id, name FROM sponsors").all<{ id: number; name: string }>();
	return results.find((one) => nameKey(one.name) === nameKey(name))?.id ?? null;
}

const logged = (db: D1Database, id: number, what: string, actor: Actor, now: number, only = "") =>
	db
		.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'request', ?, ? ${only}`)
		.bind(now, actor.name, actor.via, id, what);

/**
 * Make a request a draft booking: the sponsor, its ad, its order and a
 * flight in each placement. Returns the order's ID. One that was declined can
 * still be booked. Its picture goes to the media library.
 *
 * @param sponsor The sponsor it is from, or null for a new one.
 * @param until The last day the draft holds its days, or empty for no end.
 * @param others Other offers for the same package to turn down with it. They are told no more than any other.
 */
export async function bookRequest(
	db: D1Database,
	id: number,
	sponsor: number | null,
	words: string,
	actor: Actor,
	now: number,
	until = "",
	shelf?: Shelf,
	others: number[] = [],
): Promise<number> {
	const one = await find(db, id);
	if (one.status === "booked") throw new Problem("That request is already booked.");
	const all = await load(db, { now, sites: actor.sites, ids: { requests: [id] } });
	// Anyone can type any name, so whose it is is for the operator to say.
	const same = sponsor === null ? await sameName(db, one.sponsored) : null;
	if (same !== null && actor.sites && !(await load(db, { now, sites: actor.sites, ids: { sponsors: [same] } })).sponsors.some((each) => each.id === same))
		throw new Problem(ELSEWHERE);
	if (same !== null)
		throw new Problem(
			`There already is a sponsor named ${one.sponsored}. If this is from them, choose them. If not, give the other one a different name first.`,
		);
	const ids = parts(one.placements).map(Number);
	if (ids.some((placement) => !all.placements.some((other) => other.id === placement)))
		throw new Problem("One of its placements was deleted, so book it by hand.");
	if (readTaking(one.dates).some(({ channel }) => !all.channels.some((each) => each.id === channel)))
		throw new Problem("One of its channels was deleted, so book it by hand.");
	const [site] = all.sites.filter((each) => each.id === one.site_id);
	const { sponsored, website, format, title, desc, ctatext, url, alt, img_width, img_height, starts, ends, currency } = one;
	const said = reply(words);
	const named = { name: `request-${id}`, alt };
	const img = one.img === "" ? "" : shelf ? await toLibrary(shelf, one, named, now) : null;
	if (img === null) throw new Problem("Its picture is gone. Ask them for it, upload it to the media library and book it by hand.");
	const sizes: Cut[] = [];
	const made = [img];
	const copied: string[] = [];
	const values = {
		...{ booking: `request ${id}`, sponsored, website, contact: one.email, desc, ctatext, url, starts, ends, currency },
		...{ format, title, alt, img, img_width, img_height },
		...{
			name: one.package,
			kind: "paid",
			amount: one.amount === null ? "" : fromUnits(one.amount, currency),
			voice: one.voice,
			whole: one.whole === 1,
			prepaid: one.prepaid === 1,
			renew_days: one.renew_days,
			share: 1,
			placements: ids,
			placed_until: one.placed_until,
			pages: parts(one.pages),
			held_until: until,
		},
		...(sponsor !== null && { sponsor_id: sponsor }),
	};
	let kept = false;
	try {
		for (const cut of shelf ? readSizes(one.sizes) : []) {
			const its = await toLibrary(shelf as Shelf, cut, named, now);
			// One that is gone is left out. Its placement says that it has no banner that fits.
			if (!its) continue;
			made.push(its);
			sizes.push({ ...cut, img: its });
		}
		// What they cut the sizes from is worth more to them than the sizes. One of their own was only cut again.
		const worth = one.original ? [{ img: one.original }] : one.focus ? [] : [one, ...readSizes(one.sizes)].filter((each) => each.img !== "");
		const has = sponsor === null ? [] : await picturesOf(db, sponsor);
		const own = shelf ? await shelve(db, shelf.bucket, worth, `(SELECT sponsor_id FROM orders WHERE id = ${ORDER})`, has, now) : { made: [], steps: [] };
		copied.push(...own.made);
		const steps = [
			db
				.prepare(`UPDATE sponsor_requests SET status = 'booked', reply = ?, answered = ?, img = ?, sizes = ?, original = '', order_id = ${ORDER} WHERE id = ?`)
				.bind(said, now, img, sizes.length > 0 ? JSON.stringify(sizes) : "", id),
			...own.steps,
			db.prepare(`UPDATE orders SET package_id = ? WHERE id = ${ORDER}`).bind(one.package_id),
			logged(db, id, "Booked as a draft", actor, now),
			...others.flatMap((other) => [
				db
					.prepare(
						"UPDATE sponsor_requests SET status = 'declined', answered = ? WHERE id = ? AND id <> ? AND status = 'new' AND offer_for = ? AND offer_for <> 0",
					)
					.bind(now, other, id, one.offer_for),
				logged(db, other, "Declined", actor, now, "WHERE changes() > 0"),
			]),
		];
		const { post, post_price, amount } = one;
		const extra = {
			posts: [
				...(post ? [{ kind: post, site: site.id, channel: 0, name: CHANNEL_KINDS[post], day: starts, link: url }] : []),
				...readTaking(one.dates).map(({ channel, day }) => {
					const its = all.channels.find((each) => each.id === channel) as Channel;
					return { kind: its.kind, site: site.id, channel, name: its.name, day, link: url };
				}),
			],
			...(amount !== null &&
				post_price !== null && {
					prices: { ads: amount - post_price, post: post_price },
				}),
		};
		const { id: order, again } = await book(db, values, actor, now, "draft", steps, sizes, extra);
		kept = !again;
		return order;
	} finally {
		if (!kept && shelf) {
			for (const each of made) await fromLibrary(shelf, each);
			if (copied.length > 0) await shelf.bucket.delete(copied);
		}
	}
}

/** The other offers for the same package that wait for an answer, and whether each wants some of the same days on the same pages. */
export function rivalsOf(one: SponsorRequest, requests: SponsorRequest[]): { offer: SponsorRequest; meets: boolean }[] {
	const share = (a: string, b: string) => parts(a).some((each) => parts(b).includes(each));
	return requests
		.filter((each) => each.id !== one.id && each.status === "new" && each.offer_for === one.offer_for && one.offer_for !== 0)
		.map((offer) => ({
			offer,
			meets:
				one.placements !== "" &&
				one.starts <= (offer.placed_until || offer.ends) &&
				offer.starts <= (one.placed_until || one.ends) &&
				(one.pages === "" || offer.pages === "" || share(one.pages, offer.pages)),
		}));
}

/** Say no to a request. The sponsor's link says so. */
export async function declineRequest(db: D1Database, id: number, words: string, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	const [declined] = await db.batch([
		db.prepare("UPDATE sponsor_requests SET status = 'declined', reply = ?, answered = ? WHERE id = ? AND status = 'new'").bind(reply(words), now, id),
		logged(db, id, "Declined", actor, now, "WHERE changes() > 0"),
	]);
	if (declined.meta.changes === 0) throw new Problem("That request was already answered.");
}

/** Say no to several at once, without a note. One that was answered since is left alone. */
export async function declineSeveral(db: D1Database, ids: number[], actor: Actor, now: number): Promise<number> {
	await ready(db);
	const answers = await db.batch(
		ids.flatMap((id) => [
			db.prepare("UPDATE sponsor_requests SET status = 'declined', answered = ? WHERE id = ? AND status = 'new'").bind(now, id),
			logged(db, id, "Declined", actor, now, "WHERE changes() > 0"),
		]),
	);
	return answers.filter((one, place) => place % 2 === 0 && one.meta.changes > 0).length;
}

/** Delete a request and what its sender told. Its link stops working, also where it became the order's. A booking made from it stays. */
export async function deleteRequest(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await find(db, id);
	await db.batch([
		db.prepare("UPDATE order_links SET key = NULL WHERE key = (SELECT key FROM sponsor_requests WHERE id = ?)").bind(id),
		// A booking made with a code stays, and so does its use.
		db
			.prepare("UPDATE codes SET spent = spent + 1 WHERE id = (SELECT code_id FROM sponsor_requests WHERE id = ? AND status = 'booked' AND code_id <> 0)")
			.bind(id),
		db.prepare("DELETE FROM sponsor_requests WHERE id = ?").bind(id),
		logged(db, id, "Deleted", actor, now, "WHERE changes() > 0"),
		db.prepare("DELETE FROM letters WHERE request_id = ?").bind(id),
	]);
}

/** What is wrong by now with the dates a request takes, for the operator. */
export const datesProblems = (one: SponsorRequest, { channels, spots }: Dated, today: string): string[] =>
	readTaking(one.dates).flatMap(({ channel, day }) => {
		const its = channels.find((each) => each.id === channel);
		// With it, as if it were booked.
		const booked = [...spots, { id: 0, channel_id: channel, day, status: "draft", held_until: "" }];
		return its ? [dateProblem(its, day, booked, today)].filter(Boolean) : ["One of its channels was deleted."];
	});
