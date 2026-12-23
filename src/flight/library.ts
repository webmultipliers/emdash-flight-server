/** The pictures in EmDash's media library that ads can show. */

import { IMAGE_KEY } from "./creative.ts";
import type { Values } from "./store.ts";

export interface Image {
	key: string;
	name: string;
}

const MOST = 300;

/** The ones a website can be sent, newest first. */
export async function images(library: D1Database): Promise<Image[]> {
	const { results } = await library
		.prepare("SELECT storage_key AS key, filename AS name FROM media WHERE status = 'ready' AND mime_type LIKE 'image/%' ORDER BY created_at DESC LIMIT ?")
		.bind(MOST)
		.all<Image>();
	return results.filter((one) => IMAGE_KEY.test(one.key));
}

/** A creative's fields, with its image's size. */
export async function sized(library: D1Database, values: Values): Promise<Values> {
	if (typeof values.img !== "string") return values;
	const size = await library.prepare("SELECT width AS img_width, height AS img_height FROM media WHERE storage_key = ?").bind(values.img).first<Values>();
	return { ...values, ...(size ?? { img_width: 0, img_height: 0 }) };
}
