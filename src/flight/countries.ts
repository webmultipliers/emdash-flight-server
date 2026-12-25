/** Countries, as the two letters Cloudflare says a request comes from. Pure. */

import { nameOf } from "./words.ts";

const known = new Intl.DisplayNames("en", { type: "region" });
/** Codes with a name that aren't a country. */
const NOT_ONE = ["EU", "EZ", "QO", "UN", "XA", "XB", "ZZ"];

/** A country's name. */
export const countryName = (code: string): string => (code === "" ? "" : (nameOf("region", code) ?? code));

/** The code of a country that was typed as its two letters or its name, or null. */
export function countryOf(typed: string): string | null {
	const word = typed.trim().toUpperCase();
	if (/^[A-Z]{2}$/.test(word)) {
		// Such as UK, which is written GB.
		const code = new Intl.Locale(`und-${word}`).region ?? word;
		return NOT_ONE.includes(code) || known.of(code) === code ? null : code;
	}
	const letters = Array.from({ length: 26 }, (_, at) => String.fromCharCode(65 + at));
	return (
		letters
			.flatMap((one) => letters.map((two) => one + two))
			.find((code) => !NOT_ONE.includes(code) && known.of(code)?.toUpperCase() === word && countryOf(code) === code) ?? null
	);
}

/** A list as it is typed, "US, Canada", as it is stored: "US,CA". Bad names the first that isn't a country. */
export function readCountries(typed: string): { countries: string; bad: string | null } {
	const found = new Set<string>();
	for (const one of typed
		.split(/[,;\n]+/)
		.map((each) => each.trim())
		.filter(Boolean)) {
		const code = countryOf(one);
		if (code === null) return { countries: "", bad: one };
		found.add(code);
	}
	return { countries: [...found].join(","), bad: null };
}
