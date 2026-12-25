/**
 * The words sponsors read, in the language of the site they deal with. English is written where it is used,
 * as t`Paid by ${name}`, and is itself the key of its translations (words/es.ts, words/ar.ts): "Paid by {0}".
 * A sentence without one stays English, and fails tests/words.test.ts. Pure: speaking.ts says whose language it is.
 */

/** One sentence, or how it reads for each kind of number, when its first number decides. */
export type Said = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>);
export type Words = Record<string, Said>;

/** The languages a site can choose, as their speakers call them. */
export const LANGUAGES: Record<string, string> = { en: "English", es: "Español", ar: "العربية" };

/** How each writes days, numbers and money. Arabic with the digits the rest of a page has. */
const LOCALES: Record<string, string> = { en: "en-US", es: "es", ar: "ar-u-nu-latn" };
const FROM_THE_RIGHT = ["ar"];

export interface Speech {
	language: string;
	words: Words;
}
export const ENGLISH: Speech = { language: "en", words: {} };

let asked = (): Speech => ENGLISH;
/** Who says which language is spoken now. There is one answer for each request, so it isn't kept here. */
export const askWith = (ask: () => Speech): void => {
	asked = ask;
};

export const language = (): string => asked().language;
export const locale = (): string => LOCALES[language()] ?? "en-US";
export const direction = (): "ltr" | "rtl" => (FROM_THE_RIGHT.includes(language()) ? "rtl" : "ltr");

const kinds = new Map<string, Intl.PluralRules>();
function kindOf(number: string): Intl.LDMLPluralRule {
	const its = locale();
	let rules = kinds.get(its);
	if (!rules) {
		rules = new Intl.PluralRules(its);
		kinds.set(its, rules);
	}
	return rules.select(Number(number.replace(/[^\d]/g, "")));
}

function translate(key: string, values: unknown[]): string {
	const its = asked().words[key] ?? key;
	const said = typeof its === "string" ? its : (its[kindOf(String(values.find((one) => /^\d[\d.,\s]*$/.test(String(one))) ?? 0))] ?? its.other);
	return values.length === 0 ? said : said.replace(/\{(\d+)\}/g, (_, at) => String(values[Number(at)] ?? ""));
}

/** A sentence in the language spoken now. What is in it is put in as it is, so a page escapes it first. */
export const t = (words: TemplateStringsArray, ...values: unknown[]): string =>
	translate(
		words.reduce((so, one, at) => `${so}{${at - 1}}${one}`),
		values,
	);

/** Words that are kept in a list, as they are read by whoever asks now. The list says which they are, with asWords(). */
export const told = (english: string | undefined): string => (english ? translate(english, []) : "");
/** Marks a list of words that told() reads later, so that each needs its translations. */
export const asWords = <T>(list: T): T => list;

/** What the scripts of sponsors' pages say (client/kit.js, try.js, cut.js and account.js), each in its own t("…"). */
export const SCRIPTS: string[] = asWords([
	"{0} characters left",
	"Your picture",
	"Choose a package first.",
	"Write your ad first, then see it in its place.",
	"Your browser stopped the new window. Allow it for this page and press again.",
	"That didn’t work. Try again in a minute.",
	"This package isn’t shown on a page of the website, so there is nothing to see there yet.",
	"Choose a picture first, then see it in its place.",
	"Too many tries, or the server didn’t answer. Wait a minute, then try again.",
	"Nothing was chosen, or it took too long. Try again.",
	"This device has a passkey for this account already.",
	"Passkeys don’t work at this address.",
	"This device can’t make the kind of passkey this needs. Try another one.",
	"This browser can’t use passkeys. Open this page in another one.",
	"<strong>Press on what must stay in view.</strong> Your picture is cut into each size below, and only these and the whole picture are sent.",
	"Left to right",
	"Top to bottom",
	"Show the whole picture in each size, with a color beside it",
	"Color beside it",
	"One good picture is enough: here you cut it into every size. Or choose finished files, one for each size.",
	"Your picture in {0} × {1}",
	"Your picture is smaller than this, so it looks soft",
]);
/** The same as an attribute's words, for a page in another language than theirs. */
export const scripted = (): string => (language() === "en" ? "" : JSON.stringify(Object.fromEntries(SCRIPTS.map((one) => [one, told(one)]))));

export const many = (number: number, how?: Intl.NumberFormatOptions): string => number.toLocaleString(locale(), how);
/** What a country or a language is called, by its code. */
export const nameOf = (type: "region" | "language", code: string): string | undefined => {
	const key = `${type} ${locale()}`;
	let names = codes.get(key);
	if (!names) {
		names = new Intl.DisplayNames(locale(), { type });
		codes.set(key, names);
	}
	return names.of(code);
};
const codes = new Map<string, Intl.DisplayNames>();
/** Names one after the other: "Ada, Bo and Cy", which American English would write with one more comma. */
export const listed = (some: string[]): string => new Intl.ListFormat(language() === "en" ? "en-GB" : locale(), { type: "conjunction" }).format(some);
