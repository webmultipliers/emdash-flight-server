/**
 * A picture without what cameras and programs write beside it: where it was
 * taken, when, on whose phone, and the short video some phones add. Pure.
 *
 * The picture itself is copied as it is, so it loses no quality. What a
 * browser needs to draw it right stays: its colors, and which way up it is.
 * A part that can't be read is copied too, for the browser to make of it what
 * it can.
 */

import type { Picture } from "./pictures.ts";

const word = (data: Uint8Array, at: number, length: number): string => String.fromCharCode(...data.subarray(at, at + length));

function joined(parts: Uint8Array[]): Uint8Array {
	const all = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0));
	let at = 0;
	for (const one of parts) {
		all.set(one, at);
		at += one.length;
	}
	return all;
}

/** Which way up an Exif block says its picture is, from 1 to 8. 1 is as it was stored. */
function turned(exif: Uint8Array): number {
	try {
		const view = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
		const little = word(exif, 0, 2) === "II";
		const first = view.getUint32(4, little);
		for (let one = 0; one < view.getUint16(first, little); one++) {
			const at = first + 2 + one * 12;
			if (view.getUint16(at, little) !== 0x0112) continue;
			const way = view.getUint16(at + 8, little);
			return way >= 1 && way <= 8 ? way : 1;
		}
	} catch {
		// It ended too early.
	}
	return 1;
}

/** An Exif block that says only that. */
const turn = (way: number): Uint8Array =>
	Uint8Array.of(
		0xff,
		0xe1,
		0,
		34,
		...[69, 120, 105, 102, 0, 0],
		...[77, 77, 0, 42, 0, 0, 0, 8],
		0,
		1,
		...[1, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0],
		0,
		0,
		0,
		0,
	);

function jpeg(data: Uint8Array): Uint8Array {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const kept = [data.subarray(0, 2)];
	let at = 2;
	while (at + 4 <= data.length && data[at] === 0xff) {
		const marker = data[at + 1];
		if (marker === 0xff) {
			at += 1;
			continue;
		}
		// The end. Whatever comes after it is no part of the picture.
		if (marker === 0xd9) break;
		let end = at + 2 + view.getUint16(at + 2);
		if (marker === 0xda) {
			// The picture's own data has no length. It goes on to the next marker that isn't part of it.
			while (end < data.length && !(data[end] === 0xff && data[end + 1] !== 0 && data[end + 1] !== 0xff && !(data[end + 1] >= 0xd0 && data[end + 1] <= 0xd7)))
				end++;
		}
		const starts = word(data, at + 4, 12);
		if (marker === 0xe1 && starts.startsWith("Exif\0\0")) {
			const way = turned(data.subarray(at + 10, end));
			if (way !== 1) kept.push(turn(way));
		}
		// E0 is JFIF's own, EE says how the colors are stored, and one kind of E2 is the color profile. FE is a comment.
		const extra = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !(marker === 0xe2 && starts === "ICC_PROFILE\0")) || marker === 0xfe;
		if (!extra) kept.push(data.subarray(at, end));
		at = end;
	}
	kept.push(at < data.length && data[at] !== 0xff ? data.subarray(at) : Uint8Array.of(0xff, 0xd9));
	return joined(kept);
}

function png(data: Uint8Array): Uint8Array {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const kept = [data.subarray(0, 8)];
	for (let at = 8; at < data.length; ) {
		const end = at + 12 <= data.length ? at + 12 + view.getUint32(at) : Infinity;
		const kind = word(data, at + 4, 4);
		if (!["tEXt", "zTXt", "iTXt", "eXIf", "tIME"].includes(kind)) kept.push(data.subarray(at, end));
		if (kind === "IEND") break;
		at = end;
	}
	return joined(kept);
}

function webp(data: Uint8Array): Uint8Array {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const kept = [data.slice(0, 12)];
	const whole = Math.min(data.length, 8 + view.getUint32(4, true));
	for (let at = 12; at < whole; ) {
		const size = at + 8 <= whole ? view.getUint32(at + 4, true) : Infinity;
		const end = Math.min(whole, at + 8 + size + (size % 2 || 0));
		const kind = word(data, at, 4);
		const part = data.slice(at, end);
		// Its start says which of them there are.
		if (kind === "VP8X" && part.length > 8) part[8] &= ~0x0c;
		if (kind !== "EXIF" && kind !== "XMP ") kept.push(part);
		at = end;
	}
	const all = joined(kept);
	new DataView(all.buffer).setUint32(4, all.length - 8, true);
	return all;
}

/** The same picture without the rest. A GIF has no place for what a camera knows. */
export function bare(data: Uint8Array, type: Picture["type"]): Uint8Array {
	const without = { jpg: jpeg, png, webp, gif: (same: Uint8Array) => same }[type];
	return without(data);
}
