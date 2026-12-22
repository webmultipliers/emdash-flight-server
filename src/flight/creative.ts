/** What a message holds, and what keeps a booking from running. Pure. */

export const FORMATS: Record<string, string> = { text: "Text ad", image: "Image ad" };

/** The plugin's limits, so a message works in both (inc/creative/namespace.php). */
export const LIMITS = { sponsored: 25, title: 90, desc: 140, ctatext: 25 };

const NAMES = { sponsored: "sponsor name", title: "headline", desc: "message", ctatext: "link text" };

/** The main image is 1.91 to 1, as the plugin's is. */
export const SHAPE = 1.91;
const SLACK = 0.02;

/** The pictures a website may be sent, by what their names end in. EmDash names an upload by one or two IDs. */
export const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif" };
export const IMAGE_KEY = new RegExp(`^[0-9A-Z]{26}(?:\\.[0-9A-Z]{26})?\\.(${Object.keys(IMAGE_TYPES).join("|")})$`, "i");

/** A message, whatever its format. A text ad has no title and no pictures. */
export interface Ad {
	format: string;
	sponsored: string;
	title: string;
	desc: string;
	ctatext: string;
	url: string;
	/** The main image and the icon, each by its key in the media library. */
	img: string;
	alt: string;
	icon: string;
}

/** What a website is told about a message: only what its format shows. */
export function served({ format, sponsored, title, desc, ctatext, url, img, alt, icon }: Ad): Partial<Ad> {
	return format === "image" ? { sponsored, title, desc, ctatext, url, img, alt, icon } : { sponsored, desc, ctatext, url };
}

export function isWebAddress(value: string): boolean {
	if (!/^https?:\/\/[^\s"'<>\\`]+$/i.test(value)) return false;
	try {
		const url = new URL(value);
		return url.hostname.includes(".") && url.username === "" && url.password === "";
	} catch {
		return false;
	}
}

/** What is wrong with a message, in plain words. */
export function creativeProblems(ad: Ad): string[] {
	const problems: string[] = [];
	const image = ad.format === "image";
	for (const field of image ? (["sponsored", "title", "desc", "ctatext"] as const) : (["sponsored", "desc", "ctatext"] as const)) {
		if (ad[field] === "") {
			if (!(image && field === "desc")) problems.push(`It has no ${NAMES[field]}.`);
		} else if ([...ad[field]].length > LIMITS[field]) problems.push(`Its ${NAMES[field]} is over ${LIMITS[field]} characters.`);
	}
	if (!isWebAddress(ad.url)) problems.push("Its link isn’t a full web address, such as https://example.com/.");
	if (image && ad.img === "") problems.push("It has no image.");
	else if (image && ad.alt === "") problems.push("Its image has no description for people who can’t see it.");
	return problems;
}

/** What to know about a picture that still runs, or null. */
export function shapeNote({ format, img, img_width: width, img_height: height }: Ad & { img_width: number; img_height: number }): string | null {
	if (format !== "image" || img === "" || !width || !height || Math.abs(width / height / SHAPE - 1) <= SLACK) return null;
	return `The image is ${width} by ${height}. It is shown ${SHAPE} to 1, such as 1200 by 628, so its edges are cut off.`;
}
