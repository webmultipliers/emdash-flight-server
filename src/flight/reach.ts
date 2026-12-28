/**
 * How far a package or a booking reaches: some placements of one website or of
 * several, or the entire network, which is every placement that is a part of
 * it, on every website, and those that join it later. Pure.
 */

import { channelOf } from "./channels.ts";
import { type Format, formatOf } from "./formats.ts";
import { FORMATS } from "./creative.ts";
import { parts } from "./pages.ts";
import { isEmail, takesHouseOnly } from "./positions.ts";
import { homeId, type Site, SOLD_BY } from "./sites.ts";
import type { Package, Placement } from "./store.ts";
import { listed, t } from "./words.ts";

/** What is in an email that is sold with a website counts as that website's, so a package with both is on one. */
type Homed = Pick<Placement, "id" | "site_id" | "home">;
type Spot = Pick<Placement, "id" | "site_id" | "position" | "formats" | "enabled" | "network">;

/** Whether a placement is a part of the network. What is in an email isn't on a website, and what shows as a reader leaves is never sold. */
export const inNetwork = (one: Pick<Spot, "position" | "enabled" | "network">): boolean =>
	one.network === 1 && one.enabled === 1 && !isEmail(one.position) && !takesHouseOnly(one.position);

/** The placements the entire network has for a kind of ad. SPOTS says the same in SQL. */
export function networkOf<T extends Spot>(kind: string, placements: T[], sites: Pick<Site, "id" | "enabled">[]): T[] {
	const on = new Set(sites.filter((one) => one.enabled).map((one) => one.id));
	return placements.filter((one) => inNetwork(one) && on.has(one.site_id) && parts(one.formats).includes(kind));
}

/** In SQL: the IDs of those of a package k, with commas between, and of the emails that were chosen with them. */
const SPOTS = `(SELECT GROUP_CONCAT(id) FROM (SELECT p.id FROM placements p JOIN sites s ON s.id = p.site_id
	WHERE (p.network = 1 AND p.enabled = 1 AND s.enabled = 1 AND p.position NOT IN ('leaving', 'email') AND instr(',' || p.formats || ',', ',' || k.network || ',') > 0)
		OR (p.position = 'email' AND instr(',' || k.placements || ',', ',' || p.id || ',') > 0) ORDER BY p.site_id, p.id))`;

/** Read packages, as rows k. One for the network has the placements that are in it now, whoever asks, so nothing else has to know the difference. Give the rows to toPackages(). */
export const PACKAGES = `SELECT k.*, CASE k.network WHEN '' THEN k.placements ELSE COALESCE(${SPOTS}, '') END AS reaches FROM packages k`;
export const toPackages = (rows: unknown[]): Package[] =>
	(rows as (Package & { reaches: string })[]).map(({ reaches, ...one }) => ({ ...one, placements: reaches }));

/** The kinds of ad the entire network can be sold for: those a sponsor can send. An HTML ad is made for one place. */
export const NETWORK_KINDS = (): Record<string, string> =>
	Object.fromEntries(Object.entries(FORMATS).filter(([kind]) => (formatOf(kind) as Format).asked)) as Record<string, string>;

/** The websites some placements are on, each once, in the order they are listed. */
export function sitesOn<T extends { id: number }>(ids: number[], placements: Homed[], sites: T[]): T[] {
	const on = new Set(placements.filter((one) => ids.includes(one.id)).map(homeId));
	return sites.filter((one) => on.has(one.id));
}

/** The packages a site's page for sponsors has: its own, and those with a placement on it. SOLD_ON says the same in SQL. */
export const soldOn = ({ packages, placements }: { packages: Package[]; placements: Placement[] }, site: number): Package[] => {
	const its = new Set(placements.filter((one) => homeId(one) === site).map((one) => String(one.id)));
	return packages.filter((one) => one.site_id === site || parts(one.placements).some((id) => its.has(id)));
};
/** The site is ?1. */
export const SOLD_ON = `SELECT * FROM (${PACKAGES} WHERE k.enabled = 1) WHERE site_id = ?1
	OR EXISTS (SELECT 1 FROM placements o WHERE o.site_id IN ${SOLD_BY("?1")} AND instr(',' || reaches || ',', ',' || o.id || ',') > 0) ORDER BY id`;

/** Whether a package has placements on more than one website, or is for the network, which can. */
export const isWide = (one: Pick<Package, "placements" | "network">, placements: Homed[]): boolean =>
	one.network !== "" || new Set(placements.filter((each) => parts(one.placements).includes(String(each.id))).map(homeId)).size > 1;

/** Whether some placements are on the web and in emails too, so that what is sold there needs an ad for each. */
export const isBoth = (ids: string, placements: Pick<Placement, "id" | "position">[]): boolean =>
	new Set(placements.filter((one) => parts(ids).includes(String(one.id))).map(channelOf)).size > 1;

/** The most websites that are named one by one. */
const FEW = 4;
/** Some websites in a few words, for a heading or a sentence. */
export const sayNames = (names: string[]): string =>
	listed(names.length <= FEW ? names : [...names.slice(0, FEW - 1), t`${names.length - FEW + 1} other websites`]);

/** Some placements by the website they are on, in the order of the placements. */
const bySite = <T extends Pick<Placement, "site_id" | "home">>(some: T[]): [number, T[]][] => [...Map.groupBy(some, homeId)];

type Named = Pick<Placement, "name" | "position">;
const isMail = (one: Named): boolean => channelOf(one) === "email";
/** The names of some placements. Where they are on the web and in emails, those in emails say so. */
export const sayPlaces = (some: Named[], both = some.some(isMail) && !some.every(isMail)): string =>
	some.map((one) => (both && isMail(one) ? t`${one.name} (in emails)` : one.name)).join(", ");

/** Where some placements are, for a sponsor: their names alone where all are on the website that is read, or else each website with its own. */
export function sayWhere(
	ids: string[],
	placements: Pick<Placement, "id" | "site_id" | "home" | "name" | "position">[],
	sites: Pick<Site, "id" | "name">[],
	here: number,
): string {
	const by = bySite(placements.filter((one) => ids.includes(String(one.id))));
	const both = by.some(([, some]) => some.some(isMail)) && by.some(([, some]) => some.some((one) => !isMail(one)));
	const names = (some: Named[]) => sayPlaces(some, both);
	if (by.length === 0) return "";
	if (by.length === 1 && by[0][0] === here) return names(by[0][1]);
	return by.map(([site, some]) => `${sites.find((one) => one.id === site)?.name ?? t`Another website`}: ${names(some)}`).join("; ");
}

/** The same in short, where a package can have more websites than anyone reads. */
export function sayWide(one: Pick<Package, "placements" | "network">, placements: Homed[], sites: Pick<Site, "id" | "name">[]): string {
	const names = bySite(placements.filter((each) => parts(one.placements).includes(String(each.id)))).map(
		([site]) => sites.find((each) => each.id === site)?.name ?? t`Another website`,
	);
	if (one.network === "") return sayNames(names);
	return names.length === 1 ? t`the entire network, which is ${names[0]} for now` : t`the entire network of ${names.length} websites: ${sayNames(names)}`;
}
