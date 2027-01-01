/**
 * The ad endpoints. They answer before EmDash does and use only the Flight
 * database, so a problem in EmDash's screens doesn't stop ads.
 *
 * - GET  /<site>/flight.js  the site's script, with its placements
 * - POST /v1/decide         what each placement shows
 * - POST /v1/count          what happened to it
 * - POST /v1/preview        the creative a preview link shows
 * - GET  /v1/image/<key>    a picture an image ad shows
 * - GET  /v1/html/<code>   an HTML ad's own page, for its frame, and its files beside it
 * - GET  /v1/pick.js        what a page opened to choose a spot runs
 * - POST /v1/pick           the spot that was clicked there
 * - GET  /v1/kinds.js       what draws the kinds of ad that are more than words and a picture
 * - GET  /v1/draft.js       what shows a sponsor the ad they are still typing
 * - GET  /v1/places.js      what puts ads between the items of a list, at the window's edge and as a reader leaves
 * - GET  /v1/why.js         what a pressed label runs, on a site whose readers can ask why they see an ad
 * - POST /v1/answer         an answer to a poll, and how others answered
 * - POST /v1/reached        what a house ad led to, from the page behind it
 * - POST /v1/report         what a reader says is wrong with an ad
 * - GET  /go/<key>          a tracked link, such as one in a sponsored post
 * - POST /sold/<address>     what a sponsor's own system says was sold (outcomes.ts)
 * - GET  /data/<key>/<file>  what another program reads (feeds.ts)
 * - POST /api/v1/<call>     what a program with a key reads and changes (api.ts)
 *
 * One for a site's readers (named.ts):
 *
 * - /<site>/sponsors        who sponsors the site, and how their messages are labeled and counted
 *
 * And seven for sponsors, not for websites (sponsor.ts, and proposals.ts and invoices.ts for the last two):
 *
 * - /<site>/sponsor         what the site offers, and the form to ask for it
 * - /<site>/sponsor/<key>   where one request stands, for who sent it
 * - /order/<key>            where one booking stands, for its sponsor
 * - /results/<key>          how its ads are doing, for anyone the sponsor shows
 * - /stop/<key>             stops the results a sponsor gets by email
 * - /proposal/<key>         what one sponsor was offered, as it was sent
 * - /invoice/<key>          an invoice or a credit note, as it was written
 * - /notice/<key>[.json]    the public notice of a political ad (notice.ts)
 * - /shown/<key>            the results of an order that is over, once its sponsor agreed (showcase.ts)
 *
 * And for a sponsor who signs in (portal.ts):
 *
 * - /account                every booking of the sponsors their account is for
 */

import { mainOf } from "./address.ts";
import { FILM_TYPES, isFilm, SOUND_TYPES } from "./limits.ts";
import { waitUntil } from "cloudflare:workers";

import script from "./client/flight.js?raw";
import account from "./client/account.js?raw";
import frame from "./client/frame.js?raw";
import picker from "./client/pick.js?raw";
import beginner from "./client/begun.js?raw";
import cutter from "./client/cut.js?raw";
import pricer from "./client/price.js?raw";
import kinds from "./client/kinds.js?raw";
import placer from "./client/places.js?raw";
import drafter from "./client/draft.js?raw";
import trier from "./client/try.js?raw";
import why from "./client/why.js?raw";
import { ADS_OF } from "./ads.ts";
import { api, MOST_SENT } from "./api.ts";
import { readBody } from "./body.ts";
import { isBot } from "./bots.ts";
import { isHost } from "./networks.ts";
import { count } from "./count.ts";
import { follow } from "./clicks.ts";
import { IMAGE_KEY, IMAGE_TYPES, isWorded } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { MOST_COMPANIES } from "./consent.ts";
import { decide, type Near, read } from "./decide.ts";
import { type Fills, stepsOf } from "./engine.ts";
import { failed, hasFailed, writeFailed } from "./failed.ts";
import { feed } from "./feeds.ts";
import { serveHtml } from "./html.ts";
import { isLinkKind } from "./links.ts";
import { picture, pressed, readCode } from "./mail.ts";
import { CAME_FROM, finder, isAddress, isWord, matcher, parts } from "./pages.ts";
import { isTopic, TOPIC } from "./topics.ts";
import { reach, SALES, sold, type Taken } from "./outcomes.ts";
import { pick } from "./pick.ts";
import { drafting, preview } from "./preview.ts";
import { keyOf, serverId } from "./key.ts";
import { ready } from "./schema.ts";
import { shorten } from "./sender.ts";
import type { Sender } from "./rules.ts";
import { type SiteRow, toSite } from "./sites.ts";
import { namedPage } from "./named.ts";
import { noticePage } from "./notice.ts";
import { invoicePage } from "./invoices.ts";
import { portal } from "./portal.ts";
import { answer as answered } from "./poll.ts";
import { proposalPage } from "./proposals.ts";
import { report } from "./reports.ts";
import { answering } from "./speaking.ts";
import { isOwn, orderPage, shownPage, sponsorPage, stopPage } from "./sponsor.ts";
import { say } from "./shell.ts";
import { dayIn } from "./time.ts";
import { hex } from "./tokens.ts";
import { VERSION } from "./updates.ts";
import { addVisit, isVisit, opensOffer } from "./visits.ts";
import { metered, noteRequest } from "./usage.ts";

export interface FlightEnv {
	FLIGHT_DB: D1Database;
	FLIGHT_LIMIT: RateLimit;
	/** The same for everyone at one address, such as an office. */
	FLIGHT_CROWD: RateLimit;
	/** Few tries a minute: setup codes (setup.ts), and discount codes. */
	SETUP_LIMIT: RateLimit;
	/** The most pictures and links of one placement's emails that one network may ask for in a minute. A mail service asks for all its readers at once, so it is far more than a reader's. A server from before 0.95.0 has none until it is deployed again. */
	FLIGHT_MAIL?: RateLimit;
	/** The media library's files. */
	MEDIA: R2Bucket;
}

/** The longest body either address reads, in bytes. */
const MOST_BODY = 20000;

/** Whether an address is a website's, for its ads, and not one that a person or another program opens. */
export const isAd = (request: Request): boolean => /^\/v1\/|\/flight\.js$/.test(new URL(request.url).pathname);

/** Answer one of Flight's addresses, or return null for anything else. */
export function handleFlight(request: Request, real: FlightEnv): Promise<Response> | null {
	// What an ad uses is known from its counts (usage.ts). Without a database this is a branch preview.
	const isPage = !isAd(request) && Boolean(real.FLIGHT_DB);
	const answer = answering(() => route(request, isPage ? { ...real, FLIGHT_DB: metered(real.FLIGHT_DB, "pages") } : real));
	if (answer && isPage) noteRequest(real.FLIGHT_DB, "pages");
	return answer && real.FLIGHT_DB ? noted(answer, request, real.FLIGHT_DB) : answer;
}

/** What failed is written down after the answer (failed.ts). It costs an ad nothing while nothing did. */
async function noted(answer: Promise<Response>, request: Request, db: D1Database): Promise<Response> {
	try {
		return await answer;
	} catch (error) {
		failed(error, isAd(request) ? "ads" : "pages");
		return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
	} finally {
		if (hasFailed()) waitUntil(writeFailed(metered(db, "pages"), clock()));
	}
}

function route(request: Request, env: FlightEnv): Promise<Response> | null {
	const { pathname, origin } = new URL(request.url);
	const site = /^\/([a-z][a-z0-9-]{0,39})\/flight\.js$/.exec(pathname);
	if (site) return serveScript(env.FLIGHT_DB, site[1], origin);
	const page = /^\/([a-z][a-z0-9-]{0,39})\/sponsor(?:\/([a-f0-9]{32}))?\/?$/.exec(pathname);
	if (page && !page[2] && request.method === "POST" && new URL(request.url).searchParams.has("begun")) return onBegun(request, env, page[1]);
	if (page) {
		const answer = sponsorPage(
			request,
			env.FLIGHT_DB,
			page[1],
			page[2],
			() => sender(request, env, 3),
			() => tooMany(request, env, "sponsor"),
			clock(),
			env.MEDIA,
			fetch,
			pricer,
			async () => !(await env.SETUP_LIMIT.limit({ key: `code:${await sender(request, env)}` })).success,
			cutter,
			trier,
			beginner,
		);
		if (page[2] || !opensOffer(request)) return answer;
		return answer.then((opened) => {
			if (opened.ok) waitUntil(addVisit(env.FLIGHT_DB, page[1], "offer", "opened", clock()).catch((error) => failed(error)));
			return opened;
		});
	}
	const named = /^\/([a-z][a-z0-9-]{0,39})\/sponsors\/?$/.exec(pathname)?.[1];
	// The guide has a page at /guide/sponsors (handbook.ts), so no site has that key (store.ts).
	if (named && named !== "guide") return namedPage(request, env.FLIGHT_DB, named, () => tooMany(request, env, "sponsor"), clock());
	const [, kind, key] = /^\/(order|results)\/([a-f0-9]{32})\/?$/.exec(pathname) ?? [];
	if (isLinkKind(kind)) return orderPage(request, env.FLIGHT_DB, kind, key, () => tooMany(request, env, "sponsor"), clock(), fetch, env.MEDIA);
	const stop = /^\/stop\/([a-f0-9]{32})\/?$/.exec(pathname)?.[1];
	if (stop) return stopPage(request, env.FLIGHT_DB, stop, () => tooMany(request, env, "sponsor"), clock());
	const shown = /^\/shown\/([a-f0-9]{32})\/?$/.exec(pathname)?.[1];
	if (shown) return shownPage(request, env.FLIGHT_DB, shown, () => tooMany(request, env, "sponsor"));
	const [, about, json] = /^\/notice\/([a-f0-9]{32})(\.json)?\/?$/.exec(pathname) ?? [];
	if (about) return noticePage(request, env.FLIGHT_DB, about, json !== undefined, () => tooMany(request, env, "sponsor"));
	const paper = /^\/invoice\/([a-f0-9]{32})\/?$/.exec(pathname)?.[1];
	if (paper) return invoicePage(request, env.FLIGHT_DB, paper, () => tooMany(request, env, "sponsor"));
	const offer = /^\/proposal\/([a-f0-9]{32})\/?$/.exec(pathname)?.[1];
	if (offer)
		return proposalPage(request, env.FLIGHT_DB, offer, () => tooMany(request, env, "sponsor"), clock(), {
			bucket: env.MEDIA,
			sender: () => sender(request, env, 3),
			cutter,
		});
	const signed = /^\/account(?:\/?|(\/(?:key|new\/[a-f0-9]{64}|orders\/\d{1,15}|results\/\d{1,15}))\/?)$/.exec(pathname);
	if (signed) {
		const about = { db: env.FLIGHT_DB, now: clock(), tooMany: () => tooMany(request, env, "account"), script: account, bucket: env.MEDIA };
		return portal(request, signed[1] ?? "", about);
	}
	const link = /^\/go\/([a-z0-9-]{3,40})\/?$/i.exec(pathname)?.[1];
	if (link) return go(request, env, link.toLowerCase());
	const teller = /^\/sold\/([a-f0-9]{32})\/?$/.exec(pathname)?.[1];
	if (teller) return onSold(request, env, teller);
	const call = /^\/api\/v1(?:\/([a-z_.]{0,40}))?\/?$/.exec(pathname);
	if (call) return onApi(request, env, call[1] ?? "", origin);
	const read = /^\/data\/([a-f0-9]{32})\/([a-z]{1,20})\.(csv|json)$/.exec(pathname);
	if (read) return feed(request, env.FLIGHT_DB, read[1], read[2], read[3], () => tooMany(request, env, "data"), clock());
	const mail = /^\/v1\/e\/([a-z][a-z0-9-]{0,39})\/([a-z][a-z0-9-]{0,39})\/(img|go)$/.exec(pathname);
	if (mail) return inEmail(request, env, mail[1], mail[2], mail[3] as "img" | "go");
	if (pathname.startsWith("/v1/image/")) return serveImage(env.MEDIA, pathname.slice("/v1/image/".length));
	if (pathname.startsWith("/v1/film/")) return serveFilm(env.MEDIA, pathname.slice("/v1/film/".length), request.headers.get("Range"));
	if (pathname.startsWith("/v1/html/")) return htmlAd(request, env, pathname.slice("/v1/html/".length), origin);
	// For the daily look from outside (scripts/update.mjs). It says nothing else.
	if (pathname === "/v1/version") return Promise.resolve(Response.json({ version: VERSION }, { headers: { "Cache-Control": "no-store" } }));
	if (pathname === "/v1/here") return serverId(env.FLIGHT_DB).then((server) => Response.json({ server }, { headers: { "Cache-Control": "no-store" } }));
	if (pathname === "/v1/decide") return answer(request, env, onDecide);
	if (pathname === "/v1/preview") return answer(request, env, onPreview);
	if (pathname === "/v1/pick") return answer(request, env, onPick);
	if (pathname === "/v1/pick.js") return Promise.resolve(new Response(picker, { headers: { ...SCRIPT, "Cache-Control": "public, max-age=300" } }));
	if (pathname === "/v1/count") return answer(request, env, onCount);
	if (pathname === "/v1/answer") return answer(request, env, onAnswer);
	if (pathname === "/v1/reached") return answer(request, env, onReached);
	if (pathname === "/v1/report") return answer(request, env, onReport);
	if (pathname === "/v1/kinds.js") return Promise.resolve(new Response(kinds, { headers: { ...SCRIPT, "Cache-Control": "public, max-age=300" } }));
	if (pathname === "/v1/places.js") return Promise.resolve(new Response(placer, { headers: { ...SCRIPT, "Cache-Control": "public, max-age=300" } }));
	if (pathname === "/v1/draft.js") return Promise.resolve(new Response(drafter, { headers: { ...SCRIPT, "Cache-Control": "public, max-age=300" } }));
	if (pathname === "/v1/why.js") return Promise.resolve(new Response(why, { headers: { ...SCRIPT, "Cache-Control": "public, max-age=300" } }));
	return null;
}

/** Who counts that a visitor opened a site's media kit, after the answer. */
export const kitOpened =
	(request: Request, db: D1Database) =>
	(key: string): void => {
		if (isVisit(request)) waitUntil(addVisit(metered(db, "pages"), key, "kit", "opened", clock()).catch((error) => failed(error)));
	};

/** Somebody began to fill in the form for sponsors. That is all it says, and a page that hears no answer goes on. */
async function onBegun(request: Request, env: FlightEnv, key: string): Promise<Response> {
	const none = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
	if (!isOwn(request) || bot(request) || (await tooMany(request, env, "sponsor"))) return none();
	await addVisit(env.FLIGHT_DB, key, "offer", "begun", clock());
	return none();
}

type Handler = (request: Request, env: FlightEnv, body: unknown) => Promise<Response>;

async function answer(request: Request, env: FlightEnv, handler: Handler): Promise<Response> {
	if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
	const headers = {
		"Cache-Control": "no-store",
		"Access-Control-Allow-Origin": request.headers.get("Origin") ?? "null",
		Vary: "Origin",
	};
	let response: Response;
	try {
		response = await handler(request, env, await readQuestion(request));
	} catch (error) {
		failed(error, "ads");
		response = refused();
	}
	for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
	return response;
}

const refused = () => Response.json({ ok: false });

const bot = (request: Request): boolean => isBot(request.headers.get("User-Agent"));
/** The country a request comes from, by its address, or empty when Cloudflare can't say. */
const countryIn = (request: Request): string => {
	const { country } = (request.cf ?? {}) as { country?: unknown };
	return typeof country === "string" ? country : "";
};
/** The region, city and time zone it comes from, as far as Cloudflare can say. They go no further than the decision. */
const nearIn = (request: Request): Near => {
	const { region, regionCode, city, timezone } = (request.cf ?? {}) as Record<string, unknown>;
	const text = (one: unknown): one is string => typeof one === "string" && one !== "";
	return { region: [region, regionCode].filter(text), city: text(city) ? city : "", zone: text(timezone) ? timezone : "" };
};
/** The number of the network it comes from, such as a phone company's, or 0. An hour's totals of it are kept, to tell readers from programs (judged.ts). */
const networkOf = (request: Request): number => {
	const network = (request.cf as { asn?: unknown } | undefined)?.asn;
	return typeof network === "number" ? network : 0;
};
/** What the operator can block someone by, besides their network (rules.ts). It goes no further than that. */
const whoIn = (request: Request): Sender => ({
	address: request.headers.get("CF-Connecting-IP") ?? "",
	agent: request.headers.get("User-Agent") ?? "",
	country: countryIn(request),
});
/** Whether it comes from the network of a hosting company. */
const hosted = (request: Request): boolean => isHost(networkOf(request));
const later = (work: Promise<unknown>) => waitUntil(work.catch((error) => failed(error, "ads", "A request wasn't counted")));

/** Do it before the answer, and to its end also when the reader is gone by then: most of this is sent as a page is left. */
async function finish(work: () => Promise<void>, wrong: string): Promise<void> {
	const doing = work().catch((error) => failed(error, "ads", wrong));
	waitUntil(doing);
	await doing;
}

async function onDecide(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	if (await flooding(request, env, "decide", read(body)?.placements.length)) return refused();
	const decision = await decide(
		env.FLIGHT_DB,
		body,
		request.headers.get("Origin"),
		clock(),
		later,
		undefined,
		bot(request),
		countryIn(request),
		request.headers.get("Sec-GPC") === "1",
		nearIn(request),
		{ network: networkOf(request), ...whoIn(request) },
	);
	return decision ? Response.json(decision) : refused();
}

async function onPreview(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	if (await tooMany(request, env, "preview")) return refused();
	const asked = [env.FLIGHT_DB, body, request.headers.get("Origin"), clock()] as const;
	const shown = (await preview(...asked)) ?? (await drafting(...asked));
	return shown ? Response.json(shown) : refused();
}

/** The same answer whatever happened, so a sender learns nothing by probing. */
async function onCount(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	await finish(async () => {
		if (!(await flooding(request, env, "count")))
			await count(env.FLIGHT_DB, body, request.headers.get("Origin"), clock(), bot(request), networkOf(request), whoIn(request));
	}, "A message wasn't counted");
	return Response.json({ ok: true });
}

/** An answer to a poll counts as anything else does, and gets how others answered. */
async function onAnswer(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	if (await flooding(request, env, "count")) return refused();
	return Response.json(
		(await answered(env.FLIGHT_DB, body, request.headers.get("Origin"), clock(), bot(request), networkOf(request), whoIn(request))) ?? { ok: false },
	);
}

/** The same answer whatever happened, as for a count. */
async function onReport(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	await finish(async () => {
		if (!(await tooMany(request, env, "report")))
			await report(env.FLIGHT_DB, body, request.headers.get("Origin"), clock(), await mainOf(env.FLIGHT_DB, new URL(request.url).origin), bot(request));
	}, "A report wasn't kept");
	return Response.json({ ok: true });
}

/** The same answer whatever happened. A bot reaches nothing. */
async function onReached(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	await finish(async () => {
		if (!bot(request) && !(await tooMany(request, env, "reached"))) await reach(env.FLIGHT_DB, body, request.headers.get("Origin"), clock());
	}, "A result wasn't counted");
	return Response.json({ ok: true });
}

/** What is said to a sponsor's system, which a person reads when they set it up. */
const TAKEN: Record<Taken, [status: number, says: string]> = {
	counted: [200, ""],
	unknown: [403, "The address or the secret is wrong, or was turned off."],
	unreadable: [400, `Send JSON such as {"what":"sale","times":1}. What can be ${Object.keys(SALES).join(", ")}, and times a whole number from 1 to 1000.`],
	full: [429, "More was reported today than is counted in a day."],
};

/** A sale, from a sponsor's own system. The secret comes in a header, or in the body from a tool that can't send one. */
async function onSold(request: Request, env: FlightEnv, address: string): Promise<Response> {
	const say = (status: number, error: string, more: Record<string, string> = {}) =>
		Response.json(error ? { ok: false, error } : { ok: true }, { status, headers: { "Cache-Control": "no-store", ...more } });
	if (request.method !== "POST") return say(405, "Send this with POST.", { Allow: "POST" });
	try {
		if (await tooMany(request, env, "sold")) return say(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" });
		const body = await readQuestion(request);
		const [, header] = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "") ?? [];
		const secret = header ?? (body as { secret?: unknown } | null)?.secret;
		return say(...TAKEN[await sold(env.FLIGHT_DB, address, typeof secret === "string" ? secret : "", body, clock())]);
	} catch (error) {
		failed(error);
		return say(503, "Something went wrong. Try again in a few minutes.", { "Retry-After": "300" });
	}
}

/** A call from another program. It reaches the media library too, as the MCP tools do. */
const onApi = (request: Request, env: FlightEnv, path: string, origin: string): Promise<Response> =>
	api(request, path, {
		db: env.FLIGHT_DB,
		library: (env as FlightEnv & { DB: D1Database }).DB,
		bucket: env.MEDIA,
		server: () => mainOf(env.FLIGHT_DB, origin),
		now: clock(),
		sender: () => tooMany(request, env, "api"),
		flooded: async (id) => !(await env.FLIGHT_LIMIT.limit({ key: `api-key:${id}` })).success,
		body: () => readBody(request, MOST_SENT),
	});

/** Send a reader on. Counting never keeps them waiting, or from getting there. */
async function go(request: Request, env: FlightEnv, key: string): Promise<Response> {
	if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
	try {
		const found = await follow(env.FLIGHT_DB, key, request, clock());
		if (!found) return say(404, "There is nothing here", "Check that you have the whole link.");
		const { to, keep } = found;
		if (keep) later(visited(request, env, keep));
		return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
	} catch (error) {
		failed(error);
		return say(503, "Something went wrong", "Try again in a few minutes.");
	}
}

async function visited(request: Request, env: FlightEnv, keep: (sender: string, browser: string) => Promise<unknown>): Promise<void> {
	if (await tooMany(request, env, "go")) return;
	const who = await sender(request, env);
	const browser = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${who}.${request.headers.get("User-Agent") ?? ""}`));
	await keep(who.slice(0, 32), hex(browser).slice(0, 16));
}

async function onPick(request: Request, env: FlightEnv, body: unknown): Promise<Response> {
	if (await tooMany(request, env, "pick")) return refused();
	return Response.json((await pick(env.FLIGHT_DB, body, request.headers.get("Origin"), clock())) ?? { ok: false });
}

const clock = () => Math.floor(Date.now() / 1000);

/** A JSON body sent as text/plain, or null. */
async function readQuestion(request: Request): Promise<unknown> {
	if (Number(request.headers.get("Content-Length") ?? 0) > MOST_BODY) return null;
	try {
		const body = await readBody(request, MOST_BODY);
		return body && JSON.parse(new TextDecoder().decode(body));
	} catch {
		return null;
	}
}

/** Who is asking, for today: an address, shortened and scrambled. */
async function sender(request: Request, env: FlightEnv, groups?: 3): Promise<string> {
	const address = request.headers.get("CF-Connecting-IP") ?? "";
	const secret = await keyOf(env.FLIGHT_DB);
	const day = new Date().toISOString().slice(0, 10);
	return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}.${day}.${shorten(address, groups)}`)));
}

/**
 * Whether a page's requests are too many: more than one reader makes in a
 * minute, or a large office together. An office shares an address, so its
 * readers are told apart by their browsers. Nothing about them is stored.
 *
 * @param many How much of it this request asks for, because one can ask for a page full of ads.
 */
async function flooding(request: Request, env: FlightEnv, what: string, many = 1): Promise<boolean> {
	const who = await sender(request, env);
	const browser = (request.headers.get("User-Agent") ?? "").slice(0, 300);
	const allowed = await Promise.all(
		Array.from({ length: many }, () => [
			env.FLIGHT_LIMIT.limit({ key: `${what}:${who}:${browser}` }),
			env.FLIGHT_CROWD.limit({ key: `${what}:${who}` }),
		]).flat(),
	);
	return allowed.some((one) => !one.success);
}

/** Whether this sender has sent too much in the last minute. Nothing about them is stored. */
export async function tooMany(request: Request, env: FlightEnv, what: string): Promise<boolean> {
	return !(await env.FLIGHT_LIMIT.limit({ key: `${what}:${await sender(request, env)}` })).success;
}

/** Only pictures, by the ID they were uploaded with. An upload never changes, so browsers keep it. */
async function serveImage(bucket: R2Bucket, key: string): Promise<Response> {
	const type = IMAGE_TYPES[IMAGE_KEY.exec(key)?.[1].toLowerCase() ?? ""];
	const file = type ? await bucket.get(key) : null;
	if (!file) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
	return new Response(file.body, {
		headers: {
			"Content-Type": type,
			"Content-Length": String(file.size),
			"Cache-Control": "public, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Cross-Origin-Resource-Policy": "cross-origin",
		},
	});
}

/** A film or a recording, or the part of it a browser asks for: Safari plays nothing it can't have in parts. */
async function serveFilm(bucket: R2Bucket, key: string, asked: string | null): Promise<Response> {
	const type = isFilm(key) ? { ...FILM_TYPES, ...SOUND_TYPES }[key.split(".").at(-1)?.toLowerCase() ?? ""] : undefined;
	const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(asked ?? "") ?? [];
	// Several parts at once, or anything else that can't be read, gets it whole, as the standard says.
	const end = to ? Number(to) : undefined;
	const range = from ? { offset: Number(from), ...(end !== undefined && { length: end - Number(from) + 1 }) } : end !== undefined ? { suffix: end } : undefined;
	const nothing = new Response(null, { status: 416 });
	if (end !== undefined && (from ? end < Number(from) : end === 0)) return nothing;
	// It throws for a part that begins after the end.
	const file = type ? await bucket.get(key, range && { range }).catch((error) => void (range ? 0 : failed(error, "ads", "A picture or film"))) : null;
	if (file === undefined && range) return nothing;
	if (!file) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
	const first = from ? Number(from) : range ? Math.max(0, file.size - (end as number)) : 0;
	const last = from && end !== undefined ? Math.min(file.size, end + 1) : file.size;
	return new Response(file.body, {
		status: range ? 206 : 200,
		headers: {
			"Content-Type": type as string,
			"Content-Length": String(last - first),
			...(range && { "Content-Range": `bytes ${first}-${last - 1}/${file.size}` }),
			"Accept-Ranges": "bytes",
			"Cache-Control": "public, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Cross-Origin-Resource-Policy": "cross-origin",
		},
	});
}

/** An HTML ad's page, or a file of it. Only what is known is looked for, and a frame that gets nothing says so to the page by staying silent. */
async function htmlAd(request: Request, env: FlightEnv, path: string, server: string): Promise<Response> {
	if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
	try {
		return await serveHtml(env.FLIGHT_DB, env.MEDIA, path, server, frame);
	} catch (error) {
		failed(error, "ads");
		return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
	}
}

/**
 * An email's picture, or its link (mail.ts). Mail services ask for all their
 * readers through a few addresses, so the limit is by network and placement,
 * and by reader where the email names one. What is over it is still answered,
 * because a missing picture breaks someone's email, and isn't counted.
 */
async function inEmail(request: Request, env: FlightEnv, site: string, placement: string, what: "img" | "go"): Promise<Response> {
	if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
	const { searchParams } = new URL(request.url);
	const asked = { site, placement, email: searchParams.get("e"), reader: searchParams.get("r") };
	// What an email's ads use is known from what the database says of each query (usage.ts).
	const db = metered(env.FLIGHT_DB, "ads");
	noteRequest(env.FLIGHT_DB, "ads");
	const network = String((request.cf as { asn?: unknown } | undefined)?.asn ?? "");
	const reader = readCode(asked.reader);
	const name = reader && hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${readCode(asked.email)}.${reader}`))).slice(0, 16);
	const allowed = await Promise.all([
		(env.FLIGHT_MAIL ?? env.FLIGHT_CROWD).limit({ key: `mail:${site}/${placement}:${network}` }),
		...(name ? [env.FLIGHT_LIMIT.limit({ key: `mail:${site}/${placement}:${name}` })] : []),
	]);
	const agent = request.headers.get("User-Agent") ?? "";
	const sender = {
		bot: isBot(agent),
		// Apple Mail loads an email's pictures ahead of its reader, through a relay that says nothing else about itself.
		ahead: agent === "Mozilla/5.0",
		hosted: hosted(request),
		flood: allowed.some((one) => !one.success),
		only: request.method === "HEAD",
	};
	if (what === "img") return picture(db, env.MEDIA, asked, clock(), sender, later);
	try {
		return await pressed(db, asked, clock(), sender, later);
	} catch (error) {
		failed(error, "ads");
		return say(503, "Something went wrong", "Try again in a few minutes.");
	}
}

interface PlacementRow extends Fills {
	consent: number;
	key: string;
	selector: string;
	position: string;
	formats: string;
	sizes: string;
	height: number;
	autoplay: number;
}

const SCRIPT = { "Content-Type": "text/javascript; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" };

/** How long the script may be kept, by a browser and by a started Worker together, in seconds. */
const SCRIPT_KEPT = 300;
/** Of that, how long a started Worker keeps it: a busy site's readers then don't wait for the database. */
const SCRIPT_HERE = 60;
/** The scripts made lately, by site and server. An address that no site has is there without one. */
type Made = { text: string | null; at: number };
const scripts = new WeakMap<D1Database, Map<string, Made>>();
/** How many of them a started Worker keeps. */
const MOST_SCRIPTS = 500;

/** The script holds the site's placements and its list of addresses, and nothing about sponsors, so it may be cached. */
async function serveScript(db: D1Database, key: string, server: string): Promise<Response> {
	const lately = scripts.get(db) ?? new Map<string, Made>();
	scripts.set(db, lately);
	const send = ({ text, at }: Made) =>
		text === null
			? new Response("// Flight: no site has this address.\n", { status: 404, headers: { ...SCRIPT, "Cache-Control": "no-store" } })
			: new Response(text, { headers: { ...SCRIPT, "Cache-Control": `public, max-age=${SCRIPT_KEPT - (clock() - at)}` } });
	const keep = (text: string | null): Made => {
		// The oldest goes, so that made-up addresses can't fill the memory.
		if (lately.size >= MOST_SCRIPTS) lately.delete(lately.keys().next().value as string);
		const made = { text, at: clock() };
		lately.delete(which);
		lately.set(which, made);
		return made;
	};
	const which = `${server} ${key}`;
	const before = lately.get(which);
	if (before && clock() - before.at < SCRIPT_HERE) return send(before);
	try {
		await ready(db);
		const [sites, placements, needing, aimed] = await db.batch([
			db.prepare("SELECT * FROM sites WHERE key = ?").bind(key),
			db
				.prepare(
					"SELECT key, selector, position, formats, sizes, height, autoplay, consent, fill_1, fill_2, fill_3 FROM placements WHERE enabled = 1 AND position <> 'email' AND site_id = (SELECT id FROM sites WHERE key = ?) ORDER BY id",
				)
				.bind(key),
			// The companies the ads on this site need, and not those of another site: the script asks the site's consent tool about.
			db
				.prepare(
					`SELECT DISTINCT needs FROM creatives WHERE needs <> '' AND id IN (${ADS_OF("f.placement_id IN (SELECT id FROM placements WHERE site_id = (SELECT id FROM sites WHERE key = ?1)) AND f.enabled = 1 AND (f.ends = '' OR f.ends >= ?2) AND f.order_id IN (SELECT id FROM orders WHERE status = 'authorized' AND (ends = '' OR ends >= ?2))")})`,
				)
				// Yesterday in UTC is over nowhere yet.
				.bind(key, dayIn(clock() - 86400, "UTC")),
			// What a flight is for that only the browser knows. Nothing else about a visit is asked, or sent.
			db
				.prepare(
					`SELECT MAX(f.languages <> '') AS language, MAX(f.sources <> '') AS source, MAX(f.data <> '') AS less FROM flights f
					WHERE f.placement_id IN (SELECT id FROM placements WHERE site_id = (SELECT id FROM sites WHERE key = ?1)) AND f.enabled = 1 AND (f.ends = '' OR f.ends >= ?2)`,
				)
				.bind(key, dayIn(clock() - 86400, "UTC")),
		]);
		const row = (sites.results as SiteRow[])[0];
		if (!row) return send(keep(null));
		const site = toSite(row);
		const needs = [...new Set((needing.results as { needs: string }[]).flatMap((one) => parts(one.needs)))];
		const tags = (placements.results as PlacementRow[]).some((one) => one.consent === 1 && stepsOf(one).includes("network"));
		const asks = aimed.results[0] as Record<"language" | "source" | "less", number | null>;
		const listed = site.pages.map((page) => page.key);
		const words = listed.filter(isWord).map(finder);
		const topics = listed.filter(isTopic).map((one) => one.slice(TOPIC.length));
		const config = {
			server,
			site: site.key,
			label: site.label,
			// Whether the label can be pressed, and what the site is called there.
			...(site.why && { why: site.name }),
			// Whether to say how long each ad stayed in view.
			...(site.timing && { time: true }),
			// Whether to say whom the reader lets in, and which companies to ask about.
			...((tags || (site.holds && needs.length > 0)) && {
				consent: needs
					.map(Number)
					.filter((one) => one > 0)
					.slice(0, MOST_COMPANIES),
			}),
			// Whether to ask for nothing before the reader said yes.
			...(site.waits && { wait: true }),
			pages: listed.filter(isAddress).map(matcher),
			...(words.length > 0 && { words }),
			...(topics.length > 0 && { topics }),
			...((asks.language || asks.source || asks.less) && {
				visit: { ...(asks.language && { language: true }), ...(asks.source && { source: CAME_FROM }), ...(asks.less && { less: true }) },
			}),
			placements: site.enabled
				? (placements.results as PlacementRow[]).map(({ key: id, selector, position, formats, sizes, height, autoplay }) => ({
						id,
						selector,
						position,
						sizes: parts(formats).some((format) => formatOf(format).sized) ? parts(sizes) : [],
						onlyBanners: !parts(formats).some(isWorded),
						height,
						// Whether a film may begin by itself, where the reader asked for no calm.
						...(autoplay && { autoplay: true }),
					}))
				: [],
		};
		return send(keep(script.replace("__FLIGHT_CONFIG__", () => JSON.stringify(config))));
	} catch (error) {
		failed(error, "ads");
		return new Response("// Flight isn’t available.\n", { status: 503, headers: { ...SCRIPT, "Cache-Control": "no-store" } });
	}
}
