/**
 * The pictures sponsors send with a request. Each is kept under a name nobody
 * is told, and shown only on the request's private page, until the operator
 * books it. Then it goes to EmDash's media library like any other. The ones a
 * sponsor keeps to use again (shelf.ts) stay as private as that.
 */

import { bare } from "./bare.ts";
import { IMAGE_KEY, IMAGE_TYPES } from "./creative.ts";
import { newKey } from "./links.ts";
import { ready } from "./schema.ts";

/** Where they are in the bucket. Its names never look like the library's, so /v1/image/ doesn't serve one. */
const ASKED = "requests/";
export const ASKED_KEY = /^requests\/[a-f0-9]{32}-([a-f0-9]{32})\.(png|jpg|gif|webp)$/;
/** Where the ones are that a sponsor keeps. An older version deletes what it doesn't know under requests/, so it is another place. */
const OWN = "sponsors/";
const PRIVATE_KEY = /^(?:requests|sponsors)\/[a-f0-9]{32}-([a-f0-9]{32})\.(png|jpg|gif|webp)$/;

/** The largest one, in bytes. */
export const MOST_PICTURE = 2_000_000;
/** The longest side, in pixels. A small file can hold a picture that fills a phone's memory. */
export const MOST_SIDE = 5000;

/** How long one without a request is left alone, in seconds: its request may be on its way. */
const SOON = 3600;

/** What an <input> offers to choose from. */
export const ACCEPTED = "image/png,image/jpeg,image/gif,image/webp";

export interface Picture {
	data: Uint8Array;
	/** What its name ends in. */
	type: "png" | "jpg" | "gif" | "webp";
	width: number;
	height: number;
}

/** One size of an ad's picture. */
export interface Cut {
	img: string;
	img_width: number;
	img_height: number;
}

/** The sizes a request has besides its first, as they are stored. */
export function readSizes(stored: string): Cut[] {
	try {
		const all = JSON.parse(stored || "[]") as Cut[];
		return Array.isArray(all) ? all : [];
	} catch {
		return [];
	}
}

/** What a request brings for its emails, where its other ad is for the website: a picture in each size, which of them all are cut from, and what they show. */
export interface EmailAd {
	alt: string;
	cuts: Cut[];
	original: string;
	focus: string;
}

/** The same as it is stored, or null where one ad is for all of it. */
export function readEmailAd(stored: string | undefined): EmailAd | null {
	try {
		const its = JSON.parse(stored || "null") as EmailAd | null;
		return its && Array.isArray(its.cuts) ? its : null;
	} catch {
		return null;
	}
}

/** Every picture that is shown for a request, in one order, so that a number says which one it is: its ad's first, then those for its emails. */
export const shownIn = (one: Cut & { sizes: string; email_ad: string }): Cut[] => [one, ...readSizes(one.sizes), ...(readEmailAd(one.email_ad)?.cuts ?? [])];

/** The private pictures that some records name. */
export const privateKeys = (records: Record<string, unknown>[]): string[] =>
	records
		.flatMap((one) => {
			const mail = readEmailAd(String(one.email_ad ?? ""));
			return [one.img, one.original, ...[...readSizes(String(one.sizes ?? "")), ...(mail?.cuts ?? [])].map((cut) => cut.img), mail?.original];
		})
		.map((key) => String(key ?? ""))
		.filter((key) => PRIVATE_KEY.test(key));

/** The bucket and EmDash's database, for what goes into the media library. */
export interface Shelf {
	library: D1Database;
	bucket: R2Bucket;
}

/** What a file is, by its own first bytes. What the sender says about it isn't asked. Null when it isn't a picture a website can be sent. */
export function readPicture(data: Uint8Array): Picture | null {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const word = (at: number, length = 4) => String.fromCharCode(...data.subarray(at, at + length));
	const as = (type: Picture["type"], width: number, height: number) => (width > 0 && height > 0 ? { data, type, width, height } : null);
	try {
		if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && word(12) === "IHDR") return as("png", view.getUint32(16), view.getUint32(20));
		if (word(0, 6) === "GIF87a" || word(0, 6) === "GIF89a") return as("gif", view.getUint16(6, true), view.getUint16(8, true));
		if (word(0) === "RIFF" && word(8) === "WEBP") {
			const kind = word(12);
			if (kind === "VP8X") return as("webp", 1 + (view.getUint32(23, true) >>> 8), 1 + (view.getUint32(26, true) >>> 8));
			if (kind === "VP8L" && data[20] === 0x2f) {
				const bits = view.getUint32(21, true);
				return as("webp", 1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff));
			}
			if (kind === "VP8 " && view.getUint16(23) === 0x9d01 && data[25] === 0x2a)
				return as("webp", view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
			return null;
		}
		if (view.getUint16(0) !== 0xffd8) return null;
		for (let at = 2; ; ) {
			if (data[at] !== 0xff) return null;
			const marker = view.getUint8(at + 1);
			// The one that starts the picture itself says its size. C4, C8 and CC are something else.
			if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return as("jpg", view.getUint16(at + 7), view.getUint16(at + 5));
			// Any number of FF may come before a marker.
			if (marker === 0xff) at += 1;
			else at += 2 + Math.max(2, view.getUint16(at + 2));
		}
	} catch {
		// It ended too early.
		return null;
	}
}

/** Keep a picture, without what its camera wrote beside it, and return the name it has. Its end is the picture's own, so the same one sent twice can be told. */
export async function keepPicture(bucket: R2Bucket, picture: Picture, where: "requests/" | "sponsors/" = ASKED): Promise<string> {
	const data = bare(picture.data, picture.type);
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>));
	const mark = Array.from(hash.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
	const key = `${where}${newKey()}-${mark}.${picture.type}`;
	await bucket.put(key, data, { httpMetadata: { contentType: IMAGE_TYPES[picture.type] } });
	return key;
}

/** Whether two names are of the same picture. */
export const samePicture = (one: string, other: string): boolean => one === other || (PRIVATE_KEY.exec(one)?.[1] ?? "-") === PRIVATE_KEY.exec(other)?.[1];

/** Read a private picture again, or null when it is gone. */
export async function readPrivate(bucket: R2Bucket, key: string): Promise<Picture | null> {
	const file = PRIVATE_KEY.test(key) ? await bucket.get(key) : null;
	return file && readPicture(new Uint8Array(await file.arrayBuffer()));
}

/** A private picture, for its private page only. */
export async function showPicture(bucket: R2Bucket, key: string): Promise<Response> {
	const type = PRIVATE_KEY.exec(key)?.[2];
	const file = type ? await bucket.get(key) : null;
	if (!type || !file) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
	return new Response(file.body, {
		headers: {
			"Content-Type": IMAGE_TYPES[type],
			"Content-Length": String(file.size),
			"Cache-Control": "private, no-store",
			"Content-Security-Policy": "default-src 'none'; sandbox",
			"X-Content-Type-Options": "nosniff",
			"Cross-Origin-Resource-Policy": "same-origin",
			"Referrer-Policy": "same-origin",
		},
	});
}

/** An ID as EmDash makes them: the time, then chance, in letters and digits that sort. */
function newId(now: number): string {
	const digits = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
	let [time, left] = ["", now * 1000];
	for (let place = 0; place < 10; place++) {
		time = digits[left % 32] + time;
		left = Math.floor(left / 32);
	}
	return time + Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => digits[byte % 32]).join("");
}

/** Put a picture in the media library, and return its key there. */
export async function addToLibrary(
	{ library, bucket }: Shelf,
	{ data, type, width, height }: Omit<Picture, "data"> & { data: ArrayBuffer | Uint8Array },
	{ name, alt }: { name: string; alt: string },
	now: number,
): Promise<string> {
	const key = `${newId(now)}.${type}`;
	await bucket.put(key, data, { httpMetadata: { contentType: IMAGE_TYPES[type] } });
	try {
		await library
			.prepare(
				"INSERT INTO media (id, filename, mime_type, size, width, height, alt, storage_key, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready')",
			)
			.bind(newId(now), `${name}.${type}`, IMAGE_TYPES[type], data.byteLength, width, height, alt, key, new Date(now * 1000).toISOString())
			.run();
	} catch (error) {
		await bucket.delete(key);
		throw error;
	}
	return key;
}

/** Copy a private picture to the media library, and return its key there. Null when it is gone. */
export async function toLibrary(
	shelf: Shelf,
	{ img, img_width: width, img_height: height }: Cut,
	{ name, alt }: { name: string; alt: string },
	now: number,
): Promise<string | null> {
	const type = PRIVATE_KEY.exec(img)?.[2] as Picture["type"] | undefined;
	const file = type ? await shelf.bucket.get(img) : null;
	if (!type || !file) return null;
	// One that was sent before 0.26.2 still has all that came with it.
	const data = bare(new Uint8Array(await file.arrayBuffer()), type);
	return addToLibrary(shelf, { data, type, width, height }, { name, alt }, now);
}

/** Take back a picture that was put in the library for a booking that wasn't made. */
export async function fromLibrary({ library, bucket }: Shelf, key: string): Promise<void> {
	if (!IMAGE_KEY.test(key)) return;
	await library.prepare("DELETE FROM media WHERE storage_key = ?").bind(key).run();
	await bucket.delete(key);
}

/** In SQL: every private picture that something names, by where it is. */
const NAMED = {
	[ASKED]: `SELECT img FROM sponsor_requests WHERE img <> '' UNION ALL SELECT original FROM sponsor_requests WHERE original <> ''
		UNION ALL SELECT json_extract(each.value, '$.img') FROM sponsor_requests r, json_each(r.sizes) each WHERE r.sizes <> '' AND json_extract(each.value, '$.img') IS NOT NULL
		UNION ALL SELECT json_extract(each.value, '$.img') FROM sponsor_requests r, json_each(r.email_ad, '$.cuts') each WHERE r.email_ad <> ''
		UNION ALL SELECT json_extract(email_ad, '$.original') FROM sponsor_requests WHERE email_ad <> '' AND json_extract(email_ad, '$.original') <> ''`,
	[OWN]: "SELECT img FROM sponsor_pictures UNION ALL SELECT img FROM order_changes WHERE img <> ''",
};

/** Delete the pictures whose request was booked, deleted or forgotten, or never came to be, and those a sponsor no longer keeps. */
export async function tidyPictures(db: D1Database, bucket: R2Bucket, now: number): Promise<void> {
	await ready(db);
	for (const [prefix, named] of Object.entries(NAMED)) await tidy(db, bucket, now, prefix, named);
}

async function tidy(db: D1Database, bucket: R2Bucket, now: number, prefix: string, named: string): Promise<void> {
	let cursor: string | undefined;
	do {
		const found = await bucket.list({ prefix, cursor });
		const old = found.objects.filter((one) => one.uploaded.getTime() / 1000 < now - SOON).map((one) => one.key);
		if (old.length > 0) {
			const { results } = await db
				.prepare("SELECT value AS key FROM json_each(?) WHERE value NOT IN (" + named + ")")
				.bind(JSON.stringify(old))
				.all<{ key: string }>();
			if (results.length > 0) await bucket.delete(results.map((one) => one.key));
		}
		cursor = found.truncated ? found.cursor : undefined;
	} while (cursor);
}
