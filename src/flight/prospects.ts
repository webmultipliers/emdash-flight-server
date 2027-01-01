/**
 * Prospects: who the operator wants to pitch, before there is a request or an
 * order. They never asked to be here, so nothing is ever sent to them, the
 * change log doesn't say what was written about them, and they are deleted a
 * year after they were last thought of. One becomes a sponsor, and is then no
 * prospect any more.
 */

import { fromUnits } from "./orders.ts";
import { askingPrice, isMoving } from "./pricing.ts";
import { sameName } from "./requests.ts";
import { reaches } from "./staff.ts";
import { load } from "./load.ts";
import {
	type Actor,
	ELSEWHERE,
	must,
	nextId,
	type Package,
	Problem,
	type Prospect,
	type Records,
	removing,
	save,
	saveAll,
	type Step,
	type Values,
} from "./store.ts";
import { addDays, dayIn, isDay } from "./time.ts";

/** How long one is kept after the last touch, or after the follow-up that was planned, in days. */
const KEPT_FOR = 365;
/** The longest line about one touch, in characters. */
export const LONGEST = 500;

/** What a package costs on any days, or nothing where that depends on them. */
export function fixedPrice(pack: Package | undefined): { amount: number; currency: string } | undefined {
	if (!pack || isMoving(pack)) return undefined;
	const { amount, currency } = askingPrice(pack);
	return amount === null ? undefined : { amount, currency };
}

/** The day it was added, last touched or is to be followed up, whichever is latest. */
const latest = ({ at, touched, next }: Prospect): string => [new Date(at * 1000).toISOString().slice(0, 10), touched, next].sort().at(-1) as string;
/** The last day it is kept. */
export const keptUntil = (one: Prospect): string => addDays(latest(one), KEPT_FOR);

/** Delete those nobody thought of for a year. What the log says about them names nobody. */
export async function forgetProspects(db: D1Database, now: number): Promise<void> {
	await db
		.prepare("DELETE FROM prospects WHERE MAX(date(at, 'unixepoch'), touched, next) < ?")
		.bind(addDays(new Date(now * 1000).toISOString().slice(0, 10), -KEPT_FOR))
		.run();
}

async function find(db: D1Database, id: number, actor: Actor, now: number): Promise<{ one: Prospect; all: Records; today: string }> {
	const all = await load(db, { now, sites: actor.sites, whole: { prospects: [id] } });
	const one = all.prospects.find((each) => each.id === id);
	if (!one) throw new Problem("That prospect is gone.");
	return { one, all, today: dayIn(now, all.sites.find((each) => each.id === one.site_id)?.time_zone ?? "UTC") };
}

/** Write down that the operator was in touch today, and when to try again. */
export async function touch(db: D1Database, id: number, values: Values, actor: Actor, now: number, seen?: number): Promise<void> {
	const { one, today } = await find(db, id, actor, now);
	const said = (typeof values.said === "string" ? values.said : "").trim();
	const next = typeof values.next === "string" ? values.next : "";
	if (said.length > LONGEST) throw new Problem(`Keep it to ${LONGEST} characters.`);
	if (next !== "" && (!isDay(next) || next <= today)) throw new Problem("Follow up on a day after today, or leave it empty.");
	const notes = said === "" ? one.notes : [`${today}: ${said}`, one.notes].filter(Boolean).join("\n");
	// Whoever is to be written to again isn't lost any more.
	const step = one.step === "new" || (one.step === "lost" && next !== "") ? "contacted" : one.step;
	await save(db, "prospects", id, { touched: today, next, notes, step }, actor, now, seen);
}

/** The lines of some words, and then the ones of others that aren't among them. */
const joined = (first: string, second: string): string => {
	const has = first.split("\n").map((line) => line.trim().toLowerCase());
	return [first, ...second.split("\n").filter((line) => line.trim() !== "" && !has.includes(line.trim().toLowerCase()))].filter(Boolean).join("\n");
};

/**
 * Make a prospect a sponsor, with what is known about them, and take them off
 * the list. A sponsor of that name who is there already gets it instead.
 * Returns what the form for their order starts with.
 */
export async function enlist(db: D1Database, id: number, actor: Actor, now: number): Promise<Record<string, string>> {
	const { one, all } = await find(db, id, actor, now);
	const known = await sameName(db, one.name);
	const old = known === null ? undefined : (await load(db, { now, sites: actor.sites, ids: { sponsors: [known] } })).sponsors.find((each) => each.id === known);
	if (known !== null && !old) throw new Problem(ELSEWHERE);
	if (known !== null && (await reaches(db, { sites: actor.sites }, "sponsors", known))) throw new Problem(ELSEWHERE);
	const notes = [one.source && `Came from: ${one.source}`, one.pitch && `Pitched: ${one.pitch}`, one.notes].filter(Boolean).join("\n");
	const sponsor = known ?? (await nextId(db, "sponsors"));
	const { statements, own } = removing(db, "prospects", id, actor, now);
	const step: Step = {
		...{ table: "sponsors", id: known, ...(known === null && { as: sponsor }) },
		values: old
			? { website: old.website || one.website, contact: joined(old.contact, one.contact), notes: joined(old.notes, notes) }
			: { name: one.name, website: one.website, contact: one.contact, notes },
	};
	// As one step, so nobody is in both lists or in neither.
	await saveAll(
		db,
		[step],
		{ ...all, sponsors: old ? [old] : [] },
		// Someone who works on some sites makes them for the one they were to be pitched for.
		{ ...actor, ...(actor.sites && { sites: [one.site_id] }) },
		now,
		"This prospect or sponsor was changed meanwhile, so nothing was saved. Look at it again.",
		{ last: statements.flatMap((each, at) => (at === own ? [each, must(db)] : [each])) },
	);

	const pack = all.packages.find((each) => each.id === one.package_id);
	const price = fixedPrice(pack);
	return {
		sponsor_id: String(sponsor),
		...(one.starts && { starts: one.starts, ...(pack && pack.placements !== "" && { ends: addDays(one.starts, pack.days - 1) }) }),
		...(price && { amount: fromUnits(price.amount, price.currency), currency: price.currency }),
	};
}
