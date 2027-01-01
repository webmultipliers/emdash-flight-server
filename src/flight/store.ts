/** The records, as Flight's screens read and change them. Every change is logged in its own transaction. */

import { isFilm } from "./limits.ts";
import { forgetNamed } from "./asked.ts";
import { ADS_OF, adsOf, HOLDS, holds, MOST_ADS, MOST_TURNS, readMore, writeMore } from "./ads.ts";
import { leadsTo, LINK_KEY, PLACES } from "./clicks.ts";
import {
	type Ad,
	bannerSize,
	CODE,
	DEFAULT_FORMATS,
	creativeProblems,
	FORMATS,
	IMAGE_KEY,
	inWords,
	isPayLink,
	isSized,
	isWebAddress,
	listKinds,
	SIZE,
	slotSize,
} from "./creative.ts";
import { NEEDS, readCompanies } from "./consent.ts";
import { gather, isSeveral, keysIn, piecesIn } from "./inside.ts";
import { daysOn, isFilling, type Spent, spentBy, STEPS, stepsOf, TIERS } from "./engine.ts";
import { MOST_WORDS } from "./fills.ts";
import { EMAIL, LATEST_STEP, type Letter, MOST_STEPS, REPORTS, type Role, ROLES, SENDING } from "./sending.ts";
import {
	decimals,
	ENDS_SOON,
	fromUnits,
	kindFits,
	KINDS,
	PAYMENTS,
	partsOf,
	priceIn,
	readParts,
	shared,
	STATUSES,
	TIER_NAMES,
	toUnits,
	writeParts,
} from "./orders.ts";
import { movedIn, PRICES_MOVED } from "./moved.ts";
import { newKey } from "./links.ts";
import { isStep, PITCHED, type Step as Pitched, stepOf } from "./deals.ts";
import { noticeProblems, readNotice } from "./political.ts";
import { AIMS, type Aims, CLOCKS, DATA, DEVICES, isPageKey, opens, parts, readHours, readPages, SOURCES, WEEKDAYS, writePages } from "./pages.ts";
import { inNetwork, NETWORK_KINDS, networkOf, sayNames, soldOn, isBoth } from "./reach.ts";
import { readPlaces } from "./regions.ts";
import { readLanguages } from "./languages.ts";
import { load, naming, OWED, type Part } from "./load.ts";
import { isMadeFor, within } from "./scope.ts";
import { nameKey } from "./same.ts";
import { dated, type Part as PagePart, partsOn } from "./traffic.ts";
import { NEW_KEY, ready } from "./schema.ts";
import { allows, offerProblems, COLOR, isAnEmail, KEY, PAPER, sellerOf, sellers, type Site, homeOf, readHost, homeId, SOLD_BY } from "./sites.ts";
import { MOST_EARLY, MOST_LESS, MOST_MORE, POSTS, readRises, readSeasons, writeRises, writeSeasons } from "./pricing.ts";
import { divide, PAYS } from "./prices.ts";
import { overOn } from "./days.ts";
import { deadProblems, notesOn } from "./found.ts";
import { type Labeled, readFacts, readLabels } from "./labels.ts";
import { readStyles } from "./styles.ts";
import { addDays, dayIn, isDay, isTimeZone, weekHourIn, written } from "./time.ts";
import { readCountries } from "./countries.ts";
import { readGoals } from "./goals.ts";
import { campaignOf, readTags, tagged, TAGS } from "./utm.ts";
import { EMAIL as EMAIL_PLACE, EMAIL_FORMAT, HOUSE_ONLY, inEmail, isAlone, isBeside, isEmail, mailProblems, takesHouseOnly } from "./positions.ts";
import { LANGUAGES, locale, t } from "./words.ts";

/** Something the operator has to put right before it can be saved. */
export class Problem extends Error {}

/** The record is no longer what the one saving it saw. */
export class Outdated extends Problem {}

export interface Actor {
	name: string;
	/** "payment" is a payment service that says what happened (pay.ts). */
	via: "screen" | "mcp" | "api" | "link" | "payment";
	/** The sites they work on. Without them, every one. */
	sites?: number[];
}

export type Table = "sites" | "emails" | "placements" | "packages" | "codes" | "prospects" | "sponsors" | "creatives" | "orders" | "flights" | "mentions";

/** Why a sponsor can't be booked by someone who can't see them. */
export const ELSEWHERE = "A sponsor with that name belongs to a site you don’t work on. Ask an administrator to book this.";

/** Why someone who works on some sites can't sell all of them. */
export const ALL_SITES = "The entire network has sites you don’t work on. Ask an administrator to do this.";

/** What one of each is called, in the change log and on the screens. */
export const ONE: Record<Table, string> = {
	sites: "site",
	emails: "email",
	placements: "placement",
	packages: "package",
	codes: "discount code",
	prospects: "prospect",
	sponsors: "sponsor",
	creatives: "creative",
	orders: "order",
	flights: "flight",
	mentions: "mention",
};
/** The table that keeps them. An email is a row beside the sites, on its own channel (sites.ts). */
export const rowsOf = (table: Table): string => (table === "emails" ? "sites" : table);
export const isTable = (value: unknown): value is Table => typeof value === "string" && Object.hasOwn(ONE, value);

export interface Placement {
	id: number;
	site_id: number;
	key: string;
	name: string;
	selector: string;
	position: string;
	/** The formats it takes, comma-separated. */
	formats: string;
	/** The sizes it has room for, of banners and HTML ads, comma-separated. */
	sizes: string;
	/** The room its slot keeps for the ad, in pixels, or 0. */
	height: number;
	/** What it shows when nothing is sold, in order (stepsOf in engine.ts), and the words of its thank-you. */
	fill_1: string;
	fill_2: string;
	fill_3: string;
	thanks: string;
	/** Whether another company's tag waits here until the reader lets that company in. */
	consent: number;
	/** Whether a film may begin by itself here, without sound. */
	autoplay?: number;
	/** Whether it is a part of the network, for what is sold on all of it (reach.ts). */
	network: number;
	enabled: number;
	/** Who sells it, where that isn't the site it is on: the website that its email is sold with. It is never stored (homed in sites.ts). */
	home?: number;
}

/** Something sites sell on their pages for sponsors: some placements for some days, a post, or both. */
export interface Package {
	id: number;
	/** The site it is kept with: whose discount codes, waiting list and staff it has, and where its post or episode is out. Its placements can be on any. */
	site_id: number;
	name: string;
	about: string;
	/** Their IDs, comma-separated. For the entire network, the ones that are in it now (PACKAGES in reach.ts). */
	placements: string;
	/** The kind of ad it sells on the entire network, or empty where it has placements of its own. */
	network: string;
	/** The pages its flights are for, comma-separated. Empty is every page. */
	pages: string;
	/** Whether the sponsor picks one of those pages. */
	choose: number;
	/** The part of the traffic it sells, in percent, or 0 to split what is left. */
	voice: number;
	/** Whether it is the whole page: no other sponsor shows in any placement of a page with its ad. */
	whole: number;
	/** Whether what is booked from it is authorized once it is paid in full. */
	prepaid: number;
	/** How many days its sponsor has to renew before others are offered the days after it, or 0. */
	renew_days: number;
	days: number;
	/** Empty is a price to agree on. */
	amount: number | null;
	currency: string;
	/** What 1,000 seen ads are worth to the operator, in the smallest unit. Only for the price that is suggested (pricing.ts). */
	rate: number | null;
	/** What changes the price: months, such as "December +25%", asking some days ahead, and taking all of it together, in percent. */
	seasons: string;
	/** What it goes up by on days with little left, such as "last 25% +20%". */
	rises: string;
	early_days: number;
	early_percent: number;
	bundle: number;
	/** The last day sponsors can send an offer, or empty for a package whoever asks first can have at its price. */
	offers_until: string;
	enabled: number;
	/** Whether sponsors see what its placements did lately. */
	history: number;
	/** Whether sponsors can send a picture, for an image ad or a banner. */
	pictures: number;
	/** Whether the sponsor of an order booked from it can ask to change it on their page (amend.ts), and what is then made without the operator: a share from the least to the most, and days of pause in all. 0 is nothing. */
	changing: number;
	voice_least: number;
	voice_most: number;
	pause_most: number;
	/** A sponsored post or a podcast episode that is a part of it, by its kind (POSTS in pricing.ts), or empty. */
	post: string;
	/** What the post costs of the price. The rest is for its ad space. Null where nobody said (pricesOf() in pricing.ts). */
	post_price: number | null;
	/** What its part in emails costs of the price, or null where nobody said. Only a package that is on the web too can have it. */
	email_price: number | null;
}

/** A word that makes a site's packages cheaper for whoever types it on the page for sponsors. */
export interface Code {
	id: number;
	site_id: number;
	/** In capitals, as it is compared. */
	code: string;
	/** Who it is for, in the operator's own words. */
	note: string;
	/** The packages it is for, comma-separated. Empty is every one of its site. */
	packages: string;
	/** What it takes off: a percentage, or an amount when there is one. */
	percent: number;
	amount: number | null;
	currency: string;
	/** Whether it also takes something off a package's posts and episodes, where those have a price of their own. */
	wide: number;
	/** The last day it works, or empty. */
	ends: string;
	/** How often it works, or 0 for no limit, and how often it was used: USED_CODE. */
	uses: number;
	used: number;
	spent: number;
	enabled: number;
}

/** Someone the operator wants to pitch, who never asked (prospects.ts). */
export interface Prospect {
	id: number;
	/** The site they are to be pitched for. */
	site_id: number;
	name: string;
	website: string;
	/** As a sponsor's: a line for each person. */
	contact: string;
	/** Where the operator knows them from. */
	source: string;
	/** What to offer them, in the operator's words, the package if there is one, or 0, and its first day, or empty. */
	pitch: string;
	package_id: number;
	starts: string;
	/** How far the operator got with them. */
	step: Pitched;
	/** The last day they were in touch, and the next to be, or empty. */
	touched: string;
	next: string;
	notes: string;
	/** When it was added. */
	at: number;
}

/** In SQL: how often a code was used, of a row c. A declined request gives its use back. */
export const USED_CODE = "(c.spent + (SELECT COUNT(*) FROM sponsor_requests WHERE code_id = c.id AND code_id <> 0 AND status <> 'declined'))";

/** A sponsor's sponsored post or their part of a podcast episode. */
export interface Mention {
	id: number;
	order_id: number;
	/** What it says, or 0 until there is an ad. */
	creative_id: number;
	/** What it is: a post or an episode (clicks.ts). */
	kind: string;
	/** A post's or an episode's site, its title as the sponsor reads it, its day, and its address once it is out. */
	site_id: number;
	name: string;
	day: string;
	url: string;
	/** Where its tracked link goes when it has no ad. */
	link: string;
	/** How many read or heard it, as the operator's own tool says, or 0. */
	reach: number;
	/** The last part of its tracked link. */
	key: string;
	/** Its own part of the order's price, in the currency's smallest unit, or null where nobody said (prices.ts). */
	price: number | null;
	/** Empty where it is paid as its order is, or "trade" or "free" for a line of a paid order that isn't (prices.ts). */
	pays: string;
}

/** What a sponsor asked for on a site's page (requests.ts). A stranger wrote it. */
export interface SponsorRequest {
	id: number;
	key: string;
	site_id: number;
	at: number;
	/** The package's name, placements, days and price, as they were then. */
	package: string;
	placements: string;
	/** Whether it is for the entire network, websites added later included. */
	network: number;
	pages: string;
	voice: number;
	whole: number;
	/** Whether its order is authorized once it is paid in full. */
	prepaid: number;
	renew_days: number;
	starts: string;
	ends: string;
	/** The last day of its flights when that isn't its own. */
	placed_until: string;
	/** A post or an episode it asked for, and what that should be about, in the sponsor's words. */
	post: string;
	brief: string;
	/** What of its price is for that, or null where it has one price. */
	post_price: number | null;
	/** What of its price is for its emails, or null. */
	email_price: number | null;
	amount: number | null;
	currency: string;
	sponsored: string;
	website: string;
	email: string;
	/** The kind of ad (creative.ts), and what an image ad or a banner has besides. */
	format: string;
	title: string;
	desc: string;
	ctatext: string;
	url: string;
	alt: string;
	/** The discount code it was asked with, or 0. */
	code_id: number;
	/** The package it was asked for from, or 0 for one from before 0.54.0. */
	package_id: number;
	/** For an offer: its package's last day for them, and that package. Empty and 0 on any other request. */
	offers_until: string;
	offer_for: number;
	/** Its picture's private name (pictures.ts), until it is booked. */
	img: string;
	img_width: number;
	img_height: number;
	/** Its other sizes, as JSON (readSizes() in pictures.ts), the picture they were cut from, and the point that stays in view, such as "50 30". */
	sizes: string;
	original: string;
	focus: string;
	/** Its ad for emails, as JSON (readEmailAd() in pictures.ts), where it is for the web too. Empty where one ad is for all of it. */
	email_ad: string;
	/** The sponsor whose private page it was sent from, or 0. */
	sent_by: number;
	note: string;
	status: "new" | "booked" | "declined";
	/** What the operator answered, for the sponsor to read. */
	reply: string;
	order_id: number | null;
	/** What was asked for and agreed to, as JSON (requests.ts), or empty before 0.12.0. */
	agreed: string;
	/** When it was booked or declined, in seconds, or 0. */
	answered: number;
}

export interface Sponsor extends Labeled {
	id: number;
	name: string;
	website: string;
	/** Who to write to, one on a line: an email address, then who it is. */
	contact: string;
	/** The operator's own notes. */
	notes: string;
	/** Whom their invoices are to, with an address and any tax number, or empty for the name (invoices.ts). */
	billing: string;
	/** What they sell, comma-separated, in small letters. Two who share one never show on a page together. */
	categories: string;
	/** Whether a site's page for its readers may name them (named.ts). */
	listed: number;
	/** Whether it is put away: out of the lists, and still in the reports. */
	archived: number;
}

/** Someone at a sponsor. */
export interface Contact {
	email: string;
	/** Their name or job, or whatever else is on the line. */
	who: string;
	/** What they look after, from words in brackets such as [billing, ads]. None is everything. */
	roles: Role[];
}

/** The people in a sponsor's contacts, the first one first. */
export function contactsOf(contact: string): Contact[] {
	return contact
		.split("\n")
		.map((line) => {
			const email = /[^\s@<>"',;:()[\]]+@[^\s@<>"',;:()[\]]+\.[^\s@<>"',;:()[\]]+/.exec(line)?.[0] ?? "";
			const roles = new Set<Role>();
			// A word that is no role stays with the name, where it can be seen.
			const rest = line.replace(/\[([^[\]]*)\]/g, (_, words: string) => {
				const other = words.split(",").filter((word) => {
					const role = word.trim().toLowerCase();
					if (Object.hasOwn(ROLES, role)) roles.add(role as Role);
					return role !== "" && !Object.hasOwn(ROLES, role);
				});
				return other.length > 0 ? `[${other.join(",").trim()}]` : "";
			});
			return {
				email,
				roles: [...roles],
				who: rest
					.replace(email, "")
					.replace(/\s*(<>|\(\))/g, "")
					.replace(/^[\s,;:]+|[\s,;:]+$/g, "")
					.replace(/\s{2,}/g, " "),
			};
		})
		.filter((one) => one.email !== "" || one.who !== "");
}

export interface Creative extends Ad, Labeled {
	id: number;
	sponsor_id: number;
	name: string;
	/** When its preview link ends, in seconds, or 0. */
	preview_ends: number;
	/** What the operator said of the companies its code loads from, and what a reader has to allow for it (consent.ts). */
	companies: string;
	needs: string;
	/** The page that link opens. */
	preview_page: string;
	/** Whether its link gets the site's UTM tags. */
	tags: number;
	/** Whether it is put away: out of the lists, and still in the reports. */
	archived: number;
}

export interface Order extends Labeled {
	id: number;
	sponsor_id: number;
	name: string;
	kind: string;
	status: string;
	starts: string;
	ends: string;
	/** Its price, or for one that isn't paid what it would have cost, as the operator says. */
	amount: number | null;
	currency: string;
	/** What was received for one that isn't paid with money, or for the lines of a paid one that are traded, and what that is worth to the operator, or null. */
	trade: string;
	trade_value: number | null;
	payment: string;
	/** With parts, the day the last one is due. */
	due: string;
	/** The parts it is paid in, as JSON, or empty (orders.ts). */
	parts: string;
	reference: string;
	/** Its name in its links' UTM tags, or empty for its number. */
	campaign: string;
	/** The last day it holds its days as a draft, or empty for no end. */
	held_until: string;
	/** The last day for its ad to be written, sent and approved, or empty (needs.ts). It never stops an ad. */
	ad_due: string;
	/** The order it renews or makes up for, or 0. */
	follows: number;
	/** The package it was booked from, or 0. */
	package_id: number;
	/** Where its sponsor pays, or empty. */
	pay_url: string;
	/** How often its sponsor is emailed its results (letters.ts), or empty. */
	reports: string;
	/** What was recorded as paid and given back (billing.ts), in the currency's smallest unit. */
	received: number;
	refunded: number;
	/** What was paid for changes that aren't made, less what went back of it. It is in neither of those. */
	apart: number;
	/** What its sponsor's credit covers of it (credits.ts). */
	credited: number;
	/** What its invoices bill, less its credit notes (invoices.ts). */
	invoiced: number;
	/** Whether it has the pages it shows on to itself. */
	whole: number;
	/** Whether a draft is authorized once it is paid in full. */
	prepaid: number;
	/** Whether the first part is enough for that. */
	deposit: number;
	/** How many days its sponsor has to renew before others are offered the days after it, or 0. */
	renew_days: number;
	/** Whether another order goes on from it, where it has such days (FOLLOWED in orders.ts). */
	followed?: number;
	/** Whether its sponsor sees the part of the views they were sold and got (audit.ts). */
	shares: number;
	/** Whether its ads are political, what their public notice says, and the last part of its address (political.ts). */
	political: number;
	notice: string;
	notice_key: string;
	/** Whether it is for the entire network, so that a placement that joins that gets it too, and the placements it was put in so far, comma-separated (network.ts). */
	network: number;
	placed: string;
	/** Whether it is put away: out of the lists, and still in the reports. */
	archived: number;
}

/** Whom it is for is in the columns of Aims, each empty for no limit: lists with commas, places with semicolons, and hours such as "9-17". */
export interface Flight extends Aims {
	id: number;
	order_id: number;
	/** Its first ad, how often that shows against its others, and those (ads.ts). */
	creative_id: number;
	turns: number;
	more: string;
	placement_id: number;
	tier: string;
	/** The part of the traffic it was sold, in percent, or 0 to split what is left. */
	voice: number;
	share: number;
	starts: string;
	ends: string;
	enabled: number;
	/** The served impressions it was sold, or 0. */
	goal: number;
	/** Its own part of the order's price, in the currency's smallest unit, or null where nobody said (prices.ts). */
	price: number | null;
	/** Empty where it is paid as its order is, or "trade" or "free" for a line of a paid order that isn't (prices.ts). */
	pays: string;
	/** Whether its order got it by itself, because its placement joined the network (network.ts). It was no part of what was agreed. */
	joined: number;
	last_day: string;
	last_served: number;
	served: number;
	seen: number;
	clicks: number;
}

/** Someone on the waiting list (waiting.ts). */
export interface Waiting {
	id: number;
	site_id: number;
	package_id: number;
	/** The page they picked, where the package lets them. */
	page: string;
	starts: string;
	ends: string;
	email: string;
	at: number;
	/** Since when their days are free and it is their turn, or 0. */
	freed: number;
	/** When the operator offered them their days, or 0. */
	offered: number;
}

/** Every record, by its table. */
export interface Records {
	/** Every website and every email with placements, because a placement names either as its site. */
	sites: Site[];
	/** Only the emails, which are among the sites too. */
	emails: Site[];
	placements: Placement[];
	packages: Package[];
	codes: Code[];
	prospects: Prospect[];
	sponsors: Sponsor[];
	creatives: Creative[];
	orders: Order[];
	flights: Flight[];
	/** The latest day first. */
	mentions: Mention[];
	/** The ones waiting for an answer first. */
	requests: SponsorRequest[];
	/** Who waits for days that were taken (waiting.ts), the first who asked first. */
	waiting: Waiting[];
	refused: { reason: string; refused: number }[];
	/** The changes sponsors asked for that wait for an answer (approvals.ts). */
	proposed: { order_id: number; creative_id: number }[];
	/** The orders whose sponsor asked for a change that waits for an answer (amend.ts). */
	amending: { order_id: number }[];
	/** The orders whose sponsor said yes to a proposal of them (proposals.ts). */
	agreed: { order_id: number }[];
	/** Orders whose last day for the ad passed with something missing, as watch.ts found, with that day: "ad:12:2027-03-01". */
	missed: string[];
	/** Emails to sponsors: the ones that need the operator first, then the latest. */
	letters: Letter[];
	/** What there is at all, wherever it is: how many orders, up to 2, and whether anything was served. */
	has: {
		sponsors: number;
		creatives: number;
		orders: number;
		flights: number;
		requests: number;
		served: number;
		/** Whether somebody was ever booked, or asked to be, and whether the steps to a first sale were hidden (screens/guide.ts). */
		sold: number;
		hidden: number;
		/** The views flagged lately that nobody said anything of (judged.ts). */
		flagged: number;
	};
	/** The page of a list that was asked for. */
	part?: Part;
	/** The newest change's ID. It is different after every save. */
	version: number;
}

/** The site an order is kept with: the one of its first flight, or of its first mention, or the website that email is sold with. */
export function siteOf(order: Order, all: Records): Site | undefined {
	const first = <T extends { id: number; order_id: number }>(some: T[]) => some.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id)[0];
	const flight = first(all.flights);
	const mention = first(all.mentions);
	const site = flight ? all.placements.find((one) => one.id === flight.placement_id)?.site_id : mention?.site_id;
	return sellerOf(
		all.sites.find((one) => one.id === site),
		all.sites,
	);
}

/** Every site an order is on, the one it is kept with first. */
export function sitesOf(order: Pick<Order, "id">, all: Pick<Records, "flights" | "mentions" | "placements" | "sites">): Site[] {
	const its = <T extends { id: number; order_id: number }>(some: T[]) => some.filter((one) => one.order_id === order.id).sort((a, b) => a.id - b.id);
	const ids = [
		...its(all.flights).map((one) => all.placements.find((each) => each.id === one.placement_id)?.site_id),
		...its(all.mentions).map((one) => one.site_id),
	];
	return [...new Set(ids)].flatMap((id) => all.sites.find((one) => one.id === id) ?? []);
}

/** The same in words, for whoever reads about the order. */
export const sayOn = (order: Pick<Order, "id">, all: Pick<Records, "flights" | "mentions" | "placements" | "sites">): string =>
	sayNames(sitesOf(order, all).map((one) => one.name));

/** What a placement of an order is called to its sponsor, with its website or its email in front where the order is on several. All is of that one order. */
export function spotIn(id: number, all: Pick<Records, "placements" | "sites">): string | undefined {
	const its = all.placements.find((one) => one.id === id);
	const several = new Set(all.placements.map((one) => one.site_id)).size > 1;
	const site = several ? all.sites.find((one) => one.id === its?.site_id)?.name : undefined;
	return its && (site ? `${site}: ${its.name}` : its.name);
}

/** Where the links of an order's sponsor lead: its site's own address, or the main one when it is for several sites. */
export function homeFor(order: Pick<Order, "id"> | undefined, all: Pick<Records, "flights" | "mentions" | "placements" | "sites">, server: string): string {
	const its = <T extends { order_id: number }>(some: T[]) => some.filter((one) => one.order_id === order?.id);
	const on = new Set(
		[
			...its(all.flights).map((one) => all.placements.find((each) => each.id === one.placement_id)?.site_id),
			...its(all.mentions).map((one) => one.site_id),
		].map(
			(id) =>
				sellerOf(
					all.sites.find((one) => one.id === id),
					all.sites,
				)?.id,
		),
	);
	const [only] = on;
	return on.size === 1
		? homeOf(
				all.sites.find((one) => one.id === only),
				server,
			)
		: server;
}

/** Where and when a mention is: its site, its name and the day it is out. */
export const placeOf = (mention: Mention): { site_id: number; name: string; day: string } => ({
	site_id: mention.site_id,
	name: mention.name,
	day: mention.day,
});

/** What a mention's tracked link opens, or empty until it has somewhere to go. */
export function mentionLink(mention: Mention, all: Records): string {
	const { site_id, name, day } = placeOf(mention);
	const site = all.sites.find((one) => one.id === site_id);
	const creative = all.creatives.find((one) => one.id === mention.creative_id);
	const order = all.orders.find((one) => one.id === mention.order_id);
	return leadsTo({
		...{ kind: mention.kind, name, day, link: mention.link, url: creative?.url ?? null, tags: creative?.tags ?? null },
		...{ site: site?.key ?? "", utm: site?.utm ?? "", order: mention.order_id, campaign: order?.campaign ?? "" },
	});
}

export interface Change {
	at: number;
	actor: string;
	/** How it was made: on a screen, or by a tool. */
	via: Actor["via"];
	what: string;
}

/** The latest changes to one record. */
export async function history(db: D1Database, table: Table | "requests", id: number): Promise<Change[]> {
	const { results } = await db
		.prepare("SELECT at, actor, via, what FROM changes WHERE record = ? AND record_id = ? ORDER BY id DESC LIMIT 20")
		.bind(table === "requests" ? "request" : ONE[table], id)
		.all<Change>();
	return results;
}

export interface Day {
	day: string;
	served: number;
	seen: number;
	clicks: number;
}

/** A flight's latest days with anything counted. */
export async function days(db: D1Database, flight: number): Promise<Day[]> {
	const { results } = await db
		.prepare(
			"SELECT day, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM totals WHERE flight_id = ? GROUP BY day ORDER BY day DESC LIMIT 30",
		)
		.bind(flight)
		.all<Day>();
	return results;
}

/** What a placement did in the last days: each time a page asked it for an ad, and what came of it. */
export interface Lately {
	/** The first of those days with anything on it. */
	since: string;
	requests: number;
	served: number;
	seen: number;
	clicks: number;
	/** Whether pages asked it for ads before those days too, so that all 30 of them say something. */
	whole: boolean;
	/** Whether it is in an email, where served is how often its picture was loaded, and nothing is seen. */
	email: boolean;
	/** Each of those days with anything on it, in no order. */
	days: Day[];
	/** What each listed page, topic or word had of the requests, where that was asked for. */
	pages?: Map<string, PagePart>;
}

export const LATELY = 30;

/** What each placement did in the last 30 days, today included. One without an entry has done nothing. */
export async function lately(db: D1Database, today: string, site = 0, pages?: string[]): Promise<Map<number, Lately>> {
	await ready(db);
	const first = addDays(today, 1 - LATELY);
	const parted = pages && pages.length > 0 ? partsOn(db, { from: first, to: today }, { site, pages }) : undefined;
	const [days, before] = await db.batch([
		db
			.prepare(
				`SELECT placement_id AS id, day, (SELECT position FROM placements p WHERE p.id = placement_id) = 'email' AS email, SUM(requests) AS requests, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks FROM (
				SELECT placement_id, day, requests, 0 AS served, 0 AS seen, 0 AS clicks FROM requests WHERE day >= ?1 AND requests > 0
				UNION ALL SELECT placement_id, day, 0, served, seen, clicks FROM totals WHERE day >= ?1 AND served > 0
			) WHERE ?2 = 0 OR placement_id IN (SELECT id FROM placements WHERE site_id IN ${SOLD_BY("?2")}) GROUP BY placement_id, day`,
			)
			.bind(first, site),
		// A week is enough to see that it was in use, and reads little.
		db.prepare("SELECT DISTINCT placement_id AS id FROM requests WHERE day > ?1 AND day <= ?2 AND requests > 0").bind(addDays(first, -7), first),
	]);
	const old = new Set((before.results as { id: number }[]).map((one) => one.id));
	const did = new Map<number, Lately>();
	for (const { id, day, email, requests, served, seen, clicks } of days.results as (Omit<Lately, "since" | "days" | "whole"> & { id: number; day: string })[]) {
		const one = did.get(id) ?? { since: day, requests: 0, served: 0, seen: 0, clicks: 0, days: [] };
		did.set(id, {
			since: day < one.since ? day : one.since,
			requests: one.requests + requests,
			served: one.served + served,
			seen: one.seen + seen,
			clicks: one.clicks + clicks,
			whole: old.has(id),
			email: Boolean(email),
			days: [...one.days, { day, served, seen, clicks }],
		});
	}
	for (const [id, its] of (await parted) ?? []) Object.assign(did.get(id) ?? {}, { pages: its });
	return did;
}

/** What some placements did lately, added up, in words for whoever buys or prices them. It is history, never a promise. */
export function sayLately(did: (Lately | undefined)[], somePages = false): string {
	const some = did.filter((one) => one !== undefined);
	if (some.length === 0) return t`No history yet: nothing asked for an ad here in the last ${LATELY} days.`;
	const [web, mail] = [some.filter((one) => !one.email), some.filter((one) => one.email)];
	const loaded =
		mail.length > 0
			? t`In the last ${LATELY} days, the picture in emails was loaded ${mail.reduce((so, one) => so + one.served, 0).toLocaleString(locale())} times. A load is not a reader, and it is what happened, not a promise.`
			: "";
	if (web.length === 0) return loaded;
	const sum = (name: "requests" | "served" | "seen") => web.reduce((so, one) => so + one[name], 0).toLocaleString(locale());
	const since = web.map((one) => one.since).sort()[0];
	const counted = t`In the last ${LATELY} days: asked for an ad ${sum("requests")}, served ${sum("served")}, seen ${sum("seen")}. The first was on ${written(since)}.${
		somePages ? t` This is for every page, not only the ones chosen.` : ""
	} It is what happened, not a promise.`;
	return [counted, loaded].filter(Boolean).join(" ");
}

/** The link a flight's readers open on its first ad or another, with its site's UTM tags. */
export function linkOf(flight: Pick<Flight, "order_id" | "creative_id" | "placement_id">, all: Records, ad = flight.creative_id): string {
	const creative = all.creatives.find((one) => one.id === ad);
	const placement = all.placements.find((one) => one.id === flight.placement_id);
	const site = all.sites.find((one) => one.id === placement?.site_id);
	const order = all.orders.find((one) => one.id === flight.order_id);
	if (!creative || !placement || !site || !order) return creative?.url ?? "";
	return tagged(creative.url, creative.tags ? site.utm : "", { site: site.key, placement: placement.key, order: campaignOf(order) });
}

function domain(value: string): string {
	try {
		const { host, hostname } = new URL(value.includes("://") ? value : `https://${value}`);
		if (hostname === "localhost" || /^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(hostname)) return host;
	} catch {
		// Said below.
	}
	throw new Problem(`“${value}” isn’t a domain. Use one such as example.com.`);
}

/** What a form or a tool sends: its fields, as typed. */
export type Values = Record<string, unknown>;
export type Row = Record<string, string | number | null>;

/** The longest terms a site can have, in characters. Every request keeps a copy. */
export const MOST_TERMS = 20000;

const text = (values: Values, name: string): string => (typeof values[name] === "string" ? values[name].trim() : "");

function term(values: Values): { starts: string; ends: string } {
	const [starts, ends] = [text(values, "starts"), text(values, "ends")];
	if (!isDay(starts)) throw new Problem("Choose the first day.");
	if (ends !== "" && !isDay(ends)) throw new Problem("The last day isn’t a date.");
	if (ends !== "" && ends < starts) throw new Problem("The last day is before the first.");
	return { starts, ends };
}

/** The last day a draft holds its days, or empty. */
function holdEnd(values: Values): string {
	const until = text(values, "held_until");
	if (until !== "" && !isDay(until)) throw new Problem("The last day of the hold isn’t a date.");
	return until;
}

function key(values: Values, what: string, others: { id: number }[]): string {
	// Left empty, it comes from the name: Blog sidebar is blog-sidebar. A name without such letters, such as 旅行, gives site-3.
	const value =
		text(values, "key") ||
		text(values, "name")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^[^a-z]+|-+$/g, "")
			.slice(0, 40)
			.replace(/-+$/, "") ||
		`${what}-${Math.max(0, ...others.map((one) => one.id)) + 1}`;
	if (!KEY.test(value)) throw new Problem(`The ${what}’s key must start with a letter and hold only small letters, numbers and dashes.`);
	// This server's own guide is at /guide, and a site's pages are at /<key>.
	if (what !== "placement" && value === "guide") throw new Problem("Choose another key: this server’s own guide is at /guide.");
	return value;
}

function chosen<T extends { id: number }>(list: T[], values: Values, name: string, what: string): T {
	const found = list.find((one) => one.id === Number(values[name]));
	if (!found) throw new Problem(`Choose ${what}.`);
	// What is archived is over. Something new under it would run where no list shows it.
	if ("archived" in found && found.archived) throw new Problem(`That ${what.replace(/^an? /, "")} is archived. Bring it back on its own screen first.`);
	return found;
}

/** A share of voice, in percent. Without one, a flight splits what is left. */
function voice(values: Values): number {
	const value = Number(values.voice ?? 0);
	if (!Number.isInteger(value) || value < 0 || value > 100) throw new Problem("The share of voice must be a whole number from 0 to 100.");
	return value;
}

function share(values: Values): number {
	const value = Number(values.share ?? 1);
	if (!Number.isInteger(value) || value < 1 || value > 100) throw new Problem("The share must be a whole number from 1 to 100.");
	return value;
}

function price(values: Values): { amount: number | null; currency: string } {
	const currency = text(values, "currency").toUpperCase() || "USD";
	const typed = text(values, "amount");
	const amount = typed === "" ? null : toUnits(typed, currency);
	if (typed !== "" && amount === null) throw new Problem("Write the amount as a number, such as 750.00, and the currency as its three letters, such as USD.");
	return { amount, currency };
}

/** Another amount in the same currency, or null when nobody said. */
function units(values: Values, name: string, currency: string, what: string): number | null {
	const typed = text(values, name);
	const value = typed === "" ? null : toUnits(typed, currency);
	if (typed !== "" && value === null) throw new Problem(`Write ${what} as a number, such as 500.00.`);
	return value;
}

/** A whole number in some bounds. */
function whole(values: Values, name: string, least: number, most: number, what: string): number {
	const value = Number(values[name]);
	if (!Number.isInteger(value) || value < least || value > most) throw new Problem(`${what} must be a whole number from ${least} to ${most}.`);
	return value;
}

/** A discount code as it is compared, however it is typed. */
export const readCode = (typed: string): string => typed.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
const CODE_WORD = /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/;

/** What changes a package's price, and the rate its suggestion starts from. */
function pricing(values: Values, currency: string): Pick<Package, "rate" | "seasons" | "rises" | "early_days" | "early_percent" | "bundle"> {
	const typed = text(values, "rate");
	const rate = typed === "" ? null : toUnits(typed, currency);
	if (typed !== "" && rate === null) throw new Problem("Write the rate as a number, such as 10.00.");
	const seasons = readSeasons(text(values, "seasons"));
	if (seasons === null)
		throw new Problem(
			`Write each month once, with what it adds or takes off, such as December +25%, July -20%. The most is ${MOST_MORE}% more and ${MOST_LESS}% less.`,
		);
	const rises = readRises(text(values, "rises"));
	if (rises === null)
		throw new Problem(`Write each last part once, from 1 to 99%, with what it adds, such as last 50% +10%, last 25% +20%. The most is ${MOST_MORE}% more.`);
	const number = (name: string, most: number, what: string) => whole({ [name]: values[name] || 0 }, name, 0, most, what);
	return {
		rate,
		seasons: writeSeasons(seasons),
		rises: writeRises(rises),
		early_days: number("early_days", MOST_EARLY, "The days ahead"),
		early_percent: number("early_percent", MOST_LESS, "What asking early takes off"),
		bundle: number("bundle", MOST_LESS, "What taking all of it together takes off"),
	};
}

function offersUntil(values: Values): string {
	const day = text(values, "offers_until");
	if (day !== "" && !isDay(day)) throw new Problem("The last day for offers must be a day, such as 2027-03-31.");
	return day;
}

/** The time to renew first starts when an order nears its end, so more days than that would be cut off. */
const renewDays = (values: Values): number => whole({ days: values.renew_days || 0 }, "days", 0, ENDS_SOON, "The days to renew first");

const MOST_PEOPLE = 1_000_000_000;

function goal(values: Values): number {
	const value = Number(values.goal ?? 0);
	if (!Number.isInteger(value) || value < 0) throw new Problem("The goal must be a whole number, or empty for none.");
	return value;
}

function height(values: Values): number {
	const value = Number(values.height ?? 0);
	if (!Number.isInteger(value) || value < 0 || value > 2000) throw new Problem("The height must be a whole number of pixels from 0 to 2000.");
	return value;
}

/** One of the steps a placement takes when nothing is sold, or empty for nothing. */
function step(values: Values, name: string, or = ""): string {
	const value = values[name] === undefined ? or : text(values, name);
	if (value !== "" && !STEPS.includes(value)) throw new Problem("Choose what the placement shows when nothing is sold.");
	return value;
}

/** The words before the names in a thank-you. */
function thankful(values: Values): string {
	const words = text(values, "thanks");
	if ([...words].length > MOST_WORDS) throw new Problem(`The words of the thank-you can have ${MOST_WORDS} characters at most.`);
	return words;
}

/** Some of a list, from checkboxes or as it is stored. */
function several(values: Values, name: string, known: (one: string) => boolean): string {
	const value = values[name];
	const list = Array.isArray(value) ? value.map(String) : parts(text(values, name));
	const odd = list.find((one) => !known(one));
	if (odd !== undefined) throw new Problem(`“${odd}” isn’t one that can be chosen.`);
	return [...new Set(list)].join(",");
}

/** A record as its form would send it, so a form or a tool can send only what changes. */
export function typed(table: Table, record: Records[Table][number]): Values {
	const values: Values = Object.fromEntries(Object.entries(record).map(([name, value]) => [name, value === null ? "" : String(value)]));
	if ("enabled" in record) values.enabled = Boolean(record.enabled);
	if (rowsOf(table) === "sites") Object.assign(values, { domains: (record as Site).domains.join(" "), pages: writePages((record as Site).pages) });
	if (rowsOf(table) === "sites")
		Object.assign(values, {
			selling: (record as Site).selling,
			listing: (record as Site).listing,
			why: (record as Site).why,
			timing: (record as Site).timing,
			stops: (record as Site).stops,
		});
	if (rowsOf(table) === "sites")
		Object.assign(values, {
			holds: (record as Site).unasked ? undefined : (record as Site).holds,
			waits: (record as Site).waits,
			tries: (record as Site).tries,
			styled: (record as Site).styled,
		});
	if ("autoplay" in record) values.autoplay = Boolean(record.autoplay);
	if ("consent" in record) values.consent = Boolean(record.consent);
	if ("network" in record && typeof record.network === "number") values.network = Boolean(record.network);
	if ("joined" in record) values.joined = Boolean(record.joined);
	if ("listed" in record) values.listed = Boolean(record.listed);
	if ("choose" in record) Object.assign(values, { choose: Boolean(record.choose), history: Boolean(record.history), pictures: Boolean(record.pictures) });
	if ("changing" in record) values.changing = Boolean(record.changing);
	if ("whole" in record) values.whole = Boolean(record.whole);
	if ("prepaid" in record) values.prepaid = Boolean(record.prepaid);
	if ("deposit" in record) Object.assign(values, { deposit: Boolean(record.deposit), parts: writeParts(partsOf(record), record.currency) });
	if ("shares" in record) values.shares = Boolean(record.shares);
	if ("political" in record) values.political = Boolean(record.political);
	if ("tags" in record) values.tags = Boolean(record.tags);
	if ("amount" in record) values.amount = record.amount === null ? "" : fromUnits(record.amount, record.currency);
	if ("trade_value" in record) values.trade_value = record.trade_value === null ? "" : fromUnits(record.trade_value, record.currency);
	if ("wide" in record) values.wide = Boolean(record.wide);
	if ("post_price" in record) values.post_price = record.post_price === null ? "" : fromUnits(record.post_price, record.currency);
	if ("email_price" in record) values.email_price = record.email_price === null ? "" : fromUnits(record.email_price, record.currency);
	if ("rate" in record) values.rate = record.rate === null ? "" : fromUnits(record.rate, record.currency);
	// A line's price is in its order's currency, which it doesn't know. Left out, it stays (linePrice()).
	delete values.price;
	delete values.pays;
	return values;
}

/** Some words for an invoice, as they are typed. */
function paper(values: Values, name: keyof typeof PAPER, what: string): string {
	const said = text(values, name).replace(/\r\n?/g, "\n");
	if (said.length > PAPER[name]) throw new Problem(`${what} can have ${PAPER[name]} characters.`);
	return said;
}

/** Its tags and the operator's own fields. */
function labeled(values: Values): { labels: string; facts: string } {
	const [labels, facts] = [readLabels(text(values, "labels")), readFacts(text(values, "facts"))];
	if (typeof labels === "string") throw new Problem(labels);
	if (typeof facts === "string") throw new Problem(facts);
	return { ...labels, ...facts };
}

const on = (values: Values): number => (values.enabled === false ? 0 : 1);

/** What only a page has: an email's row keeps none of it. */
const NOT_IN_EMAILS = ["pages", "label", "why", "timing", "holds", "waits", "tries", "try_page", "goals"];
/** What the website has that an email is sold with. */
export const THE_SELLERS = [
	...["selling", "listing", "pitch", "terms", "logo", "color", "share_image", "address", "styles", "styled", "letters", "reply_to", "chase", "chase_tell"],
	...["business", "pay_to", "tax_label", "invoice_prefix", "invoice_first"],
];

/** A website’s row, or that of an email, which needs no domain. */
function siteRow(values: Values, all: Records, old: Site | undefined, its: "site" | "email"): Row {
	const name = text(values, "name");
	if (name === "") throw new Problem(`The ${its} needs a name.`);
	const domains = [
		...new Set(
			text(values, "domains")
				.split(/[\s,]+/)
				.filter(Boolean)
				.map(domain),
		),
	];
	if (domains.length === 0 && its === "site") throw new Problem("The site needs at least one domain.");
	const timeZone = text(values, "time_zone");
	if (!isTimeZone(timeZone)) throw new Problem("That time zone isn’t known. Use one such as America/New_York.");
	const { tags, bad: odd } = readTags(values.utm === undefined ? TAGS : text(values, "utm"));
	if (odd)
		throw new Problem(
			`The UTM tag “${odd}” can’t be used. Write a name and a value, such as utm_source={site}. Only {site}, {placement} and {order} are filled in.`,
		);
	const terms = text(values, "terms").replace(/\r\n?/g, "\n");
	const logo = text(values, "logo");
	if (logo !== "" && !IMAGE_KEY.test(logo)) throw new Problem("Choose a PNG, JPEG, GIF, WebP or AVIF from the media library as the logo.");
	const shared = text(values, "share_image");
	if (shared !== "" && !IMAGE_KEY.test(shared))
		throw new Problem("Choose a PNG, JPEG, GIF, WebP or AVIF from the media library as the picture for shared links.");
	const color = text(values, "color")
		.toLowerCase()
		.replace(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/, "#$1$1$2$2$3$3")
		.replace(/^(?=[0-9a-f]{6}$)/, "#");
	if (color !== "" && !COLOR.test(color)) throw new Problem("Write the color as # and six letters or numbers, such as #0a7d4b.");
	const address = readHost(text(values, "address"));
	if (address === null) throw new Problem("Write its own address as a name, such as sponsors.example.com, without anything after it.");
	const other = address && all.sites.find((one) => one.address === address && one.id !== old?.id);
	if (other) throw new Problem(`${address} is the address of ${other.name} already. Each site needs its own.`);
	if (address && [...domains, ...all.sites.flatMap((one) => one.domains)].some((one) => [one, `www.${one}`].includes(address)))
		throw new Problem(`${address} is the website itself. Use a name beside it that leads to this server, such as sponsors.${address.replace(/^www\./, "")}.`);
	const language = text(values, "language") || "en";
	if (!Object.hasOwn(LANGUAGES, language)) throw new Problem(`Choose the language for sponsors: ${Object.keys(LANGUAGES).join(", ")}.`);
	const { css: styles, bad: unsafe } = readStyles(text(values, "styles"));
	if (unsafe) throw new Problem(`Your own styles can’t be used. ${unsafe}`);
	const [letters, reply] = [text(values, "letters"), text(values, "reply_to")];
	if (!Object.hasOwn(SENDING, letters)) throw new Problem("Choose whether this site’s sponsors are emailed.");
	if (reply !== "" && !EMAIL.test(reply)) throw new Problem("The address for replies isn’t an email address, such as name@example.com.");
	const steps = text(values, "chase")
		.split(/[\s,]+/)
		.filter(Boolean);
	if (steps.length > MOST_STEPS || steps.some((one) => !/^\d{1,3}$/.test(one) || Number(one) < 1 || Number(one) > LATEST_STEP))
		throw new Problem(`Write the days after a payment was due as up to ${MOST_STEPS} numbers from 1 to ${LATEST_STEP}, such as 1, 7, 14.`);
	const start = text(values, "invoice_prefix").toUpperCase();
	if (start.length > PAPER.invoice_prefix || /[^A-Z0-9/.-]/.test(start))
		throw new Problem(`Start invoice numbers with up to ${PAPER.invoice_prefix} letters, numbers, dashes, dots and slashes, such as INV-.`);
	if (terms.length > MOST_TERMS) throw new Problem(`The terms are over ${MOST_TERMS.toLocaleString("en-US")} characters.`);
	const tryPage = text(values, "try_page").split("#")[0];
	if (tryPage && !(isWebAddress(tryPage) && allows({ domains }, new URL(tryPage).origin)))
		throw new Problem("The page where sponsors see their ad has to be on one of the site’s own domains, such as https://example.com/an-article.");
	const { goals, bad: wrong } = readGoals(text(values, "goals"));
	if (wrong)
		throw new Problem(
			`“${wrong}” can’t be a result of your own ads. Write up to ten, each once: a name for the code in small letters, then what to call it, such as signup Sign-ups.`,
		);
	const { pages, bad } = readPages(text(values, "pages"));
	if (bad) throw new Problem(`The page “${bad}” can’t be read. Write an address and a name, such as /blog/* Blog.`);
	return {
		key: old?.key ?? key(values, its, all.sites),
		name,
		domains: JSON.stringify(domains),
		pages: JSON.stringify(pages),
		time_zone: timeZone,
		label: text(values, "label") || "Sponsored",
		enabled: on(values),
		selling: values.selling === true ? 1 : 0,
		listing: values.listing === true ? 1 : 0,
		why: values.why === true ? 1 : 0,
		timing: values.timing === true ? 1 : 0,
		stops: values.stops === true ? 1 : 0,
		// A site made from now on waits. One from before does what it did, until someone says.
		holds: values.holds === undefined && old?.unasked ? 2 : (values.holds ?? !old) === true ? 1 : 0,
		waits: values.waits === true ? 1 : 0,
		// On from the start: only whoever types an ad can see it.
		tries: values.tries === false ? 0 : 1,
		try_page: tryPage,
		pitch: text(values, "pitch"),
		utm: tags,
		goals,
		terms,
		logo,
		color,
		share_image: shared,
		address,
		language,
		styles,
		styled: values.styled === false ? 0 : 1,
		letters,
		reply_to: reply,
		chase: [...new Set(steps.map(Number))].sort((a, b) => a - b).join(","),
		chase_tell: whole({ chase_tell: 0, ...values }, "chase_tell", 0, LATEST_STEP, "The days until you are told"),
		business: paper(values, "business", "Your business"),
		pay_to: paper(values, "pay_to", "How to pay"),
		tax_label: paper(values, "tax_label", "The name of the tax"),
		invoice_prefix: start,
		invoice_first: whole({ invoice_first: 1, ...values }, "invoice_first", 1, 99_999_999, "The next invoice number"),
	};
}

/**
 * What each record's form becomes in its table. It refuses only what can't be
 * stored or would break another record. Anything else, such as a message that
 * is too long, is saved and named as a problem on the screens.
 */
const CLEAN: { [T in Table]: (values: Values, all: Records, old: Records[T][number] | undefined) => Row } = {
	/** An email has no page, so what a website says about its pages isn't asked. Sold with a website, it has that one's terms, invoices and day too. */
	emails(values, all, old) {
		const home = Number(values.sold_with ?? 0) === 0 ? undefined : chosen(all.sites, values, "sold_with", "the website it is sold with");
		if (home && isAnEmail(home)) throw new Problem("An email is sold with a website, or on its own.");
		if (home && old && all.sites.some((one) => one.sold_with === old.id)) throw new Problem("Other emails are sold with this one.");
		const kept = Object.fromEntries(Object.entries(values).filter(([name]) => !(NOT_IN_EMAILS.includes(name) || (home && THE_SELLERS.includes(name)))));
		const row = siteRow({ ...kept, ...(home && { time_zone: home.time_zone, language: home.language }) }, all, old, "email");
		return { ...row, channel: "email", sold_with: home?.id ?? 0, holds: 0, tries: 0 };
	},
	sites: (values, all, old) => siteRow(values, all, old, "site"),
	placements(values, all, old) {
		const site = old?.site_id ?? chosen(all.sites, values, "site_id", "a site").id;
		const name = text(values, "name");
		if (name === "") throw new Problem("The placement needs a name.");
		// All of an email's placements are in the email, and none of a website's is.
		const inside = all.sites.some((one) => one.id === site && isAnEmail(one));
		const position = inside ? text(values, "position") || EMAIL_PLACE : text(values, "position");
		if (!inside && isEmail(position) && !old) throw new Problem("A website’s placements are on its pages. Add the email first, and put the placement in that.");
		// The window's edge is beside no element.
		const selector = isAlone(position) ? "" : text(values, "selector");
		if (selector !== "" && !isBeside(position)) throw new Problem("Choose where the placement goes, next to its element.");
		// An email runs no script, so all it can show is a picture.
		const formats = isEmail(position)
			? EMAIL_FORMAT
			: values.formats === undefined
				? DEFAULT_FORMATS.join(",")
				: several(values, "formats", (one) => Object.hasOwn(FORMATS, one));
		if (formats === "") throw new Problem("Choose at least one kind of ad the placement takes.");
		const others = text(values, "other_sizes")
			.toLowerCase()
			.split(/[\s,]+/)
			.filter(Boolean);
		const picked = parts(several(values, "sizes", (one) => SIZE.test(one)));
		// An email's form asks for one size: another one is typed only where none is picked.
		const sizes = several({ sizes: isEmail(position) && picked.length > 0 ? picked : [...picked, ...others] }, "sizes", (one) => SIZE.test(one));
		if (parts(formats).includes("banner") && sizes === "") throw new Problem("Choose at least one size for its banners.");
		// The picture's size is written in the email, which can't be changed once it is sent.
		if (isEmail(position) && parts(sizes).length !== 1) throw new Problem("A placement in an email takes one size. Choose only that one.");
		if (old ? isEmail(old.position) !== isEmail(position) : inside && !isEmail(position))
			throw new Problem(
				isEmail(position)
					? "A placement on a website can’t move into an email. Add a new one."
					: "A placement in an email stays one. Add a new one for the website.",
			);
		return {
			site_id: site,
			key: old?.key ?? key(values, "placement", all.placements),
			name,
			selector,
			position: selector === "" && !isAlone(position) ? "" : position,
			formats,
			sizes,
			height: height(values),
			fill_1: inEmail(step(values, "fill_1", "house"), position),
			fill_2: inEmail(step(values, "fill_2"), position),
			fill_3: inEmail(step(values, "fill_3"), position),
			thanks: thankful(values),
			consent: values.consent === false ? 0 : 1,
			autoplay: values.autoplay === true && !isEmail(position) ? 1 : 0,
			network: values.network === false ? 0 : 1,
			enabled: on(values),
		};
	},
	packages(values, all, old) {
		const name = text(values, "name");
		if (name === "") throw new Problem("The package needs a name.");
		const network = text(values, "network");
		if (network !== "" && !Object.hasOwn(NETWORK_KINDS(), network)) throw new Problem("Choose the kind of ad it sells on the entire network.");
		const asked = Array.isArray(values.placements) ? values.placements.map(String) : parts(text(values, "placements"));
		// One for the network keeps the placements it has now, for whoever goes back to a version that knows no network.
		const placements =
			network === ""
				? several(values, "placements", (one) => all.placements.some((placement) => String(placement.id) === one))
				: [
						...networkOf(network, all.placements, all.sites),
						// The network is on the web. Emails are chosen one by one beside it.
						...all.placements.filter((one) => isEmail(one.position) && asked.includes(String(one.id))),
					]
						.map((one) => one.id)
						.join(",");
		if (network !== "" && networkOf(network, all.placements, all.sites).length === 0)
			throw new Problem(`No placement of the network takes ${inWords(network)}s yet. Add one first, or turn one on.`);
		// What is sold with a website is on that one's page for sponsors.
		const seller = (id: number) =>
			sellerOf(
				all.sites.find((one) => one.id === id),
				all.sites,
			)?.id ?? id;
		const sites = new Set(all.placements.filter((one) => parts(placements).includes(String(one.id))).map((one) => seller(one.site_id)));
		const post = text(values, "post");
		if (post !== "" && !Object.hasOwn(POSTS, post)) throw new Problem("Choose a sponsored post, a podcast episode or neither.");
		if (post !== "" && sites.size === 0)
			sites.add(
				sellers(all.sites).length === 1 ? sellers(all.sites)[0].id : chosen(sellers(all.sites), values, "site_id", "the site of its post or episode").id,
			);
		if (sites.size === 0) throw new Problem("Choose at least one placement, or a post.");
		const days = Number(values.days);
		if (!Number.isInteger(days) || days < 1 || days > 366) throw new Problem("The days must be a whole number from 1 to 366.");
		const wide = network !== "" || sites.size > 1;
		// Its own site stays while it is one of them. Whoever makes one for several says which it is, or it is the first.
		const wanted = [text(values, "site_id") ? Number(values.site_id) : 0, old?.site_id ?? 0].find((one) =>
			network === "" ? sites.has(one) : all.sites.some((each) => each.id === one),
		);
		const site = wanted ?? [...sites][0];
		if (wide && (text(values, "pages") !== "" || (Array.isArray(values.pages) && values.pages.length > 0) || values.choose === true))
			throw new Problem("Pages are one website’s own, so a package for several websites is for every page. Leave its pages out, or make one for each website.");
		const its = [...(all.sites.find((one) => one.id === site)?.pages ?? []).map((page) => page.key), ...parts(old?.pages ?? "")];
		const pages = several(values, "pages", isPageKey);
		const odd = parts(pages).find((key) => !its.includes(key));
		if (odd) throw new Problem(`“${odd}” isn’t on the list of pages of the package’s site.`);
		const choose = values.choose === true;
		if (choose && pages === "") throw new Problem("Choose the pages a sponsor can pick from.");
		const share = (name: string, what: string) => whole({ [name]: values[name] || 0 }, name, 0, 100, what);
		const { amount, currency } = price(values);
		const priced = {
			...{ amount, placements, post },
			post_price: post === "" ? null : units(values, "post_price", currency, "what the post or episode costs"),
			// Only what is in both has parts. One that no longer is keeps none.
			email_price: isBoth(placements, all.placements) ? units(values, "email_price", currency, "what its part in emails costs") : null,
		};
		if (priced.post_price !== null) {
			if (amount === null) throw new Problem("Write the price of all of it too, or leave the prices of its parts empty.");
			if (priced.post_price > amount) throw new Problem("Its post or episode costs more than all of it together.");
		}
		if (priced.email_price !== null) {
			if (amount === null) throw new Problem("Write the price of all of it too, or leave the prices of its parts empty.");
			if (post !== "" && priced.post_price === null)
				throw new Problem(
					"Write what its post or episode costs too, or leave the price of its emails empty. Otherwise nobody can tell what the website costs.",
				);
			if (priced.email_price + (priced.post_price ?? 0) > amount) throw new Problem("Its parts cost more than all of it together.");
		}
		const [least, most] = [share("voice_least", "The least share"), share("voice_most", "The most share")];
		if (least > 0 && most > 0 && least > most) throw new Problem("The least share a sponsor can change to is over the most.");
		return {
			site_id: site,
			name,
			about: text(values, "about"),
			placements,
			network,
			pages,
			choose: Number(choose),
			voice: voice(values),
			whole: values.whole === true ? 1 : 0,
			prepaid: values.prepaid === true ? 1 : 0,
			renew_days: renewDays(values),
			days,
			amount,
			currency,
			...pricing(values, currency),
			offers_until: offersUntil(values),
			enabled: on(values),
			history: values.history === true ? 1 : 0,
			pictures: values.pictures === true ? 1 : 0,
			changing: values.changing === true ? 1 : 0,
			voice_least: least,
			voice_most: most,
			pause_most: whole({ pause_most: values.pause_most || 0 }, "pause_most", 0, 90, "The days of pause"),
			post,
			post_price: priced.post_price,
			email_price: priced.email_price,
		};
	},
	codes(values, all, old) {
		const site = old?.site_id ?? chosen(all.sites, values, "site_id", "a site").id;
		const code = readCode(text(values, "code"));
		if (!CODE_WORD.test(code)) throw new Problem("Write a code of 4 to 24 letters and numbers, such as SPRING10. Dashes can be in it.");
		const { amount, currency } = price(values);
		const percent = whole({ percent: values.percent || 0 }, "percent", 0, 100, "What it takes off");
		if (percent > 0 === (amount ?? 0) > 0) throw new Problem("Write what it takes off: a percentage or an amount, not both.");
		const ends = text(values, "ends");
		if (ends !== "" && !isDay(ends)) throw new Problem("Its last day must be a day, such as 2027-03-31.");
		return {
			site_id: site,
			code,
			note: text(values, "note"),
			packages: several(values, "packages", (one) => all.packages.some((each) => String(each.id) === one && each.site_id === site)),
			percent,
			amount: percent > 0 ? null : amount,
			currency,
			wide: values.wide === true ? 1 : 0,
			ends,
			uses: whole({ uses: values.uses || 0 }, "uses", 0, 1_000_000, "How often it works"),
			enabled: on(values),
		};
	},
	prospects(values, all, old) {
		const site = old?.site_id ?? chosen(all.sites, values, "site_id", "a site").id;
		const name = text(values, "name");
		if (name === "") throw new Problem("The prospect needs a name.");
		const website = text(values, "website");
		if (website !== "" && !isWebAddress(website)) throw new Problem("The website isn’t a full web address, such as https://example.com/.");
		const pack = Number(values.package_id) || 0;
		if (pack !== 0 && !soldOn(all, site).some((one) => one.id === pack)) throw new Problem("Choose a package that is sold on the same site.");
		const [starts, touched, next] = ["starts", "touched", "next"].map((one) => text(values, one));
		if ([starts, touched, next].some((one) => one !== "" && !isDay(one))) throw new Problem("Write each day like 2027-03-01, or leave it empty.");
		const [contact, notes] = ["contact", "notes"].map((one) => text(values, one).replace(/\r\n?/g, "\n"));
		const said = text(values, "step");
		if (said !== "" && !isStep(said)) throw new Problem(`Its stage is one of ${Object.keys(PITCHED).join(", ")}.`);
		// Being in touch for the first time, or again, takes a new one along.
		const step = said === "new" && touched !== (old?.touched ?? "") ? stepOf({ step: "", touched }) : stepOf({ step: said, touched });
		return {
			site_id: site,
			name,
			website,
			contact,
			step,
			source: text(values, "source"),
			pitch: text(values, "pitch"),
			package_id: pack,
			starts,
			touched,
			// Nobody is followed up with who said no.
			next: step === "lost" ? "" : next,
			notes,
		};
	},
	sponsors(values) {
		const name = text(values, "name");
		if (name === "") throw new Problem("The sponsor needs a name.");
		const website = text(values, "website");
		if (website !== "" && !isWebAddress(website)) throw new Problem("The website isn’t a full web address, such as https://example.com/.");
		const [contact, notes] = ["contact", "notes"].map((one) => text(values, one).replace(/\r\n?/g, "\n"));
		const billing = paper(values, "billing", "Whom their invoices are to");
		return {
			name,
			name_key: nameKey(name),
			website,
			contact,
			billing,
			notes,
			categories: categories(values),
			listed: values.listed === true ? 1 : 0,
			...labeled(values),
		};
	},
	creatives(values, all, old) {
		const sponsor = chosen(all.sponsors, values, "sponsor_id", "a sponsor").id;
		if (
			old &&
			old.sponsor_id !== sponsor &&
			[...all.flights.filter((one) => holds(one, old.id)), ...all.mentions.filter((one) => one.creative_id === old.id)].length > 0
		) {
			throw new Problem("This creative is used by a flight or a mention, so its sponsor can’t change. Make a new creative instead.");
		}
		const format = text(values, "format") || "text";
		if (!Object.hasOwn(FORMATS, format)) throw new Problem(`Choose ${listKinds()}.`);
		const code = text(values, "code");
		if (code !== "" && !CODE.test(code)) throw new Problem("That HTML isn’t one that was kept here.");
		const { companies, bad } = readCompanies(text(values, "companies"));
		if (bad) throw new Problem(`“${bad}” can’t be read. Write a website and its number, or none, such as ads.example 755, fonts.example none.`);
		const needs = format === "html" ? text(values, "needs") : "";
		if (!NEEDS.test(needs)) throw new Problem("What it needs consent for is worked out here.");
		const fits = (text(values, "other_size") || text(values, "size")).toLowerCase().replace(/\s*[x×]\s*/, "x");
		if (fits !== "" && !SIZE.test(fits)) throw new Problem("Write the size as width and height in pixels, such as 300x250.");
		const [img, icon, dark] = [text(values, "img"), text(values, "icon"), text(values, "dark")];
		const [cards, stretches] = [gather("cards", values), gather("stretches", values)];
		const to = text(values, "counts_to");
		const until = text(values, "coupon_ends");
		if ([to, until, ...piecesIn(stretches).map((one) => one.from)].some((day) => day !== "" && !isDay(day)))
			throw new Problem("Write each day like 2027-03-01.");
		if ([img, icon, dark, ...keysIn({ cards, stretches })].some((one) => one !== "" && !IMAGE_KEY.test(one)))
			throw new Problem("Choose a PNG, JPEG, GIF, WebP or AVIF from the media library.");
		const film = text(values, "film");
		if (film !== "" && !isFilm(film)) throw new Problem("Choose an MP4 or WebM film, or an MP3 or M4A recording, from the media library.");
		const about = (name: string) => (film !== "" && Number(values[name]) > 0 ? String(Math.round(Number(values[name]))) : "");
		const words = Object.fromEntries(["name", "sponsored", "title", "desc", "ctatext", "url", "alt"].map((name) => [name, text(values, name)]));
		const size = (name: string) => (img === "" ? 0 : Math.round(Number(values[name])) || 0);
		return {
			sponsor_id: sponsor,
			format,
			...words,
			img,
			img_width: size("img_width"),
			img_height: size("img_height"),
			icon,
			dark,
			cards,
			stretches,
			counts_to: to,
			coupon: text(values, "coupon"),
			coupon_ends: until,
			answers: text(values, "answers").replace(/\s*\n\s*/g, "\n"),
			film,
			film_size: about("film_size"),
			seconds: about("seconds"),
			captions: text(values, "captions").replace(/\r\n?/g, "\n"),
			silent: values.silent === true || values.silent === "yes" ? "yes" : "",
			spoken: text(values, "spoken").replace(/\s+/g, " "),
			after: text(values, "after"),
			code,
			size: fits,
			companies,
			needs,
			tags: values.tags === false ? 0 : 1,
			...labeled(values),
		};
	},
	orders(values, all, old) {
		const sponsor = chosen(all.sponsors, values, "sponsor_id", "a sponsor").id;
		if (old && old.sponsor_id !== sponsor && [...all.flights, ...all.mentions].some((one) => one.order_id === old.id)) {
			throw new Problem("This order has flights or mentions, so its sponsor can’t change. Make a new order instead.");
		}
		const [kind, status, payment, due] = ["kind", "status", "payment", "due"].map((name) => text(values, name));
		if (!Object.hasOwn(KINDS, kind)) throw new Problem("Choose the kind of order.");
		if (!Object.hasOwn(STATUSES, status)) throw new Problem("Choose the order’s status.");
		if (!Object.hasOwn(PAYMENTS, payment)) throw new Problem("That payment state isn’t known.");
		if (due !== "" && !isDay(due)) throw new Problem("The payment date isn’t a date.");
		const adDue = text(values, "ad_due");
		if (adDue !== "" && !isDay(adDue)) throw new Problem("The last day for the ad isn’t a date.");
		const { amount, currency } = price(values);
		if (old && old.currency !== currency && (old.received > 0 || old.refunded > 0)) {
			throw new Problem(`Payments in ${old.currency} were recorded for this order, so its currency can’t change. Remove them first.`);
		}
		const its = (one: { order_id: number; price: number | null }) => one.order_id === old?.id && one.price !== null;
		if (old && decimals(old.currency) !== decimals(currency) && (all.flights.some(its) || all.mentions.some(its)))
			throw new Problem(`Its lines have prices in ${old.currency}, so its currency can’t change to one that is counted another way. Empty them first.`);
		if (old && old.credited > 0 && (old.sponsor_id !== sponsor || old.kind !== kind || old.currency !== currency))
			throw new Problem("This order uses its sponsor’s credit, so its sponsor, kind and currency can’t change. Put the credit back first, under Payments.");
		// Credit nobody needs any more would be lost on it, and money that came in only leaves less for credit to cover.
		if (old && old.credited > 0 && (amount ?? 0) < (old.amount ?? 0) && old.credited > Math.max(0, (amount ?? 0) - Math.max(0, old.received - old.refunded)))
			throw new Problem(
				`${priceIn(old.credited, currency)} of its sponsor’s credit is used on this order, more than it would need at that price. Put the credit back first, under Payments, and use it again once the price is saved.`,
			);
		if (old && old.invoiced > 0 && (old.sponsor_id !== sponsor || old.kind !== kind || old.currency !== currency))
			throw new Problem("This order has an invoice, so its sponsor, kind and currency can’t change. Write a credit note for all of it first.");
		const parts = kind === "paid" ? readParts(text(values, "parts"), amount, currency) : [];
		if (typeof parts === "string") throw new Problem(parts);
		const until = holdEnd(values);
		const pay = text(values, "pay_url");
		if (pay !== "" && !isPayLink(pay)) throw new Problem("The payment link must be a full address that starts with https://.");
		const reports = text(values, "reports");
		if (!Object.hasOwn(REPORTS, reports)) throw new Problem("Choose how often the sponsor gets their results.");
		const reference = text(values, "reference");
		if (/:\/\/|^www\./i.test(reference)) throw new Problem("The reference is a plain ID, such as an invoice number, not a link.");
		const notice = readNotice(text(values, "notice"));
		if (typeof notice === "string") throw new Problem(notice);
		const political = values.political === true;
		return {
			sponsor_id: sponsor,
			name: text(values, "name"),
			kind,
			status,
			...term(values),
			amount,
			currency,
			trade: text(values, "trade"),
			trade_value: units(values, "trade_value", currency, "what you got for it is worth"),
			payment,
			due: parts.at(-1)?.[0] ?? due,
			parts: parts.length > 0 ? JSON.stringify(parts) : "",
			reference,
			campaign: text(values, "campaign"),
			held_until: until,
			ad_due: adDue,
			pay_url: pay,
			reports,
			whole: values.whole === true ? 1 : 0,
			prepaid: values.prepaid === true ? 1 : 0,
			deposit: values.deposit === true ? 1 : 0,
			renew_days: renewDays(values),
			shares: values.shares === true ? 1 : 0,
			political: political ? 1 : 0,
			...notice,
			// Its address stays the same for as long as the order is there.
			notice_key: old?.notice_key || (political ? newKey() : ""),
			network: values.network === true ? 1 : 0,
			// From the day someone says so on, it goes where the network grows. What was there before is theirs to add.
			placed:
				values.network !== true
					? ""
					: old?.network
						? old.placed
						: all.placements
								.filter((one) => inNetwork(one) && all.sites.some((site) => site.id === one.site_id && site.enabled))
								.map((one) => one.id)
								.join(","),
			...labeled(values),
		};
	},
	flights(values, all, old) {
		const order = chosen(all.orders, values, "order_id", "an order");
		const creative = chosen(all.creatives, values, "creative_id", "a creative");
		const placement = chosen(all.placements, values, "placement_id", "a placement");
		if (order.sponsor_id !== creative.sponsor_id) throw new Problem("The order and the creative belong to different sponsors.");
		const tier = text(values, "tier");
		if (!TIERS.includes(tier)) throw new Problem("Choose a tier.");
		return {
			order_id: order.id,
			creative_id: creative.id,
			...others(values, creative, all),
			placement_id: placement.id,
			tier,
			voice: voice(values),
			share: share(values),
			goal: goal(values),
			...linePrice(values, order, old),
			...term(values),
			enabled: on(values),
			joined: values.joined === true ? 1 : 0,
			...rules(values),
		};
	},
	mentions(values, all, old) {
		const order = old ? all.orders.find((one) => one.id === old.order_id) : chosen(all.orders, values, "order_id", "an order");
		const kind = old?.kind ?? (text(values, "kind") || "post");
		if (!Object.hasOwn(PLACES, kind)) throw new Problem("Choose a post or an episode.");
		const creative = Number(values.creative_id ?? 0) === 0 ? undefined : chosen(all.creatives, values, "creative_id", "a creative");
		if (creative && order && creative.sponsor_id !== order.sponsor_id) throw new Problem("The order and the creative belong to different sponsors.");
		const key = text(values, "key").toLowerCase() || old?.key || crypto.randomUUID().replaceAll("-", "").slice(0, 12);
		if (!LINK_KEY.test(key)) throw new Problem("The last part of its link has 3 to 40 small letters, numbers and dashes.");
		const its = { order_id: (order as Order).id, creative_id: creative?.id ?? 0, kind, key, ...linePrice(values, order as Order, old) };
		const [day, name] = [text(values, "day"), text(values, "name")];
		if (name === "") throw new Problem("It needs a title or a number, so the sponsor knows which one it is.");
		if (!isDay(day)) throw new Problem("Choose the day it is out.");
		const [url, link] = [text(values, "url"), text(values, "link")];
		if ([url, link].some((one) => one !== "" && !isWebAddress(one))) throw new Problem("Write its addresses in full, such as https://example.com/page.");
		return {
			...its,
			site_id: chosen(all.sites, values, "site_id", "a site").id,
			name,
			day,
			url,
			link,
			reach: whole({ reach: 0, ...values }, "reach", 0, MOST_PEOPLE, "How many it reached"),
		};
	},
};

/** A line's own price and how it is paid, where that was said. One that moves to another order leaves them there. */
function linePrice(values: Values, order: Order, old?: { order_id: number }): { price?: number | null; pays?: string } {
	const moved = old && old.order_id !== order.id;
	const pays = text(values, "pays");
	if (!Object.hasOwn(PAYS, pays)) throw new Problem("A line is paid, or it is a trade or free.");
	return {
		...(values.price !== undefined ? { price: units(values, "price", order.currency, "what it costs") } : moved && { price: null }),
		...(values.pays !== undefined ? { pays } : moved && { pays: "" }),
	};
}

/** A flight's other ads, and how often its first one shows against them. */
function others(values: Values, first: Creative, all: Records): Pick<Flight, "turns" | "more"> {
	const more = readMore(text(values, "more"));
	const turns = Number(values.turns ?? 1);
	if (more === null || !Number.isInteger(turns) || turns < 1 || turns > MOST_TURNS)
		throw new Problem(`Each ad’s turns must be a whole number from 1 to ${MOST_TURNS}, and the others are written as their numbers, such as 15:2,18:1.`);
	const ids = [first.id, ...more.map((one) => one.creative)];
	if (new Set(ids).size < ids.length) throw new Problem("Each ad can be in a flight once. Give it more turns instead.");
	if (ids.length > MOST_ADS) throw new Problem(`A flight can have ${MOST_ADS} ads.`);
	for (const { creative } of more) {
		const ad = all.creatives.find((one) => one.id === creative);
		if (!ad) throw new Problem(`There is no creative ${creative}.`);
		if (ad.sponsor_id !== first.sponsor_id) throw new Problem("The ads of a flight must all be of one sponsor.");
	}
	return { turns: more.length === 0 ? 1 : turns, more: writeMore(more) };
}

function rules(values: Values): Aims {
	const [pages, except] = ["pages", "except_pages"].map((name) => several(values, name, isPageKey));
	const both = parts(pages).find((key) => parts(except).includes(key));
	if (both) throw new Problem(`“${both}” is both chosen and left out.`);
	const { countries, bad } = readCountries(Array.isArray(values.countries) ? values.countries.join(",") : text(values, "countries"));
	if (bad) throw new Problem(`“${bad}” isn’t a country this knows. Write its two letters or its name in English, such as US or Canada.`);
	const hours = readHours(text(values, "hours"));
	if (hours === null) throw new Problem("Write the hours as the first and the one it stops at, from 0 to 24, such as 9-17.");
	const days = parts(several(values, "weekdays", (one) => Object.hasOwn(WEEKDAYS, one)));
	const weekdays = Object.keys(WEEKDAYS).filter((one) => days.includes(one));
	const places = (["regions", "cities"] as const).map((name) => {
		const its = readPlaces(Array.isArray(values[name]) ? values[name].join("\n") : text(values, name), name);
		if (its.bad)
			throw new Problem(
				`“${its.bad}” can’t be read. Write each ${name === "cities" ? "city with its country behind it, such as Austin, US or Austin, Texas, US" : "region with its country behind it, such as Texas, US"}, one to a line.`,
			);
		return its.places;
	});
	const { languages, bad: unknown } = readLanguages(Array.isArray(values.languages) ? values.languages.join(",") : text(values, "languages"));
	if (unknown) throw new Problem(`“${unknown}” isn’t a language this knows. Write its letters or its name in English, such as nl or Dutch.`);
	const [data, clock] = [text(values, "data"), text(values, "clock")];
	if (data !== "" && !Object.hasOwn(DATA, data)) throw new Problem("Readers who ask for less data are the only ones it is for, or never.");
	if (!Object.hasOwn(CLOCKS, clock)) throw new Problem("Its hours are on the site’s clock or on the reader’s.");
	return {
		pages,
		except_pages: except,
		devices: several(values, "devices", (one) => Object.hasOwn(DEVICES, one)),
		countries,
		regions: places[0],
		cities: places[1],
		languages,
		sources: several(values, "sources", (one) => Object.hasOwn(SOURCES, one)),
		data,
		weekdays: weekdays.length === 7 ? "" : weekdays.join(","),
		hours,
		clock,
	};
}

/** What a sponsor sells, written the same way each time, so that two can be compared. */
function categories(values: Values): string {
	const said = text(values, "categories").normalize("NFKC").toLowerCase().split(/[,\n]/);
	const found = [...new Set(said.map((one) => one.replace(/\s+/g, " ").trim()).filter(Boolean))].sort();
	if (found.length > 10 || found.some((one) => one.length > 40))
		throw new Problem("A sponsor has up to 10 categories, each of up to 40 characters, with commas between them.");
	return found.join(",");
}

/** A flight's and an order's are read again by audit.ts, to know how they were on a day. One that changes is added there. */
const LABELS: Record<string, string> = {
	time_zone: "time zone",
	address: "own address",
	site_id: "site",
	sponsor_id: "sponsor",
	order_id: "order",
	creative_id: "creative",
	turns: "turns of its first ad",
	more: "other ads and their turns",
	placement_id: "placement",
	sponsored: "sponsor name",
	desc: "message",
	ctatext: "link text",
	url: "link",
	voice: "share of voice",
	starts: "first day",
	ends: "last day",
	selector: "element",
	due: "payment date",
	except_pages: "pages left out",
	countries: "countries",
	regions: "regions",
	cities: "cities",
	languages: "languages",
	sources: "where readers come from",
	data: "readers who ask for less data",
	clock: "whose clock its hours are on",
	weekdays: "weekdays",
	hours: "hours",
	formats: "kinds of ad",
	sizes: "banner sizes",
	height: "height kept",
	fill_1: "what fills it first",
	fill_2: "what fills it second",
	fill_3: "what fills it third",
	thanks: "words of its thank-you",
	companies: "companies in its code",
	title: "headline",
	img: "image",
	dark: "image for dark pages",
	cards: "other cards",
	stretches: "changes on set days",
	answers: "answers to choose from",
	film: "film or recording",
	captions: "captions",
	silent: "whether nothing is said in it",
	spoken: "words that are said",
	autoplay: "whether films begin by themselves",
	coupon: "code to copy",
	coupon_ends: "last day of its code",
	counts_to: "day it counts down to",
	after: "words after its countdown",
	size: "size",
	alt: "image description",
	pitch: "words for sponsors",
	try_page: "page where sponsors see their ad in place",
	about: "description",
	utm: "UTM tags",
	goals: "results of your own ads",
	campaign: "campaign in its links",
	held_until: "last day of its hold",
	ad_due: "last day for its ad",
	code: "code",
	percent: "percent off",
	uses: "how often it works",
	packages: "packages",
	note: "note",
	source: "source",
	package_id: "package",
	touched: "last touch",
	step: "stage",
	next: "next follow-up",
	rate: "rate for the suggested price",
	seasons: "seasons",
	rises: "what the last free part costs",
	early_days: "days ahead that are early",
	early_percent: "percent off for asking early",
	bundle: "percent off for all of it together",
	renew_days: "days to renew before others",
	voice_least: "least share a sponsor can change to",
	voice_most: "most share a sponsor can change to",
	pause_most: "days a sponsor can pause",
	offers_until: "last day for offers",
	pay_url: "payment link",
	trade: "what was received for it",
	trade_value: "worth of what was received",
	letters: "emails to sponsors",
	reply_to: "address for replies",
	chase: "days a late payment is followed up on",
	chase_tell: "days until you are told of a late payment",
	reports: "results by email",
	post: "post or episode",
	post_price: "price of its post or episode",
	email_price: "price of its part in emails",
	key: "last part of its link",
	link: "address it leads to",
	tax_label: "name of its tax",
	invoice_prefix: "start of its invoice numbers",
	invoice_first: "least invoice number",
	reach: "how many it reached",
	price: "price",
	labels: "tags",
};

/** What changed, in words: each field, from what to what. */
function difference(old: Row, row: Row): string {
	const said = (value: string | number | null | undefined) => (value === "" || value === null || value === undefined ? "empty" : `“${value}”`);
	const amounts = (one: Row): Row =>
		Object.fromEntries(
			Object.entries(one).map(([name, value]) => [
				name,
				["amount", "rate", "trade_value", "price", "post_price", "email_price"].includes(name) && value !== null
					? fromUnits(Number(value), String(one.currency))
					: value,
			]),
		);
	const [from, to] = [amounts(old), amounts(row)];
	return (
		Object.keys(row)
			// An image's size changes with the image, and what an ad needs consent for with its code.
			.filter(
				(name) =>
					row[name] !== old[name] &&
					!name.startsWith("img_") &&
					!["needs", "film_size", "seconds", "notice_key", "name_key", "placed", "joined"].includes(name),
			)
			.map((name) => {
				// Somebody who never asked to be here is in no log.
				if ("touched" in row) return `the ${{ contact: "contacts", pitch: "pitch" }[name] ?? LABELS[name] ?? name}`;
				// A site's list of pages is long, and only what can be chosen.
				if (name === "pages" && "domains" in row) return "the list of pages";
				if (name === "terms") return "the terms for sponsors";
				// What is personal isn't repeated in the log.
				if (name === "contact") return "the contacts";
				if (name === "notes") return "the notes";
				if (name === "facts") return "fields of your own";
				if (name === "billing") return "whom their invoices are to";
				if (name === "business") return "the business on its invoices";
				if (name === "pay_to") return "how its invoices are paid";
				if (name === "code" && "format" in row) return row.code ? "its HTML" : "its HTML taken away";
				if (isSeveral(name)) return row[name] ? `its ${LABELS[name]}` : `its ${LABELS[name]} taken away`;
				if (name === "logo") return row.logo ? "the logo" : "the logo taken away";
				if (name === "share_image") return row.share_image ? "the picture for shared links" : "the picture for shared links taken away";
				if (name === "selling") return `page for sponsors ${row.selling ? "turned on" : "turned off"}`;
				if (name === "listing") return `page that names its sponsors ${row.listing ? "turned on" : "turned off"}`;
				if (name === "why") return row.why ? "readers can ask why they see an ad" : "readers can no longer ask why they see an ad";
				if (name === "stops") return row.stops ? "an ad whose link is dead is paused" : "an ad whose link is dead goes on";
				if (name === "timing") return row.timing ? "time in view is counted" : "time in view is no longer counted";
				if (name === "language") return `the language of what sponsors read to ${LANGUAGES[String(row.language)]}`;
				if (name === "styles") return row.styles ? "its own styles" : "its own styles taken away";
				if (name === "styled") return `its own styles turned ${row.styled ? "on" : "off"}`;
				if (name === "tries")
					return row.tries ? "sponsors can see an ad in place while they type it" : "sponsors can no longer see an ad in place while they type it";
				if (name === "holds")
					return row.holds
						? "ads with other companies’ code wait for consent"
						: old.holds === 1
							? "ads with other companies’ code no longer wait for consent"
							: "ads with other companies’ code go on without consent";
				if (name === "waits") return row.waits ? "no ad before the reader agrees" : "ads also before the reader agrees";
				if (name === "consent") return row.consent ? "another company’s tag waits for consent" : "another company’s tag no longer waits for consent";
				if (name === "listed") return row.listed ? "named on pages for readers" : "no longer named on pages for readers";
				if (name === "choose") return row.choose ? "the sponsor picks a page" : "the sponsor picks no page";
				if (name === "history") return `the last 30 days ${row.history ? "shown to" : "hidden from"} sponsors`;
				if (name === "wide") return row.wide ? "also takes from posts and episodes" : "takes only from ad space where that has its own price";
				if (name === "changing") return row.changing ? "sponsors can ask to change a booking" : "sponsors can no longer ask to change a booking";
				if (name === "pictures") return row.pictures ? "sponsors can send pictures" : "sponsors can’t send pictures";
				if (name === "network" && "days" in old)
					return row.network ? `the entire network, for ${inWords(String(row.network))}s` : "placements of its own in place of the entire network";
				if (name === "network")
					return "formats" in old
						? row.network
							? "a part of the network"
							: "no longer a part of the network"
						: row.network
							? "also on placements that join the network"
							: "no longer on placements that join the network";
				if (name === "whole") return row.whole ? "the whole page, with no other sponsor beside it" : "no longer the whole page";
				if (name === "prepaid") return row.prepaid ? "goes live once it is paid" : "no longer goes live by being paid";
				if (name === "deposit") return row.deposit ? "its first part is enough to go live" : "goes live only once all of it is paid";
				if (name === "parts") return row.parts ? "the parts it is paid in" : "no longer paid in parts";
				if (name === "pays") return row.pays === "" ? "paid for with money" : row.pays === "trade" ? "traded, not paid" : "given free, not paid";
				if (name === "political") return row.political ? "a political ad" : "no longer a political ad";
				if (name === "notice") return "the notice of its political ad";
				if (name === "shares") return `the part sold and served ${row.shares ? "shown to" : "hidden from"} its sponsor`;
				if (name === "tags") return `UTM tags on its link ${row.tags ? "turned on" : "turned off"}`;
				if (name === "enabled") return row.enabled ? "turned on" : "turned off";
				return `${LABELS[name] ?? name} from ${said(from[name])} to ${said(to[name])}`;
			})
			.join(", ")
	);
}

const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** What changed in a record, as save() writes it in the log. For the few places that write a flight or an order themselves (amend.ts). */
export const sayChange = (old: object, row: object): string => sentence(difference(old as Row, row as Row));

/** A new record as it would be stored, by the same rules as one that is saved. Nothing is written. */
export const clean = (table: Table, values: Values, all: Records): Row => CLEAN[table](values, all, undefined);

/** What moves what a line earned, or the day it is earned on. */
const EARNING = ["price", "pays", "starts", "ends", "day", "order_id"];

/**
 * Lines in the log of the orders whose priced lines a save changed. What an
 * order earned is worked out again from its own log (earned.ts). They go right
 * after the line about the record itself, and nowhere when nothing was saved.
 */
function movedPrices(db: D1Database, table: Table, id: number | null, old: Row | undefined, row: Row, actor: Actor, now: number): D1PreparedStatement[] {
	const moved = EARNING.some((name) => name in row && row[name] !== old?.[name]);
	const said = `Line prices changed with ${id === null ? `a new ${ONE[table]}` : `${ONE[table]} #${id}`}`;
	const log = (order: string, ...values: number[]) =>
		db
			.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?1, ?2, ?3, 'order', ${order}`)
			.bind(now, actor.name, actor.via, said, PRICES_MOVED, ...values);
	if (!moved) return [];
	if (table !== "flights" && table !== "mentions") return [];
	const price = "price" in row ? row.price : (old?.price ?? null);
	// One that is traded now and wasn't is no longer shared, also where no line has a price.
	const swapped = "pays" in row && row.pays !== (old?.pays ?? "");
	const orders = new Set([
		...(price !== null || swapped ? [Number(row.order_id)] : []),
		...(old && (old.price !== null || swapped) ? [Number(old.order_id)] : []),
	]);
	return [...orders].map((order) => log("?6, ?4, ?5 WHERE changes() > 0", order));
}

/** One record of several that are saved together. */
export interface Step {
	table: Table;
	/** None for a new one, which gets the ID in `as` (nextId()), so that the others can name it. */
	id: number | null;
	as?: number;
	values: Values;
	seen?: number;
}

/**
 * A save as the statements of a batch, or none where nothing changes. The
 * first one writes the record, and changes nothing where someone else changed
 * it since.
 */
async function saving(
	db: D1Database,
	{ table, id, as, values, seen = Infinity }: Step,
	all: Records,
	actor: Actor,
	now: number,
): Promise<D1PreparedStatement[]> {
	const old = id === null ? undefined : (all[table] as { id: number; archived?: number }[]).find((one) => one.id === id);
	if (id !== null && (!old || (table === "sites" && all.emails.some((one) => one.id === id)))) throw new Problem(`That ${ONE[table]} is gone.`);
	if (old?.archived) throw new Problem(`This ${ONE[table]} is archived. Bring it back first.`);
	const row = (CLEAN[table] as (values: Values, all: Records, old: unknown) => Row)(
		old ? { ...typed(table, old as Records[Table][number]), ...values } : values,
		all,
		old,
	);
	if (id === null && actor.sites && isMadeFor(table)) row.made_for = actor.sites[0];
	if (actor.sites && (table === "packages" || table === "orders") && row.network && !(old as { network?: unknown } | undefined)?.network)
		throw new Problem(ALL_SITES);
	if (id === null && table === "prospects") row.at = now;
	if (rowsOf(table) === "sites")
		row.pages = JSON.stringify(dated(JSON.parse(String(row.pages)), (old as unknown as Site | undefined)?.pages ?? [], dayIn(now, String(row.time_zone))));
	if (rowsOf(table) === "sites" && row.address) {
		// At a site's own address there is no admin, so the one people sign in at can't be one.
		const { results } = await db.prepare("SELECT value FROM meta WHERE key IN ('main', 'server')").all<{ value: string }>();
		if (results.some((one) => new URL(one.value).host === row.address))
			throw new Problem(`${row.address} is this server’s main address, where its admin is. Leave the field empty to use that, or give the site another one.`);
	}
	const columns = Object.keys(row);

	const before =
		old &&
		("domains" in old
			? {
					...old,
					domains: JSON.stringify(old.domains),
					pages: JSON.stringify((old as unknown as Site).pages),
					enabled: Number((old as unknown as Site).enabled),
					selling: Number((old as unknown as Site).selling),
					listing: Number((old as unknown as Site).listing),
					why: Number((old as unknown as Site).why),
					timing: Number((old as unknown as Site).timing),
					stops: Number((old as unknown as Site).stops),
					holds: (old as unknown as Site).unasked ? 2 : Number((old as unknown as Site).holds),
					waits: Number((old as unknown as Site).waits),
					tries: Number((old as unknown as Site).tries),
					styled: Number((old as unknown as Site).styled),
				}
			: old);
	// The price of a line is in the currency of its order.
	const currency = "order_id" in row ? (all.orders.find((one) => one.id === row.order_id)?.currency ?? "") : undefined;
	const said = before
		? sentence(difference({ ...before, ...(currency && { currency }) } as unknown as Row, { ...row, ...(currency && { currency }) }))
		: "Added";
	if (said === "") return [];
	const [was, name] = [String((old as { name?: string } | undefined)?.name ?? ""), String(row.name ?? "")];
	const forgotten = table === "sponsors" && id !== null && was !== name && (await isForgotten(db, id));
	const moved = before ? movedIn(ONE[table], before, row) : "";
	const what = forgotten ? said.replace(`ame from “${was}” to “${name}”`, "ame changed") : said;

	const made = { ...(as !== undefined && { id: as }), ...row };
	if (id === null && as !== undefined) (all[table] as unknown[]).push(made);
	return [
		// Checked as it is written, so two saves at the same moment can't both count as the latest.
		id === null
			? db
					.prepare(
						`INSERT INTO ${rowsOf(table)} (${Object.keys(made).join(", ")}) VALUES (${Object.keys(made)
							.map(() => "?")
							.join(", ")})`,
					)
					.bind(...Object.values(made))
			: db
					.prepare(
						`UPDATE ${rowsOf(table)} SET ${columns.map((one) => `${one} = ?`).join(", ")} WHERE id = ? AND NOT EXISTS (SELECT 1 FROM changes WHERE record = ? AND record_id = ? AND id > ?)`,
					)
					.bind(...Object.values(row), id, ONE[table], id, Math.min(seen, all.version)),
		db
			.prepare(
				`INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, ?, ${id === null ? "last_insert_rowid()" : "?"}, ?, ? WHERE changes() > 0`,
			)
			.bind(...[now, actor.name, actor.via, ONE[table], ...(id === null ? [] : [id]), what, moved]),
		...(table === "creatives" && before ? keepWords(db, before as unknown as Creative, row, now) : []),
		...(forgotten ? renaming(db, id, was, name) : []),
		...movedPrices(db, table, id, before as unknown as Row | undefined, row, actor, now),
		// What is sold with a website has its day and its language.
		...(table === "sites" && id !== null && (row.time_zone !== before?.["time_zone" as never] || row.language !== before?.["language" as never])
			? [db.prepare("UPDATE sites SET (time_zone, language) = (SELECT s.time_zone, s.language FROM sites s WHERE s.id = ?1) WHERE sold_with = ?1").bind(id)]
			: []),
	];
}

/** Why a record can't be stored beside the others, in words. */
function clashed(error: unknown, table: Table): unknown {
	if (String(error).includes(`UNIQUE constraint failed: ${rowsOf(table)}.id`))
		return new Outdated("Something else was saved at the same moment, so nothing was saved. Try again.");
	if (String(error).includes("UNIQUE"))
		return new Problem(
			table === "sponsors"
				? "Another sponsor already has that name."
				: table === "codes"
					? "Another code of this site is the same word."
					: table === "mentions"
						? "Another link already ends like that. Choose another word."
						: `Another ${ONE[table]} already has that key.`,
		);
	return error;
}

/**
 * Save a new record, or changes to one there is: what isn't sent stays.
 * Returns its ID.
 *
 * A form sends every field, as it was when the form was opened. So a save is
 * refused when the record was changed after that: an order paused since would
 * otherwise run again.
 *
 * @param seen The newest change there was when the form was drawn. Without it, when this save began.
 */
export async function save(db: D1Database, table: Table, id: number | null, values: Values, actor: Actor, now: number, seen = Infinity): Promise<number> {
	const all = await load(db, { now, sites: actor.sites, ids: naming(values), ...(id !== null && { whole: { [table]: [id] } }) });
	const statements = await saving(db, { table, id, values, seen }, all, actor, now);
	if (statements.length === 0) return id as number;
	try {
		const [result] = await db.batch(statements);
		if (result.meta.changes === 0)
			throw new Outdated(`This ${ONE[table]} was changed since you opened it, so nothing was saved. This is how it is now. Make your change again.`);
		return id ?? result.meta.last_row_id;
	} catch (error) {
		throw clashed(error, table);
	}
}

/** The ID the next new record gets. Two at the same moment can read the same one: then only one of them is saved. */
export const nextId = async (db: D1Database, table: Table): Promise<number> =>
	((await db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").bind(rowsOf(table)).first<{ seq: number }>())?.seq ?? 0) + 1;

/** Right behind a statement of a batch: when that one changed nothing, this one fails, and nothing of the batch is written. */
export const must = (db: D1Database): D1PreparedStatement => db.prepare("SELECT json(CASE WHEN changes() > 0 THEN '1' ELSE 'nothing changed' END)");

/** A batch with must() in it. When something else came first, it says so in `gone`, and nothing was written. */
export async function allOrNothing(db: D1Database, statements: D1PreparedStatement[], gone: string): Promise<D1Result[]> {
	try {
		return await db.batch(statements);
	} catch (error) {
		throw String(error).includes("malformed JSON") ? new Outdated(gone) : error;
	}
}

/**
 * Save several records together: all of them or none, whatever fails.
 *
 * @param all What was read before. The values are checked against it, and it holds the new ones afterwards.
 * @param around What else belongs to it, written before and after the records.
 */
export async function saveAll(
	db: D1Database,
	steps: Step[],
	all: Records,
	actor: Actor,
	now: number,
	gone: string,
	around: { first?: D1PreparedStatement[]; last?: D1PreparedStatement[] } = {},
): Promise<void> {
	const saved: D1PreparedStatement[] = [];
	for (const step of steps) {
		const [own, ...rest] = await saving(db, step, all, actor, now);
		if (own) saved.push(own, must(db), ...rest);
	}
	const statements = [...(around.first ?? []), ...saved, ...(around.last ?? [])];
	if (statements.length === 0) return;
	try {
		await allOrNothing(db, statements, gone);
	} catch (error) {
		const its = steps.find(({ table }) => String(error).includes(`${rowsOf(table)}.`)) ?? steps[0];
		throw its ? clashed(error, its.table) : error;
	}
}

/** What some new values change in a record that is there: the columns, and the words for the log. Null when they change nothing. */
export function changed(table: Table, old: Records[Table][number], values: Values, all: Records): { set: Row; what: string } | null {
	const row = (CLEAN[table] as (values: Values, all: Records, old: unknown) => Row)({ ...typed(table, old), ...values }, all, old);
	const before = old as unknown as Row;
	const set = Object.fromEntries(Object.entries(row).filter(([name, value]) => value !== before[name]));
	const what = sentence(difference(before, set));
	return what === "" ? null : { set, what };
}

/** What a save would change, in words, or a refusal for the reason it would be refused. Nothing is written. */
export async function wouldSave(db: D1Database, table: Table, id: number | null, values: Values, actor: Actor, now: number, seen?: number): Promise<string> {
	const all = await load(db, { now, sites: actor.sites, ids: naming(values), whole: id === null ? undefined : { [table]: [id] } });
	const [own] = await saving(db, { table, id, values, seen }, all, actor, now);
	if (!own) return "Nothing: it is already so.";
	const old = (all[table] as { id: number }[]).find((one) => one.id === id) as Records[Table][number] | undefined;
	return (old && changed(table, old, values, all)?.what) || "A new record.";
}

/** Whether something uses a record, or it was counted, so that it can't be deleted. */
export async function isUsed(db: D1Database, table: Table, id: number): Promise<boolean> {
	await ready(db);
	return (
		(await db
			.prepare(`SELECT 1 WHERE ${usedAs(table)}`)
			.bind(id)
			.first()) !== null
	);
}

/** Keep what an ad said until now, for reports of the days before (report.ts). It follows the change log's row, and is kept only with it. */
function keepWords(db: D1Database, old: Creative, row: Row, now: number): D1PreparedStatement[] {
	// Its name in the operator's lists is no part of what readers saw.
	const { name: _, sponsor_id: __, tags: ___, companies: ____, needs: _____, labels: ______, facts: _______, ...seen } = row;
	const names = Object.keys(seen) as (keyof Ad)[];
	if (names.every((name) => old[name] === row[name])) return [];
	const ad = JSON.stringify(Object.fromEntries(names.map((name) => [name, old[name]])));
	return [db.prepare("INSERT INTO creative_words (creative_id, ended, ad) SELECT ?, ?, ? WHERE changes() > 0 ON CONFLICT DO NOTHING").bind(old.id, now, ad)];
}

/** What keeps a record from being deleted: anything that uses it, and any count. Each is asked by itself, because D1 joins five queries at most. */
const USED_SITE = [
	"placements WHERE site_id = ?1",
	"traffic_rules WHERE site_id = ?1",
	"totals WHERE site_id = ?1",
	"sponsor_requests WHERE site_id = ?1",
	"codes WHERE site_id = ?1",
	"waitlist WHERE site_id = ?1",
	"proposals WHERE site_id = ?1",
	"prospects WHERE site_id = ?1",
	"mentions WHERE site_id = ?1",
	"packages WHERE site_id = ?1",
	"invoices WHERE site_id = ?1",
];
const USED: Record<Table, string[]> = {
	sites: [...USED_SITE, "sites with_it WHERE with_it.sold_with = ?1"],
	emails: USED_SITE,
	placements: [
		"flights WHERE placement_id = ?1",
		"totals WHERE placement_id = ?1",
		"packages WHERE network = '' AND ',' || placements || ',' LIKE '%,' || CAST(?1 AS INTEGER) || ',%'",
		"shares WHERE record = 'placement' AND record_id = ?1",
	],
	// A request keeps what its package was.
	packages: [
		"codes WHERE ',' || packages || ',' LIKE '%,' || CAST(?1 AS INTEGER) || ',%'",
		"waitlist WHERE package_id = ?1",
		"proposals WHERE package_id = ?1 AND package_id <> 0",
		"prospects WHERE package_id = ?1 AND package_id <> 0",
		"shares WHERE record = 'package' AND record_id = ?1",
	],
	codes: ["sponsor_requests WHERE code_id = ?1"],
	prospects: [],
	sponsors: ["orders WHERE sponsor_id = ?1", "creatives WHERE sponsor_id = ?1", "credits WHERE sponsor_id = ?1", "invoices WHERE sponsor_id = ?1"],
	creatives: [`flights WHERE ${HOLDS("?1")}`, "totals WHERE creative_id = ?1", "ad_totals WHERE creative_id = ?1", "mentions WHERE creative_id = ?1"],
	orders: [
		"flights WHERE order_id = ?1",
		"mentions WHERE order_id = ?1",
		"payments WHERE order_id = ?1",
		"checkouts WHERE order_id = ?1 AND status IN ('open', 'sent')",
		"agreements WHERE order_id = ?1",
		"credits WHERE order_id = ?1",
		"invoices WHERE order_id = ?1",
	],
	flights: ["totals WHERE flight_id = ?1"],
	mentions: ["link_totals WHERE mention_id = ?1", "link_visits WHERE mention_id = ?1"],
};

/** In SQL: whether a record of a table, in a statement about that table, is used or was counted. */
export const inUse = (table: Table): string => usedAs(table).replaceAll("?1", `${rowsOf(table)}.id`);
/** The same for the record with the ID ?1. */
const usedAs = (table: Table): string => `(${["1 = 0", ...USED[table].map((one) => `EXISTS (SELECT 1 FROM ${one})`)].join(" OR ")})`;

/** Delete a record nothing uses and nothing was counted for. Its change log stays. */
export async function remove(db: D1Database, table: Table, id: number, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const { statements, own } = removing(db, table, id, actor, now);
	const results = await db.batch(statements);
	if (results[own].meta.changes === 0) {
		throw new Problem(
			table === "flights" ? "This flight has counts, so it can’t be deleted. Turn it off instead." : `This ${ONE[table]} is in use, so it can’t be deleted.`,
		);
	}
}

/** The statements of that, for a batch, and which of them deletes the record itself. */
export function removing(db: D1Database, table: Table, id: number, actor: Actor, now: number): { statements: D1PreparedStatement[]; own: number } {
	const priced = table === "flights" || table === "mentions";
	const statements = [
		// Its order earned something else without it, which is worked out from its log (earned.ts).
		...(priced
			? [
					db
						.prepare(
							`INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?2, ?3, ?4, 'order', order_id, ?5, ?6 FROM ${table} WHERE id = ?1 AND price IS NOT NULL AND NOT ${usedAs(table)}`,
						)
						.bind(id, now, actor.name, actor.via, `Line prices changed: ${ONE[table]} #${id} is gone`, PRICES_MOVED),
				]
			: []),
		db
			.prepare(
				`DELETE FROM ${rowsOf(table)} WHERE id = ?1${table === "emails" ? " AND channel = 'email'" : table === "sites" ? " AND channel = 'web'" : ""} AND NOT ${usedAs(table)}`,
			)
			.bind(id),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, ?, ?, 'Deleted' WHERE changes() > 0")
			.bind(now, actor.name, actor.via, ONE[table], id),
		db.prepare(`DELETE FROM notes WHERE record = ?2 AND record_id = ?1 AND NOT EXISTS (SELECT 1 FROM ${rowsOf(table)} WHERE id = ?1)`).bind(id, ONE[table]),
		...(table === "orders" ? [db.prepare("DELETE FROM checkouts WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)").bind(id)] : []),
		...(table === "orders"
			? ["sales", "tellers", "told_sales", "order_figures", "showcases"].map((its) =>
					db.prepare(`DELETE FROM ${its} WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)`).bind(id),
				)
			: []),
		...(table === "orders" ? [db.prepare("DELETE FROM letters WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)").bind(id)] : []),
		...(table === "orders" ? [db.prepare("DELETE FROM order_changes WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)").bind(id)] : []),
		...(table === "orders" ? [db.prepare("DELETE FROM agreement_asks WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)").bind(id)] : []),
		...(table === "orders" ? [db.prepare("DELETE FROM proposals WHERE order_id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE id = ?1)").bind(id)] : []),
		...(table === "sponsors"
			? [db.prepare("DELETE FROM sponsor_pictures WHERE sponsor_id = ?1 AND NOT EXISTS (SELECT 1 FROM sponsors WHERE id = ?1)").bind(id)]
			: []),
		...(table === "sponsors"
			? [db.prepare("DELETE FROM account_sponsors WHERE sponsor_id = ?1 AND NOT EXISTS (SELECT 1 FROM sponsors WHERE id = ?1)").bind(id)]
			: []),
		...(rowsOf(table) === "sites"
			? [db.prepare("DELETE FROM page_visits WHERE site_id = ?1 AND NOT EXISTS (SELECT 1 FROM sites WHERE id = ?1)").bind(id)]
			: []),
		...(table === "orders" || table === "creatives"
			? ["ad_answers", "ad_notes"].map((its) =>
					db.prepare(`DELETE FROM ${its} WHERE ${ONE[table]}_id = ?1 AND NOT EXISTS (SELECT 1 FROM ${table} WHERE id = ?1)`).bind(id),
				)
			: []),
	];
	return { statements, own: Number(priced) };
}

/** What a sponsor asked for: the requests that were booked for them, and any others from the same people. */
export async function requestsOf(db: D1Database, { id, contact }: Sponsor): Promise<SponsorRequest[]> {
	await ready(db);
	const emails = JSON.stringify(contactsOf(contact.toLowerCase()).map((one) => one.email));
	const { results } = await db
		.prepare(
			`SELECT * FROM sponsor_requests WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1) OR (email <> '' AND (
				lower(email) IN (SELECT value FROM json_each(?2)) OR
				lower(email) IN (SELECT lower(email) FROM sponsor_requests WHERE email <> '' AND order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1))
			)) ORDER BY id DESC`,
		)
		.bind(id, emails)
		.all<SponsorRequest>();
	return results;
}

/** How the change log says it. */
const FORGOTTEN = "Personal details removed";

/**
 * Remove what is personal about a sponsor: how to reach them and the notes, here,
 * in their requests and in the change log. Their orders, ads and totals stay.
 */
export async function forget(db: D1Database, id: number, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const sponsor = await db.prepare("SELECT * FROM sponsors WHERE id = ?").bind(id).first<Sponsor>();
	if (!sponsor) throw new Problem("That sponsor is gone.");
	// Theirs are the ones that were booked, and any others from the same address. An agency's can be booked for another sponsor, who keeps it.
	const { results: theirs } = await db
		.prepare(
			"SELECT id FROM sponsor_requests WHERE id IN (SELECT value FROM json_each(?1)) AND NOT EXISTS (SELECT 1 FROM orders WHERE id = sponsor_requests.order_id AND sponsor_id <> ?2)",
		)
		.bind(JSON.stringify((await requestsOf(db, sponsor)).map((one) => one.id)), id)
		.all<{ id: number }>();
	const ids = JSON.stringify(theirs.map((one) => one.id));
	const emails = JSON.stringify(contactsOf(sponsor.contact.toLowerCase()).map((one) => one.email));
	// A name they had before can be a person's too.
	const { results: renamed } = await db
		.prepare("SELECT what FROM changes WHERE record = 'sponsor' AND record_id = ? AND what LIKE '%name from “%'")
		.bind(id)
		.all<{ what: string }>();
	const names = JSON.stringify(
		[sponsor.name, ...renamed.flatMap(({ what }) => /name from “(.*?)” to “/i.exec(what)?.[1] ?? [])].map((one) => one.trim().toLowerCase()),
	);
	await db.batch([
		// Before the requests lose the addresses it is compared with.
		db
			.prepare(
				`DELETE FROM waitlist WHERE lower(email) IN (SELECT value FROM json_each(?1) WHERE value <> '')
				OR lower(email) IN (SELECT lower(email) FROM sponsor_requests WHERE email <> '' AND id IN (SELECT value FROM json_each(?2)))`,
			)
			.bind(emails, ids),
		// The same person, noted again as somebody to pitch.
		db
			.prepare(
				`DELETE FROM prospects WHERE lower(trim(name)) IN (SELECT value FROM json_each(?2)) OR EXISTS (SELECT 1 FROM json_each(?1) WHERE value <> '' AND instr(lower(contact), value) > 0)`,
			)
			.bind(emails, names),
		db
			.prepare(
				`UPDATE sponsor_requests SET email = '', note = '', brief = '', reply = '', original = '', email_ad = CASE email_ad WHEN '' THEN '' ELSE json_set(email_ad, '$.original', '') END, agreed = CASE agreed WHEN '' THEN '' ELSE json_set(json_remove(agreed, '$.brief'), '$.email', '', '$.note', '') END
				WHERE id IN (SELECT value FROM json_each(?))`,
			)
			.bind(ids),
		// Whoever signed in for them no longer does. An account that was for nobody else goes, and signin.ts lets nobody in without one.
		db
			.prepare(
				"DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_sponsors WHERE sponsor_id = ?1) AND id NOT IN (SELECT account_id FROM account_sponsors WHERE sponsor_id <> ?1)",
			)
			.bind(id),
		db.prepare("DELETE FROM account_sponsors WHERE sponsor_id = ?").bind(id),
		...["account_passkeys", "account_sessions", "account_invites"].map((name) =>
			db.prepare(`DELETE FROM ${name} WHERE account_id NOT IN (SELECT id FROM accounts)`),
		),
		// A picture can show a person. Those in ads stay with the ads.
		db.prepare("DELETE FROM sponsor_pictures WHERE sponsor_id = ?").bind(id),
		// Of a change they asked for, what it was and what it cost stays with the order.
		db.prepare("UPDATE order_changes SET reply = '', img = '' WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?)").bind(id),
		db.prepare("UPDATE ad_answers SET note = '', reply = '' WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?)").bind(id),
		db
			.prepare(
				"DELETE FROM ad_notes WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1) OR creative_id IN (SELECT id FROM creatives WHERE sponsor_id = ?1)",
			)
			.bind(id),
		db
			.prepare(
				`UPDATE letters SET address = '', subject = '', text = '', returned = '', error = '', status = CASE status WHEN 'sent' THEN status ELSE 'skipped' END
				WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1) OR (request_id <> 0 AND request_id IN (SELECT value FROM json_each(?2)))`,
			)
			.bind(id, ids),
		// One made from a package is known only by the name in it.
		db
			.prepare(
				"DELETE FROM proposals WHERE (order_id <> 0 AND order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)) OR lower(trim(sponsor)) IN (SELECT value FROM json_each(?2))",
			)
			.bind(id, names),
		// The public page of their results, with the name that agreed to it.
		db.prepare("DELETE FROM showcases WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?)").bind(id),
		// What was accepted, for how much and when stays. Who typed their name, and how their business was named, doesn't.
		db
			.prepare(
				"UPDATE agreements SET name = '', words = json_set(words, '$.sponsor', ?2), cleared = 1 WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)",
			)
			.bind(id, sponsor.name),
		// An invoice keeps its number, its amounts and the sponsor's name, and loses the address and what was written to them.
		db.prepare("UPDATE invoices SET words = json_set(words, '$.to', ?2, '$.note', '') WHERE sponsor_id = ?1").bind(id, sponsor.name),
		db.prepare("UPDATE agreement_asks SET sponsor = ?2 WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)").bind(id, sponsor.name),
		// What the people here wrote to each other about them.
		db
			.prepare(
				`DELETE FROM notes WHERE (record = 'sponsor' AND record_id = ?1) OR (record = 'request' AND record_id IN (SELECT value FROM json_each(?2)))
				OR (record = 'order' AND record_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)) OR (record = 'creative' AND record_id IN (SELECT id FROM creatives WHERE sponsor_id = ?1))
				OR (record = 'flight' AND record_id IN (SELECT id FROM flights WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)))
				OR (record = 'mention' AND record_id IN (SELECT id FROM mentions WHERE order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)))
				OR (record = 'prospect' AND record_id NOT IN (SELECT id FROM prospects))`,
			)
			.bind(id, ids),
		// There is nobody left to write to.
		db.prepare("UPDATE orders SET reports = '', notice = '' WHERE sponsor_id = ?").bind(id),
		// The log says what each field was before.
		db
			.prepare("UPDATE changes SET what = 'Changed' WHERE record = 'sponsor' AND record_id = ? AND (what LIKE '%contact from%' OR what LIKE '%name from “%')")
			.bind(id),
		forgetNamed(db, id),
		// A sponsor can be a person, and their name is then no longer said to readers.
		db.prepare("UPDATE sponsors SET contact = '', billing = '', notes = '', facts = '', listed = 0 WHERE id = ?").bind(id),
		...["orders", "creatives"].map((one) => db.prepare(`UPDATE ${one} SET facts = '' WHERE sponsor_id = ?`).bind(id)),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'sponsor', ?, ?)")
			.bind(now, actor.name, actor.via, id, FORGOTTEN),
	]);
}

/** What a request can bring to a booking besides its ad: a post or an episode, and what each part costs. */
export interface Extra {
	/** The site it was asked for on. Its placements come first, so the booking is kept with it. */
	site?: number;
	/** Whether it is for the entire network, and goes on websites that are added later too. */
	network?: boolean;
	post?: { kind: string; site: number; name: string; day: string; link: string };
	prices?: { ads: number; post: number; mail?: number } | null;
	/** The banner for its placements in emails, in each size it came in, where its other ad is for the website. */
	mail?: { alt: string; cuts: { img: string; img_width: number; img_height: number }[] };
}

/** What each placement of a booking costs, where its parts have prices: those of a part cost the same. Where emails have none of their own, all of them are one part. */
function partOf(prices: Extra["prices"], placements: Placement[]): (number | null)[] {
	if (!prices) return [];
	const inMail = (one: Placement) => prices.mail !== undefined && isEmail(one.position);
	const [web, mail] = [false, true].map((which) => {
		const its = placements.filter((one) => inMail(one) === which);
		return divide(
			which ? (prices.mail ?? 0) : prices.ads - (prices.mail ?? 0),
			its.map(() => 1),
		);
	});
	return placements.map((one) => (inMail(one) ? mail : web).shift() ?? null);
}

/** Whether a sponsor's personal details were removed, so that the name they had is no longer kept anywhere either. */
const isForgotten = async (db: D1Database, id: number): Promise<boolean> =>
	(await db.prepare("SELECT 1 FROM changes WHERE record = 'sponsor' AND record_id = ? AND what = ? LIMIT 1").bind(id, FORGOTTEN).first()) !== null;

/** Give a sponsor's new name to what kept the old one for good. In the batch that changes it. */
const renaming = (db: D1Database, id: number, from: string, to: string): D1PreparedStatement[] =>
	[
		"UPDATE agreements SET words = json_set(words, '$.sponsor', ?3) WHERE json_extract(words, '$.sponsor') = ?2 AND order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)",
		"UPDATE invoices SET words = json_set(words, '$.to', ?3) WHERE json_extract(words, '$.to') = ?2 AND sponsor_id = ?1",
		"UPDATE agreement_asks SET sponsor = ?3 WHERE sponsor = ?2 AND order_id IN (SELECT id FROM orders WHERE sponsor_id = ?1)",
	].map((sql) => db.prepare(`${sql} AND EXISTS (SELECT 1 FROM sponsors WHERE id = ?1 AND name = ?3)`).bind(id, from, to));

/** The newest order's ID, in the transaction that made it. */
export const ORDER = "(SELECT MAX(id) FROM orders)";

/**
 * Book one message in one or more placements, on any of the sites: a sponsor,
 * its message, an order and one flight for each placement, all or nothing. A request can come
 * with a post or an episode too, which is one mention more. A
 * sponsor with that name is used again, and so is a creative named by its ID.
 *
 * A booking can have a name of its own. Asked for twice, it is made once.
 *
 * @param also What else to change with it. Its new order is ORDER in SQL.
 */
export async function book(
	db: D1Database,
	values: Values,
	actor: Actor,
	now: number,
	status: "authorized" | "draft" = "authorized",
	also: D1PreparedStatement[] = [],
	/** More sizes of its banner. Each becomes an ad of its own, in the flights whose placement takes it. */
	sizes: { img: string; img_width: number; img_height: number }[] = [],
	{ post, prices, mail, site = 0, network = values.network === true }: Extra = {},
): Promise<{ id: number; again: boolean }> {
	const all = await load(db, { now, sites: actor.sites, ids: naming(values) });
	const name = text(values, "booking");
	const find = (booking: string) =>
		db.prepare("SELECT o.id FROM bookings b JOIN orders o ON o.id = b.order_id WHERE b.name = ?").bind(booking).first<{ id: number }>();
	const made = name === "" ? null : await find(name);
	if (made) return { id: made.id, again: true };

	const creative = values.creative_id === undefined ? null : chosen(all.creatives, values, "creative_id", "a creative");
	const mailed = values.email_creative_id === undefined ? null : chosen(all.creatives, values, "email_creative_id", "a creative for its emails");
	if (mailed && mailed.sponsor_id !== creative?.sponsor_id) throw new Problem("Its ad for emails has to be of the same sponsor as its other one.");
	const { turns, more } = creative ? others(values, creative, all) : { turns: 1, more: "" };
	const owner = creative?.sponsor_id ?? (values.sponsor_id === undefined ? undefined : chosen(all.sponsors, values, "sponsor_id", "a sponsor").id);
	const sponsor = owner === undefined ? text(values, "sponsored") : (all.sponsors.find((one) => one.id === owner)?.name ?? "");
	if (sponsor === "") throw new Problem("The booking needs a sponsor.");
	if (owner === undefined && actor.sites) {
		const theirs = await db
			.prepare(`SELECT 1 FROM sponsors WHERE name = ? AND id NOT IN (${within("sponsors", actor.sites)})`)
			.bind(sponsor)
			.first();
		if (theirs) throw new Problem(ELSEWHERE);
	}
	const kind = text(values, "kind");
	if (!Object.hasOwn(KINDS, kind)) throw new Problem("Choose the kind of order.");
	const ids = new Set(Array.isArray(values.placements) && values.network !== true ? values.placements.map(Number) : []);
	const days = term(values);
	const { starts } = days;
	const { ends } = days;
	const placed = text(values, "placed_until") || ends;
	const { amount, currency } = price(values);
	const until = holdEnd(values);
	const [part, sold, count, aimed, tier] = [share(values), voice(values), goal(values), rules(values), kind === "house" ? "house" : "paid"];
	if (network && actor.sites) throw new Problem(ALL_SITES);
	// The whole network is every placement of it that has room for the ad. A request says which those were.
	const room = creative ?? {
		format: text(values, "format") || "text",
		img_width: Number(values.img_width) || 0,
		img_height: Number(values.img_height) || 0,
		size: "",
	};
	if (network && ids.size === 0) for (const one of networkOf(room.format, all.placements, all.sites)) if (roomProblems(room, one).length === 0) ids.add(one.id);
	if (network && ids.size === 0) throw new Problem(`No placement of the network has room for this ${inWords(room.format)}.`);
	const placements = all.placements.filter((one) => ids.has(one.id)).sort((a, b) => Number(homeId(b) === site) - Number(homeId(a) === site));
	if (placements.length < ids.size || (placements.length === 0 && !post)) throw new Problem("Choose at least one placement.");

	const ad = { format: text(values, "format") || "text", img: text(values, "img") };
	if (!Object.hasOwn(FORMATS, ad.format) || (ad.format === "html" && !creative))
		throw new Problem("Choose a text ad, an image ad or a banner. An HTML ad is added under Creatives first.");
	if (ad.img !== "" && !IMAGE_KEY.test(ad.img)) throw new Problem("Choose a picture from the media library.");
	// A post alone has no ad: the operator writes it, and it only leads somewhere.
	const bare = !creative && placements.length === 0;
	const forPlacement = partOf(prices, placements);
	const [title, desc, ctatext, alt] = ["title", "desc", "ctatext", "alt"].map((name) => text(values, name));
	const main = { format: ad.format, title, desc, ctatext, alt, inMail: false };
	/** Every ad it makes: its own in each size, and then the one for its emails. */
	const cuts = [
		...[{ img: ad.img, img_width: Number(values.img_width) || 0, img_height: Number(values.img_height) || 0 }, ...(creative ? [] : sizes)].map((cut) => ({
			...main,
			...cut,
		})),
		...(creative || !mail ? [] : mail.cuts).map((cut) => ({ format: "banner", title: "", desc: "", ctatext: "", alt: mail?.alt ?? "", inMail: true, ...cut })),
	];
	/** In SQL: the ID of one of them. They are made one after the other, so the last one has the highest. */
	const madeAs = (at: number) => `(SELECT MAX(id) - ${cuts.length - 1 - at} FROM creatives)`;
	const adsFor = (placement: Placement) => {
		const taken = new Set<string>();
		const itsOwn = mail !== undefined && !creative && isEmail(placement.position);
		const first = Math.max(
			cuts.findIndex((cut) => cut.inMail === itsOwn),
			0,
		);
		const fits = cuts.flatMap((cut, at) => {
			if (cut.inMail !== itsOwn) return [];
			const size = bannerSize(cut, parts(placement.sizes));
			return size === "" || taken.has(size) ? [] : taken.add(size) && [at];
		});
		// With none that fits, it says so itself (adProblems()).
		return cuts[first].format === "banner" && fits.length > 0 ? fits.slice(0, MOST_ADS) : [first];
	};
	const named = name || crypto.randomUUID();
	const SPONSOR = "(SELECT id FROM sponsors WHERE name = ?)";
	try {
		await db.batch([
			db
				.prepare("INSERT INTO sponsors (name, name_key, website, contact) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING")
				.bind(sponsor, nameKey(sponsor), text(values, "website"), text(values, "contact")),
			// One that was archived is back in business.
			db.prepare("UPDATE sponsors SET archived = 0 WHERE name = ? AND archived = 1").bind(sponsor),
			...(creative || bare
				? []
				: cuts.map((cut) =>
						db
							.prepare(
								`INSERT INTO creatives (sponsor_id, format, sponsored, title, desc, ctatext, url, alt, img, img_width, img_height) VALUES (${SPONSOR}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
							)
							.bind(
								...[sponsor, cut.format, text(values, "sponsored") || sponsor, cut.title, cut.desc, cut.ctatext],
								...[text(values, "url"), cut.alt, cut.img, cut.img_width, cut.img_height],
							),
					)),
			db
				.prepare(
					`INSERT INTO orders (sponsor_id, name, kind, status, starts, ends, amount, currency, held_until, whole, prepaid, renew_days, network, placed) VALUES (${SPONSOR}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					sponsor,
					text(values, "name"),
					kind,
					status,
					starts,
					ends,
					amount,
					currency,
					until,
					values.whole === true ? 1 : 0,
					values.prepaid === true ? 1 : 0,
					renewDays(values),
					network ? 1 : 0,
					network ? placements.map((one) => one.id).join(",") : "",
				),
			...placements.map((placement, at) => {
				const [first, ...rest] = adsFor(placement);
				const its = mailed && isEmail(placement.position) ? mailed : creative;
				const also = rest.length > 0 ? rest.map((at) => `${madeAs(at)} || ':1'`).join(" || ',' || ") : "''";
				return db
					.prepare(
						`INSERT INTO flights (order_id, creative_id, turns, more, placement_id, tier, voice, share, goal, starts, ends, ${AIMS.join(", ")}, price)
						VALUES (${ORDER}, COALESCE(?, ${madeAs(first)}), ?, COALESCE(?, ${also}), ?, ?, ?, ?, ?, ?, ?, ${AIMS.map(() => "?").join(", ")}, ?)`,
					)
					.bind(
						...[
							its?.id ?? null,
							its === creative ? turns : 1,
							its ? (its === creative ? more : "") : null,
							placement.id,
							tier,
							sold,
							part,
							count,
							starts,
							placed,
						],
						// An email has no pages, so an ad that is only for some would never show in one.
						...[...AIMS.map((name) => (name === "pages" && isEmail(placement.position) ? "" : aimed[name])), forPlacement[at] ?? null],
					);
			}),
			...(post
				? [
						db
							.prepare(
								`INSERT INTO mentions (order_id, creative_id, kind, site_id, name, day, link, key, price) VALUES (${ORDER}, ${bare ? "0" : `COALESCE(${creative?.id ?? "NULL"}, ${madeAs(0)})`}, ?, ?, ?, ?, ?, ${NEW_KEY}, ?)`,
							)
							.bind(post.kind, post.site, post.name, post.day, post.link, prices?.post ?? null),
					]
				: []),
			db
				.prepare(`INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'order', ${ORDER}, ?)`)
				.bind(now, actor.name, actor.via, status === "draft" ? "Booked as a draft" : "Booked"),
			// A name whose order was deleted is free again.
			db.prepare("DELETE FROM bookings WHERE name = ? AND order_id NOT IN (SELECT id FROM orders)").bind(named),
			...also,
			// Last, so its ID is this order's. A name already there undoes it all.
			db.prepare(`INSERT INTO bookings (name, order_id) VALUES (?, ${ORDER})`).bind(named),
		]);
	} catch (error) {
		// Two asked at the same moment. The other one made it.
		const theirs = name !== "" && String(error).includes("UNIQUE") ? await find(name) : null;
		if (theirs) return { id: theirs.id, again: true };
		throw error;
	}
	return { id: (await find(named))?.id as number, again: false };
}

/** Take other companies' tags out of what every placement shows when nothing is sold, at once. Their flights stay, and show nothing. */
export async function dropTags(db: D1Database, actor: Actor, now: number): Promise<number> {
	await ready(db);
	const { results } = await db
		.prepare("SELECT id, fill_1, fill_2, fill_3 FROM placements WHERE 'network' IN (fill_1, fill_2, fill_3)")
		.all<Pick<Placement, "id" | "fill_1" | "fill_2" | "fill_3">>();
	if (results.length === 0) return 0;
	await db.batch(
		results.flatMap(({ id, ...old }) => {
			const [fill_1 = "", fill_2 = "", fill_3 = ""] = stepsOf(old).filter((step) => step !== "network");
			return [
				db
					.prepare("UPDATE placements SET fill_1 = ?, fill_2 = ?, fill_3 = ? WHERE id = ? AND 'network' IN (fill_1, fill_2, fill_3)")
					.bind(fill_1, fill_2, fill_3, id),
				db
					.prepare("INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, 'placement', ?, ?, ? WHERE changes() > 0")
					.bind(now, actor.name, actor.via, id, sentence(difference(old, { fill_1, fill_2, fill_3 })), movedIn("placement", old, { fill_1, fill_2, fill_3 })),
			];
		}),
	);
	return results.length;
}

/** Pause an order everywhere it runs, or let it run again. */
export async function setPaused(db: D1Database, order: number, paused: boolean, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const [from, to] = paused ? ["authorized", "paused"] : ["paused", "authorized"];
	const [changed] = await db.batch([
		db.prepare("UPDATE orders SET status = ? WHERE id = ? AND status = ?").bind(to, order, from),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what, moved) SELECT ?, ?, ?, 'order', ?, ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, order, paused ? "Paused" : "Resumed", movedIn("order", { status: from }, { status: to })),
	]);
	if (changed.meta.changes === 0) throw new Problem(paused ? "That order isn’t running." : "That order isn’t paused.");
}

/** What can be archived. */
export type Archivable = "sponsors" | "creatives" | "orders";
export const isArchivable = (table: string): table is Archivable => ["sponsors", "creatives", "orders"].includes(table);
/** In SQL: an order that isn't over on the day ?1. */
const GOES_ON = "status NOT IN ('cancelled', 'completed') AND (ends = '' OR ends >= ?1)";
/** How long an order has to be over for the button that archives them all, in days. */
const LONG_OVER = 365;

/**
 * Put a record away, or bring it back. It leaves the lists and the forms, and
 * stays in the reports, the search of archived ones and wherever else it is
 * named. A sponsor takes its orders and creatives along, both ways.
 */
export async function setArchived(db: D1Database, table: Archivable, id: number, archived: boolean, actor: Actor, now: number): Promise<void> {
	await ready(db);
	// The day before, so that it is over in every time zone.
	const day = addDays(new Date(now * 1000).toISOString().slice(0, 10), -1);
	const busy = {
		sponsors: `SELECT 1 FROM orders WHERE sponsor_id = ?2 AND ${GOES_ON}`,
		orders: `SELECT 1 FROM orders WHERE id = ?2 AND ${GOES_ON}`,
		creatives: `SELECT 1 FROM orders WHERE ${GOES_ON} AND (id IN (SELECT order_id FROM flights WHERE ${HOLDS("?2")}) OR id IN (SELECT order_id FROM mentions WHERE creative_id = ?2))`,
	}[table];
	const on = Number(archived);
	const [first] = await db.batch([
		db.prepare(`UPDATE ${table} SET archived = ?3 WHERE id = ?2 AND archived <> ?3 AND (?3 = 0 OR NOT EXISTS (${busy})) AND ?1 = ?1`).bind(day, id, on),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, ONE[table], id, archived ? "Archived" : "Brought back"),
		...(table === "sponsors"
			? (["orders", "creatives"] as const).map((other) =>
					db
						.prepare(
							`UPDATE ${other} SET archived = ?1 WHERE sponsor_id = ?2 AND archived <> ?1 AND EXISTS (SELECT 1 FROM sponsors WHERE id = ?2 AND archived = ?1)`,
						)
						.bind(on, id),
				)
			: // Its sponsor comes back with it, or it would be under one that no list shows.
				archived
				? []
				: [db.prepare(`UPDATE sponsors SET archived = 0 WHERE archived = 1 AND id = (SELECT sponsor_id FROM ${table} WHERE id = ?)`).bind(id)]),
	]);
	if (first.meta.changes > 0) return;
	const is = await db.prepare(`SELECT archived FROM ${table} WHERE id = ?`).bind(id).first<{ archived: number }>();
	if (!is) throw new Problem(`That ${ONE[table]} is gone.`);
	if (is.archived === on) return;
	throw new Problem(
		table === "orders"
			? "This order isn’t over. Cancel or complete it first, or wait until its last day has passed."
			: `This ${ONE[table]} has an order that isn’t over, so it can’t be archived yet.`,
	);
}

/** Archive every order that was over a year ago with nothing left to pay, and the creatives only those used. Returns how many orders. */
export async function archiveOld(db: D1Database, actor: Actor, now: number): Promise<number> {
	const before = addDays(new Date(now * 1000).toISOString().slice(0, 10), -LONG_OVER);
	await ready(db);
	const { results } = await db
		.prepare(`SELECT id FROM orders o WHERE archived = 0 AND ends <> '' AND ends < ? AND NOT ${OWED}`)
		.bind(before)
		.all<{ id: number }>();
	if (results.length === 0) return 0;
	const ids = JSON.stringify(results.map((one) => one.id));
	const logged = "INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?1, ?2, ?3, ";
	const usedBy = (archived: number) =>
		`SELECT order_id FROM mentions m WHERE m.creative_id = c.id AND order_id IN (SELECT id FROM orders WHERE archived = ${archived})`;
	const showing = (archived: number) => ADS_OF(`f.order_id IN (SELECT id FROM orders WHERE archived = ${archived})`);
	await db.batch([
		db.prepare("UPDATE orders SET archived = 1 WHERE id IN (SELECT value FROM json_each(?))").bind(ids),
		db.prepare(`${logged}'order', value, 'Archived, a year after its last day' FROM json_each(?4)`).bind(now, actor.name, actor.via, ids),
		db.prepare(
			`UPDATE creatives AS c SET archived = 1 WHERE archived = 0 AND id NOT IN (${showing(0)}) AND NOT EXISTS (${usedBy(0)}) AND (id IN (${showing(1)}) OR EXISTS (${usedBy(1)}))`,
		),
	]);
	return results.length;
}

/** Give a creative a preview link until some time, in place of any it had, or take it away with 0. */
export async function setPreview(db: D1Database, creative: number, ends: number, actor: Actor, now: number, page = ""): Promise<void> {
	await ready(db);
	const [changed] = await db.batch([
		db.prepare("UPDATE creatives SET preview_ends = ?1, preview_page = ?3 WHERE id = ?2 AND preview_ends <> ?1").bind(ends, creative, page.split("#")[0]),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?, ?, ?, 'creative', ?, ? WHERE changes() > 0")
			.bind(now, actor.name, actor.via, creative, ends === 0 ? "Preview link turned off" : "Preview link made"),
	]);
	if (changed.meta.changes === 0) throw new Problem("Nothing changed: that creative is gone, or its link is already so.");
}

export interface Standing {
	state: string;
	problems: string[];
	/** Whether those problems keep out only some of its ads, while the others show. */
	some: boolean;
	/** What to know about its ads that keeps none of them out, such as a picture that is gone. */
	notes: string[];
	/** The last day it can run, or empty. */
	ends: string;
	/** Whether its goal, or today's part of it, has been served. */
	spent: Spent;
}

/** The states of a flight that is on, also when it doesn't show at this moment. */
export const RUNNING = ["Live", "Done for today", "Waits for its hours"];

/** What keeps one ad out of a placement. */
const adProblems = (creative: Creative, placement: Placement): string[] => [...creativeProblems(creative), ...roomProblems(creative, placement)];

/** Why a placement has no room for a kind of ad, or for one of its size. */
export function roomProblems(creative: Pick<Creative, "format" | "img_width" | "img_height" | "size">, placement: Placement): string[] {
	const problems: string[] = [];
	if (!parts(placement.formats).includes(creative.format)) problems.push(`Its placement doesn’t take ${inWords(creative.format).replace(/s?$/, "s")}.`);
	else if (creative.format === "banner" && creative.img_width && slotSize(creative, parts(placement.sizes)) === "")
		problems.push(`Its placement has no room for a ${creative.img_width} by ${creative.img_height} banner.`);
	else if (creative.format === "html" && isSized(creative) && slotSize(creative, parts(placement.sizes)) === "")
		problems.push(`Its placement doesn’t have its size, ${creative.size}.`);
	return problems;
}

/**
 * What a flight is doing today on its site, in a word or two, and what is
 * wrong with it. It follows the same rules as a decision (decide.ts): change
 * both.
 */
export function standing(flight: Flight, all: Records, now: number): Standing {
	const order = all.orders.find((one) => one.id === flight.order_id);
	const ads = adsOf(flight).map((ad) => all.creatives.find((one) => one.id === ad.creative));
	const placement = all.placements.find((one) => one.id === flight.placement_id);
	const site = all.sites.find((one) => one.id === placement?.site_id);
	if (!order || !placement || !site || ads.includes(undefined))
		return { state: "Not running", problems: ["One of its records is missing."], some: false, notes: [], ends: flight.ends, spent: null };

	const today = dayIn(now, site.time_zone);
	const days = shared(flight, order);
	const spent = spentBy(flight, days.ends, today, flight.weekdays);
	const problems: string[] = [];
	if ((ads as Creative[]).some((one) => one.sponsor_id !== order.sponsor_id)) problems.push("Its order and its creative belong to different sponsors.");
	if (!kindFits(flight.tier, order.kind)) problems.push(`A ${TIER_NAMES[flight.tier]} flight can’t run under a ${KINDS[order.kind]} order.`);
	problems.push(...noticeProblems(order));
	if (takesHouseOnly(placement.position) && flight.tier !== "house") problems.push(HOUSE_ONLY);
	if (isEmail(placement.position)) problems.push(...mailProblems(order.political === 1, flight.tier));
	else if (isFilling(flight.tier) && !stepsOf(placement).includes(flight.tier))
		problems.push(
			`Its placement doesn’t show ${{ house: "house ads", affiliate: "an affiliate’s ad" }[flight.tier] ?? "another company’s tag"} when nothing is sold.`,
		);
	if (days.ends !== "" && days.ends < days.starts) problems.push("Its dates share no day with its order’s.");
	else if (days.ends !== "" && daysOn(flight.weekdays, days.starts, days.ends) === 0) problems.push("None of its days is one of its weekdays.");
	// One ad that can't show leaves its turns to the others. When none can, the flight doesn't run.
	const each = (ads as Creative[]).map((one) => ({
		id: one.id,
		problems: [...adProblems(one, placement), ...overOn(one, today), ...offerProblems(one.url, flight.tier, site), ...deadProblems(one, site)],
	}));
	const some = problems.length === 0 && each.some((one) => one.problems.length > 0) && each.some((one) => one.problems.length === 0);
	const byAd = (its: { id: number; says: string[] }[]) =>
		its.flatMap(({ id, says }) => (says.length > 0 && its.length > 1 ? [`Ad #${id}: ${says.join(" ")}`] : says));
	problems.push(...byAd(each.map((one) => ({ id: one.id, says: one.problems }))));
	const notes = byAd((ads as Creative[]).map((one) => ({ id: one.id, says: notesOn(one, site) })));

	let state = "Live";
	if (order.status !== "authorized") state = order.status === "paused" ? "Paused" : `Order ${STATUSES[order.status]?.toLowerCase()}`;
	else if (!flight.enabled) state = "Off";
	else if (days.ends !== "" && days.ends < today && days.ends >= days.starts) state = "Ended";
	else if (problems.length > 0 && !some) state = "Not running";
	else if (!site.enabled) state = "Site off";
	else if (!placement.enabled) state = "Placement off";
	else if (days.starts > today) state = "Scheduled";
	else if (spent === "goal") state = "Goal reached";
	else if (!opens(flight, weekHourIn(now, site.time_zone))) state = "Waits for its hours";
	else if (spent) state = "Done for today";
	return { state, problems, some, notes, ends: days.ends, spent };
}

/** Whether someone has to look at a flight: it should run and doesn't, or it runs with something wrong, such as one of its ads. */
export const needsAttention = ({ state, problems, notes }: Pick<Standing, "state" | "problems" | "notes">): boolean =>
	state === "Not running" || (problems.length + notes.length > 0 && RUNNING.includes(state));

/** Which of the flights that still matter are in each view of their list, by what they do now. */
export function viewsOf(all: Records, now: number): Record<string, number[]> {
	const views: Record<string, number[]> = { attention: [], live: [], coming: [], drafts: [], paused: [], ended: [] };
	for (const flight of all.flights) {
		const { state, problems, notes, ends } = standing(flight, all, now);
		const placement = all.placements.find((one) => one.id === flight.placement_id);
		const today = dayIn(now, all.sites.find((one) => one.id === placement?.site_id)?.time_zone ?? "UTC");
		if (ends !== "" && ends < today) continue;
		if (needsAttention({ state, problems, notes })) views.attention.push(flight.id);
		if (RUNNING.includes(state)) views.live.push(flight.id);
		else if (state === "Scheduled") views.coming.push(flight.id);
		else if (state === "Goal reached") views.ended.push(flight.id);
		else if (state === "Order draft") views.drafts.push(flight.id);
		else if (["Paused", "Off", "Site off", "Placement off"].includes(state)) views.paused.push(flight.id);
	}
	return views;
}
