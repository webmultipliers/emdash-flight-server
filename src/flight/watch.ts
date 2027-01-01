/**
 * The checks of every hour: an ad that should run but doesn't, or lost a
 * picture or its page, a website that stopped asking for ads, a placement asked
 * for far more than usual or whose ads nobody sees any more, an order that ends
 * soon, an email whose ad nothing loads any more, and an ad that was needed by now and isn't there. Each is one email when
 * it starts, and what can be put right is one more when it is.
 */

import { ADS_OF, adsOf } from "./ads.ts";
import { alerting, type Alert } from "./alerts.ts";
import { answersFor } from "./approvals.ts";
import { deadIn, goneNotes, isStopped } from "./found.ts";
import { load } from "./load.ts";
import { adsIn, lacking, missed, needsOf } from "./needs.ts";
import { canRenew, endsSoon, renewed, renewsUntil } from "./orders.ts";
import { type Pulse, takePulse } from "./pulse.ts";
import { ready } from "./schema.ts";
import { takeSight, type Unseen } from "./sight.ts";
import { channelOf } from "./channels.ts";
import { type Hush, hushed, type Loaded, LOOKS_BACK } from "./hush.ts";
import { type Site, type SiteRow, toSite, isAnEmail } from "./sites.ts";
import { type Creative, type Flight, type Order, type Placement, type Records, type Mention, RUNNING, sayOn, siteOf, type Sponsor, standing } from "./store.ts";
import { addDays, dayIn, written } from "./time.ts";
import { shopOf } from "./sponsor.ts";
import { lookAgain, sitesWaiting } from "./waiting.ts";

/** The orders that run, and what they show. The counts aren't read: a goal that was reached is no problem. */
async function running(db: D1Database, today: string): Promise<Records> {
	const orders = "SELECT id FROM orders WHERE status = 'authorized' AND (ends = '' OR ends >= ?1)";
	const flights = `FROM flights WHERE enabled = 1 AND (ends = '' OR ends >= ?1) AND order_id IN (${orders})`;
	const day = addDays(today, -1);
	const [its, sold, creatives, placements, sites, sponsors, after, mentions] = await db.batch([
		db.prepare(`SELECT *, 0 AS served, 0 AS seen, 0 AS clicks, '' AS last_day, 0 AS last_served ${flights}`).bind(day),
		db.prepare(`SELECT * FROM orders WHERE id IN (${orders})`).bind(day),
		db.prepare(`SELECT * FROM creatives WHERE id IN (${ADS_OF(`f.id IN (SELECT id ${flights})`)})`).bind(day),
		db.prepare("SELECT * FROM placements"),
		db.prepare("SELECT * FROM sites"),
		db.prepare(`SELECT * FROM sponsors WHERE id IN (SELECT sponsor_id FROM orders WHERE id IN (${orders}))`).bind(day),
		db.prepare(`SELECT * FROM orders WHERE status <> 'cancelled' AND follows IN (${orders})`).bind(day),
		db.prepare(`SELECT * FROM mentions WHERE order_id IN (${orders})`).bind(day),
	]);
	const both = (sites.results as SiteRow[]).map(toSite);
	return {
		sites: both,
		emails: both.filter(isAnEmail),
		placements: placements.results as Placement[],
		packages: [],
		codes: [],
		prospects: [],
		waiting: [],
		sponsors: sponsors.results as Sponsor[],
		creatives: creatives.results as Creative[],
		orders: [...(sold.results as Order[]), ...(after.results as Order[])],
		flights: its.results as Flight[],
		requests: [],
		refused: [],
		proposed: [],
		amending: [],
		agreed: [],
		missed: [],
		letters: [],
		mentions: mentions.results as Mention[],
		has: { sponsors: 0, creatives: 0, orders: 0, flights: 0, requests: 0, served: 0, sold: 0, hidden: 0, flagged: 0 },
		version: 0,
	};
}

/** What the operator is told about a placement that is asked for far more than usual. */
function rushed(placement: Placement, site: Site, { asked, usual }: { asked: number; usual: number }, now: number): Alert {
	const clock = (at: number) => new Date(at * 1000).toLocaleTimeString("en-US", { timeZone: site.time_zone, hour: "numeric", minute: "2-digit" });
	const many = (count: number) => count.toLocaleString("en-US");
	return {
		subject: `Far more requests than usual for ${placement.name} on ${site.name}`,
		text: `Pages asked for an ad there ${many(asked)} times between ${clock(now - 3600)} and ${clock(now)}, the website’s time. An hour like that has had ${many(usual)} at most in the last seven days.

A popular article or a link from somewhere else can be the reason. So can a program that calls itself a browser: then many ads are served, and hardly any are seen or clicked. Today’s numbers are under Reports, and your website’s own statistics say where the readers came from.

Nothing was paused. What comes out of proportion, from one place or from everywhere, and doesn’t do what your readers do, is flagged within three hours, and Reports lists it under Flagged views, where you can take it out of the counts. To stop the ads too, pause the orders there, or turn the placement off, until it is over. You get no other email about it while it goes on.`,
	};
}

/** What the operator is told about a placement whose ads are served and hardly seen. */
function hardlySeen(placement: Placement, site: Site, { since, was, now }: Unseen): Alert {
	const percent = (part: number) => `${Math.round(part * 100)}%`;
	return {
		subject: `Readers hardly see the ads in ${placement.name} on ${site.name} any more`,
		text: `Since ${written(since)}, ${percent(now)} of the ads served there were seen. In the weeks before it was ${percent(was)}.

There are two usual reasons. The website may have changed, so that the slot is far down the page, hidden or covered: open a page that has it, on a phone too. Or programs that call themselves browsers ask for the ads: then far more were served than before, and Reports says how many came from hosting companies.

Nothing was paused. You get one more email when the ads are seen again.`,
	};
}

/** What the operator is told about a placement whose picture no email loads any more. */
const hush = (placement: Placement, site: Site, { last, longest }: Hush): Alert => ({
	subject: `No email loads the ad in ${placement.name} of ${site.name} any more`,
	text: `Its picture was last loaded on ${written(last)}. Before that, there were never more than ${longest} days from one email to the next.

Maybe nothing was sent since. If something was, the picture’s tag may be gone from the email: send yourself one, and look whether the ad is in it. The tag is on the placement’s screen.

You get one more email when it is loaded again.`,
});

/** How often the picture of each placement in an email was loaded each day, the latest first. Each is found by its key. */
async function loadedOn(db: D1Database, all: Records, latest: string): Promise<Map<number, Loaded[]>> {
	const ids = all.placements.filter((one) => channelOf(one) === "email").map((one) => one.id);
	if (ids.length === 0) return new Map();
	const { results } = await db
		.prepare(
			`WITH RECURSIVE days (day) AS (SELECT ?1 UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < ?2)
			SELECT r.placement_id AS id, r.day, r.requests AS loads FROM json_each(?3) p CROSS JOIN days d CROSS JOIN requests r ON r.day = d.day AND r.placement_id = p.value WHERE r.requests > 0 ORDER BY r.day DESC`,
		)
		.bind(addDays(latest, -LOOKS_BACK), addDays(latest, 1), JSON.stringify(ids))
		.all<Loaded & { id: number }>();
	return Map.groupBy(results, (one) => one.id);
}

/**
 * What is wrong now, by a key that stays the same while it is.
 *
 * @param before What was wrong at the last look. A silence lasts until a page asks again, however long that takes.
 */
async function problems(
	db: D1Database,
	all: Records,
	pulse: Pulse,
	sight: Map<number, Unseen>,
	before: Set<string>,
	now: number,
): Promise<{ found: Map<string, Alert>; live: Set<string> }> {
	const found = new Map<string, Alert>();
	const live = new Set<string>();
	const latest = new Date(now * 1000).toISOString().slice(0, 10);
	// Two days back in UTC holds all of yesterday in every time zone.
	const { results } = await db
		.prepare("SELECT placement_id, MAX(day) AS day FROM requests WHERE day >= ? AND requests > 0 GROUP BY placement_id")
		.bind(addDays(latest, -2))
		.all<{ placement_id: number; day: string }>();
	const loads = await loadedOn(db, all, latest);
	const asked = new Map(results.map((one) => [one.placement_id, one.day]));
	const sponsor = (order: Order | undefined) => all.sponsors.find((one) => one.id === order?.sponsor_id)?.name ?? "A sponsor";

	// A placement or a site that is off isn't asked for, on purpose.
	const silent = new Set<number>();
	for (const site of all.sites.filter((one) => one.enabled)) {
		const enabled = all.placements.filter((one) => one.site_id === site.id && one.enabled);
		// An email is sent now and then, so a night or a week without a load is no silence, and a send is no rush.
		for (const one of enabled.filter((each) => channelOf(each) === "email")) {
			const quiet = hushed(loads.get(one.id) ?? [], dayIn(now, site.time_zone));
			if (quiet) found.set(`hush:${one.id}`, hush(one, site, quiet));
			live.add(`hush:${one.id}`);
		}
		const its = enabled.filter((one) => channelOf(one) === "web");
		const ids = its.map((one) => one.id);
		const whole = `site:${site.id}`;
		const still = (key: string, some: number[]) => !pulse.asked(some) && (before.has(key) || pulse.quiet(some) > 0);
		if (still(whole, ids)) {
			for (const id of ids) silent.add(id);
			found.set(whole, {
				subject: `${site.name} stopped asking for ads`,
				text: `None of its pages has asked for an ad in ${pulse.quiet(ids)} hours, and at this time of day they always do. The script may be gone from the website, or the website may be down. The Overview checks a page for you.\n\nYou get one more email when pages ask again.`,
			});
			continue;
		}
		live.add(whole);
		for (const one of its) {
			const unseen = sight.get(one.id);
			if (unseen) found.set(`seen:${one.id}`, hardlySeen(one, site, unseen));
			live.add(`seen:${one.id}`);
			const rush = `rush:${one.id}`;
			const much = before.has(rush) ? pulse.rushing(one.id) : pulse.rush(one.id);
			if (much) found.set(rush, much === true ? { subject: "", text: "" } : rushed(one, site, much, now));
			const key = `placement:${one.id}`;
			if (pulse.asked([one.id])) live.add(key);
			if (!still(key, [one.id])) continue;
			silent.add(one.id);
			found.set(key, {
				subject: `No page asks for ads in ${one.name} on ${site.name}`,
				text: `No page has asked for one there in ${pulse.quiet([one.id])} hours, and at this time of day they always do. Other parts of the website still ask, so its slot, or the element it goes next to, may be gone. The Overview checks a page for you.\n\nYou get one more email when pages ask again.`,
			});
		}
	}

	for (const flight of all.flights) {
		const { state, problems: why } = standing(flight, all, now);
		const placement = all.placements.find((one) => one.id === flight.placement_id);
		const site = all.sites.find((one) => one.id === placement?.site_id);
		const order = all.orders.find((one) => one.id === flight.order_id);
		if (!placement || !site || !order) continue;
		const today = dayIn(now, site.time_zone);
		const starts = flight.starts > order.starts ? flight.starts : order.starts;
		const where = `${placement.name} on ${site.name}`;
		if (RUNNING.includes(state)) live.add(`flight:${flight.id}`);
		for (const { creative: id } of adsOf(flight)) {
			const ad = all.creatives.find((one) => one.id === id);
			if (isUp(state)) live.add(`gone:${id}`);
			if (ad && isTold(ad, state, site)) live.add(`dead:${id}`);
		}
		for (const { creative: id } of adsOf(flight)) {
			const ad = all.creatives.find((one) => one.id === id);
			if (!ad) continue;
			const [dead] = deadIn(ad);
			if (dead && isTold(ad, state, site)) {
				const stopped = isStopped(ad, site);
				found.set(`dead:${ad.id}`, {
					subject: `${sponsor(order)}’s ad leads to a dead page`,
					text: `${dead.says} It was so on every try for a day.\n\nThe link is ${dead.name === "Link" ? "the one" : "one of the cards"} of creative #${ad.id}, which is booked in ${where}. ${
						stopped
							? "The ad is paused there, and its order isn’t. It shows again when the page answers or its link is changed, or as soon as you say on the creative’s screen that the link works."
							: "Nothing was paused. Ask the sponsor for another link, or say on the creative’s screen that it works. In the site’s settings you can have such ads paused."
					} You get one more email when this is over.`,
				});
			}
			if (!isUp(state) || goneNotes(ad).length === 0) continue;
			found.set(`gone:${ad.id}`, {
				subject: `Something of ${sponsor(order)}’s ad is gone`,
				text: `${goneNotes(ad).join(" ")}\n\nIt is creative #${ad.id}, and it runs in ${where}. Nothing was paused. You get one more email when nothing is missing.`,
			});
		}
		// An ad that is paused for its link has an email of its own.
		const resting = state === "Not running" && adsOf(flight).every((ad) => all.creatives.some((one) => one.id === ad.creative && isStopped(one, site)));
		if (starts <= today && !resting && ["Not running", "Site off", "Placement off"].includes(state)) {
			const reason = state === "Site off" ? "The site is turned off." : state === "Placement off" ? "The placement is turned off." : why.join(" ");
			found.set(`flight:${flight.id}`, {
				subject: `${sponsor(order)}’s ad isn’t running`,
				text: `It should be showing in ${where}. ${reason}\n\nIt is flight #${flight.id}, of order #${order.id}. You get one more email when it runs again.`,
			});
		}
		if (channelOf(placement) === "email") {
			const key = `unloaded:${flight.id}`;
			const loaded = (loads.get(placement.id) ?? []).some(({ day }) => day >= starts);
			if (loaded) live.add(key);
			const ends = [flight.ends, order.ends].filter(Boolean).sort()[0];
			// While days are left, an email may still go out.
			if (!loaded && state === "Live" && starts < today && ends && ends <= addDays(today, 1))
				found.set(key, {
					subject: `${sponsor(order)}’s ad wasn’t in any email yet`,
					text: `It is booked in ${where} from ${written(starts)} to ${written(ends)}, and nothing has loaded a picture there on those days. Maybe nothing was sent, or the picture’s tag isn’t in the email.\n\nIt is flight #${flight.id}, of order #${order.id}. If the email goes out later, give the flight more days.`,
				});
			continue;
		}
		if (silent.has(placement.id)) continue;
		const quiet = `placement:${placement.id}`;
		const last = asked.get(placement.id) ?? "";
		if (last >= addDays(today, -1)) live.add(quiet);
		else if (state === "Live" && starts < addDays(today, -1))
			found.set(quiet, {
				subject: `No page asks for ads in ${where}`,
				text: `An ad is booked there, but no page has asked for one since ${last === "" ? "two days ago or longer" : last}. The script or the element it goes next to may be gone from the website. The Overview checks a page for you.\n\nYou get one more email when pages ask again.`,
			});
	}
	for (const order of all.orders) {
		if (order.status !== "authorized" || order.kind === "house" || renewed(order, all.orders)) continue;
		const site = siteOf(order, all);
		if (!site) continue;
		const today = dayIn(now, site.time_zone);
		const until = all.flights.some((one) => one.order_id === order.id) ? renewsUntil(order) : "";
		if (until !== "" && today > until)
			found.set(`kept:${order.id}:${order.ends}`, {
				subject: `${sponsor(order)}’s time to renew first is over`,
				text: `The days after order #${order.id} on ${sayOn(order, all)} were kept for them until ${until}, and they didn’t renew. Others can have those days now. It ends on ${order.ends}, and you can still renew it on its screen under Orders if the days are free.`,
			});
		if (!endsSoon(order, today)) continue;
		found.set(`ending:${order.id}:${order.ends}`, {
			subject: `${sponsor(order)}’s order ends on ${order.ends}`,
			text: `Order #${order.id} on ${sayOn(order, all)} ends on ${order.ends}. If they want to go on, its screen under Orders renews it in one step.${until !== "" && canRenew(order, today) ? ` Ask them now: the days after it are kept for them until ${until}. Then others can have them, and you get one more email.` : ""}`,
		});
	}
	return { found, live };
}

/** How long after it passed the last day for an ad is still looked at, in days. */
const LATE = 60;

/** The orders whose ad was needed by a day that is over, and still lacks something. */
async function lateAds(db: D1Database, now: number): Promise<Map<string, Alert>> {
	const found = new Map<string, Alert>();
	const latest = new Date(now * 1000).toISOString().slice(0, 10);
	const { results } = await db
		.prepare("SELECT id FROM orders WHERE ad_due <> '' AND ad_due <= ?1 AND ad_due >= ?2 AND status IN ('draft', 'authorized', 'paused')")
		.bind(latest, addDays(latest, -LATE))
		.all<{ id: number }>();
	if (results.length === 0) return found;
	const all = await load(db, { now, whole: { orders: results.map((one) => one.id) } });
	const orders = all.orders.filter((one) => results.some((each) => each.id === one.id));
	const answers = await answersFor(db, [...new Set(orders.flatMap((order) => adsIn(order, all).map((ad) => ad.id)))]);
	for (const order of orders) {
		const today = dayIn(now, siteOf(order, all)?.time_zone ?? "UTC");
		const needs = needsOf(order, all, answers, today);
		if (!missed(order, needs, today)) continue;
		const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id)?.name ?? "A sponsor";
		found.set(`ad:${order.id}:${order.ad_due}`, {
			subject: `${sponsor}’s ad was needed by ${written(order.ad_due)}`,
			text: `Something is still missing for order #${order.id}:\n${lacking(needs)
				.map((one) => `- ${one.name}. ${one.says}`)
				.join(
					"\n",
				)}\n\nNothing was cancelled, and a missing yes never stops an ad. Its screen under Orders has the whole list, and you can give them another day there.`,
		});
	}
	return found;
}

/** Whether a flight shows, or will by itself: then something wrong with its ad is worth an email. */
const isUp = (state: string): boolean => RUNNING.includes(state) || state === "Scheduled";

/** The same for a dead link, which can be why the flight doesn't show. */
const isTold = (ad: Creative, state: string, site: Site): boolean => isUp(state) || (state === "Not running" && isStopped(ad, site));

/** What the second email says, by what the first was about. */
const OVER: Record<string, string> = {
	flight: "This is over. The ad can show again.",
	dead: "The page answers again, or the ad has another link, or someone said that its link works.",
	seen: "Its ads are seen about as often as before.",
	hush: "Its picture is loaded in emails again.",
	unloaded: "Its picture was loaded in an email.",
	gone: "Nothing of the ad is missing any more.",
};

/** Look at everything once, and add an alert for what is new and for what was put right. */
export async function watch(db: D1Database, now: number): Promise<void> {
	await ready(db);
	// The first day that isn't over somewhere.
	const all = await running(db, addDays(new Date(now * 1000).toISOString().slice(0, 10), -1));
	const pulse = await takePulse(db, now);
	const sight = await takeSight(db, now);
	const { results: before } = await db.prepare("SELECT key, subject FROM watched").all<{ key: string; subject: string }>();
	const { found, live } = await problems(db, all, pulse, sight, new Set(before.map((one) => one.key)), now);
	for (const [key, alert] of await lateAds(db, now)) found.set(key, alert);
	const steps = [
		// One that is there already changes nothing, so it adds no email.
		...[...found]
			.filter(([key]) => !before.some((one) => one.key === key))
			.flatMap(([key, alert]) => [
				db.prepare("INSERT INTO watched (key, subject) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(key, alert.subject),
				alerting(db, alert, now),
			]),
		...before
			.filter(({ key }) => !found.has(key))
			.flatMap(({ key, subject }) => [
				db.prepare("DELETE FROM watched WHERE key = ?").bind(key),
				// One that was paused, ended or cancelled since wasn't put right.
				...(live.has(key)
					? [
							alerting(
								db,
								{
									subject: `Fixed: ${subject}`,
									text: OVER[key.split(":")[0]] ?? "This is over. Pages ask for ads again.",
								},
								now,
							),
						]
					: []),
			]),
	];
	if (steps.length > 0) await db.batch(steps);
}

/** Look whether days someone waits for came free, on each site with a waiting list. It asks for them as the page for sponsors does. */
export async function watchWaiting(db: D1Database, now: number): Promise<void> {
	for (const key of await sitesWaiting(db, now)) {
		const shop = await shopOf(db, key, now);
		if (shop) await lookAgain(db, shop, now);
	}
}
