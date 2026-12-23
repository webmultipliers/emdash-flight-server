/** What a message holds, and what keeps a booking from running. Pure. */

export const FORMATS: Record<string, string> = { text: "Text ad", image: "Image ad", banner: "Banner", html: "HTML ad" };

/** Whether Flight writes an ad's words. A banner and an HTML ad bring their own. */
export const isWorded = (format: string): boolean => format !== "banner" && format !== "html";

/** What a new placement takes. A banner needs a size too. */
export const DEFAULT_FORMATS = ["text", "image"];

/** In characters. Short enough for a phone. */
export const LIMITS = { sponsored: 25, title: 90, desc: 140, ctatext: 25 };

const NAMES = { sponsored: "sponsor name", title: "headline", desc: "message", ctatext: "link text" };

/** An image ad's picture is 1.91 to 1. */
export const SHAPE = 1.91;
const SLACK = 0.02;

/** The banner sizes most ads are made in. A placement can take any other. */
export const SIZES: Record<string, string> = {
	"300x250": "300 × 250, medium rectangle",
	"336x280": "336 × 280, large rectangle",
	"728x90": "728 × 90, leaderboard",
	"970x90": "970 × 90, large leaderboard",
	"970x250": "970 × 250, billboard",
	"300x600": "300 × 600, half page",
	"160x600": "160 × 600, skyscraper",
	"320x50": "320 × 50, phone banner",
	"320x100": "320 × 100, large phone banner",
};
export const SIZE = /^[1-9]\d{1,3}x[1-9]\d{1,3}$/;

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

/** What a creative names its HTML by: the bundle its files are in, or 0, and the code itself (html.ts). */
export const CODE = /^(0|[a-f0-9]{32})\/([a-f0-9]{32})$/;

/** A message, whatever its format. A text ad has no title and no pictures, and a banner is only a picture. */
export interface Ad {
	format: string;
	sponsored: string;
	title: string;
	desc: string;
	ctatext: string;
	url: string;
	/** The main image and the icon, each by its key in the media library. An HTML ad shows the image where its code can't load. */
	img: string;
	img_width: number;
	img_height: number;
	alt: string;
	icon: string;
	/** An HTML ad's code, by its name, and its size, such as 300x250. Empty is as wide as its slot and as tall as it needs. */
	code?: string;
	size?: string;
}

/** Which of some sizes a banner is, or empty. A picture twice as large, for sharp screens, counts too. */
export function bannerSize({ img_width: width, img_height: height }: Pick<Ad, "img_width" | "img_height">, sizes: string[]): string {
	return [`${width}x${height}`, `${width / 2}x${height / 2}`].find((size) => sizes.includes(size)) ?? "";
}

/** The size of slot an ad needs, of the ones a placement has, or empty when it needs none. */
export const slotSize = (ad: Ad, sizes: string[]): string =>
	ad.format === "banner" ? bannerSize(ad, sizes) : ad.format === "html" && sizes.includes(ad.size ?? "") ? (ad.size ?? "") : "";

/** Whether an ad goes only where there is room for its size. */
export const isSized = ({ format, size }: Pick<Ad, "format" | "size">): boolean => format === "banner" || (format === "html" && Boolean(size));

/** What a report calls a message: the words of it that say the most. */
export const saying = ({ format, title, alt, desc }: Pick<Ad, "format" | "title" | "alt" | "desc">): string =>
	format === "image" ? title : isWorded(format) ? desc : alt;

export type Fields = Partial<Ad>;

/** What a website is told about a message: only what its format shows. A banner is shown in a size. */
export function served(ad: Ad, size = ""): Fields {
	const { format, sponsored, title, desc, ctatext, url, img, alt, icon } = ad;
	if (format === "banner") return { sponsored, url, img, alt, size: size || bannerSize(ad, Object.keys(SIZES)) || `${ad.img_width}x${ad.img_height}` };
	if (format === "html") return { sponsored, url, code: ad.code ?? "", size: ad.size ?? "", alt, img };
	return format === "image" ? { sponsored, title, desc, ctatext, url, img, alt, icon } : { sponsored, desc, ctatext, url };
}

/** Where a sponsor pays: a web address, and only over https. */
export const isPayLink = (value: string): boolean => value.startsWith("https://") && isWebAddress(value);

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
	const banner = ad.format === "banner";
	const html = ad.format === "html";
	for (const field of !isWorded(ad.format) ? [] : image ? (["sponsored", "title", "desc", "ctatext"] as const) : (["sponsored", "desc", "ctatext"] as const)) {
		if (ad[field] === "") {
			if (!(image && field === "desc")) problems.push(`It has no ${NAMES[field]}.`);
		} else if ([...ad[field]].length > LIMITS[field]) problems.push(`Its ${NAMES[field]} is over ${LIMITS[field]} characters.`);
	}
	if (!isWebAddress(ad.url)) problems.push("Its link isn’t a full web address, such as https://example.com/.");
	if (html && !CODE.test(ad.code ?? "")) problems.push("It has no HTML yet.");
	if (html && ad.alt === "") problems.push("It doesn’t say what it shows, for people who can’t see it.");
	if (!image && !banner) return problems;
	if (ad.img === "") problems.push("It has no image.");
	else if (banner && (!ad.img_width || !ad.img_height)) problems.push("Its image’s size isn’t known. Upload it again as a PNG, JPEG, GIF or WebP.");
	if (ad.img !== "" && ad.alt === "") problems.push("Its image has no description for people who can’t see it.");
	return problems;
}

/** What to know about a picture that still runs, or null. */
export function shapeNote({ format, img, img_width: width, img_height: height }: Ad): string | null {
	if (format !== "image" || img === "" || !width || !height || Math.abs(width / height / SHAPE - 1) <= SLACK) return null;
	return `The image is ${width} by ${height}. It is shown ${SHAPE} to 1, such as 1200 by 628, so its edges are cut off.`;
}
