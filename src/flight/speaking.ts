/** Which language is spoken now: for each request and each email, whatever else is answered meanwhile. */
import { AsyncLocalStorage } from "node:async_hooks";

import { askWith, ENGLISH, type Speech, type Words } from "./words.ts";

const LOAD: Record<string, () => Promise<Words>> = {
	es: async () => (await import("./words/es.ts")).default,
	ar: async () => (await import("./words/ar.ts")).default,
};

const speech = new AsyncLocalStorage<{ now: Speech }>();
askWith(() => speech.getStore()?.now ?? ENGLISH);

/** The words of a language, which are loaded the first time a site needs them. */
export async function speechOf(language: string): Promise<Speech> {
	const words = Object.hasOwn(LOAD, language) ? await LOAD[language]() : null;
	return words ? { language, words } : ENGLISH;
}

/** A request, in English until it is known whose site it is for. */
export const answering = <T>(answer: () => T): T => speech.run({ now: ENGLISH }, answer);

/** From here on, this request speaks a site's language. */
export async function speak(site: { language: string } | null | undefined): Promise<void> {
	const its = speech.getStore();
	if (its && site) its.now = await speechOf(site.language);
}

/** Something that is written for a sponsor, such as an email, while nobody or the operator asks. */
export const speaking = async <T>(site: { language: string } | null | undefined, write: () => T): Promise<Awaited<T>> => {
	const now = await speechOf(site?.language ?? "en");
	return await speech.run({ now }, write);
};

/** What the operator reads, such as an alert or the change log, while a sponsor's page is answered. */
export const inEnglish = <T>(write: () => T): T => speech.run({ now: ENGLISH }, write);
