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
