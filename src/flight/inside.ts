/**
 * What some ads hold several of, such as the cards of a cards ad. The first is
 * the ad itself, with its own words and picture, and the others are a list in
 * one column. In a form each part of each one is a field of its own, such as
 * `card_2_title`. Pure.
 */

import type { Ad } from "./creative.ts";
import { ANSWERS, IMAGE_KEY, isWebAddress, LIMITS } from "./limits.ts";

/** One of them: words, pictures and links by name. What it doesn't have is empty. */
export type Piece = Record<string, string>;

interface Kind {
	/** How its fields begin in a form. */
	field: string;
	/** What one is called. */
	name: string;
	/** The numbers they go by. */
	first: number;
	last: number;
	/** What each has. */
	has: string[];
}

export const SEVERAL = {
	cards: { field: "card", name: "Card", first: 2, last: 6, has: ["title", "url", "img", "dark", "alt"] },
	// What the ad says from another day on. What is empty stays as it was (days.ts).
	stretches: { field: "then", name: "Change", first: 1, last: 5, has: ["from", "title", "desc", "ctatext", "img", "dark", "alt"] },
} satisfies Record<string, Kind>;
export type Several = keyof typeof SEVERAL;

const kinds = Object.entries(SEVERAL) as [Several, Kind][];
export const isSeveral = (name: string): name is Several => Object.hasOwn(SEVERAL, name);

/** The fields of one of them in a form, each with the part it is. */
export const fieldsOf = (name: Several, number: number): [field: string, part: string][] =>
	SEVERAL[name].has.map((part) => [`${SEVERAL[name].field}_${number}_${part}`, part]);
export const numbersOf = (name: Several): number[] => Array.from({ length: SEVERAL[name].last - SEVERAL[name].first + 1 }, (_, at) => SEVERAL[name].first + at);

/** Read a list as it is kept, or as a tool sends it. What can't be read is no list. */
export function piecesIn(kept: unknown): Piece[] {
	try {
		const list = typeof kept === "string" ? (kept === "" ? [] : JSON.parse(kept)) : kept;
		return Array.isArray(list) ? list.filter((one): one is Piece => typeof one === "object" && one !== null) : [];
	} catch {
		return [];
	}
}

/** The others as one text to keep: from a list, with the fields a form sent over it. One with nothing in it is left out. */
export function gather(name: Several, values: Record<string, unknown>): string {
	const list = piecesIn(values[name]);
	const word = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
	const pieces = numbersOf(name).map((number, at) =>
		Object.fromEntries(fieldsOf(name, number).map(([field, part]) => [part, word(values[field] ?? list[at]?.[part])])),
	);
	const some = pieces.filter((one) => Object.values(one).some(Boolean));
	return some.length === 0 ? "" : JSON.stringify(some);
}

/** The same as a form's fields. */
export function scatter(ad: object): Record<string, string> {
	return Object.fromEntries(
		kinds.flatMap(([name]) =>
			piecesIn((ad as Record<string, unknown>)[name]).flatMap((one, at) =>
				fieldsOf(name, SEVERAL[name].first + at).map(([field, part]) => [field, one[part] ?? ""]),
			),
		),
	);
}

/** Every picture that is in one of an ad's lists. */
export const keysIn = (ad: object): string[] =>
	kinds.flatMap(([name]) => piecesIn((ad as Record<string, unknown>)[name]).flatMap((one) => [one.img, one.dark].filter(Boolean)));

/** In SQL: whether an ad's lists hold a picture, by its key. A key is a text of its own in them, and no other text can be one. */
export const HOLDS_KEY = (table: string, key: string): string => kinds.map(([name]) => `instr(${table}.${name}, '"' || ${key} || '"') > 0`).join(" OR ");

/** All cards of a cards ad, the ad's own first. */
export const cardsOf = (ad: Ad): Piece[] => [{ title: ad.title, url: ad.url, img: ad.img, dark: ad.dark ?? "", alt: ad.alt }, ...piecesIn(ad.cards)];

/** What is wrong with the cards after the first, whose problems are the ad's own. */
export function cardProblems(ad: Ad): string[] {
	const others = cardsOf(ad).slice(1);
	if (others.length === 0) return ["It has only one card. It needs two to six."];
	return others.flatMap((one, at) => {
		const its = `Card ${at + 2}`;
		return [
			!one.title && `${its} has no words.`,
			[...(one.title ?? "")].length > LIMITS.title && `The words of card ${at + 2} are over ${LIMITS.title} characters.`,
			!isWebAddress(one.url ?? "") && `The link of card ${at + 2} isn’t a full web address, such as https://example.com/.`,
			!IMAGE_KEY.test(one.img ?? "") && `${its} has no image.`,
			one.img && !one.alt && `The image of card ${at + 2} has no description for people who can’t see it.`,
		].filter((problem): problem is string => Boolean(problem));
	});
}

/** A poll's answers, one on each line. In a quiz the right one begins with a star. */
export const answersOf = ({ answers = "" }: Pick<Ad, "answers">): { says: string; right: boolean }[] =>
	answers
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => ({ says: line.replace(/^\*\s*/, ""), right: line.startsWith("*") }));

/** What is wrong with a poll's answers. */
export function answerProblems(ad: Ad): string[] {
	const all = answersOf(ad);
	const { least, most, long } = ANSWERS;
	return [
		all.length > 0 && all.length < least && "It has only one answer to choose from. It needs two to five.",
		all.length > most && `It has more than ${most} answers.`,
		all.some((one) => [...one.says].length > long) && `One of its answers is over ${long} characters.`,
		all.filter((one) => one.right).length > 1 && "More than one of its answers has a star. Only one can be right.",
	].filter((problem): problem is string => Boolean(problem));
}

/** Every link of an ad, each with what it is called. */
export const linksIn = (ad: Ad): { name: string; url: string }[] => [
	{ name: "Link", url: ad.url },
	...(ad.format === "cards" ? piecesIn(ad.cards).map((one, at) => ({ name: `Link of card ${at + 2}`, url: one.url ?? "" })) : []),
];
