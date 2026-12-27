/** The pictures in EmDash's media library that ads can show. */

import { IMAGE_KEY } from "./creative.ts";
import { lengthOf } from "./film.ts";
import { HOLDS_KEY } from "./inside.ts";
import { isFilm, MOST_FILM, SOUND_KEY } from "./limits.ts";
import { ready } from "./schema.ts";
import type { Values } from "./store.ts";

export interface Image {
	key: string;
	name: string;
}

const MOST = 300;
/** The most ads a refusal names. */
const MOST_NAMED = 5;

/** The ones a website can be sent, newest first. */
export async function images(library: D1Database): Promise<Image[]> {
	const { results } = await library
		.prepare("SELECT storage_key AS key, filename AS name FROM media WHERE status = 'ready' AND mime_type LIKE 'image/%' ORDER BY created_at DESC LIMIT ?")
		.bind(MOST)
		.all<Image>();
	return results.filter((one) => IMAGE_KEY.test(one.key));
}

/** The films and recordings ads can play, newest first, each with its size. */
export async function films(library: D1Database): Promise<(Image & { size: number })[]> {
	const { results } = await library
		.prepare(
			"SELECT storage_key AS key, filename AS name, COALESCE(size, 0) AS size FROM media WHERE status = 'ready' AND (mime_type LIKE 'video/%' OR mime_type LIKE 'audio/%') ORDER BY created_at DESC LIMIT ?",
		)
		.bind(MOST)
		.all<Image & { size: number }>();
	return results.filter((one) => isFilm(one.key));
}

/** Which ads show a picture, each by its ID and its name in the operator's lists. */
export async function usedBy(db: D1Database, key: string): Promise<string[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT c.id, COALESCE(NULLIF(c.name, ''), NULLIF(c.title, ''), NULLIF(c.alt, ''), c.desc) AS name, s.name AS sponsor FROM creatives c JOIN sponsors s ON s.id = c.sponsor_id WHERE ?1 IN (c.img, c.icon, c.dark, c.film) OR ${HOLDS_KEY("c", "?1")} ORDER BY c.id`,
		)
		.bind(key)
		.all<{ id: number; name: string; sponsor: string }>();
	return results.map(({ id, name, sponsor }) => `#${id} ${name || "without a name"} (${sponsor})`);
}

/** What the media library is told when a picture can't be deleted or replaced, or null when nothing uses it. */
export async function keeps(db: D1Database, key: string, done: "deleted" | "replaced" = "deleted"): Promise<string | null> {
	await ready(db);
	const site = await db.prepare("SELECT name, logo = ?1 AS logo FROM sites WHERE ?1 IN (logo, share_image)").bind(key).first<{ name: string; logo: number }>();
	if (site)
		return `This picture can’t be ${done}, because it is ${site.logo ? `the logo on ${site.name}’s pages for sponsors` : `what shows where a link to ${site.name}’s pages is shared`}. Under Sites, choose another one there first.`;
	const ads = await usedBy(db, key);
	if (ads.length === 0) return null;
	const more = ads.length > MOST_NAMED ? `, and ${ads.length - MOST_NAMED} more` : "";
	return `This file can’t be ${done}, because ${ads.length === 1 ? "an ad uses" : "ads use"} it: ${ads.slice(0, MOST_NAMED).join(", ")}${more}. Under Creatives, choose another one there first.`;
}

/** A creative's fields, with the size of its image and of its film, and how long a recording is. */
export async function sized(library: D1Database, bucket: R2Bucket, values: Values): Promise<Values> {
	const { film } = values;
	if (typeof film !== "string") return measured(library, values);
	const known = film === "" ? null : await library.prepare("SELECT size FROM media WHERE storage_key = ?").bind(film).first<{ size: number | null }>();
	const size = known?.size ?? 0;
	const file = SOUND_KEY.test(film) && size > 0 && size <= MOST_FILM ? await bucket.get(film) : null;
	return measured(library, { ...values, film_size: size, seconds: file ? lengthOf(await file.arrayBuffer()) : 0 });
}

async function measured(library: D1Database, values: Values): Promise<Values> {
	if (typeof values.img !== "string") return values;
	const size = await library.prepare("SELECT width AS img_width, height AS img_height FROM media WHERE storage_key = ?").bind(values.img).first<Values>();
	return { ...values, ...(size ?? { img_width: 0, img_height: 0 }) };
}
