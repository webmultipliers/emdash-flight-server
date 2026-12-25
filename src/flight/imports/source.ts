/** What a file from another ad server or a spreadsheet says, the same wherever it is from. Records name each other by where they were. Pure. */

/** Something that isn't imported as it was, and why, in words. */
export interface Remark {
	what: string;
	why: string;
}

export interface Source {
	from: "revive" | "google" | "paved" | "sheet";
	/** `here` is the ID of one the server has already, which is used as it is. */
	sites: { ref: string; name: string; domains: string[]; here?: number }[];
	/** The pages flights are for, to be chosen on their site. */
	pages: { site: string; key: string; name: string }[];
	placements: { ref: string; site: string; key: string; name: string; formats: string[]; sizes: string[]; here?: number }[];
	/** `at` says where in the file a record is, such as Row 12. */
	sponsors: { ref: string; name: string; website: string; contact: string; notes: string; at?: string }[];
	creatives: {
		ref: string;
		sponsor: string;
		name: string;
		format: string;
		sponsored: string;
		title: string;
		desc: string;
		ctatext: string;
		url: string;
		alt: string;
		/** Where its pictures are: whole addresses, or a file's name in Revive's folder. */
		img: string;
		icon: string;
		at?: string;
	}[];
	orders: {
		ref: string;
		sponsor: string;
		name: string;
		kind: string;
		status: string;
		/** Days, or moments in UTC, which are "2027-01-05 23:59:59". */
		starts: string;
		ends: string;
		/** As it is typed: "750.00". */
		amount: string;
		/** Empty when the file doesn't say. */
		currency: string;
		payment: string;
		due: string;
		reference: string;
		at?: string;
	}[];
	flights: {
		ref: string;
		order: string;
		placement: string;
		ads: { creative: string; turns: number }[];
		tier: string;
		/** Its share of voice in percent, where the file says one. */
		voice?: number;
		share: number;
		goal: number;
		starts: string;
		ends: string;
		enabled: boolean;
		pages: string[];
		except: string[];
		devices: string[];
		weekdays: string[];
		hours: string;
		/** The limits it had that can't be kept. With any, it comes turned off, so that it never shows where it shouldn't. */
		lost: string[];
		at?: string;
	}[];
	left: Remark[];
}

export const emptySource = (from: Source["from"]): Source => ({
	from,
	...{ sites: [], pages: [], placements: [], sponsors: [], creatives: [], orders: [], flights: [], left: [] },
});

/** A name as a key: Blog sidebar is blog-sidebar. */
export const asKey = (name: string, fallback: string): string =>
	name
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^[^a-z]+|-+$/g, "")
		.slice(0, 34)
		.replace(/-+$/, "") || fallback;

/** The domain of a web address, or empty. */
export function domainOf(address: string): string {
	try {
		return new URL(address.includes("://") ? address : `https://${address}`).host;
	} catch {
		return "";
	}
}

/** The first characters of a name that fit, without half a word where that can be helped. */
export function short(name: string, most: number): string {
	const letters = [...name.trim()];
	if (letters.length <= most) return letters.join("");
	const cut = letters.slice(0, most + 1).join("");
	return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : letters.slice(0, most).join("")).trim();
}

/** A few names, and how many there are besides. */
export const listed = (names: string[]): string =>
	`${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${(names.length - 5).toLocaleString("en-US")} more` : ""}`;
