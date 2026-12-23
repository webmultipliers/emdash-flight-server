/**
 * The ads of one flight. It has one, or a few that take turns, each as often as
 * the operator says. The flight's part of the traffic is the same however many
 * there are. Pure.
 *
 * The first is in `creative_id`, as when there was only one, and `turns` is how
 * often it shows against the others. `more` holds those: "15:2,18:1" is
 * creative 15 twice for each time creative 18 shows once.
 */

/** The most ads one flight has. */
export const MOST_ADS = 6;
export const MOST_TURNS = 100;

export interface Turn {
	creative: number;
	turns: number;
}

/** What a flight stores of its ads. */
export interface Holding {
	creative_id: number;
	turns: number;
	more: string;
}

/** Read the others as they are stored or typed, or null when they can't be. One without a number shows once. */
export function readMore(text: string): Turn[] | null {
	const list = text
		.split(",")
		.map((one) => one.trim())
		.filter(Boolean)
		.map((one) => /^(\d{1,15})(?::(\d{1,3}))?$/.exec(one));
	const read = list.flatMap((one) => (one ? [{ creative: Number(one[1]), turns: Number(one[2] ?? 1) }] : []));
	return read.length < list.length || read.some((one) => one.turns < 1 || one.turns > MOST_TURNS) ? null : read;
}

export const writeMore = (more: Turn[]): string => more.map((one) => `${one.creative}:${one.turns}`).join(",");

/** Every ad of a flight, the first one first. */
export const adsOf = ({ creative_id: creative, turns, more }: Holding): Turn[] => [{ creative, turns }, ...(readMore(more) ?? [])];

/** Whether an ad is one of a flight's. */
export const holds = (flight: Holding, creative: number): boolean => adsOf(flight).some((one) => one.creative === creative);

/** How much of a flight each of some ads has, from 0 to 1. */
export function split<T extends { turns: number }>(ads: T[]): (T & { part: number })[] {
	const all = ads.reduce((so, one) => so + one.turns, 0);
	return ads.map((one) => ({ ...one, part: one.turns / all }));
}

/** In SQL: a flight's ads, a row for each, as json_each() reads them. Its key is their order and its value such as "15:2". */
export const EACH_AD = (flight: string): string =>
	`json_each('["' || ${flight}.creative_id || ':' || ${flight}.turns || CASE ${flight}.more WHEN '' THEN '' ELSE '","' || replace(${flight}.more, ',', '","') END || '"]')`;

/** In SQL: the IDs of the ads of the flights that fit. */
export const ADS_OF = (where: string): string => `SELECT CAST(each.value AS INTEGER) FROM flights f, ${EACH_AD("f")} each WHERE ${where}`;

/** In SQL: whether an ad, by its place among the values, is one of a flight's. */
export const HOLDS = (value: string): string => `(creative_id = ${value} OR ',' || more LIKE '%,' || CAST(${value} AS INTEGER) || ':%')`;
