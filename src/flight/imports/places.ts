/** Where the placements of a file go that names no website: which of them are here already, and on which site the others are made. Pure. */

import type { Site } from "../sites.ts";
import type { Placement } from "../store.ts";
import { MOST_PLACES, plain } from "./sheet.ts";
import type { Source } from "./source.ts";

/** What is said about them. */
export interface PlaceChoices {
	/** The site the unknown ones are made on. */
	site: number;
	/** What a name stands for: a placement's ID, "new", or "none" to leave its bookings out. */
	places: Record<string, string>;
}

/** What a placement is until someone says something else: one with its name or key here, or a new one. */
function standsFor(one: Source["placements"][number], choices: PlaceChoices, placements: Placement[]): string {
	const chosen = choices.places[plain(one.name)];
	if (chosen) return chosen;
	if (one.name === "") return "none";
	const same = placements.filter((each) => each.site_id === choices.site && (plain(each.name) === plain(one.name) || each.key === one.key));
	return same.length === 1 ? String(same[0].id) : "new";
}

/** Give every placement its site, and leave out what has none. */
export function settle(
	source: Source,
	choices: PlaceChoices,
	here: { sites: Site[]; placements: Placement[] },
): { source: Source; asks: { name: string; is: string }[] } {
	const asks: { name: string; is: string }[] = [];
	const placements: Source["placements"] = [];
	const sites: Source["sites"] = [];
	const left = [...source.left];
	const siteFor = (id: number): string => {
		const site = here.sites.find((one) => one.id === id) ?? here.sites[0];
		const ref = String(site.id);
		if (!sites.some((one) => one.ref === ref)) sites.push({ ref, name: site.name, domains: site.domains, here: site.id });
		return ref;
	};
	const out = new Set<string>();
	for (const one of source.placements) {
		const is = standsFor(one, choices, here.placements);
		if (asks.length < MOST_PLACES && !asks.some((each) => plain(each.name) === plain(one.name))) asks.push({ name: one.name, is });
		const found = here.placements.find((each) => String(each.id) === is);
		if (is === "none") {
			out.add(one.ref);
			left.push({
				what: one.name === "" ? "Line items without an ad unit" : `What showed in “${one.name}”`,
				why: one.name === "" ? "The report doesn’t say where they showed. Choose a placement for them above." : "You chose to leave it out.",
			});
		} else if (found) placements.push({ ...one, site: siteFor(found.site_id), key: found.key, name: found.name, here: found.id });
		else placements.push({ ...one, site: siteFor(choices.site), formats: one.formats.length > 0 ? one.formats : ["text", "image"] });
	}
	return { source: { ...source, sites, placements, flights: source.flights.filter((one) => !out.has(one.placement)), left }, asks };
}
