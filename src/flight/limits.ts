/** What an ad's words, pictures and links can be. It needs nothing else of Flight. Pure. */

/** In characters. Short enough for a phone. */
export const LIMITS = { sponsored: 25, title: 90, desc: 140, ctatext: 25 };
/** How many answers a poll has, and how long one is. */
export const ANSWERS = { least: 2, most: 5, long: 40 };
/** The longest code of a coupon. */
export const MOST_COUPON = 30;

/** The pictures a website may be sent, by what their names end in. EmDash names an upload by one or two IDs. */
export const IMAGE_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
};
export const IMAGE_KEY = new RegExp(`^[0-9A-Z]{26}(?:\\.[0-9A-Z]{26})?\\.(${Object.keys(IMAGE_TYPES).join("|")})$`, "i");

/** What a film or a recording can be, and the largest file, in bytes. */
export const FILM_TYPES: Record<string, string> = { mp4: "video/mp4", webm: "video/webm" };
export const SOUND_TYPES: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4" };
const keyOf = (types: Record<string, string>) => new RegExp(`^[0-9A-Z]{26}(?:\\.[0-9A-Z]{26})?\\.(${Object.keys(types).join("|")})$`, "i");
export const FILM_KEY = keyOf(FILM_TYPES);
export const SOUND_KEY = keyOf(SOUND_TYPES);
export const isFilm = (key: string): boolean => FILM_KEY.test(key) || SOUND_KEY.test(key);
export const MOST_FILM = 5_000_000;
/** In characters. An ad's answer holds them. */
export const MOST_CAPTIONS = 2000;
export const MOST_SPOKEN = 1000;

/** Whether something is a full address on the web. */
export function isWebAddress(value: string): boolean {
	if (!/^https?:\/\/[^\s"'<>\\`]+$/i.test(value)) return false;
	try {
		const url = new URL(value);
		return url.hostname.includes(".") && url.username === "" && url.password === "";
	} catch {
		return false;
	}
}
