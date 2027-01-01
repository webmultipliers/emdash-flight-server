/** What an AI app reads besides the records themselves: what the screens say about them, and the tools that only look. */

import { z } from "zod";
import { activity, namedIn, readLooking } from "../activity.ts";
import { papersOf, standsAt } from "../agreements.ts";
import { answersFor } from "../approvals.ts";
import { audit, AUDIT_NOTE, type Audited, sayDue, sayGot, sayReasons, saySold, sayVerdict, sayWhy } from "../audit.ts";
import { held, taken, within } from "../availability.ts";
import { payments } from "../billing.ts";
import { check, tagsOf } from "../check.ts";
import { deals } from "../deals.ts";
import { failing, sayFailed } from "../failed.ts";
import { deadIn, notesOn } from "../found.ts";
import { JOBS, stuck } from "../jobs.ts";
import { onlyOrder, search } from "../load.ts";
import { arrived, NOT_YET, SERVICES, tagOf, uncoded } from "../mail.ts";
import { needsOf } from "../needs.ts";
import { tableOf } from "../notes.ts";
import { fromUnits, priceIn } from "../orders.ts";
import { parts } from "../pages.ts";
import { isEmail, isMarked } from "../positions.ts";
import { quote, isRising, sayQuote, works } from "../pricing.ts";
import { type Proposal, proposalAddress, proposalsFrom, proposalsOn, stateOf } from "../proposals.ts";
import { type MailDid, mailDid, sayMail } from "../report.ts";
import { REPORTED_DAYS, reported, sayReported } from "../reports.ts";
import { daysOf, leftOf, packageProblems, pagesOf, rivalsOf } from "../requests.ts";
import { nameKey } from "../same.ts";
import { calling } from "../screens/activity.ts";
import { finding } from "../screens/find.ts";
import { picturesOf } from "../shelf.ts";
import { showcaseAddress, showcaseOf, shownFor } from "../showcase.ts";
import { homeOf, isAnEmail, onSites, sellerOf, type Site } from "../sites.ts";
import { VISITED_DAYS, type Visits, visitsOf } from "../visits.ts";
import { offerFrame, scriptTag, slotTag } from "../snippet.ts";
import { weakSpots } from "../spots.ts";
import { isWide, sayWide } from "../reach.ts";
import { type Creative, homeFor, type Order, Problem, type Records, readCode, requestsOf, type Table } from "../store.ts";
import { addDays, isDay } from "../time.ts";
import { todayIn } from "../today.ts";
import { NEW, trial, TRIED } from "../trial.ts";
import { MODE, newsOf, VERSION, versionsRun } from "../updates.ts";
import { METER_NAMES, PLANS, sharesOf, usage } from "../usage.ts";
import { asked, day, type Desk, id, load, some, spans, type Tool, tool, UNTRUSTED } from "./shared.ts";

const at = (seconds: number): string => new Date(seconds * 1000).toISOString();
const part = (share: number | null): string | null => (share === null ? null : `${Math.round(share * 1000) / 10}%`);

/** A package from a day on: its days, and its price with every step. */
async function priced(desk: Desk, which: number, starts: string, page: string, code = "") {
	const { now } = desk;
	const { packages } = await load(desk, { now });
	const one = packages.find((each) => each.id === which);
	if (!one) throw new Problem(`There is no package ${which}.`);
	if (!isDay(starts)) throw new Problem("Write the first day as YYYY-MM-DD.");
	const all = await load(desk, { now, booked: one.placements.split(",").map(Number).filter(Boolean) });
	const today = todayIn(all, now).site(one.site_id);
	const its = code === "" ? undefined : all.codes.find((each) => each.code === readCode(code));
	if (code !== "" && !(its && works(its, one, today))) throw new Problem("That code doesn’t work for this package today.");
	const left = isRising(one) ? leftOf(one, pagesOf(one, page), starts, all.placements, held(all, today)) : [];
	const days = daysOf(one, starts);
	return { one, days, today, placements: all.placements, sites: all.sites, said: quote(one, days, today, its, left) };
}

/** What a package brings to a booking, as booking a request for it would. */
export async function soldAs(desk: Desk, which: number, starts: string, page: string) {
	const { one, days, said } = await priced(desk, which, starts, page);
	if (one.choose && !one.pages.split(",").includes(page)) throw new Problem(`This package is for one page the sponsor picks. Give it in page: ${one.pages}.`);
	return {
		values: {
			...{ name: one.name, starts, ends: days.at(-1) ?? starts, currency: one.currency, voice: one.voice, whole: one.whole === 1, share: 1 },
			...{ prepaid: one.prepaid === 1, renew_days: one.renew_days, amount: said ? fromUnits(said.total, said.currency) : "" },
			...{ network: one.network !== "", placements: one.placements.split(",").map(Number).filter(Boolean), pages: pagesOf(one, page).filter(Boolean) },
		},
		post: one.post ? { kind: one.post, site_id: one.site_id, name: "", day: starts, link: "" } : undefined,
		site: one.site_id,
		prices: said?.shares,
		steps: said ? [priceIn(said.total, said.currency), ...sayQuote(said)] : ["This package has no price of its own, so the order has none yet."],
	};
}

/** A proposal as the operator sees it, with the link to send. */
export const proposed = (one: Proposal, server: string, today: string) => ({
	...{
		id: one.id,
		sponsor: one.sponsor,
		price: one.price,
		holds_until: one.ends,
		made: at(one.at),
		state: stateOf(one, today),
		accepted: one.accepted ? at(one.accepted) : undefined,
	},
	package_id: one.package_id || undefined,
	order_id: one.order_id || undefined,
	private_link: one.key ? proposalAddress(server, one.key) : undefined,
});

/** How an order's insertion order stands. */
export async function agreement(db: D1Database, order: Order, all: Records) {
	const papers = await papersOf(db, order.id);
	const { ask, accepted } = papers;
	const [last] = accepted;
	const stands = {
		none: "The sponsor wasn’t asked to accept one.",
		waiting: "It waits for the sponsor.",
		accepted: "Accepted.",
		changed: "Accepted, but the order changed since. Ask again.",
	};
	return {
		stands: stands[standsAt(papers, order, all)],
		asked: ask ? { on: at(ask.at), publisher: ask.publisher, sponsor: ask.sponsor } : undefined,
		accepted: last ? { on: at(last.at), signed_by: last.name || "Their name was removed", says: JSON.parse(last.words), sha256: last.hash } : undefined,
	};
}

/** A booking day by day: what it was sold, what it got, and what was in the way. */
const byDay = (audits: Audited[]) =>
	audits.length === 0
		? undefined
		: {
				note: AUDIT_NOTE,
				bookings: audits.map((one) => ({
					...{ flight_id: one.flight, placement_id: one.placement, sold: saySold(one), should_have: sayDue(one), got: sayGot(one) },
					...{ result: sayVerdict(one), why: sayReasons(one) },
					days: one.days.map((each) => ({
						...{ day: each.day, asked: each.asked, served: each.served, should_have: part(each.due), got: part(each.got) },
						why: some(each.why.map((why) => sayWhy(why))),
					})),
				})),
			};

const emailed = async (db: D1Database, of: "order" | "flight" | "placement", which: number): Promise<string | undefined> =>
	sayMail((await mailDid(db, of, which).first<MailDid>()) ?? undefined) || undefined;

/** What to paste for one placement: a slot, or the tags for an email. */
export function codeFor(one: Records["placements"][number], site: Site | undefined, server: string, sent = site) {
	if (!isEmail(one.position))
		return isMarked(one)
			? { slot: slotTag(one) }
			: { slot: undefined, finds_its_own_spot: "Nothing to paste: the script finds its place by the placement’s own settings." };
	return {
		email_tags: Object.fromEntries(
			SERVICES.map(({ name, email: code, reader, says }) => [name, { says, code: tagOf(homeOf(site, server), sent?.key ?? "", one, code, reader) }]),
		),
		not_possible: NOT_YET,
	};
}

/** What to paste for each placement of an email, and whether its picture was loaded since. */
export async function setupOf(db: D1Database, email: Site, all: Records, server: string, now: number) {
	const came = await arrived(db, { email: email.id }, now);
	return all.placements
		.filter((one) => one.site_id === email.id)
		.map((one) => {
			const its = came.find((each) => each.placement === one.id);
			return {
				...{ placement_id: one.id, name: one.name, first_loaded: its?.first || "Not yet. Send a test and open it with its pictures on." },
				wrong_with_its_code: (its && uncoded(its)) || undefined,
				...codeFor(one, sellerOf(email, all.sites), server, email),
			};
		});
}

/** What goes on a website, and the addresses it has here. */
export const addressesOf = (site: Site, server: string) => {
	const home = `${homeOf(site, server)}/${site.key}`;
	return {
		script: scriptTag(site, server),
		pages: {
			for_sponsors: site.selling ? `${home}/sponsor` : "Off. The site’s field selling turns it on, once it has a package.",
			for_readers: site.listing ? `${home}/sponsors` : "Off. The site’s field listing turns it on.",
			for_sponsors_inside_a_page: site.selling && site.domains.length > 0 ? offerFrame(site, server) : undefined,
			media_kit: site.selling ? `${homeOf(site, server)}/media-kit?site=${site.key}` : undefined,
		},
	};
};

/** What came of a site's pages for sponsors, for a program. */
const sayVisits = ({ kit, offer, begun, sent }: Visits) => ({
	days: VISITED_DAYS,
	media_kit_opened: kit,
	page_opened: offer,
	forms_begun: begun,
	requests: sent,
});

/** What the screen of one record says besides its fields. Whole is whether all of it is on the sites of whoever asks. */
export async function besides({ db, server, now, actor }: Desk, table: Table, which: number, all: Records, whole: boolean) {
	const days = todayIn(all, now);
	if (table === "orders") {
		const order = all.orders.find((one) => one.id === which) as Order;
		const today = days.order(which);
		const answers = await answersFor(
			db,
			all.creatives.map((one) => one.id),
		);
		const needs = needsOf(order, all, answers, today).map(({ what, name, done, says, theirs }) => ({
			what,
			name,
			done,
			says,
			next_step: theirs ? "the sponsor’s" : "yours",
		}));
		const audits = (await audit(db, { order: which }, now, actor.sites)).all;
		const shown = whole ? await showcaseOf(db, which) : null;
		const home = homeFor(order, all, server);
		const could = whole ? await shownFor(db, which, now, { all: onlyOrder(all, which), audited: audits }) : undefined;
		return {
			still_needs: some(needs),
			by_day: byDay(audits),
			in_emails: await emailed(db, "order", which),
			...(whole && {
				agreement: await agreement(db, order, all),
				proposals: some((await proposalsFrom(db, "orders", which)).map((one) => proposed(one, home, today))),
				public_results: shown
					? { state: shown.at > 0 ? "Public" : "It waits for the sponsor’s yes.", address: shown.at > 0 ? showcaseAddress(home, shown) : undefined }
					: could && "why" in could
						? { state: could.why }
						: { state: "The sponsor can be asked for a public page of the results." },
				payments: some(
					(await payments(db, which)).map((one) => ({
						...{ id: one.id, day: one.day, amount: `${fromUnits(one.amount, order.currency)} ${order.currency}`, receipt: one.reference || undefined },
						from: one.source ? "Stripe" : "typed by hand",
						for_a_change_not_made: one.apart === 1 || undefined,
						disputed: one.disputed || undefined,
					})),
				),
			}),
		};
	}
	if (table === "flights") {
		const today = days.placement(all.flights.find((one) => one.id === which)?.placement_id ?? 0);
		const reports = await reported(db, addDays(today, -REPORTED_DAYS), { flight: which });
		return {
			by_day: byDay((await audit(db, { flight: which }, now, actor.sites)).all),
			in_emails: await emailed(db, "flight", which),
			readers_reported: reports.length > 0 ? `${sayReported(reports)}, in the last ${REPORTED_DAYS} days` : undefined,
		};
	}
	if (table === "placements") {
		const one = all.placements.find((each) => each.id === which) as Records["placements"][number];
		const site = all.sites.find((each) => each.id === one.site_id);
		return { to_paste: codeFor(one, sellerOf(site, all.sites), server, site), in_emails: await emailed(db, "placement", which) };
	}
	if (table === "sites") {
		const site = all.sites.find((one) => one.id === which) as Site;
		return { to_paste: addressesOf(site, server), ...(site.selling && { came_of_its_pages: sayVisits(await visitsOf(db, which, now)) }) };
	}
	if (table === "emails") {
		const email = all.sites.find((one) => one.id === which) as Site;
		return {
			placements: await setupOf(db, email, all, server, now),
			...(email.selling && email.sold_with === 0 && { came_of_its_pages: sayVisits(await visitsOf(db, which, now)) }),
		};
	}
	if (table === "packages") {
		const one = all.packages.find((each) => each.id === which) as Records["packages"][number];
		const site = all.sites.find((each) => each.id === one.site_id);
		const today = days.site(one.site_id);
		return {
			proposals: some((await proposalsFrom(db, "packages", which)).map((each) => proposed(each, homeOf(site, server), today))),
		};
	}
	if (table === "sponsors") {
		const sponsor = all.sponsors.find((one) => one.id === which) as Records["sponsors"][number];
		const requests = (await requestsOf(db, sponsor)).filter((one) => !actor.sites || actor.sites.includes(one.site_id));
		return {
			requests: some(requests.map(asked)),
			...(whole && {
				their_pictures: some(
					(await picturesOf(db, which)).map((one) => ({ picture_id: one.id, name: one.name, size: `${one.img_width}x${one.img_height}`, added: at(one.at) })),
				),
			}),
		};
	}
	return {};
}

/** What could be better about an ad, as the screen says to whoever approves it. */
export function advice(ad: Creative, html: string | null, all: Records) {
	const sizes = all.flights
		.filter((one) => one.creative_id === ad.id)
		.flatMap((one) => all.placements.find((each) => each.id === one.placement_id)?.sizes.split(/[\s,]+/) ?? [])
		.filter(Boolean);
	const { spots, unsure } = weakSpots(ad, html, sizes);
	return {
		could_be_better: some(spots),
		not_checked: some(unsure),
		found_by_the_daily_look: some(notesOn(ad)),
		dead_links: some(deadIn(ad)),
	};
}

/** One request with what its screen says beside it. */
export async function oneRequest(desk: Desk, which: number) {
	const { now } = desk;
	const all = await load(desk, { now, whole: { requests: [which] }, current: true });
	const one = all.requests.find((each) => each.id === which);
	if (!one) throw new Problem(`There is no request ${which}.`);
	const today = todayIn(all, now);
	const known = all.sponsors.find((each) => nameKey(each.name) === nameKey(one.sponsored));
	const spots = one.status === "booked" ? [] : parts(one.placements).map(Number);
	return {
		note: UNTRUSTED,
		request: { ...asked(one), agreed: one.agreed ? JSON.parse(one.agreed) : undefined },
		same_name_as_sponsor: known?.id,
		in_the_way: some(
			spots.flatMap((placement) => {
				const spot = { sponsor: known?.id ?? one.sent_by, placement, tier: "paid", voice: one.voice, pages: parts(one.pages), except: [], devices: [] };
				const here = today.placement(placement);
				const days = within(taken(spot, held(all, here)), { starts: one.starts > here ? one.starts : here, ends: one.placed_until || one.ends });
				return days.length > 0 ? [{ placement_id: placement, site: siteNamed(all, placement), days: spans(days, all) }] : [];
			}),
		),
		other_offers: some(rivalsOf(one, all.requests).map(({ offer, meets }) => ({ ...asked(offer), wants_the_same_days: meets }))),
	};
}

/** The site a placement is on, where there are several. */
const siteNamed = ({ sites, placements }: Records, which: number): string | undefined =>
	sites.length > 1 ? sites.find((one) => one.id === placements.find((each) => each.id === which)?.site_id)?.name : undefined;

const oneSite = (sites: Site[], which: number): Site => {
	const site = sites.find((one) => one.id === which);
	if (!site) throw new Problem(`There is no site ${which}.`);
	return site;
};

export const reading: Record<string, Tool> = {
	quote: tool({
		description:
			"What a package costs from a day on, rule by rule, as a sponsor would read it on the site's page: early booking, seasons, days with little left, and a discount code. Nothing is kept.",
		input: z.object({
			package_id: id,
			starts: day,
			page: z.string().default("").describe("Where the package lets a sponsor pick one page: its key, such as /blog/*"),
			code: z.string().default("").describe("A discount code to try"),
		}),
		destructive: false,
		async run(desk, { package_id: which, starts, page, code }) {
			const { one, said, days, today, placements, sites } = await priced(desk, which, starts, page, code);
			return {
				note: UNTRUSTED,
				...{ package: one.name, starts, ends: days.at(-1) ?? starts },
				where: isWide(one, placements) ? sayWide(one, placements, sites) : undefined,
				...(said
					? { price: priceIn(said.total, said.currency), steps: sayQuote(said) }
					: { price: "This package has no price of its own. It is agreed with each sponsor." }),
				problems: some(packageProblems(one, placements, today, sites)),
			};
		},
	}),
	find: tool({
		description:
			"Find any record by a few words or its number: sponsors, orders, flights, creatives, requests, prospects, packages, placements, sites, emails and codes, a few of each. Use it when the kind isn't known.",
		input: z.object({ words: z.string().min(1).max(200) }),
		destructive: false,
		async run(desk, { words }) {
			const { db, now, actor } = desk;
			const ids = await search(db, words, actor.sites);
			const all = await load(desk, { now, ids });
			return {
				note: UNTRUSTED,
				found: finding(all, ids).map(({ label, about, place }) => ({ kind: place.view, id: place.id, name: label, about })),
			};
		},
	}),
	deals: tool({
		description:
			"Where each deal stands, from prospect to renewal, and what waits for the operator: the ones that wait first, then the other open ones. With proposals, also the newest proposals, without their links: get the package or order for those.",
		input: z.object({
			closed: z.boolean().default(false).describe("The ones that are over too"),
			proposals: z.boolean().default(false),
		}),
		destructive: false,
		async run(desk, { closed, proposals }) {
			const { db, now, server, actor } = desk;
			const all = await load(desk, { now, current: true });
			const today = todayIn(all, now);
			const its = deals(all, today).filter((one) => closed || one.open);
			return {
				note: UNTRUSTED,
				total: its.length,
				deals: its.slice(0, 200).map(({ stage, waits, order, request, prospect }) => ({
					...{ stage, waits_for_you: waits || undefined },
					...(order && { order_id: order.id, sponsor: all.sponsors.find((one) => one.id === order.sponsor_id)?.name, starts: order.starts, ends: order.ends }),
					...(request && { request_id: request.id, sponsor: request.sponsored, starts: request.starts, ends: request.ends }),
					...(prospect && { prospect_id: prospect.id, sponsor: prospect.name }),
				})),
				proposals: proposals
					? (await proposalsOn(db, actor.sites)).map((one) => ({ ...proposed({ ...one, key: one.key === null ? null : "" }, server, today.site(one.site_id)) }))
					: undefined,
			};
		},
	}),
	server: tool({
		description:
			"How the server itself is: its version and newer ones, the versions it ran, how much of its Cloudflare plan it used by its own estimate, jobs that stopped working, and answers that failed in the last day.",
		input: z.object({}),
		destructive: false,
		async run({ db, now }) {
			const [used, stopped, failures, news, ran] = await Promise.all([usage(db, now), stuck(db, now), failing(db, now), newsOf(db), versionsRun(db)]);
			const plan = PLANS[used.plan ?? "free"];
			return {
				note: UNTRUSTED,
				version: VERSION,
				updates: { offer: "New versions wait for the operator.", automatic: "New versions install by themselves.", stay: "It stays on this version." }[MODE],
				newer: news.slice(0, 5).map(({ version, text }) => ({ version, changes: text })),
				ran: ran.slice(0, 10).map(({ version, at: since }) => ({ version, since: at(since) })),
				plan: {
					name: plan.name,
					said_by_the_operator: used.plan !== null,
					used_this: plan.each,
					limits: sharesOf(used).map((one) => ({
						...{ what: METER_NAMES[one.meter], used: one.used, has: one.has, percent: Math.round(one.percent * 10) / 10 },
						most_for: one.most ?? undefined,
					})),
				},
				stopped_jobs: stopped.map(({ name, worked, error }) => ({ job: name, means: JOBS[name], last_worked: at(worked), error: error || undefined })),
				failed_in_the_last_day: sayFailed(failures) || "nothing",
			};
		},
	}),
	activity: tool({
		description: "What was changed here, by whom and through what, the latest first. older is where the next page starts.",
		input: z.object({
			who: z.string().default("").describe("Only this person's or program's changes, as who names them"),
			kind: z.string().default("").describe("Only changes to this kind of record, such as orders"),
			before: z.number().int().min(0).default(0).describe("From older of the page before"),
		}),
		destructive: false,
		async run({ db, now, actor }, { who, kind, before }) {
			const { sites } = actor;
			const { lines, older } = await activity(db, readLooking({ who, kind, before: String(before) }), { sites, all: !sites });
			const name = calling(await namedIn(db, lines, now, sites));
			return {
				note: UNTRUSTED,
				changes: lines.map((one) => {
					const table = tableOf(one.record);
					return {
						...{ at: at(one.at), who: one.actor, through: one.via, about: one.record, id: one.record_id || undefined },
						...{ name: (table && name(table, one.record_id)) || undefined, what: one.what },
					};
				}),
				older: older || undefined,
			};
		},
	}),
	website_code: tool({
		description:
			"What to put on a website or in an email: the site's script, a slot for each placement that needs one, or for an email the tag for each email service, whether its pictures were loaded and what is wrong with its codes, and the public addresses it has here.",
		input: z.object({ site_id: id.describe("A site's, or an email's") }),
		destructive: false,
		async run(desk, { site_id: which }) {
			const all = await load(desk, { now: desk.now });
			const site = oneSite(all.sites, which);
			if (isAnEmail(site))
				return {
					note: `${UNTRUSTED} Paste one tag for each placement, of the service the email is sent with. Once is enough.`,
					pages: addressesOf(sellerOf(site, all.sites) as Site, desk.server).pages,
					placements: await setupOf(desk.db, site, all, desk.server, desk.now),
				};
			return {
				note: `${UNTRUSTED} The script goes once on every page that shows ads.`,
				...addressesOf(site, desk.server),
				placements: all.placements
					.filter((one) => one.site_id === which)
					.map((one) => ({ placement_id: one.id, name: one.name, ...codeFor(one, site, desk.server) })),
			};
		},
	}),
	check_page: tool({
		description:
			"Open one page of a site and say whether its script and slots are there and right, and which topics the page has for search engines, to put on the site's list. The server opens the page once. Nothing is counted. Without a page, it says whether the site's own address for sponsors leads to this server.",
		input: z.object({ site_id: id, page: z.string().default("").describe("Its full address, such as https://example.com/blog/a-post") }),
		destructive: false,
		async run(desk, { site_id: which, page }) {
			const all = await load(desk, { now: desk.now });
			const site = oneSite(all.sites, which);
			if (isAnEmail(site) && page !== "") throw new Problem(`${which} is an email, which has no page. website_code says whether its pictures were loaded.`);
			if (page === "") {
				if (!site.address) throw new Problem("Give a page. That site has no address of its own.");
				// It brings the media kit along, with a file only the build can read.
				const { sayAnswers } = await import("../own.ts");
				return { result: await sayAnswers(desk.db, site.address) };
			}
			if (!onSites([site], page)) throw new Problem("Use the full address of a page on this site, such as https://example.com/page/.");
			const { page: opened, problems } = await check(
				page,
				site,
				all.placements.filter((one) => one.site_id === which),
				desk.server,
			);
			const tagged = await tagsOf(page, site);
			const listed = new Set(site.pages.map((one) => one.key));
			return {
				note: UNTRUSTED,
				page: opened,
				problems: problems.length > 0 ? problems : "None. The script and its slots are there.",
				topics: tagged.problem ?? tagged.topics.map(({ key, name }) => ({ key, name, on_the_list: listed.has(key) })),
			};
		},
	}),
	try_change: tool({
		description:
			"See how a day that is over would have been split with another booking, another share, or one booking less, by the same rules. Nothing is changed, and it says nothing about days to come.",
		input: z.object({
			placement_id: id,
			day: day.optional().describe("One of the last 30 days. Without it, yesterday"),
			flight_id: id.optional().describe("The booking to change. Without it, a new one is tried"),
			how: z
				.enum(Object.keys(TRIED) as [string, ...string[]])
				.default("voice")
				.describe("voice: sold a share. rest: splits what is left. off: not there at all"),
			voice: z.number().int().min(1).max(100).optional().describe("With how voice: the share in percent"),
		}),
		destructive: false,
		async run(desk, { placement_id: placement, flight_id: flight, day: when, how, voice }) {
			const { db, now } = desk;
			const all = await load(desk, { now, current: true });
			if (!all.placements.some((one) => one.id === placement)) throw new Problem(`There is no placement ${placement}.`);
			const given = {
				placement: String(placement),
				how,
				...(when && { day: when }),
				...(flight && { flight: String(flight) }),
				...(voice && { voice: String(voice) }),
			};
			const its = await trial(db, all, given, now);
			if (!its) throw new Problem("There is no placement yet.");
			if (when && its.day !== when) throw new Problem(`Try a day from ${its.days.at(-1)} to ${its.days[0]}.`);
			if (flight && its.flight !== flight) throw new Problem(`Flight ${flight} wasn’t booked there on ${its.day}.`);
			return {
				note: `${UNTRUSTED} Parts are of the times the placement was asked for an ad. The sponsors' names are for the operator only.`,
				...{ day: its.day, asked: its.asked, tried: TRIED[its.how], voice: its.how === "voice" ? its.voice : undefined },
				bookings: its.parts.map((one) => ({
					...{
						flight_id: one.flight === NEW ? "the one that is tried" : one.flight,
						sponsor: one.sponsor,
						sold: one.sold === null ? "splits the rest" : `${one.sold}%`,
					},
					...{ by_the_rules: part(one.was), would_have: part(one.would), really_got: part(one.got), at_most: one.aimed || undefined },
				})),
				left_for_others: its.left ? { was: part(its.left.was), would_be: part(its.left.would) } : undefined,
				can_be_changed: its.choices.map((one) => ({ flight_id: one.flight, sponsor: one.sponsor })),
			};
		},
	}),
};
