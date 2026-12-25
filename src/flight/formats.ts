/**
 * What each kind of ad is, in one place: its words, what it needs so that
 * everyone can use it, its picture for dark pages, what stands for it in a
 * newsletter or on paper, and the most it may cost. The rest of Flight reads it
 * from here, and tests/formats.test.ts holds every kind to all of it. Pure.
 */

import type { Ad } from "./creative.ts";
import { filmProblems, soundProblems } from "./film.ts";
import { answerProblems, answersOf, cardProblems } from "./inside.ts";
import { MOST_COUPON } from "./limits.ts";
import { written } from "./time.ts";

export type Written = "sponsored" | "title" | "desc" | "ctatext";

/** What stands for an ad where nothing moves and nothing is asked for: in a newsletter, and on paper. */
export interface Still {
	/** Its picture's key, or empty. */
	img: string;
	alt: string;
	/** The size it is drawn in is its own, or as wide as there is room. */
	fits: "own" | "wide";
	/** Whether the picture says it all, so that the words are only for where it can't be shown. */
	alone: boolean;
	title: string;
	says: string;
	ctatext: string;
}

/** The most that one showing costs which was also seen, and that nobody pressed. */
export interface Cost {
	/** To this server: the script, the question, the count and its files. */
	requests: number;
	/** Written in the database. Forgetting it a day later is a part of one more, shared with others (tokens.ts). */
	rows: number;
	/** What the server answers about it, in bytes. */
	bytes: number;
}

export interface Format {
	name: string;
	/** What it is, in half a sentence, for a list of kinds. */
	what: string;
	/** What it is good for, for whoever chooses one. */
	good: string;
	/** The words Flight writes, in the order they are read, and whether it can't do without them. One with none brings its own. */
	words: Partial<Record<Written, "must" | "may">>;
	/** Its picture: in one shape for all, the one that stands there until a film plays, in one of its placement's sizes, or only where the ad itself can't be shown. */
	picture: "none" | "shaped" | "poster" | "sized" | "spare";
	/** Whether it goes in slots of a size. */
	sized: boolean;
	/**
	 * Whether an email can carry it as it is. An email holds words, pictures and links: nothing in it can be pressed,
	 * played or filled in, and nothing changes once it is sent. If not, what a newsletter gets of it and what is lost.
	 */
	mail: true | string;
	/** Whether it can have another picture for dark pages, by its `dark`. If not, why it needs none. */
	dark: true | string;
	/** Whether its words can change on set days and count down to one (days.ts). */
	days?: true;
	/** Whether a stranger can send one with a request. */
	asked: boolean;
	/** What a website is told about it, in this order. One of `OWN` (creative.ts) only when the ad has it. */
	fields: (keyof Ad)[];
	/** What a report calls it. */
	saying: keyof Ad;
	/** What it can't be used by everyone without: the field, and what is said while that is empty. */
	access: Partial<Record<keyof Ad, string>>;
	/** Where the keyboard goes in it, in order. */
	keyboard: string;
	/** What else is wrong with one, that no other kind has. */
	lacks?: (ad: Ad) => string[];
	still: (ad: Ad) => Still;
	most: Cost;
	/** A made-up one that runs, for the tests and the playground. */
	example: Partial<Ad>;
}

const NOT_SEEN = "Its image has no description for people who can’t see it.";
const picture = (letter: string): string => `${letter.repeat(26)}.png`;
const worded = ({ img, alt, title, desc, ctatext }: Ad, more: Partial<Still> = {}): Still => ({
	...{ img, alt, fits: "wide", alone: false, title, says: desc, ctatext },
	...more,
});
/** A coupon's code where nobody can press anything. */
const codeOf = ({ coupon, coupon_ends: ends }: Ad): string => `The code is ${coupon}${ends ? `, until ${written(ends)}` : ""}.`;
/** The cards of the made-up one: what each says and shows. */
const CARDS = [
	["Bread knives", "A knife cuts a loaf"],
	["Cutting boards", "Three boards of oak"],
	["Sharpeners", "A knife on a stone"],
];
const pictured = ({ img, alt }: Ad): Still => ({ img, alt, fits: "own", alone: true, title: "", says: alt, ctatext: "" });

export const KINDS_OF_AD = {
	text: {
		name: "Text ad",
		what: "the sponsor’s name, a message and a link",
		good: "Works on every page and in every newsletter, and is the least work to make.",
		words: { sponsored: "must", desc: "must", ctatext: "must" },
		picture: "none",
		sized: false,
		dark: "Its words take the page’s own colors.",
		days: true,
		asked: true,
		mail: true,
		fields: ["sponsored", "desc", "ctatext", "url"],
		saying: "desc",
		access: {},
		keyboard: "The link.",
		still: (ad) => worded(ad, { img: "", title: "" }),
		most: { requests: 3, rows: 3, bytes: 1200 },
		example: { sponsored: "Acme Tools", desc: "Bread knives that stay sharp for years.", ctatext: "See the knives" },
	},
	image: {
		name: "Image ad",
		what: "a picture beside a headline, a message and a link",
		good: "For a product that is easier to show than to describe.",
		words: { sponsored: "must", title: "must", desc: "may", ctatext: "must" },
		picture: "shaped",
		sized: false,
		dark: true,
		days: true,
		asked: true,
		mail: true,
		fields: ["sponsored", "title", "desc", "ctatext", "url", "img", "alt", "icon", "dark"],
		saying: "title",
		access: { alt: NOT_SEEN },
		keyboard: "The link. The picture opens the same address, so the keyboard passes it by.",
		still: (ad) => worded(ad),
		most: { requests: 5, rows: 3, bytes: 1700 },
		example: {
			...{ sponsored: "Acme Tools", title: "A knife that knows bread", desc: "Sharp for years.", ctatext: "See the knives" },
			...{ img: picture("A"), img_width: 1200, img_height: 628, alt: "A bread knife beside a loaf", icon: picture("B"), dark: picture("C") },
		},
	},
	native: {
		name: "Native ad",
		what: "a picture, a headline and one line that take on the look of the page, for a list of articles",
		good: "For something worth reading, in a list where a box would look out of place. It can’t lose its label.",
		words: { sponsored: "must", title: "must", desc: "may" },
		picture: "shaped",
		sized: false,
		dark: true,
		days: true,
		asked: false,
		mail: true,
		fields: ["sponsored", "title", "desc", "url", "img", "alt", "dark"],
		saying: "title",
		access: { alt: NOT_SEEN },
		keyboard: "The headline, which is the link. The picture opens the same address, so the keyboard passes it by.",
		still: (ad) => worded({ ...ad, ctatext: "" }),
		most: { requests: 5, rows: 3, bytes: 1600 },
		example: {
			...{ sponsored: "Acme Tools", title: "How a knife is made, from bar to blade", desc: "A morning in the workshop." },
			...{ img: picture("A"), img_width: 1200, img_height: 628, alt: "A bread knife beside a loaf", dark: picture("C") },
		},
	},
	cards: {
		name: "Cards",
		what: "two to six pictures to go through, each with its own link",
		good: "For several products at once, or a story in steps. The results say how often each card was pressed.",
		words: { sponsored: "must", title: "must" },
		picture: "shaped",
		sized: false,
		dark: true,
		asked: false,
		mail: "Only its first card, as one picture with one link. An email has no row to go through.",
		fields: ["sponsored", "title", "url", "img", "alt", "dark", "cards"],
		saying: "title",
		access: { alt: NOT_SEEN },
		keyboard: "Each card in turn, which is one link, and the row follows. Then the two buttons that move it, where not all cards fit.",
		lacks: cardProblems,
		still: (ad) => worded({ ...ad, desc: "", ctatext: "" }),
		most: { requests: 9, rows: 3, bytes: 4800 },
		example: {
			...{ sponsored: "Acme Tools", title: CARDS[0][0], img: picture("A"), img_width: 1200, img_height: 628, alt: CARDS[0][1] },
			cards: JSON.stringify(CARDS.slice(1).map(([title, alt], at) => ({ title, url: `https://example.com/${at + 2}`, img: picture("GH"[at]), dark: "", alt }))),
		},
	},
	coupon: {
		name: "Coupon",
		what: "an offer with a code to copy, and the day it ends",
		good: "For a sale. The results say how often the code was copied, and the ad stops by itself on its last day.",
		words: { sponsored: "must", title: "must", desc: "may", ctatext: "must" },
		picture: "none",
		sized: false,
		dark: "Its words take the page’s own colors.",
		days: true,
		asked: false,
		mail: "The offer and its code as words. Nobody can copy the code with a button there, and an email that was sent doesn’t end on the last day.",
		fields: ["sponsored", "title", "desc", "ctatext", "url", "coupon", "coupon_ends"],
		saying: "title",
		access: { coupon: "It has no code to copy." },
		keyboard: "The button that copies the code, and then the link.",
		lacks: ({ coupon = "" }) => ([...coupon].length > MOST_COUPON ? [`Its code is over ${MOST_COUPON} characters.`] : []),
		still: (ad) => worded(ad, { img: "", says: [ad.desc, codeOf(ad)].filter(Boolean).join(" ") }),
		most: { requests: 4, rows: 3, bytes: 1600 },
		example: {
			...{ sponsored: "Acme Tools", title: "20% off every knife", desc: "One code for each order.", ctatext: "See the knives" },
			...{ coupon: "BREAD20", coupon_ends: "2099-12-31" },
		},
	},
	poll: {
		name: "Poll",
		what: "one question with answers to choose from, and then how others answered",
		good: "For a sponsor who wants to hear something back. Only totals are kept.",
		words: { sponsored: "must", title: "must", desc: "may", ctatext: "must" },
		picture: "none",
		sized: false,
		dark: "Its words take the page’s own colors.",
		asked: false,
		mail: "Only the question and its answers as words, with the link. Nobody can answer in an email, so nothing is asked and nothing is counted.",
		fields: ["sponsored", "title", "desc", "ctatext", "url", "answers"],
		saying: "title",
		access: { answers: "It has no answers to choose from." },
		keyboard: "Each answer, which is a button, then the link. Once one is pressed, the keyboard is at the result.",
		lacks: answerProblems,
		still: (ad) =>
			worded(ad, {
				img: "",
				says: answersOf(ad)
					.map((one) => one.says)
					.join(" · "),
			}),
		most: { requests: 4, rows: 3, bytes: 1600 },
		example: {
			...{ sponsored: "Acme Tools", title: "How do you cut bread?", desc: "A long knife with teeth makes the fewest crumbs.", ctatext: "See the knives" },
			answers: "A bread knife\nWhatever is clean\nBy hand",
		},
	},
	video: {
		name: "Video",
		what: "a short film with its captions, which a reader starts, or which starts without sound where a placement lets it",
		good: "For something that has to move to be understood. It never makes a sound by itself.",
		words: { sponsored: "must", title: "must", desc: "may", ctatext: "must" },
		picture: "poster",
		sized: false,
		dark: "A film and its first picture fill their whole box.",
		asked: false,
		mail: "Only its first picture, with the words and the link. No mail app plays a film.",
		fields: ["sponsored", "title", "desc", "ctatext", "url", "img", "alt", "film", "captions", "silent"],
		saying: "title",
		access: { alt: NOT_SEEN, film: "It has no film yet." },
		keyboard: "The browser’s own player with its buttons, then the link.",
		lacks: filmProblems,
		still: (ad) => worded(ad),
		most: { requests: 8, rows: 3, bytes: 7000 },
		example: {
			...{ sponsored: "Acme Tools", title: "One loaf, four seconds", desc: "", ctatext: "See the knives" },
			...{ img: picture("A"), img_width: 1200, img_height: 628, alt: "A bread knife beside a loaf" },
			...{ film: `${"V".repeat(26)}.webm`, captions: "WEBVTT\n\n00:00.500 --> 00:03.500\nIt cuts by itself. Almost." },
		},
	},
	audio: {
		name: "Audio",
		what: "a short recording that only a reader starts, with the words that are said",
		good: "For a podcast, a song or a voice. The words are there for whoever can’t listen.",
		words: { sponsored: "must", title: "must", desc: "may", ctatext: "must" },
		picture: "none",
		sized: false,
		dark: "Its words take the page’s own colors, and the browser draws its player.",
		asked: false,
		mail: "Only the words that are said, with the link. No mail app plays a recording.",
		fields: ["sponsored", "title", "desc", "ctatext", "url", "film", "seconds", "spoken"],
		saying: "title",
		access: { film: "It has no recording yet.", spoken: "The words that are said are missing, for people who can’t hear them." },
		keyboard: "The browser’s own player with its buttons, then the words that are said, which open, then the link.",
		lacks: soundProblems,
		still: (ad) => worded(ad, { img: "", says: ad.spoken ?? "" }),
		most: { requests: 4, rows: 3, bytes: 4000 },
		example: {
			...{ sponsored: "Acme Tools", title: "Two bells for a sharper knife", desc: "", ctatext: "See the knives" },
			...{ film: `${"W".repeat(26)}.mp3`, seconds: "4", spoken: "Two bells ring. This recording is made up, and nothing is said in it." },
		},
	},
	banner: {
		name: "Banner",
		what: "a picture in a fixed size, with its own words in it",
		good: "For a sponsor who has a finished picture in a common size.",
		words: {},
		picture: "sized",
		sized: true,
		dark: true,
		asked: true,
		mail: true,
		fields: ["sponsored", "url", "img", "alt", "dark"],
		saying: "alt",
		access: { alt: NOT_SEEN },
		keyboard: "The banner, which is a link.",
		still: pictured,
		most: { requests: 4, rows: 3, bytes: 800 },
		example: { sponsored: "Acme Tools", img: picture("D"), img_width: 300, img_height: 250, alt: "Acme Tools: bread knives, 20% off", dark: picture("E") },
	},
	html: {
		name: "HTML ad",
		what: "a small page of its own, in a frame",
		good: "For an ad an agency built, or another company’s tag. It can’t reach the page around it.",
		words: {},
		picture: "spare",
		sized: true,
		dark: "Its own CSS says how it looks.",
		asked: false,
		mail: "Only the picture you chose for it, with the link. No mail app runs an ad’s code.",
		fields: ["sponsored", "url", "code", "size", "alt", "img"],
		saying: "alt",
		access: { alt: "It doesn’t say what it shows, for people who can’t see it." },
		keyboard: "Into the frame, and then as its own code says.",
		still: pictured,
		most: { requests: 4, rows: 3, bytes: 800 },
		example: {
			sponsored: "Acme Tools",
			code: `0/${"a".repeat(32)}`,
			size: "300x250",
			alt: "Acme Tools: a knife cuts a loaf",
			img: picture("F"),
			img_width: 300,
			img_height: 250,
		},
	},
} satisfies Record<string, Format>;

/** What a kind of ad is. One that isn't known, as an older version left it, is read as a text ad. */
export const formatOf = (format: string): Format => (Object.hasOwn(KINDS_OF_AD, format) ? KINDS_OF_AD[format as keyof typeof KINDS_OF_AD] : KINDS_OF_AD.text);

/** A made-up ad of a kind, whole. */
export const exampleOf = (format: string): Ad => ({
	...{ format, sponsored: "", title: "", desc: "", ctatext: "", url: "https://example.com/knives", img: "", img_width: 0, img_height: 0, alt: "", icon: "" },
	...formatOf(format).example,
});

/** What each kind costs, as docs/costs.md says it. */
export const costTable = (): string =>
	[
		"| Kind of ad | Requests, at most | Rows written | Answer, at most |",
		"| --- | --- | --- | --- |",
		...Object.values(KINDS_OF_AD as Record<string, Format>).map(
			({ name, most }) => `| ${name} | ${most.requests} | ${most.rows} | ${(most.bytes / 1000).toFixed(1)} KB |`,
		),
	].join("\n");
