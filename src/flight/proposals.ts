/**
 * Proposals: what the operator offers one sponsor, on a page with a private
 * link of its own, to send or to print. It is made from a package or from a
 * draft order, and written down once in the words that are read: a price or a
 * package that changes later changes nothing in it. It books and holds nothing.
 */

import { voiceOf } from "./engine.ts";
import { newKey } from "./links.ts";
import { load } from "./load.ts";
import { issuesFrom, sayIssues } from "./newsletters.ts";
import { lapsed, priceIn, renewTime, toUnits } from "./orders.ts";
import { parts } from "./pages.ts";
import { sayShare } from "./past.ts";
import { isRising, quote, sayQuote } from "./pricing.ts";
import { AHEAD, clean, daysOf, kindsOf, pagesOf, sayKinds } from "./requests.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import { named, where } from "./screens/shared.ts";
import { type Site, type SiteRow, toSite } from "./sites.ts";
import { esc, page, paragraphs, say, shopOf } from "./sponsor.ts";
import { type Actor, lately, type Order, type Package, Problem, type Records, sayLately, siteOf, type Values } from "./store.ts";
import { addDays, dayIn, isDay, span, written } from "./time.ts";

/** How long one holds unless the operator says otherwise, and how long it is kept after that, in days. */
export const HOLDS_FOR = 14;
const KEPT_FOR = 365;
/** The longest name and note, in characters. */
export const LONGEST = { sponsor: 100, note: 2000 };
/** The most a record's own screen lists, and the most the Deals screen does. */
const FEW = 20;
export const MOST = 100;

/** What a proposal can be made from. */
export type Source = "packages" | "orders";
export const isSource = (view: unknown): view is Source => view === "packages" || view === "orders";
const COLUMN: Record<Source, string> = { packages: "package_id", orders: "order_id" };

/** What it says, as it was sent. */
interface Words {
	site: string;
	note: string;
	/** What is offered, line by line: a name and what it is. */
	lines: [string, string][];
	price: string;
	/** How that price came about, in words. */
	steps: string[];
	/** What its placements did in the 30 days before, where the operator says so, or empty. */
	past: string;
	/** Whether the days are kept meanwhile. */
	holds: string;
	/** Where to answer, or empty. */
	reply_to: string;
	terms: string;
}

export interface Proposal {
	id: number;
	site_id: number;
	/** What it was made from: one of the two, and the other is 0. */
	package_id: number;
	order_id: number;
	/** The key of its link, or null while that is off. */
	key: string | null;
	/** Who it is for. */
	sponsor: string;
	price: string;
	/** The last day it holds. */
	ends: string;
	at: number;
}
type Row = Proposal & { words: string };

export const proposalAddress = (server: string, key: string): string => `${server}/proposal/${key}`;

/** Whether one can still be taken up. */
export const stateOf = (one: Pick<Proposal, "key" | "ends">, today: string): "Open" | "Ended" | "Link off" =>
	one.key === null ? "Link off" : one.ends < today ? "Ended" : "Open";

/** Whether an order can be offered: a draft that isn't the site's own, with something in it. */
export const isOffered = (order: Order, all: Pick<Records, "flights" | "mentions">): boolean =>
	order.status === "draft" && order.kind !== "house" && [...all.flights.filter((one) => one.enabled), ...all.mentions].some((one) => one.order_id === order.id);

const part = (voice: number, whole: boolean): string =>
	`${voice > 0 ? `${voice}% of the views` : "Taking turns with other sponsors"}${whole ? ", with no other sponsor on the page" : ""}`;
const renewing = (days: number): string => (days > 0 ? `${days === 1 ? "1 day" : `${days} days`} to renew before others are offered the days after these` : "");
const MENTIONED: Record<string, string> = { issue: "Newsletter", post: "Sponsored post", episode: "Podcast episode" };
const UNPRICED = "To be agreed";

type Offer = Pick<Words, "lines" | "price" | "steps" | "past" | "holds"> & { site: Site; warns: string };

/** What a package comes to from some first day on. */
async function fromPackage(db: D1Database, one: Package, site: Site, given: Record<string, string>, past: boolean, now: number): Promise<Offer> {
	const shop = await shopOf(db, site.key, now);
	if (!shop) throw new Problem("Its site is gone.");
	const { today, spots, newsletters, open, left } = shop;
	const { starts = "", page: picked = "", price: typed = "" } = given;
	if (!isDay(starts) || starts < today || starts > addDays(today, AHEAD)) throw new Problem("Choose a first day from today to a year from now.");
	if (one.choose && !parts(one.pages).includes(picked)) throw new Problem("Choose the page it is for.");
	const issues = issuesFrom(one, starts, shop.issues);
	if (one.newsletter_id > 0 && issues.length < one.issues)
		throw new Problem("There aren’t enough issues with a free spot from that day on. Plan more of them, or choose an earlier day.");
	const own = typed.trim() === "" ? null : toUnits(typed.trim(), one.currency);
	if (typed.trim() !== "" && own === null) throw new Problem(`Write the price as a number in ${one.currency}, such as 250.`);

	const pages = pagesOf(one, picked);
	const its = isRising(one) ? left(one, pages, starts) : [];
	const priced = quote(one, daysOf(one, starts, issues), today, undefined, its);
	const total = own ?? priced?.total ?? null;
	const placed = one.placements === "" ? "" : addDays(starts, one.days - 1);
	const ids = parts(one.placements);
	const did = past && placed ? await lately(db, today, site.id) : new Map();
	const { formats, sizes } = kindsOf(one, spots);
	const free = open(one, pages).some((each) => each.starts <= starts && starts <= each.ends);
	return {
		site,
		lines: [
			["Package", one.name],
			["What it is", one.about],
			[
				"Where",
				spots
					.filter((spot) => ids.includes(String(spot.id)))
					.map((spot) => spot.name)
					.join(", "),
			],
			["Pages", placed && (pages.map((key) => site.pages.find((each) => each.key === key)?.name ?? key).join(", ") || "Every page")],
			["Share", placed && part(one.voice, one.whole === 1)],
			["Dates", placed ? span(starts, placed) : ""],
			["Newsletter", sayIssues(issues, newsletters)],
			["Kind of ad", sayKinds(formats, sizes).replace(/^./, (first) => first.toUpperCase())],
			["Payment", one.prepaid ? "Before the ad runs" : ""],
			["Renewing", placed && renewing(renewTime(one.days, one.renew_days))],
		],
		price: total === null ? UNPRICED : priceIn(total, one.currency),
		steps: own === null && priced ? sayQuote(priced) : [],
		past:
			placed && past
				? [
						sayShare(one, did, today),
						sayLately(
							ids.map((id) => did.get(Number(id))),
							one.pages !== "",
						),
					]
						.filter(Boolean)
						.join(" ")
				: "",
		holds: "",
		// Tomorrow is the first day a sponsor could choose. Today is only the operator's to offer.
		warns: free || starts === today ? "" : " Those days aren’t free right now: look at Availability before you send it.",
	};
}

/** What a draft order comes to. */
async function fromOrder(db: D1Database, order: Order, all: Records, past: boolean, now: number): Promise<Offer> {
	const site = siteOf(order, all);
	if (order.kind === "house" || order.status !== "draft") throw new Problem("Only a draft for a sponsor can be offered.");
	if (!site || !isOffered(order, all)) throw new Problem("There is nothing in this order yet. Add a flight or a mention first.");
	const today = dayIn(now, site.time_zone);
	const flights = all.flights.filter((one) => one.order_id === order.id && one.enabled).sort((a, b) => a.id - b.id);
	const spot = (id: number) => all.placements.find((one) => one.id === id);
	const several = new Set(flights.map((one) => spot(one.placement_id)?.site_id)).size > 1;
	const did = past && flights.length > 0 ? await lately(db, today) : new Map();
	const name = named(all);
	const long = order.ends === "" ? 0 : Math.round((Date.parse(order.ends) - Date.parse(order.starts)) / 86400000) + 1;
	return {
		site,
		lines: [
			["Dates", span(order.starts, order.ends)],
			...flights.map((one): [string, string] => {
				const its = spot(one.placement_id);
				const [starts, ends] = [one.starts > order.starts ? one.starts : order.starts, [one.ends, order.ends].filter(Boolean).sort()[0] ?? ""];
				return [
					(several && its ? name.placement(its) : its?.name) ?? "A placement",
					[
						part(voiceOf(one), order.whole === 1),
						where(one, all),
						starts === order.starts && ends === order.ends ? "" : span(starts, ends),
						one.goal > 0 ? `Until it was served ${one.goal.toLocaleString("en-US")} times` : "",
					]
						.filter(Boolean)
						.join("\n"),
				];
			}),
			...all.mentions
				.filter((one) => one.order_id === order.id)
				.sort((a, b) => a.id - b.id)
				.map((one): [string, string] => [MENTIONED[one.kind] ?? "Mention", name.mention(one)]),
			["Payment", [order.prepaid ? "Before the ad runs" : "", order.due ? `Due ${written(order.due)}` : ""].filter(Boolean).join(". ")],
			["Renewing", flights.length > 0 && long > 0 ? renewing(renewTime(long, order.renew_days)) : ""],
		],
		price: order.kind === "comp" ? "Free" : order.amount === null ? UNPRICED : priceIn(order.amount, order.currency),
		steps: [],
		past:
			past && flights.length > 0
				? sayLately(
						[...new Set(flights.map((one) => one.placement_id))].map((id) => did.get(id)),
						flights.some((one) => one.pages !== "" || one.except_pages !== ""),
					)
				: "",
		holds: order.held_until && !lapsed(order, today) ? `These days are kept for you until ${written(order.held_until)}.` : "",
		warns: lapsed(order, today) ? " Its hold has ended, so its days are free for others." : "",
	};
}

const noted = (db: D1Database, view: Source, id: number, what: string, actor: Actor, now: number) =>
	db
		.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0")
		.bind(now, actor.name, actor.via, view === "packages" ? "package" : "order", id, what);

/** Write one down, with a link that works at once, and say what the operator should know before they send it. */
export async function propose(db: D1Database, view: Source, id: number, values: Values, actor: Actor, now: number): Promise<string> {
	const text = (name: string) => (typeof values[name] === "string" ? values[name] : "");
	const sponsor = clean(text("sponsor"));
	const note = clean(text("note"), true);
	if (sponsor === "" || sponsor.length > LONGEST.sponsor) throw new Problem(`Write who it is for, in up to ${LONGEST.sponsor} characters.`);
	if (note.length > LONGEST.note) throw new Problem(`Keep the note to ${LONGEST.note.toLocaleString("en-US")} characters.`);
	const all = await load(db, { now, sites: actor.sites, ...(view === "orders" && { whole: { orders: [id] } }) });
	const past = values.past === true;
	const offer = async (): Promise<Offer> => {
		if (view === "orders") {
			const order = all.orders.find((one) => one.id === id);
			if (!order) throw new Problem("That order is gone.");
			return fromOrder(db, order, all, past, now);
		}
		const one = all.packages.find((each) => each.id === id);
		const site = all.sites.find((each) => each.id === one?.site_id);
		if (!one || !site) throw new Problem("That package is gone.");
		return fromPackage(db, one, site, { starts: text("starts"), page: text("page"), price: text("price") }, past, now);
	};
	const { site, warns, lines, ...rest } = await offer();
	const today = dayIn(now, site.time_zone);
	const ends = text("ends");
	if (!isDay(ends) || ends < today || ends > addDays(today, AHEAD)) throw new Problem("Choose until when it holds, from today to a year from now.");
	const words: Words = { site: site.name, note, lines: lines.filter(([, said]) => said !== ""), ...rest, reply_to: site.reply_to, terms: site.terms };
	await db.batch([
		db
			.prepare(`INSERT INTO proposals (site_id, ${COLUMN[view]}, key, sponsor, price, ends, words, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
			.bind(site.id, id, newKey(), sponsor, words.price, ends, JSON.stringify(words), now),
		// Who it is for stays out of the log, because it can be a person.
		noted(db, view, id, "Proposal made", actor, now),
	]);
	return `The proposal is ready to send.${warns}`;
}

const DONE = { new: "Proposal link replaced", off: "Proposal link turned off", drop: "Proposal deleted" };
export type Doing = keyof typeof DONE;

/** Give a proposal a new link, turn its link off, or delete it. Its words never change. */
export async function setProposal(db: D1Database, view: Source, id: number, proposal: number, what: Doing, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const its = `WHERE id = ? AND ${COLUMN[view]} = ?`;
	const [done] = await db.batch([
		what === "drop"
			? db.prepare(`DELETE FROM proposals ${its}`).bind(proposal, id)
			: db.prepare(`UPDATE proposals SET key = ? ${its}`).bind(what === "new" ? newKey() : null, proposal, id),
		noted(db, view, id, DONE[what], actor, now),
	]);
	if (done.meta.changes === 0) throw new Problem("That proposal is gone.");
}

const FIELDS = "id, site_id, package_id, order_id, key, sponsor, price, ends, at";

/** The newest proposals made from one record. */
export async function proposalsFrom(db: D1Database, view: Source, id: number): Promise<Proposal[]> {
	await ready(db);
	return (await db.prepare(`SELECT ${FIELDS} FROM proposals WHERE ${COLUMN[view]} = ? ORDER BY id DESC LIMIT ${FEW}`).bind(id).all<Proposal>()).results;
}

/** The newest of all, on some sites or everywhere. Its links stay out: whoever reads this may not be allowed them. */
export async function proposalsOn(db: D1Database, sites?: number[]): Promise<Proposal[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT ${FIELDS.replace("key", "CASE WHEN key IS NULL THEN NULL ELSE '' END AS key")} FROM proposals ${sites ? `WHERE site_id IN ${listOf(sites)}` : ""} ORDER BY id DESC LIMIT ${MOST}`,
		)
		.all<Proposal>();
	return results;
}

/** Delete those that ended long ago. */
export const forgetProposals = (db: D1Database, now: number): Promise<D1Result> =>
	db
		.prepare("DELETE FROM proposals WHERE ends < ?")
		.bind(addDays(new Date(now * 1000).toISOString().slice(0, 10), -KEPT_FOR))
		.run();

const STYLE = `
.offered { margin-block: 1.5rem; padding-block: 1rem; border-block: 1px solid var(--line); }
.offered p { margin: 0; }
.offered .price { font-size: 1.75rem; font-weight: 600; line-height: 1.3; }
`;

/** The page of one, exactly as it was sent. What it was made from is never read. */
export async function proposalPage(request: Request, db: D1Database, key: string, tooMany: () => Promise<boolean>, now: number): Promise<Response> {
	try {
		if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET" } });
		if (await tooMany()) return say(429, "Too many requests", "Wait a minute, then try again.");
		await ready(db);
		const one = await db.prepare("SELECT * FROM proposals WHERE key = ?").bind(key).first<Row>();
		const row = one && (await db.prepare("SELECT * FROM sites WHERE id = ?").bind(one.site_id).first<SiteRow>());
		if (!one || !row) return say(404, "There is nothing here", "Check that you have the whole link. It may have been turned off.");
		const site = toSite(row);
		const it = JSON.parse(one.words) as Words;
		const over = one.ends < dayIn(now, site.time_zone);
		const answer = it.reply_to
			? `To say yes or to ask something, write to <a href="mailto:${esc(encodeURI(it.reply_to))}">${esc(it.reply_to)}</a>.`
			: `To say yes or to ask something, answer ${esc(it.site)} the way this reached you.`;
		return page(
			200,
			`${it.site} for ${one.sponsor}`,
			`<header><p class="hint">Proposal for ${esc(one.sponsor)}, ${esc(written(dayIn(one.at, site.time_zone)))}</p><h1>Sponsor ${esc(it.site)}</h1>${paragraphs(it.note)}</header>
			${over ? `<p class="box"><strong>This proposal ended on ${esc(written(one.ends))}.</strong> It is shown as it was sent. Ask ${esc(it.site)} for a new one.</p>` : ""}
			<dl>${it.lines.map(([name, said]) => `<dt>${esc(name)}</dt><dd>${esc(said).replaceAll("\n", "<br>")}</dd>`).join("")}</dl>
			<div class="offered"><p class="price">${esc(it.price)}</p>${it.steps.length > 0 ? `<p class="hint">${it.steps.map(esc).join("<br>")}</p>` : ""}${over ? "" : `<p>It holds until ${esc(written(one.ends))}.</p>`}</div>
			${over ? "" : `<p>${it.holds ? esc(it.holds) : "Nothing is booked yet, and the days aren’t held for you."} ${answer}</p>`}
			${it.past ? `<h2>What these places did</h2><p>${esc(it.past)}</p>` : ""}
			${it.terms ? `<h2>Terms</h2>${paragraphs(it.terms)}` : ""}
			<p class="hint shown">To keep this on paper, print the page, or save it as a PDF from your browser’s print screen.</p>`,
			site,
			{ style: STYLE },
		);
	} catch (error) {
		console.error("[flight]", error);
		return say(503, "Something went wrong", "Try again in a few minutes.");
	}
}
