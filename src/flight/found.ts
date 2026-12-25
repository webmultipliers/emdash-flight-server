/**
 * What the daily look at an ad that runs found (look.ts), kept with the ad as
 * JSON. It names each thing by its key, so as soon as the ad no longer has that
 * thing, nothing is wrong with it. Pure.
 */

import { type Ad, picturesOf } from "./creative.ts";
import { linksIn } from "./inside.ts";
import type { Site } from "./sites.ts";

export interface Found {
	/** The pictures and files that are gone, each by its key and in words. */
	gone?: [key: string, what: string][];
	/** The links that led nowhere, by their address: on how many tries in a row, and what was there. */
	dead?: Record<string, [tries: number, says: string]>;
	/** The links someone opened and found to work, and until when they aren't opened here, in seconds. */
	works?: Record<string, number>;
}

/** After how many tries in a row a link is called dead. They are half a day apart, so it takes a day. */
export const TRIES = 3;

/** What is kept of an ad's last look. Text that can't be read found nothing. */
export function readFound(text: string | undefined): Found {
	if (!text) return {};
	try {
		return JSON.parse(text) as Found;
	} catch {
		return {};
	}
}

/** The pictures and films an ad has, each by its key in the media library. */
export function filesOf(ad: Ad): [key: string, what: string][] {
	const all: [string, string][] = [
		...picturesOf(ad).map(({ key, what }): [string, string] => [key, what ? `picture (${what[0].toLowerCase()}${what.slice(1)})` : "picture"]),
		...(ad.icon ? [[ad.icon, "icon"] as [string, string]] : []),
		...(ad.film ? [[ad.film, "film or recording"] as [string, string]] : []),
	];
	// One picture can be used twice in an ad, and is looked for once.
	return all.filter(([key], at) => all.findIndex(([other]) => other === key) === at);
}

/** What an ad still has, of what was found to be gone. */
export function goneFrom(ad: Ad): string[] {
	const { gone = [] } = readFound(ad.found);
	if (gone.length === 0) return [];
	const its = new Set([...filesOf(ad).map(([key]) => key), ad.format === "html" ? (ad.code ?? "") : ""]);
	return gone.filter(([key]) => its.has(key)).map(([, what]) => what);
}

/** The ad's links that are dead, each with what is there. The first is the ad's own, if it is one of them. */
export function deadIn(ad: Ad): { name: string; url: string; says: string }[] {
	const { dead } = readFound(ad.found);
	if (!dead) return [];
	return linksIn(ad).flatMap(({ name, url }) => (Object.hasOwn(dead, url) && dead[url][0] >= TRIES ? [{ name, url, says: dead[url][1] }] : []));
}

/** Whether a site pauses an ad for its link. A card that leads nowhere is no reason: the others still work. */
export const isStopped = (ad: Ad, site: Pick<Site, "stops">): boolean => site.stops && deadIn(ad).some((one) => one.url === ad.url);

/** That, as what keeps the ad from showing. */
export const deadProblems = (ad: Ad, site: Pick<Site, "stops">): string[] =>
	isStopped(ad, site) ? [`${nowhere(ad, ad.url)} So it is paused until its page answers again.`] : [];

/** What is said of a dead link. */
function nowhere(ad: Ad, url: string): string {
	const { name, says } = deadIn(ad).find((one) => one.url === url) ?? { name: "", says: "" };
	return `${url === ad.url ? says : `${name}: ${says}`} It was so on every try for a day.`;
}

/** What to know about an ad that runs, in whole sentences. None of it stops the ad, so what does on this site isn't here. */
export function notesOn(ad: Ad, site?: Pick<Site, "stops">): string[] {
	const links = deadIn(ad)
		.filter((one) => !(site && one.url === ad.url && isStopped(ad, site)))
		.map((one) => nowhere(ad, one.url));
	return [...goneNotes(ad), ...links];
}

/** What to know about the pictures and files that are gone. */
export function goneNotes(ad: Ad): string[] {
	const gone = goneFrom(ad);
	if (gone.length === 0) return [];
	const [it, is] = gone.length === 1 ? ["it", "is"] : ["them", "are"];
	return [`Its ${gone.join(", its ")} ${is} gone from this server, so readers don’t see ${it}. Upload ${it} again, or choose another.`];
}
