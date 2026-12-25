/** Languages of a page, as the letters its code says, without a country: nl for nl-BE too. Pure. */

import { nameOf } from "./words.ts";

const known = new Intl.DisplayNames("en", { type: "language" });

export const LANGUAGE = /^[a-z]{2,3}$/;

/** A language's name. */
export const languageName = (code: string): string => nameOf("language", code) ?? code;

const letters = Array.from({ length: 26 }, (_, at) => String.fromCharCode(97 + at));

/** The code of a language that was typed as its letters or its name, or null. */
function languageOf(typed: string): string | null {
	const word = typed.trim().toLowerCase();
	const code = word.replace(/[-_][a-z0-9_-]*$/, "");
	if (LANGUAGE.test(code)) return known.of(code) === code ? null : code;
	return letters.flatMap((one) => letters.map((two) => one + two)).find((one) => known.of(one)?.toLowerCase() === word) ?? null;
}

/** A list as it is typed, "Dutch, en", as it is stored: "nl,en". Bad names the first that isn't a language. */
export function readLanguages(typed: string): { languages: string; bad: string | null } {
	const found = new Set<string>();
	for (const one of typed
		.split(/[,;\n]+/)
		.map((each) => each.trim())
		.filter(Boolean)) {
		const code = languageOf(one);
		if (code === null) return { languages: "", bad: one };
		found.add(code);
	}
	return { languages: [...found].join(","), bad: null };
}
