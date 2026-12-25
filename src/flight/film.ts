/**
 * What an ad plays: a film or a recording from the media library. Its captions
 * as a reader's browser takes them, how long a recording is, and what is wrong
 * with either. Pure.
 */

import type { Ad } from "./creative.ts";
import { FILM_KEY, MOST_CAPTIONS, MOST_FILM, MOST_SPOKEN, SOUND_KEY } from "./limits.ts";

/** One caption: from which second to which, and its words. */
export type Cue = [number, number, string];

const seconds = (said: string) =>
	said
		.replace(",", ".")
		.split(":")
		.reduce((sum, part) => sum * 60 + Number(part), 0);

/** Captions as WebVTT or SubRip files have them. What can't be read is left out. */
export function cuesOf(text = ""): Cue[] {
	return text
		.replace(/\r\n?/g, "\n")
		.split(/\n\s*\n/)
		.flatMap((block): Cue[] => {
			const lines = block.split("\n");
			const at = lines.findIndex((line) => line.includes("-->"));
			const [, from, to] = /^\s*((?:\d+:)?\d+:\d\d[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d\d[.,]\d+)/.exec(lines[at] ?? "") ?? [];
			const says = lines
				.slice(at + 1)
				.map((line) =>
					line
						.split(/<[^<>]*>/)
						.join("")
						.replace(/[<>]/g, "")
						.trim(),
				)
				.filter(Boolean)
				.join("\n");
			return from && says && seconds(to) > seconds(from) ? [[seconds(from), seconds(to), says]] : [];
		});
}

/** A size in words, such as 1.4 MB. */
export const megabytes = (bytes: number): string =>
	`${Math.max(0.1, bytes / 1_000_000)
		.toFixed(1)
		.replace(/\.0$/, "")} MB`;

const heavy = ({ film_size: size }: Ad): string[] =>
	Number(size) > MOST_FILM ? [`Its file is ${megabytes(Number(size))}, and ${megabytes(MOST_FILM)} is the most. Readers pay for every byte.`] : [];

/** What is wrong with a film besides its words and its first picture. */
export function filmProblems(ad: Ad): string[] {
	const captions = ad.captions ?? "";
	return [
		...(ad.film && !FILM_KEY.test(ad.film) ? ["Its film isn’t an MP4 or a WebM file."] : []),
		...heavy(ad),
		...(ad.silent
			? []
			: captions === ""
				? ["It has no captions for people who can’t hear it. If nothing is said in it, say so."]
				: cuesOf(captions).length === 0
					? ["Its captions can’t be read. Paste a WebVTT or SubRip file, with a line such as 00:01.000 --> 00:04.000 over each."]
					: []),
		...([...captions].length > MOST_CAPTIONS ? [`Its captions are over ${MOST_CAPTIONS} characters.`] : []),
	];
}

/** The same for a recording. */
export const soundProblems = (ad: Ad): string[] => [
	...(ad.film && !SOUND_KEY.test(ad.film) ? ["Its recording isn’t an MP3 or an M4A file."] : []),
	...heavy(ad),
	...([...(ad.spoken ?? "")].length > MOST_SPOKEN ? [`The words that are said are over ${MOST_SPOKEN} characters.`] : []),
];

/** An MP4's boxes in a part of it: each name, and where its content begins and ends. */
function* boxes(view: DataView, from: number, to: number): Generator<[string, number, number]> {
	for (let at = from; at + 8 <= to; ) {
		const name = String.fromCharCode(...[4, 5, 6, 7].map((one) => view.getUint8(at + one)));
		const said = view.getUint32(at);
		const large = said === 1 && at + 16 <= to;
		const size = said === 0 ? to - at : large ? Number(view.getBigUint64(at + 8)) : said;
		if (size < 8) return;
		yield [name, at + (large ? 16 : 8), Math.min(at + size, to)];
		at += size;
	}
}

function lengthOfMp4(view: DataView): number {
	for (const [outer, from, to] of boxes(view, 0, view.byteLength)) {
		if (outer !== "moov") continue;
		for (const [name, at, end] of boxes(view, from, to)) {
			if (name !== "mvhd") continue;
			const long = view.getUint8(at) === 1;
			if (at + (long ? 32 : 20) > end) return 0;
			return (long ? Number(view.getBigUint64(at + 24)) : view.getUint32(at + 16)) / (view.getUint32(at + (long ? 20 : 12)) || 1);
		}
	}
	return 0;
}

const RATES = [44100, 48000, 32000];
/** Kilobits a second of a third layer’s frame, in MPEG 1 and in the later ones. */
const FIRST = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const LATER = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

function lengthOfMp3(view: DataView): number {
	const isTagged = view.byteLength > 10 && view.getUint8(0) === 0x49 && view.getUint8(1) === 0x44 && view.getUint8(2) === 0x33;
	// The size of what is before the sound is written in seven bits of each byte.
	let at = isTagged ? 10 + [6, 7, 8, 9].reduce((sum, one) => sum * 128 + (view.getUint8(one) & 127), 0) : 0;
	while (at + 4 < view.byteLength && !(view.getUint8(at) === 0xff && (view.getUint8(at + 1) & 0xe6) === 0xe2)) at++;
	if (at + 48 > view.byteLength) return 0;
	const head = view.getUint32(at);
	const version = (head >> 19) & 3;
	const kilobits = (version === 3 ? FIRST : LATER)[(head >> 12) & 15];
	const rate = RATES[(head >> 10) & 3] / (version === 3 ? 1 : version === 2 ? 2 : 4);
	if (!kilobits || !rate) return 0;
	// One whose quality changes says at its beginning how many frames it has.
	const alone = ((head >> 6) & 3) === 3;
	const note = at + 4 + (version === 3 ? (alone ? 17 : 32) : alone ? 9 : 17);
	const says = String.fromCharCode(...[0, 1, 2, 3].map((one) => view.getUint8(note + one)));
	if (["Xing", "Info"].includes(says) && view.getUint8(note + 7) & 1) return (view.getUint32(note + 8) * (version === 3 ? 1152 : 576)) / rate;
	return ((view.byteLength - at) * 8) / (kilobits * 1000);
}

/** How long a recording is, in whole seconds, or 0 where its file doesn’t say. */
export function lengthOf(file: ArrayBuffer): number {
	const view = new DataView(file);
	try {
		return Math.round(lengthOfMp4(view) || lengthOfMp3(view)) || 0;
	} catch {
		return 0;
	}
}

/** A length as players say it, such as 1:05. */
export const minutes = (length: number): string => `${Math.floor(length / 60)}:${String(length % 60).padStart(2, "0")}`;
