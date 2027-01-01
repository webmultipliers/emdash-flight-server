/**
 * The server explaining itself to whoever is signed in: a guide written from
 * its own records, a section for each sponsor, and the documentation it came
 * with, with this server's addresses in the examples.
 *
 * It only reads. Everything is changed in the admin, which each part links to.
 * What someone with a job sees here is what staff.ts lets them see there.
 */

import { homeOf, websOf, sellers } from "./sites.ts";
import { scriptTag, slotTag } from "./snippet.ts";
import { adsOf as turnsOf } from "./ads.ts";
import { isFilling, stepsOf, THANKS, voiceOf } from "./engine.ts";
import { saySteps } from "./fills.ts";
import { deals } from "./deals.ts";
import { inWords, saying } from "./creative.ts";
import { formatOf } from "./formats.ts";
import { linkAddress, linksOf } from "./links.ts";
import { load } from "./load.ts";
import { KINDS, owing, priceIn, STATUSES } from "./orders.ts";
import { parts } from "./pages.ts";
import type { View } from "./places.ts";
import { type ChannelKey, channelOf, channels } from "./channels.ts";
import { leftOut, MAIL_NOTE, NOTE } from "./report.ts";
import { soldOn } from "./reach.ts";
import { packageProblems } from "./requests.ts";
import { sells, total, where } from "./screens/shared.ts";
import type { Site } from "./sites.ts";
import { adsOf, asking } from "./sponsor.ts";
import { esc, page } from "./shell.ts";
import { JOBS, type Person, reaches } from "./staff.ts";
import {
	contactsOf,
	lately,
	LATELY,
	type Lately,
	needsAttention,
	type Order,
	placeOf,
	type Placement,
	type Records,
	RUNNING,
	type Sponsor,
	type Standing,
	standing,
	type Flight,
	homeFor,
} from "./store.ts";
import { dayIn, span, written } from "./time.ts";
import { todayIn } from "./today.ts";
import { toOffer } from "./waiting.ts";
import { MODE, newerVersion, UPSTREAM, VERSION } from "./updates.ts";
import { isMarked } from "./positions.ts";

/** One of the documents a server comes with (docs/), as HTML. */
export interface Doc {
	title: string;
	html: string;
	headings: { slug: string; text: string }[];
}
export type Docs = Record<string, Doc>;

export interface Reader {
	db: D1Database;
	person: Person;
	server: string;
	now: number;
	docs: Docs;
	/** Whether this server can send emails. */
	emails: boolean;
}

const ADMIN = "/_emdash/admin";
const said = (many: number): string => many.toLocaleString("en-US");
const count = (many: number, one: string, more = `${one}s`): string => `${many === 1 ? "one" : said(many)} ${many === 1 ? one : more}`;
const list = (some: string[]): string => (some.length < 2 ? (some[0] ?? "") : `${some.slice(0, -1).join(", ")} and ${some.at(-1)}`);
/** A page in the admin, or one record there. */
const to = (view: View, label: string, id?: number): string => `<a href="${ADMIN}/plugins/flight/${view}${id ? `?id=${id}` : ""}">${esc(label)}</a>`;
const open = (view: View, label: string, id?: number): string => `<p class="open">${to(view, label, id)}</p>`;
const code = (text: string): string => `<div class="code"><pre tabindex="0"><code>${esc(text)}</code></pre></div>`;
const grid = (name: string, heads: string[], rows: string[][]): string =>
	`<div class="wide" tabindex="0" role="region" aria-label="${esc(name)}"><table><thead><tr>${heads.map((one) => `<th scope="col">${one}</th>`).join("")}</tr></thead><tbody>${rows
		.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((one) => `<td>${one}</td>`).join("")}</tr>`)
		.join("")}</tbody></table></div>`;

/** The parts of the guide, in order, and what each answers. */
const PARTS: Record<string, [string, string]> = {
	"": ["This server", "What it does now, and what is left to do"],
	websites: ["Your websites", "What is on each page, and the code that puts ads there"],
	ads: ["How an ad is chosen", "Who gets each placement at this moment, and why"],
	sponsors: ["Your sponsors", "What each one has, sees and waits for"],
	selling: ["Selling", "Your packages, your media kit and what happens to a request"],
	counting: ["What is counted", "What the numbers mean, and what is left out"],
	server: ["Running it", "Emails, people, connections, updates and backups"],
};

type Stood = Flight & Standing;
interface Now extends Reader {
	all: Records;
	stood: Stood[];
	did: Map<number, Lately>;
}

/** Answer a page of the guide, or null when there is none at that address. */
export async function handbook(path: string, reader: Reader): Promise<Response | null> {
	const { db, person, now, docs } = reader;
	const [first = "", second, ...more] = path.split("/").filter(Boolean);
	if (more.length > 0) return null;
	if (first === "docs") {
		const doc = second && Object.hasOwn(docs, second) ? docs[second] : undefined;
		return doc ? show(reader, `docs/${second}`, doc.title, await localized(doc.html, reader)) : null;
	}
	if (!Object.hasOwn(PARTS, first) || (second !== undefined && first !== "sponsors")) return null;
	const { sites } = person;
	const id = second === undefined ? undefined : Number(second);
	if (id !== undefined && !(Number.isInteger(id) && id > 0)) return null;
	const all = await load(db, id === undefined ? { now, sites, current: true, refused: true } : { now, sites, whole: { sponsors: [id] } });
	const today = todayIn(all, now);
	const did = await lately(db, today.any);
	for (const each of did.keys()) if (!all.placements.some((one) => one.id === each)) did.delete(each);
	const it: Now = { ...reader, all, did, stood: all.flights.map((one) => ({ ...one, ...standing(one, all, now), starts: one.starts })) };
	if (id !== undefined) {
		const sponsor = all.sponsors.find((one) => one.id === id);
		return sponsor ? show(reader, "sponsors", sponsor.name, await oneSponsor(it, sponsor)) : null;
	}
	const written = { "": home, websites, ads, sponsors, selling, counting, server: running }[first];
	return written ? show(reader, first, PARTS[first][0], await written(it)) : null;
}

/** For someone who can sign in and has no job here yet. */
export const noJob = (): Response =>
	page(
		200,
		"No access yet",
		`<h1>You don’t have a job here yet</h1><p>Ask an administrator of this server to choose what you can do, under Team.</p><p><a href="/media-kit">See the media kit</a></p>`,
	);

function show({ docs }: Reader, at: string, title: string, body: string): Response {
	const link = (path: string, label: string) =>
		`<li><a href="${path === "" ? "/" : `/guide/${path}`}"${path === at ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`;
	const menu = `<ul>${Object.entries(PARTS)
		.map(([path, [label]]) => link(path, label))
		.join("")}</ul><p>Reference</p><ul>${Object.entries(docs)
		.map(([path, doc]) => link(`docs/${path}`, doc.title))
		.join("")}</ul>`;
	return page(200, `${title}: guide to this ad server`, `<h1>${esc(title)}</h1>${body}`, undefined, {
		style: STYLE,
		script: SCRIPT,
		before: `<div class="bar"><a class="name" href="/">Flight</a><a href="/media-kit">Media kit</a><a class="button" href="${ADMIN}">Open the admin</a></div>
			<div class="book"><nav class="side" aria-label="Guide">${menu}</nav><details class="small"><summary>All pages</summary><nav aria-label="Guide">${menu}</nav></details>`,
		after: "</div>",
	});
}

/** What a document says, with this server's own address, site and placement where it has examples. */
async function localized(html: string, { db, person, server, now }: Reader): Promise<string> {
	const { sites, placements } = await load(db, { now, sites: person.sites });
	const site = sites.find((one) => placements.some((each) => each.site_id === one.id)) ?? sites[0];
	const placement = placements.find((one) => one.site_id === site?.id);
	const own = html.replaceAll("https://sponsors.example.com", server);
	if (!site) return own;
	const named = own.replaceAll("example-magazine", site.key);
	// Most documents have no such example.
	if (named === html && !html.includes("article-sidebar")) return html;
	return `<p class="note">The examples have this server’s address and ${esc(site.name)}’s keys in them, so you can copy them as they are.</p>${
		placement ? named.replaceAll("article-sidebar", placement.key) : named
	}`;
}

/** What a placement did lately, in one sentence. */
const didLately = (one: Lately | undefined): string =>
	one
		? `asked for an ad ${said(one.requests)} times in the last ${LATELY} days, served ${said(one.served)}${one.email ? "" : ` and seen ${said(one.seen)}`}`
		: `not asked for an ad in the last ${LATELY} days`;
const asked = (site: Site, { all, did }: Now): number =>
	all.placements.filter((one) => one.site_id === site.id).reduce((so, one) => so + (did.get(one.id)?.requests ?? 0), 0);
const sponsorOf = (flight: Flight, all: Records): Sponsor | undefined =>
	all.sponsors.find((one) => one.id === all.orders.find((order) => order.id === flight.order_id)?.sponsor_id);
const toSponsor = (one: Sponsor): string => `<a href="/guide/sponsors/${one.id}">${esc(one.name)}</a>`;

/** What it does now, in sentences, and what there is to do or turn on. */
async function home(it: Now): Promise<string> {
	const { all, stood, person, db, emails, server } = it;
	const live = stood.filter((one) => RUNNING.includes(one.state));
	const who = [...new Set(live.map((one) => sponsorOf(one, all)).filter((one) => one !== undefined))];
	const wrong = stood.filter(needsAttention);
	const open = deals(all, todayIn(all, it.now)).filter((one) => one.waits);
	const newer = person.job ? undefined : await newerVersion(db);
	const kits = all.sites.filter((one) => one.enabled && one.selling);
	const silent = websOf(all.sites).filter((one) => one.enabled && asked(one, it) === 0);
	const is = `<p class="lead">This is the ad server for ${all.sites.length === 0 ? "no website and no email yet" : esc(list(all.sites.slice(0, 5).map((one) => one.name))) + (all.sites.length > 5 ? ` and ${all.sites.length - 5} more` : "")}. ${
		live.length === 0
			? "No ad is live."
			: `${count(live.length, "flight is", "flights are").replace(/^./, (first) => first.toUpperCase())} live, for ${list(who.slice(0, 5).map(toSponsor))}${who.length > 5 ? ` and ${who.length - 5} more` : ""}.`
	}</p>`;
	/** What is there, and what isn't yet: [done, what, where it is explained or changed]. */
	const state: [boolean, string, string][] = [
		[
			all.sites.length > 0,
			all.sites.length > 0
				? `Websites: ${websOf(all.sites).length}${all.emails.length > 0 ? `, emails: ${all.emails.length}` : ""}, with ${count(all.placements.length, "placement")}`
				: "No website yet",
			to("sites", "Web"),
		],
		...(websOf(all.sites).length > 0
			? ([
					[
						silent.length === 0,
						silent.length === 0
							? "Every website asks for ads"
							: `No ad was asked for in ${LATELY} days on ${esc(list(silent.slice(0, 3).map((one) => one.name)))}`,
						'<a href="/guide/websites">The code to paste</a>',
					],
				] as [boolean, string, string][])
			: []),
		[
			wrong.length === 0,
			wrong.length === 0 ? "No flight has a problem" : `${wrong.length === 1 ? "A flight has" : `${wrong.length} flights have`} a problem`,
			wrong.length === 0 ? '<a href="/guide/ads">How ads are chosen</a>' : to("overview", "See which"),
		],
		[
			kits.length > 0,
			kits.length > 0
				? `Visitors see a media kit for ${esc(list(kits.slice(0, 3).map((one) => one.name)))}`
				: "Visitors see no media kit, only a way to sign in",
			kits.length > 0 ? '<a href="/media-kit">See it</a>' : '<a href="/guide/selling">How to open it</a>',
		],
		...(person.job
			? []
			: ([
					[emails, emails ? "Emails can be sent" : "Emails are off, so nobody is told when an ad stops", '<a href="/guide/server#emails">Emails</a>'],
					[
						!newer,
						newer ? `Version ${esc(newer)} is available. This is ${VERSION}` : `Version ${VERSION}, the newest it knows of`,
						'<a href="/guide/server#updates">Updates</a>',
					],
				] as [boolean, string, string][])),
	];
	return `${is}
		${
			open.length > 0
				? `<h2>Waits for you</h2><ul>${open
						.slice(0, 6)
						.map(({ order, request, prospect, waits }) => {
							const sponsor = all.sponsors.find((one) => one.id === order?.sponsor_id);
							return `<li><strong>${sponsor ? toSponsor(sponsor) : esc(prospect?.name ?? request?.sponsored ?? "")}</strong>: ${esc(waits)} ${prospect ? to("prospects", "Open the prospect", prospect.id) : order ? to("orders", "Open the order", order.id) : to("requests", "Open the request", request?.id)}</li>`;
						})
						.join("")}</ul>${open.length > 6 ? `<p>${to("deals", `All ${open.length}`)}</p>` : ""}`
				: ""
		}
		<h2>How it stands</h2><ul class="state">${state.map(([good, what, link]) => `<li><b>${good ? "OK" : "To do"}</b><span>${what}</span>${link}</li>`).join("")}</ul>
		<h2>How it works</h2>
		<ol><li>A page of a website asks <code>${esc(new URL(server).host)}</code> what its placements show.</li>
			<li>The server looks at what is booked there and <a href="/guide/ads">chooses one ad</a> for each, or none.</li>
			<li>The page draws the ad under the website’s label, and says when it was <a href="/guide/counting">served, seen and clicked</a>.</li>
			<li>The <a href="/guide/sponsors">sponsor</a> sees those numbers on a private page.</li></ol>
		<h2>In this guide</h2><dl class="topics">${Object.entries(PARTS)
			.filter(([path]) => path !== "")
			.map(([path, [label, about]]) => `<div><dt><a href="/guide/${path}">${label}</a></dt><dd>${about}</dd></div>`)
			.join("")}</dl>`;
}

/** What a placement takes, in words. */
const takes = (one: Placement): string =>
	list(
		parts(one.formats).map((format) => {
			const name = `${inWords(format)}s`;
			return formatOf(format).sized && one.sizes ? `${name} (${parts(one.sizes).join(", ").replaceAll("x", " × ")})` : name;
		}),
	);

/** The title of a website's part. With several websites each is a line to open, and the first one is open. */
const named = (site: Site, all: Records): string =>
	all.sites.length > 1
		? `<details class="part"${site === all.sites[0] ? " open" : ""}><summary><h2>${esc(site.name)}</h2></summary>`
		: `<h2>${esc(site.name)}</h2>`;

function websites(it: Now): string {
	const { all, server, did, stood } = it;
	const webs = websOf(all.sites);
	if (webs.length === 0)
		return `<p>Add the first website that will show ads. It can be made with anything: all it needs is one script.</p>${open("sites", "Add a website")}`;
	return webs
		.map((site) => {
			const its = all.placements.filter((one) => one.site_id === site.id);
			const slots = its.filter((one) => one.enabled && isMarked(one));
			const many = asked(site, it);
			return `<section id="${esc(site.key)}">${named(site, all)}
				<p>${site.enabled ? "" : "<strong>It is off, so nothing shows on it.</strong> "}It is on ${esc(list(site.domains))}, and its days start and end in ${esc(site.time_zone.replaceAll("_", " "))} time. ${
					many > 0
						? `Its pages asked for ads ${said(many)} times in the last ${LATELY} days, so the script works.`
						: `Its pages haven’t asked for an ad in the last ${LATELY} days. Check that the script is on them.`
				}</p>
				<h3>Its script</h3><p>Once on every page that shows ads:</p>${code(scriptTag(site, server))}
				${slots.length > 0 ? `<h3>Its slots</h3><p>Each where its ad goes:</p>${code(slots.map(slotTag).join("\n"))}` : ""}
				<h3>Its placements</h3>${
					its.length === 0
						? `<p>None yet. A placement is a place where ads go, such as a sidebar.</p>${open("placements", "Add a placement")}`
						: `<ul>${its
								.map((one) => {
									const live = stood.filter((flight) => flight.placement_id === one.id && RUNNING.includes(flight.state));
									return `<li><strong>${to("placements", one.name, one.id)}</strong>${one.enabled ? "" : " (off)"} takes ${esc(takes(one))}. ${
										!isMarked(one) ? "It finds its own spot on the page, so it needs no slot. " : ""
									}It was ${esc(didLately(did.get(one.id)))}. ${live.length === 0 ? "Nothing is live in it." : `Live in it: ${count(live.length, "flight")}.`}</li>`;
								})
								.join("")}</ul>`
				}
				${
					site.pages.length > 0
						? `<h3>Its pages</h3><p>A flight can be for some of these only:</p><details><summary>${count(site.pages.length, "page or key", "pages and keys").replace(/^./, (first) => first.toUpperCase())}</summary><ul class="keys">${site.pages.map((one) => `<li>${esc(one.name)} <code>${esc(one.key)}</code></li>`).join("")}</ul></details>`
						: ""
				}
				${open("sites", `Change ${site.name}`, site.id)}${all.sites.length > 1 ? "</details>" : ""}</section>`;
		})
		.join("")
		.concat(
			'<p>For targeting, JavaScript and styles, see <a href="/guide/docs/implementation">the reference for developers</a>. On WordPress, use <a href="/guide/docs/wordpress">the snippet</a>.</p>',
		);
}

/** The most flights of one placement the guide lists. Its own screen has them all. */
const MOST_LIVE = 10;
/** With more placements than this, each is a line to open. */
const MOST_OPEN = 3;

function ads({ all, stood }: Now): string {
	const placed = all.placements.map((one) => {
		const site = all.sites.find((each) => each.id === one.site_id);
		const live = stood.filter((flight) => flight.placement_id === one.id && RUNNING.includes(flight.state));
		const house = live.filter((flight) => isFilling(flight.tier));
		const sold = live.filter((flight) => !isFilling(flight.tier)).sort((one, other) => voiceOf(other) - voiceOf(one));
		const row = (flight: Stood) => {
			const sponsor = sponsorOf(flight, all);
			const many = turnsOf(flight).length;
			return [
				`${sponsor ? toSponsor(sponsor) : "A sponsor"} ${to("flights", `#${flight.id}`, flight.id)}`,
				esc(sells(flight)),
				esc(where(flight, all)),
				`${esc(flight.state)}${many > 1 ? `, ${many} ads take turns` : ""}`,
			];
		};
		const title = `<h3>${all.sites.length > 1 ? `${esc(site?.name ?? "")}: ` : ""}${esc(one.name)}</h3>`;
		const folds = all.placements.length > MOST_OPEN;
		return `<section>${folds ? `<details class="part"><summary>${title}</summary>` : title}${
			live.length === 0
				? `<p>Nothing is live here${stepsOf(one).includes(THANKS) ? ", so only its thank-you to sponsors can show" : ", so the slot closes"}.</p>`
				: `<p>${
						sold.length === 0
							? "Nothing is sold here now, so your own ads have it."
							: house.length === 0
								? "There is no ad of your own, so sponsors have all of it."
								: sold.some((flight) => voiceOf(flight) === 0)
									? "Your own ads show only where no paid flight splits the traffic."
									: "Your own ads have what the shares leave."
					} When nothing is sold: ${esc(saySteps(one).replace(/^./, (first) => first.toLowerCase()))}.</p>${grid(`Live in ${one.name}`, ["Sponsor", "Gets", "Where", "Now"], [...sold, ...house].slice(0, MOST_LIVE).map(row))}${
						live.length > MOST_LIVE ? `<p>And ${said(live.length - MOST_LIVE)} more. ${to("placements", "All of them", one.id)}</p>` : ""
					}`
		}${folds ? "</details>" : ""}</section>`;
	});
	return `<p>Each time a page asks, the server goes through these steps, for each placement:</p>
		<ol><li><strong>Who fits.</strong> A flight counts only if its order is authorized, today is one of its days, and the page, the reader’s device, place and language, the hour and the size are ones it is for.</li>
			<li><strong>Who was sold a share.</strong> A flight with a share of voice gets that part of the views: 25% is every fourth one.</li>
			<li><strong>Who splits the rest.</strong> Other paid flights share what is left.</li>
			<li><strong>What you show instead.</strong> When no paid flight splits it, the placement’s own steps have what is left, in your order: house ads, an affiliate’s ad, another company’s tag or a thank-you to sponsors. The first that has something shows. If none has, whoever was sold a share has it too. A house ad that says “Advertise here” stops while the page for sponsors it leads to is off.</li></ol>
		<p>Two sponsors who sell the same kind of thing are never on one page together, and nobody is beside an order that has the whole page. A pause works at the next request.</p>
		<h2>Your placements now</h2>${placed.join("") || "<p>There is no placement yet.</p>"}
		<h2>Why this ad, and not that one?</h2><p>Ask as one of your pages would, and see why each flight wins or loses.</p>${open("test", "Test ads")}
		<h2>Did a booking get what it was sold?</h2><p>For days that are over, Reports compares the part each booking was sold with the part it got, and says why they differ. An order’s own screen has the same, and can give its sponsor <a href="/guide/docs/payments#credit-for-a-sponsor">credit</a> for what is missing.</p>${open("reports", "Open Reports")}`;
}

/** When an order is, and what it came to. */
const terms = (order: Order, today: string): string => {
	const { owed, state } = owing(order, today);
	const cost = order.amount === null ? "no price" : priceIn(order.amount, order.currency);
	return `${KINDS[order.kind] ?? order.kind}, ${STATUSES[order.status]?.toLowerCase() ?? order.status}, ${span(order.starts, order.ends)}${
		order.kind === "paid"
			? `, ${cost}${order.payment || order.received > 0 ? ` (${state.toLowerCase()}${owed > 0 ? `, ${priceIn(owed, order.currency)} left` : ""})` : ""}`
			: ""
	}`;
};

function sponsors({ all, stood, now }: Now): string {
	const today = todayIn(all, now);
	const some = all.sponsors.filter((one) => all.orders.some((order) => order.sponsor_id === one.id));
	const waits = deals(all, today);
	return `<p>Each sponsor has a section of their own: what they booked, where it shows, what it did and what they see of it.</p>
		${
			some.length === 0
				? `<p>Nobody has a booking now. ${to("sponsors", "All sponsors")}</p>`
				: `<ul class="people">${some
						.map((one) => {
							const orders = all.orders.filter((order) => order.sponsor_id === one.id);
							const live = stood.filter((flight) => RUNNING.includes(flight.state) && orders.some((order) => order.id === flight.order_id));
							const wait = waits.find((deal) => deal.waits && deal.order?.sponsor_id === one.id);
							return `<li><strong>${toSponsor(one)}</strong><span>${live.length > 0 ? `Live, with ${count(live.length, "flight")}` : "Not live now"}. ${esc(orders.length === 1 ? terms(orders[0], today.order(orders[0].id)).replace(/^./, (first) => first.toUpperCase()) : `${orders.length} orders`)}.${wait ? ` <b>${esc(wait.waits)}</b>` : ""}</span></li>`;
						})
						.join("")}</ul><p>Sponsors whose bookings ended a while ago are ${to("sponsors", "in the admin")}.</p>`
		}
		<h2>What a sponsor can see and do</h2>
		<p>Sponsors need no account. Each order has two private links, and whoever has one can open it:</p>
		<dl class="topics"><div><dt>The booking page</dt><dd>For the sponsor. It says where the booking stands, shows the ad and its results, and has your payment link. They approve their ad there, ask for a change in up to three versions, and write to you under it. A change waits for you and never goes live by itself. Until the ad shows, a list says what it still needs, and the order’s screen has the same one.</dd></div>
			<div><dt>The results page</dt><dd>To pass on. It has the numbers and the ad, and no price or button.</dd></div></dl>
		<p>Neither shows a tier, a problem or another sponsor, and a share only where you turn that on for the order. You can replace a link or turn it off on the order’s screen.</p>
		<p>Someone who comes back often, or an agency with several sponsors, can sign in instead and see all of their bookings in one place. An administrator gives them an account under Sales, Accounts. <a href="/guide/docs/bookings#let-a-sponsor-or-an-agency-sign-in">How accounts work</a></p>`;
}

/** Everything about one sponsor, for whoever looks after them. */
async function oneSponsor(it: Now, sponsor: Sponsor): Promise<string> {
	const { all, stood, now, db, person, server } = it;
	const today = todayIn(all, now);
	const orders = all.orders.filter((one) => one.sponsor_id === sponsor.id);
	const its = stood.filter((one) => orders.some((order) => order.id === one.order_id));
	const live = its.filter((one) => RUNNING.includes(one.state));
	const did = total(its, all);
	const waits = deals(all, today).filter((one) => one.waits && one.order?.sponsor_id === sponsor.id);
	const people = contactsOf(sponsor.contact);
	const over = (order: Order) => ["completed", "cancelled"].includes(order.status) || (order.ends !== "" && order.ends < today.order(order.id));
	const present = orders.filter((one) => !over(one));
	const channel = channels(all.placements);
	const isMailed = (one: Flight) => channel(one) === "email";
	const booking = async (order: Order): Promise<string> => {
		const flights = its.filter((one) => one.order_id === order.id);
		const mentions = all.mentions.filter((one) => one.order_id === order.id);
		// As on the order's own screen: these links open to anyone, so not everybody gets them.
		const links = person.job === "read" || (await reaches(db, person, "orders", order.id)) ? null : await linksOf(db, order.id);
		const link = (kind: "order" | "results", label: string) =>
			links?.[kind]
				? `<li><a href="/${kind}/${links[kind]}">${label}</a>${code(linkAddress(homeFor(order, all, server), kind, links[kind]))}</li>`
				: `<li>${label}: turned off</li>`;
		return `<section id="order-${order.id}"><h3>${esc(order.name || `Order #${order.id}`)}</h3><p>${esc(terms(order, today.order(order.id)).replace(/^./, (first) => first.toUpperCase()))}. ${to("orders", "Open the order", order.id)}</p>
			${
				flights.length > 0
					? grid(
							`Flights of order ${order.id}`,
							["Placement", "Gets", "Where", "Now", "Served", "Seen", ...(flights.some(isMailed) ? ["Loads"] : []), "Clicks"],
							flights.map((one) => [
								to("flights", all.placements.find((each) => each.id === one.placement_id)?.name ?? "A placement", one.id),
								esc(sells(one)),
								esc(where(one, all)),
								esc([one.state, ...one.problems, ...one.notes].join(". ")),
								...(isMailed(one) ? ["", "", said(one.served)] : [said(one.served), said(one.seen), ...(flights.some(isMailed) ? [""] : [])]),
								said(one.clicks),
							]),
						)
					: ""
			}
			${
				mentions.length > 0
					? `<ul>${mentions
							.map((one) => {
								const { name, day } = placeOf(one);
								return `<li>${esc(name)}${day ? `, ${esc(written(day))}` : ""}</li>`;
							})
							.join("")}</ul>`
					: ""
			}
			${flights.length + mentions.length === 0 ? "<p>It has no flight yet, so nothing can show.</p>" : ""}
			${links && order.kind !== "house" ? `<h4>What they see</h4><ul>${link("order", "Their booking page")}${link("results", "The results, to pass on")}</ul>` : ""}</section>`;
	};
	const past = orders.filter(over);
	const drawn = adsOf(all, today.any);
	const own = all.creatives.flatMap((one, at) => (one.sponsor_id === sponsor.id && !one.archived ? [{ one, html: drawn[at] }] : []));
	return `<p class="lead">${sponsor.website ? `<a href="${esc(sponsor.website)}" rel="noreferrer">${esc(new URL(sponsor.website).host)}</a>. ` : ""}${
		live.length > 0 ? `Live now, with ${count(live.length, "flight")}.` : "Nothing of theirs is live now."
	} ${did.served > 0 ? `So far their ads were served ${said(did.served)} times, seen ${said(did.seen)} and clicked ${said(did.clicks)}.` : ""}${did.loads ? ` In emails, their pictures were loaded ${said(did.loads)} times and clicked ${said(did.mail_clicks ?? 0)}.` : ""}</p>
		${waits.length > 0 ? `<h2>Waits for you</h2><ul>${waits.map(({ waits: what, order }) => `<li>${esc(what)} ${to("orders", "Open the order", order?.id)}</li>`).join("")}</ul>` : ""}
		<h2>Booked</h2>${(await Promise.all(present.map(booking))).join("") || "<p>Nothing at the moment.</p>"}
		${past.length > 0 ? `<details><summary>Earlier orders: ${past.length}</summary><ul>${past.map((one) => `<li>${to("orders", one.name || `Order #${one.id}`, one.id)}: ${esc(terms(one, today.order(one.id)))}</li>`).join("")}</ul></details>` : ""}
		<h2>Their ads</h2>${own.map(({ one, html }) => `${html}<p class="open">${to("creatives", `Change “${(one.name || saying(one) || `Creative #${one.id}`).slice(0, 60)}”`, one.id)}</p>`).join("") || "<p>None yet.</p>"}
		<h2>Who to write to</h2>${people.length > 0 ? `<ul>${people.map(({ email, who }) => `<li>${email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : ""}${email && who ? ", " : ""}${esc(who)}</li>`).join("")}</ul>` : "<p>Nobody yet.</p>"}
		${open("sponsors", `Change ${sponsor.name}`, sponsor.id)}`;
}

function selling({ all, server, person, now }: Now): string {
	const free = toOffer(all, todayIn(all, now)).length;
	const waiting = all.requests.filter((one) => one.status === "new").length;
	return `<p>Sponsors can see what you offer and ask for it by themselves. This server’s own address is the media kit: whoever opens it without signing in sees your packages, what your placements did lately, and can try an ad in place. <a href="/media-kit">See it as a visitor</a></p>
		${sellers(all.sites)
			.map((site) => {
				const its = soldOn(all, site.id);
				const on = site.enabled && site.selling;
				return `<section id="${esc(site.key)}">${named(site, all)}
					<p>${on ? "Its media kit is open. Link to it from the website:" : `Its media kit is closed: visitors don’t see ${esc(site.name)} here at all. To open it, turn on <strong>Page for sponsors</strong> on the site’s screen.`}</p>
					${on ? code(site.address ? `${homeOf(site, server)}/` : `${server}/${all.sites.length > 1 ? `?site=${site.key}` : ""}`) + `<p>Or straight to the form:</p>${code(`${homeOf(site, server)}/${site.key}/sponsor`)}` : ""}
					${
						its.length === 0
							? "<p>It has no package yet. A package says what a sponsor gets, for how many days, at what price.</p>"
							: `<ul>${its
									.map((one) => {
										const problems = packageProblems(one, all.placements, dayIn(now, site.time_zone), all.sites);
										return `<li><strong>${to("packages", one.name, one.id)}</strong>, ${esc(asking(one))}. ${!one.enabled ? "It is off." : problems.length > 0 ? `<b>Sponsors can’t see it:</b> ${esc(problems.join(" "))}` : one.history ? "The kit says what its placements did lately." : "The kit doesn’t say what its placements did. You can turn that on in the package."}</li>`;
									})
									.join("")}</ul>`
					}
					<p>${site.enabled && site.listing ? `Its page that tells readers who sponsors it is on, for the sponsors you chose to name:</p>${code(`${homeOf(site, server)}/${site.key}/sponsors`)}<p class="quiet">` : "It can tell its readers who sponsors it, on a page of its own. Turn on <strong>Page that names its sponsors</strong> on the site’s screen, and <strong>Name them to readers</strong> for each sponsor who agrees."}</p>
					<p class="open">${person.job ? "" : `${to("sites", "Open its settings", site.id)}, `}${to("packages", "Packages")}</p>${all.sites.length > 1 ? "</details>" : ""}</section>`;
			})
			.join("")}
		${all.sites.length > 1 ? '<p>A package can be on several of these websites, or on <strong>the entire network</strong>, for one price. A sponsor asks for it once, and it is one booking. <a href="/guide/docs/network#sell-a-package-for-several-websites">How it works</a></p>' : ""}
		<p>For a place several sponsors want, a package can <strong>take offers</strong> until a day: they name their days, share and price, and you choose. Nobody learns about another offer. <a href="/guide/docs/selling#take-offers-for-a-place-several-sponsors-want">How it works</a></p>
		<p>To offer something to one sponsor yourself, write a <strong>proposal</strong> from a package or a draft order: one page with a private link, to send or to print. It stays as you sent it, and they can say yes on it. ${to("deals", "The proposals you made")}</p>
		<p>A finance department can ask for an <strong>insertion order</strong>. Ask for one on an order’s screen, and the sponsor accepts it on their booking page by typing their name. The exact words are kept, and a changed order asks again. <a href="/guide/docs/selling#have-a-sponsor-accept-an-insertion-order">How it works</a></p>
		<h2>What happens to a request</h2>
		<ol><li>A sponsor picks a package and a day, writes an ad and sends it. ${waiting > 0 ? `<strong>${count(waiting, "request waits", "requests wait").replace(/^./, (first) => first.toUpperCase())} for you now.</strong>` : "None waits for you now."} ${to("requests", "Requests")}</li>
			<li>If the days they want are taken, they can leave an address on the <strong>waiting list</strong>. ${free > 0 ? `<strong>${count(free, "of them has free days now", "of them have free days now")}.</strong> ` : ""}When the days come free you hear of it, and offer them. ${to("requests", "Waiting list")}</li>
			<li>You book it, which makes the order and its flights as a draft, or decline it. A draft holds its days.</li>
			<li>They pay from their private page, once you <a href="/guide/docs/payments">connected your Stripe account</a>. Or you agree on payment yourself, and the order can have the link to where they pay. It can be <a href="/guide/docs/payments#paid-in-parts">paid in parts</a>, such as a deposit first. If they need an invoice, <a href="/guide/docs/accounting#invoices">write one on the order</a>.</li>
			<li>You authorize the order, and it runs on its days. With <strong>Goes live once it is paid</strong>, that happens by itself.</li>
			<li>While it runs, a sponsor can ask for more or less of the views, a break or another picture, where the package has <strong>Let sponsors ask for changes</strong>. What you allow there is made by itself, and never takes a part from another booking. ${all.amending.length > 0 ? `<strong>${count(all.amending.length, "change waits", "changes wait")} for you now.</strong> ` : ""}<a href="/guide/docs/bookings#changes-while-an-ad-runs">How it works</a></li>
			<li>Near its last day you hear of it, to ask whether they go on. They can also press <strong>Book it again</strong> on their page, which makes a draft for you. With <strong>days to renew first</strong>, the days after it are offered to nobody else until those are over.</li></ol>`;
}

function counting({ all, did }: Now): string {
	const rowsOn = (channel: ChannelKey) =>
		all.placements.flatMap((one) => {
			const its = did.get(one.id);
			if (!its || channelOf(one) !== channel) return [];
			return [[esc(one.name), ...(channel === "email" ? [its.served, its.clicks] : [its.requests, its.served, its.seen, its.clicks]).map(said)]];
		});
	const [rows, mailed] = [rowsOn("web"), rowsOn("email")];
	return `<p>${esc(NOTE)}</p>
		<h2>Your last ${LATELY} days</h2>${rows.length > 0 ? grid(`The last ${LATELY} days`, ["Placement", "Asked for", "Served", "Seen", "Clicks"], rows) : mailed.length > 0 ? "" : "<p>Nothing was counted.</p>"}
		${mailed.length > 0 ? `<h3>In emails</h3>${grid(`The last ${LATELY} days in emails`, ["Placement", "Loads", "Clicks"], mailed)}<p>${esc(MAIL_NOTE)}</p>` : ""}
		<dl class="topics"><div><dt>Asked for</dt><dd>A page asked what the placement shows.</dd></div><div><dt>Served</dt><dd>An ad was drawn there, on a page someone could see.</dd></div>
			<div><dt>Seen</dt><dd>At least half of it was in view for one second.</dd></div><div><dt>Clicks</dt><dd>Its link was used.</dd></div>
			<div><dt>Time in view</dt><dd>How long an ad stayed in view on average once it was seen, up to 10 seconds each. Only for a site where you turned on <strong>Count how long ads stay in view</strong>.</dd></div></dl>
		<h2>What was left out in the last ${LATELY} days</h2><p>${esc(leftOut(all.refused))}</p>
		<p>No ad stops counting because it had many views. Once an hour the server compares each placement with its own last two weeks. Views that come out of proportion from one place, and go another way than your readers’ do, are flagged under Reports, Flagged views. They count until you take them out there. ${to("traffic", "Traffic")} has the choices: hosting companies, browsers a program runs, blocks and limits. <a href="/guide/docs/traffic">What each choice does</a></p>
		<h2>Your readers</h2><p>The script sets no cookie, and stores nothing on their device but what a reader pressed: the sponsors they asked not to see, and, until they close the tab, the ads they closed. The server keeps totals, and nothing in them is about one person. <a href="/guide/docs/privacy">What it keeps, with words for your privacy policy</a></p>
		<p>${(() => {
			const asking = all.sites.filter((one) => one.why).map((one) => esc(one.name));
			return asking.length > 0
				? `Readers of ${asking.join(", ")} can press an ad’s label to learn who it is from, and report it with one of four reasons. A report reaches you by email and is on the Overview. Only how often each reason came is kept. They can also stop seeing a sponsor: their browser remembers that, and the server is never told who asked.`
				: "Readers can ask why they see an ad, report it, and stop seeing a sponsor, once you turn on <strong>Readers can ask why they see an ad</strong> on a site’s screen.";
		})()}</p>
		<p>An HTML ad can load code from other companies. ${(() => {
			const names = (some: typeof all.sites) => some.map((one) => esc(one.name)).join(", ");
			const [hold, wait] = [all.sites.filter((one) => one.holds), all.sites.filter((one) => one.waits)];
			return `${hold.length > 0 ? `On ${names(hold)} it shows only once your consent tool says that the reader let them in.` : "None of your sites waits for the reader’s consent to that yet: a site’s screen has it under <strong>Consent</strong>."}${wait.length > 0 ? ` On ${names(wait)} no ad at all is asked for before that.` : ""}`;
		})()} <a href="/guide/docs/consent">Which ads need consent, and how to ask for it</a></p>
		${open("reports", "Reports, and a file for each sponsor")}`;
}

async function running({ all, db, person, emails }: Now): Promise<string> {
	if (person.job)
		return `<p>Your job here is “${esc(JOBS[person.job])}”${person.sites ? `, on ${esc(list(all.sites.map((one) => one.name)))}` : ""}. The server itself is looked after by its administrators.</p>`;
	const newer = await newerVersion(db);
	const many = async (table: "staff" | "connections" | "api_keys") =>
		(await db.prepare(`SELECT COUNT(*) AS many FROM ${table}`).first<{ many: number }>())?.many ?? 0;
	const [staff, connections, keys] = await Promise.all([many("staff"), many("connections"), many("api_keys")]);
	const writes = all.sites.filter((one) => one.letters);
	return `<h2 id="emails">Emails</h2><p>${
		emails
			? "This server can send emails. It tells administrators about a new request, an ad that stopped, a website that went quiet, a placement with far more traffic than usual and an order that ends soon."
			: 'Emails are off, so only the admin says when something needs you. <a href="/guide/docs/emails">How to turn them on</a>'
	} ${writes.length > 0 ? `Sponsors of ${esc(list(writes.map((one) => one.name)))} are written to.` : "Sponsors aren’t written to."} ${to("letters", "Emails to sponsors")}</p>
		<h2 id="people">Team</h2><p>${staff === 0 ? "Only administrators work here." : `${count(staff, "person has a job", "people have a job").replace(/^./, (first) => first.toUpperCase())} here besides the administrators.`} You can let others in to read, to sell and book, or to manage placements too, on every website or some. ${to("staff", "Team")}, <a href="/guide/docs/admin#letting-others-in">what each job can do</a></p>
		<h2 id="connections">Other tools</h2><p>${connections === 0 ? "Nothing is connected." : `${count(connections, "connection is", "connections are").replace(/^./, (first) => first.toUpperCase())} set up.`} A CRM can be told about requests and orders, and a spreadsheet can read results. ${to("connections", "Integrations")}, <a href="/guide/docs/connections">how they work</a></p>
		<p>${keys === 0 ? "No program has a key." : `${count(keys, "program has a key", "programs have a key").replace(/^./, (first) => first.toUpperCase())}.`} One of yours can look up what is free, book a draft or read results. <a href="/guide/docs/api">How to write one</a></p>
		<p>An AI app that speaks MCP can run this server with you: book, pause, report. ${to("ai", "Connect yours")}, <a href="/guide/docs/ai">what it can do</a></p>
		<h2 id="updates">Updates</h2><p>It runs version ${VERSION}. ${newer ? `<strong>Version ${esc(newer)} is available.</strong> <a href="https://github.com/${UPSTREAM}/releases/tag/v${esc(newer)}">What changed</a>.` : "It knows of no newer one."} ${
			{
				automatic: "New versions install by themselves within a few days, unless one needs something from you.",
				offer: "A new version comes to your GitHub repository as a pull request, and nothing changes until you merge it.",
				stay: "It stays on this version until you choose another.",
			}[MODE]
		} ${to("version", "Update, go back or stay")}, <a href="/guide/docs/updating">How updates work</a></p>
		<h2 id="backup">Backup</h2><p>Everything can be downloaded as one file, and an empty server made from it. ${to("backup", "Backup")}, <a href="/guide/docs/backup">how to restore one</a></p>
		<h2 id="cost">What it costs</h2><p>It runs in your own Cloudflare account, and Cloudflare bills you by use. The Overview says how much of your plan it used, and administrators are emailed before a limit. <a href="/guide/docs/costs">What that comes to</a></p>`;
}

/** A button to copy each piece of code. Without it, the code can still be selected. */
const SCRIPT = `for (const block of document.querySelectorAll("pre")) {
	const button = document.createElement("button");
	button.type = "button";
	button.textContent = "Copy";
	button.addEventListener("click", async () => {
		try {
			await navigator.clipboard.writeText(block.textContent.trim());
			button.textContent = "Copied";
		} catch {
			getSelection().selectAllChildren(block);
			button.textContent = "Selected";
		}
		setTimeout(() => { button.textContent = "Copy"; }, 2000);
	});
	block.after(button);
}`;

const STYLE = `
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.75rem 1.25rem; border-block-end: 1px solid var(--line); }
.bar .name { margin-inline-end: auto; font-weight: 600; text-decoration: none; }
.bar a:not(.button) { color: inherit; }
.bar .button { padding: 0.375rem 0.875rem; }
.book { max-width: 72rem; margin-inline: auto; }
.book main { max-width: 48rem; margin: 0; padding-block: 2rem 4rem; }
.side { display: none; }
.small { margin: 0; padding: 0.75rem 1.25rem; border-block-end: 1px solid var(--line); }
.side ul, .small ul, .state, .people { margin: 0; padding: 0; list-style: none; }
.side p, .small p { margin: 1.25rem 0 0.25rem; color: var(--quiet); font-size: 0.9375rem; }
.side li a, .small li a { display: block; padding: 0.25rem 0; color: inherit; text-decoration: none; }
.side li a:hover, .small li a:hover { text-decoration: underline; }
.side [aria-current], .small [aria-current] { font-weight: 600; }
h3 { margin: 1.5rem 0 0.25rem; font-size: 1.0625rem; }
h4 { margin: 1rem 0 0.25rem; font-size: 1rem; }
h2, h3, section { scroll-margin-top: 1rem; }
main a { color: light-dark(#0b57d0, #a8c7fa); }
.ad a, .button { color: var(--over); }
li { margin-block-end: 0.375rem; }
ul, ol { padding-inline-start: 1.375rem; }
.lead { font-size: 1.125rem; }
.note { padding: 0.75rem 1rem; border: 1px solid var(--line); border-radius: 0.5rem; }
.open { margin-block-start: 0.75rem; }
code { font: 0.875em/1.5 ui-monospace, monospace; }
pre { margin: 0; padding: 0.75rem 1rem; overflow-x: auto; border-radius: 0.375rem; background: light-dark(#f3f3f3, #262626); overflow-wrap: normal; }
pre + button { margin-block: 0.25rem 0.75rem; padding: 0.125rem 0.625rem; background: none; color: inherit; font-size: 0.875rem; font-weight: 400; box-shadow: inset 0 0 0 1px var(--line); }
.state li { display: flex; flex-wrap: wrap; gap: 0 0.75rem; margin: 0; padding-block: 0.625rem; border-block-end: 1px solid var(--line); }
.state span { flex: 1 1 14rem; }
.state b { flex: 0 0 3.5rem; }
@media (max-width: 40rem) { .state li > a { flex-basis: 100%; margin-inline-start: 4.25rem; } }
.people li { padding-block: 0.625rem; margin: 0; border-block-end: 1px solid var(--line); }
.people span { display: block; }
.topics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); gap: 1rem 2rem; margin-block-end: 1rem; }
.topics dt { color: inherit; font-weight: 600; }
.topics dd { color: var(--quiet); }
.keys { columns: 16rem; }
main > table { display: block; max-width: 100%; overflow-x: auto; }
main td, main th { padding-inline-end: 1rem; text-align: start; vertical-align: top; overflow-wrap: normal; }
main img { max-width: 100%; max-height: 40rem; width: auto; height: auto; }
main picture { display: block; margin-block: 1.25rem; }
main picture img { max-height: none; }
@media (min-width: 60rem) {
	.book { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: 3rem; padding-inline: 1.25rem; }
	.side { display: block; position: sticky; inset-block-start: 0; align-self: start; max-height: 100vh; overflow-y: auto; padding-block: 2rem; }
	.small { display: none; }
}
@media print { .bar, .side, .small, button { display: none; } }
`;
