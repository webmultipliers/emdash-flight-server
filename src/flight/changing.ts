/**
 * The page where a sponsor changes a booking that runs: what they can ask for,
 * what it comes to, and one button that says what pressing it does. The rules
 * and the prices are in amend.ts. Whatever isn't made at once is only said to
 * wait: who has the views they would like is nobody's business but the operator's.
 */

import { mainOf } from "./address.ts";
import {
	type Amendment,
	amend,
	amendmentsOf,
	LONGEST_PAUSE,
	packOf,
	quoting,
	sayAmendment,
	sayPrice,
	type Sent,
	sendPicture,
	shareOf,
	takeBack,
	unpausable,
	type Weighed,
	type Wish,
} from "./amend.ts";
import { formatOf } from "./formats.ts";
import { attemptsOf } from "./pay.ts";
import { parts } from "./pages.ts";
import { priceIn } from "./orders.ts";
import { ACCEPTED, MOST_PICTURE, type Picture } from "./pictures.ts";
import { PACKAGES, toPackages } from "./reach.ts";
import { pictureProblem } from "./requests.ts";
import { onward } from "./sponsor.ts";
import { esc, page, paragraphs, say } from "./shell.ts";
import { type Creative, type Order, type Package, Problem, type Records } from "./store.ts";
import type { Send } from "./stripe.ts";
import { addDays, dayIn, span, written as date } from "./time.ts";
import { t } from "./words.ts";

/** How long an answer stays on the page of the booking, in days. */
const SHOWN = 14;

/** What they typed, or null when it is no change of days or views. */
function wishOf(sent: URLSearchParams): Wish | null {
	const number = (name: string) => (sent.get(name)?.trim() ? Number(sent.get(name)) : Number.NaN);
	if (sent.get("change") === "share") return { kind: "share", voice: number("voice") };
	return sent.get("change") === "pause" ? { kind: "pause", starts: sent.get("starts") ?? "", days: number("days") } : null;
}

/** The ads whose picture can be another one. */
const pictured = (booked: Records): Creative[] => booked.creatives.filter((ad) => ["shaped", "sized"].includes(formatOf(ad.format).picture));
const sizesOf = (booked: Records): string[] => [...new Set(booked.placements.flatMap((one) => parts(one.sizes)))];

/** The package of a booking whose sponsor can change it now, or null. */
export async function changeable(db: D1Database, booked: Records | null, today: string): Promise<Package | null> {
	const order = booked?.orders[0];
	if (!order?.package_id) return null;
	const { results } = await db.prepare(`${PACKAGES} WHERE k.id = ?`).bind(order.package_id).all();
	return packOf(order, toPackages(results), today) ?? null;
}

const nothing = (): Response =>
	say(404, t`This booking can’t be changed here`, t`It may have ended, or been paused or cancelled. The page of your booking says where it stands.`);

/** What a sponsor can change, with what they typed and what was wrong with it. */
function menuPage(booked: Records, pack: Package, name: string, path: string, today: string, typed: URLSearchParams, wrong = ""): Response {
	const order = booked.orders[0];
	const share = shareOf(order, booked, today);
	const tomorrow = addDays(today, 1);
	const at = typed.get("change") ?? "";
	const value = (kind: string, field: string) => (at === kind ? esc(typed.get(field) ?? "") : "");
	const problem = (kind: string) => (wrong && at === kind ? `<p class="problem box" role="alert">${esc(wrong)}</p>` : "");
	const free = t`${name} answers anything else.`;
	const bounds = [pack.voice_least > 0 && pack.voice_least < share ? pack.voice_least : 0, pack.voice_most > share ? pack.voice_most : 0];
	const alone =
		bounds[0] || bounds[1]
			? t`${bounds[0] && bounds[1] ? t`From ${bounds[0]}% to ${bounds[1]}%` : bounds[0] ? t`Down to ${bounds[0]}%` : t`Up to ${bounds[1]}%`} needs no answer when the views are free. ${free}`
			: t`${name} answers this.`;
	const get = (kind: string, fields: string, button: string) =>
		`${problem(kind)}<form method="get" action="${esc(path)}"><input type="hidden" name="change" value="${kind}">${fields}<button class="quiet">${button}</button></form>`;
	const field = (id: string, label: string, hint: string, input: string) =>
		`<div class="field"><label for="${id}">${label}</label><p class="hint" id="${id}-hint">${esc(hint)}</p><input id="${id}" aria-describedby="${id}-hint" required ${input}></div>`;
	const ads = pictured(booked);
	return page(
		wrong ? 422 : 200,
		t`Change your booking on ${name}`,
		`<header><p class="hint">${t`Your ad on ${esc(name)}`}</p><h1>${t`Change your booking`}</h1><p>${t`You see what a change costs before anything happens. <a href="${esc(path)}">Back to your booking</a>`}</p></header>
		${
			share > 0
				? `<section><h2>${t`More or less of the views`}</h2><p>${t`Your ad has ${share}% of the views${order.ends ? t` until ${esc(date(order.ends))}` : ""}.`}</p>${get(
						"share",
						field(
							"voice",
							t`New share, in percent`,
							alone,
							`name="voice" type="number" inputmode="numeric" min="1" max="100" value="${value("share", "voice")}"`,
						),
						t`See what it costs`,
					)}</section>`
				: ""
		}
		${
			unpausable(order, booked, today) === "" && order.ends > today
				? `<section><h2>${t`Take a break`}</h2><p>${t`Your ad stops for some days, and gets as many days more at the end. It costs nothing.`}</p>${get(
						"pause",
						`${field("starts", t`First day off`, t`Tomorrow or later`, `name="starts" type="date" min="${tomorrow > order.starts ? tomorrow : addDays(order.starts, 1)}" max="${order.ends}" value="${value("pause", "starts")}"`)}${field(
							"days",
							t`Days off`,
							pack.pause_most > 0
								? pack.pause_most === 1
									? t`One day in all needs no answer when the day at the end is free. ${free}`
									: t`Up to ${pack.pause_most} in all need no answer when the days at the end are free. ${free}`
								: t`${name} answers this.`,
							`name="days" type="number" inputmode="numeric" min="1" max="${LONGEST_PAUSE}" value="${value("pause", "days")}"`,
						)}`,
						t`See the new days`,
					)}</section>`
				: ""
		}
		${
			ads.length > 0
				? `<section><h2>${t`Another picture`}</h2><p>${t`Your ad stays as it is until ${esc(name)} has looked at the new one.`}</p>${problem("picture")}<form method="post" action="${esc(path)}" enctype="multipart/form-data"><input type="hidden" name="do" value="picture">${
						ads.length === 1
							? `<input type="hidden" name="ad" value="${ads[0].id}">`
							: `<div class="field"><label for="ad">${t`Which ad`}</label><select id="ad" name="ad">${ads.map((ad) => `<option value="${ad.id}"${typed.get("ad") === String(ad.id) ? " selected" : ""}>${ad.img_width} × ${ad.img_height}: ${esc(ad.alt || ad.title || ad.sponsored)}</option>`).join("")}</select></div>`
					}${field("picture", t`Picture`, t`A PNG, JPEG, GIF or WebP of up to ${MOST_PICTURE / 1_000_000} MB, in the size of the one it replaces`, `name="picture" type="file" accept="${ACCEPTED}"`)}<button class="quiet">${t`Send the picture`}</button></form></section>`
				: ""
		}
		<h2>${t`Other words`}</h2><p>${t`Ask for them <a href="${esc(path)}${booked.creatives[0] ? `#ad-${booked.creatives[0].id}` : ""}">under your ad</a>. For everything else, write to ${esc(name)} there.`}</p>`,
		booked.sites[0],
	);
}

/** One change, what it comes to, and the button for it. */
function quotePage(found: Weighed, wish: Wish, booked: Records, name: string, path: string, note = ""): Response {
	const { order, was, price, way, left, ends, mark } = found;
	const costs = { price, currency: order.currency };
	const [title, lines]: [string, [string, string][]] =
		wish.kind === "share"
			? [
					t`${wish.voice}% of the views`,
					[
						[t`Now`, t`${was}% of the views`],
						[t`New`, t`${wish.voice}%, from ${way === "ask" ? t`the day it is agreed` : t`today`}${ends ? t` until ${date(ends)}` : ""}`],
						[
							t`Price`,
							price === null
								? t`${name} tells you`
								: price === 0
									? sayPrice(costs)
									: left === 1
										? t`${sayPrice(costs)}, for the one day after today`
										: t`${sayPrice(costs)}, for the ${left} days after today`,
						],
					],
				]
			: [
					wish.days === 1 ? t`A break of one day` : t`A break of ${wish.days} days`,
					[
						[t`Days off`, span(wish.starts, addDays(wish.starts, wish.days - 1))],
						[t`Last day`, t`${date(ends)} instead of ${date(order.ends)}`],
						[t`Price`, sayPrice(costs)],
					],
				];
	const what = {
		now:
			wish.kind === "pause"
				? t`It is made as soon as you press the button.`
				: t`It is made as soon as you press the button. What you get back pays what is still open on this booking first. The rest is kept for your next one.`,
		pay: t`It is made as soon as your payment is there. You pay ${name} on a page of Stripe.`,
		ask: t`${name} looks at this one and answers here. Your ad runs as it is until then.`,
	}[way];
	const button = { now: t`Make this change`, pay: t`Pay ${priceIn(price ?? 0, costs.currency)}`, ask: t`Ask ${name}` }[way];
	const kept =
		wish.kind === "share"
			? [["voice", wish.voice]]
			: [
					["starts", wish.starts],
					["days", wish.days],
				];
	return page(
		note ? 409 : 200,
		t`${title}: your ad on ${name}`,
		`<header><p class="hint">${t`Change your booking on ${esc(name)}`}</p><h1>${esc(title)}</h1></header>
		${note ? `<p class="problem box" role="alert">${esc(note)}</p>` : ""}
		<dl>${lines.map(([label, words]) => `<dt>${label}</dt><dd>${esc(words)}</dd>`).join("")}</dl>
		<form method="post" action="${esc(path)}"><input type="hidden" name="do" value="amend"><input type="hidden" name="change" value="${wish.kind}">${kept
			.map(([key, value]) => `<input type="hidden" name="${key}" value="${esc(value)}">`)
			.join("")}<input type="hidden" name="seen" value="${esc(mark)}">
		<p class="after">${esc(what)}</p><p><button>${esc(button)}</button></p></form>
		<p><a href="${esc(path)}?change">${t`Choose something else`}</a></p>`,
		booked.sites[0],
		{ style: ".after { margin-block: 1.5rem 1rem; }" },
	);
}

/** The page behind "Change this booking". */
export async function changePage(db: D1Database, booked: Records, name: string, url: URL, now: number): Promise<Response> {
	const order = booked.orders[0];
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	const pack = await changeable(db, booked, today);
	if (!pack) return nothing();
	const wish = wishOf(url.searchParams);
	if (!wish) return menuPage(booked, pack, name, url.pathname, today, url.searchParams);
	const found = await quoting(db, order.id, wish, now);
	return typeof found === "string"
		? menuPage(booked, pack, name, url.pathname, today, url.searchParams, found)
		: quotePage(found, wish, booked, name, url.pathname);
}

/** A sponsor pressed the button for a change, sent a picture, or took back what they asked for. Null when it was none of these. */
export async function changeSent(
	db: D1Database,
	booked: Records,
	sent: URLSearchParams,
	picture: Picture | Uint8Array | null,
	name: string,
	url: URL,
	now: number,
	send: Send,
	bucket?: R2Bucket,
): Promise<Response | null> {
	const order = booked.orders[0];
	const does = sent.get("do");
	const home = new Response(null, { status: 303, headers: { Location: `${url.pathname}#change`, "Cache-Control": "no-store" } });
	if (does === "undo") {
		await takeBack(db, order.id, Number(sent.get("id")) || 0, now);
		return home;
	}
	if (does !== "amend" && does !== "picture") return null;
	const today = dayIn(now, booked.sites[0]?.time_zone ?? "UTC");
	const pack = await changeable(db, booked, today);
	if (!pack) return nothing();
	const again = (wrong: string) => menuPage(booked, pack, name, url.pathname, today, sent, wrong);
	let came: Sent;
	if (does === "picture") {
		sent.set("change", "picture");
		const ad = pictured(booked).find((one) => String(one.id) === sent.get("ad"));
		if (!ad || !bucket) return nothing();
		// A banner fills its own space, so the new one has its size, or twice that.
		const its = `${ad.img_width}x${ad.img_height}`;
		const sizes = ad.format === "banner" ? sizesOf(booked).filter((size) => pictureFits(ad, size)) : [];
		const wrong = pictureProblem(ad.format, picture, ad.format === "banner" && sizes.length === 0 ? [its] : sizes);
		if (wrong) return again(wrong);
		came = await sendPicture(db, bucket, order, ad.id, picture as Picture, await mainOf(db, url.origin), now);
	} else {
		const wish = wishOf(sent);
		if (!wish) return nothing();
		try {
			came = await amend(db, order.id, wish, sent.get("seen") ?? "", name, `${url.origin}${url.pathname}`, now, send);
		} catch (error) {
			if (!(error instanceof Problem)) throw error;
			return again(error.message);
		}
		if (came.did === "stale") {
			const found = await quoting(db, order.id, wish, now);
			return typeof found === "string"
				? again(found)
				: quotePage(found, wish, booked, name, url.pathname, t`Something changed after you opened the page, so nothing was done. This is how it is now.`);
		}
	}
	if (came.did === "enough") return say(429, t`Too many changes today`, t`What you asked for before was kept. Try again tomorrow.`);
	return came.did === "pay" ? onward(came.to, booked.sites[0]) : home;
}

/** Whether an ad's picture has a size, or twice that. */
const pictureFits = (ad: Creative, size: string): boolean => {
	const [width, height] = size.split("x").map(Number);
	return [1, 2].some((times) => ad.img_width === width * times && ad.img_height === height * times);
};

/** What a sponsor asked to change, on the page of their booking, and the way to ask for more. */
export async function changeBox(db: D1Database, booked: Records, order: Order, name: string, path: string, today: string, now: number): Promise<string> {
	const [pack, asked] = await Promise.all([changeable(db, booked, today), amendmentsOf(db, order.id)]);
	const sent = asked.some((one) => one.status === "pay") ? (await attemptsOf(db, order.id)).filter((one) => one.status === "sent") : [];
	const seen = asked.filter((one) =>
		one.status === "new" ? true : one.status === "pay" ? sent.some((each) => each.change_id === one.id) : one.answered > now - SHOWN * 86400,
	);
	const costs = (one: Amendment) => (one.kind === "share" ? t` Price: ${sayPrice(one)}.` : "");
	const drawn = seen.map((one) => {
		const what = sayAmendment(one);
		const reply = one.reply ? paragraphs(`${name}: ${one.reply}`) : "";
		const on = date(dayIn(one.answered || one.at, booked.sites[0]?.time_zone ?? "UTC"));
		if (one.status === "done") return `<p>${t`<strong>Changed on ${esc(on)}.</strong> ${esc(`${what}.${costs(one)}`)}`}</p>${reply}`;
		if (one.status === "dropped") return `<p>${t`<strong>${esc(name)} left it as it is.</strong> You asked for this: ${esc(what)}.`}</p>${reply}`;
		if (one.status === "pay") return `<p>${t`<strong>Made once your payment is there.</strong> ${esc(what)}.`}</p>`;
		if (one.paid)
			return `<p>${t`<strong>${esc(name)} has to look at this first.</strong> You paid for this: ${esc(`${what}.${costs(one)}`)} They answer here.`}</p>`;
		return `<p>${t`<strong>${esc(name)} hasn’t answered yet.</strong> You asked for this: ${esc(`${what}.${costs(one)}`)}`}</p>
			<form method="post" action="${esc(path)}"><input type="hidden" name="do" value="undo"><input type="hidden" name="id" value="${one.id}"><button class="quiet">${t`Take it back`}</button></form>`;
	});
	if (!pack && drawn.length === 0) return "";
	return `<div id="change">${drawn.length > 0 ? `<h3>${t`What you asked to change`}</h3>${drawn.map((one) => `<div class="box">${one}</div>`).join("")}` : ""}${
		pack ? `<p><a class="button quiet" href="${esc(path)}?change">${t`Change this booking`}</a></p>` : ""
	}</div>`;
}
