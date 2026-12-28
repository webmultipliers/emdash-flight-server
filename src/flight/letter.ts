/**
 * One email's placements together. Two competitors never show to one reader of an email, and nobody shows beside an
 * order that has the whole email, as on a page. Pure.
 *
 * On a page one request draws every ad, so what one placement shows is known when the next one is drawn. In an email
 * each picture and each link asks by itself, and nothing says what the others gave. But every ad follows from the
 * reader's codes (settle() in engine.ts), so what the placements before it gave them can be worked out again. That needs
 * the split of those placements, and how this one is split for each choice of who steps aside. Both are worked out here
 * by explain(), once for all readers.
 */

import { apart, type Candidate, inOrder, outBy, type Part, partsOf, settle } from "./engine.ts";
import type { Visit } from "./pages.ts";

/** A placement of an email, with what is booked in it. */
export interface Spot {
	id: number;
	flights: Candidate[];
	visit: Visit;
	/** What fills it when nothing is sold (stepsOf). */
	steps: string[];
}

/** Who steps aside in a placement for what the ones before it gave the same reader. */
export interface Aside {
	/** Each placement before it that matters, and there each flight that keeps some of this one's out. */
	by: [placement: number, outs: [flight: number, out: number[]][]][];
	/** How the readers are split without some flights, by the IDs of those. */
	splits: [out: string, split: Part[]][];
}

/** How a placement's readers are split between its ads. */
export interface Split {
	split: Part[];
	/** Null when nothing before it can change it. */
	aside: Aside | null;
}

/**
 * The most choices of who steps aside that are worked out for a placement. Each is a set of flights that compete with
 * what the placements before it show, so a real email has a few. Past that, whoever stays takes over in proportion.
 */
export const MOST_SPLITS = 64;

const keyOf = (out: Iterable<number>): string => [...new Set(out)].sort((a, b) => a - b).join();
const idsIn = (key: string): number[] => (key === "" ? [] : key.split(",").map(Number));

/** The placements of an email in the order they choose, each with its split. The order is that of a page (inOrder). */
export function arrange(spots: Spot[], today: string): Map<number, Split> {
	const done = new Map<number, Split>();
	const before: { id: number; flights: Candidate[] }[] = [];
	for (const at of inOrder(spots, today)) {
		const { id, flights, visit, steps } = spots[at];
		const mine = flights.filter((one) => one.problems.length === 0 && ["pace", null].includes(outBy(one, today, visit)));
		const by = before.flatMap(({ id: other, flights: theirs }): Aside["by"] => {
			const outs = theirs.flatMap((one): [number, number[]][] => {
				const out = mine.filter((each) => apart(each.owner, one.owner ? [one.owner] : []) !== null).map((each) => each.id);
				return out.length > 0 ? [[one.id, out]] : [];
			});
			return outs.length > 0 ? [[other, outs]] : [];
		});
		// Every set of flights that some reader's earlier ads can keep out.
		const keys = new Set([""]);
		for (const [, outs] of by) for (const key of [...keys]) for (const [, out] of outs) if (keys.size <= MOST_SPLITS) keys.add(keyOf([...idsIn(key), ...out]));
		keys.delete("");
		const without = (out: number[]) =>
			partsOf(
				flights.filter((one) => !out.includes(one.id)),
				today,
				visit,
				steps,
			);
		const its: Split = { split: without([]), aside: by.length === 0 ? null : { by, splits: [...keys].map((key) => [key, without(idsIn(key))]) } };
		done.set(id, its);
		// What can show there, whoever stepped aside.
		const shows = new Set([its.split, ...(its.aside?.splits ?? []).map(([, split]) => split)].flat().map((one) => one.flight));
		before.push({ id, flights: flights.filter((one) => shows.has(one.id)) });
	}
	return done;
}

/** How a placement is split for a reader who got some flights in the ones before it. */
export function given({ split, aside }: Split, had: (placement: number) => number | undefined): Part[] {
	const out = keyOf((aside?.by ?? []).flatMap(([placement, outs]) => outs.find(([flight]) => flight === had(placement))?.[1] ?? []));
	if (out === "") return split;
	const ids = idsIn(out);
	return aside?.splits.find(([key]) => key === out)?.[1] ?? split.filter((one) => !ids.includes(one.flight));
}

/** What a reader's draw needs to know of a placement: its split when the email was first opened, its split now, and their seed there. */
export interface Dealt {
	start: Split;
	now: Split;
	seed: number;
}

/**
 * The ad a reader got in a placement when the email was first opened, and the one they get now. Each reader keeps
 * theirs as far as it still has its part, as settle() says, and nobody gets a competitor of what they got before it.
 */
export function deal(id: number, all: Map<number, Dealt>): { first: Part | null; ad: Part | null } {
	const known = { first: new Map<number, Part | null>(), ad: new Map<number, Part | null>() };
	const draw = (which: "first" | "ad", placement: number): Part | null => {
		const its = all.get(placement);
		if (!its) return null;
		const before = known[which].get(placement);
		if (before !== undefined) return before;
		// Two rows that were written while the bookings changed can each name the other one. Neither shows then, until the rows are gone.
		known[which].set(placement, null);
		const start = given(its.start, (other) => draw("first", other)?.flight);
		const ad =
			which === "first"
				? settle(start, start, its.seed)
				: settle(
						start,
						given(its.now, (other) => draw("ad", other)?.flight),
						its.seed,
					);
		known[which].set(placement, ad);
		return ad;
	};
	return { first: draw("first", id), ad: draw("ad", id) };
}

/** The other placements that a reader's ad in one depends on, near and far. */
export function needed(id: number, asides: (placement: number) => (Aside | null | undefined)[]): number[] {
	const found = new Set([id]);
	for (const one of found) for (const aside of asides(one)) for (const [other] of aside?.by ?? []) found.add(other);
	found.delete(id);
	return [...found];
}

/** The most kinds of reader that are told apart to say what part of them gets each ad. The rarest go first. */
const MOST_KINDS = 1000;

/** The part of all readers that each ad of each placement really has, once whoever has to step aside did. */
export function overall(letter: Map<number, Split>): Map<number, Part[]> {
	const matters = new Set([...letter.values()].flatMap(({ aside }) => (aside?.by ?? []).flatMap(([, outs]) => outs.map(([flight]) => flight))));
	const shares = new Map<number, Part[]>();
	/** Readers who got the same, as far as it matters to a later placement. */
	let kinds: { part: number; had: [number, number][] }[] = [{ part: 1, had: [] }];
	for (const [id, its] of letter) {
		const sums = new Map<string, Part>();
		const next = new Map<string, (typeof kinds)[number]>();
		for (const { part, had } of kinds) {
			const split = given(its, (placement) => had.find(([one]) => one === placement)?.[1]);
			const goOn = (more: number, got: [number, number][]) => {
				const key = JSON.stringify(got);
				next.set(key, { part: (next.get(key)?.part ?? 0) + more, had: got });
			};
			for (const one of split) {
				const key = `${one.flight} ${one.creative}`;
				sums.set(key, { ...one, part: (sums.get(key)?.part ?? 0) + part * one.part });
				goOn(part * one.part, matters.has(one.flight) ? [...had, [id, one.flight]] : had);
			}
			const nobody = 1 - split.reduce((sum, one) => sum + one.part, 0);
			if (nobody > 1e-9) goOn(part * nobody, had);
		}
		shares.set(id, [...sums.values()]);
		kinds = [...next.values()].sort((a, b) => b.part - a.part).slice(0, MOST_KINDS);
		const all = kinds.reduce((sum, one) => sum + one.part, 0);
		kinds = kinds.map((one) => ({ ...one, part: one.part / all }));
	}
	return shares;
}
