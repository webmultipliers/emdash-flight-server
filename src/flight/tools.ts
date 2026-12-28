/**
 * Flight's tools for any AI app that speaks MCP. EmDash's MCP server offers
 * them once an administrator turns them on. They read and save through the
 * same functions as the screens, so the same checks hold, and every change is
 * logged as made through MCP.
 *
 * EmDash keeps an administrator's consent by each tool's name, words, input
 * and danger. A change to any of those turns the tools off until they are
 * approved again.
 */

import { z } from "zod";
import { FOREVER, held, shares, taken, stock, within } from "./availability.ts";
import { MOST_TURNS } from "./ads.ts";
import { audit, AUDIT_NOTE, sayDue, sayGot, sayReasons, saySold, sayVerdict } from "./audit.ts";
import { channelOf } from "./channels.ts";
import { CLICKS_NOTE } from "./clicks.ts";
import { LIMITS } from "./creative.ts";
import { answerAmendment, readPrice, sayAmendment, sayPrice, waitingOn } from "./amend.ts";
import { answerChange, answersOn } from "./approvals.ts";
import { deals } from "./deals.ts";
import { inspect, inspectMail } from "./inspect.ts";
import { sendLetter, skipLetter } from "./letters.ts";
import { earned, MONTHS } from "./earned.ts";
import { billable, billedSoFar, invoiceAddress, invoicesOf, setInvoice, writeInvoice, writeNote } from "./invoices.ts";
import { LETTERS } from "./sending.ts";
import { coded, codeOf } from "./html.ts";
import { films, images, sized } from "./library.ts";
import { closeStale } from "./pay.ts";
import { recordPayment, renew, renewsOn } from "./billing.ts";
import { balances, creditsOf, endCredit, giveCredit, returnCredit, shortfall, useCredit } from "./credits.ts";
import { linksOf, setLink, withoutLinks } from "./links.ts";
import { fromUnits, KINDS } from "./orders.ts";
import { DEVICES, SOURCES } from "./pages.ts";
import { FRAGMENT, PREVIEW_DAYS, previewToken } from "./preview.ts";
import { actsIn, tellActs } from "./acts.ts";
import { figuresOf } from "./figures.ts";
import { outcomes, setTeller } from "./outcomes.ts";
import { type AdDid, adsDid, csv, fromHosts, leftOut, MAIL_NOTE, money, inView, readAsked, report, splitOf } from "./report.ts";
import { bookRequest, declineRequest, declineSeveral, deleteRequest, packageOpenings, pagesOf } from "./requests.ts";
import { POSTS } from "./pricing.ts";
import { isWide, sayWide } from "./reach.ts";
import { onSites, websOf } from "./sites.ts";
import { onPage, type Want, wantOf } from "./load.ts";
import {
	type Values,
	book,
	days,
	type Extra,
	ORDER,
	isUsed,
	wouldSave,
	type Creative,
	history,
	Problem,
	type Records,
	remove,
	save,
	setPaused,
	setPreview,
	setArchived,
	homeFor,
	viewsOf,
} from "./store.ts";
import { reaches } from "./staff.ts";
import { talkOn } from "./talk.ts";
import { addDays, dayIn, isDay } from "./time.ts";
import { partsOn, sayPart } from "./traffic.ts";
import { todayIn } from "./today.ts";
import { toOffer } from "./waiting.ts";
import { sayWorn, wornOf } from "./worn.ts";
import {
	type Desk,
	load,
	FIELD_LIST,
	FIELDS,
	UNTRUSTED,
	asked as tellRequest,
	asTyped,
	told,
	spans,
	ownNumbers,
	came,
	shared,
	said,
	flightsOf,
	linkOfMention,
	mentionsOf,
	latelyOf,
	suggestedFor,
	saved,
	some,
	type Tool,
	tool,
	kind,
	id,
	day,
	MOST,
} from "./tools/shared.ts";
import { advice, besides, oneRequest, reading, soldAs } from "./tools/reading.ts";
import { ads } from "./tools/ads.ts";
import { money as prices } from "./tools/money.ts";
import { office } from "./tools/office.ts";
import { selling } from "./tools/selling.ts";

/** What the reasons of a test mean. */
const REASONS =
	"in: it can show, by its chance. page, words, except, device, country, place, language, source, data, hours, size: its rules. alone: another sponsor is on the page or in the email, and one of the two has all of it. rival: a competitor's ad is there. consent: it has another company's code, and the reader didn't let that company in. hidden: the reader asked their browser not to show this sponsor. full: sponsors with a share of voice have all of the traffic. house: sponsors have it, so what fills the rest waits. step: a step before it in the placement's order has it. unused: the placement doesn't show this when nothing is sold. smaller, shown: another flight goes first. goal, pace: it has served enough. Without a reason, its state says why it isn't considered.";

/** Who gets which picture in an email that is opened now. */
async function mailTest(db: D1Database, all: Records, placement: number, now: number) {
	const tested = await inspectMail(db, all, { placement }, now);
	const part = (one: number) => `${Math.round(one * 1000) / 10}%`;
	return {
		channel: "email",
		shows_nothing_because: tested?.shut,
		readers_who_get_nothing: part(tested?.nothing ?? 1),
		flights: tested?.flights.map(({ id, chance, reason, aside, state, ads }) => ({
			...{ readers: part(chance), reason, state: state || undefined },
			...(aside && { note: "Readers who got a competitor's ad in another placement of this email, or one that has the whole email, don't get this one." }),
			ads: ads.map((one) => ({ creative_id: one.creative, readers: part(one.part), click_opens: one.to })),
			flight: told("flights", id, all, now),
		})),
	};
}

const RECORDS: Record<string, Tool> = {
	overview: tool({
		description:
			"What the ad server is doing now: its websites, its emails, the placements of each, the flights that are live, and the ones that should run but don't, with the reason. Start here.",
		input: z.object({}),
		destructive: false,
		async run(desk) {
			const { now } = desk;
			const all = await load(desk, { now, current: true });
			const flights = flightsOf(all, now, () => true);
			const today = todayIn(all, now);
			return {
				note: UNTRUSTED,
				today: today.any,
				sites: websOf(all.sites).map(({ id, name, domains, enabled }) => ({ id, name, domains, enabled })),
				emails: some(all.emails.map(({ id, name, sold_with, enabled }) => ({ id, name, sold_with, enabled }))),
				placements: all.placements.map((one) => ({
					id: one.id,
					site_id: one.site_id,
					channel: channelOf(one),
					name: one.name,
					formats: one.formats,
					sizes: one.sizes,
					enabled: one.enabled === 1,
				})),
				live: flights.filter((one) => one.state === "Live").slice(0, MOST),
				requests_waiting: all.requests.filter((one) => one.status === "new").length,
				waiting_list_free: toOffer(all, today).length,
				deals_waiting: deals(all, today)
					.filter((one) => one.waits !== "" && one.order)
					.slice(0, MOST)
					.map(({ order, stage, waits }) => ({ order_id: order?.id, sponsor: all.sponsors.find((one) => one.id === order?.sponsor_id)?.name, stage, waits })),
				attention: flights.filter((one) => one.state === "Not running").slice(0, MOST),
			};
		},
	}),
	list: tool({
		description: `List the records of one kind, with their IDs and fields. For flights, also what each is doing now. The newest first for orders, flights and creatives. total says how many fit, views how many are in each, and each page has ${MOST}.`,
		input: z.object({
			kind,
			sponsor_id: id.optional().describe("Only this sponsor's orders, creatives, flights or mentions"),
			search: z.string().default("").describe("Words in its name, its sponsor's name or its link, or its ID"),
			tag: z.string().default("").describe("Only what has this tag: sponsors, creatives and orders, and flights and mentions by their order's"),
			archived: z.boolean().default(false).describe("The archived ones instead, for sponsors, creatives and orders"),
			site_id: id.optional().describe("Only what has to do with this site, or this email"),
			show: z.string().default("").describe("One of the views in the answer, such as live, coming, owed or attention"),
			sort: z.string().default("").describe("One of the sorts in the answer, with a minus before it for the most first, such as -served"),
			only: z.array(z.string()).default([]).describe("Just these fields of each, such as name, starts and ends. A long list is much shorter then"),
			page: z.number().int().min(1).default(1).describe(`From 1 on, ${MOST} on each`),
		}),
		destructive: false,
		async run(desk, { kind: table, sponsor_id: sponsor, site_id: site, only, ...asked }) {
			const { now } = desk;
			// Only the rules can say what a flight is doing.
			const among = table === "flights" ? viewsOf(await load(desk, { now, current: true }), now) : undefined;
			const all = await load(desk, {
				now,
				list: { table, sponsor, site, among, size: MOST, ...asked },
				beside: table === "flights",
				owed: table === "orders" && asked.show === "owed",
			});
			const { part } = all;
			if (asked.show !== "" && part?.show !== asked.show)
				throw new Problem(`These have the views ${Object.keys(part?.shows ?? {}).join(", ")}, not “${asked.show}”.`);
			if (asked.sort !== "" && part?.sort !== asked.sort)
				throw new Problem(
					part?.sorts.length ? `These can be sorted by ${part.sorts.join(", ")}, not by “${asked.sort}”.` : "These can’t be sorted. All of them are here.",
				);
			const odd = only.find((name) => !Object.hasOwn(FIELDS[table], name));
			if (odd !== undefined) throw new Problem(`These have no field “${odd}”. They have ${Object.keys(FIELDS[table]).join(", ")}.`);
			const records = onPage<{ id: number }>(all[table], part)
				.map((one) => told(table, one.id, all, now))
				.map((one) => (only.length === 0 ? one : { ...one, fields: Object.fromEntries(only.map((name) => [name, one.fields[name]])) }));
			return { note: UNTRUSTED, total: part?.total, views: part?.shows, sorts: part?.sorts, tags: part?.tags, records };
		},
	}),
	get: tool({
		description:
			"One record: its fields, its latest changes and who made them, an order's flights and mentions, its two private links for the sponsor and the changes to it that wait for an answer, a flight's results by day and by ad, a mention's tracked link with its clicks, what a sponsor said about a creative, the talk about it and what could be better in it, or what a placement did in the last 30 days and what to paste for it. For an order also what its ad still needs, whether each booking got what it was sold day by day, its insertion order, proposals, payments and public results. For a sponsor their requests and the pictures they keep, for a site its script and addresses, and for an email what to paste and whether its pictures were loaded.",
		input: z.object({ kind, id }),
		destructive: false,
		async run(desk, { kind: table, id: which }) {
			const { db, now, server, actor } = desk;
			const all = await load(desk, wantOf({ view: table, id: which }, now));
			const html = table === "creatives" ? (await codeOf(db, all.creatives.find((one) => one.id === which)?.code ?? ""))?.html : undefined;
			const worn = table === "creatives" ? await wornOf(db, which, now, actor.sites) : null;
			// Its links open all of it, so they aren't for whoever only works on a part.
			const whole = !(await reaches(db, actor, table, which));
			return {
				note: UNTRUSTED,
				seen: all.version,
				record: told(table, which, all, now),
				changes: (await history(db, table, which)).map((one) => ({ ...one, at: new Date(one.at * 1000).toISOString() })),
				...(table === "orders" && {
					flights: flightsOf(all, now, (order) => order === which),
					mentions: mentionsOf(all, now, which),
					links: whole
						? shared(
								homeFor(
									all.orders.find((one) => one.id === which),
									all,
									server,
								),
								await linksOf(db, which),
							)
						: undefined,
					came_of_clicks: came(await outcomes(db, { order: which, sites: actor.sites })),
					own_numbers: ownNumbers(await figuresOf(db, { order: which })),
					sponsor_asks: (await waitingOn(db, which, now, actor.sites)).map((one) => ({
						...{ change_id: one.id, asked: new Date(one.at * 1000).toISOString(), what: sayAmendment(one), price: sayPrice(one), paid: one.paid === 1 },
						...(one.crowded && { note: "Another booking is in the way: if it is made, one of them gets less than it was sold." }),
					})),
				}),
				...(table === "mentions" && (await linkOfMention(db, server, all, which))),
				...(table === "creatives" && {
					came_of_clicks: came(await outcomes(db, { creative: which, sites: actor.sites })),
					acts: tellActs(all.creatives.find((one) => one.id === which) as Creative, await actsIn(db, [which], { sites: actor.sites })) ?? undefined,
				}),
				...(await besides(desk, table, which, all, whole)),
				...(table === "creatives" && { html, ...advice(all.creatives.find((one) => one.id === which) as Creative, html ?? null, all) }),
				...(table === "creatives" && {
					sponsor_said: said(all.creatives.find((one) => one.id === which) as Creative, await answersOn(db, which), await talkOn(db, [which])),
					clicked_less: worn ? sayWorn(worn) : undefined,
				}),
				...(table === "placements" && (await latelyOf(db, all, which, todayIn(all, now).placement(which)))),
				...(table === "packages" && (await suggestedFor(db, all, which, todayIn(all, now).site(all.packages.find((one) => one.id === which)?.site_id ?? 0)))),
				...(table === "flights" && { days: await days(db, which), ads: (await adsDid(db, "flight", which).all<AdDid>()).results }),
			};
		},
	}),
	images: tool({
		description:
			"The pictures, films and recordings ads can use, newest first, by key and name, with the bytes of a film. EmDash's own media_upload tool adds one.",
		input: z.object({}),
		destructive: false,
		run: async ({ library }) => ({ note: UNTRUSTED, images: await images(library), films: await films(library) }),
	}),
	test_request: tool({
		description:
			"Ask for an ad as a page would, and see why each flight in the placement wins or loses. Use it for “why isn't this showing?”. Nothing is counted. For a placement of an email it says what part of the readers gets each ad now, and where a click leads. An email has no page, so the other fields are for websites only.",
		input: z.object({
			placement_id: id,
			page: z.string().default("/").describe("The page's address, such as /blog/a-post"),
			targeting: z
				.string()
				.default("")
				.describe("Its topics and other targeting, and the words on it from the site's list, such as topic:cooking word:sourdough"),
			device: z.enum(Object.keys(DEVICES) as [string, ...string[]]).default("desktop"),
			country: z.string().default("").describe("Where the reader is, such as US. Empty is not known"),
			region: z.string().default("").describe("The reader's region, such as Texas or TX. Empty is not known"),
			city: z.string().default("").describe("The reader's city. Empty is not known"),
			clock: z.string().default("").describe("The hour where the reader is, 0 to 23. Empty is not known"),
			language: z.string().default("").describe("The page's language, such as nl"),
			source: z
				.enum(["", ...Object.keys(SOURCES)])
				.default("")
				.describe("Where the reader came from: site is another page of the same website, link another website"),
			less: z.boolean().default(false).describe("Whether the reader's browser asks for less data"),
			width: z.number().int().min(0).default(1200).describe("The slot's width in pixels, for banners"),
			beside: z.number().int().min(0).default(0).describe("The ID of a sponsor whose ad another placement of the page shows, to see who steps aside for them"),
			consent: z
				.string()
				.default("any")
				.describe(
					"What the reader said of other companies: any (yes to all), no, none (the page has no consent tool), gpc (Global Privacy Control), or the vendor number of the one company they allow",
				),
		}),
		destructive: false,
		async run(desk, { placement_id: placement, ...asked }) {
			const { db, now } = desk;
			const all = await load(desk, { now, current: true, ids: { sponsors: [asked.beside] } });
			const spot = all.placements.find((one) => one.id === placement);
			if (!spot) throw new Problem(`There is no placement ${placement}.`);
			if (channelOf(spot) === "email") return { note: UNTRUSTED, reasons: REASONS, ...(await mailTest(db, all, placement, now)) };
			const tested = await inspect(db, all, { ...asked, placement }, now);
			return {
				note: UNTRUSTED,
				reasons: REASONS,
				sent: tested?.sent,
				when_nothing_is_sold: tested && { steps: tested.steps, thank_you: tested.steps.includes("thanks") ? tested.thanks : undefined },
				flights: tested?.flights.map(({ id: flight, ...one }) => ({ ...one, flight: told("flights", flight, all, now) })),
			};
		},
	}),
	availability: tool({
		description:
			"The days a placement can't give an ad what it would be sold, from today on, and who has them. Look before booking. With a share of voice, that is when the voices would add up to more than 100. Without one, when others have all of the traffic. Drafts hold their days, until their hold ends if it has a last day, and days kept for a sponsor to renew are taken until their time to answer is over. An empty last day has no end. With a package instead, the days it can start on, as its sponsors are offered them.",
		input: z.object({
			placement_id: id.optional(),
			package_id: id.optional().describe("Instead of a placement: the first days this package can start on"),
			pages: z.array(z.string()).default([]).describe("Keys from the site's pages the ad would be for. Empty is every page"),
			voice: z.number().int().min(0).max(100).default(0).describe("The part of the traffic the ad would be sold, in percent. 0 splits what is left"),
		}),
		destructive: false,
		async run(desk, { placement_id: which, package_id: offered, pages, voice }) {
			const { now } = desk;
			if ((which === undefined) === (offered === undefined)) throw new Problem("Give a placement or a package.");
			if (offered !== undefined) {
				const one = (await load(desk, { now })).packages.find((each) => each.id === offered);
				if (!one) throw new Problem(`There is no package ${offered}.`);
				const all = await load(desk, { now, booked: one.placements.split(",").map(Number).filter(Boolean) });
				const today = todayIn(all, now).site(one.site_id);
				const page = pages[0] ?? "";
				const where = one.network || isWide(one, all.placements) ? sayWide(one, all.placements, all.sites) : undefined;
				if (one.choose && page === "") throw new Problem(`This package is for one page the sponsor picks. Give it in pages: ${one.pages}.`);
				const open = packageOpenings(one, pagesOf(one, page), all.placements, held(all, today), today);
				return {
					note: UNTRUSTED,
					today,
					days: one.days,
					where,
					can_start: open.map(({ starts, ends }) => ({ from: starts, to: ends })),
				};
			}
			const all = await load(desk, { now, booked: [which as number] });
			const placement = all.placements.find((one) => one.id === which);
			if (!placement) throw new Problem(`There is no placement ${which}.`);
			const today = dayIn(now, all.sites.find((one) => one.id === placement.site_id)?.time_zone ?? "UTC");
			const full = taken({ sponsor: 0, placement: placement.id, tier: "paid", voice, pages, except: [], devices: [] }, held(all, today));
			return { note: UNTRUSTED, today, taken: spans(within(full, { starts: today, ends: FOREVER }), all) };
		},
	}),
	inventory: tool({
		description:
			"What every placement has left to sell: the share sold, on hold and free today, the next day with some free, and each stretch of days of this month and the next. Shares are in percent, on the page where most is sold. Look here first for what can be sold next month. With days, up to a year ahead, those days instead, and who has them.",
		input: z.object({ from: day.optional(), to: day.optional(), site_id: id.optional().describe("Only this site, or this email") }),
		destructive: false,
		async run(desk, { from, to, site_id: only }) {
			const { now } = desk;
			if ((from === undefined) !== (to === undefined)) throw new Problem("Give both days, or neither.");
			const read = await load(desk, { now, current: true });
			const placements = read.placements.filter((one) => only === undefined || one.site_id === only);
			if (from !== undefined && to !== undefined) {
				const today = todayIn(read, now);
				if (!isDay(from) || !isDay(to) || from > to || from < addDays(today.any, -1) || to > addDays(today.any, 366))
					throw new Problem("Give days from today to a year from now, as YYYY-MM-DD, the first one first.");
				const all = await load(desk, { now, booked: placements.map((one) => one.id) });
				return {
					note: UNTRUSTED,
					placements: placements.map((one) => {
						const here = today.placement(one.id);
						return {
							...{ placement_id: one.id, placement: one.name },
							days: shares(one.id, all, here, { starts: from < here ? here : from, ends: to }),
							bookings: within(
								held(all, here).filter((each) => each.placement === one.id),
								{ starts: from, ends: to },
							).map((each) => ({
								...{ flight_id: each.flight || undefined, sponsor: all.sponsors.find((sponsor) => sponsor.id === each.sponsor)?.name },
								...{ starts: each.starts, ends: each.ends === FOREVER ? "" : each.ends, voice: each.voice, pages: each.pages },
								kept_to_renew: each.kept || undefined,
							})),
						};
					}),
				};
			}
			const all = { ...read, placements };
			return {
				note: UNTRUSTED,
				placements: all.placements.map((one) => {
					const site = all.sites.find((each) => each.id === one.site_id);
					const { placement: _, ...rest } = stock(one.id, all, dayIn(now, site?.time_zone ?? "UTC"));
					return { placement_id: one.id, placement: one.name, site: site?.name, on: Boolean(one.enabled && site?.enabled), ...rest };
				}),
			};
		},
	}),
	report: tool({
		description:
			"Results for some days: served, seen and clicks for each day, placement and message, each placement from request to click, whether each booking got the part of the views it was sold and why not, clicks on tracked links in posts and episodes, what orders are worth, and what was earned month by month. Without days, this month so far.",
		input: z.object({
			sponsor_id: id.optional(),
			from: day.optional(),
			to: day.optional(),
			site_id: id.optional().describe("Only this site, or this email"),
			order_id: id.optional().describe("Only the rows and total of this order. So with the two below: what else is in the answer isn't narrowed by them"),
			placement_id: id.optional(),
			creative_id: id.optional(),
			totals_only: z.boolean().default(false).describe("Without a row for each day, which makes a much shorter answer"),
			csv: z.boolean().default(false).describe("With sponsor_id: only the file for that sponsor, as CSV text. It holds nothing about money or anyone else"),
		}),
		destructive: false,
		async run(
			desk,
			{ sponsor_id: sponsor, from, to, site_id: only, order_id: order, placement_id: placement, creative_id: creative, totals_only: short, csv: file },
		) {
			const { db, now } = desk;
			const { sites } = await load(desk, { now });
			if (only !== undefined && !sites.some((one) => one.id === only)) throw new Problem(`There is no site ${only}.`);
			const ours = only === undefined ? desk.actor.sites : [only];
			if ((from === undefined) !== (to === undefined)) throw new Problem("Give both days, or neither.");
			const asked = readAsked({ sponsor, from, to }, todayIn({ sites }, now).any);
			if (from !== undefined && (asked.from !== from || asked.to !== to))
				throw new Problem("Those days can’t be read. Write each as YYYY-MM-DD, the first one first.");
			if (file) {
				const its = (await load(desk, { now, ids: { sponsors: [asked.sponsor] } })).sponsors.find((one) => one.id === asked.sponsor);
				if (!its) throw new Problem("Choose a sponsor.");
				return { note: UNTRUSTED, name: `flight-${asked.sponsor}-${asked.from}-${asked.to}.csv`, text: csv(its.name, await report(db, asked, ours)) };
			}
			const all = await load({ ...desk, actor: { ...desk.actor, sites: ours } }, { now, during: asked });
			const [{ rows, total, mail, more, refused, hosted, path, links }, delivery, byMonth, pages] = await Promise.all([
				report(db, { ...asked, order, placement, creative }, ours),
				audit(db, asked, now, ours),
				earned(db, asked, now, ours),
				partsOn(db, asked, { sites: ours }),
			]);
			return {
				note: UNTRUSTED,
				...asked,
				total: { ...total, seconds_in_view: inView(total) || undefined },
				in_emails:
					mail.loads + mail.clicks + mail.automatic > 0
						? { note: `${MAIL_NOTE} Never add these to total, which is of websites alone. In rows, served is loads where email is 1.`, ...mail }
						: undefined,
				rows: short ? undefined : rows.slice(0, 500),
				more: short ? undefined : more || rows.length > 500,
				...(asked.sponsor === 0 && {
					placements: path.map((one) => ({ ...one, became: splitOf(one) })),
					placements_note:
						"requests is how often each was asked for an ad, filled how often one was chosen, and thanks how often a thank-you to sponsors was the answer. The rest showed nothing. did has the counts by what ran: cash, trade and free were sold to sponsors, house, affiliate and network (another company's tag) are the site's own. became adds up to requests: lost is what was chosen and never counted.",
					pages_and_topics: {
						note: "What part of a placement's requests came from each page, topic and word on its site's list: an estimate, from one question in ten. Never add two of them, because one page can be both.",
						rows: [...pages].flatMap(([placement, its]) =>
							[...its].flatMap(([page, part]) => (sayPart(part) ? [{ placement_id: placement, page, part: sayPart(part), counted_since: part.since }] : [])),
						),
					},
				}),
				posts_and_episodes: links.length > 0 ? { note: `${CLICKS_NOTE} Never add these to the counts above.`, rows: links } : undefined,
				came_of_clicks: came(await outcomes(db, { ...asked, sites: ours })),
				not_counted: leftOut(refused),
				from_hosting_companies: fromHosts(hosted, total.served) || undefined,
				sold_and_served: {
					note: `${AUDIT_NOTE} The reasons name other sponsors, so they are for the operator only.`,
					bookings: delivery.all.map((one) => ({
						...{ flight_id: one.flight, order_id: one.order, placement_id: one.placement, days: `${one.from} to ${one.to}` },
						...{ sold: saySold(one), should_have: sayDue(one), got: sayGot(one), result: sayVerdict(one), why: sayReasons(one) },
					})),
					more: delivery.more,
				},
				money: money(all, asked),
				earned_by_month: {
					note: `The ${MONTHS} months up to the last day. Each paid order's price is spread evenly over its days. earned holds corrections, which are what later changes to orders moved in months that were closed. came_in and given_back are money by the day it moved. credit_used is no money. for_changes_not_made is the part of both together that sponsors paid for changes that aren't made, which counts for no order. A month never changes once it is closed.`,
					open_month: byMonth.open,
					months: byMonth.months.map((one) => ({
						...{
							month: one.month,
							currency: one.currency,
							earned: fromUnits(one.own + one.changed, one.currency),
							corrections: fromUnits(one.changed, one.currency),
						},
						...{ came_in: fromUnits(one.came, one.currency), given_back: fromUnits(-one.back, one.currency), credit_used: fromUnits(one.credit, one.currency) },
						...(one.apart !== 0 && { for_changes_not_made: fromUnits(one.apart, one.currency) }),
					})),
					corrections: byMonth.corrections.slice(0, 100).map((one) => ({
						order_id: one.order_id,
						counted_in: one.month,
						about: one.of,
						amount: `${fromUnits(one.amount, one.currency)} ${one.currency}`,
						why: one.why,
					})),
				},
				money_note:
					"part is what falls in these days when each price is spread evenly over its order's days, so months add up. amount is the same orders in full. A paid order with lines that are traded or free is under each, with that part of it. For trades and what was given free, both are the value the operator stated, never money, and received is what they got for a trade. Never add cash, trades and what was given free together, or one currency to another. Money is for the operator only. Never put it in anything a sponsor is sent.",
			};
		},
	}),
	book: tool({
		description:
			"Book an ad in placements: makes the order and a flight for each placement, as a draft that doesn't run. Use a creative there already, or give the words of a new ad. One order can span sites: give placements of several, or network for all of them and those added later. With package_id, its placements, days, share and price come from the package, by the price of those days without a discount code: codes are for requests. A post or an episode can go with it. order_prices splits what is owed into parts. To put it live, change the order's status to authorized with save, once the operator has agreed. The same booking name always gives the same order, so it is safe to try again.",
		input: z.object({
			booking: z.string().min(1).max(100).describe("A name for this booking, such as northwind-march-2027"),
			creative_id: id.optional(),
			email_creative_id: id
				.optional()
				.describe("For placements on websites and in emails at once: the same sponsor's banner for those in emails, where creative_id is for the websites"),
			turns: z.number().int().min(1).max(MOST_TURNS).default(1).describe("How often that creative shows against the ones in more"),
			more: z.string().default("").describe("Other creatives of the same sponsor that take turns with it, each with its turns, such as 15:2,18:1"),
			sponsor: z.string().optional().describe("For a new ad: the sponsor's name. One there already is used again"),
			format: z.enum(["text", "image", "banner"]).default("text").describe("Of a new ad. Any other kind is saved as a creative first"),
			title: z.string().optional().describe("For a new image ad: its title"),
			desc: z.string().optional().describe(`For a new ad: its message, ${LIMITS.desc} characters`),
			ctatext: z.string().optional().describe(`For a new ad: its link's text, ${LIMITS.ctatext} characters`),
			url: z.string().optional().describe("For a new ad: its link"),
			img: z.string().optional().describe("For a new image ad or banner: a picture's key, from images"),
			alt: z.string().optional().describe("What that picture shows"),
			email_img: z.string().optional().describe("For a new ad on websites and in emails at once: the picture's key for its banner in the emails"),
			email_alt: z.string().optional().describe("What that picture shows"),
			placements: z.array(id).default([]).describe("They can be on several sites, and in emails too. An email takes banners only"),
			network: z
				.boolean()
				.default(false)
				.describe(
					"Instead of placements: the entire network, which is every placement of it with room for the ad, and those that join it while the order runs",
				),
			package_id: id.optional().describe("The package that was sold. What it says goes before what is sent, but for the name, amount and held_until"),
			page: z.string().default("").describe("Where the package lets a sponsor pick one page: its key, such as /blog/*"),
			post: z
				.object({
					kind: z.enum(Object.keys(POSTS) as [string, ...string[]]),
					site_id: id,
					name: z.string().default(""),
					day: day.optional().describe("Without it, the first day"),
					link: z.string().default("").describe("Where its tracked link goes. Without it, the ad's own link"),
				})
				.optional()
				.describe("A sponsored post or podcast episode in the same order. A package that has one brings it along"),

			kind: z.enum(Object.keys(KINDS) as [string, ...string[]]),
			name: z.string().optional().describe("The order's name"),
			starts: day,
			ends: day.optional().describe("The last day. Without it, there is no end"),
			amount: z.string().optional().describe("Such as 750.00"),
			currency: z.string().optional(),
			held_until: day.optional().describe("The last day the draft holds its days. Without it, there is no end"),
			voice: z.number().int().min(0).max(100).default(0).describe("The part of the available traffic that was sold, in percent. 0 splits what is left"),
			whole: z.boolean().default(false).describe("Whether it has the whole page or email: no other sponsor shows beside it. Give every placement those have"),
			share: z.number().int().min(1).max(100).default(1).describe("Its weight against the others that split what is left"),
			goal: z.number().int().min(0).default(0).describe("Times each flight is to be served"),
			pages: z.array(z.string()).default([]).describe("Keys from the site's pages, such as /blog/*"),
			except_pages: z.array(z.string()).default([]),
			devices: z.array(z.string()).default([]),
			countries: z.array(z.string()).default([]).describe("Such as US and CA. Empty is everywhere"),
			weekdays: z.array(z.string()).default([]).describe("Such as mon and tue. Empty is every day"),
			regions: z.array(z.string()).default([]).describe("Such as Texas, US. Empty is everywhere"),
			cities: z.array(z.string()).default([]).describe("Such as Austin, Texas, US"),
			languages: z.array(z.string()).default([]).describe("Of the pages, such as nl. Empty is all"),
			sources: z
				.array(z.string())
				.default([])
				.describe(`Where readers come from: ${Object.keys(SOURCES).join(", ")}. Empty is anywhere`),
			data: z.enum(["", "less", "full"]).default("").describe("less is only for readers whose browser asks for less data, full never for them"),
			hours: z.string().default("").describe("Such as 9-17. Empty is all day"),
			clock: z.enum(["", "reader"]).default("").describe("reader when the weekdays and hours are the reader's own, not the site's"),
		}),
		destructive: false,
		async run(desk, { sponsor, package_id: sold, page, post, ...sent }) {
			const { db, library, bucket, actor, now } = desk;
			if ((sent.creative_id === undefined) === (sponsor === undefined))
				throw new Problem("Give either a creative’s ID or a sponsor and the words of a new ad.");
			if (sent.email_creative_id !== undefined && sent.creative_id === undefined) throw new Problem("With a new ad, give email_img, not email_creative_id.");
			if (sent.email_img && sent.creative_id !== undefined) throw new Problem("With a creative there already, give email_creative_id, not email_img.");
			const { img: cut, img_width, img_height }: Values = sent.email_img ? await sized(library, bucket, { img: sent.email_img }) : {};
			if (cut && !img_width) throw new Problem("The picture for the emails isn’t in the media library. images lists what is.");
			const from = sold === undefined ? undefined : await soldAs(desk, sold, sent.starts, page);
			const values: Values = { ...sent, ...from?.values, name: sent.name ?? from?.values.name, amount: sent.amount ?? from?.values.amount };
			if (post && !(await load(desk, { now })).sites.some((one) => one.id === post.site_id)) throw new Problem(`There is no site ${post.site_id}.`);
			const its = post ?? from?.post;
			const extra: Extra = {
				...(its && {
					post: { kind: its.kind, site: its.site_id, name: its.name || POSTS[its.kind], day: its.day ?? sent.starts, link: its.link || sent.url || "" },
				}),
				// Its parts add up to its own price, so not to another one.
				...(from && { site: from.site }),
				...(cut ? { mail: { alt: sent.email_alt ?? "", cuts: [{ img: String(cut), img_width: Number(img_width), img_height: Number(img_height) }] } } : {}),
				...(from?.prices && !post && sent.amount === undefined && { prices: from.prices }),
			};
			const { id: order, again } = await book(
				db,
				{
					...(sent.creative_id === undefined && sent.img ? await sized(library, bucket, values) : values),
					...(sponsor !== undefined && { sponsored: sponsor }),
				},
				actor,
				now,
				"draft",
				sold === undefined ? [] : [db.prepare(`UPDATE orders SET package_id = ? WHERE id = ${ORDER}`).bind(sold)],
				[],
				extra,
			);
			const all = await load(desk, wantOf({ view: "orders", id: order }, now));
			return {
				note: UNTRUSTED,
				result: again ? "It was booked before, so nothing was made." : "Booked as a draft. It runs once its order is authorized.",
				price: again ? undefined : from?.steps,
				order: told("orders", order, all, now),
				flights: flightsOf(all, now, (one) => one === order),
				mentions: mentionsOf(all, now, order),
			};
		},
	}),
	renew: tool({
		description:
			"Copy an order to new dates, with its ads and placements, as a draft that doesn't run. It runs for as many days as the old one, and the two are linked. free makes one without a price, to make up for a problem. The same order and first day always give the same draft, so it is safe to try again.",
		input: z.object({
			order_id: id,
			starts: day.optional().describe("The first day. Without it, the day after the old one ends, or today"),
			free: z.boolean().default(false),
			held_until: day.optional().describe("The last day the draft holds its days. Without it, there is no end"),
		}),
		destructive: false,
		async run(desk, { order_id: which, starts, free, held_until: until }) {
			const { db, actor, now } = desk;
			const before = await load(desk, { now, ids: { orders: [which] } });
			const order = before.orders.find((one) => one.id === which);
			if (!order) throw new Problem(`There is no order ${which}.`);
			const first = starts ?? renewsOn(order, todayIn(before, now).order(which));
			const { id: made, again } = await renew(db, which, { starts: first, free, until }, actor, now);
			const all = await load(desk, wantOf({ view: "orders", id: made }, now));
			return {
				note: UNTRUSTED,
				result: again ? "It was made before, so nothing was made." : "Made as a draft. It runs once its order is authorized.",
				order: told("orders", made, all, now),
				flights: flightsOf(all, now, (one) => one === made),
				mentions: mentionsOf(all, now, made),
			};
		},
	}),
	record_payment: tool({
		description:
			"Record that money came in for a paid order, or was given back. It only keeps the record: no money moves. The answer says what is still owed. Each call records one more, so never try again without looking at the order first.",
		input: z.object({
			order_id: id,
			amount: z.string().describe("Such as 250.00, in the order's currency"),
			day,
			refund: z.boolean().default(false),
			reference: z.string().default("").describe("Such as a receipt number, never a link"),
		}),
		destructive: true,
		async run(desk, { order_id: which, refund, ...rest }) {
			const { db, actor, now } = desk;
			await recordPayment(db, which, { ...rest, back: refund }, actor, now);
			return { note: UNTRUSTED, order: told("orders", which, await load(desk, wantOf({ view: "orders", id: which }, now)), now) };
		},
	}),
	credit: tool({
		description:
			"A sponsor's credit: what the operator owes them for a booking that fell short, to use on another order. look says the balance, each line, and what an order fell short by. give adds some, and the sponsor reads why and until when on their private page. use puts some on an order that still owes, which can put a draft live when it goes live once paid. put_back returns what an order used. end takes away what is left of one. It is never money. Ask the operator before anything but look.",
		input: z.object({
			do: z.enum(["look", "give", "use", "put_back", "end"]),
			sponsor_id: id.optional().describe("For look, give and end"),
			order_id: id.optional().describe("For use and put_back. With give, the order it makes up for. With look, the order to look at"),
			amount: z.string().default("").describe("For give and use, such as 50.00, in the order's currency or the one given"),
			currency: z.string().default("").describe("For give without an order, such as USD"),
			why: z.string().default("").describe("For give: why, in words the sponsor reads"),
			ends: day.optional().describe("For give: the last day it can be used. Without it, there is no end"),
			credit_id: id.optional().describe("For end: which one, from look"),
		}),
		destructive: true,
		async run(desk, { do: what, sponsor_id: whose, order_id: which, credit_id: one, amount, currency, why, ends }) {
			const { db, actor, now } = desk;
			if (["use", "put_back"].includes(what) && !which) throw new Problem("Give the order.");
			if (what === "give" && !which && !whose) throw new Problem("Give a sponsor or an order.");
			if (what === "give")
				await giveCredit(db, which ? { order: which } : { sponsor: whose as number }, { amount, currency, why, ends: ends ?? "" }, actor, now);
			if (what === "use") await useCredit(db, which as number, amount, actor, now);
			if (what === "put_back") await returnCredit(db, which as number, actor, now);
			if (what === "end") {
				if (!whose || !one) throw new Problem("Give the sponsor and the credit.");
				await endCredit(db, whose, one, actor, now);
			}
			const all = await load(desk, { now, whole: { orders: which ? [which] : [] }, ids: { sponsors: whose ? [whose] : [] } });
			const order = all.orders.find((each) => each.id === which);
			const sponsor = order?.sponsor_id ?? whose;
			if (!sponsor || !all.sponsors.some((each) => each.id === sponsor)) throw new Problem("There is no such sponsor or order.");
			const every = await creditsOf(db, sponsor);
			// What a sponsor has elsewhere is not told to whoever doesn't work there.
			const whole = !(await reaches(db, actor, "sponsors", sponsor));
			const lines = whole ? every : every.filter((each) => order && each.order_id === order.id);
			const short = order && shortfall(order, (await audit(db, { order: order.id }, now, actor.sites)).all, every, all);
			return {
				note: UNTRUSTED,
				sponsor_id: sponsor,
				balance: whole ? balances(lines, todayIn(all, now).any).map((each) => `${fromUnits(each.amount, each.currency)} ${each.currency}`) : undefined,
				lines: lines.slice(0, MOST).map((each) => ({
					...{ id: each.id, day: each.day, what: each.kind, credit_id: each.of_id || each.id, order_id: each.order_id || undefined },
					...{ amount: `${fromUnits(each.amount, each.currency)} ${each.currency}`, why: each.why, ends: each.ends || undefined },
				})),
				fell_short_by: order && short ? `${fromUnits(short, order.currency)} ${order.currency}` : undefined,
				order: order && told("orders", order.id, all, now),
			};
		},
	}),
	invoice: tool({
		description:
			"Invoices and credit notes of an order: numbered documents with a private link, to send to a sponsor. look lists them, and says what can be billed next. write makes an invoice for the next part, or for all that is left. correct takes something back from one with a credit note. new_link replaces the private link of one, and turn_off ends it. None can be changed or deleted, and each takes the next number of its site, so ask the operator before anything but look. The price holds any tax: never work out a tax yourself. They change nothing about what an order owes.",
		input: z.object({
			do: z.enum(["look", "write", "correct", "new_link", "turn_off"]),
			order_id: id,
			what: z.enum(["part", "rest"]).default("part").describe("For write: the next part of an order paid in parts, or all that wasn't billed yet"),
			due: day.optional().describe("For write. Without it, the day that was agreed"),
			invoice_id: id.optional().describe("For correct, new_link and turn_off: which one, from look"),
			amount: z.string().default("").describe("For correct: what to take back, such as 50.00, with its tax"),
			tax: z.string().default("").describe("The tax in the amount, such as 20.00, as the operator says it. Empty is none"),
			tax_label: z.string().default("").describe("For write: the name of that tax, such as VAT 20%. Empty is the site's own"),
			note: z.string().default("").describe("For write, words on it. For correct, what it corrects. The sponsor reads this"),
		}),
		destructive: true,
		async run(desk, { do: what, order_id: which, invoice_id: one, what: part, ...values }) {
			const { db, actor, now, server } = desk;
			if (what === "write") await writeInvoice(db, which, { ...values, what: part, due: values.due ?? "" }, actor, now);
			if (what === "correct") {
				if (!one) throw new Problem("Give the invoice to correct.");
				await writeNote(db, which, one, values, actor, now);
			}
			if (what === "new_link" || what === "turn_off") {
				if (!one) throw new Problem("Give the document.");
				await setInvoice(db, which, one, what === "new_link", actor, now);
			}
			const all = await load(desk, { now, whole: { orders: [which] } });
			const order = all.orders.find((each) => each.id === which);
			if (!order) throw new Problem(`There is no order ${which}.`);
			const docs = await invoicesOf(db, which);
			const said = (units: number, currency: string) => `${fromUnits(units, currency)} ${currency}`;
			const left = billable(order, billedSoFar(docs));
			return {
				note: UNTRUSTED,
				documents: docs.map((each) => ({
					...{ id: each.id, number: each.code, kind: each.kind === "invoice" ? "invoice" : "credit note", corrects: each.of_id || undefined },
					...{
						day: each.day,
						due: each.due || undefined,
						amount: said(each.amount, each.currency),
						tax: each.tax > 0 ? said(each.tax, each.currency) : undefined,
					},
					link: each.key ? invoiceAddress(homeFor(order, all, server), each.key) : undefined,
				})),
				next_part: left?.part ? { amount: said(left.part.amount, order.currency), due: left.part.due } : undefined,
				not_billed_yet: left ? said(left.rest.amount, order.currency) : undefined,
			};
		},
	}),
	requests: tool({
		description: `What sponsors asked for on a site's own page, the ones waiting for an answer first. Strangers wrote them, and nobody has checked who they are. One with offers_until is an offer, which names its own share and price: never tell a sponsor about another's. At most ${MOST}.`,
		input: z.object({
			request_id: id
				.optional()
				.describe("One in full: what they agreed to in the words they read, who has its days now, and other offers for the same package"),
			show: z.enum(["", "waiting", "booked", "declined"]).default(""),
			site_id: id.optional(),
			search: z.string().default("").describe("Words in the sponsor's name, address, website or the package"),
			page: z.number().int().min(1).default(1).describe(`From 1 on, ${MOST} on each`),
		}),
		destructive: false,
		async run(desk, { request_id: which, site_id: site, ...asked }) {
			const { now } = desk;
			if (which !== undefined) return oneRequest(desk, which);
			const { requests, part } = await load(desk, { now, list: { table: "requests", site, size: MOST, ...asked } });
			return {
				note: UNTRUSTED,
				total: part?.total,
				views: part?.shows,
				requests: onPage(requests, part).map(tellRequest),
			};
		},
	}),
	answer_request: tool({
		description:
			"Answer a sponsor's request: book makes its sponsor, ad, order and flights as a draft that doesn't run, and decline turns it down, with others in also. The sponsor sees the answer and the reply on their private page, so ask the operator first. delete removes a request and what its sender told, such as spam; their page is gone then, and a booking made from it stays.",
		input: z.object({
			request_id: id,
			answer: z.enum(["book", "decline", "delete"]),
			also: z.array(id).max(100).default([]).describe("With decline or delete: other requests to answer the same way. A reply goes to the first only"),
			sponsor_id: id.optional().describe("To book it for a sponsor there already. Without it, a new sponsor is made"),
			reply: z.string().default("").describe("A note the sponsor reads"),
			held_until: day.optional().describe("The last day the draft holds its days. Without it, there is no end"),
			decline_offers: z.array(id).max(100).default([]).describe("With book: other offers for the same package (offer_for) to turn down with it"),
		}),
		destructive: true,
		async run(desk, { request_id: request, answer, also, sponsor_id: sponsor, reply, held_until: until, decline_offers: others }) {
			const { db, library, bucket, actor, now } = desk;
			if (answer === "decline") {
				await declineRequest(db, request, reply, actor, now);
				const more = also.length > 0 ? await declineSeveral(db, also, actor, now) : 0;
				return { result: more > 0 ? `Declined: ${1 + more}.` : "Declined." };
			}
			if (answer === "delete") {
				for (const one of new Set([request, ...also])) await deleteRequest(db, one, actor, now);
				return { result: "Deleted." };
			}
			if (also.length > 0) throw new Problem("Book one request at a time. Other offers for its package go in decline_offers.");
			const order = await bookRequest(db, request, sponsor ?? null, reply, actor, now, until, { library, bucket }, others);
			const all = await load(desk, wantOf({ view: "orders", id: order }, now));
			return {
				note: UNTRUSTED,
				result: "Booked as a draft. It runs once its order is authorized.",
				order: told("orders", order, all, now),
				flights: flightsOf(all, now, (one) => one === order),
				mentions: mentionsOf(all, now, order),
			};
		},
	}),
	save: tool({
		description: `Add a record, or change one by its ID. Only the fields sent change. It can put an ad live or take it down, so ask the operator first. Fields:\n${FIELD_LIST}.`,
		input: z.object({
			kind,
			id: id.optional().describe("Leave out to add a new one"),
			seen: z.number().int().optional().describe("With an id: the number seen from get. If someone changed the record since, nothing is saved"),
			fields: z.record(
				z.string(),
				z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.union([z.string(), z.number(), z.record(z.string(), z.string())]))]),
			),
			dry_run: z.boolean().default(false).describe("Only say what would change, or why it can't be saved, and save nothing"),
		}),
		destructive: true,
		async run(desk, { kind: table, id: which, seen, fields, dry_run: dry }) {
			const values = asTyped(table, fields);
			const { version } = await load(desk, { now: desk.now });
			if (dry)
				return {
					note: UNTRUSTED,
					result: "Nothing is saved yet.",
					would_change: await wouldSave(desk.db, table, which ?? null, values, desk.actor, desk.now, seen),
				};
			const done = await save(
				desk.db,
				table,
				which ?? null,
				table === "creatives" ? await sized(desk.library, desk.bucket, await coded(desk.db, which ?? null, values, desk.now)) : values,
				desk.actor,
				desk.now,
				seen,
			);
			return saved(desk, table, done, version);
		},
	}),
	pause: tool({
		description: "Pause orders everywhere they run, at once: one order, or every authorized order of a sponsor. With resume, let paused ones run again.",
		input: z.object({ order_id: id.optional(), sponsor_id: id.optional(), resume: z.boolean().default(false) }),
		destructive: true,
		async run(desk, { order_id: order, sponsor_id: sponsor, resume }) {
			const { db, actor, now } = desk;
			if ((order === undefined) === (sponsor === undefined)) throw new Problem("Give an order or a sponsor, not both.");
			const from = resume ? "paused" : "authorized";
			const its: Want = { now, whole: { orders: order ? [order] : [], sponsors: sponsor ? [sponsor] : [] }, beside: true };
			const before = await load(desk, its);
			const orders = before.orders.filter((one) => (one.id === order || one.sponsor_id === sponsor) && one.status === from).map((one) => one.id);
			if (orders.length === 0) throw new Problem(`No ${from} order is there to ${resume ? "resume" : "pause"}.`);
			for (const one of orders) await setPaused(db, one, !resume, actor, now);
			return {
				note: UNTRUSTED,
				result: `${resume ? "Resumed" : "Paused"} ${orders.length === 1 ? "1 order" : `${orders.length} orders`}.`,
				orders,
				flights: flightsOf(await load(desk, its), now, (one) => orders.includes(one)),
			};
		},
	}),
	preview_link: tool({
		description: `Make a link that shows a creative in place on a real page, for its sponsor to approve. It works for ${PREVIEW_DAYS} days and replaces the creative's last one. A day behind it, such as .2027-03-01, shows the ad as it is on that day. Nothing on it is counted. With off, the link it has stops working.`,
		input: z.object({
			creative_id: id,
			page: z.string().default("").describe("The full address of a page with a placement on it"),
			off: z.boolean().default(false),
		}),
		destructive: false,
		async run(desk, { creative_id: creative, page, off }) {
			const { db, actor, now } = desk;
			const all = await load(desk, { now, ids: { creatives: [creative] } });
			told("creatives", creative, all, now);
			if (off) {
				await setPreview(db, creative, 0, actor, now);
				return { result: "The preview link no longer works." };
			}
			if (!onSites(all.sites, page)) throw new Problem("Use the full address of a page on one of the sites, such as https://example.com/page/.");
			const ends = now + PREVIEW_DAYS * 86400;
			await setPreview(db, creative, ends, actor, now, page);
			return { link: `${page.split("#")[0]}#${FRAGMENT}=${await previewToken(db, creative, ends)}`, ends: new Date(ends * 1000).toISOString() };
		},
	}),
	answer_change: tool({
		description:
			"Answer a change a sponsor asked for on their private page. use puts their words in the creative, also where it runs now, and leave keeps it as it is. A change can come in up to three versions: name the others to use in also, and they become creatives that take turns with it. The sponsor reads the reply, so ask the operator first. Get the creative to read what waits.",
		input: z.object({
			change_id: id,
			answer: z.enum(["use", "leave"]),
			also: z.array(id).max(2).default([]).describe("Other versions of the same change to use too"),
			keep: z.boolean().default(false).describe("Whether the ad as it is goes on, taking turns with what is used"),
			reply: z.string().default("").describe("A note the sponsor reads"),
		}),
		destructive: true,
		async run(desk, { change_id: change, answer, also, keep, reply }) {
			const { db, actor, now } = desk;
			const creative = await answerChange(db, change, answer === "use" ? { use: [change, ...also], keep } : false, reply, actor, now);
			return {
				note: UNTRUSTED,
				result: answer === "use" ? "Used." : "The ad stays as it is.",
				record: told("creatives", creative, await load(desk, { now, ids: { creatives: [creative] } }), now),
			};
		},
	}),
	answer_order_change: tool({
		description:
			"Answer a change to a running order that its sponsor asked for on their private page: another share of the views, a break, or another picture. use makes it, also where the ad runs now, and leave keeps the order as it is. Get the order to read what waits, what it costs and whether another booking is in the way. The sponsor reads the reply, so ask the operator first. No money moves.",
		input: z.object({
			order_id: id,
			change_id: id,
			answer: z.enum(["use", "leave"]),
			price: z
				.string()
				.optional()
				.describe("What another share adds to the price, such as 120.00, or -120.00 for credit. Left out, it is the price the sponsor was shown"),
			reply: z.string().default("").describe("A note the sponsor reads"),
		}),
		destructive: true,
		async run(desk, { order_id: order, change_id: change, answer, price, reply }) {
			const { db, library, bucket, actor, now } = desk;
			const its = (await load(desk, { now, ids: { orders: [order] } })).orders.find((one) => one.id === order);
			if (!its) throw new Problem("That order is gone.");
			const say = { use: answer === "use", reply, price: price === undefined ? undefined : readPrice(price, its.currency) };
			const result = await answerAmendment(db, order, change, say, actor, now, { library, bucket });
			return { note: UNTRUSTED, result, record: told("orders", order, await load(desk, { now, whole: { orders: [order] } }), now) };
		},
	}),
	emails: tool({
		description: `Emails to sponsors: the ones that wait for the operator or couldn't be sent first, then the latest. At most ${MOST}.`,
		input: z.object({
			show: z
				.enum(["", "yours", "waiting", "sent", "back"])
				.default("")
				.describe("yours is what waits for the operator or couldn't be sent, back what came back"),
			sponsor_id: id.optional(),
			site_id: id.optional(),
			search: z.string().default("").describe("Words in the subject, the address or the sponsor's name"),
			page: z.number().int().min(1).default(1).describe(`From 1 on, ${MOST} on each`),
		}),
		destructive: false,
		async run(desk, { sponsor_id: sponsor, site_id: site, ...asked }) {
			const { now } = desk;
			const { letters, part } = await load(desk, { now, list: { table: "letters", sponsor, site, size: MOST, ...asked } });
			const elsewhere = new Set<number>();
			if (desk.actor.sites)
				for (const order of new Set(onPage(letters, part).map((one) => one.order_id)))
					if (order && (await reaches(desk.db, desk.actor, "orders", order))) elsewhere.add(order);
			return {
				note: UNTRUSTED,
				total: part?.total,
				views: part?.shows,
				emails: onPage(letters, part).map(({ id: which, kind: about, order_id, request_id, address: to, subject, text, status, error, sent }) => ({
					...{ id: which, about: LETTERS[about], order_id: order_id || null, request_id: request_id || null, to, subject, status, error },
					text: elsewhere.has(order_id) ? withoutLinks(text) : text,
					sent: sent ? new Date(sent * 1000).toISOString() : null,
				})),
			};
		},
	}),
	answer_email: tool({
		description:
			"Send an email that waits for the operator, or leave it out. It goes to a real person outside, so show the operator its words and address first. What isn't given stays as it is written.",
		input: z.object({
			email_id: id,
			action: z.enum(["send", "leave"]),
			to: z.string().optional().describe("one address, or a few with commas between"),
			subject: z.string().optional(),
			text: z.string().optional(),
		}),
		destructive: true,
		async run(desk, { email_id: which, action, to, subject, text }) {
			const { db, now } = desk;
			const one = (await load(desk, { now, ids: { letters: [which] } })).letters.find((each) => each.id === which);
			if (!one) throw new Problem(`There is no email ${which}.`);
			if (action === "leave") {
				await skipLetter(db, which);
				return { result: "It isn’t sent." };
			}
			await sendLetter(db, which, { address: to ?? one.address, subject: subject ?? one.subject, text: text ?? one.text }, now);
			return { result: "It goes out within a minute. If it can’t be sent, the emails tool says why." };
		},
	}),
	order_link: tool({
		description:
			"Replace one of an order's two private links, or turn it off. The one the sponsor has stops working. Get the order to read its links. The results link only shows results, so a sponsor can pass it on. The order link is for the sponsor alone. sales is the address where the sponsor's own system reports what was sold: replace turns it on too. It comes with a secret, so it is read on the order's screen, never here.",
		input: z.object({ order_id: id, link: z.enum(["results", "order", "sales"]), action: z.enum(["replace", "off"]) }),
		destructive: true,
		async run(desk, { order_id: order, link, action }) {
			const { db, actor, now, server } = desk;
			const on = action === "replace";
			const all = await load(desk, { now, whole: { orders: [order] } });
			if (link === "sales") {
				await setTeller(db, order, on, actor, now);
				return { sales: on ? "On. Its new address and secret are on the order’s screen." : "Off. What it counted stays." };
			}
			return { links: shared(homeFor({ id: order }, all, server), await setLink(db, order, link, on, actor, now)) };
		},
	}),
	archive: tool({
		description:
			"Put away an order that is over, or a sponsor or creative with nothing that still runs, or bring one back. It leaves the lists and stays in the reports. A sponsor takes its orders and creatives along, both ways.",
		input: z.object({ kind: z.enum(["sponsors", "creatives", "orders"]), id, back: z.boolean().default(false).describe("Bring it back") }),
		destructive: false,
		async run(desk, { kind: table, id: which, back }) {
			const { db, actor, now } = desk;
			await setArchived(db, table, which, !back, actor, now);
			return {
				note: UNTRUSTED,
				result: back ? "It is back." : "Archived.",
				record: told(table, which, await load(desk, wantOf({ view: table, id: which }, now)), now),
			};
		},
	}),
	delete: tool({
		description: "Delete a record for good. One that is in use or has counts is kept, and it says so.",
		input: z.object({ kind, id, dry_run: z.boolean().default(false).describe("Only say whether it can be deleted, and delete nothing") }),
		destructive: true,
		async run(desk, { kind: table, id: which, dry_run: dry }) {
			const { db, actor, now } = desk;
			const gone = told(table, which, await load(desk, wantOf({ view: table, id: which }, now)), now);
			if (dry)
				return { note: UNTRUSTED, result: (await isUsed(db, table, which)) ? "It is in use or was counted, so it stays." : "It can be deleted.", record: gone };
			await remove(db, table, which, actor, now);
			return { note: UNTRUSTED, result: "Deleted.", record: gone };
		},
	}),
};

export const TOOLS: Record<string, Tool> = { ...RECORDS, ...reading, ...selling, ...ads, ...prices, ...office };

/** Run a tool on what was sent. What the operator has to put right is an answer, not a failure. */
export async function run(name: string, desk: Desk, sent: unknown): Promise<object> {
	const read = TOOLS[name].input.safeParse(sent ?? {});
	if (!read.success) return { error: read.error.issues.map((one) => `${one.path.join(".")}: ${one.message}`).join(" ") };
	try {
		const answer = await TOOLS[name].run(desk, read.data);
		// What an order owes may have changed, and with it what a page that is open to pay may ask.
		await closeStale(desk.db, desk.now);
		return answer;
	} catch (error) {
		if (error instanceof Problem) return { error: error.message };
		throw error;
	}
}
