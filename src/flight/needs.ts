/**
 * What the ad of an order still waits for: its words, its picture, a yes and
 * the money. The sponsor's page, the order's screen and the reminder all read
 * this one list, so both sides see the same. It only says what is missing.
 * Nothing here ever stops an ad. Pure.
 */

import { holds } from "./ads.ts";
import { type Answer, saidOf } from "./approvals.ts";
import { type Ad, CODE, isWebAddress } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { lapsed, owing, priceIn } from "./orders.ts";
import { readEmailAd, readSizes } from "./pictures.ts";
import type { Creative, Order, Records, SponsorRequest } from "./store.ts";
import { addDays, written } from "./time.ts";
import { listed, t } from "./words.ts";

/** One thing an ad needs. */
export interface Need {
	what: "words" | "picture" | "approved" | "paid";
	/** What it is called on both sides. */
	name: string;
	done: boolean;
	/** What is missing or how it stands, in words for both sides. */
	says: string;
	/** Whether the next step is the sponsor's. */
	theirs: boolean;
}

/** What is owed and by when, in a sentence. The later part of an order says that it is only the next one. */
function sayOwed(owed: string, day: string, late: boolean, later: boolean): string {
	if (day === "") return late ? t`${owed} was still to be paid.` : t`${owed} is still to be paid.`;
	if (later) return t`${owed} is next, due on ${day}.`;
	return late ? t`${owed} was due on ${day}.` : t`${owed} is due on ${day}.`;
}

/** The last days before its deadline on which a sponsor is reminded of what is missing. */
export const REMIND = 3;

/** The ads an order shows, or will. */
export const adsIn = (order: Order, all: Pick<Records, "creatives" | "flights" | "mentions">): Creative[] =>
	all.creatives.filter(
		(ad) =>
			all.flights.some((one) => one.order_id === order.id && one.enabled && holds(one, ad.id)) ||
			all.mentions.some((one) => one.order_id === order.id && one.creative_id === ad.id),
	);

/** What a request has for its emails, as an ad of its own, or null. */
export function emailAdOf(one: SponsorRequest): SponsorRequest | null {
	const its = readEmailAd(one.email_ad);
	if (!its || its.cuts.length === 0) return null;
	const { alt, cuts, original, focus } = its;
	return { ...one, format: "banner", title: "", desc: "", ctatext: "", alt, ...cuts[0], sizes: JSON.stringify(cuts.slice(1)), original, focus };
}

/** Whether an ad is still word for word what its sponsor wrote in their request, which needs no second yes. */
export const isOwn = (order: Order, ad: Creative, requests: SponsorRequest[]): boolean =>
	requests.some(
		(one) =>
			one.order_id === order.id &&
			[one, emailAdOf(one)].some(
				(its) =>
					its !== null &&
					(["format", "sponsored", "title", "desc", "ctatext", "url", "alt"] as const).every((name) => its[name] === ad[name]) &&
					[its.img, ...readSizes(its.sizes).map((cut) => cut.img)].includes(ad.img),
			),
	);

/** The words an ad has none of yet, by the names a sponsor knows them by. */
function wordless(ad: Ad): string[] {
	const { words, picture } = formatOf(ad.format);
	const says = { sponsored: t`the business name`, title: t`the headline`, desc: t`the message`, ctatext: t`the link’s text` };
	const pictured = picture !== "none";
	return [
		...(["sponsored", "title", "desc", "ctatext"] as const).map((name) => words[name] === "must" && ad[name] === "" && says[name]),
		!isWebAddress(ad.url) && t`the address it opens`,
		pictured && ad.alt === "" && t`what it shows, for people who can’t see it`,
	].filter((one): one is string => one !== false);
}

const isPictured = (ad: Ad): boolean => (ad.format === "html" ? CODE.test(ad.code ?? "") : ad.img !== "");

/** Several things as a sentence lists them. */
const list = (some: string[]): string => listed(some);

/** Everything an order's ad needs, in the order it is done. */
export function needsOf(order: Order, all: Pick<Records, "creatives" | "flights" | "mentions" | "requests">, answers: Answer[], today: string): Need[] {
	const ads = adsIn(order, all);
	// A post or an episode is written by the publisher, so it only needs somewhere to lead.
	const own = all.mentions.filter((one) => one.order_id === order.id);
	const adless = ads.length === 0 && own.length > 0 && own.every((one) => isWebAddress(one.link)) && !all.flights.some((one) => one.order_id === order.id);
	const several = ads.length > 1;
	const missing = [...new Set(ads.flatMap(wordless))];
	const pictured = ads.filter((one) => formatOf(one.format).picture !== "none");
	const left = pictured.filter((one) => !isPictured(one)).length;
	const stands = ads.map((ad) => ({ ...saidOf(ad, answers), own: isOwn(order, ad, all.requests) }));
	const waiting = stands.some((one) => one.change);
	const agreed = ads.length > 0 && !waiting && stands.every((one) => one.good || one.own);
	const needs: Need[] = [];
	if (!adless)
		needs.push({
			what: "words",
			name: t`The words`,
			done: ads.length > 0 && missing.length === 0,
			says: ads.length === 0 ? t`There is no ad yet.` : missing.length > 0 ? t`Missing: ${list(missing)}.` : "",
			theirs: true,
		});
	if (pictured.length > 0) {
		const code = pictured.every((one) => one.format === "html");
		needs.push({
			what: "picture",
			name: code ? t`The file` : t`The picture`,
			done: left === 0,
			says: left === 0 ? "" : pictured.length > 1 ? t`${left} of ${pictured.length} are missing.` : code ? t`The HTML is missing.` : t`The picture is missing.`,
			theirs: true,
		});
	}
	if (!adless)
		needs.push({
			what: "approved",
			name: t`The sponsor’s yes`,
			done: agreed,
			says: agreed ? "" : waiting ? t`A change to it waits for an answer.` : several ? t`Not every ad is approved yet.` : t`The ad isn’t approved yet.`,
			theirs: !waiting,
		});
	if (order.kind === "paid" && order.amount) {
		const owed = owing(order, today);
		// In parts, what is due later isn't missing yet.
		const later = owed.paid > 0 && !owed.late && owed.due > today;
		needs.push({
			what: "paid",
			name: t`The payment`,
			done: owed.owed === 0 || later,
			says: owed.owed === 0 ? "" : sayOwed(priceIn(owed.now, order.currency), owed.due && written(owed.due), owed.late, later),
			theirs: true,
		});
	}
	return needs;
}

/** Whether the list still says something: until the ad shows, and as long as there is nothing to show. */
export function isWaiting(order: Order, needs: Need[], today: string): boolean {
	if (needs.length === 0 || order.kind === "house" || !["draft", "authorized", "paused"].includes(order.status) || lapsed(order, today)) return false;
	if (order.ends !== "" && order.ends < today) return false;
	return order.status === "draft" || order.starts > today || needs.some((one) => !one.done && (one.what === "words" || one.what === "picture"));
}

/** What the ad itself lacks. Its deadline is about that, and never about money. */
export const lacking = (needs: Need[]): Need[] => needs.filter((one) => !one.done && one.what !== "paid");

/** How long there is until the last day for an ad, in words. */
export function timeLeft(day: string, today: string): string {
	const left = Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
	return left < 0 ? t`that day is over` : left === 0 ? t`that is today` : left === 1 ? t`that is tomorrow` : t`${left} days left`;
}

/** Whether a sponsor is to be reminded now. What waits for the operator is no reason. */
export const remindable = (order: Order, needs: Need[], today: string): boolean =>
	order.ad_due !== "" && today <= order.ad_due && today >= addDays(order.ad_due, -REMIND) && lacking(needs).some((one) => one.theirs);

/** Whether the last day for an order's ad passed with something missing. */
export const missed = (order: Order, needs: Need[], today: string): boolean =>
	order.ad_due !== "" && order.ad_due < today && isWaiting(order, needs, today) && lacking(needs).length > 0;
