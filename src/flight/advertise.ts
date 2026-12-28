/** The "Advertise here" ad: a house ad that sends readers to the site's page for sponsors, in a place nobody bought. */

import { LIMITS } from "./creative.ts";
import { stepsOf } from "./engine.ts";
import { coded } from "./html.ts";
import { load } from "./load.ts";
import { parts } from "./pages.ts";
import { soldOn } from "./reach.ts";
import { packageProblems } from "./requests.ts";
import { guided, testable } from "./screens/guide.ts";
import { esc } from "./shell.ts";
import { homeOf, isOffer, type Site } from "./sites.ts";
import { type Actor, book, type Flight, type Placement, Problem, type Records, save } from "./store.ts";
import { dayIn } from "./time.ts";

/** The format such an ad can be made in without a picture, or empty when the placement takes only pictures. */
export const offerFormat = (spot: Placement): "text" | "html" | "" => (["text", "html"] as const).find((one) => parts(spot.formats).includes(one)) ?? "";

/** Whether sponsors can buy something on a site's page. */
export const isOpen = (site: Site, all: Records, today: string): boolean =>
	site.enabled && site.selling && soldOn(all, site.id).some((one) => one.enabled && packageProblems(one, all.placements, today, all.sites).length === 0);

/** The flight in a placement that already says so, unless it is over. */
export const offering = <T extends Flight & { state: string }>(spot: Placement, site: Site, all: Records, stood: T[]): T | undefined =>
	stood.find(
		(one) =>
			one.placement_id === spot.id &&
			one.tier === "house" &&
			!["Ended", "Order cancelled", "Order completed"].includes(one.state) &&
			!all.orders.some((order) => order.id === one.order_id && order.archived) &&
			all.creatives.some((ad) => ad.id === one.creative_id && isOffer(ad.url, site)),
	);

/** What it says. It promises no price, no number of readers and no free days. */
export function offerWords({ name }: Pick<Site, "name">): { sponsored: string; desc: string; ctatext: string } {
	const says = `Your ad could be here. See how to sponsor ${name}.`;
	return {
		sponsored: [...name].slice(0, LIMITS.sponsored).join("").trim(),
		desc: [...says].length > LIMITS.desc ? "Your ad could be here. See how to sponsor this website." : says,
		ctatext: "Advertise here",
	};
}

/** The same as an HTML ad, for a placement without text ads. It fits any size, in light and in the dark. */
const drawn = ({ desc, ctatext }: ReturnType<typeof offerWords>): string => `<style>
	:root { color-scheme: light dark; }
	html, body { height: 100%; }
	a { box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; align-content: center; justify-content: center; gap: 4px 12px;
		min-height: 100%; padding: 6px 12px; border: 1px dashed; font: 14px/1.35 system-ui, sans-serif; text-align: center; text-decoration: none; color: CanvasText; background: Canvas; }
	b { text-decoration: underline; }
</style>
<a href="{clickurl}"><span>${esc(desc)}</span> <b>${esc(ctatext)}</b></a>
`;

/** Put it in a placement, from today on. Pressed twice, it is there once, and an ad that was made for another placement is used again. */
export async function advertise(db: D1Database, id: number, server: string, actor: Actor, now: number): Promise<{ id: number; again: boolean }> {
	const all = await load(db, { now, sites: actor.sites, choices: ["creatives"] });
	const spot = all.placements.find((one) => one.id === id);
	const site = all.sites.find((one) => one.id === spot?.site_id);
	if (!spot || !site) throw new Problem("That placement is gone.");
	const today = dayIn(now, site.time_zone);
	if (!isOpen(site, all, today)) throw new Problem(`Open ${site.name}’s page for sponsors first, with a package on it. That is where this ad leads.`);
	if (!stepsOf(spot).includes("house")) throw new Problem("This placement doesn’t show house ads when nothing is sold. Change that on its screen first.");
	const format = offerFormat(spot);
	if (format === "") throw new Problem("This placement takes only pictures. Make a creative with a picture of your own, and book it under a house order.");
	const booking = `advertise-${spot.id}`;
	// One that is over doesn't keep a new one out.
	await db
		.prepare("DELETE FROM bookings WHERE name = ? AND order_id IN (SELECT id FROM orders WHERE status IN ('cancelled', 'completed') OR archived = 1)")
		.bind(booking)
		.run();

	const words = offerWords(site);
	const url = `${homeOf(site, server)}/${site.key}/sponsor`;
	const [size = ""] = parts(spot.sizes);
	const made = all.creatives.find((one) => one.url === url && one.format === format && !one.archived && (format === "text" || one.size === size));
	const values = { booking, ...words, name: "Advertise here", url, kind: "house", starts: today, ends: "", share: 1, placements: [spot.id] };
	if (made || format === "text") return book(db, { ...values, ...(made && { creative_id: made.id }) }, actor, now);

	const known = await db.prepare("SELECT id FROM sponsors WHERE name = ?").bind(words.sponsored).first<{ id: number }>();
	const sponsor = known?.id ?? (await save(db, "sponsors", null, { name: words.sponsored }, actor, now));
	const ad = { sponsor_id: sponsor, format, ...words, name: "Advertise here", url, size, alt: words.desc, html: drawn(words) };
	return book(db, { ...values, creative_id: await save(db, "creatives", null, await coded(db, null, ad, now), actor, now) }, actor, now);
}

/** An ad for the site itself, for today only and behind every sponsor. Pressed twice, it is made once. */
export async function bookTest(db: D1Database, actor: Actor, now: number): Promise<{ id: number; again: boolean }> {
	const all = await load(db, { now });
	const [site, spot] = [guided(all), testable(all)];
	if (!site || !spot) throw new Problem("Add a placement that takes text ads first.");
	const today = dayIn(now, site.time_zone);
	const values = {
		booking: `test-ad-${spot.id}-${today}`,
		sponsored: [...site.name].slice(0, LIMITS.sponsored).join("").trim(),
		name: "Test ad",
		desc: "This is a test ad. It stops tonight.",
		ctatext: "Back to the home page",
		// A site on the operator's own computer has no address to link to.
		url: `https://${site.domains.find((one) => one.includes(".")) ?? "example.com"}/`,
		kind: "house",
		starts: today,
		ends: today,
		share: 1,
		placements: [spot.id],
	};
	return book(db, values, actor, now);
}

/** Open a site's page for sponsors, once there is something on it to buy. */
export async function openPage(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	const all = await load(db, { now, sites: actor.sites });
	const site = all.sites.find((one) => one.id === id);
	if (!site) throw new Problem("That site is gone.");
	if (!isOpen({ ...site, selling: true }, all, dayIn(now, site.time_zone))) throw new Problem("Add a package that sponsors can buy first.");
	await save(db, "sites", site.id, { selling: true }, actor, now, all.version);
}

/** Hide the steps to a first sale on the Overview, or bring them back. */
export async function setSteps(db: D1Database, shown: boolean): Promise<void> {
	await db.prepare(shown ? "DELETE FROM meta WHERE key = 'steps'" : "INSERT INTO meta (key, value) VALUES ('steps', 'hidden') ON CONFLICT DO NOTHING").run();
}
