/** What a message holds, and what keeps a booking from running. What sets each kind of ad apart is in formats.ts. Pure. */

import { IMAGE_KEY, isWebAddress, LIMITS } from "./limits.ts";
import { BY_DAY, countdown, dayProblems, LEFT, onDay, stretchesOf } from "./days.ts";
import { formatOf, KINDS_OF_AD, type Written } from "./formats.ts";
import type { NoticeLabel } from "./political.ts";
import { brief } from "./time.ts";
import { type Cue, cuesOf } from "./film.ts";
import { answersOf, isSeveral, type Piece, piecesIn, SEVERAL, type Several } from "./inside.ts";
import { t } from "./words.ts";

export const FORMATS: Record<string, string> = Object.fromEntries(Object.entries(KINDS_OF_AD).map(([format, { name }]) => [format, name]));

/** Whether Flight writes an ad's words. A banner and an HTML ad bring their own. */
export const isWorded = (format: string): boolean => Object.keys(formatOf(format).words).length > 0;

/** The words a kind of ad shows, in the order they are read. */
export const wordsIn = (format: string): Written[] => Object.keys(formatOf(format).words) as Written[];

export { IMAGE_KEY, IMAGE_TYPES, isWebAddress, LIMITS } from "./limits.ts";

/** Kinds of ad as a sentence lists them, such as “a text ad or an image ad”. */
export const listKinds = (formats = Object.keys(FORMATS)): string => {
	const names = formats.map((one) => (/s$/.test(FORMATS[one]) ? "" : /^[AEIO]|^HTML/.test(FORMATS[one]) ? "an " : "a ") + inWords(one));
	return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
};
/** A kind of ad in the middle of a sentence. */
export const inWords = (format: string): string => (FORMATS[format] ?? format).replace(/^[A-Z](?![A-Z])/, (first) => first.toLowerCase());

/** What a new placement takes. A banner needs a size too. */
export const DEFAULT_FORMATS = ["text", "image"];

const NAMES = { sponsored: "sponsor name", title: "headline", desc: "message", ctatext: "link text" };

/** An image ad's picture is 1.91 to 1. */
export const SHAPE = 1.91;
const SLACK = 0.02;

/** The banner sizes most ads are made in. A placement can take any other. */
export const SIZES: Record<string, string> = {
	"300x250": "300 × 250, medium rectangle",
	"336x280": "336 × 280, large rectangle",
	"728x90": "728 × 90, leaderboard",
	"970x90": "970 × 90, large leaderboard",
	"970x250": "970 × 250, billboard",
	"300x600": "300 × 600, half page",
	"160x600": "160 × 600, skyscraper",
	"320x50": "320 × 50, phone banner",
	"320x100": "320 × 100, large phone banner",
};
export const SIZE = /^[1-9]\d{1,3}x[1-9]\d{1,3}$/;

/** What a creative names its HTML by: the bundle its files are in, or 0, and the code itself (html.ts). */
export const CODE = /^(0|[a-f0-9]{32})\/([a-f0-9]{32})$/;

/** A message, whatever its format. A text ad has no title and no pictures, and a banner is only a picture. */
/** What only some ads have, each in a column of its own that is empty for the others. */
export const OWN = ["dark", "cards", "coupon", "coupon_ends", "answers", "film", "film_size", "seconds", "captions", "silent", "spoken", ...BY_DAY] as const;
export type Own = (typeof OWN)[number];

/** The ones a kind of ad can have. */
export const ownFor = (format: string): Own[] => {
	const { fields, days } = formatOf(format);
	return OWN.filter((name) => fields.includes(name) || (days && (BY_DAY as readonly string[]).includes(name)));
};

export interface Ad extends Partial<Record<Own, string>> {
	format: string;
	sponsored: string;
	title: string;
	desc: string;
	ctatext: string;
	url: string;
	/** The main image and the icon, each by its key in the media library. An HTML ad shows the image where its code can't load. */
	img: string;
	img_width: number;
	img_height: number;
	alt: string;
	icon: string;
	/** An HTML ad's code, by its name, and its size, such as 300x250. Empty is as wide as its slot and as tall as it needs. */
	code?: string;
	size?: string;
	/** What the daily look found (found.ts). It is never told to a website. */
	found?: string;
}

/** Which of some sizes a banner is, or empty. A picture twice as large, for sharp screens, counts too. */
export function bannerSize({ img_width: width, img_height: height }: Pick<Ad, "img_width" | "img_height">, sizes: string[]): string {
	return [`${width}x${height}`, `${width / 2}x${height / 2}`].find((size) => sizes.includes(size)) ?? "";
}

/** The size of slot an ad needs, of the ones a placement has, or empty when it needs none. */
export const slotSize = (ad: Pick<Ad, "format" | "img_width" | "img_height" | "size">, sizes: string[]): string =>
	formatOf(ad.format).picture === "sized" ? bannerSize(ad, sizes) : ad.format === "html" && sizes.includes(ad.size ?? "") ? (ad.size ?? "") : "";

/** Whether an ad goes only where there is room for its size. */
export const isSized = ({ format, size }: Pick<Ad, "format" | "size">): boolean => formatOf(format).picture === "sized" || (format === "html" && Boolean(size));

/** What a report calls a message: the words of it that say the most. */
export const saying = (ad: Pick<Ad, "format" | "title" | "alt" | "desc">): string =>
	String(ad[formatOf(ad.format).saying as "title"] ?? "").replaceAll(LEFT, "…");

export type Fields = Partial<Omit<Ad, Several | "answers" | "captions">> & { answers?: string[]; captions?: Cue[] } & Partial<Record<Several, Piece[]>> & {
		/** How many days are left, today included, and the seconds until today ends where the site is. */
		countdown?: { days: number; seconds: number };
	} & Partial<NoticeLabel>;

/** One of the things only some ads have, as a website is told it: a list as a list, without what is empty in it, and never which answer is right. */
const told = (name: keyof Ad, value: Ad[keyof Ad]) =>
	name === "answers"
		? answersOf({ answers: String(value) }).map((one) => one.says)
		: name === "captions"
			? cuesOf(String(value))
			: isSeveral(name)
				? piecesIn(value).map((one) => Object.fromEntries(Object.entries(one).filter(([, each]) => each !== "")))
				: (value ?? "");

/** The day it is where an ad shows, and the seconds until that is over. */
export interface Clock {
	day: string;
	left: number;
}

/** What a website is told about a message: only what its format shows, as it is on that day. A banner is shown in a size. */
export function served(its: Ad, size = "", clock?: Clock): Fields {
	const now = clock ? onDay(its, clock.day) : its;
	const { fields, picture } = formatOf(now.format);
	const count = clock ? countdown(now, clock.day) : null;
	const ad = count && count.days < 0 ? { ...now, [count.field]: now.after ?? "" } : now;
	return {
		// What it doesn't have isn't said, so that no other ad's answer grows.
		...Object.fromEntries(fields.filter((name) => ad[name] || !OWN.includes(name as Own)).map((name) => [name, told(name, ad[name])])),
		...(picture === "sized" && { size: size || bannerSize(ad, Object.keys(SIZES)) || `${ad.img_width}x${ad.img_height}` }),
		// The browser counts on by itself, so a page that stays open is right after midnight too.
		...(clock && count && count.days >= 0 && { countdown: { days: count.days, seconds: clock.left }, after: ad.after }),
	};
}

/** What it has of its own, by name, for whoever compares two. */
export const ownOf = (ad: Ad): Partial<Record<Own, string>> =>
	Object.fromEntries(
		ownFor(ad.format)
			.filter((name) => ad[name])
			.map((name) => [name, ad[name]]),
	);

export interface Shown {
	key: string;
	/** Which one it is, when it isn't the ad's first picture. */
	what: string;
	alt: string;
	/** Whether it is for a dark page, so that it is looked at on one. */
	dark?: boolean;
}

/** Every picture of an ad that a person has to look at before it runs, the first one first. */
export function picturesOf(ad: Ad): Shown[] {
	const { fields } = formatOf(ad.format);
	return [
		...(fields.includes("img") ? [{ key: ad.img, what: "", alt: ad.alt }] : []),
		...(fields.includes("dark") ? [{ key: ad.dark ?? "", what: "On a dark page", alt: ad.alt, dark: true }] : []),
		...ownFor(ad.format)
			.filter(isSeveral)
			.flatMap((name) =>
				(name === "stretches" ? stretchesOf(ad) : piecesIn(ad[name])).flatMap((one, at) => {
					const { name: called, first } = SEVERAL[name];
					const its = name === "stretches" ? `From ${brief(one.from)}` : `${called} ${first + at}`;
					return [
						{ key: one.img ?? "", what: its, alt: one.alt ?? "" },
						{ key: one.dark ?? "", what: `${its} on a dark page`, alt: one.alt ?? "", dark: true },
					];
				}),
			),
	].filter((one) => IMAGE_KEY.test(one.key));
}

/** Where a sponsor pays: a web address, and only over https. */
export const isPayLink = (value: string): boolean => value.startsWith("https://") && isWebAddress(value);

/** What is wrong with a message, in plain words, on any day it runs. */
export function creativeProblems(ad: Ad): string[] {
	const first = problemsOf(ad);
	const later = formatOf(ad.format).days
		? stretchesOf(ad).flatMap(({ from }) =>
				problemsOf(onDay(ad, from))
					.filter((one) => !first.includes(one))
					.map((one) => `From ${brief(from)}: ${one}`),
			)
		: [];
	return [...first, ...later, ...dayProblems(ad)];
}

function problemsOf(ad: Ad): string[] {
	const problems: string[] = [];
	const { words, picture, access, lacks } = formatOf(ad.format);
	for (const field of wordsIn(ad.format)) {
		if (ad[field] === "") {
			if (words[field] === "must") problems.push(`It has no ${NAMES[field]}.`);
		} else if ([...ad[field]].length > LIMITS[field]) problems.push(`Its ${NAMES[field]} is over ${LIMITS[field]} characters.`);
	}
	if (!isWebAddress(ad.url)) problems.push("Its link isn’t a full web address, such as https://example.com/.");
	if (ad.format === "html" && !CODE.test(ad.code ?? "")) problems.push("It has no HTML yet.");
	problems.push(...(lacks?.(ad) ?? []));
	const needed = picture !== "none" && picture !== "spare";
	if (needed && ad.img === "") problems.push("It has no image.");
	else if (picture === "sized" && (!ad.img_width || !ad.img_height))
		problems.push("Its image’s size isn’t known. Upload it again as a PNG, JPEG, GIF or WebP.");
	for (const [field, says] of Object.entries(access)) {
		// Without a picture there is nothing to describe yet.
		if (!ad[field as "alt"] && !(needed && field === "alt" && ad.img === "")) problems.push(says);
	}
	return problems;
}

/** What to know about a picture that still runs, or null. */
export function shapeNote({ format, img, img_width: width, img_height: height }: Ad): string | null {
	if (formatOf(format).picture !== "shaped" || img === "" || !width || !height || Math.abs(width / height / SHAPE - 1) <= SLACK) return null;
	return t`The image is ${width} by ${height}. It is shown ${SHAPE} to 1, such as 1200 by 628, so its edges are cut off.`;
}
