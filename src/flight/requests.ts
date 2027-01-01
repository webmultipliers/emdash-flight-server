/**
 * Requests: what a sponsor asks for on a site's own page (sponsor.ts), and
 * what the operator makes of it.
 *
 * A request is not a record that runs. Until the operator books it, nothing a
 * stranger sent is in the sponsors, creatives or orders. Booking makes them
 * all at once, as a draft.
 */

import { alerting } from "./alerts.ts";
import { type Spot, type Held, leftOn, openings, type Span, taken } from "./availability.ts";
import { bannerSize, FORMATS, inWords, isWebAddress, LIMITS } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { newKey } from "./links.ts";
import { fromUnits, priceIn, renewTime, toUnits } from "./orders.ts";
import { parts } from "./pages.ts";
import {
	type Cut,
	type EmailAd,
	readEmailAd,
	fromLibrary,
	keepPicture,
	MOST_PICTURE,
	MOST_SIDE,
	type Picture,
	readSizes,
	samePicture,
	type Shelf,
	toLibrary,
} from "./pictures.ts";
import { picturesOf, shelve } from "./shelf.ts";
import { MOST_ADS } from "./ads.ts";
import { askingPrice, POSTS, quote, sayQuote } from "./pricing.ts";
import { isWide, sayWhere, isBoth } from "./reach.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import { homeId, type Site } from "./sites.ts";
import { load } from "./load.ts";
import { nameKey, UNSEEN } from "./same.ts";
import { type Actor, book, type Code, ELSEWHERE, ORDER, type Package, type Placement, Problem, type SponsorRequest, USED_CODE } from "./store.ts";
import { addDays, dayIn, isDay, written } from "./time.ts";
import { takesHouseOnly } from "./positions.ts";
import { CHANNEL_KEYS, channelOf } from "./channels.ts";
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
export const LONGEST = { ...LIMITS, website: 300, email: 254, url: 1000, alt: 200, mail_alt: 200, note: 1000, brief: 2000 };

/** The smallest picture an image ad can have, in pixels. */
export const LEAST = { width: 600, height: 314 };

export const REQUEST_KEY = /^[a-f0-9]{32}$/;

/** How long a declined request is kept, in days. */
export const FORGET = 90;

/** What a sponsor fills in. */
export type Answers = Record<"package" | "page" | "starts" | "sponsored" | "website" | "email" | "desc" | "ctatext" | "url" | "note" | "agree", string> &
	Partial<Record<"format" | "title" | "alt" | "picture" | "code" | "price" | "share" | "brief" | "mail_alt" | "mail_picture", string>>;

/** The most pictures read from one form. */
export const MOST_FILES = 24;

/** What one placement of a package takes: a banner in one of its sizes. */
export interface Wants {
	name: string;
	sizes: string[];
}

/** A placement as a page for sponsors has it: with the name of its site, where what is sold there is on several. */
export type Place = Placement & { site?: string };
const calledAs = ({ name, site }: Place): string => (site ? `${name} (${site})` : name);

/** Whether a package is a post or an episode and nothing else, which needs no ad. */
export const isPost = (one: Pick<Package, "post" | "placements">): boolean => one.post !== "" && one.placements === "";

/** The placements of a package that one ad is for: all of them, or where it is on the web and in emails, those of each apart. */
function groupsOf(one: Package, placements: Place[]): { main: Place[]; mail: Place[] } {
	const its = placements.filter((placement) => parts(one.placements).includes(String(placement.id)));
	if (!isBoth(one.placements, placements)) return { main: its, mail: [] };
	const [main, mail] = CHANNEL_KEYS.map((key) => its.filter((placement) => channelOf(placement) === key));
	return { main, mail };
}

interface Kinds {
	formats: string[];
	sizes: string[];
	wants: Wants[];
}

/**
 * The kinds of ad a sponsor can send for a package: what all of its placements take. A banner comes in the sizes they have, one of them at least for each.
 * One that is on the web and in emails takes an ad for each. This is the one for the web, and emailKindsOf() the other.
 */
export function kindsOf(one: Package, placements: Place[]): Kinds {
	return isPost(one) ? { formats: [], sizes: [], wants: [] } : kindsIn(one, groupsOf(one, placements).main);
}

/** What such a package takes for its emails, or null where one ad is for all of it. */
export function emailKindsOf(one: Package, placements: Place[]): Kinds | null {
	const { mail } = groupsOf(one, placements);
	return mail.length === 0 ? null : kindsIn({ ...one, network: "" }, mail);
}

function kindsIn(one: Package, its: Place[]): Kinds {
	const wants = its.map((placement) => ({ name: calledAs(placement), sizes: parts(placement.sizes) }));
	const sizes = [...new Set(wants.flatMap((each) => each.sizes))];
	const takes = (format: string) => its.every((placement) => parts(placement.formats).includes(format));
	// A stranger can't send every kind: an HTML ad is a program.
	const formats = Object.keys(FORMATS).filter(
		(format) =>
			formatOf(format).asked &&
			(one.network === "" || one.network === format) &&
			takes(format) &&
			(format === "text" || one.pictures === 1) &&
			(format !== "banner" || (wants.length > 0 && wants.every((each) => each.sizes.length > 0))),
	);
	return formats.includes("banner") ? { formats, sizes, wants } : { formats, sizes: [], wants: [] };
}

/** The sizes one picture is cut into for a package, each with where it goes. A placement gets as many as one flight can hold. */
export function cutsOf(one: Package, placements: Place[]): Record<"image" | "banner" | "mail", [string, string][]> {
	const { formats, wants } = kindsOf(one, placements);
	const cut = (wants: Wants[]) => {
		const most = Math.max(1, Math.min(MOST_ADS, Math.floor(MOST_FILES / Math.max(1, wants.length))));
		const cuts = new Map<string, string[]>();
		for (const { name, sizes } of wants) for (const size of sizes.slice(0, most)) cuts.set(size, [...(cuts.get(size) ?? []), name]);
		return [...cuts].map(([size, where]): [string, string] => [size, where.join(", ")]);
	};
	const names = groupsOf(one, placements).main.map(calledAs);
	return {
		image: formats.includes("image") ? [[BEST, names.join(", ")]] : [],
		banner: cut(wants),
		mail: cut(emailKindsOf(one, placements)?.wants ?? []),
	};
}

/** What keeps a package off its site's page, today. */
export function packageProblems(one: Package, placements: Placement[], today: string, sites: Pick<Site, "id" | "name" | "enabled">[] = []): string[] {
	const its = placements.filter((placement) => parts(one.placements).includes(String(placement.id)));
	const problems = its.filter((each) => !each.enabled).map((each) => `${each.name} is off.`);
	const wide = isWide(one, placements);
	if (wide) problems.push(...sites.filter((site) => !site.enabled && its.some((each) => each.site_id === site.id)).map((site) => `${site.name} is off.`));
	if (one.network !== "" && its.length === 0) problems.push(`No placement of the network takes ${inWords(one.network)}s yet.`);
	else if (its.length === 0 && one.post === "") problems.push("It has no placement and no post or episode, so there is nothing to sell.");
	problems.push(...its.filter(({ position }) => takesHouseOnly(position)).map(({ name }) => `${name} shows as a reader leaves, which is for house ads only.`));
	if (one.offers_until !== "" && one.offers_until < today)
		problems.push(`Offers for it ended on ${written(one.offers_until)}. Choose one under Requests. To sell it again, change that day or empty it.`);
	if (isPost(one)) return problems;
	const { main, mail } = groupsOf(one, placements);
	const pictured = { ...one, pictures: 1 };
	const none = (some: Place[]) =>
		`${some.map((placement) => placement.name).join(" and ")} ${some.length === 1 ? "takes no" : "have no"} kind of ad ${some.length === 1 ? "a sponsor can send" : "in common"}.`;
	if (kindsOf(one, placements).formats.length === 0)
		problems.push(
			kindsOf(pictured, placements).formats.length > 0
				? "Its placements don’t all take text ads. Turn on “Let sponsors send a picture”, or choose others."
				: none(main),
		);
	// An email shows only pictures.
	if (emailKindsOf(one, placements)?.formats.length === 0)
		problems.push(
			emailKindsOf(pictured, placements)?.formats.length
				? "An ad in an email is a picture. Turn on “Let sponsors send a picture”, or leave its emails out."
				: none(mail),
		);
	return problems;
}

/** What a package takes of a placement. An email has no pages. */
const spotOf = (one: Package, placement: Placement, pages: string[]): Spot => ({
	...{ sponsor: 0, placement: placement.id, tier: "paid", voice: one.voice },
	...{ pages: channelOf(placement) === "email" ? [] : pages, except: [], devices: [] },
});

/** The first days a package can start, on the pages it would be for. */
export function packageOpenings(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string): Span[] {
	const busy = placements
		.filter((placement) => parts(one.placements).includes(String(placement.id)))
		.flatMap((placement) => taken(spotOf(one, placement, pages), bookings));
	return openings(busy, one.days, { starts: addDays(today, 1), ends: addDays(today, AHEAD) });
}

/**
 * The day after which a package could start on more days than now, because a
 * booking someone is still deciding about is only held until then. Or empty.
 */
export function heldUntil(one: Package, pages: string[], placements: Placement[], bookings: Held[], today: string): string {
	const open = (some: Held[]) => JSON.stringify(packageOpenings(one, pages, placements, some, today));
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
	/** Those for its emails, where they have an ad of their own. */
	mailed: (Picture | Uint8Array)[] = [],
): { answers: Answers; problems: Partial<Answers>; used: Picture[]; usedInMail: Picture[] } {
	const names = ["package", "starts", "sponsored", "website", "email", "title", "desc", "ctatext", "url", "alt", "mail_alt", "brief", "note", "agree"] as const;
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
	const mail = chosen ? emailKindsOf(chosen, placements) : null;
	if (!mail) answers.mail_alt = "";
	let [used, usedInMail]: Picture[][] = [[], []];
	// Where there is only one kind, the form doesn't ask.
	const asked = sent.get("format") ?? "";
	// A post alone has no ad, whatever kind another package on the form asked for.
	const adless = chosen !== undefined && isPost(chosen);
	const format = adless ? "text" : asked || (formats.length === 1 ? formats[0] : "text");
	const asks = adless ? [] : (ASKS[format] ?? []);
	answers.format = format;
	if (!chosen?.post) answers.brief = "";
	const problems: Partial<Answers> = {};
	// What an ad of this kind doesn't show isn't kept.
	for (const name of ["title", "desc", "ctatext", "alt"] as const) if (!asks.includes(name)) answers[name] = "";
	const empty: Partial<Answers> = {
		sponsored: t`Enter your business’s name.`,
		email: t`Enter your email address.`,
		url: adless ? t`Enter the address it links to.` : t`Enter the address your ad opens.`,
		website: t`Enter your website’s address.`,
		...(chosen?.post && { brief: chosen.post === "episode" ? t`Write what the episode should be about.` : t`Write what the post should be about.` }),
		...(asks.includes("title") && { title: t`Write your headline.` }),
		// An image ad says the most in its picture and headline.
		...(format === "text" && !adless && { desc: t`Write your message.` }),
		...(asks.includes("ctatext") && { ctatext: t`Write your link’s text.` }),
		...(asks.includes("alt") && { alt: t`Describe the picture for people who can’t see it.` }),
		...(mail && { mail_alt: t`Describe the picture for people who can’t see it.` }),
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
	if (mail) {
		const read = usedOf("banner", mailed, mail.wants);
		if (typeof read === "string") problems.mail_picture = read;
		else usedInMail = read;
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
	return { answers, problems, used, usedInMail };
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
	"network",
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
	"email_price",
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
	"email_ad",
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
	/** Its post or episode with the day it is out, and what that should be about. Requests from before 0.65.0, and those without one, don't say. */
	post?: string;
	brief?: string;
	price: string;
	/** How that price came about, rule by rule, in the words they read. Requests from before 0.43.0, and those without a rule, don't say. */
	steps?: string[];
	/** Whether they named the price themselves. Requests from before 0.50.0 don't say. */
	offer?: boolean;
	/** Whether it said yes to a proposal of the site's. Requests from before 0.112.0 don't say. */
	proposal?: boolean;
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
	/** What the picture for its emails shows, and its size, where the ad above is for the website. Requests from before 0.108.0 don't say. */
	mail?: { alt: string; picture: string };
	/** What its placements did in the 30 days before, where the package says so, as it was when this was sent. Requests from before 0.36.0 don't say. */
	past?: string;
	/** The terms they accepted, or empty when there were none. */
	terms: string;
	/** When, in seconds. */
	at: number;
}

/** Every day a package runs from a first one on, or the day of its post when that is all it has. */
export const daysOf = (one: Package, starts: string): string[] =>
	one.placements === "" ? [starts] : Array.from({ length: one.days }, (_, at) => addDays(starts, at));

/** How much of each day a package runs from a first one on (daysOf()) is still free, in percent, in the placement where the least is. A post alone is always free. */
export function leftOf(one: Package, pages: string[], starts: string, placements: Placement[], bookings: Held[]): number[] {
	const days = daysOf(one, starts);
	if (one.placements === "") return days.map(() => 100);
	const each = placements
		.filter((placement) => parts(one.placements).includes(String(placement.id)))
		.map((placement) => leftOn(spotOf(one, placement, pages), bookings, days));
	return days.map((_, at) => Math.min(...each.map((left) => left[at])));
}

/** A post or an episode and the day it is out, in words. */
export const sayPost = (kind: string, day: string): string => t`${told(POSTS[kind]) || kind}, out on ${written(day)}`;

/** Which terms a form was opened with, so nobody accepts words they weren't shown. */
export async function termsMark(terms: string): Promise<string> {
	if (terms === "") return "";
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(terms)));
	return Array.from(hash.slice(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Pictures as a form brings them: each size, the first of them the one that is shown first, what they were cut from, and the point that stays in view. */
interface Sent {
	pictures: Picture[];
	original?: Picture | null;
	focus?: string;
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
	placements: Place[] = [],
	/** Its pictures, and those for its emails. */
	sent?: { bucket: R2Bucket; mail?: Sent } & Sent,
	past = "",
	code?: Code,
	/** How much of each of its days is still free (leftOf()). */
	left: number[] = [],
	/** The sponsor whose private page it was sent from, or 0. */
	sentBy = 0,
	/** The proposal it says yes to, or 0. That is accepted with it, once. */
	proposal = 0,
): Promise<string | null> {
	await ready(db);
	const { sponsored, website, email, format = "text", title = "", desc, ctatext, url, alt = "", brief = "", note } = answers;
	const placed = chosen.placements === "" ? "" : addDays(answers.starts, chosen.days - 1);
	const { starts } = answers;
	const today = dayIn(now, site.time_zone);
	// Worked out here again. What the form said is never asked.
	const offer = chosen.offers_until !== "";
	const priced = offer ? null : quote(chosen, daysOf(chosen, starts), today, code, left);
	const row = {
		package: chosen.name,
		package_id: chosen.id,
		network: chosen.network === "" ? 0 : 1,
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
		// A post alone is over on its day.
		ends: placed || starts,
		placed_until: "",
		post: chosen.post,
		brief: chosen.post ? brief : "",
		// An offer is one price for all of it.
		post_price: chosen.post && priced?.shares ? priced.shares.post : null,
		email_price: chosen.email_price === null ? null : (priced?.shares?.mail ?? null),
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
		img_width: sent?.pictures[0]?.width ?? 0,
		img_height: sent?.pictures[0]?.height ?? 0,
		sizes: "",
		original: "",
		focus: sent?.focus ?? "",
		email_ad: "",
		sent_by: sentBy,
		note,
	};
	const named = (keys: string[]) => keys.map((key) => site.pages.find((one) => one.key === key)?.name ?? key).join(", ");
	// A post is on the package's own website, wherever it was asked for.
	const home = placements.find((each) => homeId(each) === chosen.site_id)?.site;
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
		...(chosen.post && { post: `${sayPost(chosen.post, starts)}${chosen.site_id === site.id || !home ? "" : t`, on ${home}`}`, brief }),
		where: `${chosen.network ? t`The entire network, with the websites that are added while your ad runs. Today it is ` : ""}${sayWhere(
			parts(chosen.placements),
			placements,
			[site, ...placements.flatMap((one) => (one.site ? [{ id: homeId(one), name: one.site }] : []))],
			site.id,
		)}`,
		price: row.amount === null ? t`Price on request` : priceIn(row.amount, row.currency),
		...(priced && sayQuote(priced).length > 0 && { steps: sayQuote(priced) }),
		...{ sponsored, website, email, desc, ctatext, url, note, terms: site.terms, at: now },
		...(past && { past }),
		...(proposal > 0 && { proposal: true }),
		...(sent && { format }),
		...(sent && sent.pictures.length > 0 && { title, alt, picture: sizesOf(sent.pictures) }),
		...(sent?.mail && { mail: { alt: answers.mail_alt ?? "", picture: sizesOf(sent.mail.pictures) } }),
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
		row.img = first?.img ?? "";
		row.sizes = others.length > 0 ? JSON.stringify(others) : "";
		row.original = sent.original ? (await keep(sent.original)).img : "";
		if (sent.mail) {
			const { pictures, original, focus = "" } = sent.mail;
			const its: EmailAd = {
				...{ alt: answers.mail_alt ?? "", focus },
				...{ cuts: await Promise.all(pictures.map(keep)), original: original ? (await keep(original)).img : "" },
			};
			row.email_ad = JSON.stringify(its);
		}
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
				is:
					found.site_id === site.id &&
					sameOnes(namesOf(found), namesOf(row)) &&
					["alt", "focus"].every((name) => mailSays(found, name) === mailSays(row, name)) &&
					KEPT.every((name) => PICTURES.has(name) || found[name] === row[name]),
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
						AND (?${KEPT.length + 8} = 0 OR EXISTS (SELECT 1 FROM codes c WHERE c.id = ?${KEPT.length + 8} AND c.enabled = 1 AND (c.ends = '' OR c.ends >= ?${KEPT.length + 9}) AND (c.uses = 0 OR ${USED_CODE} < c.uses)))
						AND (?${KEPT.length + 10} = 0 OR EXISTS (SELECT 1 FROM proposals WHERE id = ?${KEPT.length + 10} AND accepted = 0 AND key IS NOT NULL))`,
				)
				.bind(key, site.id, now, JSON.stringify(agreed), its, ...KEPT.map((name) => row[name]), day, sender, row.code_id, today, proposal),
			...(proposal > 0 ? [db.prepare("UPDATE proposals SET accepted = ? WHERE id = ? AND changes() > 0").bind(now, proposal)] : []),
			alerting(
				db,
				{
					subject:
						proposal > 0
							? `${who} said yes to your proposal for ${site.name}`
							: offer
								? `${who} sent an offer to sponsor ${site.name}`
								: `${who} wants to sponsor ${site.name}`,
					text: `${who} ${proposal > 0 ? "accepted your proposal of" : offer ? "sent an offer for" : "asked for"} “${chosen.name}” on ${site.name}${isWide(chosen, placements) ? `, which is for ${chosen.network ? "the entire network" : "several websites"}` : ""}, from ${starts} to ${row.ends}.\n\n${offer ? `You take offers for it until ${written(chosen.offers_until)}. ` : ""}Nothing runs until you answer it: ${server}/_emdash/admin/plugins/flight/requests`,
				},
				now,
			),
		]);
		if (kept.meta.changes > 0) return key;
		await drop();
		// Pressed twice at the same moment, with the last use of a code or for one proposal.
		const theirs = row.code_id || proposal ? await same() : null;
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
const PICTURES = new Set<string>(["img", "sizes", "original", "email_ad"]);
const namesOf = (one: Pick<SponsorRequest, "img" | "sizes" | "original" | "email_ad">): string[] => {
	const mail = readEmailAd(one.email_ad);
	return [one.img, ...[...readSizes(one.sizes), ...(mail?.cuts ?? [])].map((cut) => cut.img), one.original, mail?.original ?? ""].filter(Boolean);
};
const mailSays = (one: Pick<SponsorRequest, "email_ad">, name: string): unknown => readEmailAd(one.email_ad)?.[name as "alt" | "focus"];
const sizesOf = (pictures: Picture[]): string => pictures.map((one) => `${one.width} × ${one.height}`).join(", ");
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
	// One without a key is from before there were any, until the repair of 0.99.14 is done.
	const { results } = await db
		.prepare("SELECT id, name FROM sponsors WHERE name_key IN (?, '') ORDER BY id")
		.bind(nameKey(name))
		.all<{ id: number; name: string }>();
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
	const wanted = parts(one.placements).map(Number);
	const has = (placement: number) => all.placements.some((other) => other.id === placement);
	if (actor.sites && !wanted.every(has)) {
		const elsewhere = await db
			.prepare(`SELECT 1 FROM placements WHERE id IN (SELECT value FROM json_each(?)) AND site_id NOT IN ${listOf(actor.sites)}`)
			.bind(JSON.stringify(wanted))
			.first();
		if (elsewhere) throw new Problem("It is also for sites you don’t work on. Ask an administrator to book it.");
	}
	// The network is what it is on the day it is booked.
	const ids = one.network ? wanted.filter(has) : wanted;
	if (!ids.every(has) || (ids.length === 0 && wanted.length > 0)) throw new Problem("One of its placements was deleted, so book it by hand.");
	const [site] = all.sites.filter((each) => each.id === one.site_id);
	const { sponsored, website, format, title, desc, ctatext, url, alt, img_width, img_height, starts, ends, currency } = one;
	const said = reply(words);
	const named = { name: `request-${id}`, alt };
	const img = one.img === "" ? "" : shelf ? await toLibrary(shelf, one, named, now) : null;
	if (img === null) throw new Problem("Its picture is gone. Ask them for it, upload it to the media library and book it by hand.");
	const sizes: Cut[] = [];
	const made = [img];
	const copied: string[] = [];
	const mail = readEmailAd(one.email_ad);
	const inMail: Cut[] = [];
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
		for (const cut of shelf && mail ? mail.cuts : []) {
			const its = await toLibrary(shelf as Shelf, cut, { ...named, alt: mail?.alt ?? "" }, now);
			if (!its) continue;
			made.push(its);
			inMail.push({ ...cut, img: its });
		}
		if (mail && inMail.length === 0)
			throw new Problem("The picture for its emails is gone. Ask them for it, upload it to the media library and book it by hand.");
		// What they cut the sizes from is worth more to them than the sizes. One of their own was only cut again.
		const worthOf = (original: string, focus: string, cuts: Cut[]) => (original ? [{ img: original }] : focus ? [] : cuts.filter((each) => each.img !== ""));
		const worth = [
			...worthOf(one.original, one.focus, [one, ...readSizes(one.sizes)]),
			...(mail ? worthOf(mail.original, mail.focus, mail.cuts).filter((each) => !samePicture(each.img, one.original)) : []),
		];
		const theirs = sponsor === null ? [] : await picturesOf(db, sponsor);
		const own = shelf ? await shelve(db, shelf.bucket, worth, `(SELECT sponsor_id FROM orders WHERE id = ${ORDER})`, theirs, now) : { made: [], steps: [] };
		copied.push(...own.made);
		const steps = [
			db
				.prepare(
					`UPDATE sponsor_requests SET status = 'booked', reply = ?, answered = ?, img = ?, sizes = ?, original = '', email_ad = ?, order_id = ${ORDER} WHERE id = ?`,
				)
				.bind(said, now, img, sizes.length > 0 ? JSON.stringify(sizes) : "", mail ? JSON.stringify({ ...mail, cuts: inMail, original: "" }) : "", id),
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
		const { post, post_price, email_price, amount } = one;
		const extra = {
			site: site.id,
			network: one.network === 1,
			...(post && {
				post: { kind: post, site: all.packages.find((each) => each.id === one.package_id)?.site_id ?? site.id, name: POSTS[post], day: starts, link: url },
			}),
			...(amount !== null &&
				(post_price !== null || email_price !== null) && {
					prices: { ads: amount - (post_price ?? 0), post: post_price ?? 0, ...(email_price !== null && { mail: email_price }) },
				}),
			...(mail && { mail: { alt: mail.alt, cuts: inMail } }),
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
