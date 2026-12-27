/**
 * The page where a site tells its readers who sponsors it, how a sponsor's
 * message is labeled and what is counted. It is off until the site turns it on,
 * and names only the sponsors the operator chose to name: their name and their
 * website, and nothing about what they bought.
 */

import { failed } from "./failed.ts";
import { apart } from "./engine.ts";
import { THANK_WORDS } from "./fills.ts";
import { codeOf } from "./key.ts";
import { SOLD } from "./orders.ts";
import type { Neighbor } from "./pages.ts";
import { ready } from "./schema.ts";
import { type SiteRow, toSite } from "./sites.ts";
import { speak } from "./speaking.ts";
import { esc, page, say } from "./shell.ts";
import { addDays, dayIn } from "./time.ts";
import { t } from "./words.ts";

/** How long a post's or an episode's sponsor counts as one of now, in days. */
export const LATELY = 30;

/** A sponsor as the page names them. */
export interface Named {
	id: number;
	name: string;
	website: string;
	/** Whether an ad of theirs runs on the site today, or was in a post or an episode lately. */
	now: number;
}

/** The sponsors a site's page names, or only the ones of now: those first, each by name. A house order is the site's own, so it names nobody. */
export async function namedOn(db: D1Database, site: number, today: string, only = false): Promise<Named[]> {
	const here = "f.placement_id IN (SELECT id FROM placements WHERE site_id = ?1)";
	const mentioned = (days: string) =>
		`EXISTS (SELECT 1 FROM mentions m JOIN orders o ON o.id = m.order_id 
			WHERE o.sponsor_id = s.id AND o.kind <> 'house' AND o.status IN ('authorized', 'completed') AND m.site_id = ?1 AND ${days.replaceAll("day", "m.day")})`;
	const { results } = await db
		.prepare(
			`SELECT id, name, website, now FROM (
				SELECT s.id, s.name, s.website,
					(EXISTS (SELECT 1 FROM flights f JOIN orders o ON o.id = f.order_id
						WHERE o.sponsor_id = s.id AND ${here} AND f.enabled = 1 AND ${SOLD("f.tier")} AND o.status = 'authorized'
							AND MAX(f.starts, o.starts) <= ?2 AND (f.ends = '' OR f.ends >= ?2) AND (o.ends = '' OR o.ends >= ?2))
						OR ${mentioned("day <> '' AND day <= ?2 AND day >= ?3")}) AS now,
					${
						only
							? "0 AS before"
							: `(EXISTS (SELECT 1 FROM flights f JOIN orders o ON o.id = f.order_id
						WHERE o.sponsor_id = s.id AND ${here} AND ${SOLD("f.tier")} AND EXISTS (SELECT 1 FROM totals t WHERE t.flight_id = f.id AND t.served > 0))
						OR ${mentioned("day <> '' AND day < ?3")}) AS before`
					}
				FROM sponsors s WHERE s.listed = 1
			) WHERE now OR before ORDER BY now DESC, name COLLATE NOCASE LIMIT 500`,
		)
		.bind(site, today, addDays(today, -LATELY))
		.all<Named>();
	return results;
}

/** The most a thank-you adds to an answer, in bytes. */
const MOST_BYTES = 1000;

export interface Thanked {
	words: string;
	sponsors: { name: string; url: string }[];
}

const size = (one: unknown): number => new TextEncoder().encode(JSON.stringify(one)).length;

/**
 * Whom a site thanks today: the sponsors its operator chose to name to readers
 * who have an ad there now (named.ts), without the ones that can't be beside
 * what the page shows, or that the reader hid. They come in another order each
 * time, so that nobody is always first or always left out. Null when there is nobody.
 */
export async function thanked(
	db: D1Database,
	site: number,
	today: string,
	words: string,
	{ beside, sells, hidden }: { beside: Neighbor[]; sells: Map<number, string[]>; hidden: string[] },
	random: () => number,
): Promise<{ says: Thanked; ids: number[] } | null> {
	const kept: Thanked = { words: words || THANK_WORDS, sponsors: [] };
	const ids: number[] = [];
	const names: { at: number; id: number; name: string; url: string }[] = [];
	for (const one of await namedOn(db, site, today, true)) {
		if (apart({ sponsor: one.id, categories: sells.get(one.id) ?? [], whole: false }, beside)) continue;
		if (hidden.length > 0 && hidden.includes((await codeOf(db, one.id)) ?? "")) continue;
		names.push({ at: random(), id: one.id, name: one.name, url: /^https?:\/\/[^\s"'<>]+$/i.test(one.website) ? one.website : "" });
	}
	for (const { id, name, url } of names.sort((a, b) => a.at - b.at)) {
		const more = { ...kept, sponsors: [...kept.sponsors, { name, url }] };
		if (size(more) > MOST_BYTES) continue;
		kept.sponsors = more.sponsors;
		ids.push(id);
	}
	return ids.length > 0 ? { says: kept, ids } : null;
}

/** A sponsor's name, as a link to their website where they have one. The address is checked again here, because a backup can bring any. */
function line({ name, website }: Pick<Named, "name" | "website">): string {
	const address = /^https?:\/\/[^\s"'<>]+$/i.test(website) ? website : "";
	return `<li>${address ? `<a href="${esc(address)}" rel="sponsored nofollow noopener">${esc(name)}</a>` : esc(name)}</li>`;
}

/** The page's words. Pure. */
export function namedWords(
	site: { name: string; label: string; key: string; selling: boolean; why?: boolean },
	sponsors: Omit<Named, "id">[],
	{ others, links, closes = false }: { others: boolean; links: boolean; closes?: boolean },
): string {
	const [now, before] = [sponsors.filter((one) => one.now), sponsors.filter((one) => !one.now)];
	const kept = [
		...(site.why ? [t`If you ask not to see a sponsor, behind a message’s label, your browser remembers that for the website.`] : []),
		...(closes ? [t`If you close a message, your browser remembers that until you close the tab.`] : []),
	];
	return `<h1>${t`Who sponsors ${esc(site.name)}`}</h1>
<p>${t`This page says who sponsors ${esc(site.name)}, how a sponsor’s message is marked, and what is counted when you see one.`}</p>
<h2>${t`Sponsors now`}</h2>
${now.length > 0 ? `<ul>${now.map(line).join("")}</ul>` : `<p>${t`No sponsor is named here right now.`}</p>`}
${before.length > 0 ? `<h2>${t`Earlier sponsors`}</h2><ul>${before.map(line).join("")}</ul>` : ""}
<p class="hint">${t`These are the sponsors ${esc(site.name)} names here, so there can be others. One of now has a message on the website today, or had one in a post or an episode in the last ${LATELY} days.`}</p>
<h2>${t`How a sponsor’s message is marked`}</h2>
<p>${t`Each one carries the label “${esc(site.label || t`Sponsored`)}”. ${esc(site.name)} decides what shows where. A sponsor buys a place for some days, and learns nothing about who reads it.`}</p>
<h2>${t`What is counted`}</h2>
<p>${t`How often each message is shown, seen and clicked, as totals for each day. The totals say nothing about you, and they are all a sponsor gets.`}</p>
<p>${t`No cookie is set for this. ${kept.length > 0 ? t`${kept.join(" ")} Nothing else is stored on your device.` : t`Nothing is stored on your device.`} Your IP address and the name of your browser are used for a moment to stop abuse, and where that address says you are, down to the city, to choose a message. So can be the time, your kind of device, the kind of website you came from and whether your browser asks for less data. None of them is kept.`}</p>
${others ? `<p>${t`Some messages are made by the sponsor or come from another company, and can load files from other companies, which then see your IP address and browser as any website does.`}</p>` : ""}
${links ? `<p>${t`A sponsor’s link in a post or a podcast passes through this server, which counts the click. To tell people from programs, it keeps a scrambled form of your shortened IP address and of your browser’s name, for about two hours at most.`}</p>` : ""}
${site.selling ? `<p><a href="/${esc(site.key)}/sponsor">${t`Sponsor ${esc(site.name)}`}</a></p>` : ""}`;
}

/** Answer with a site's page, when it has turned one on. */
export async function namedPage(request: Request, db: D1Database, key: string, tooMany: () => Promise<boolean>, now: number): Promise<Response> {
	try {
		if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		await ready(db);
		const row = await db.prepare("SELECT * FROM sites WHERE key = ?").bind(key).first<SiteRow>();
		const site = row && toSite(row);
		await speak(site);
		if (!site?.enabled || !site.listing) return say(404, t`There is no page here`, t`This site has no page about its sponsors.`);
		const [sponsors, has] = await Promise.all([
			namedOn(db, site.id, dayIn(now, site.time_zone)),
			db
				.prepare(
					`SELECT EXISTS (SELECT 1 FROM placements WHERE site_id = ?1 AND enabled = 1 AND (',' || formats || ',') LIKE '%,html,%') AS others,
						EXISTS (SELECT 1 FROM placements WHERE site_id = ?1 AND enabled = 1 AND (position LIKE 'edge:%' OR position = 'leaving')) AS closes,
						EXISTS (SELECT 1 FROM mentions WHERE site_id = ?1) AS links`,
				)
				.bind(site.id)
				.first<{ others: number; links: number; closes: number }>(),
		]);
		return page(
			200,
			t`Who sponsors ${site.name}`,
			namedWords(site, sponsors, { others: has?.others === 1, links: has?.links === 1, closes: has?.closes === 1 }),
			site,
			{ shared: { about: "", server: new URL(request.url).origin } },
		);
	} catch (error) {
		failed(error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}
