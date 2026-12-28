/**
 * The public notice of a political ad, which its label links to: a page, and
 * the same as JSON for programs. It is made from the order each time it is read,
 * so it is never older than the order, and it names no other sponsor and nothing
 * from the operator's own lists.
 */

import { failed } from "./failed.ts";
import { loadOrder } from "./load.ts";
import { priceIn } from "./orders.ts";
import { gapsIn, isAimed, isNone, lower, MONEY, noticeOf, ORIGINS } from "./political.ts";
import { ready } from "./schema.ts";
import { where } from "./screens/shared.ts";
import { speak } from "./speaking.ts";
import { esc, page, say } from "./shell.ts";
import { type Order, type Records, sayOn, siteOf, spotIn } from "./store.ts";
import { ON_EMAIL } from "./channels.ts";
import { saidInEmails } from "./report.ts";
import { TOTAL } from "./sums.ts";
import { span } from "./time.ts";
import { locale, t, told } from "./words.ts";

/** What an order's ads counted in all, on websites and beside it in emails. */
interface Reached {
	served: number;
	seen: number;
	clicks: number;
	/** How often its picture was loaded in emails, and how often it was clicked there. */
	loads: number;
	mail_clicks: number;
}

export interface NoticeLine {
	/** Its name for programs, which only grow. */
	key: string;
	name: string;
	says: string;
	link?: string;
}

/** What was paid or given for an order, in words. */
function paidFor(order: Order): string {
	const worth = (amount: number | null) => (amount === null ? "" : priceIn(amount, order.currency));
	if (order.kind === "house") return t`Nothing: the website shows it for itself`;
	if (order.kind === "paid")
		return `${worth(order.amount)}${order.trade ? t`, and in return: ${order.trade}${order.trade_value === null ? "" : t` (worth ${worth(order.trade_value)})`}` : ""}`;
	const value = worth(order.trade_value ?? order.amount);
	return order.trade ? t`No money. In return: ${order.trade}, worth ${value}` : t`Nothing. It would have cost ${value}`;
}

/** The lines of a notice, in the order of the regulation's template. Pure. */
export function noticeLines(order: Order, all: Records, did: Reached): NoticeLine[] {
	const its = noticeOf(order.notice);
	const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id)?.name ?? "";
	const flights = all.flights.filter((one) => one.order_id === order.id);
	const aimed = flights.some(isAimed);
	const spots = flights.map((one) => `${spotIn(one.placement_id, all) ?? t`A place`}: ${where(one, all, true)}`);
	const line = (key: string, name: string, says: string, link?: string): NoticeLine => ({ key, name, says, ...(link && { link }) });
	return [
		line("sponsor", t`Sponsor`, [its.sponsor || sponsor, its.address, its.email].filter(Boolean).join(", ")),
		line("controller", t`Who controls the sponsor`, its.controller),
		line("payer", t`Who pays, where it isn’t the sponsor`, its.payer),
		line("published", t`Shown`, span(order.starts, order.ends)),
		line("amount", t`What the website got for it`, paidFor(order)),
		line("campaign", t`What was paid for the whole campaign`, its.campaign),
		line("money", t`The money`, [told(MONEY[its.money]), lower(told(ORIGINS[its.origin]))].filter(Boolean).join(t`, from `)),
		line("method", t`How the amount was worked out`, its.method),
		line("about", t`The election, vote or law it is about`, isNone(its.about) ? t`None` : its.about),
		line(
			"voting",
			t`How to vote`,
			its.voting && t`Official information about the modalities for participation in the election linked to the political advertisement`,
			its.voting,
		),
		line("stopped", t`Stopped before for breaking the rules`, its.stopped),
		line("places", t`Where it shows`, [...new Set(spots)].join("\n")),
		line(
			"targeting",
			t`How readers are chosen`,
			aimed
				? t`By the page they read, and by the place their IP address says they are in. That address is used for a moment to choose an ad and isn’t kept. No profile of anyone and no artificial intelligence is used.`
				: t`By the page they read. No personal data, no profile of anyone and no artificial intelligence is used to choose who sees it.`,
		),
		line(
			"reached",
			t`How often it was shown`,
			[
				did.served + did.clicks > 0 || did.loads === 0
					? t`${did.served.toLocaleString(locale())} times, seen ${did.seen.toLocaleString(locale())} times and clicked ${did.clicks.toLocaleString(locale())} times`
					: "",
				did.loads > 0 ? saidInEmails({ served: did.loads, clicks: did.mail_clicks }) : "",
			]
				.filter(Boolean)
				.join(". "),
		),
		line(
			"report",
			t`Notify possibly non-compliant political advertisements`,
			its.report && t`Write to ${its.report}. Say which ad it is and why, with your name and email address.`,
			its.report && `mailto:${its.report}`,
		),
	].filter((one) => one.says !== "");
}

/** The flights of an order, up to which channel they are on. */
const ITS = "IN (SELECT f.id FROM flights f JOIN placements p ON p.id = f.placement_id WHERE f.order_id = orders.id";

/** Answer with a notice, as a page or as JSON. There is one for as long as its order is marked and kept. */
export async function noticePage(request: Request, db: D1Database, key: string, json: boolean, tooMany: () => Promise<boolean>): Promise<Response> {
	try {
		if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		await ready(db);
		const found = await db
			.prepare(
				`SELECT id, ${(["served", "seen", "clicks"] as const).map((one) => `${TOTAL(one, `${ITS} AND NOT ${ON_EMAIL("p")})`)} AS ${one}`).join(", ")},
					${TOTAL("served", `${ITS} AND ${ON_EMAIL("p")})`)} AS loads, ${TOTAL("clicks", `${ITS} AND ${ON_EMAIL("p")})`)} AS mail_clicks
				FROM orders WHERE notice_key = ? AND notice_key <> '' AND political = 1 AND notice <> ''`,
			)
			.bind(key)
			.first<{ id: number } & Reached>();
		const all = found && (await loadOrder(db, found.id));
		const order = all?.orders[0];
		if (!found || !all || !order) return say(404, t`There is no notice here`, t`Check that you have the whole link. The notice may have been taken down.`);
		const site = siteOf(order, all);
		const on = sayOn(order, all);
		await speak(site);
		const lines = noticeLines(order, all, found);
		const gaps = gapsIn(order);
		if (json)
			return Response.json(
				{
					publisher: on,
					complete: gaps.length === 0,
					starts: order.starts,
					ends: order.ends,
					...Object.fromEntries(lines.map((one) => [one.key, one.link && !one.link.startsWith("mailto:") ? one.link : one.says])),
				},
				{ headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
			);
		return page(
			200,
			t`Transparency notice of a political ad`,
			`<header><p class="hint">${esc(on)}</p><h1>${t`Transparency notice`}</h1><p>${t`This is about a political advertisement on ${esc(on || t`this website`)}: who is behind it, what was paid for it and who gets to see it.`}</p></header>
			${gaps.length > 0 ? `<p class="box">${t`Something is missing in this notice, so the ad doesn’t show.`}</p>` : ""}
			<dl>${lines.map(({ name, says, link }) => `<dt>${esc(name)}</dt><dd>${link ? `<a href="${esc(link)}">${esc(says)}</a>` : esc(says).replaceAll("\n", "<br>")}</dd>`).join("")}</dl>
			<p class="hint" style="margin-top:2em">${t`${esc(on || t`The website`)} wrote this with what the sponsor told them. <a href="/notice/${esc(key)}.json">The same for programs, as JSON</a>`}</p>`,
			site,
		);
	} catch (error) {
		failed(error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}
