/**
 * Sites: who is asking, and whether their domain may.
 *
 * An email with placements is one of them, on its own channel, because all that
 * is sold there is sold and counted the same way. Mostly it is sold with a
 * website, whose terms, invoices and page for sponsors it shares.
 */

import type { ChannelKey } from "./channels.ts";
import type { Page } from "./pages.ts";

export interface Site {
	id: number;
	/** Whether it is a website or an email. */
	channel: ChannelKey;
	/** The website an email is sold with, or 0 for one that is sold on its own, and for a website. */
	sold_with: number;
	key: string;
	name: string;
	/** A website's own. Of an email, where a click goes when nothing is sold, or none. */
	domains: string[];
	time_zone: string;
	label: string;
	enabled: boolean;
	/** The pages its flights can be for. */
	pages: Page[];
	/** Whether it has a page where sponsors can ask for a package, and what that page says first. */
	selling: boolean;
	pitch: string;
	/** Whether it has a page for its readers that names its sponsors (named.ts). */
	listing: boolean;
	/** Whether readers can press an ad's label to ask why they see it, and report it (reports.ts). */
	why: boolean;
	/** Whether its ads are timed: how long each stayed in view once it was seen, up to a few seconds (count.ts). */
	timing: boolean;
	/** Whether an ad is paused here while its link is dead (found.ts). */
	stops: boolean;
	/** Whether an ad with another company's code waits until the reader lets that company in (consent.ts). */
	holds: boolean;
	/** Whether nobody has said so yet, because the site is from before there was a choice. Its ads don't wait then. */
	unasked: boolean;
	/** Whether no ad at all is asked for before the reader said yes. */
	waits: boolean;
	/** Whether sponsors can see an ad on the website while they still type it (preview.ts), and on which page. Empty is the home page. */
	tries: boolean;
	try_page: string;
	/** The UTM tags its ads' links get, or empty. */
	utm: string;
	/** What its own ads can lead to, one on a line, for the page behind them to say (outcomes.ts), or empty. */
	goals: string;
	/** What a sponsor accepts with a request, or empty. */
	terms: string;
	/** What its pages for sponsors show: a picture's key and a color, or empty. */
	logo: string;
	color: string;
	/** What shows where a link to its public pages is shared: a picture's key, or empty for the logo. */
	share_image: string;
	/** An address of its own on this server, such as sponsors.example.com, or empty for the main one (own.ts). */
	address: string;
	/** Its own CSS on those pages, and whether they use it (styles.ts). */
	styles: string;
	/** The language of what its sponsors read, one of LANGUAGES (words.ts). */
	language: string;
	styled: boolean;
	/** Whether its sponsors are emailed (letters.ts): empty, check or auto. And where their replies go. */
	letters: string;
	reply_to: string;
	/** On which days after a payment was due its sponsor is emailed, such as "1,7,14". Empty is once, on the next day. */
	chase: string;
	/** After how many days the administrators are told that it is late, or 0. */
	chase_tell: number;
	/** Whom its invoices are from, with an address and any tax number, or empty (invoices.ts). */
	business: string;
	/** How to pay one, or empty. */
	pay_to: string;
	/** What its tax is called there, or empty. */
	tax_label: string;
	/** What its invoices' numbers start with, or empty for its key. And the least the next number can be. */
	invoice_prefix: string;
	invoice_first: number;
}

export type SiteRow = Omit<
	Site,
	"domains" | "enabled" | "pages" | "selling" | "listing" | "why" | "timing" | "stops" | "holds" | "unasked" | "waits" | "tries" | "styled"
> & {
	domains: string;
	enabled: number;
	pages: string;
	selling: number;
	listing: number;
	why: number;
	timing: number;
	stops: number;
	tries: number;
	styled: number;
	holds: number;
	waits: number;
};

/** The longest each part of an invoice can be, in characters. */
export const PAPER = { business: 500, pay_to: 500, tax_label: 40, invoice_prefix: 20, billing: 500, note: 500 };

/** A color as a site keeps it. */
export const COLOR = /^#[0-9a-f]{6}$/;

export const KEY = /^[a-z][a-z0-9-]{0,39}$/;

export function toSite(row: SiteRow): Site {
	return {
		...row,
		domains: JSON.parse(row.domains) as string[],
		enabled: row.enabled === 1,
		selling: row.selling === 1,
		listing: row.listing === 1,
		why: row.why === 1,
		timing: row.timing === 1,
		stops: row.stops === 1,
		tries: row.tries === 1,
		styled: row.styled === 1,
		holds: row.holds === 1,
		unasked: row.holds === 2,
		waits: row.waits === 1,
		pages: JSON.parse(row.pages) as Page[],
	};
}

/** The websites, without the emails. */
export const websOf = <T extends Pick<Site, "channel">>(sites: T[]): T[] => sites.filter((one) => one.channel === "web");
export const isAnEmail = (site: Pick<Site, "channel">): boolean => site.channel === "email";

/** The ones that sell: every website, and each email that isn't sold with one. They have the terms, the invoices and a page for sponsors. */
export const sellers = <T extends Pick<Site, "sold_with">>(sites: T[]): T[] => sites.filter((one) => one.sold_with === 0);

/** Who sells what is on a site: itself, or the website an email is sold with. */
export const sellerOf = <T extends Pick<Site, "id" | "sold_with">>(site: T | undefined, sites: T[]): T | undefined =>
	site && site.sold_with > 0 ? (sites.find((one) => one.id === site.sold_with) ?? site) : site;

/** The same as a part of each placement, for what goes by who sells it (reach.ts). */
export function homed<T extends { site_id: number }>(placements: T[], sites: Pick<Site, "id" | "sold_with">[]): (T & { home?: number })[] {
	const homes = new Map(sites.filter((one) => one.sold_with > 0).map((one) => [one.id, one.sold_with]));
	return homes.size === 0 ? placements : placements.map((one) => (homes.has(one.site_id) ? { ...one, home: homes.get(one.site_id) } : one));
}
export const homeId = (one: { site_id: number; home?: number }): number => one.home ?? one.site_id;

/** In SQL: the IDs of all that a site sells: itself, and the emails that are sold with it. */
export const SOLD_BY = (id: string): string => `(SELECT own.id FROM sites own WHERE own.id = ${id} OR own.sold_with = ${id})`;

/** In SQL: the ID of who sells what is on the site with that ID. */
export const SELLER = (id: string): string => `(SELECT CASE own.sold_with WHEN 0 THEN own.id ELSE own.sold_with END FROM sites own WHERE own.id = ${id})`;

/**
 * How an address starts when common ad blocker lists stop everything like it.
 * Checked against EasyList, EasyPrivacy and uBlock Origin's own lists on
 * December 23, 2026. Such as sponsors. and flight. weren't on them.
 */
const STOPPED = ["ads", "adserver", "adsrv", "adv", "advert", "adverts", "affiliate", "affiliates", "banner", "banners", "promo"];

/** Where a site's links lead: its own address, or else this server's main one. */
export const homeOf = (site: Pick<Site, "address"> | undefined, server: string): string => (site?.address ? `https://${site.address}` : server);

/** An address as it is typed, as its host alone. Null when it can't be one that a certificate is made for. */
export function readHost(typed: string): string | null {
	const text = typed.trim().toLowerCase();
	const whole = /^https?:\/\//.test(text) ? text : `https://${text}`;
	if (text === "" || !URL.canParse(whole)) return text === "" ? "" : null;
	const { hostname, port, username, pathname, search } = new URL(whole);
	const isName = hostname.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(hostname);
	return isName && port === "" && username === "" && pathname === "/" && search === "" ? hostname : null;
}

/** The word an address starts with that gets it stopped, or empty. */
export function stoppedWord(hostname: string): string {
	const [first, ...rest] = hostname.toLowerCase().split(".");
	return rest.length > 0 && STOPPED.includes(first) ? first : "";
}

/** Whether an address is a page on one of the sites. */
export function onSites(sites: Site[], address: string): boolean {
	return /^https?:/i.test(address) && URL.canParse(address) && sites.some((site) => allows(site, new URL(address).origin));
}

/** Whether a link leads to a site's own page for sponsors, on this server. An address on the website itself is the operator's own page. */
export const isOffer = (url: string, site: Pick<Site, "key" | "domains">): boolean => {
	if (!URL.canParse(url)) return false;
	const { origin, pathname } = new URL(url);
	return pathname.replace(/\/$/, "") === `/${site.key}/sponsor` && !allows(site, origin);
};

/** What is wrong with an "Advertise here" ad while the page it leads to is off. Any other ad has nothing to do with that page. */
export const offerProblems = (url: string, tier: string, site: Pick<Site, "key" | "name" | "domains" | "selling">): string[] =>
	tier === "house" && !site.selling && isOffer(url, site)
		? [`It leads to ${site.name}’s page for sponsors, which is off. Turn that page on, or turn this ad off.`]
		: [];

/**
 * Whether a browser's Origin header names one of the site's domains, with or
 * without www. A script
 * outside a browser can fake it, so this is one layer, not proof.
 */
export function allows(site: Pick<Site, "domains">, origin: string | null): boolean {
	if (!origin) return false;
	try {
		const plain = (host: string) => host.replace(/^www\./, "");
		const { host } = new URL(origin);
		return site.domains.some((domain) => plain(domain) === plain(host));
	} catch {
		return false;
	}
}
