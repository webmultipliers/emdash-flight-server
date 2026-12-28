/**
 * The ad inspector: what one placement would show on one page, and why each of
 * its flights is in or out. It runs the rules a real request runs, and counts
 * nothing.
 */

import { adsOf, split } from "./ads.ts";
import { readSaid, UNKNOWN } from "./consent.ts";
import { countryOf } from "./countries.ts";
import { booked, mailable } from "./decide.ts";
import { formatOf } from "./formats.ts";
import { explain, inTurn, type Reason, stepsOf, THANKS, THANKS_ID, thanks } from "./engine.ts";
import { overall } from "./letter.ts";
import { leadsTo, splitsOf, visitOf } from "./mail.ts";
import { isEmail } from "./positions.ts";
import { thanked } from "./named.ts";
import { DEVICES, keysAt, parts, readKeys, SOURCES } from "./pages.ts";
import { readLanguages } from "./languages.ts";
import { type Records, standing } from "./store.ts";
import { dayIn, weekHourIn } from "./time.ts";

/** Why the whole placement stays empty, whatever is booked: it or its site is off, or the site waits for a yes. */
export type Shut = "site-off" | "email-off" | "placement-off" | "waits";

export interface Tested {
	placement: number;
	page: string;
	targeting: string;
	device: string;
	/** Where the reader is, or empty for not known. */
	country: string;
	/** The region and city of it, the hour of the day there, the page's language, and how the reader came: each empty for not known. */
	region: string;
	city: string;
	clock: string;
	language: string;
	source: string;
	/** Whether their browser asks for less data. */
	less: boolean;
	/** Which of those can matter here, because a flight is for some. */
	uses: ("region" | "city" | "clock" | "language" | "source" | "less")[];
	width: number;
	/** Whom the reader lets in (consent.ts): any, no, none, gpc for Global Privacy Control, or the number of one company. */
	consent: string;
	/** Whether that can matter here, and the companies its ads name by number. */
	asks: boolean;
	companies: number[];
	/** The sponsor whose ad another placement of the page shows, or 0. */
	beside: number;
	/** Why no request is made or answered at all, or nothing. */
	shut?: Shut;
	/** What the script would send. */
	sent: { keys: string[]; sizes: string[] };
	/** What the placement shows when nothing is sold, in order, and the thank-you in it: its chance, and whom it names. */
	steps: string[];
	thanks: { chance: number; names: string[] };
	flights: {
		id: number;
		/** The chance it shows, from 0 to 1. */
		chance: number;
		reason: Reason | Shut | null;
		/** Why it wasn't considered at all. */
		state: string;
		/** The ads that take turns in it here, and the part each has of it. */
		ads: { creative: number; part: number }[];
	}[];
}

/** Test what a form asked for, or a phone on the first placement's front page. Null when there is no placement. */
export async function inspect(db: D1Database, all: Records, values: Record<string, unknown>, now: number): Promise<Tested | null> {
	const placement = all.placements.find((one) => one.id === Number(values.placement)) ?? all.placements.find((one) => !isEmail(one.position));
	const site = all.sites.find((one) => one.id === placement?.site_id);
	if (!placement || !site) return null;
	const text = (name: string, or: string) => (typeof values[name] === "string" && values[name] !== "" ? (values[name] as string).trim() : or);
	const [page, targeting, device] = [text("page", "/"), text("targeting", ""), text("device", "phone")];
	const country = countryOf(text("country", "")) ?? "";
	const [region, city] = [text("region", ""), text("city", "")];
	const language = readLanguages(text("language", "")).languages.split(",")[0];
	const source = Object.hasOwn(SOURCES, text("source", "")) ? text("source", "") : "";
	const less = ["1", "true"].includes(String(values.less ?? ""));
	const typedHour = text("clock", "");
	const clock = /^([01]?\d|2[0-3])$/.test(typedHour) ? String(Number(typedHour)) : "";
	const here = all.flights.filter((one) => one.placement_id === placement.id);
	const uses = (
		[
			["region", region !== "" || here.some((one) => one.regions !== "" || one.cities !== "")],
			["city", city !== "" || here.some((one) => one.cities !== "")],
			["clock", clock !== "" || here.some((one) => one.clock === "reader")],
			["language", language !== "" || here.some((one) => one.languages !== "")],
			["source", source !== "" || here.some((one) => one.sources !== "")],
			["less", less || here.some((one) => one.data !== "")],
		] as const
	).flatMap(([name, matters]) => (matters ? [name] : []));
	const width = Math.max(0, Math.trunc(Number(values.width ?? 360)) || 0);

	const keys = [...keysAt(site.pages, page), ...readKeys(targeting.split(/[\s,]+/))];
	const sizes = parts(placement.formats).some((format) => formatOf(format).sized)
		? parts(placement.sizes).filter((size) => Number.parseInt(size, 10) <= width)
		: [];
	const today = dayIn(now, site.time_zone);
	const other = all.sponsors.find((one) => one.id === Number(values.beside));
	const whole = all.orders.some((one) => one.sponsor_id === other?.id && one.whole === 1 && one.status === "authorized");
	const beside = other ? [{ sponsor: other.id, categories: parts(other.categories), whole }] : [];
	const hour = weekHourIn(now, site.time_zone);
	// The same day of the week as at the site.
	const local = clock === "" ? undefined : hour - (hour % 24) + Number(clock);
	const visit = { keys, device, country, region: region === "" ? [] : [region], city, language, source, less, sizes, hour, local, beside };
	const steps = stepsOf(placement);
	// Only the ads of this site are in its script.
	const its = new Set(
		all.flights
			.filter((one) => all.placements.some((each) => each.id === one.placement_id && each.site_id === site.id))
			.flatMap(adsOf)
			.map((ad) => ad.creative),
	);
	const needs = [...new Set(all.creatives.filter((one) => its.has(one.id)).flatMap((one) => (one.format === "html" ? parts(one.needs) : [])))];
	const companies = needs
		.filter((one) => one !== UNKNOWN)
		.map(Number)
		.sort((a, b) => a - b);
	const typed = text("consent", "any");
	const consent = ["any", "no", "none", "gpc"].includes(typed) || companies.includes(Number(typed)) ? typed : "any";
	const said = consent === "gpc" ? "any" : readSaid(companies.includes(Number(consent)) ? [Number(consent)] : consent);
	// What the script asks before a request (may() in client/flight.js), and what a request asks before any flight.
	const shut: Shut | undefined = !site.enabled
		? "site-off"
		: !placement.enabled
			? "placement-off"
			: site.waits && (consent === "no" || consent === "none")
				? "waits"
				: undefined;
	const candidates = shut ? [] : await booked(db, site, placement.key, today, now, { said, gpc: consent === "gpc", country });
	// Only sponsors with a category in common are kept apart, so whom it thanks is asked with those of the one beside it.
	const sells = new Map(all.sponsors.map((one) => [one.id, parts(one.categories)]));
	const names = !shut && steps.includes(THANKS) ? await thanked(db, site.id, today, placement.thanks, { beside, sells, hidden: [] }, () => 0) : null;
	const { reasons, chances } = explain(names ? [...candidates, thanks()] : candidates, today, visit, [], steps);
	return {
		placement: placement.id,
		page,
		targeting,
		device: device in DEVICES ? device : "phone",
		country,
		...{ region, city, clock, language, source, less, uses },
		width,
		consent,
		...(shut && { shut }),
		asks: site.waits || (steps.includes("network") && placement.consent === 1) || (site.holds && needs.length > 0),
		companies,
		beside: other?.id ?? 0,
		sent: { keys, sizes },
		steps,
		thanks: { chance: chances.get(THANKS_ID) ?? 0, names: names?.says.sponsors.map((one) => one.name) ?? [] },
		flights: all.flights
			.filter((one) => one.placement_id === placement.id)
			.map((one) => {
				const reason = shut ?? reasons.get(one.id) ?? null;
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

/** What a placement in an email gives its readers at this moment. */
export interface Mailed {
	placement: number;
	/** Why nothing shows at all, or nothing. */
	shut?: Shut;
	/** The part of the readers who get nothing. */
	nothing: number;
	flights: {
		id: number;
		/** The part of the readers who get one of its ads, from 0 to 1. */
		chance: number;
		reason: Reason | Shut | null;
		/** Whether readers who got a competitor's ad above it, or below it, don't get this one. */
		aside: boolean;
		state: string;
		/** Its ads that readers get, the part of all readers each has, and where a click on it goes. */
		ads: { creative: number; part: number; to: string }[];
	}[];
}

/** The same for an email: who gets which picture now, why the others stay out, and where a click leads. Null when no email has a placement. */
export async function inspectMail(db: D1Database, all: Records, values: Record<string, unknown>, now: number): Promise<Mailed | null> {
	const mailed = all.placements.filter((one) => isEmail(one.position));
	const placement = mailed.find((one) => one.id === Number(values.placement)) ?? mailed[0];
	const email = all.sites.find((one) => one.id === placement?.site_id);
	if (!placement || !email) return null;
	const shut: Shut | undefined = !email.enabled ? "email-off" : !placement.enabled ? "placement-off" : undefined;
	const found = shut ? null : await mailable(db, email.key, placement.key, now, new Map());
	const visit = found && visitOf(found, found.placement, now);
	const splits = found && splitsOf(found, now);
	const its = splits && (overall(splits).get(placement.id) ?? []);
	/** Those that some readers don't get here because of what the email gives them before it. */
	const aside = new Set((splits?.get(placement.id)?.aside?.by ?? []).flatMap(([, outs]) => outs.flatMap(([, out]) => out)));
	const reasons: Map<number, Reason> = found && visit ? explain(found.flights, found.today, visit, [], stepsOf(found.placement)).reasons : new Map();
	return {
		placement: placement.id,
		...(shut && { shut }),
		nothing: Math.max(0, 1 - (its ?? []).reduce((sum, one) => sum + one.part, 0)),
		flights: all.flights
			.filter((one) => one.placement_id === placement.id)
			.map((one) => {
				const reason: Reason | Shut | null = shut ?? reasons.get(one.id) ?? null;
				const { state, problems } = standing(one, all, now);
				const ads = (its ?? []).filter((each) => each.flight === one.id);
				return {
					id: one.id,
					chance: ads.reduce((sum, each) => sum + each.part, 0),
					reason,
					aside: aside.has(one.id),
					state: reason === null || reason === "invalid" ? [state, ...problems].join(". ") : "",
					ads: ads.map(({ creative, part }) => ({ creative, part, to: (found && leadsTo(found, { flight: one.id, creative }, now)) ?? "" })),
				};
			})
			.sort((a, b) => b.chance - a.chance),
	};
}
