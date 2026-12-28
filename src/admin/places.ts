/** What the picker of placements works out: which websites they are on, what is found, and how much of a website is ticked. Pure. */

/** A placement that can be picked. */
export interface Pick {
	value: string;
	label: string;
	site: { id: number; name: string };
	/** The kinds of ad it takes. */
	hint?: string;
	/** Whether it is turned off, or its website is. */
	off?: boolean;
}

/** The choice of the entire network, which is a field of its own: what it says for each kind of ad, with the placements that has today, and for none. */
export interface Bound {
	field: string;
	none: unknown;
	kinds: { value: unknown; label: string; places: string[] }[];
}

/** With no more placements than this, all of them are in sight and nobody has to look for one. */
export const FEW = 8;

/** Placements by their website, the websites by name. */
export const bySite = (options: Pick[]): { site: Pick["site"]; places: Pick[] }[] =>
	[...Map.groupBy(options, (one) => one.site.id).values()]
		.map((places) => ({ site: places[0].site, places }))
		.sort((a, b) => a.site.name.localeCompare(b.site.name));

/** What has all the words in its name or its website's. */
export function found(options: Pick[], words: string): Pick[] {
	const sought = words.toLowerCase().split(/\s+/).filter(Boolean);
	return options.filter((one) => sought.every((word) => `${one.site.name} ${one.label}`.toLowerCase().includes(word)));
}

export const tickOf = (ids: string[], picked: string[]): "all" | "some" | "none" => {
	const its = ids.filter((id) => picked.includes(id)).length;
	return its === 0 ? "none" : its === ids.length ? "all" : "some";
};

const count = (number: number, one: string): string => `${number} ${one}${number === 1 ? "" : "s"}`;
/** Such as “3 placements on 2 websites”. */
export const sayPicked = (chosen: Pick[]): string => `${count(chosen.length, "placement")} on ${count(bySite(chosen).length, "website")}`;
