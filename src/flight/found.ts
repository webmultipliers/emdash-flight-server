/**
 * What the daily look at an ad that runs found (look.ts), kept with the ad as
 * JSON. It names each thing by its key, so as soon as the ad no longer has that
 * thing, nothing is wrong with it. Pure.
 */

import { type Ad, picturesOf } from "./creative.ts";

export interface Found {
	/** The pictures and files that are gone, each by its key and in words. */
	gone?: [key: string, what: string][];
}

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

/** What to know about an ad that runs, in whole sentences. None of it stops the ad. */
export function notesOn(ad: Ad): string[] {
	const gone = goneFrom(ad);
	if (gone.length === 0) return [];
	const [it, is] = gone.length === 1 ? ["it", "is"] : ["them", "are"];
	return [`Its ${gone.join(", its ")} ${is} gone from this server, so readers don’t see ${it}. Upload ${it} again, or choose another.`];
}
