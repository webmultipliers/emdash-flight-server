/** What a file from another ad server says, the same whichever server it is from. Records name each other by where they were. Pure. */

/** Something that isn't imported as it was, and why, in words. */
export interface Remark {
	what: string;
	why: string;
}

export interface Source {
	from: "freewp" | "revive";
	sites: { ref: string; name: string; domains: string[] }[];
	/** The pages flights are for, to be chosen on their site. */
	pages: { site: string; key: string; name: string }[];
	placements: { ref: string; site: string; key: string; name: string; formats: string[]; sizes: string[] }[];
	sponsors: { ref: string; name: string; website: string; contact: string; notes: string }[];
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
	}[];
	flights: {
		ref: string;
		order: string;
		placement: string;
		ads: { creative: string; turns: number }[];
		tier: string;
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
