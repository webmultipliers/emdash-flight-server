/**
 * The pages of a sponsor's account (accounts.ts), for whoever signs in to it:
 *
 * - /account                    every booking of its sponsors, or the way in
 * - /account/new/<key>          makes a passkey, with a link from an administrator
 * - /account/key                what the browser and signin.ts say to each other
 * - /account/orders/<order>     a booking's page, as its private link shows it
 * - /account/results/<order>    the same for its results
 *
 * Whether an account opens an order is asked with every request (opens() in
 * accounts.ts), and one it doesn't open looks like one that isn't there. A page
 * is only changed by a form of this server, which every POST here is checked for.
 */

import { failed } from "./failed.ts";
import { isEmail } from "./positions.ts";
import { saidInEmails, sum } from "./report.ts";
import { type Account, accountPage, anyone, linkedTo, opens, ROLES, shownTo } from "./accounts.ts";
import { answersFor } from "./approvals.ts";
import { readBody } from "./body.ts";
import { saying } from "./creative.ts";
import { loadOrders, onlyOrder } from "./load.ts";
import { isWaiting, needsOf } from "./needs.ts";
import { passFor } from "./shelf.ts";
import {
	askToEnter,
	askToMake,
	cookieFor,
	dropPasskey,
	enter,
	invited,
	LATELY,
	leave,
	type Maker,
	MOST_PASSKEYS,
	make,
	noCookie,
	passkeysOf,
	type Session,
	sessionOf,
} from "./signin.ts";
import { speak } from "./speaking.ts";
import { isOwn, names, ownForm, showOrder, span, stageOf } from "./sponsor.ts";
import { esc, type Extra, page, say } from "./shell.ts";
import { Problem, type Records, type SponsorRequest } from "./store.ts";
import type { Send } from "./stripe.ts";
import { dayIn, written as date } from "./time.ts";
import { locale, t, told } from "./words.ts";

/** How many bookings one page lists. */
const LISTED = 50;
/** The longest answer of a browser it reads, in bytes. */
const MOST_ANSWER = 20_000;

export interface Portal {
	db: D1Database;
	now: number;
	tooMany: () => Promise<boolean>;
	/** What asks for a passkey (client/account.js). The router gives it. */
	script: string;
	send?: Send;
	bucket?: R2Bucket;
}

const seeOther = (to: string, cookie = ""): Response =>
	new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", ...(cookie && { "Set-Cookie": cookie }) } });
const nothing = (): Response => say(404, t`There is nothing here`, t`Check that you have the whole address.`);

/** Answer an address under /account. */
export async function portal(request: Request, path: string, about: Portal): Promise<Response> {
	const { db, now, tooMany } = about;
	try {
		if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		if (!(await anyone(db))) return nothing();
		await speak({ language: await languageFor(request, db) });
		if (path === "/key") return await talkKeys(request, db, now);
		const link = /^\/new\/([a-f0-9]{64})$/.exec(path)?.[1];
		if (link) return await making(request, link, about);
		const [, kind, id] = /^\/(orders|results)\/(\d{1,15})$/.exec(path) ?? [];
		if (path !== "" && !kind) return nothing();
		const session = await sessionOf(request, db, now);
		if (!session)
			return request.method === "POST" ? say(401, t`You are signed out`, t`Nothing was sent. Go back, reload the page and sign in.`) : entrance(about.script);
		if (!kind) return request.method === "POST" ? await settings(request, db, session, now) : await home(request, session, about);
		return await booking(request, session, kind === "orders" ? "order" : "results", Number(id), about);
	} catch (error) {
		failed(error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}

/** An account can have bookings on several sites. Where those speak different languages, the browser's own decides. */
async function languageFor(request: Request, db: D1Database): Promise<string> {
	const { results } = await db.prepare("SELECT DISTINCT language FROM sites WHERE enabled = 1").all<{ language: string }>();
	const some = results.map((one) => one.language);
	const wants = (request.headers.get("Accept-Language") ?? "").split(",").map((one) => one.trim().slice(0, 2).toLowerCase());
	return some.length === 1 ? some[0] : (wants.find((one) => some.includes(one)) ?? "en");
}

/** One booking, for an account that opens it. */
async function booking(
	request: Request,
	session: Session,
	kind: "order" | "results",
	id: number,
	{ db, now, send = fetch, bucket }: Portal,
): Promise<Response> {
	if (kind === "results" && request.method === "POST") return new Response(null, { status: 405, headers: { Allow: "GET" } });
	if (!(await opens(db, session.account.id, id, kind))) return nothing();
	return showOrder(request, db, kind, id, now, send, bucket, { pass: await passFor(db, session, id, now) });
}

/** What the script needs to know, and where it says what went wrong. */
const asking = (what: "in" | "new" | "add", label: string, link = "", quiet = false): string =>
	`<p data-passkey="${what}"${link && ` data-link="${link}"`} hidden><button type="button"${quiet ? ' class="quiet"' : ""}>${label}</button></p><p class="problem" role="alert" data-wrong="${what}"></p>`;
const noScript = (): string =>
	`<noscript><p>${t`Signing in needs JavaScript, because your browser asks your device for the passkey. A booking’s private link works without it.`}</p></noscript>`;

/** The way in. It stays at the address that was asked for, so that signing in leads there. */
const entrance = (script: string): Response =>
	page(
		401,
		t`Sign in`,
		`<h1>${t`Sign in`}</h1><p>${t`See your bookings, ads and results in one place.`}</p>${asking("in", t`Sign in with a passkey`)}${noScript()}
		<p class="hint">${t`Lost your passkey, or it isn’t found? Ask the website you sponsor for a new link. There is no other way in.`}</p>`,
		undefined,
		{ script },
	);

/** The page of a link to make a passkey with. */
async function making(request: Request, link: string, { db, now, script }: Portal): Promise<Response> {
	if (request.method === "POST") return new Response(null, { status: 405, headers: { Allow: "GET" } });
	const found = await invited(db, link, now);
	if (!found)
		return say(
			404,
			t`This link doesn’t work any more`,
			t`It works once, and for three days. If you have a passkey already, sign in at /account. Otherwise ask for a new link.`,
		);
	const some = await linkedTo(db, found.account.id);
	const has = (await passkeysOf(db, found.account.id)).length > 0;
	return page(
		200,
		t`Make your passkey`,
		`<h1>${t`Make your passkey`}</h1><p>${t`This account is for ${esc(found.account.name)}${some.length > 0 ? t`. It opens the bookings of ${esc(some.map((one) => one.name).join(", "))}` : ""}.`}</p>
		<p>${t`A passkey takes the place of a password. Your device keeps it, and asks for your face, your finger or your code when you sign in.`}</p>
		${has ? `<p class="box">${t`<strong>It replaces the ones you have.</strong> Every earlier passkey of this account stops working, and it is signed out everywhere else.`}</p>` : ""}
		${asking("new", t`Make a passkey`, link)}${noScript()}
		<p class="hint">${t`Not you? Close this page. Whoever uses this link gets into the account.`}</p>`,
		undefined,
		{ script },
	);
}

/** What the script asks and answers. Anything that goes wrong is said in words for the person. */
async function talkKeys(request: Request, db: D1Database, now: number): Promise<Response> {
	const answer = (status: number, body: object, cookie = "") =>
		Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(cookie && { "Set-Cookie": cookie }) } });
	if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
	if (!isOwn(request) || !(request.headers.get("Content-Type") ?? "").startsWith("application/json"))
		return answer(400, { problem: t`Reload the page and try again.` });
	const read = await readBody(request, MOST_ANSWER);
	let body: { what?: unknown; link?: unknown; answer?: unknown };
	try {
		body = JSON.parse(new TextDecoder().decode(read ?? new Uint8Array())) ?? {};
	} catch {
		return answer(400, { problem: t`Reload the page and try again.` });
	}
	const url = new URL(request.url);
	const { what, link, answer: response } = body;
	try {
		if (what === "in") {
			if (response === undefined) return answer(200, await askToEnter(db, url, now));
			return answer(200, { done: true }, cookieFor(url, await enter(db, url, response, now)));
		}
		let by: Maker;
		if (what === "new") {
			const invite = await invited(db, link, now);
			if (!invite) return answer(403, { problem: t`This link was used already, or is too old. Ask for a new one.` });
			by = { invite };
		} else if (what === "add") {
			const session = await sessionOf(request, db, now);
			if (!session) return answer(401, { problem: t`You are signed out. Reload the page and sign in.` });
			if (session.at <= now - LATELY) return answer(403, { problem: t`Sign out and in again first. It shows that it is you.` });
			by = { session };
		} else return answer(400, { problem: t`Reload the page and try again.` });
		if (response === undefined) return answer(200, await askToMake(db, url, by, now));
		const key = await make(db, url, by, response, now);
		return answer(200, { done: true }, key ? cookieFor(url, key) : "");
	} catch (error) {
		if (!(error instanceof Problem)) throw error;
		return answer(403, { problem: error.message });
	}
}

/** Signing out, and which passkeys there are. */
async function settings(request: Request, db: D1Database, session: Session, now: number): Promise<Response> {
	const sent = await ownForm(request);
	const url = new URL(request.url);
	try {
		if (sent?.get("do") === "out") {
			await leave(db, session, false);
			return seeOther("/account", noCookie(url));
		}
		if (sent?.get("do") === "others") await leave(db, session, true);
		else if (sent?.get("do") === "drop") await dropPasskey(db, session, sent.get("passkey") ?? "", now);
		else return say(400, t`That couldn’t be sent`, t`Go back, reload the page and try again.`);
		return seeOther("/account#passkeys");
	} catch (error) {
		if (!(error instanceof Problem)) throw error;
		return say(409, t`Nothing was changed`, error.message);
	}
}

const LIST = `
.bookings { margin: 0 0 1rem; padding: 0; list-style: none; }
.bookings li { padding: 1rem; margin-block-end: 0.75rem; border: 1px solid var(--line); border-radius: 0.5rem; }
.bookings li > :last-child { margin-block-end: 0; }
.bookings h3 { margin: 0 0 0.25rem; font-size: 1.0625rem; }
.bookings p { margin-block-end: 0.25rem; }
.keys { padding: 0; list-style: none; }
.keys li { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; justify-content: space-between; padding-block: 0.75rem; border-block-start: 1px solid var(--line); }
.actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-block: 1rem; }
`;

/** Every booking of an account, by sponsor, and how it signs in. */
async function home(request: Request, session: Session, { db, now, script }: Portal): Promise<Response> {
	const { account } = session;
	const before = /^\d{1,15}$/.exec(new URL(request.url).searchParams.get("before") ?? "")?.[0] ?? "0";
	const [linked, shown] = await Promise.all([linkedTo(db, account.id), shownTo(db, account.id, Number(before), LISTED)]);
	const all = await loadOrders(db, shown.orders);
	const [requests, answers] = await Promise.all([
		db.prepare("SELECT * FROM sponsor_requests WHERE order_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(shown.orders)).all<SponsorRequest>(),
		answersFor(
			db,
			all.creatives.map((one) => one.id),
		),
	]);
	const listed = shown.orders.map((id) => {
		const booked = onlyOrder(all, id);
		const its = requests.results.filter((one) => one.order_id === id);
		const sponsor = booked.orders[0].sponsor_id;
		const role = linked.find((one) => one.sponsor === sponsor)?.role;
		const { where, who } = names(booked);
		const stage = stageOf(booked, who, now);
		const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
		const waits =
			role === "order" && !stage.over && isWaiting(booked.orders[0], needsOf(booked.orders[0], { ...booked, requests: its }, answers, today), today);
		return { sponsor, over: stage.over === true, html: line(booked, where, stage.is, waits, role === "order") };
	});
	const list = (some: typeof listed) => `<ul class="bookings">${some.map((one) => one.html).join("")}</ul>`;
	const parts = linked.map(({ sponsor, name, role }) => {
		const its = listed.filter((one) => one.sponsor === sponsor);
		const over = its.filter((one) => one.over);
		const on = its.filter((one) => !one.over);
		return `<section><h2>${esc(name)}</h2>${role === "results" ? `<p class="hint">${told(ROLES.results)}</p>` : ""}${on.length > 0 ? list(on) : `<p>${before === "0" ? t`Nothing is booked now.` : t`Nothing more is booked.`}</p>`}${
			over.length > 0 ? `<details${on.length === 0 ? " open" : ""}><summary>${t`Over (${over.length})`}</summary>${list(over)}</details>` : ""
		}</section>`;
	});
	// With bookings on a single website, it looks like that website's own pages.
	const extra: Extra = { script, style: LIST };
	return page(
		200,
		t`Your bookings`,
		`<header><p class="hint">${esc(account.name)}</p><h1>${t`Your bookings`}</h1></header>
		${parts.length > 0 ? parts.join("") : `<p>${t`This account isn’t linked to a sponsor at the moment. Ask the website you sponsor.`}</p>`}
		${before !== "0" || shown.more ? `<p>${before !== "0" ? `<a href="/account">${t`Latest bookings`}</a> ` : ""}${shown.more ? `<a href="/account?before=${shown.orders.at(-1)}">${t`Earlier bookings`}</a>` : ""}</p>` : ""}
		${await signedIn(db, session, account)}`,
		all.sites.length === 1 ? all.sites[0] : undefined,
		extra,
	);
}

/** One booking in the list. It is named by its ad, because an order's own name is for the operator. */
function line(booked: Records, where: string, stage: string, waits: boolean, whole: boolean): string {
	const [order] = booked.orders;
	const ad = booked.creatives.map(saying).find(Boolean) || t`Your ad`;
	const inEmails = new Set(booked.placements.filter((one) => isEmail(one.position)).map((one) => one.id));
	const web = sum(booked.flights.filter((one) => !inEmails.has(one.placement_id)));
	const mail = sum(booked.flights.filter((one) => inEmails.has(one.placement_id)));
	const counted = `${
		web.served > 0
			? `<p class="hint">${t`Seen ${web.seen.toLocaleString(locale())} times, clicked ${web.clicks.toLocaleString(locale())} times on the website`}</p>`
			: ""
	}${mail.served > 0 ? `<p class="hint">${saidInEmails(mail)}</p>` : ""}`;
	return `<li><h3><a href="${accountPage(whole ? "order" : "results", order.id)}">${esc(ad)}</a></h3><p>${t`${esc(stage)} on ${esc(where)}${waits ? `${t`. <strong>It waits for you.</strong>`}` : ""}`}</p>
		<p class="hint">${esc(span(order.starts, order.ends))}</p>${counted}${whole && order.status !== "draft" ? `<p><a href="${accountPage("results", order.id)}">${t`Results`}</a></p>` : ""}</li>`;
}

async function signedIn(db: D1Database, session: Session, account: Account): Promise<string> {
	const passkeys = await passkeysOf(db, account.id);
	const day = (seconds: number) => esc(date(new Date(seconds * 1000).toISOString().slice(0, 10)));
	const form = (what: string, label: string, more = "") =>
		`<form method="post" action="/account"><input type="hidden" name="do" value="${what}">${more}<button class="quiet">${label}</button></form>`;
	return `<section id="passkeys"><h2>${t`How you sign in`}</h2>
		<p>${t`Make a second passkey on another device, so that losing one doesn’t lock you out.`}</p>
		<ul class="keys">${passkeys
			.map(
				(one) =>
					`<li><span>${t`Made ${day(one.at)}, last used ${day(one.used)}${one.id === session.passkey ? t`. You are signed in with it` : ""}`}</span>${one.id === session.passkey ? "" : form("drop", t`Remove`, `<input type="hidden" name="passkey" value="${esc(one.id)}">`)}</li>`,
			)
			.join("")}</ul>
		${passkeys.length < MOST_PASSKEYS ? asking("add", t`Add a passkey`, "", true) : ""}
		<div class="actions">${form("out", t`Sign out`)}${form("others", t`Sign out everywhere else`)}</div></section>`;
}
