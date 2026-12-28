/**
 * A poll: one question with a few answers to choose from, and how others
 * answered once a reader did. Each answer is a total (acts.ts), limited as
 * counting is. Nobody can write anything, and nothing says who answered what,
 * so the same reader can answer again another time.
 */

import { type Act, actsIn } from "./acts.ts";
import { count, read } from "./count.ts";
import type { Ad } from "./creative.ts";
import { prove } from "./key.ts";
import { answersOf } from "./inside.ts";
import type { Sender } from "./rules.ts";
import { allows, type SiteRow, toSite } from "./sites.ts";

/** What a reader gets for an answer: how many in a hundred chose each, how many answers that is of, and the number of the right one, if it is a quiz. */
export interface Result {
	ok: true;
	percents: number[];
	of: number;
	right?: number;
}

/** How a poll stands. Pure. */
export function standsAt(ad: Pick<Ad, "answers">, acts: Pick<Act, "act" | "times">[]): Result {
	const answers = answersOf(ad);
	const times = answers.map((_, at) => acts.find((one) => one.act === `answer:${at + 1}`)?.times ?? 0);
	const of = times.reduce((sum, one) => sum + one, 0);
	const right = answers.findIndex((one) => one.right) + 1;
	return { ok: true, percents: times.map((one) => (of > 0 ? Math.round((one / of) * 100) : 0)), of, ...(right > 0 && { right }) };
}

/** Count an answer and say how others did, or null for whoever has no such ad before them. */
export async function answer(
	db: D1Database,
	body: unknown,
	origin: string | null,
	now: number,
	bot = false,
	network = 0,
	from: Omit<Sender, "network"> = {},
): Promise<Result | null> {
	const message = read(body);
	if (!message?.act.startsWith("answer:")) return null;
	const showing = await prove(db, message.token);
	if (!showing) return null;
	await count(db, body, origin, now, bot, network, from);
	const row = await db
		.prepare("SELECT s.*, c.answers FROM sites s, creatives c WHERE s.id = ? AND c.id = ? AND c.format = 'poll'")
		.bind(showing.site, showing.creative)
		.first<SiteRow & { answers: string }>();
	if (!row || !allows(toSite(row), origin)) return null;
	return standsAt(row, await actsIn(db, [showing.creative]));
}
