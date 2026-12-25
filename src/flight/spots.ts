/**
 * Weak spots in an ad, for whoever is about to approve it: words that are hard
 * to read or get cut off, a picture that will look soft, a description that
 * says nothing. They are advice. None of them stops an ad or refuses a yes,
 * and what couldn't be looked at is said too. Pure.
 */

import { type Ad, bannerSize, isWorded, SHAPE, shapeNote, SIZES, wordsIn } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { t } from "./words.ts";

/** One thing that could be better. */
export interface Spot {
	/** The part of the ad it is about. */
	about: string;
	says: string;
}
export interface Looked {
	spots: Spot[];
	/** What wasn't looked at, so that silence isn't taken for a yes. */
	unsure: string[];
}

/** The longest word that fits the narrowest slots without running out of them, in characters. */
const LONG_WORD = 22;
/** How wide an image ad's picture should be to stay sharp, in pixels. */
const SHARP = 600;
/** The least contrast between small text and what is behind it, by WCAG 2. */
const CONTRAST = 4.5;
/** How much of an ad's code is read, in characters, and how many of its rules. */
const MOST_CODE = 200_000;
const MOST_RULES = 400;

const EMPTY_WORDS = /^(an?|the)?\s*(ad|advert|advertisement|banner|graphic|image|img|logo|photo|picture)s?\.?$/i;
const FILE_NAME = /^\S+\.(avif|gif|jpe?g|png|webp)$/i;
const VAGUE = /^(click( here)?|here|link|more|go)\W*$/i;

const NAMED: Record<string, string> = {
	...{ black: "#000", white: "#fff", red: "#f00", green: "#008000", blue: "#00f", yellow: "#ff0", orange: "#ffa500", purple: "#800080" },
	...{ gray: "#808080", grey: "#808080", silver: "#c0c0c0", navy: "#000080", teal: "#008080", maroon: "#800000", lightgray: "#d3d3d3", darkgray: "#a9a9a9" },
};

/** A color as red, green and blue, or null when it isn't a plain one. */
function rgb(written: string): number[] | null {
	const text = written.trim().toLowerCase();
	const color = Object.hasOwn(NAMED, text) ? NAMED[text] : text;
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(color)?.[1];
	if (hex) return (hex.length === 3 ? [...hex].map((one) => one + one) : (hex.match(/../g) ?? [])).map((one) => Number.parseInt(one, 16));
	const parts = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:\s*[,/]\s*(?:1|1\.0+|100%))?\s*\)$/.exec(color);
	return parts?.slice(1, 4).map(Number) ?? null;
}

const light = (color: number[]): number => {
	const [red, green, blue] = color.map((one) => (one / 255 <= 0.04045 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4));
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** How far two colors are apart, from 1 to 21, as WCAG counts it. */
export function contrast(one: number[], other: number[]): number {
	const [high, low] = [light(one), light(other)].sort((a, b) => b - a);
	return (high + 0.05) / (low + 0.05);
}

/** The colors in an HTML ad that are too close together. Only what its own rules say can be compared. */
function pale(html: string): { spots: string[]; unsure: string[] } {
	const code = html.slice(0, MOST_CODE);
	const styles = [...code.matchAll(/<style[^>]*>([^<]*)/gi)].map(([, css]) => css.replace(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//g, "")).join("\n");
	const rules = [...[...styles.matchAll(/\{([^{}]*)\}/g)], ...[...code.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)]].slice(0, MOST_RULES).map(([, rule]) => {
		const value = (name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, "i").exec(rule)?.[1].trim() ?? "";
		return { color: value("color"), behind: value("background-color") || value("background") };
	});
	const written = rules.filter((one) => one.color !== "" && !/^(inherit|currentcolor|unset)$/i.test(one.color));
	const grounds = [...new Set(rules.map((one) => one.behind).filter(Boolean))];
	const known = grounds.flatMap((one) => (rgb(one) ? [one] : []));
	const spots = new Set<string>();
	let odd = grounds.length > known.length;
	for (const { color, behind } of written) {
		const text = rgb(color);
		if (!text || (behind !== "" && !rgb(behind))) {
			odd = true;
			continue;
		}
		// Which box is inside which isn't known here, so it is only a weak spot when it is one on every background there is.
		const all = behind ? [behind] : known.length > 0 ? known : ["white"];
		const far = Math.max(...all.map((one) => contrast(text, rgb(one) as number[])));
		if (far < CONTRAST && (behind !== "" || grounds.length === known.length))
			spots.add(
				t`Text in ${color} is hard to read on ${all.length === 1 ? all[0] : t`any of its backgrounds`}. Its contrast is ${far.toFixed(1)}, and ${CONTRAST} is enough.`,
			);
	}
	return {
		spots: [...spots].slice(0, 3),
		unsure: [
			t`Colors were only compared with the backgrounds in the ad’s own code, or with white where it has none.${odd ? t` Some of them couldn’t be read.` : ""}`,
		],
	};
}

/**
 * Look at an ad as it is, or as someone wants it.
 *
 * @param html An HTML ad's code, or null when it couldn't be read.
 * @param sizes The sizes its placements have room for. Without any, the usual ones.
 */
export function weakSpots(ad: Ad, html: string | null = null, sizes: string[] = []): Looked {
	const spots: Spot[] = [];
	const add = (about: string, says: string) => spots.push({ about, says });
	const unsure: string[] = [];
	const { picture } = formatOf(ad.format);
	const pictured = picture !== "none";
	if (isWorded(ad.format)) {
		const words = [
			[t`Message`, ad.desc],
			...(wordsIn(ad.format).includes("title") ? [[t`Headline`, ad.title]] : []),
			[t`Link text`, ad.ctatext],
			[t`Business name`, ad.sponsored],
		];
		for (const [name, text] of words) {
			const long = text.split(/[\s-]+/).find((one) => [...one].length > LONG_WORD);
			if (long) add(name, t`The word “${long}” is so long that it can be cut off on a phone.`);
			if (/[!?]{2,}|\.{4,}/.test(text)) add(name, t`Its punctuation is repeated. Once is enough.`);
			if (/\s{2,}|\s[,.!?;:]/.test(text)) add(name, t`It has a space too many.`);
			const shouted = text.match(/\b\p{Lu}{4,}\b/gu) ?? [];
			if (name !== t`Business name` && shouted.length >= 2) add(name, t`Several words are in capitals, which are harder to read.`);
		}
		if (VAGUE.test(ad.ctatext)) add(t`Link text`, t`“${ad.ctatext}” doesn’t say what opens. “See the plans” does.`);
	}
	if (/^http:/i.test(ad.url)) add(t`Link`, t`It starts with http://, so browsers can warn before they open it. Try the same address with https://.`);
	if (pictured) {
		if (ad.alt === "") add(t`What it shows`, t`Nothing says it, for people who can’t see it.`);
		else if (EMPTY_WORDS.test(ad.alt.trim()) || FILE_NAME.test(ad.alt.trim()))
			add(t`What it shows`, t`“${ad.alt}” doesn’t say it. Write what someone would see.`);
	}
	if (picture === "shaped" && ad.img !== "") {
		const cut = shapeNote(ad);
		if (cut) add(t`Picture`, cut);
		if (ad.img_width > 0 && ad.img_width < SHARP)
			add(t`Picture`, t`It is ${ad.img_width} pixels wide, so it can look soft. ${SHARP * 2} by ${Math.round((SHARP * 2) / SHAPE)} is sharp everywhere.`);
	}
	if (picture === "sized" && ad.img !== "" && ad.img_width > 0) {
		const known = sizes.length > 0 ? sizes : Object.keys(SIZES);
		if (bannerSize(ad, known) === "")
			add(
				t`Picture`,
				t`The banner is ${ad.img_width} by ${ad.img_height}, which ${sizes.length > 0 ? t`none of its placements has room for` : t`is no usual size`}.`,
			);
	}
	if (picture === "shaped" || picture === "sized" || picture === "poster")
		unsure.push(
			ad.img !== "" && ad.img_width === 0
				? t`The picture’s size isn’t known, and nobody looked at the words in it.`
				: t`Words inside the picture weren’t looked at. Check that they are easy to read on a phone.`,
		);
	if (ad.format === "html") {
		if (html === null) unsure.push(t`Its code couldn’t be read, so its colors weren’t looked at.`);
		else {
			const { spots: colors, unsure: rest } = pale(html);
			spots.push(...colors.map((says) => ({ about: t`Colors`, says })));
			unsure.push(...rest);
		}
	}
	return { spots, unsure };
}
