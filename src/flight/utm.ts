/**
 * UTM tags: what a site adds to its ads' links, so that sponsors find the
 * visits in their own analytics. Pure.
 *
 * Readers and sponsors can see them, so they never hold a name from the
 * operator's own lists: an order is its number unless it was given a campaign.
 */

import type { Fields } from "./creative.ts";

/** What a new site starts with. */
export const TAGS = "utm_source={site}&utm_medium=sponsorship&utm_campaign={order}&utm_content={placement}";

/** What the tags are filled in with. */
export interface Filling {
	site: string;
	placement: string;
	order: string;
}

const FILLED = ["site", "placement", "order"];

/** What an order is called in its links. */
export const campaignOf = ({ id, campaign }: { id: number; campaign: string }): string => campaign || `order-${id}`;

/** Read tags as they were typed, and name the first one that can't be used. */
export function readTags(typed: string): { tags: string; bad?: string } {
	const list = typed
		.replace(/^\s*\?/, "")
		.split(/[&\n]/)
		.map((one) => one.trim())
		.filter(Boolean);
	const bad = list.find((one) => {
		const value = /^[\w.-]+=(.+)$/.exec(one)?.[1];
		return value === undefined || value.replace(/\{(\w+)\}/g, (all, name) => (FILLED.includes(name) ? "" : all)).match(/[{}#]/);
	});
	return { tags: list.join("&"), bad };
}

/**
 * A link with its tags. What the sponsor's own link has stays as it is: a tag
 * it holds isn't added again, and with a UTM tag of its own it gets none of
 * ours, because half of each would name no campaign at all.
 */
export function tagged(url: string, tags: string, filling: Filling): string {
	if (tags === "" || url === "") return url;
	const [address, ...fragment] = url.split("#");
	const at = address.indexOf("?");
	const there = new Set(new URLSearchParams(at < 0 ? "" : address.slice(at + 1)).keys());
	const own = [...there].some((name) => /^utm_/i.test(name));
	const added = tags.split("&").flatMap((tag) => {
		const [name, ...value] = tag.split("=");
		if (there.has(name) || (own && /^utm_/i.test(name))) return [];
		return [`${name}=${encodeURIComponent(value.join("=").replace(/\{(\w+)\}/g, (_, one) => filling[one as keyof Filling]))}`];
	});
	if (added.length === 0) return url;
	const joint = at < 0 ? "?" : /[?&]$/.test(address) ? "" : "&";
	return [`${address}${joint}${added.join("&")}`, ...fragment].join("#");
}

/** An ad as a website gets it, with the tags on each of its links. */
export const linked = (fields: Fields, tags: string, filling: Filling): Fields => ({
	...fields,
	url: tagged(fields.url ?? "", tags, filling),
	...(fields.cards && { cards: fields.cards.map((one) => ({ ...one, url: tagged(one.url ?? "", tags, filling) })) }),
});
