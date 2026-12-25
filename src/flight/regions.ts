/**
 * Regions and cities, as they are typed and as Cloudflare says them. Pure.
 *
 * Each is written with its country behind it, "Texas, US" or "Austin, Texas, US",
 * because names repeat. Cloudflare names them in English, and is often wrong
 * about a city: it goes by the network a reader is on.
 */

import { countryName, countryOf } from "./countries.ts";

/** Where a request comes from. It chooses the ad, and is never kept, logged or sent back. */
export interface Place {
	/** Two letters, or empty when it isn't known. */
	country?: string;
	/** The names of the region: in words, and its code, such as TX. */
	region?: string[];
	city?: string;
}

/** A stored list. */
export const parts = (value: string): string[] => value.split(",").filter(Boolean);
/** A stored list of places, whose names have commas in them. */
export const placesIn = (value: string): string[] => value.split(";").filter(Boolean);

/** Letters without their accents and case. The marks of other scripts stay: パ is no ハ. The script reads a page the same way. */
export const plain = (text: string): string =>
	text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.normalize("NFC")
		.toLowerCase();

const same = (name: string): string =>
	plain(name)
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
const split = (place: string): string[] => place.split(",").map((one) => one.trim());

/** Whether a visit is from one of some regions, or from one of some cities. */
export function inPlace(regions: string[], cities: string[], { country = "", region = [], city = "" }: Place): boolean {
	const there = (land: string) => land !== "" && land === country;
	const within = (name: string) => region.some((one) => same(one) === same(name));
	return (
		regions.map(split).some(([name, land]) => there(land) && within(name)) ||
		cities.map(split).some((one) => there(one.at(-1) as string) && same(one[0]) === same(city) && (one.length === 2 || within(one[1])))
	);
}

/** Places as they are typed, one to a line or with a semicolon between them, as they are stored. Bad names the first that can't be read. */
export function readPlaces(typed: string, kind: "regions" | "cities"): { places: string; bad: string | null } {
	const found = new Map<string, string>();
	for (const line of typed
		.split(/[;\n]+/)
		.map((one) => one.trim())
		.filter(Boolean)) {
		const names = split(line);
		const country = countryOf(names.at(-1) ?? "");
		if (
			country === null ||
			names.length < 2 ||
			names.length > (kind === "cities" ? 3 : 2) ||
			names.some((one) => same(one) === "" || one.length > 80 || /["“”]/.test(one))
		)
			return { places: "", bad: line };
		const place = [...names.slice(0, -1), country].join(", ");
		found.set(same(place), place);
	}
	return { places: [...found.values()].join(";"), bad: null };
}

/** A place as it is read: "Texas, United States". */
export const sayPlace = (place: string): string => {
	const names = split(place);
	return [...names.slice(0, -1), countryName(names.at(-1) as string)].join(", ");
};
