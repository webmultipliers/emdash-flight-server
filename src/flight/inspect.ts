/**
 * Test a request: what one placement would show on one page, and why each of
 * its flights is in or out. It runs the rules a real request runs, and counts
 * nothing.
 */

import { split } from "./ads.ts";
import { readSaid, UNKNOWN } from "./consent.ts";
import { countryOf } from "./countries.ts";
import { booked } from "./decide.ts";
import { explain, inTurn, type Reason, stepsOf, THANKS, THANKS_ID, thanks } from "./engine.ts";
import { thanked } from "./named.ts";
import { DEVICES, keysAt, parts, readKeys } from "./pages.ts";
import { type Records, standing } from "./store.ts";
import { dayIn, weekHourIn } from "./time.ts";

export interface Tested {
	placement: number;
	page: string;
	targeting: string;
	device: string;
	/** Where the reader is, or empty for not known. */
	country: string;
	width: number;
	/** Whom the reader lets in (consent.ts): any, no, none, gpc for Global Privacy Control, or the number of one company. */
	consent: string;
	/** Whether that can matter here, and the companies its ads name by number. */
	asks: boolean;
	companies: number[];
	/** The sponsor whose ad another placement of the page shows, or 0. */
	beside: number;
	/** What the script would send. */
	sent: { keys: string[]; sizes: string[] };
	/** What the placement shows when nothing is sold, in order, and the thank-you in it: its chance, and whom it names. */
	steps: string[];
	thanks: { chance: number; names: string[] };
	flights: {
		id: number;
		/** The chance it shows, from 0 to 1. */
		chance: number;
		reason: Reason | null;
		/** Why it wasn't considered at all. */
		state: string;
		/** The ads that take turns in it here, and the part each has of it. */
		ads: { creative: number; part: number }[];
	}[];
}

/** Test what a form asked for, or a phone on the first placement's front page. Null when there is no placement. */
export async function inspect(db: D1Database, all: Records, values: Record<string, unknown>, now: number): Promise<Tested | null> {
	const placement = all.placements.find((one) => one.id === Number(values.placement)) ?? all.placements[0];
	const site = all.sites.find((one) => one.id === placement?.site_id);
	if (!placement || !site) return null;
	const text = (name: string, or: string) => (typeof values[name] === "string" && values[name] !== "" ? (values[name] as string).trim() : or);
	const [page, targeting, device] = [text("page", "/"), text("targeting", ""), text("device", "phone")];
	const country = countryOf(text("country", "")) ?? "";
	const width = Math.max(0, Math.trunc(Number(values.width ?? 360)) || 0);

	const keys = [...keysAt(site.pages, page), ...readKeys(targeting.split(/[\s,]+/))];
	const sizes = parts(placement.formats).some((format) => !["text", "image"].includes(format))
		? parts(placement.sizes).filter((size) => Number.parseInt(size, 10) <= width)
		: [];
	const today = dayIn(now, site.time_zone);
	const other = all.sponsors.find((one) => one.id === Number(values.beside));
	const whole = all.orders.some((one) => one.sponsor_id === other?.id && one.whole === 1 && one.status === "authorized");
	const beside = other ? [{ sponsor: other.id, categories: parts(other.categories), whole }] : [];
	const visit = { keys, device, country, sizes, hour: weekHourIn(now, site.time_zone), beside };
	const steps = stepsOf(placement);
	const needs = [...new Set(all.creatives.flatMap((one) => (one.format === "html" ? parts(one.needs) : [])))];
	const companies = needs
		.filter((one) => one !== UNKNOWN)
		.map(Number)
		.sort((a, b) => a - b);
	const typed = text("consent", "any");
	const consent = ["any", "no", "none", "gpc"].includes(typed) || companies.includes(Number(typed)) ? typed : "any";
	const said = consent === "gpc" ? "any" : readSaid(companies.includes(Number(consent)) ? [Number(consent)] : consent);
	const candidates = await booked(db, site, placement.key, today, { said, gpc: consent === "gpc", country });
	// Only sponsors with a category in common are kept apart, so whom it thanks is asked with those of the one beside it.
	const sells = new Map(all.sponsors.map((one) => [one.id, parts(one.categories)]));
	const names = steps.includes(THANKS) ? await thanked(db, site.id, today, placement.thanks, { beside, sells, hidden: [] }, () => 0) : null;
	const { reasons, chances } = explain(names ? [...candidates, thanks()] : candidates, today, visit, [], steps);
	return {
		placement: placement.id,
		page,
		targeting,
		device: device in DEVICES ? device : "phone",
		country,
		width,
		consent,
		asks: (steps.includes("network") && placement.consent === 1) || (site.holds && needs.length > 0),
		companies,
		beside: other?.id ?? 0,
		sent: { keys, sizes },
		steps,
		thanks: { chance: chances.get(THANKS_ID) ?? 0, names: names?.sponsors.map((one) => one.name) ?? [] },
		flights: all.flights
			.filter((one) => one.placement_id === placement.id)
			.map((one) => {
				const reason = reasons.get(one.id) ?? null;
				const { state, problems } = standing(one, all, now);
				const flight = candidates.find((each) => each.id === one.id);
				return {
					id: one.id,
					chance: chances.get(one.id) ?? 0,
					reason,
					state: reason === null || reason === "invalid" ? [state, ...problems].join(". ") : "",
					ads: flight ? split(inTurn(flight, visit)).map(({ creative, part }) => ({ creative, part })) : [],
				};
			})
			.sort((a, b) => b.chance - a.chance),
	};
}
