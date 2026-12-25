/**
 * The pages a sponsor opens: what a site offers and the form to ask for it,
 * the private page that says where a request or a booking stands, the one
 * with results only, to pass on, and the one that stops emails. They need no account and no JavaScript.
 *
 * Everything is escaped as it is written. A private page shows one request
 * and its own order, never another sponsor, a tier, a share or a problem in
 * the operator's records.
 */

import { mainOf } from "./address.ts";
import {
	acceptable,
	accept,
	type Ask,
	hashOf,
	LONGEST as LONGEST_IN,
	type Papers,
	papersOf,
	pricesTold,
	standsAt,
	type Words,
	writeWords,
} from "./agreements.ts";
import { type Held, holding, HOLDS, type Sold, type Span } from "./availability.ts";
import {
	type Answer,
	answerable,
	answersFor,
	answersOn,
	fieldOf,
	MOST_VERSIONS,
	NAMES,
	readChange,
	saidOf,
	say as answerAd,
	sentTogether,
	shownAd,
	type Wanted,
	type Word,
	wordsOf,
} from "./approvals.ts";
import { speak } from "./speaking.ts";
import { story, type Talk, talkOn, theyWrote } from "./talk.ts";
import { holds } from "./ads.ts";
import { audit, sayDue, sayGot, saySold, tellReasons, VERDICTS } from "./audit.ts";
import { readBody } from "./body.ts";
import {
	CHANNEL_KINDS,
	ONE_OF,
	type Channel,
	type Dated,
	datesFor,
	REACHED,
	readCounts,
	sayPart,
	sayTaking,
	SEVERAL,
	SHORT,
	type Spot,
	type Taking,
} from "./channels.ts";
import { CLICKS_NOTE, type Tracked, tracked } from "./clicks.ts";
import { balances, type Credit, creditsOf, sayBalance, usable } from "./credits.ts";
import { codeOf as htmlOf, frameAddress, hasCode, SANDBOX } from "./html.ts";
import { asRead, insideOf, LEFT, turnsOf } from "./days.ts";
import { FORMATS, IMAGE_KEY, SHAPE, isWebAddress, LIMITS, picturesOf, saying, served } from "./creative.ts";
import { invoicesOf } from "./invoices.ts";
import { linkAddress, type LinkKind, linksOf, newKey, orderAt } from "./links.ts";
import { stoppable, stopReports } from "./letters.ts";
import { canRenew, FOLLOWED, lapsed, missing, owing, priceIn, renewsUntil, renewTime, schedule, shared as sharedDays, SOLD } from "./orders.ts";
import { AIMS, type Page, parts } from "./pages.ts";
import { pagesFor, sayShare } from "./past.ts";
import { attemptsOf, cameBack, isPayableHere, openPayment, payAccount, type Send } from "./pay.ts";
import { ACCEPTED, ASKED_KEY, type Cut, MOST_PICTURE, MOST_SIDE, type Picture, readPicture, readPrivate, readSizes, showPicture } from "./pictures.ts";
import { addPicture, dropPicture, MOST_KEPT, type Theirs, theirsBy } from "./shelf.ts";
import { draftLink, FRAGMENT, previewToken } from "./preview.ts";
import { type Act, actsIn, redeem, tellActs } from "./acts.ts";
import { type Figure, FIGURES_NOTE, figuresOf, sayNumber } from "./figures.ts";
import { stylesOf } from "./styles.ts";
import { agreeToShow, namedOn, type Showcase, type Shown, showcaseAddress, showcaseOf, shownFor, takeDown } from "./showcase.ts";
import { GOALS_NOTE, type Outcome, outcomes, SALES, SALES_NOTE, type Teller, tellerAddress, tellerOf } from "./outcomes.ts";
import { type AdDid, adsDid, inView, fromHosts, leftOut, NOTE, percent, sum } from "./report.ts";
import {
	AHEAD,
	type Agreed,
	type Answers,
	ask,
	clean,
	cutsOf,
	DAILY,
	FORGET,
	daysOf,
	leftOf,
	pagesOf,
	heldUntil,
	isBriefed,
	isPost,
	kindsOf,
	LEAST,
	LONGEST,
	MOST_FILES,
	packageOpenings,
	packageProblems,
	readAnswers,
	sellsShare,
	sayKinds,
	sayOpenings,
	sayPost,
	saySizes,
	termsMark,
} from "./requests.ts";
import { askingPrice, isMoving, isRising, type Quote, quote, sayQuote, sayRules, works } from "./pricing.ts";
import { ready } from "./schema.ts";
import { COLOR, homeOf, type Site, type SiteRow, toSite } from "./sites.ts";
import { loadOrder, SPOTS } from "./load.ts";
import { changeBox, changePage, changeSent } from "./changing.ts";
import { known } from "./follow.ts";
import { weakSpots } from "./spots.ts";
import { isOwn as isAsSent, isWaiting, lacking, type Need, needsOf, timeLeft } from "./needs.ts";
import {
	type Code,
	type Creative,
	type Day,
	type Lately,
	lately,
	linkOf,
	type Order,
	type Package,
	type Placement,
	placeOf,
	Problem,
	type Records,
	RUNNING,
	sayLately,
	type SponsorRequest,
	readCode,
	USED_CODE,
	standing,
	siteOf,
} from "./store.ts";
import { isTaken, join, readWish, type Wish } from "./waiting.ts";
import { addDays, dayIn, isDay, span as days, written as date } from "./time.ts";
import { asWords, direction, language, listed, locale, scripted, t, told } from "./words.ts";

/** The longest form it reads, in bytes. */
const MOST_FORM = 20000;
const LONGEST_NAME = LONGEST_IN.name;
/** The same with a picture. It is more than a picture may be, so that most who send a large one are told so with their answers still there. */
const MOST_UPLOAD = 6_000_000;
/** How many of the last things about an ad are open. Earlier ones are a press away. */
const RECENT = 4;

export const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** Typed words as paragraphs. */
export const paragraphs = (words: string): string =>
	words
		.split(/\n\s*\n/)
		.filter((one) => one.trim() !== "")
		.map((one) => `<p>${esc(one.trim()).replaceAll("\n", "<br>")}</p>`)
		.join("");

/** Some days, where a sentence starts with them. */
export const span = (starts: string, ends: string): string => {
	return capital(days(starts, ends));
};
const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
export const price = (one: { amount: number | null; currency: string }): string =>
	one.amount === null ? t`Price on request` : priceIn(one.amount, one.currency);

export async function sponsorPage(
	request: Request,
	db: D1Database,
	key: string,
	link: string | undefined,
	sender: () => Promise<string>,
	tooMany: () => Promise<boolean>,
	now: number,
	bucket: R2Bucket,
	send: Send = fetch,
	/** What says the price as days are chosen (client/price.js). The router gives it. */
	pricer = "",
	/** Whether this sender tried too many codes. Each question counts as a try. */
	guessing: () => Promise<boolean> = async () => false,
	/** What cuts one picture into every size (client/cut.js). The router gives it. */
	cutter = "",
	/** What opens the website with the ad in its place (client/try.js). The router gives it. */
	trier = "",
): Promise<Response> {
	try {
		if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		return link
			? await status(request, db, key, link, now, bucket, send)
			: await offers(request, db, key, sender, now, bucket, pricer, guessing, cutter, trier);
	} catch (error) {
		console.error("[flight]", error);
		return say(503, t`Something went wrong`, t`Nothing was sent. Try again in a few minutes.`);
	}
}

/** Whether one of these pages sent it. A form on another website can't send its readers' answers here. */
export const isOwn = (request: Request): boolean => request.headers.get("Origin") === new URL(request.url).origin;
const isForm = (request: Request, kind: string): boolean => (request.headers.get("Content-Type") ?? "").startsWith(kind);

/** A form one of these pages sent, or null. */
export async function ownForm(request: Request): Promise<URLSearchParams | null> {
	const body = isOwn(request) && isForm(request, "application/x-www-form-urlencoded") ? await readBody(request, MOST_FORM) : null;
	return body && new URLSearchParams(new TextDecoder().decode(body));
}

interface Upload {
	sent: URLSearchParams;
	/** The files that came with it, each read when it is a picture. */
	pictures: (Picture | Uint8Array)[];
	/** The picture they were cut from, where the page cut them. */
	original?: Picture | null;
}

/** The same for the form that can have pictures. "large" is one that was too long to read. */
async function ownUpload(request: Request): Promise<Upload | "large" | null> {
	if (!isOwn(request) || !isForm(request, "multipart/form-data")) {
		const sent = await ownForm(request);
		return sent && { sent, pictures: [] };
	}
	const body = Number(request.headers.get("Content-Length") ?? 0) > MOST_UPLOAD ? null : await readBody(request, MOST_UPLOAD);
	if (!body) return "large";
	const form = await new Response(body, { headers: { "Content-Type": request.headers.get("Content-Type") as string } }).formData().catch(() => null);
	if (!form) return null;
	const sent = new URLSearchParams();
	const files: Uint8Array[] = [];
	let [original, size]: [Uint8Array | null, number] = [null, 0];
	for (const [name, value] of form as unknown as Iterable<[string, string | File]>) {
		if (typeof value === "string") {
			sent.append(name, value);
			size += value.length;
		} else if (name === "picture" && value.size > 0 && files.length < MOST_FILES) files.push(new Uint8Array(await value.arrayBuffer()));
		else if (name === "original" && value.size > 0) original = new Uint8Array(await value.arrayBuffer());
	}
	if (size > MOST_FORM) return null;
	return { sent, pictures: files.map((file) => readPicture(file) ?? file), original: original && small(readPicture(original)) };
}

/** A picture that isn't too large to keep, or null. */
const small = (one: Picture | null): Picture | null =>
	one && one.data.byteLength <= MOST_PICTURE && Math.max(one.width, one.height) <= MOST_SIDE ? one : null;

/** What a site offers sponsors, and what is still free of it. */
export interface Shop {
	site: Site;
	spots: Placement[];
	/** The packages that can be asked for. */
	sold: Package[];
	/** Its channels, and what is booked on them. */
	dated: Dated;
	/** Its discount codes that are on. They are told to nobody. */
	codes: Code[];
	today: string;
	/** The first days a package can start, on some pages. */
	open: (one: Package, pages: string[]) => Span[];
	/** The same in words, or empty when every day can be chosen. */
	when: (one: Package, pages: string[]) => string;
	/** How much of each day of a package is still free from a first day on, on some pages, in percent. */
	left: (one: Package, pages: string[], starts: string) => number[];
	/** What its placements did lately, for the packages that say so. */
	did: Map<number, Lately>;
}

/** Read what a site offers, or null when there is no such site. Whether it is open to sponsors is for the caller to ask. */
export async function shopOf(db: D1Database, key: string, now: number): Promise<Shop | null> {
	await ready(db);
	const its = "(SELECT id FROM sites WHERE key = ?)";
	// The bookings that aren't over yet. A day's slack covers every time zone.
	const since = addDays(new Date(now * 1000).toISOString().slice(0, 10), -1);
	const [sites, placements, packages, booked, coded, channels, spotted] = await db.batch([
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		db.prepare(`SELECT * FROM placements WHERE site_id = ${its} ORDER BY name`).bind(key),
		db.prepare(`SELECT * FROM packages WHERE enabled = 1 AND site_id = ${its} ORDER BY id`).bind(key),
		db
			.prepare(
				`SELECT f.id, f.order_id, f.placement_id, o.sponsor_id, o.kind, o.status, o.held_until, o.renew_days, ${FOLLOWED} AS followed, f.tier, f.voice, f.enabled, f.starts, f.ends, o.starts AS order_starts, o.ends AS order_ends, ${AIMS.map((name) => `f.${name}`).join(", ")}
				FROM flights f JOIN orders o ON o.id = f.order_id
				WHERE f.placement_id IN (SELECT id FROM placements WHERE site_id = (SELECT id FROM sites WHERE key = ?1)) AND f.enabled = 1 AND ${SOLD("f.tier")} AND o.status IN (${HOLDS.map((one) => `'${one}'`).join(", ")})
					AND (f.ends = '' OR f.ends >= ?2) AND (o.ends = '' OR o.ends >= ?2)`,
			)
			.bind(key, since),
		db.prepare(`SELECT c.*, ${USED_CODE} AS used FROM codes c WHERE c.enabled = 1 AND c.site_id = ${its}`).bind(key),
		db.prepare(`SELECT * FROM channels WHERE site_id = ${its} ORDER BY name`).bind(key),
		db.prepare(`${SPOTS} AND m.site_id = (SELECT id FROM sites WHERE key = ?2)`).bind(since, key),
	]);
	const site = (sites.results as SiteRow[]).map(toSite)[0];
	if (!site) return null;
	await speak(site);
	const today = dayIn(now, site.time_zone);
	const spots = placements.results as Placement[];
	const dated: Dated = { channels: channels.results as unknown as Channel[], spots: spotted.results as unknown as Spot[] };
	const sold = (packages.results as Package[]).filter((one) => packageProblems(one, spots, today, dated.channels).length === 0);
	const bookings: Held[] = holding(booked.results as Sold[], today);
	const open = (one: Package, pages: string[]) => packageOpenings(one, pages, spots, bookings, today, dated);
	const when = (one: Package, pages: string[]) => sayOpenings(open(one, pages), today, heldUntil(one, pages, spots, bookings, today, dated));
	const left = (one: Package, pages: string[], starts: string) => leftOf(one, pages, starts, spots, bookings);
	const told = sold.filter((one) => one.history);
	const did = told.length > 0 ? await lately(db, today, site.id, pagesFor(told)) : new Map<number, Lately>();
	return { site, spots, dated, sold, today, open, when, left, did, codes: coded.results as Code[] };
}

async function offers(
	request: Request,
	db: D1Database,
	key: string,
	sender: () => Promise<string>,
	now: number,
	bucket: R2Bucket,
	pricer: string,
	guessing: () => Promise<boolean>,
	cutter: string,
	trier: string,
): Promise<Response> {
	const shop = await shopOf(db, key, now);
	if (!shop?.site.enabled || !shop.site.selling) return say(404, t`There is no page here`, t`This site isn’t taking requests from sponsors.`);
	const { site, spots, sold, today, open, codes } = shop;
	const url = new URL(request.url);
	const terms = await termsMark(site.terms);
	const from = url.searchParams.get("price");
	if (from !== null && request.method !== "POST") {
		const typed = readCode(url.searchParams.get("code") ?? "");
		const tired = typed !== "" && (await guessing());
		const code = tired ? undefined : codeOf(shop, from, typed);
		const said = quoted(shop, from, url.searchParams.get("starts") ?? "", url.searchParams.get("page") ?? "", code);
		const problem = typed === "" || code ? "" : told(tired ? TIRED : NO_CODE);
		const starts = url.searchParams.get("starts") ?? "";
		const lines = sayChoice(shop, from, starts, said);
		return Response.json(lines.length > 0 ? { quoted: said ? markOf(shop, from, starts, said) : "", lines, ...(problem && { problem }) } : null, {
			headers: { "Cache-Control": "no-store" },
		});
	}
	// Where an ad that is being typed can be seen. Nothing of the ad is asked for, and nothing is written.
	const tried = url.searchParams.get("try");
	if (tried !== null && request.method !== "POST") {
		const one = sold.find((each) => String(each.id) === tried);
		if (!site.tries || !one) return Response.json({}, { status: 404, headers: { "Cache-Control": "no-store" } });
		const places = spots
			.filter((spot) => parts(one.placements).includes(String(spot.id)))
			.map((spot) => ({ key: spot.key, formats: parts(spot.formats), sizes: parts(spot.sizes) }));
		const picked = url.searchParams.get("page") ?? "";
		const keys = parts(one.pages).filter((page) => !one.choose || page === picked || picked === "");
		return Response.json(places.length > 0 ? { address: await draftLink(db, site, keys, now), places } : {}, { headers: { "Cache-Control": "no-store" } });
	}
	const joining = (code: number, wish: Partial<Wish>, wrong: Partial<Wish>, why = "") =>
		page(code, t`Sponsor ${site.name}`, offerForm(shop, {}, {}, newKey(), "", terms, { wish, problems: wrong, why }), site, {
			script: codes.length > 0 || sold.some(isChanging) ? pricer : "",
		});
	const cuts = sold.some((one) => pictured(one, spots)) ? cutter : "";
	const tries = canTry(shop) ? trier : "";
	const show = (code: number, filled: Partial<Answers>, problems: Partial<Answers>, form: string, wrong = "", theirs: Theirs | null = null, mine = "") =>
		page(code, t`Sponsor ${site.name}`, offerForm(shop, filled, problems, form, wrong, terms, undefined, theirs, mine), site, {
			script: (codes.length > 0 || sold.some(isChanging) ? pricer : "") + cuts + tries,
			style: cuts && CUTTER,
		});

	if (request.method !== "POST" && url.searchParams.has("listed"))
		return page(
			200,
			t`You’re on the list`,
			`<h1>${t`You’re on the list`}</h1><p>${t`If your days come free and it is your turn, ${esc(site.name)} can write to you. Nothing is booked, and you pay nothing.`}</p><p><a href="/${site.key}/sponsor">${t`Back to what is on offer`}</a></p>`,
			site,
		);
	if (request.method !== "POST") {
		const theirs = await theirsBy(db, url.searchParams.get("with") ?? "", now);
		return show(200, { ...(theirs && again(theirs, url.searchParams.get("ad"))), ...begun(url.searchParams) }, {}, newKey(), "", theirs);
	}

	// Where no package takes a picture, none is read.
	const upload = sold.some((one) => pictured(one, spots))
		? await ownUpload(request)
		: await ownForm(request).then((sent): Upload | null => sent && { sent, pictures: [] });
	if (upload === "large")
		return say(
			413,
			t`That is too large`,
			t`Nothing was sent. Go back and choose a picture of up to ${MOST_PICTURE / 1_000_000} MB. Your answers are still there.`,
		);
	if (!upload) return say(400, t`That couldn’t be sent`, t`Go back, reload the page and try again.`);
	const { sent, pictures, original } = upload;
	if (sent.has("wanted")) {
		const { wish, problems, wanted, page: picked } = readWish(sent, sold, open, today);
		if (!wanted || Object.keys(problems).length > 0) return joining(422, wish, problems);
		if (sent.get("fax")) return joining(422, wish, {}, t`That couldn’t be sent. If your browser filled in the form for you, type your answers instead.`);
		if (!(await join(db, site, wanted, picked, wish, await sender(), now)))
			return joining(429, wish, {}, t`The list is full, or more than ${DAILY} came from your network today. Try again tomorrow.`);
		return new Response(null, { status: 303, headers: { Location: `/${site.key}/sponsor?listed`, "Cache-Control": "no-store" } });
	}
	// One of their own pictures, chosen again. The page sends the sizes it cut from it. Without its script, it goes as it is.
	const theirs = await theirsBy(db, sent.get("with") ?? "", now);
	const mine = theirs?.pictures.find((one) => String(one.id) === sent.get("mine"));
	const whole = mine && pictures.length === 0 ? await readPrivate(bucket, mine.img) : null;
	const { answers, problems, used } = readAnswers(sent, sold, spots, today, open, terms, whole ? [whole] : pictures);
	const form = sent.get("form") ?? "";
	const retry = (code: number, problems: Partial<Answers>, form: string, wrong = "") =>
		show(code, answers, problems, form, wrong, theirs, String(mine?.id ?? ""));
	answers.code = readCode(sent.get("code") ?? "").slice(0, 40);
	const tired = answers.code !== "" && (await guessing());
	const code = answers.code === "" || tired ? undefined : (codeOf(shop, answers.package, answers.code) ?? (await usedBy(db, shop, form, answers.code)));
	if (answers.code !== "" && !code) problems.code = told(tired ? TIRED : NO_CODE);
	if (Object.keys(problems).length > 0) return retry(422, problems, /^[a-f0-9]{32}$/.test(form) ? form : newKey());
	// People never see this field, and programs fill in everything.
	if (sent.get("fax")) return retry(422, {}, newKey(), t`That couldn’t be sent. If your browser filled in the form for you, type your answers instead.`);
	const chosen = sold.find((one) => String(one.id) === answers.package) as Package;
	// Nobody asks for something at a price they haven't seen. What the form says it was is only compared with the real one.
	const its = quoted(shop, answers.package, answers.starts, answers.page, code);
	const read = sent.get("quoted") ?? "";
	if (its && read !== markOf(shop, answers.package, answers.starts, its) && (read.startsWith(`${chosen.id} `) || its.total !== askingPrice(chosen).amount))
		return retry(
			409,
			{},
			form,
			t`On these days it costs ${priceIn(its.total, its.currency)}. Nothing was sent yet. To ask for it at this price, send it again.`,
		);
	const focus = /^\d{1,3} \d{1,3}$/.test(sent.get("focus") ?? "") ? (sent.get("focus") as string) : "";
	const file = used.length > 0 ? { bucket, pictures: used, original, focus } : undefined;
	const made = await ask(
		db,
		site,
		chosen,
		answers,
		form,
		await sender(),
		await mainOf(db, url.origin),
		now,
		spots,
		file,
		pastOf(chosen, shop.did, today),
		code,
		freeOn(shop, chosen, answers.page, answers.starts),
		theirs?.sponsor.id,
		shop.dated,
	);
	// Someone else had the last use of the code in the meantime.
	if (!made && code && !codeOf((await shopOf(db, key, now)) ?? shop, answers.package, answers.code)) return retry(422, { code: told(NO_CODE) }, form);
	if (!made) return retry(429, {}, form, t`Too many requests are waiting, or more than ${DAILY} came from your network today. Try again tomorrow.`);
	return new Response(null, { status: 303, headers: { Location: `/${site.key}/sponsor/${made}`, "Cache-Control": "no-store" } });
}

/** Whether the form offers to show the ad on the website: only for ads that have a place there. */
const canTry = ({ site, sold }: Shop): boolean => site.tries && sold.some((one) => one.placements !== "");

/** What a package costs from some first day on, or null when it can't be said. */
function quoted(shop: Shop, id: string, starts: string, picked: string, code?: Code): Quote | null {
	const { sold, today } = shop;
	const one = sold.find((each) => String(each.id) === id);
	if (one?.offers_until !== "" || !isDay(starts) || starts <= today || starts > addDays(today, AHEAD)) return null;
	// How much is free depends on the page, so it waits for that.
	if (isRising(one) && one.choose && !parts(one.pages).includes(picked)) return null;
	const its = daysOf(one, starts);
	return quote(one, its, today, code, freeOn(shop, one, picked, starts));
}

/** How much of its days is free, where its price depends on that. */
const freeOn = ({ left }: Shop, one: Package, picked: string, starts: string): number[] => (isRising(one) ? left(one, pagesOf(one, picked), starts) : []);

/** What a package costs before anyone chose a day, as the page and the media kit say it. */
export function asking(one: Package): string {
	const its = askingPrice(one);
	if (one.offers_until === "") return price(its);
	return its.amount === null ? t`Make an offer` : t`Offers from ${price(its)}`;
}

/** What is wrong with a code, and never why: that would tell which ones there are. */
const NO_CODE = asWords("This code doesn’t work.");
const TIRED = asWords("Too many tries. Wait a minute, then try the code again.");

/** The code with that word, where it works for a package today. */
function codeOf({ codes, sold, today }: Shop, id: string, typed: string): Code | undefined {
	const one = sold.find((each) => String(each.id) === id);
	return one && codes.find((code) => code.code === typed && works(code, one, today));
}

/** The code a form was already sent with, which may have been its last use. Sent again, it is the same request. */
async function usedBy(db: D1Database, { codes }: Shop, form: string, typed: string): Promise<Code | undefined> {
	const code = codes.find((one) => one.code === typed);
	if (!code || form === "") return undefined;
	return (await db.prepare("SELECT 1 FROM sponsor_requests WHERE form = ? AND code_id = ?").bind(form, code.id).first()) ? code : undefined;
}

/** Whether what the form says of a package depends on the days: its price, or its dates in channels. */
const isChanging = (one: Package): boolean => isMoving(one) || one.channels !== "";

/** The dates a package would get in channels from some first day on. */
function datesIn({ sold, dated, today }: Shop, id: string, starts: string): Taking[] {
	const one = sold.find((each) => String(each.id) === id);
	return one?.channels && isDay(starts) && starts > today && starts <= addDays(today, AHEAD) ? (datesFor(one, starts, dated, today) ?? []) : [];
}

/** A price as a form remembers which one was read, for which package, and with which dates. */
const markOf = (shop: Shop, id: string, starts: string, { total, currency }: Quote): string =>
	[id, total, currency, ...datesIn(shop, id, starts).map((one) => one.day)].join(" ");

/** What is chosen, line by line: its price first, and the dates it gets. */
const sayChoice = (shop: Shop, id: string, starts: string, its: Quote | null): string[] => [
	...(its ? sayPrice(its) : []),
	...sayTaking(datesIn(shop, id, starts), shop.dated.channels),
];

/** A price for some days, line by line, the price itself first. */
const sayPrice = (one: Quote): string[] => [t`On these days: ${priceIn(one.total, one.currency)}`, ...sayQuote(one)];

/** Whether a sponsor can send a picture for a package. */
const pictured = (one: Package, spots: Placement[]): boolean => kindsOf(one, spots).formats.some((format) => format !== "text");

/** What the form fills in for a sponsor who was here before: their name, and the words of one of their ads. */
function again({ sponsor, ads }: Theirs, chosen: string | null): Partial<Answers> {
	const ad = ads.find((one) => String(one.id) === chosen);
	const { format, title, desc, ctatext, url, alt } = ad ?? {};
	return { sponsored: ad?.sponsored || sponsor.name, website: sponsor.website, ...(ad && { format, title, desc, ctatext, url, alt }) };
}

/** What a link to the form fills in already, such as an ad tried on the media kit (kit.ts). It is only typed in: nothing is checked or sent before the button is pressed. */
function begun(given: URLSearchParams): Partial<Answers> {
	const its = given.get("package") ?? "";
	const filled: Partial<Answers> = { package: its, page: given.get(`page-${its}`) ?? "" };
	if (given.has("format")) filled.format = given.get("format") ?? "";
	for (const name of ["sponsored", "title", "desc", "ctatext"] as const)
		if (given.has(name)) filled[name] = clean(given.get(name) ?? "").slice(0, LONGEST[name]);
	return filled;
}

/** What a package's placements did lately, in the words a sponsor reads, or empty where it doesn't say so. */
function pastOf(one: Package, did: Shop["did"], today: string): string {
	if (!one.history || one.placements === "") return "";
	const some = parts(one.placements).map((id) => did.get(Number(id)));
	return [sayShare(one, did, today), sayLately(some, one.pages !== "")].filter(Boolean).join(" ");
}

/** What a package is, line by line, as HTML: how an offer goes, where and how long, the kinds of ad, when it is free, when it is paid, and what its placements did. */
export function telling(
	one: Package,
	{ site, spots, dated, today, when, did }: Shop,
): Record<"offer" | "what" | "takes" | "free" | "rules" | "pays" | "renews" | "about" | "did", string> {
	const where = spots.filter((spot) => parts(one.placements).includes(String(spot.id))).map((spot) => spot.name);
	const names = pageNames(site, parts(one.pages)).map((each) => each.name);
	// With the whole page, nobody else is on it. The share says how often that is.
	const offers = one.offers_until !== "";
	const part =
		offers && sellsShare(one)
			? t`in up to ${one.voice}% of the views, as you offer${one.whole ? t`, each time with the whole page to yourself` : ""}`
			: one.voice === 100
				? t`with no other sponsor ${one.whole ? t`anywhere on the page` : t`beside you`}`
				: `${one.voice > 0 ? t`in ${one.voice}% of the views` : t`taking turns with other sponsors`}${one.whole ? t`, each time with the whole page to yourself` : ""}`;
	const on = one.choose ? t`, on one page you pick` : names.length > 0 ? t`, on ${names.join(", ")}` : "";
	const placed = where.length > 0 ? t`${count(one.days)} in ${where.join(", ")}${on}, ${part}` : "";
	const made = told(ONE_OF[one.post]);
	const posted = [
		...(made ? [t`${made} for the first day, made with you`] : []),
		...readCounts(one.channels).flatMap(({ channel, dates }) => {
			const its = dated.channels.find((each) => each.id === channel);
			return its ? [sayPart(its, dates)] : [];
		}),
	];
	const full = one.choose ? "" : when(one, parts(one.pages));
	const free = full && offers && sellsShare(one) && one.voice > 1 ? t`with ${one.voice}% of the views, ${full}. A smaller share may fit on more days` : full;
	const { formats, sizes } = kindsOf(one, spots);
	return {
		offer: offers
			? esc(
					t`Send your offer by ${date(one.offers_until)}: your days, ${sellsShare(one) ? t`your share of the views and ` : ""}your price. ${site.name} chooses after that. Only they see your offer, and nobody is told about anyone else’s.`,
				)
			: "",
		what: esc(capital([placed, ...posted].filter(Boolean).join(t`, and `))),
		takes: formats.length > 0 ? esc(t`Takes ${sayKinds(formats, sizes)}`) : "",
		free: esc(capital(free)),
		rules: offers ? "" : esc(sayRules(one)),
		pays: one.prepaid && one.amount !== null ? t`You pay once your request is accepted, and your ad runs once it is paid.` : "",
		renews:
			one.placements !== "" && renewTime(one.days, one.renew_days) > 0
				? t`Near your last day you have ${count(renewTime(one.days, one.renew_days))} to renew before others are offered the days after yours.`
				: "",
		about: esc(one.about).replaceAll("\n", "<br>"),
		did: esc(pastOf(one, did, today)),
	};
}

/** What someone typed to join the waiting list, when it couldn't be kept. */
interface Joining {
	wish: Partial<Wish>;
	problems: Partial<Wish>;
	why: string;
}

/** The form for the waiting list, where some days of a package can't be chosen. It stays folded until someone wants it. */
function waitingForm({ site, sold, open, today }: Shop, joining?: Joining): string {
	const { wish = {}, problems = {}, why = "" } = joining ?? {};
	const some = sold.flatMap((one) =>
		(one.choose ? pageNames(site, parts(one.pages)) : [null])
			.filter((page) => isTaken(one, open(one, page ? [page.key] : parts(one.pages)), today))
			.map((page) => ({ value: `${one.id}${page ? ` ${page.key}` : ""}`, name: `${one.name}${page ? t`, on ${page.name}` : ""}` })),
	);
	if (some.length === 0 && !joining) return "";
	const marks = (name: keyof Wish) => (problems[name] ? ` aria-invalid="true" aria-describedby="${name}-problem"` : "");
	const problem = (name: keyof Wish) => (problems[name] ? `<p class="problem" id="${name}-problem">${esc(problems[name])}</p>` : "");
	const only = some.length === 1 ? some[0].value : "";
	return `<details class="waiting"${joining ? " open" : ""}><summary>${t`Are the days you want taken? Join the waiting list`}</summary>
		${why ? `<p class="problem box" role="alert">${esc(why)}</p>` : ""}
		<p>${t`Nothing is booked, and you don’t send an ad yet. ${esc(site.name)} can write to you if the days come free and it is your turn.`}</p>
		<form method="post" action="/${site.key}/sponsor">
			<div class="field"><label for="wanted">${t`What you want`}</label>${problem("wanted")}
				<select id="wanted" name="wanted" required${marks("wanted")}><option value="">${t`Choose one`}</option>${some
					.map((one) => `<option value="${esc(one.value)}"${(wish.wanted || only) === one.value ? " selected" : ""}>${esc(one.name)}</option>`)
					.join("")}</select></div>
			<div class="field"><label for="from">${t`First day`}</label>${problem("from")}
				<input id="from" name="from" type="date" min="${addDays(today, 1)}" max="${addDays(today, AHEAD)}" value="${esc(wish.from ?? "")}" required${marks("from")}></div>
			<div class="field"><label for="address">${t`Your email`}</label><p class="hint">${t`Only ${esc(site.name)} sees it. It is deleted at the latest ${FORGET} days after that first day`}</p>${problem("address")}
				<input id="address" name="address" type="email" autocomplete="email" maxlength="${LONGEST.email}" value="${esc(wish.address ?? "")}" required${marks("address")}></div>
			<div class="unseen" aria-hidden="true"><label>${t`Leave this empty`} <input name="fax" tabindex="-1" autocomplete="off"></label></div>
			<button>${t`Join the waiting list`}</button>
		</form></details>`;
}

function offerForm(
	shop: Shop,
	filled: Partial<Answers>,
	problems: Partial<Answers>,
	form: string,
	wrong: string,
	terms: string,
	joining?: Joining,
	theirs: Theirs | null = null,
	mine = "",
): string {
	const { site, spots, sold, today, when, codes } = shop;
	const intro = `<header><h1>${t`Sponsor ${esc(site.name)}`}</h1>${paragraphs(site.pitch) || `<p>${t`Choose a package, write your ad and send it. ${esc(site.name)} looks at every request before anything runs.`}</p>`}</header>`;
	if (sold.length === 0) return `${intro}<p>${t`Nothing is on offer right now.`}</p>`;

	const kinds = sold.map((one) => kindsOf(one, spots));
	const offered = Object.keys(FORMATS).filter((format) => kinds.some((one) => one.formats.includes(format)));
	const pictures = offered.some((format) => format !== "text");
	const banners = [...new Set(kinds.flatMap((one) => one.sizes))];
	const format = filled.format && offered.includes(filled.format) ? filled.format : (offered[0] ?? "text");
	// What only some kinds of ad have. The page hides the others, and the server says when one is missing.
	const adless = sold.some(isPost);
	const some = (name: string) => (offered.length > 1 || adless) && ["title", "desc", "ctatext", "alt", "picture"].includes(name);
	const value = (name: keyof Answers) => esc(filled[name] ?? "");
	const marks = (name: keyof Answers, hint: string) => {
		const said = [hint && `${name}-hint`, problems[name] && `${name}-problem`].filter(Boolean).join(" ");
		return `${said ? ` aria-describedby="${said}"` : ""}${problems[name] ? ' aria-invalid="true"' : ""}`;
	};
	const problem = (name: keyof Answers) => (problems[name] ? `<p class="problem" id="${name}-problem">${esc(problems[name])}</p>` : "");
	const field = (
		name: Exclude<keyof Answers, "package" | "page" | "agree" | "format" | "picture" | "price" | "share">,
		label: string,
		hint = "",
		more = 'type="text"',
	) => `<div class="field ${name}">
			<label for="${name}">${label}</label>
			${hint ? `<p class="hint" id="${name}-hint">${hint}</p>` : ""}${problem(name)}
			${name === "desc" || name === "note" || name === "brief" ? `<textarea id="${name}" name="${name}" rows="${name === "brief" ? 5 : 3}" maxlength="${LONGEST[name]}"${marks(name, hint)}${name === "note" || (name === "brief" ? !sold.every(isBriefed) : some(name) || format !== "text") ? "" : " required"}>${value(name)}</textarea>` : `<input id="${name}" name="${name}" ${more} value="${value(name)}"${name in LONGEST ? ` maxlength="${LONGEST[name as keyof typeof LONGEST]}"` : ""}${marks(name, hint)}${some(name) || name === "code" ? "" : " required"}>`}
		</div>`;
	/** What few people fill in is one line, until it is wanted or something is in it. */
	const optional = (name: keyof Answers, title: string, drawn: string) =>
		`<details class="more"${filled[name] || problems[name] ? " open" : ""}><summary>${title}</summary>${drawn}</details>`;
	const only = sold.length === 1 ? String(sold[0].id) : "";
	const choice = (one: Package) => {
		const { offer, what, takes, free, rules, pays, renews, about, did } = telling(one, shop);
		const hint = (words: string) => (words ? `<span class="hint">${words}</span>` : "");
		return `<label class="package">
				<input type="radio" name="package" value="${one.id}"${isBriefed(one) ? " data-post" : ""}${isPost(one) ? " data-alone" : ""}${pictures ? ` data-cuts="${esc(JSON.stringify(cutsOf(one, spots)))}"` : ""}${(filled.package || only) === String(one.id) ? " checked" : ""} required${marks("package", "")}>
				<span><span class="named"><strong>${esc(one.name)}</strong> <b>${esc(asking(one))}</b></span>
				${[hint(what), hint(offer), pictures ? hint(takes) : "", hint(free), hint(rules), hint(pays), hint(renews), about && `<span>${about}</span>`, hint(did)].filter(Boolean).join("\n\t\t\t\t")}</span>
			</label>`;
	};
	/** The pages to pick from, each with when it is free. Its package is chosen above. */
	const pick = (one: Package) => {
		const its = pageNames(site, parts(one.pages));
		const wrong = filled.package === String(one.id) && problems.page;
		return `<div class="field">
				<label for="page-${one.id}">${t`Page, for ${esc(one.name)}`}</label>
				${wrong ? problem("page") : ""}
				<select id="page-${one.id}" name="page-${one.id}"${wrong ? ' aria-invalid="true" aria-describedby="page-problem"' : ""}>
					<option value="">${t`Choose a page`}</option>
					${its
						.map(({ key, name }) => {
							const said = when(one, [key]);
							const picked = filled.package === String(one.id) && filled.page === key;
							return `<option value="${esc(key)}"${picked ? " selected" : ""}>${esc(name)}${said ? ` (${esc(said)})` : ""}</option>`;
						})
						.join("")}
				</select>
			</div>`;
	};
	/** What an offer for a package says besides its days. */
	const offering = (one: Package) => {
		const { amount, currency } = askingPrice(one);
		const chosen = (filled.package || only) === String(one.id);
		const box = (name: "price" | "share", label: string, hint: string, value: string, mode: string) => {
			const wrong = chosen && problems[name];
			return `<div class="field">
				<label for="${name}-${one.id}">${esc(label)}</label>
				<p class="hint" id="${name}-${one.id}-hint">${esc(hint)}</p>${wrong ? problem(name) : ""}
				<input id="${name}-${one.id}" name="${name}-${one.id}" type="text" inputmode="${mode}" maxlength="14" value="${esc((chosen && filled[name]) || value)}" aria-describedby="${name}-${one.id}-hint${wrong ? ` ${name}-problem" aria-invalid="true` : ""}"${only ? " required" : ""}>
			</div>`;
		};
		return `${sellsShare(one) ? box("share", t`Share of the views, in percent, for ${one.name}`, t`From 1 to ${one.voice}`, String(one.voice), "numeric") : ""}${box("price", t`Your price in ${one.currency}, for ${one.name}`, t`For all of it together${amount === null ? "" : t`, from ${priceIn(amount, currency)} on`}`, "", "decimal")}`;
	};
	const uploading = (offered: string[], sizes: string[]) => `<div class="field picture">
					${mineOf(theirs, mine)}
					<label for="picture">${t`Picture`}</label>
					<p class="hint" id="picture-hint"><span data-plain>${[
						t`A PNG, JPEG, GIF or WebP of up to 2 MB.`,
						...(offered.includes("image")
							? [
									`<span class="for-image">${t`For an image ad, 1200 × 628 is best: at least ${LEAST.width} × ${LEAST.height}, and what isn’t ${SHAPE} times as wide as it is high is cut off.`}</span>`,
								]
							: []),
						...(sizes.length > 0
							? [
									`<span class="for-banner">${t`For a banner, exactly ${esc(saySizes(sizes))}${sizes.length > 1 ? t`, as its package says` : ""}, or twice that for sharp screens.${sizes.length > 1 ? t` You can choose several files at once, one for each size.` : ""}`}</span>`,
								]
							: []),
					].join(
						" ",
					)}</span> ${t`Only ${esc(site.name)} sees it until your request is accepted.`}</p>${problem("picture") || (count > 0 || wrong ? `<p class="problem">${t`Choose your picture again. Browsers don’t keep it.`}</p>` : "")}
					<input id="picture" name="picture" type="file" accept="${ACCEPTED}"${sizes.length > 0 ? " multiple" : ""}${marks("picture", "yes")}${some("picture") || theirs?.pictures.length ? "" : " required"}>
				</div>
				${field("alt", t`What the picture shows`, t`For people who can’t see it. Say any words that are in it`)}`;
	const count = Object.keys(problems).length;
	const its = quoted(
		shop,
		filled.package || only,
		filled.starts ?? "",
		filled.page ?? "",
		problems.code ? undefined : codeOf(shop, filled.package || only, filled.code ?? ""),
	);
	const said = sayChoice(shop, filled.package || only, filled.starts ?? "", its);
	return `${intro}
		${count > 0 || wrong ? `<p class="problem box" role="alert">${esc(wrong || (count === 1 ? t`One answer needs a change. Nothing was sent yet.` : t`${count} answers need a change. Nothing was sent yet.`))}</p>` : ""}
		<form method="post" action="/${site.key}/sponsor"${pictures ? ' enctype="multipart/form-data"' : ""}>
			<input type="hidden" name="form" value="${esc(form)}">${theirs ? `<input type="hidden" name="with" value="${theirs.key}">` : ""}
			<fieldset${marks("package", "")}><legend>${t`Package`}</legend>${problem("package")}${sold.map((one) => choice(one) + (one.choose ? pick(one) : "") + (one.offers_until ? offering(one) : "")).join("")}</fieldset>
			${field("starts", t`First day`, "", `type="date" min="${addDays(today, 1)}" max="${addDays(today, AHEAD)}"`)}
			${codes.length > 0 || filled.code ? optional("code", t`Add a discount code`, field("code", t`Discount code (optional)`, "", 'type="text" autocomplete="off" autocapitalize="characters" spellcheck="false"')) : ""}
			<p class="problem" data-code hidden></p>
			<input type="hidden" name="quoted" value="${its ? markOf(shop, filled.package || only, filled.starts ?? "", its) : ""}">
			<p class="box quote" data-quote role="status"${said.length > 0 ? "" : " hidden"}>${
				said.length > 0 ? said.map((line, at) => (at === 0 ? `<strong>${esc(line)}</strong>` : `<span>${esc(line)}</span>`)).join("") : ""
			}</p>
			${sold.some(isBriefed) ? `<fieldset class="brief"><legend>${t`What is made with you`}</legend>${field("brief", t`What it should be about`, t`The points you want in it, and who it is for. ${esc(site.name)} makes it with you`)}</fieldset>` : ""}
			<fieldset><legend>${offered.length > 0 ? `<span class="for-ad">${t`Your ad`}</span><span class="for-post">${t`Your business`}</span>` : t`Your business`}</legend>
				<p class="hint for-ad">${t`Readers see it under the word “${esc(site.label)}”.`}</p>
				${
					offered.length > 1
						? `<div class="field kinds" role="radiogroup" aria-label="${t`Kind of ad`}"${marks("format", "")}>${problem("format")}${offered
								.map(
									(one) =>
										`<label class="agree"><input type="radio" name="format" value="${one}"${one === format ? " checked" : ""}> <span><b>${esc(told(FORMATS[one]))}</b>: ${told(KINDS[one])}</span></label>`,
								)
								.join("")}</div>`
						: `<input type="hidden" name="format" value="${format}">${problem("format")}`
				}
				${field("sponsored", t`Business name, as readers see it`, t`Up to ${LIMITS.sponsored} characters`, 'type="text" autocomplete="organization"')}
				${pictures ? uploading(offered, banners) : ""}
				${offered.includes("image") ? field("title", t`Headline`, t`Up to ${LIMITS.title} characters`) : ""}
				${offered.some((one) => one !== "banner") ? field("desc", offered.includes("text") ? t`Message${offered.includes("image") ? ` <span class="for-image">${t`(optional)`}</span>` : ""}` : t`Message (optional)`, t`Up to ${LIMITS.desc} characters`) : ""}
				${offered.some((one) => one !== "banner") ? field("ctatext", t`Link text`, t`Up to ${LIMITS.ctatext} characters, such as “Start a free trial”`) : ""}
				${field("url", t`Address it opens`, "", 'type="url" placeholder="https://" inputmode="url"')}
				${canTry(shop) ? see() : ""}
			</fieldset>
			<fieldset><legend>${t`About you`}</legend>
				<p class="hint">${t`Only ${esc(site.name)} sees this.`}</p>
				${field("website", t`Your website`, "", 'type="url" placeholder="https://" autocomplete="url"')}
				${field("email", t`Email`, "", 'type="email" autocomplete="email"')}
				${optional("note", t`Add a note`, field("note", t`Anything else? (optional)`))}
			</fieldset>
			${
				site.terms
					? `<fieldset><legend>${t`Terms`}</legend>
				<div class="box terms" tabindex="0" role="region" aria-label="${t`Terms`}">${paragraphs(site.terms)}</div>
				${problem("agree")}
				<label class="agree"><input type="checkbox" name="agree" value="${terms}"${filled.agree === terms ? " checked" : ""} required${marks("agree", "")}> <span>${t`I accept these terms for my business.`}</span></label>
			</fieldset>`
					: ""
			}
			<div class="unseen" aria-hidden="true"><label>${t`Leave this empty`} <input name="fax" tabindex="-1" autocomplete="off"></label></div>
			<p>${t`Sending this isn’t a purchase. ${esc(site.name)} will look at it, and the next page is where you see the answer.`}</p>
			<button>${t`Send request`}</button>
		</form>
		${waitingForm(shop, joining)}`;
}

/** Shows the ad on the website before it is sent (client/try.js), which also shows these. */
const see = (): string => `<div class="field for-ad" data-try hidden>
					<p class="hint" id="try-hint">${t`Your ad as it is now, on the website itself. Only you see it, and nothing is sent yet.`}</p>
					<p><button type="button" class="quiet" data-width="full" aria-describedby="try-hint">${t`See it on the website`}</button> <button type="button" class="quiet" data-width="phone" aria-describedby="try-hint">${t`On a phone’s width`}</button></p>
					<p class="problem" role="status"></p>
				</div>`;

/** The pictures a sponsor keeps, to choose one of again. */
const mineOf = (theirs: Theirs | null, chosen: string): string =>
	theirs === null || theirs.pictures.length === 0
		? ""
		: `<div class="mine" role="radiogroup" aria-label="${t`Your pictures`}">
					<label><input type="radio" name="mine" value=""${chosen === "" ? " checked" : ""}> <span>${t`A new one`}</span></label>${theirs.pictures
						.map(
							(one) =>
								`<label><input type="radio" name="mine" value="${one.id}"${chosen === String(one.id) ? " checked" : ""} data-src="${theirs.page}?own=${one.id}"> <span><img src="${theirs.page}?own=${one.id}" alt="${esc(one.name || t`Your picture of ${one.img_width} × ${one.img_height}`)}" loading="lazy"></span></label>`,
						)
						.join("")}
				</div>`;

/** The kinds of ad, in a sponsor's words. */
export const KINDS: Record<string, string> = asWords({
	text: "a message and a link",
	image: "a picture with a headline, a message and a link",
	banner: "one picture that is the whole ad",
});

/** Some page keys with the names the site gave them. */
export const pageNames = (site: Site, keys: string[]): Page[] => keys.map((key) => site.pages.find((one) => one.key === key) ?? { key, name: key });

/** Where a request stands, as a heading and a sentence. */
interface Stage {
	is: string;
	/** Whether nothing more comes of it. */
	over?: boolean;
	means: string;
}

async function status(request: Request, db: D1Database, key: string, link: string, now: number, bucket: R2Bucket, send: Send): Promise<Response> {
	await ready(db);
	const url = new URL(request.url);
	const [requests, sites, links] = await db.batch([
		db.prepare("SELECT * FROM sponsor_requests WHERE key = ?").bind(link),
		db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
		db.prepare("SELECT key FROM order_links WHERE kind = 'order' AND order_id = (SELECT order_id FROM sponsor_requests WHERE key = ?)").bind(link),
	]);
	const one = (requests.results as SponsorRequest[])[0];
	const site = (sites.results as SiteRow[]).map(toSite)[0];
	// Once it is booked, this is the order's link, which can be replaced or turned off.
	await speak(site);
	const replaced = (links.results as { key: string | null }[]).some((each) => each.key !== link);
	if (!one || !site || one.site_id !== site.id || replaced)
		return say(404, t`There is no request here`, t`Check that you have the whole link. It may have been turned off, or the request deleted.`);
	if (url.searchParams.has("picture")) return showPicture(bucket, [one, ...readSizes(one.sizes)][Number(url.searchParams.get("picture"))]?.img ?? "");
	if (url.searchParams.has("summary")) return summaryPage(one, site);
	const booked = one.status === "booked" && one.order_id !== null ? await loadOrder(db, one.order_id) : null;
	return bookingPage(request, db, booked, one, site, now, send, bucket);
}

/** The page of one of an order's links. The one for results holds no more than that. */
export async function orderPage(
	request: Request,
	db: D1Database,
	kind: LinkKind,
	key: string,
	tooMany: () => Promise<boolean>,
	now: number,
	send: Send = fetch,
	/** Where pictures are. The router gives it. */
	bucket?: R2Bucket,
): Promise<Response> {
	try {
		const methods = kind === "order" ? ["GET", "HEAD", "POST"] : ["GET", "HEAD"];
		if (!methods.includes(request.method)) return new Response(null, { status: 405, headers: { Allow: methods.filter((one) => one !== "HEAD").join(", ") } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		const order = await orderAt(db, kind, key);
		if (order === null) return say(404, t`There is nothing here`, t`Check that you have the whole link. It may have been turned off.`);
		return await showOrder(request, db, kind, order, now, send, bucket);
	} catch (error) {
		console.error("[flight]", error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}

/** Someone who opened a booking by signing in, instead of with its private link. */
export interface Visitor {
	/** What they use its pictures and words again with (shelf.ts). */
	pass: string;
}

/** The way back, for someone who is signed in. */
const homeward = (by: Visitor | undefined): string => (by ? `<p class="shown"><a href="/account">${t`All bookings`}</a></p>` : "");

/**
 * An order's page, for someone who may see it: the caller asked that. Its
 * forms and links stay at the address it was opened at, so it is the same for
 * a private link and an account.
 */
export async function showOrder(
	request: Request,
	db: D1Database,
	kind: LinkKind,
	order: number,
	now: number,
	send: Send,
	bucket?: R2Bucket,
	by?: Visitor,
): Promise<Response> {
	const [booked, one] = await Promise.all([
		loadOrder(db, order),
		db.prepare("SELECT * FROM sponsor_requests WHERE order_id = ?").bind(order).first<SponsorRequest>(),
	]);
	await speak(booked.sites[0]);
	const url = new URL(request.url);
	if (kind === "order")
		return url.searchParams.has("summary") ? summaryPage(one, booked.sites[0]) : await bookingPage(request, db, booked, one, undefined, now, send, bucket, by);
	const { sponsor, where } = names(booked);
	const stage = stageOf(booked, where, now);
	const results = await resultsOf(db, booked, now);
	return page(
		200,
		t`Results: ${sponsor} on ${where}`,
		`${homeward(by)}<header><p class="hint">${t`${esc(sponsor)} on ${esc(where)}`}</p><h1>${t`Results`}</h1><p>${esc(stage.is)}. ${esc(span(booked.orders[0].starts, booked.orders[0].ends))}.</p></header>
			${results || `<p>${t`The ad hasn’t started, so there are no results yet.`}</p>`}
			<h2>${t`The ad`}</h2>${adsOf(booked, dayIn(now, booked.sites[0]?.time_zone ?? "UTC")).join("")}
			${results ? `<p class="hint shown">${t`To keep this or send it on, print the page, or save it as a PDF from your browser’s print screen.`}</p><p class="hint printed">${t`From ${esc(where)}, ${esc(date(dayIn(now, booked.sites[0]?.time_zone ?? "UTC")))}.`}</p>` : ""}`,
		booked.sites[0],
	);
}

/** Where the link in an email with results leads. Mail services open links by themselves, so only the button stops them. */
export async function stopPage(request: Request, db: D1Database, key: string, tooMany: () => Promise<boolean>, now: number): Promise<Response> {
	try {
		if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		const found = await stoppable(db, key);
		if (!found) return say(404, t`There is nothing here`, t`Check that you have the whole link.`);
		const row = await db.prepare("SELECT * FROM sites WHERE id = ?").bind(found.site).first<SiteRow>();
		const site = row ? toSite(row) : undefined;
		await speak(site);
		if (request.method === "POST") {
			if (!(await ownForm(request))) return say(400, t`That couldn’t be sent`, t`Go back, reload the page and try again.`);
			await stopReports(db, found.order, now);
		}
		const on = found.on && request.method !== "POST";
		return page(
			200,
			on ? t`Stop these emails?` : t`Stopped`,
			on
				? `<h1>${t`Stop these emails?`}</h1><p>${t`You get the results of your ad${site ? t` on ${esc(site.name)}` : ""} by email. Your ad goes on as it is.`}</p><form method="post"><button>${t`Stop the emails`}</button></form>`
				: `<h1>${t`Stopped`}</h1><p>${t`You get no more results by email. Your ad goes on as it is.`}</p>`,
			site,
		);
	} catch (error) {
		console.error("[flight]", error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}

/** Who an order's ads are from, as readers see it, and the websites they are on. */
export function names({ creatives, sites }: Records): { sponsor: string; where: string } {
	const list = sites.map((site) => site.name);
	return {
		sponsor: creatives.find((one) => one.sponsored)?.sponsored ?? t`Your ad`,
		where: list.length === 0 ? t`the website` : listed(list),
	};
}

const count = (days: number): string => (days === 1 ? t`1 day` : t`${days} days`);

/** Whether a draft only waits for its payment. */
const unpaid = (order: Order): boolean => missing(order) > 0;

/** That its place is kept while its sponsor can still renew first, or empty. */
function keeping(order: Order, booked: Records, name: string, now: number): string {
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	if (order.followed || !canRenew(order, today)) return "";
	return t` You can keep your place: the days after ${date(order.ends)} aren’t offered to anyone else until ${date(renewsUntil(order))}. Tell ${name} if you want to go on.`;
}

/** Where a booking stands, in the same words as the operator's screens, without their reasons. */
export function stageOf(booked: Records | null, name: string, now: number): Stage {
	const order = booked?.orders[0];
	const from = capital(name);
	if (!booked || !order || order.status === "cancelled") return { over: true, is: t`Cancelled`, means: t`This booking was cancelled.` };
	if (order.status === "draft" && order.held_until) {
		const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
		return lapsed(order, today)
			? {
					over: true,
					is: t`Hold ended`,
					means: t`${from} kept your days until ${date(order.held_until)}. Someone else can have them now, so ask ${name} if you still want them.`,
				}
			: {
					is: t`On hold for you`,
					means: t`${from} is keeping your days until ${date(order.held_until)}. ${unpaid(order) ? t`Your ad runs once it is paid.` : t`Your ad doesn’t run yet.`}`,
				};
	}
	if (order.status === "draft" && unpaid(order)) return { is: t`Accepted`, means: t`Your ad runs once it is paid.` };
	if (order.status === "draft") return { is: t`Accepted`, means: t`${from} is getting your ad ready. It doesn’t run yet.` };
	if (order.status === "paused") return { is: t`Paused`, means: t`${from} has paused your ad.` };
	const states = booked.flights.map((flight) => standing(flight, booked, now).state);
	if (states.some((state) => RUNNING.includes(state))) return { is: t`Running`, means: t`Your ad is showing.${keeping(order, booked, name, now)}` };
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	if (states.includes("Scheduled")) {
		const [goesOn] = booked.flights
			.map((flight) => sharedDays(flight, order).starts)
			.filter((day) => day > today)
			.sort();
		return goesOn && states.includes("Ended")
			? { is: t`On a break`, means: t`Your ad goes on ${date(goesOn)}.` }
			: { is: t`Booked`, means: t`Your ad starts on its first day.` };
	}
	const [next, later] =
		order.status === "completed"
			? []
			: booked.mentions
					.map((one) => ({ ...one, day: placeOf(one).day }))
					.filter((one) => one.day >= today)
					.sort((a, b) => a.day.localeCompare(b.day));
	if (next) {
		const what = told(CHANNEL_KINDS[next.kind]);
		return { is: t`Booked`, means: later ? t`Next: ${what}, ${date(next.day)}, with more after it.` : t`Next: ${what}, ${date(next.day)}.` };
	}
	if (order.status === "completed" || (states.length + booked.mentions.length > 0 && states.every((state) => state === "Ended" || state === "Goal reached")))
		return { over: true, is: t`Finished`, means: t`Your ad has run.` };
	return { is: t`Not showing right now`, means: t`Your booking stands, but the ad isn’t showing at the moment. Ask ${name} about it.` };
}

/** An HTML ad in its frame. It learns nothing about the private page it is on. */
function framedAd(ad: Creative, url: string): string {
	const [width, height] = (ad.size || "600x300").split("x");
	return `<iframe title="${esc(ad.alt)}" sandbox="${SANDBOX}" referrerpolicy="no-referrer" loading="lazy" width="${width}" height="${height}" src="${esc(frameAddress("", ad.code ?? "", url))}"></iframe>`;
}

/** A film with its first picture, or a recording. Nothing of it is loaded before someone presses play. */
function playerOf({ format, film, img, alt }: Creative): string {
	if (!film) return "";
	const src = `src="/v1/film/${esc(film)}" controls preload="none"`;
	return format === "video"
		? `<video ${src} playsinline poster="${libraryPicture(img)}" aria-label="${esc(alt)}"></video>`
		: format === "audio"
			? `<audio ${src}></audio>`
			: "";
}

function box(words: (string | undefined)[], url: string, imgs: string | string[] = "", alt = "", frame = ""): string {
	return `<div class="ad">${
		frame ||
		[imgs]
			.flat()
			.filter(Boolean)
			.map((img, at) => `<img src="${esc(img)}" alt="${at === 0 ? esc(alt) : ""}">`)
			.join("")
	}<p>${words
		.filter(Boolean)
		.map((word) => esc(word as string))
		.join(`<br>`)}</p><p class="hint">${t`Opens ${`<bdi>${esc(url)}</bdi>`}`}</p></div>`;
}

/** A request's own ad, with its picture from its private page until it is booked. */
function askedAd(one: SponsorRequest, site: Site | undefined): string {
	const { sponsored, title, desc, ctatext, alt } = served({ ...one, icon: "" });
	const pictures = [one, ...readSizes(one.sizes)].map((cut: Cut, at) =>
		ASKED_KEY.test(cut.img) && site
			? `/${site.key}/sponsor/${one.key}?picture${at === 0 ? "" : `=${at}`}`
			: IMAGE_KEY.test(cut.img)
				? libraryPicture(cut.img)
				: "",
	);
	return box([sponsored, title, desc, ctatext], one.url, pictures.filter(Boolean), alt);
}

const libraryPicture = (key: string | undefined): string => (key ? `/v1/image/${key}` : "");

/** An order's ads as they are on a day, each with the link its readers open. */
export const adsOf = (booked: Records, day: string): string[] =>
	booked.creatives.map((creative) => {
		const { sponsored, title, desc, ctatext, img, alt } = served(asRead(creative, day));
		const flight = booked.flights.find((one) => holds(one, creative.id));
		const url = flight ? linkOf(flight, booked, creative.id) : creative.url;
		// The first picture is in the ad. The others are said for what they are.
		const others = picturesOf(creative)
			.slice(1)
			.map(
				(one) =>
					`<figure${one.dark ? ' class="dark"' : ""}><figcaption>${esc(one.what)}</figcaption><img src="${libraryPicture(one.key)}" alt="${esc(one.alt)}"></figure>`,
			);
		const more = insideOf(creative).map((one) => `<li><strong>${esc(one.name)}:</strong> ${esc(one.says)}</li>`);
		return (
			box([sponsored, title, desc, ctatext], url, libraryPicture(img), alt, hasCode(creative) ? framedAd(creative, url) : playerOf(creative)) +
			(more.length > 0 ? `<ul>${more.join("")}</ul>` : "") +
			others.join("")
		);
	});

/** The most days, and the most weeks, a printed page lists. */
const FEW_DAYS = 31;
const FEW_WEEKS = 27;

/** Days added up by week, or by month when there are many, the latest first, as they came. */
function grouped(days: [string, Omit<Day, "day">][]): [string, [string, Omit<Day, "day">][]] {
	const monday = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
	const group = (start: (day: string) => string, name: (start: string) => string): [string, Omit<Day, "day">][] =>
		[...new Set(days.map(([day]) => start(day)))].map((each) => [name(each), sum(days.filter(([day]) => start(day) === each).map(([, one]) => one))]);
	const weeks = group(monday, (start) => span(start, addDays(start, 6)));
	if (weeks.length <= FEW_WEEKS) return [t`Week`, weeks];
	const month = (start: string) => new Date(`${start}T00:00:00Z`).toLocaleDateString(locale(), { timeZone: "UTC", year: "numeric", month: "long" });
	return [t`Month`, group((day) => `${day.slice(0, 8)}01`, month)];
}

/** What an order did. Empty while it is a draft. */
async function resultsOf(db: D1Database, booked: Records, now: number, heading = ""): Promise<string> {
	const order = booked.orders[0];
	if (order.status === "draft") return "";
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	const links = booked.mentions.length > 0 ? linked(await tracked(db, { order: order.id }, "", today)) : "";
	const came = cameBox(await outcomes(db, { order: order.id }), booked.flights.length > 0);
	const own = figureBox(await figuresOf(db, { order: order.id }), booked.sites[0]?.name ?? t`The publisher`);
	// One that isn't on the website has nothing served, and that isn't bad news.
	if (booked.flights.length === 0 && links) return heading + links + came + own;
	const placed = (await onSite(db, booked, now)) + came + (order.shares ? await soldAndGot(db, booked, now) : "");
	return heading + (links ? `<h3>${t`On the website`}</h3>${placed}${links}` : placed) + own;
}

/** What came of the clicks, beside them, and who says so. */
function cameBox(came: Outcome[], placed: boolean): string {
	if (came.length === 0) return "";
	const lines: [string, string, number][] = [
		...(placed ? [[t`Clicks on the website`, t`Counted by the website`, came[0].clicks] as [string, string, number]] : []),
		...came.map((one): [string, string, number] => [
			one.what,
			one.by === "sponsor" ? t`Reported by the sponsor` : t`Said by the page behind the ad`,
			one.times,
		]),
	];
	return `<h3>${t`What came of the clicks`}</h3>
	<table><tbody>${lines.map(([what, by, times]) => `<tr><th scope="row">${esc(what)}<br><span class="hint">${by}</span></th><td>${times.toLocaleString(locale())}</td></tr>`).join("")}</tbody></table>
	${folded(t`How this is counted`, came[0].by === "sponsor" ? told(SALES_NOTE) : told(GOALS_NOTE))}`;
}

/** What the public page of an order's results says, with its sponsor's name where that is shown. */
function shownWords(it: Shown, name: string): string {
	const spots = it.spots.map(
		(one) =>
			`<tr><th scope="row">${esc(one.spot)}</th>${[one.sold, one.part, one.got].map((each) => `<td>${esc(each)}</td>`).join("")}</tr><tr><td colspan="4" class="hint said">${esc(one.verdict)}</td></tr>`,
	);
	return `<header><p class="hint">${esc(it.site)}</p><h1>${t`What an ad on ${esc(it.site)} did`}</h1><p>${it.of === 1 ? t`${esc(name || t`A sponsor`)} advertised here on ${esc(it.days)}.` : t`${esc(name || t`A sponsor`)} advertised here from ${esc(it.days)}.`}</p></header>
	<p><strong>${it.of === 1 ? t`The ad ran on ${it.ran} of 1 day.` : t`The ad ran on ${it.ran} of ${it.of} days.`}</strong></p>
	<div class="wide" tabindex="0" role="region" aria-label="${t`What was sold, and what the ad got`}"><table><thead><tr>${[t`Spot`, t`Sold`, t`Its part`, t`It got`].map((one) => `<th scope="col">${one}</th>`).join("")}</tr></thead><tbody>${spots.join("")}</tbody></table></div>
	${it.posts.length > 0 ? `<h2>${t`Also part of it`}</h2><ul>${it.posts.map((one) => `<li>${esc(one)}</li>`).join("")}</ul>` : ""}
	<p class="hint">${t`Sold is the share of the views of that spot. Its part is what that came to of all the times the spot was asked for an ad, and It got is how much of them the ad had. A small difference is chance, because every view is drawn.`}</p>`;
}

/** Answer with the public page of an order's results. There is one only while its sponsor agrees. */
export async function shownPage(request: Request, db: D1Database, key: string, tooMany: () => Promise<boolean>): Promise<Response> {
	try {
		if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		await ready(db);
		const one = await db.prepare("SELECT * FROM showcases WHERE key = ? AND at > 0").bind(key).first<Showcase>();
		if (!one) return say(404, t`There is nothing here`, t`Check that you have the whole link. The page may have been taken down.`);
		const booked = await loadOrder(db, one.order_id);
		const site = booked.orders[0] && siteOf(booked.orders[0], booked);
		await speak(site);
		const it = JSON.parse(one.words) as Shown;
		return page(
			200,
			t`What an ad on ${it.site} did`,
			`${shownWords(it, await namedOn(db, booked.orders[0]?.sponsor_id ?? 0))}
			<p class="hint">${t`${esc(it.site)} shows this with the sponsor’s consent, given on ${esc(date(dayIn(one.at, site?.time_zone ?? "UTC")))}. The numbers were counted by the server that shows the ads.`}</p>
			${site?.selling ? `<p><a href="${homeOf(site, "")}/${esc(site.key)}/sponsor">${t`Sponsor ${esc(site.name)}`}</a></p>` : ""}`,
			site,
		);
	} catch (error) {
		console.error("[flight]", error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}

/** On a sponsor's private page: that such a page is asked for, or is up, and how to take it down. */
const showBox = (its: Showcase | null, name: string, path: string, server: string): string =>
	its === null
		? ""
		: its.at === 0
			? `<div class="box" id="shown"><p>${t`<strong>${esc(name)} would like to show how your ad did.</strong> It would be a public page, without a price. Nobody can open it unless you agree.`}</p><p><a href="${esc(path)}?show">${t`Read the page and decide`}</a></p></div>`
			: `<div class="box" id="shown"><p>${t`<strong>How your ad did is public.</strong> ${esc(its.name)} agreed on ${moment(its.at)}. <a href="${esc(showcaseAddress(server, its))}">Open the page</a>`}</p>${unshowing(path, t`Take it down`)}</div>`;
const unshowing = (path: string, label: string): string =>
	`<form method="post" action="${esc(path)}"><input type="hidden" name="do" value="unshow"><button class="quiet">${label}</button></form>`;

/** The public page as it would be, for its sponsor to read and agree to. */
async function showPage(db: D1Database, booked: Records, order: Order, url: URL, now: number, wrong?: { name: string; says: string }): Promise<Response> {
	const its = await showcaseOf(db, order.id);
	const words = await shownFor(db, order.id, now);
	if (!its || its.at > 0 || "why" in words)
		return say(404, t`There is nothing to agree to`, t`It isn’t asked for any longer, or you agreed already. The page of your booking says so.`);
	const sponsor = await namedOn(db, order.sponsor_id);
	const site = siteOf(order, booked);
	const name = site?.name ?? t`The publisher`;
	return page(
		wrong ? 422 : 200,
		t`A public page about your ad`,
		`<div class="box"><p>${t`<strong>This is what anyone could read.</strong> It isn’t public yet. Decide at the end.`}</p></div>
		${shownWords(words, sponsor)}
		<form method="post" action="${esc(url.pathname)}"><h2>${t`Make it public`}</h2>
		<p>${t`${sponsor ? t`It names you, because ${esc(name)} names you to readers as a sponsor. If that ends, it says “A sponsor”.` : t`It says “A sponsor” and not who you are. If ${esc(name)} later names you to readers as a sponsor, it has your name too.`} You can take it down on the page of your booking at any time.`}</p>
		<input type="hidden" name="do" value="show"><input type="hidden" name="mark" value="${await hashOf(JSON.stringify(words))}">
		<div class="field"><label for="name">${t`Your first and last name`}</label>${wrong ? `<p class="problem" id="name-wrong">${esc(wrong.says)}</p>` : ""}<input id="name" name="name" type="text" autocomplete="name" required maxlength="${LONGEST_NAME}" value="${esc(wrong?.name ?? "")}"${wrong ? ' aria-invalid="true" aria-describedby="name-wrong"' : ""}><p class="hint">${t`Your name, the time and these exact words are kept until the page is taken down. Your name isn’t on it.`}</p></div>
		<button>${t`Agree and make it public`}</button></form>
		<p></p>${unshowing(url.pathname, t`No, don’t show it`)}`,
		site,
	);
}

/** A sponsor's yes to it, or their no. */
async function deciding(db: D1Database, booked: Records, order: Order, sent: URLSearchParams, url: URL, now: number): Promise<Response> {
	const back = new Response(null, { status: 303, headers: { Location: `${url.pathname}#shown`, "Cache-Control": "no-store" } });
	const server = await mainOf(db, url.origin);
	if (sent.get("do") === "unshow") {
		await takeDown(db, order.id, now, undefined, server);
		return back;
	}
	const its = await showcaseOf(db, order.id);
	// Pressed twice, it is kept once.
	if (its && its.at > 0) return back;
	const words = await shownFor(db, order.id, now);
	if (!its || "why" in words) return say(409, t`This can’t be agreed to now`, t`It isn’t asked for any longer. Go back and reload the page of your booking.`);
	if (sent.get("mark") !== (await hashOf(JSON.stringify(words))))
		return say(
			409,
			t`The page has changed`,
			t`Its numbers changed after you opened it, so nothing was made public. Go back and reload it to read it as it is now.`,
		);
	const name = clean(sent.get("name") ?? "");
	const says = name === "" ? t`Type your name to agree.` : name.length > LONGEST_NAME ? t`Use ${LONGEST_NAME} characters or fewer.` : "";
	if (says) return showPage(db, booked, order, url, now, { name, says });
	await agreeToShow(db, order.id, words, name, server, now);
	return back;
}

/** What the operator adds to the results, apart from what was counted and as theirs. */
const figureBox = (figures: Figure[], name: string): string =>
	figures.length > 0
		? `<h3>${t`What ${esc(name)} says`}</h3>
	<table><tbody>${figures.map((one) => `<tr><th scope="row">${esc(one.name)}<br><span class="hint">${t`${esc(span(one.starts, one.ends))}. From: ${esc(one.source)}`}</span></th><td>${sayNumber(one.number)}</td></tr>`).join("")}</tbody></table>
	<p class="hint">${t`${esc(name)} added these numbers. ${told(FIGURES_NOTE)}`}</p>`
		: "";

/** Where a sponsor's own system says what was sold. Only their private page has it. */
const tellerBox = (teller: Teller, server: string): string => `<details class="shown" id="sales"><summary>${t`Report your sales`}</summary>
	<p>${t`Your own system can say here when something was sold. Your results then show it beside the clicks. Send no names or amounts: only how many are counted, for the day they come in, and the rest is dropped.`}</p>
	<p>${t`Address: <code>${esc(tellerAddress(server, teller))}</code>`}</p><p>${t`Secret: <code>${esc(teller.secret)}</code>`}</p>
	<pre tabindex="0"><code>${esc(`curl ${tellerAddress(server, teller)} \\
  -H "Authorization: Bearer ${teller.secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"what":"sale","times":1}'`)}</code></pre>
	<p class="hint">${t`What can be ${Object.keys(SALES).join(", ")}. Call it from your server, not from a page: whoever reads the code of a page can read the secret there, and report what they like. Each call counts, so send each sale once.`}</p></details>`;

/** What posts and episodes did. They are counted their own way, so nothing here is added to what the website did. */
function linked(some: Tracked[]): string {
	const said = (many: number) => (many > 0 ? many.toLocaleString(locale()) : t`Not given`);
	const grid = (title: string, heads: string[], lines: string[][]) =>
		lines.length === 0
			? ""
			: `<h3>${title}</h3><div class="wide" tabindex="0" role="region" aria-label="${title}"><table><thead><tr>${heads.map((one) => `<th scope="col">${one}</th>`).join("")}</tr></thead>
				<tbody>${lines.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((one) => `<td>${one}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
	const counts = (one: Tracked) => [one.clicks.toLocaleString(locale()), one.automatic.toLocaleString(locale())];
	const its = (kind: string) => some.filter((one) => one.kind === kind);
	const titled = (one: Tracked) => (isWebAddress(one.url) ? `<a href="${esc(one.url)}" rel="noreferrer">${esc(one.name)}</a>` : esc(one.name));
	const own = (kind: string) => its(kind).map((one) => [`${titled(one)}, ${esc(date(one.day))}`, said(one.reach), ...counts(one)]);
	const CLICKS = [t`Clicks (estimate)`, t`Look automatic`];
	const all = Object.keys(CHANNEL_KINDS)
		.map((kind) => grid(told(SEVERAL[kind]), [told(SHORT[kind]), told(REACHED[kind]), ...CLICKS], own(kind)))
		.join("");
	return all && all + folded(t`How clicks are counted`, told(CLICKS_NOTE));
}

/** Whether each of an order's flights got what it was sold, where the operator shows it. It never says who else was there. */
async function soldAndGot(db: D1Database, booked: Records, now: number): Promise<string> {
	const { all } = await audit(db, { order: booked.orders[0].id }, now);
	if (all.length === 0) return "";
	const lines = all.map((one) => {
		const placement = booked.placements.find((each) => each.id === one.placement)?.name ?? t`A spot`;
		return `<tr><th scope="row">${esc(placement)}</th>${[saySold(one), sayDue(one), sayGot(one)].map((each) => `<td>${esc(each)}</td>`).join("")}</tr>`;
	});
	const said = all.map((one) => {
		const placement = booked.placements.find((each) => each.id === one.placement)?.name ?? t`A spot`;
		return `<li>${all.length > 1 ? `${esc(placement)}: ` : ""}<strong>${told(VERDICTS[one.verdict])}.</strong>${one.reasons.length > 0 ? ` ${esc(tellReasons(one))}.` : ""}</li>`;
	});
	return `<h3>${t`What you were sold, and what you got`}</h3>
	<div class="wide" tabindex="0" role="region" aria-label="${t`What you were sold, and what you got`}"><table><thead><tr>${[t`Spot`, t`Sold`, t`Your part`, t`You got`].map((one) => `<th scope="col">${one}</th>`).join("")}</tr></thead><tbody>${lines.join("")}</tbody></table></div>
	<ul>${said.join("")}</ul>
	<p class="hint">${t`Your part of the times this spot was asked for an ad, on days that are over. A small difference is chance, because every view is drawn. Where your ad is for some pages, devices, countries or hours, it is an estimate.`}</p>`;
}

/** What readers did in an ad besides opening it, such as pressing one of its cards. */
function didBox(ad: Creative, acts: Act[], several: boolean): string {
	const its = tellActs(ad, acts);
	if (!its) return "";
	return `<h3>${esc(its.title)}${several ? `: “${esc(saying(ad))}”` : ""}</h3>
	<table><tbody>${its.rows.map((one) => `<tr><th scope="row">${esc([one.what, one.says].filter(Boolean).join(": "))}</th><td>${one.times.toLocaleString(locale())}</td></tr>`).join("")}</tbody></table>
	<p class="hint">${esc(its.note)}</p>`;
}

/** What an order's ads did on the website, by day, and by placement when there are more. */
async function onSite(db: D1Database, booked: Records, now: number): Promise<string> {
	const order = booked.orders[0];
	const its = "flight_id IN (SELECT id FROM flights WHERE order_id = ?1)";
	const [counted, left, each] = await db.batch([
		db
			.prepare(
				`SELECT day, placement_id, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks, SUM(seconds) AS seconds, SUM(timed) AS timed, SUM(hosted) AS hosted FROM totals WHERE ${its} GROUP BY day, placement_id ORDER BY day DESC LIMIT 5000`,
			)
			.bind(order.id),
		// Nothing is refused before an order starts. A day's slack covers every time zone.
		db
			.prepare(
				// Each day of each of its flights is found by its key: a site has rows for all of its ads.
				`WITH RECURSIVE days (day) AS (SELECT ?2 UNION ALL SELECT date(day, '+1 day') FROM days WHERE day < ?3)
				SELECT r.reason, SUM(r.refused) AS refused FROM days d CROSS JOIN sites s CROSS JOIN flights f CROSS JOIN refused r ON r.day = d.day AND r.site_id = s.id AND r.flight_id = f.id
				WHERE f.order_id = ?1 GROUP BY r.reason ORDER BY refused DESC`,
			)
			.bind(order.id, addDays(order.starts, -1), addDays(dayIn(now, "UTC"), 1)),
		adsDid(db, "order", order.id),
	]);
	const acts = await actsIn(
		db,
		booked.creatives.map((ad) => ad.id),
		{ order: order.id },
	);
	const ads = each.results as AdDid[];
	const rows = counted.results as (Day & { placement_id: number; seconds: number; timed: number; hosted: number })[];
	const all = sum(rows);
	const stayed = inView({ seconds: rows.reduce((so, one) => so + one.seconds, 0), timed: rows.reduce((so, one) => so + one.timed, 0) });
	const cells = (one: Omit<Day, "day">) => [one.served, one.seen, one.clicks].map((many) => `<td>${many.toLocaleString(locale())}</td>`).join("");
	const grid = (
		what: string,
		lines: [string, Omit<Day, "day">][],
	) => `<div class="wide" tabindex="0" role="region" aria-label="${t`Results: ${what}`}"><table><thead><tr><th scope="col">${what}</th><th scope="col">${t`Served`}</th><th scope="col">${t`Seen`}</th><th scope="col">${t`Clicks`}</th></tr></thead>
		<tbody>${lines.map(([name, one]) => `<tr><th scope="row">${esc(name)}</th>${cells(one)}</tr>`).join("")}</tbody></table></div>`;
	const by = (key: "day" | "placement_id") =>
		[...new Set(rows.map((one) => one[key]))].map((each) => [each, sum(rows.filter((one) => one[key] === each))] as const);
	const spot = (id: number) => {
		const placement = booked.placements.find((one) => one.id === id);
		const site = booked.sites.length > 1 ? `${booked.sites.find((one) => one.id === placement?.site_id)?.name}: ` : "";
		return placement ? site + placement.name : t`A placement used before`;
	};
	const spots = by("placement_id");
	const daily = by("day").map(([day, one]) => [day as string, one] as [string, typeof one]);
	const table = (what: string, lines: [string, Omit<Day, "day">][]) =>
		grid(what, [[t`All days`, all], ...lines]).replace("<tbody><tr>", '<tbody><tr class="total">');
	const days = table(
		t`Day`,
		daily.map(([day, one]) => [date(day), one]),
	);
	// Many days would fill pages of paper, so those hold weeks or months.
	const short = daily.length > FEW_DAYS ? table(...grouped(daily)) : "";
	return `${
		rows.length === 0
			? `<p>${t`Nothing has been counted yet.`}</p>`
			: `<p>${t`Seen ${percent(all.seen, all.served)} of the times it was served, and clicked ${percent(all.clicks, all.served)}.${stayed ? t` Once seen, it stayed in view for ${stayed.replace(/[^\d.]/g, "")} seconds on average, where each view counts up to 10 seconds.` : ""}`}</p>
			${
				spots.length > 1
					? grid(
							t`Placement`,
							spots.map(([id, one]) => [spot(id as number), one]),
						)
					: ""
			}
			${
				ads.length > 1
					? grid(
							t`Ad`,
							ads.map((one) => {
								const ad = booked.creatives.find((creative) => creative.id === one.creative_id);
								return [(ad && saying(ad)) || t`An ad used before`, one];
							}),
						)
					: ""
			}
			${booked.creatives.map((ad) => didBox(ad, acts, booked.creatives.length > 1)).join("")}
			${short ? `<div class="shown">${days}</div><div class="printed">${short}</div>` : days}`
	}
	${folded(
		t`How this is counted`,
		[
			told(NOTE),
			leftOut(left.results as { reason: string; refused: number }[]),
			fromHosts(
				rows.reduce((so, one) => so + one.hosted, 0),
				all.served,
			),
		]
			.filter(Boolean)
			.join(" "),
	)}`;
}

/** Small print that is one line until someone wants it, and whole on paper. */
const folded = (title: string, words: string): string =>
	`<details class="shown"><summary>${title}</summary><p class="hint">${esc(words)}</p></details><p class="hint printed">${esc(words)}</p>`;

/** What a sponsor can do about paying, besides a link the operator pasted. */
interface Paying {
	/** Whether Stripe is connected, and whether its key is for real payments. */
	stripe: { live: boolean } | null;
	/** Whether they paid from their bank and it takes some days. */
	sent: boolean;
	/** Whether they just paid, and Stripe couldn't be asked yet. */
	unsure: boolean;
}

/** The credit a sponsor has, and what of it their order uses. It names no other order. */
function creditBox(order: Order, lines: Credit[], name: string, today: string): string {
	const has = usable(lines, today);
	if (order.credited === 0 && has.length === 0) return "";
	const used = order.credited > 0 ? `<p>${t`${esc(priceIn(order.credited, order.currency))} of your credit is used on this booking.`}</p>` : "";
	return `<div class="box" id="credit"><h2>${t`Your credit`}</h2>${used}${
		has.length === 0
			? ""
			: `<p>${t`You have ${esc(sayBalance(balances(lines, today)))} to use on a booking with ${esc(name)}:`}</p><ul>${has
					.map((one) => `<li>${esc(priceIn(one.rest, one.currency))}${one.ends ? t`, until ${esc(date(one.ends))}` : ""}. ${esc(one.why)}</li>`)
					.join("")}</ul><p class="hint">${t`Tell ${esc(name)} when you want to use it. It can’t be paid out.`}</p>`
	}</div>`;
}

/** The invoices and credit notes of a booking, those whose link is on. */
async function invoiceBox(db: D1Database, order: Order): Promise<string> {
	const docs = (await invoicesOf(db, order.id)).filter((one) => one.key !== null);
	if (docs.length === 0) return "";
	return `<div class="box" id="invoices"><h2>${t`Invoices`}</h2><ul>${docs
		.map(
			(one) =>
				`<li><a href="/invoice/${one.key}">${one.kind === "invoice" ? t`Invoice` : t`Credit note`} ${esc(one.code)}</a>, ${esc(date(one.day))}: ${esc(priceIn(one.amount, one.currency))}</li>`,
		)
		.join("")}</ul></div>`;
}

async function payingOf(db: D1Database, order: Order, unsure: boolean): Promise<Paying> {
	const [stripe, attempts] = order.kind === "paid" ? await Promise.all([payAccount(db), attemptsOf(db, order.id)]) : [null, []];
	return { stripe, sent: attempts.some((one) => one.status === "sent"), unsure };
}

/** What is left to pay, and where. */
function payingBox(order: Order, name: string, today: string, path: string, { stripe, sent, unsure }: Paying): string {
	const { owed, now, due: day, late, state } = owing(order, today);
	const parts = schedule(order);
	const box = (words: string) => `<div class="box" id="payment"><h2>${t`Payment`}</h2>${words}</div>`;
	if (order.kind !== "paid") return "";
	if (sent) return box(`<p>${t`Your payment is on its way. Your bank can take some days, and this page says so once it is there.`}</p>`);
	if (unsure && owed > 0)
		return box(`<p>${t`Thank you. Your payment is being checked, which can take ten minutes. Don’t pay again: reload this page then.`}</p>`);
	if (state === "Paid") return box(`<p>${t`Paid. Thank you.`}</p>`);
	if (state === "Refunded" || state === "Part refunded")
		return box(`<p>${state === "Refunded" ? t`Your payment was given back.` : t`Part of your payment was given back.`}</p>`);
	if (owed === 0 || lapsed(order, today)) return "";
	const price = esc(priceIn(now, order.currency));
	const needs = order.status === "draft" ? missing(order) : 0;
	const due = `<p>${price}${day ? `, ${late && day < today ? t`was due` : t`due`} ${esc(date(day))}` : ""}.${needs > 0 ? (needs <= now ? t` Your ad runs once this is paid.` : t` Your ad runs once all of it is paid.`) : ""}</p>${
		parts.length > 1
			? `<ul>${parts
					.map(
						(one) =>
							`<li>${esc(priceIn(one.amount, order.currency))}, ${esc(date(one.day))}: ${one.owed === 0 ? t`paid` : `${one.owed < one.amount ? t`${esc(priceIn(one.owed, order.currency))} left` : t`to pay`}${one.day < today ? t`, late` : ""}`}</li>`,
					)
					.join("")}</ul>`
			: ""
	}`;
	if (order.pay_url !== "")
		return box(`${due}
			<p><a class="button" href="${esc(order.pay_url)}" rel="noreferrer">${t`Pay ${price}`}</a></p>
			<p class="hint">${t`Opens ${esc(new URL(order.pay_url).hostname)}, where you pay ${esc(name)} directly. This page says it is paid once ${esc(name)} has marked it.`}</p>`);
	if (!stripe || !isPayableHere(order, today)) return needs > 0 || parts.length > 1 ? box(`${due}<p class="hint">${t`Ask ${esc(name)} how to pay.`}</p>`) : "";
	return box(`${due}
			<form method="post" action="${esc(path)}"><input type="hidden" name="do" value="pay"><input type="hidden" name="owed" value="${now} ${esc(order.currency)}"><p><button>${t`Pay ${price}`}</button></p></form>
			<p class="hint">${t`${stripe.live ? "" : t`This is a test: no money moves, and only Stripe’s test cards work. `}You pay ${esc(name)} on a page of Stripe, which takes the payment for them. This page says that it is paid when you come back.`}</p>`);
}

/**
 * Send a sponsor on to pay. These pages let a form lead only to this server,
 * which some browsers also hold against where the answer leads. So this is a
 * page that goes on by itself.
 */
export function onward(url: string, site: Site | undefined): Response {
	return page(
		200,
		t`To the payment page`,
		`<h1>${t`To the payment page`}</h1><p>${t`It opens by itself. If it doesn’t: <a href="${esc(url)}" rel="noreferrer">open it</a>.`}</p>`,
		site,
		{ head: `<meta http-equiv="refresh" content="0;url=${esc(url)}">` },
	);
}

/** The button to pay was pressed. */
async function startPaying(
	db: D1Database,
	booked: Records,
	sent: URLSearchParams,
	site: Site | undefined,
	url: URL,
	now: number,
	send: Send,
): Promise<Response> {
	const order = booked.orders[0];
	const home = new Response(null, { status: 303, headers: { Location: `${url.pathname}#payment`, "Cache-Control": "no-store" } });
	const { now: owed } = owing(order, dayIn(now, booked.sites[0]?.time_zone ?? "UTC"));
	if (owed === 0) return home;
	if (sent.get("owed") !== `${owed} ${order.currency}`)
		return say(
			409,
			t`The price has changed`,
			t`It was changed after you opened the page, so nothing was paid. Go back and reload the page to see it as it is now.`,
		);
	try {
		const to = await openPayment(db, order.id, site?.name ?? names(booked).where, `${url.origin}${url.pathname}`, now, send);
		return to ? onward(to, site ?? booked.sites[0]) : home;
	} catch (error) {
		if (!(error instanceof Problem)) throw error;
		return page(
			503,
			t`You can’t pay right now`,
			`<h1>${t`You can’t pay right now`}</h1><p>${esc(error.message)}</p><p><a href="${esc(url.pathname)}">${t`Back to your booking`}</a></p>`,
			site ?? booked.sites[0],
		);
	}
}

/** What someone sent about an ad that couldn't be kept, to fill its form in again. */
interface Unkept {
	creative: number;
	/** The change they asked for, version by version. */
	typed?: Wanted[];
	/** What they wrote under the ad. */
	words?: string;
	problems: string[];
}

/** The page of one booking or request, and what its sponsor sends from it about their ad. */
async function bookingPage(
	request: Request,
	db: D1Database,
	booked: Records | null,
	one: SponsorRequest | null,
	site: Site | undefined,
	now: number,
	send: Send,
	bucket?: R2Bucket,
	by?: Visitor,
): Promise<Response> {
	const url = new URL(request.url);
	const order = booked?.orders[0];
	const standing = (unkept?: Unkept, unsure = false) => standingPage(db, booked, one, site, now, url, unkept, unsure, by);
	if (request.method !== "POST") {
		const own = url.searchParams.get("own");
		if (own !== null && order && bucket) {
			const its = await db.prepare("SELECT img FROM sponsor_pictures WHERE id = ? AND sponsor_id = ?").bind(own, order.sponsor_id).first<{ img: string }>();
			return showPicture(bucket, its?.img ?? "");
		}
		const which = url.searchParams.get("agreement");
		if (which !== null && booked && order) return agreementPage(db, booked, order, which, url, now);
		if (url.searchParams.has("show") && booked && order) return showPage(db, booked, order, url, now);
		const picture = url.searchParams.get("sent");
		if (picture !== null && order && bucket) {
			const its = await db.prepare("SELECT img FROM order_changes WHERE id = ? AND order_id = ?").bind(picture, order.id).first<{ img: string }>();
			return showPicture(bucket, its?.img ?? "");
		}
		if (url.searchParams.has("change") && booked && order) return changePage(db, booked, site?.name ?? names(booked).where, url, now);
		const paid = url.searchParams.get("paid");
		if (!order || !paid) return standing();
		// Back from paying. Read again without it, the page says what came of it.
		if (await cameBack(db, order.id, paid, now, send))
			return new Response(null, { status: 303, headers: { Location: `${url.pathname}#payment`, "Cache-Control": "no-store" } });
		return standing(undefined, true);
	}
	const upload = await ownUpload(request);
	if (upload === "large") return say(413, t`That picture is too large`, t`Nothing was kept. Go back and choose one of up to ${MOST_PICTURE / 1_000_000} MB.`);
	const sent = upload?.sent;
	if (order && bucket && (sent?.get("do") === "keep" || sent?.get("do") === "drop")) return shelving(db, bucket, order, upload as Upload, url, now);
	if (sent?.get("do") === "accept" && booked && order) return accepting(db, booked, order, sent, url, now);
	if ((sent?.get("do") === "show" || sent?.get("do") === "unshow") && booked && order) return deciding(db, booked, order, sent, url, now);
	if (sent?.get("do") === "pay" && booked && order) return startPaying(db, booked, sent, site, url, now, send);
	if (sent && booked && order) {
		const changed = await changeSent(db, booked, sent, upload?.pictures[0] ?? null, site?.name ?? names(booked).where, url, now, send, bucket);
		if (changed) return changed;
	}
	const ad = booked?.creatives.find((each) => String(each.id) === sent?.get("ad"));
	if (!sent || !order || !ad || !answerable(order)) return say(400, t`That couldn’t be sent`, t`Go back, reload the page and try again.`);
	const back = new Response(null, { status: 303, headers: { Location: `${url.pathname}#ad-${ad.id}`, "Cache-Control": "no-store" } });
	const enough = () => say(429, t`Too many answers today`, t`Your earlier ones were kept. Try again tomorrow.`);
	if (sent.get("do") === "write") {
		const words = sent.get("words") ?? "";
		try {
			return (await theyWrote(db, order, ad, words, await mainOf(db, url.origin), now)) ? back : enough();
		} catch (error) {
			if (!(error instanceof Problem)) throw error;
			return standing({ creative: ad.id, words, problems: [error.message] });
		}
	}
	if (sent.get("do") === "redeemed") {
		try {
			await redeem(db, ad.id, "sponsor", sent.get("redeemed") ?? "", now);
			return back;
		} catch (error) {
			if (!(error instanceof Problem)) throw error;
			return say(422, t`That isn’t a number`, t`Nothing was kept. ${error.message}`);
		}
	}
	if (sent.get("mark") !== (await termsMark(shownAd(ad))))
		return say(
			409,
			t`The ad has changed`,
			t`It was changed after you opened the page, so nothing was sent. Go back and reload the page to see it as it is now.`,
		);
	const change = sent.get("do") === "change" ? readChange(sent, ad) : null;
	if (change && change.problems.length > 0) return standing({ creative: ad.id, ...change });
	// Pressed twice, it is kept once.
	const again =
		!change &&
		saidOf(
			ad,
			(await answersOn(db, ad.id)).filter((each) => each.order_id === order.id),
		).good !== undefined;
	return again || (await answerAd(db, order, ad, change?.versions ?? [], await mainOf(db, url.origin), now)) ? back : enough();
}

/** Keep one of a sponsor's own pictures, or forget one. */
async function shelving(db: D1Database, bucket: R2Bucket, order: Order, { sent, pictures }: Upload, url: URL, now: number): Promise<Response> {
	const back = new Response(null, { status: 303, headers: { Location: `${url.pathname}?kept#again`, "Cache-Control": "no-store" } });
	if (sent.get("do") === "drop") {
		await dropPicture(db, bucket, order.sponsor_id, Number(sent.get("picture")) || 0);
		return back;
	}
	const [one] = pictures;
	const picture = one && !(one instanceof Uint8Array) ? small(one) : null;
	if (!picture)
		return say(
			422,
			one ? t`That picture can’t be kept` : t`There was no picture`,
			t`Go back and choose a PNG, JPEG, GIF or WebP of up to ${MOST_PICTURE / 1_000_000} MB, and at most ${MOST_SIDE} pixels on each side.`,
		);
	if (await addPicture(db, bucket, order.sponsor_id, picture, clean(sent.get("name") ?? ""), now)) return back;
	return say(409, t`There is no more room`, t`You have ${MOST_KEPT} pictures here. Go back and remove one first.`);
}

/** What a sponsor can use again: their pictures, and the words of ads that ran. */
function againBox({ key, page: own, pictures, ads: every }: Theirs, sites: Site[], path: string, wanted: boolean): string {
	const open = sites.filter((site) => site.enabled && site.selling);
	if (open.length === 0 && pictures.length === 0) return "";
	const ads = every.filter((ad) => saying(ad) !== "");
	const form = (site: Site, more = "") => `${homeOf(site, "")}/${site.key}/sponsor?with=${key}${more}`;
	return `<details class="part" id="again"${wanted ? " open" : ""}><summary><h2>${t`Use it again`}</h2></summary>
		<p>${t`Your pictures and words are kept for your next ad. Only you and the website can see them.`}</p>
		${open.map((site) => `<p><a class="button" href="${form(site)}">${t`Sponsor ${esc(site.name)} again`}</a></p>`).join("")}
		${
			pictures.length > 0
				? `<h3>${t`Your pictures and logos`}</h3><ul class="own">${pictures
						.map(
							(one) =>
								`<li><img src="${own}?own=${one.id}" alt="${esc(one.name || t`Your picture`)}" loading="lazy"><span>${one.name ? `${esc(one.name)}, ` : ""}${one.img_width} × ${one.img_height}</span><form method="post" action="${esc(path)}"><input type="hidden" name="do" value="drop"><input type="hidden" name="picture" value="${one.id}"><button class="quiet" aria-label="${t`Remove ${esc(one.name || t`the picture of ${one.img_width} × ${one.img_height}`)}`}">${t`Remove`}</button></form></li>`,
						)
						.join("")}</ul>`
				: ""
		}
		<details><summary>${t`Add a picture or a logo`}</summary><form method="post" action="${esc(path)}" enctype="multipart/form-data"><input type="hidden" name="do" value="keep">
			<div class="field"><label for="own">${t`Picture`}</label><p class="hint">${t`A PNG, JPEG, GIF or WebP of up to ${MOST_PICTURE / 1_000_000} MB`}</p><input id="own" name="picture" type="file" accept="${ACCEPTED}" required></div>
			<div class="field"><label for="own-name">${t`What you call it (optional)`}</label><input id="own-name" name="name" type="text" maxlength="80"></div>
			<button class="quiet">${t`Keep it`}</button></form></details>
		${
			ads.length > 0 && open.length > 0
				? `<h3>${t`Your words`}</h3><ul>${ads
						.map(
							(ad) =>
								`<li>“${esc(saying(ad))}”: ${open.map((site) => `<a href="${form(site, `&amp;ad=${ad.id}`)}">${t`use it again${open.length > 1 ? t` on ${esc(site.name)}` : ""}`}</a>`).join(", ")}</li>`,
						)
						.join("")}</ul>`
				: ""
		}</details>`;
}

/** What a sponsor and the website wrote to each other about an ad, and what became of each change, and a box to write more. */
function talkBox(ad: Creative, answers: Answer[], talk: Talk, name: string, path: string, unkept?: Unkept): string {
	const lines = story(ad, answers, talk).map(
		(one) =>
			`<li><p class="hint">${one.side === "sponsor" ? t`You` : esc(name)}, ${esc(date(new Date(one.at * 1000).toISOString().slice(0, 10)))}</p>${one.what ? `<p><strong>${esc(one.what)}</strong></p>` : ""}${paragraphs(one.words)}</li>`,
	);
	const written = unkept?.words !== undefined;
	const old = lines.length - RECENT;
	const write = `<form method="post" action="${esc(path)}"><input type="hidden" name="ad" value="${ad.id}"><input type="hidden" name="do" value="write">
			<div class="field"><label for="words-${ad.id}">${lines.length > 0 || written ? t`Write to ${esc(name)} about this ad` : t`Your message`}</label><textarea id="words-${ad.id}" name="words" rows="3" maxlength="${LONGEST.note}">${esc(unkept?.words ?? "")}</textarea></div>
			<button class="quiet">${t`Send`}</button>
		</form>`;
	if (lines.length === 0 && !written) return `<details class="talk"><summary>${t`Write to ${esc(name)} about this ad`}</summary>${write}</details>`;
	return `<div class="talk"><h3>${t`About this ad`}</h3>
		${old > 0 ? `<details><summary>${old === 1 ? t`One earlier entry` : t`${old} earlier entries`}</summary><ol>${lines.slice(0, old).join("")}</ol></details>` : ""}
		${lines.length > 0 ? `<ol>${lines.slice(-RECENT).join("")}</ol>` : ""}
		${written ? `<p class="problem box" role="alert">${unkept.problems.map(esc).join(`<br>`)}</p>` : ""}
		${write}</div>`;
}

/** Where a sponsor types how often a coupon's code was used in their shop. */
const redeemBox = (ad: Creative, name: string, path: string): string =>
	ad.format === "coupon"
		? `<details><summary>${t`Say how often the code was redeemed`}</summary><form method="post" action="${esc(path)}"><input type="hidden" name="ad" value="${ad.id}"><input type="hidden" name="do" value="redeemed">
			<div class="field"><label for="redeemed-${ad.id}">${t`Redeemed so far, in all`}</label><input id="redeemed-${ad.id}" name="redeemed" inputmode="numeric" required></div>
			<p class="hint">${t`${esc(name)} sees it too. The results show it beside how often the code was copied, and say that it comes from you.`}</p>
			<button class="quiet">${t`Keep this number`}</button></form></details>`
		: "";

/** One of the sponsor's ads, what they said about it, and the ways to say more. */
async function answering(
	db: D1Database,
	ad: Creative,
	drawn: string,
	answers: Answer[],
	name: string,
	path: string,
	now: number,
	sizes: string[],
	talk: Talk,
	/** Whether it is as they sent it with their request, which needs no second yes. */
	own: boolean,
	/** Another size of an ad that is on the page already. */
	alike: boolean,
	unkept?: Unkept,
): Promise<string> {
	const { good, change, versions, dropped } = saidOf(ad, answers);
	const mark = await termsMark(shownAd(ad));
	const hidden = `<input type="hidden" name="ad" value="${ad.id}"><input type="hidden" name="mark" value="${mark}">`;
	const id = (field: string) => `${field}-${ad.id}`;
	const sight =
		ad.preview_ends > now && isWebAddress(ad.preview_page) ? `${ad.preview_page}#${FRAGMENT}=${await previewToken(db, ad.id, ad.preview_ends)}` : "";
	const turns = turnsOf(ad).map((day) => `<a href="${esc(`${sight}.${day}`)}" rel="noreferrer">${esc(date(day))}</a>`);
	const place = sight
		? `<p>${t`<a href="${esc(sight)}" rel="noreferrer">See it in place on ${esc(name)}</a>${turns.length > 0 ? t`, or as it is on ${turns.join(", ")}` : ""}`}</p>`
		: "";
	const refused = dropped
		? `<p class="box">${t`<strong>${esc(name)} didn’t use your change.</strong>${dropped.reply ? ` ${esc(dropped.reply)}` : ""}`}</p>`
		: "";
	const stands = change
		? `<p class="box">${t`<strong>${versions.length > 1 ? t`Your ${versions.length} versions were sent.` : t`Your change was sent.`}</strong> The ad stays as it is until ${esc(name)} answers.`}</p>`
		: good
			? `<p class="box">${t`<strong>${good.status === "used" ? t`This is the ad as you wrote it${good.version > 1 || answers.some((one) => one !== good && sentTogether(one, good)) ? t` in version ${good.version}` : ""}` : t`You approved this ad`}</strong>, on ${esc(date(new Date(good.at * 1000).toISOString().slice(0, 10)))}.`}</p>`
			: own
				? `<p class="box"><strong>${t`This is the ad as you sent it.`}</strong></p>`
				: `
				<form method="post" action="${esc(path)}">${hidden}<input type="hidden" name="do" value="approve"><button>${t`Approve this ad`}</button></form>`;
	const asked = unkept?.typed ?? versions.map((one) => JSON.parse(one.ad) as Wanted);
	const field = (name: Word, version: number) => {
		const [key, value] = [fieldOf(name, version), esc((asked[version - 1] ?? ad)[name] ?? "")];
		return `<div class="field"><label for="${id(key)}">${esc(told(NAMES[name]))}</label>${
			name === "desc"
				? `<textarea id="${id(key)}" name="${key}" rows="3">${value}</textarea>`
				: `<input id="${id(key)}" name="${key}" type="${name === "url" ? "url" : "text"}" value="${value}">`
		}${value.includes(LEFT) ? `<p class="hint">${t`${LEFT} becomes the days that are left. Keep it where they should be read.`}</p>` : ""}</div>`;
	};
	const isAsked = (version: number) => {
		const one = asked[version - 1];
		return one !== undefined && wordsOf(ad).some((name) => (one[name] ?? "") !== ad[name]);
	};
	const more = Array.from({ length: MOST_VERSIONS - 1 }, (_, at) => at + 2)
		.map(
			(version) =>
				`<details${isAsked(version) ? " open" : ""}><summary>${version === 2 ? t`Add a second version` : t`Add a third version`}</summary>${wordsOf(ad)
					.map((name) => field(name, version))
					.join("")}</details>`,
		)
		.join("");
	const { spots, unsure } = weakSpots(ad, ad.format === "html" ? ((await htmlOf(db, ad.code ?? ""))?.html ?? null) : null, sizes);
	const link = (await known(db, [ad.url], now)).get(ad.url);
	const weak = [
		...(link && (link.state === "broken" || link.state === "away")
			? [
					{
						about: t`Link`,
						// What it found is kept in English, with the details.
						says:
							language() === "en"
								? link.says
								: link.state === "broken"
									? t`It doesn’t open. Try it, and send another address if it is wrong.`
									: t`It leads to another website than the one it names.`,
					},
				]
			: []),
		...spots,
	];
	// Advice before a yes. Once it is given, there is nothing left to weigh.
	const look =
		good || own || change || weak.length === 0
			? ""
			: `<div class="box"><h3>${t`Worth a look before you approve`}</h3><ul>${weak.map((one) => `<li><strong>${esc(one.about)}</strong>: ${esc(one.says)}</li>`).join("")}</ul><p class="hint">${t`You can approve it as it is. ${unsure.map(esc).join(" ")}`}</p></div>`;
	const section = `<section id="ad-${ad.id}">${drawn}${place}${refused}${look}${stands}
		<details${unkept?.typed ? " open" : ""}><summary>${change ? t`Send a different change` : t`Ask for a change`}</summary>
			${unkept?.typed ? `<p class="problem box" role="alert">${unkept.problems.map(esc).join(`<br>`)}</p>` : ""}
			<form method="post" action="${esc(path)}">${hidden}<input type="hidden" name="do" value="change">
				${wordsOf(ad)
					.map((name) => field(name, 1))
					.join("")}
				<p class="hint">${t`Can’t choose? Send up to ${MOST_VERSIONS} versions. ${esc(name)} uses one, or lets several take turns.`}</p>
				${more}
				<button>${t`Send the change`}</button>
			</form>
		</details>
		${redeemBox(ad, name, path)}
		${talkBox(ad, answers, talk, name, path, unkept)}</section>`;
	// It is open as long as something about it is to be done or read.
	const quiet = alike && (good || own) && !change && !dropped && !unkept && story(ad, answers, talk).length === 0;
	return quiet ? `<details><summary>${t`The same ad in ${ad.img_width} × ${ad.img_height}`}</summary>${section}</details>` : section;
}

/** Where a request or a booking stands, for its sponsor. A booking the operator made has no request. */
async function standingPage(
	db: D1Database,
	booked: Records | null,
	one: SponsorRequest | null,
	site: Site | undefined,
	now: number,
	{ origin: server, pathname, searchParams }: URL,
	unkept?: Unkept,
	unsure = false,
	by?: Visitor,
): Promise<Response> {
	const order = booked?.orders[0];
	const name = site?.name ?? (booked ? names(booked).where : t`the website`);
	const stage: Stage =
		one?.status === "new"
			? {
					is: t`Waiting for an answer`,
					means: one.offers_until
						? t`${name} has your offer. They take offers until ${date(one.offers_until)}, and choose after that.`
						: t`${name} has your request and hasn’t answered it yet.`,
				}
			: one?.status === "declined"
				? { is: t`Declined`, means: t`${name} can’t run this one.` }
				: stageOf(booked, name, now);
	const ads = booked?.creatives.length ? adsOf(booked, dayIn(now, booked.sites[0]?.time_zone ?? "UTC")) : one ? [askedAd(one, by ? undefined : site)] : [];
	const today = dayIn(now, booked?.sites[0]?.time_zone ?? "UTC");
	let needs: Need[] = [];
	if (booked && order && answerable(order) && !lapsed(order, today) && (order.ends === "" || order.ends >= today)) {
		const ids = booked.creatives.map((ad) => ad.id);
		const [answers, talk] = await Promise.all([answersFor(db, ids), talkOn(db, ids)]);
		const sizes = [...new Set(booked.placements.flatMap((one) => parts(one.sizes)))];
		needs = needsOf(order, { ...booked, requests: one ? [one] : [] }, answers, today);
		const all = booked.creatives.map((ad, at) =>
			answering(
				db,
				ad,
				ads[at],
				answers,
				name,
				pathname,
				now,
				sizes,
				talk,
				isAsSent(order, ad, one ? [one] : []),
				ad.format === "banner" && booked.creatives.slice(0, at).some((each) => shownSame(each, ad)),
				unkept?.creative === ad.id ? unkept : undefined,
			),
		);
		ads.splice(0, ads.length, ...(await Promise.all(all)));
	}
	const { starts, ends } = (order ?? one) as { starts: string; ends: string };
	const papers = order && (await papersOf(db, order.id));
	const links = order && (await linksOf(db, order.id));
	const teller = order && order.kind !== "house" ? await tellerOf(db, order.id) : null;
	const shared = order?.status === "draft" ? null : links?.results;
	const again = by ? by.pass : links?.order;
	const theirs = order && order.kind !== "house" && again ? await theirsBy(db, again, now) : null;
	// The names a page has are its own site's.
	const sites = site ? [site] : (booked?.sites ?? []);
	const prices = order && booked ? pricesTold(order, booked) : [];
	const pages = parts(one?.pages ?? "").map((key) => sites.flatMap((each) => each.pages).find((each) => each.key === key)?.name ?? key);
	return page(
		unkept ? 422 : 200,
		t`${stage.is}: your ad on ${name}`,
		`${homeward(by)}<header><p class="hint">${t`Your ad on ${esc(name)}`}</p><h1>${esc(stage.is)}</h1><p>${esc(stage.means)}</p></header>
		${one?.reply ? `<div class="box"><h2>${t`From ${esc(name)}`}</h2>${paragraphs(one.reply)}</div>` : ""}
		${
			by && !shared
				? ""
				: `<p class="box">${by ? "" : `${t`<strong>Keep this page’s address to yourself.</strong> It is your only way back, and whoever has it sees this page.`} `}${
						shared
							? `${t`To show someone the results, send them <a href="/results/${shared}">${esc(linkAddress(server, "results", shared))}</a>${by ? t`, which they open without signing in` : t` instead`}.`}`
							: ""
					}</p>`
		}
		${papers ? agreementBox(papers, booked, name, today, pathname) : ""}
		${order && isWaiting(order, needs, today) ? needsBox(order, needs, today) : ""}
		${order && booked ? payingBox(order, name, today, pathname, await payingOf(db, order, unsure)) : ""}
		${order && booked && order.kind !== "house" ? creditBox(order, await creditsOf(db, order.sponsor_id), name, today) : ""}
		${order ? await invoiceBox(db, order) : ""}
		${booked && order ? await resultsOf(db, booked, now, `<h2>${t`Results`}</h2>`) : ""}
		${teller ? tellerBox(teller, server) : ""}
		${order ? showBox(await showcaseOf(db, order.id), name, pathname, server) : ""}
		${order?.political && order.notice ? `<p class="box">${t`<strong>Your ad is marked as political.</strong> Its label names who is behind it and links to <a href="/notice/${order.notice_key}">a public notice</a>. Tell ${esc(name)} at once if anything there is wrong or has changed.`}</p>` : ""}
		${ads.length > 0 ? `<h2>${t`Your ad`}</h2>${ads.join("")}` : ""}
		${theirs ? againBox(theirs, booked?.sites ?? [], pathname, searchParams.has("kept") || (ends !== "" && ends < today)) : ""}
		<h2>${t`Booking`}</h2>
		<dl>${one ? `<dt>${t`Package`}</dt><dd>${esc(one.package)}</dd>` : ""}${pages.length > 0 ? `<dt>${t`Pages`}</dt><dd>${esc(pages.join(", "))}</dd>` : ""}<dt>${t`Dates`}</dt><dd>${esc(span(starts, ends))}</dd>${(
			booked?.mentions ?? []
		)
			.map((each) => `<dt>${told(SHORT[each.kind])}</dt><dd>${esc(each.name)}, ${esc(date(each.day))}</dd>`)
			.join(
				"",
			)}${one?.status === "new" ? `<dt>${one.offers_until ? t`Your offer` : t`Price`}</dt><dd>${[`${price(one)}${one.offers_until && one.voice > 0 && one.placements ? t`, for ${one.voice}% of the views` : ""}`, ...((one.agreed && (JSON.parse(one.agreed) as Agreed).steps) || [])].map(esc).join(`<br>`)}</dd>` : ""}${one && isBriefed({ post: one.post, channels: one.dates }) && !booked ? `<dt>${t`Posts, episodes and other dates`}</dt><dd>${esc((one.agreed && (JSON.parse(one.agreed) as Agreed).post) || sayPost(one.post, one.starts))}</dd>` : ""}${one?.brief ? `<dt>${t`What it should be about`}</dt><dd>${esc(one.brief).replaceAll("\n", "<br>")}</dd>` : ""}${prices.length > 0 ? `<dt>${t`Price`}</dt><dd>${prices.map(([line, said]) => `${esc(line)}: ${esc(said)}`).join(`<br>`)}</dd>` : ""}</dl>
		${booked && order ? await changeBox(db, booked, order, name, pathname, today, now) : ""}
		${one?.agreed ? `<p><a href="${esc(pathname)}?summary">${t`What you asked for${(JSON.parse(one.agreed) as Agreed).terms ? t` and agreed to` : ""}, to print or keep`}</a></p>` : ""}`,
		sites[0],
	);
}

/** Whether two banners are the same ad in another size. */
const shownSame = (one: Creative, other: Creative): boolean =>
	(["format", "sponsored", "url", "alt"] as const).every((name) => one[name] === other[name]) && one.img !== other.img;

/** What the ad still waits for, as the operator sees it too (needs.ts). */
function needsBox(order: Order, needs: Need[], today: string): string {
	const open = needs.some((one) => !one.done);
	const until =
		order.ad_due && lacking(needs).length > 0
			? `<p>${order.ad_due < today ? t`The last day for your ad was <strong>${esc(date(order.ad_due))}</strong>. Nothing was cancelled, but please send what is missing.` : t`The last day for your ad is <strong>${esc(date(order.ad_due))}</strong>: ${timeLeft(order.ad_due, today)}.`}</p>`
			: "";
	return `<div class="box"><h2>${open ? t`What your ad still needs` : t`Your ad has everything it needs`}</h2>${until}<ul class="needs">${needs
		.map(
			(one) =>
				`<li><strong>${one.done ? t`Done` : t`Missing`}</strong> <span>${one.what === "approved" ? t`Your yes` : esc(one.name)}${one.says ? `. ${esc(one.says)}` : ""}</span></li>`,
		)
		.join("")}</ul></div>`;
}

const moment = (seconds: number): string => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** Whether the document of an order waits for its sponsor. */
const awaits = (papers: Papers, order: Order, booked: Records, today: string): boolean =>
	["waiting", "changed"].includes(standsAt(papers, order, booked)) && acceptable(order, booked, today);

/** That a document waits, and those that were accepted, on an order's page. */
function agreementBox(papers: Papers, booked: Records | null, name: string, today: string, path: string): string {
	const order = booked?.orders[0];
	if (!booked || !order) return "";
	const waits = awaits(papers, order, booked, today);
	return `${
		waits
			? `<p class="box">${papers.accepted.length > 0 ? t`<strong>The booking changed after you accepted it.</strong> <a href="${esc(path)}?agreement">Read the new insertion order and accept it</a>` : t`<strong>${esc(name)} asks you to accept an insertion order.</strong> <a href="${esc(path)}?agreement">Read the insertion order and accept it</a>`}</p>`
			: ""
	}${papers.accepted
		.map(
			(one) =>
				`<p><a href="${esc(path)}?agreement=${one.id}">${t`Insertion order ${esc((JSON.parse(one.words) as Words).number)}, accepted on ${esc(date(new Date(one.at * 1000).toISOString().slice(0, 10)))}`}</a></p>`,
		)
		.join("")}`;
}

/** An insertion order: one that was accepted, word for word, or the one that waits, with the field for a name. */
async function agreementPage(
	db: D1Database,
	booked: Records,
	order: Order,
	which: string,
	url: URL,
	now: number,
	wrong?: { name: string; says: string },
): Promise<Response> {
	const papers = await papersOf(db, order.id);
	const site = siteOf(order, booked);
	const old = papers.accepted.find((one) => String(one.id) === which);
	if (old && url.searchParams.has("words"))
		return new Response(old.words, {
			headers: {
				"Content-Type": "text/plain; charset=utf-8",
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
				"Referrer-Policy": "same-origin",
			},
		});
	const today = dayIn(now, site?.time_zone ?? "UTC");
	if (!old && (which !== "" || !site || !papers.ask || !awaits(papers, order, booked, today)))
		return say(
			404,
			t`There is no insertion order here`,
			t`It may have been accepted already, or it isn’t asked for any longer. The page of your booking says where it stands.`,
		);
	const text = old?.words ?? JSON.stringify(writeWords(order, booked, site as Site, papers.ask as Ask, papers.accepted.length));
	const it = JSON.parse(text) as Words;
	const party = (words: string) => esc(words).replaceAll("\n", "<br>");
	return page(
		wrong ? 422 : 200,
		t`Insertion order ${it.number}: ${it.site}`,
		`<header><p class="hint">${esc(it.site)}</p><h1>${t`Insertion order ${esc(it.number)}`}</h1>${old ? "" : `<p>${t`Read it, then accept it at the end. It isn’t accepted yet.`}</p>`}</header>
		<dl><dt>${t`Publisher`}</dt><dd>${party(it.publisher)}</dd><dt>${t`Sponsor`}</dt><dd>${party(it.sponsor)}</dd>${it.lines.map(([name, said]) => `<dt>${esc(name)}</dt><dd>${party(said)}</dd>`).join("")}<dt>${t`Price`}</dt><dd><strong>${esc(it.price)}</strong></dd></dl>
		<h2>${t`Terms`}</h2>${it.terms ? paragraphs(it.terms) : `<p>${t`There are no further terms.`}</p>`}
		<h2>${t`What this is`}</h2>${it.says.map((one) => `<p>${esc(one)}</p>`).join("")}
		${
			old
				? `<h2>${t`Accepted`}</h2><p>${t`${old.name ? `${t`<strong>${esc(old.name)}</strong> typed their name and accepted this`}` : t`This was accepted`} on ${moment(old.at)}.`}</p>
			<p class="hint">${
				old.cleared
					? t`Personal details were taken out of it later, so its fingerprint no longer fits its words.`
					: `${t`The fingerprint (SHA-256) of <a href="${esc(url.pathname)}?agreement=${old.id}&amp;words">its exact words</a> changes with any letter of them:`}`
			}<br><code>${esc(old.hash)}</code></p>
			<p class="hint shown">${t`To keep this on paper, print the page, or save it as a PDF from your browser’s print screen. <a href="${esc(url.pathname)}">Back to your booking</a>`}</p>`
				: `<form class="shown" method="post" action="${esc(url.pathname)}"><h2>${t`Accept it`}</h2>
			<input type="hidden" name="do" value="accept"><input type="hidden" name="mark" value="${await hashOf(text)}">
			<div class="field"><label for="name">${t`Your first and last name`}</label>${wrong ? `<p class="problem" id="name-wrong">${esc(wrong.says)}</p>` : ""}<input id="name" name="name" type="text" autocomplete="name" required maxlength="${LONGEST_NAME}" value="${esc(wrong?.name ?? "")}"${wrong ? ' aria-invalid="true" aria-describedby="name-wrong"' : ""}><p class="hint">${t`Your name, the time and these exact words are kept with the booking.`}</p></div>
			<button>${t`Accept this insertion order`}</button></form>`
		}`,
		site,
	);
}

/** Keep a sponsor's acceptance, of exactly the words they were shown. */
async function accepting(db: D1Database, booked: Records, order: Order, sent: URLSearchParams, url: URL, now: number): Promise<Response> {
	const papers = await papersOf(db, order.id);
	const site = siteOf(order, booked);
	const to = (id: number) => new Response(null, { status: 303, headers: { Location: `${url.pathname}?agreement=${id}`, "Cache-Control": "no-store" } });
	// Pressed twice, it is kept once.
	if (standsAt(papers, order, booked) === "accepted") return to(papers.accepted[0].id);
	const today = dayIn(now, site?.time_zone ?? "UTC");
	if (!site || !papers.ask || !awaits(papers, order, booked, today))
		return say(409, t`This can’t be accepted now`, t`Go back and reload the page of your booking. It says where it stands.`);
	const words = writeWords(order, booked, site, papers.ask, papers.accepted.length);
	if (sent.get("mark") !== (await hashOf(JSON.stringify(words))))
		return say(
			409,
			t`The insertion order has changed`,
			t`It was changed after you opened the page, so nothing was accepted. Go back and reload the page to read it as it is now.`,
		);
	const name = clean(sent.get("name") ?? "");
	const says = name === "" ? t`Type your name to accept it.` : name.length > LONGEST_NAME ? t`Use ${LONGEST_NAME} characters or fewer.` : "";
	if (says) return agreementPage(db, booked, order, "", url, now, { name, says });
	const kept = await accept(db, order, booked, words, papers, name, await mainOf(db, url.origin), now);
	const [latest] = (await papersOf(db, order.id)).accepted;
	return kept || latest ? to(latest.id) : say(409, t`This can’t be accepted now`, t`Go back and reload the page of your booking. It says where it stands.`);
}

/** What was agreed, exactly as it was on that day, to print or keep. */
function summaryPage(one: SponsorRequest | null, site: Site | undefined): Response {
	if (!one?.agreed) return say(404, t`There is no summary here`, t`This booking wasn’t made from a request, or it is from before summaries were kept.`);
	const it = JSON.parse(one.agreed) as Agreed;
	const lines: [string, string][] = [
		[t`Website`, it.site],
		[t`Package`, it.package],
		[t`Where`, it.where],
		[t`Pages`, it.where && (it.pages || t`Every page`)],
		[t`Dates`, span(it.starts, it.ends)],
		[t`Posts, episodes and other dates`, it.post ?? ""],
		[t`What it should be about`, it.brief ?? ""],
		[
			t`Share`,
			it.where &&
				`${it.voice > 0 ? t`${it.voice}% of the views` : t`Taking turns with other sponsors`}${it.whole ? t`, with no other sponsor on the page` : ""}`,
		],
		[it.offer ? t`Price they offered` : t`Price`, it.price],
		[t`How it came about`, (it.steps ?? []).join("; ")],
		[t`Payment`, it.prepaid ? t`Before the ad runs` : ""],
		[t`Renewing`, it.renew_days ? t`${count(it.renew_days)} to renew before others are offered the days after these` : ""],
		[t`Sponsor`, it.sponsored],
		[t`Kind of ad`, told(FORMATS[it.format ?? ""])],
		[t`Picture`, it.picture ?? ""],
		[t`Headline`, it.title ?? ""],
		[t`Their website`, it.website],
		[t`Email`, it.email],
		[t`Message`, it.desc],
		[t`Link text`, it.ctatext],
		[t`Opens`, it.url],
		[t`Picture shows`, it.alt ?? ""],
		[t`In the 30 days before`, it.past ?? ""],
		[t`They added`, it.note],
	];
	const answer = one.status === "new" ? t`Not answered yet` : t`${one.status === "booked" ? t`Answered` : t`Declined`} by ${it.site}`;
	const who = `${esc(it.sponsored)}${it.email ? ` (${esc(it.email)})` : ""}`;
	return page(
		200,
		t`Summary: ${it.sponsored} on ${it.site}`,
		`<header><p class="hint">${it.offer ? t`Offer` : t`Request ${one.id}`}</p><h1>${t`${esc(it.sponsored)} on ${esc(it.site)}`}</h1>
			<p>${t`This is what was asked for${it.terms ? t` and agreed to` : ""} on that day. It never changes, so changes made to the booking later aren’t in it.`}</p></header>
		<dl>${lines
			.filter(([, said]) => said !== "")
			.map(([name, said]) => `<dt>${name}</dt><dd>${esc(said)}</dd>`)
			.join("")}</dl>
		<h2>${it.terms ? t`Accepted` : t`Sent`}</h2>
		<p>${it.terms ? t`${who} accepted the terms below and sent this on ${moment(it.at)}.` : t`${who} sent this on ${moment(it.at)}.`}</p>
		<p>${esc(answer)}${one.answered ? t` on ${moment(one.answered)}` : ""}.</p>
		${it.terms ? `<h2>${t`Terms`}</h2>${paragraphs(it.terms)}` : ""}`,
		site,
	);
}

/** The color a button's words are read best in, on another one. */
function over(color: string): string {
	const [red, green, blue] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	// Where black and white are as easy to read as each other.
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#000" : "#fff";
}

/** A site's own look. Its values are checked again here, because a backup can bring any. */
function look(site: Site | undefined): { style: string; own: string; icon: string; logo: string } {
	const color = site && COLOR.test(site.color) ? site.color : "";
	const own = stylesOf(site);
	const file = site && IMAGE_KEY.test(site.logo) ? `/v1/image/${esc(site.logo)}` : "";
	return {
		style: color ? `:root { --brand: ${color}; --over: ${over(color)}; } @media screen { body { border-block-start: 0.375rem solid var(--brand); } }` : "",
		// In an element of its own, so that a mistake in it ends there.
		own: own && `<style>${own}</style>`,
		icon: file ? `<link rel="icon" href="${file}">` : "",
		logo: file ? `<p class="logo"><img src="${file}" alt="${esc(site?.name ?? "")}"></p>` : "",
	};
}

export const say = (code: number, title: string, words: string): Response => page(code, title, `<h1>${esc(title)}</h1><p>${esc(words)}</p>`);

/** What a page has beyond the plain ones: its own styles and script, and what surrounds its main part. */
export interface Extra {
	/** What goes in its head, as HTML. */
	head?: string;
	style?: string;
	script?: string;
	before?: string;
	after?: string;
}

/** The body is escaped by whoever wrote it. A script runs only when it is ours, by a word made for each answer. */
export function page(
	code: number,
	title: string,
	body: string,
	site?: Site,
	{ head = "", style: more = "", script = "", before = "", after = "" }: Extra = {},
): Response {
	const once = script && newKey();
	const { style, own, icon, logo } = look(site);
	return new Response(
		`<!doctype html>
<html lang="${language()}" dir="${direction()}"${script && language() !== "en" ? ` data-words="${esc(scripted())}"` : ""}>
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<meta name="robots" content="noindex">
		<title>${esc(title)}</title>
		${icon}${head}
		<style>${STYLE}${more}${style}</style>${own}
	</head>
	<body>
		${before}<main>${logo}${body}</main>${after}${script && `<script nonce="${once}">${script}</script>`}
	</body>
</html>
`,
		{
			status: code,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Content-Security-Policy": `default-src 'none'; ${script && `script-src 'nonce-${once}'; `}style-src 'unsafe-inline'; media-src 'self'; img-src 'self'${script && ` blob:; connect-src 'self'`}; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
				// A private page's address goes to no other website.
				"Referrer-Policy": "same-origin",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

/** How the pictures of the form look that is sent with a script (client/cut.js). */
const CUTTER = `
.cutter > * { margin-block: 0.75rem; }
.point { position: relative; display: inline-block; max-width: 100%; line-height: 0; cursor: crosshair; touch-action: none; }
.point img { max-width: 100%; max-height: 20rem; border-radius: 0.375rem; }
.point i { position: absolute; width: 1.75rem; height: 1.75rem; margin: -0.875rem; border: 3px solid #fff; border-radius: 50%; box-shadow: 0 0 0 2px #000, inset 0 0 0 1px #000; pointer-events: none; }
.cutter label { display: flex; gap: 0.75rem; align-items: center; font-weight: 400; }
.cutter input[type=range] { flex: 1; width: auto; margin: 0; padding: 0; border: 0; background: none; accent-color: var(--brand); }
.cutter input[type=checkbox] { width: 1.125rem; height: 1.125rem; margin: 0; }
.cutter input[type=color] { width: 3rem; height: 2rem; margin: 0; padding: 0.125rem; }
.cutter figure { margin: 0 0 1rem; }
.cutter canvas { display: block; max-width: 100%; height: auto; border: 1px solid var(--line); }
`;

const STYLE = `
:root { color-scheme: light dark; --brand: CanvasText; --over: Canvas; --line: light-dark(#c9c9c9, #555); --quiet: light-dark(#595959, #b3b3b3); --wrong: light-dark(#b3261e, #ffb4ab); }
* { box-sizing: border-box; }
body { margin: 0; background: Canvas; color: CanvasText; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
main { max-width: 40rem; margin-inline: auto; padding: 3rem 1.25rem 4rem; }
header { margin-block-end: 2rem; }
h1 { margin: 0 0 0.75rem; font-size: 2rem; line-height: 1.2; }
h2 { margin: 2rem 0 0.5rem; font-size: 1.25rem; line-height: 1.3; }
p { margin: 0 0 0.75rem; }
fieldset { min-width: 0; margin: 0 0 2rem; padding: 0; border: 0; }
legend { padding: 0; margin-block-end: 0.5rem; font-size: 1.25rem; font-weight: 600; }
.field { margin-block-end: 1.25rem; }
form > .field { margin-block-end: 2rem; }
.field label { display: block; font-weight: 600; }
pre { margin: 0; padding: 0.75rem 1rem; overflow-x: auto; border-radius: 0.375rem; background: light-dark(#f3f3f3, #262626); font-size: 0.875rem; }
.hint { color: var(--quiet); font-size: 0.9375rem; }
tr:has(+ tr > .said) > * { border: 0; padding-block-end: 0; }
td.said { text-align: start; }
.field .hint, .field .problem { margin: 0; }
input:not([type=radio], [type=checkbox]), select, textarea { display: block; width: 100%; margin-block-start: 0.25rem; padding: 0.625rem; border: 1px solid var(--quiet); border-radius: 0.375rem; background: Field; color: FieldText; font: inherit; }
input[type=date] { max-width: 14rem; }
input:is([type=url], [type=email]) { direction: ltr; }
textarea, .ad p { unicode-bidi: plaintext; }
[aria-invalid=true] { border-color: var(--wrong) !important; }
.package { display: flex; gap: 0.75rem; padding: 1rem; margin-block-end: 0.75rem; border: 1px solid var(--line); border-radius: 0.5rem; cursor: pointer; }
.package:has(:checked) { border-color: CanvasText; box-shadow: inset 0 0 0 1px CanvasText; }
.package input { flex: none; width: 1.125rem; height: 1.125rem; margin: 0.1875rem 0 0; }
.package > span { flex: 1; min-width: 0; }
.package > span > span { display: block; }
.package .named { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 0.75rem; }
.problem { color: var(--wrong); font-weight: 600; }
.box, .ad { padding: 1rem; border: 1px solid var(--line); border-radius: 0.5rem; }
.box { margin-block-end: 1rem; }
.box h2, .box h3 { margin-block-start: 0; }
.needs, .talk ol { padding: 0; list-style: none; }
.talk li { padding-block: 0.75rem; border-block-start: 1px solid var(--line); }
.talk li p { margin-block: 0 0.25rem; overflow-wrap: anywhere; }
.needs li { display: grid; grid-template-columns: 5rem 1fr; gap: 0.75rem; padding-block: 0.375rem; }
.box > :last-child, .ad > :last-child { margin-block-end: 0; }
.ad { margin-block-end: 0.75rem; }
.ad :is(img, video) { display: block; max-width: 100%; height: auto; margin-block-end: 0.75rem; }
.ad audio { display: block; width: 100%; margin-block-end: 0.75rem; }
.ad + figure { margin: 0 0 0.75rem; }
.ad + figure img { display: block; max-width: 100%; height: auto; max-height: 20rem; }
.dark { padding: 1rem; border-radius: 0.5rem; background: #14181a; color: #fff; }
.ad iframe { display: block; max-width: 100%; border: 0; margin-block-end: 0.75rem; color-scheme: light; }
.quote > * { display: block; }
[hidden] { display: none !important; }
.terms { max-height: 16rem; overflow-y: auto; }
.agree { display: flex; gap: 0.75rem; cursor: pointer; }
.agree input { flex: none; width: 1.125rem; height: 1.125rem; margin: 0.1875rem 0 0; }
.field .agree { display: flex; font-weight: 400; }
.agree + .agree { margin-block-start: 0.5rem; }
form:not(:has([data-post]:checked)) .brief, form:has([data-alone]:checked) :is(.kinds, .picture, .alt, .title, .desc, .ctatext, .for-ad), form:not(:has([data-alone]:checked)) .for-post, form:has([name=format][value=text]:checked) :is(.picture, .alt, .title, .for-image), form:has([name=format][value=banner]:checked) :is(.title, .desc, .ctatext, .for-image), form:has([name=format][value=image]:checked) .for-banner { display: none; }
.unseen { position: absolute; inset-inline-start: -999rem; }
button { padding: 0.75rem 1.5rem; border: 0; border-radius: 0.375rem; background: var(--brand); color: var(--over); font: inherit; font-weight: 600; cursor: pointer; }
.button { display: inline-block; padding: 0.75rem 1.5rem; border-radius: 0.375rem; background: var(--brand); color: var(--over); font-weight: 600; text-decoration: none; }
:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
.wide { overflow-x: auto; margin-block-end: 0.75rem; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0.5rem 0.5rem 0.5rem 0; border-block-end: 1px solid var(--line); text-align: end; }
th { font-weight: 400; overflow-wrap: normal; }
th:first-child { text-align: start; }
thead th, .total > * { font-weight: 600; }
dl { display: grid; grid-template-columns: fit-content(8rem) 1fr; gap: 0.25rem 1.5rem; margin: 0; }
dt { color: var(--quiet); }
dd { margin: 0; }
section { margin-block-end: 2rem; }
details { margin-block: 0.75rem; }
button.quiet, .button.quiet { border: 1px solid var(--quiet); background: none; color: inherit; }
.mine, .own { display: grid; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); gap: 0.75rem; margin: 0.5rem 0 1rem; padding: 0; list-style: none; }
.mine label { display: flex; gap: 0.5rem; align-items: center; padding: 0.5rem; border: 1px solid var(--line); border-radius: 0.375rem; font-weight: 400; cursor: pointer; }
.mine label:has(:checked) { border-color: CanvasText; box-shadow: inset 0 0 0 1px CanvasText; }
.mine img, .own img { display: block; width: 100%; height: 5rem; object-fit: contain; }
.mine span { flex: 1; min-width: 0; }
.own li { display: flex; flex-direction: column; gap: 0.5rem; justify-content: space-between; padding: 0.5rem; border: 1px solid var(--line); border-radius: 0.375rem; font-size: 0.875rem; }
.own button { padding: 0.5rem 0.75rem; width: 100%; }
.waiting { margin-block-start: 2.5rem; }
summary { cursor: pointer; text-decoration: underline; }
details[open] > summary { margin-block-end: 1rem; }
.part > summary { text-decoration: none; }
.part { margin-block: 1.75rem; }
.more { margin-block: 0 1.5rem; }
.part > summary > :is(h2, h3) { display: inline; }
.logo { margin-block-end: 1.5rem; }
.logo img { display: block; max-width: 14rem; max-height: 4rem; }
@media (prefers-color-scheme: dark) { .logo img { padding: 0.5rem; border-radius: 0.375rem; background: #fff; } }
.printed { display: none; }
@media print {
	:root { color-scheme: light; }
	body { font-size: 0.8125rem; }
	main { max-width: none; padding: 0; }
	header { margin-block-end: 1rem; }
	h1 { font-size: 1.5rem; }
	h2 { margin-block-start: 1rem; break-after: avoid; }
	a { color: inherit; }
	th, td { padding-block: 0.1875rem; }
	tr, .ad, .box { break-inside: avoid; }
	.ad img { max-height: 10rem; }
	.wide { overflow: visible; }
	.logo img { padding: 0; }
	.hint { font-size: 0.75rem; }
	.shown { display: none; }
	.printed { display: block; }
}
`;
