/**
 * Whether the picture of a placement in an email went quiet. An email goes out
 * every week, every month or now and then, so nothing but its own days can say
 * how long is long: it is quiet when nothing was loaded for twice as long as it
 * ever took from one email to the next. watch.ts tells the operator. Pure.
 */

import { addDays } from "./time.ts";

/** How many days back its rhythm is read. */
export const LOOKS_BACK = 180;
/** Which part of its busiest day a day has when an email went out. On the days after it, fewer and fewer open it. */
const SENT = 0.5;
/** How many times it has to have gone out again before that is a rhythm. */
const RHYTHM = 2;
/** How many times its longest pause a silence is before it is worth a word. */
const FAR = 2;

/** How often the picture was loaded on a day. */
export interface Loaded {
	day: string;
	loads: number;
}
export interface Hush {
	/** The last day it was loaded. */
	last: string;
	/** The most days there ever were from one email to the next. */
	longest: number;
}

const between = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/**
 * @param loaded The days on which it was loaded, the latest first.
 * @param today The day it is where the email is from.
 */
export function hushed(loaded: Loaded[], today: string): Hush | null {
	if (loaded.length === 0) return null;
	const most = Math.max(...loaded.map((one) => one.loads));
	const sent = loaded.filter((one) => one.loads >= most * SENT).map((one) => one.day);
	// Two such days in a row can be one email, opened in the evening and the next morning.
	const pauses = sent.flatMap((day, at) => (at > 0 && between(day, sent[at - 1]) > 1 ? [between(day, sent[at - 1])] : []));
	if (pauses.length < RHYTHM) return null;
	const longest = Math.max(...pauses);
	return addDays(loaded[0].day, longest * FAR) <= today ? { last: loaded[0].day, longest } : null;
}
