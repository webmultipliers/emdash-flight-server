/**
 * The server's front page for whoever isn't signed in: an interactive media kit,
 * made from the records. It shows a site once its page for sponsors is on, and
 * nothing that page doesn't: what is on offer, when it is free, and what the
 * placements did where a package says so. Never a sponsor, a tier or a booking.
 */

import { type ChannelKey, channelOf } from "./channels.ts";
import script from "./client/kit.js?raw";
import { FORMATS, LIMITS, SHAPE } from "./creative.ts";
import { parts } from "./pages.ts";
import { MOST_PICTURE } from "./pictures.ts";
import { isWide, sayWide } from "./reach.ts";
import { MAIL_NOTE, NOTE } from "./report.ts";
import { isPost, kindsOf, LEAST, saySizes, emailKindsOf } from "./requests.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import { answering } from "./speaking.ts";
import { asking, capital, inviting, KINDS, pageNames, type Shop, shopOf, sitesFrom, telling } from "./sponsor.ts";
import { esc, page, paragraphs } from "./shell.ts";
import type { Person } from "./staff.ts";
import { type Lately, LATELY, type Package } from "./store.ts";
import { addDays, brief, written } from "./time.ts";
import { homeId } from "./sites.ts";
import { locale, t, told } from "./words.ts";

const SIGN_IN = "/_emdash/admin";
const said = (many: number): string => many.toLocaleString(locale());

/** Told which site's kit was opened, by a visitor. */
type Came = (key: string) => void;

/**
 * The kit, for one of the sites. Someone who is signed in can look at one that isn't open yet.
 *
 * @param alone At the site's own address: nothing there leads to another site, or to this server's admin.
 */
export const mediaKit = (...asked: Parameters<typeof kitFor>): Promise<Response> => answering(() => kitFor(...asked));

async function kitFor(db: D1Database, key: string | null, now: number, server: string, person?: Person, alone = false, came?: Came): Promise<Response> {
	await ready(db);
	const signedIn = person !== undefined;
	const which = signedIn ? (person.sites ? `AND (selling = 1 OR id IN ${listOf(person.sites)})` : "") : "AND selling = 1";
	const { results: sites } = await db
		.prepare(`SELECT key, name, selling FROM sites WHERE enabled = 1 ${which} ORDER BY selling DESC, name`)
		.all<{ key: string; name: string; selling: number }>();
	const chosen = sites.find((one) => one.key === key) ?? sites[0];
	const shop = chosen ? await shopOf(db, chosen.key, now) : null;
	if (!shop) return nothing(signedIn);
	came?.(shop.site.key);
	const bar = `<nav class="bar" aria-label="${t`Websites`}">${
		sites.length > 1
			? sites
					.map((one) => `<a href="${signedIn ? "/media-kit" : "/"}?site=${esc(one.key)}"${one === chosen ? ' aria-current="page"' : ""}>${esc(one.name)}</a>`)
					.join("")
			: ""
	}<a class="last" href="${signedIn ? "/" : SIGN_IN}">${signedIn ? "Back to the guide" : t`Sign in`}</a></nav>`;
	const note = signedIn
		? `<p class="note">${
				shop.site.selling
					? "This is what visitors see at this server’s address."
					: `${`Only you see this. Visitors do once <strong>Page for sponsors</strong> is on for ${esc(shop.site.name)}. <a href="/_emdash/admin/plugins/flight/sites?id=${shop.site.id}">Open its settings</a>`}`
			}</p>`
		: "";
	return page(200, t`Sponsor ${shop.site.name}: media kit`, kit(shop), shop.site, {
		style: STYLE,
		shared: { about: inviting(shop.site), server },
		script: shop.sold.length > 0 ? script : "",
		before: alone ? "" : bar + note,
	});
}

function nothing(signedIn: boolean): Response {
	return page(
		200,
		"Flight",
		signedIn
			? `<h1>${"No media kit yet"}</h1><p>${"It shows your websites, their packages and what their ads did. Add a website first."}</p><p><a class="button" href="/_emdash/admin/plugins/flight/sites">${"Add a website"}</a></p>`
			: `<h1>${"Flight"}</h1><p>${"An ad server built with EmDash and Cloudflare."}</p><p><a class="button" href="${SIGN_IN}">${t`Sign in`}</a></p>`,
	);
}

function kit(shop: Shop): string {
	const { site, sold } = shop;
	const [domain] = site.domains;
	const head = `<header>
			<p class="hint">${domain ? t`Media kit for <a href="https://${esc(domain)}/">${esc(domain)}</a>` : t`Media kit`}</p>
			<h1>${t`Sponsor ${esc(site.name)}`}</h1>
			${paragraphs(inviting(site))}
			${sold.length > 0 ? `<p class="buttons">${sold.every(isPost) ? "" : `<a class="button" href="#try">${t`Try your ad`}</a> `}<a class="button${sold.every(isPost) ? "" : " plain"}" href="#packages">${t`See packages and prices`}</a></p>` : ""}
		</header>`;
	if (sold.length === 0) return `${head}<p>${t`Nothing is on offer right now.`}</p>`;
	return `${head}${numbers(shop)}${trying(shop)}
		${offering(shop)}
		${knowing(shop)}`;
}

/** Where a package is: on the website, in emails, in both, or nowhere, which is a post alone. */
const partOf = (one: Package, { spots }: Shop): string =>
	[...new Set(spots.filter((spot) => parts(one.placements).includes(String(spot.id))).map(channelOf))].sort().reverse().join(" ");

/** The packages, under what they are in where that isn't the same for all of them. */
function offering(shop: Shop): string {
	const groups = Map.groupBy(shop.sold, (one) => partOf(one, shop));
	const names: Record<string, string> = {
		web: t`On the website`,
		email: t`In emails`,
		"web email": t`On the website and in emails`,
		"": t`Posts and episodes`,
	};
	const apart = groups.has("email") || groups.has("web email") ? groups.size > 1 : false;
	const cards = (some: Package[]) => `<div class="cards">${some.map((one) => card(one, shop, apart ? "h4" : "h3")).join("")}</div>`;
	return `<section id="packages"><h2>${t`Packages`}</h2>${
		apart
			? Object.entries(names)
					.filter(([which]) => groups.has(which))
					.map(([which, name]) => `<h3 class="part-of">${name}</h3>${cards(groups.get(which) ?? [])}`)
					.join("")
			: cards(shop.sold)
	}</section>`;
}

/** What the placements of the packages that say so did lately, together. A package that is on other websites too counts for what it has here. */
function numbers({ site, spots, sold, did, today }: Shop): string {
	const shown = sold.filter((one) => one.history);
	const here = new Set(spots.filter((one) => homeId(one) === site.id).map((one) => one.id));
	const some = [...new Set(shown.flatMap((one) => parts(one.placements).map(Number)))].filter((id) => here.has(id)).flatMap((id) => did.get(id) ?? []);
	const [web, mail] = [some.filter((one) => !one.email), some.filter((one) => one.email)];
	if (some.length === 0) return "";
	const name = (what: string) => (web.length > 0 && mail.length > 0 ? `<h3>${what}</h3>` : "");
	return `<section id="numbers"><h2>${t`The last ${LATELY} days`}</h2>
			${web.length > 0 ? name(t`On the website`) + onPages(web, today) : ""}${mail.length > 0 ? name(t`In emails`) + inEmails(mail) : ""}
		</section>`;
}

const stat = (label: string, many: number) => `<div><dt>${label}</dt><dd>${said(many)}</dd></div>`;
const happened = (some: Lately[]) => t`The first was on ${esc(written(some.map((one) => one.since).sort()[0]))}. It is what happened, not a promise.`;

/** What emails did. Nothing there can say that it was seen, so there is no chart of that. */
function inEmails(some: Lately[]): string {
	const all = (name: "served" | "clicks") => some.reduce((so, one) => so + one[name], 0);
	return `<dl class="stats">${stat(t`Times an ad’s picture was loaded`, all("served"))}${stat(t`Clicks`, all("clicks"))}</dl>
			<p class="hint">${happened(some)} ${esc(told(MAIL_NOTE))}</p>`;
}

function onPages(some: Lately[], today: string): string {
	const all = (name: "requests" | "served" | "seen") => some.reduce((so, one) => so + one[name], 0);
	const days = Array.from({ length: LATELY }, (_, at) => addDays(today, at - LATELY + 1)).map((day) => ({
		day,
		seen: some.reduce((so, one) => so + (one.days.find((each) => each.day === day)?.seen ?? 0), 0),
	}));
	const most = Math.max(...days.map((one) => one.seen));
	const width = 100 / LATELY;
	const tell = ({ day, seen }: (typeof days)[number]) => (seen === 1 ? t`${brief(day)}: seen 1 time` : t`${brief(day)}: seen ${said(seen)} times`);
	return `<dl class="stats">${stat(t`Times a page asked for an ad`, all("requests"))}${stat(t`Ads served`, all("served"))}${stat(t`Ads seen`, all("seen"))}</dl>
			${
				most > 0
					? `<p class="hint" data-day aria-live="polite">${t`Ads seen each day. The most was ${said(most)}.`}</p>
			<svg class="chart" data-chart viewBox="0 0 100 24" preserveAspectRatio="none" role="img" aria-label="${t`Ads seen each day, up to ${said(most)}. The numbers are in the table below.`}">${days
				.map((one, at) => {
					const high = (one.seen / most) * 23;
					return `<g data-said="${esc(tell(one))}"><rect class="catch" x="${(at * width).toFixed(2)}" y="0" width="${width.toFixed(2)}" height="24"/><rect class="bar-of" x="${(at * width + 0.35).toFixed(2)}" y="${(24 - high).toFixed(2)}" width="${(width - 0.7).toFixed(2)}" height="${high.toFixed(2)}"/></g>`;
				})
				.join("")}</svg>
			<p class="ends hint"><span>${brief(days[0].day, false)}</span><span>${brief(today, false)}</span></p>
			<details><summary>${t`The same as a table`}</summary><div class="wide" tabindex="0" role="region" aria-label="${t`Ads seen each day`}"><table><thead><tr><th scope="col">${t`Day`}</th><th scope="col">${t`Seen`}</th></tr></thead><tbody>${days
				.toReversed()
				.map((one) => `<tr><th scope="row">${esc(written(one.day))}</th><td>${said(one.seen)}</td></tr>`)
				.join("")}</tbody></table></div></details>`
					: ""
			}
			<p class="hint">${happened(some)} ${esc(told(NOTE))}</p>`;
}

/** Write an ad and see it in place. The button takes the words along to the request form, where nothing is sent before the sponsor says so. */
function trying(shop: Shop): string {
	const { site, spots, sold: all } = shop;
	// A post alone has no ad to try.
	const sold = all.filter((one) => !isPost(one));
	if (sold.length === 0) return "";
	const kinds = new Map(sold.map((one) => [one.id, kindsOf(one, spots)]));
	const mails = new Map(sold.map((one) => [one.id, emailKindsOf(one, spots)]));
	const both = [...mails.values()].some((one) => one !== null);
	const offered = Object.keys(FORMATS).filter((format) => [...kinds.values()].some((one) => one.formats.includes(format)));
	const pictures = offered.some((format) => format !== "text");
	const first = kinds.get(sold[0].id)?.formats[0] ?? "text";
	const placed = (one: Package, channel?: ChannelKey) =>
		spots
			.filter((spot) => parts(one.placements).includes(String(spot.id)) && (!channel || channelOf(spot) === channel))
			.map((spot) => spot.name)
			.join(", ");
	const where = (one: Package) => {
		if (isWide(one, spots)) return capital(sayWide(one, spots, sitesFrom(site, spots)));
		return placed(one) || t`A post or an episode`;
	};
	const about = Object.fromEntries(
		sold.map((one) => {
			const { formats = [], sizes = [] } = kinds.get(one.id) ?? {};
			const mail = mails.get(one.id);
			return [
				one.id,
				{
					...{ formats, sizes, where: mail && !isWide(one, spots) ? placed(one, "web") : where(one) },
					// A mail app shows an ad as nothing but its picture, so the page draws it in an email.
					...(partOf(one, shop) === "email" && { alone: true }),
					...(mail && { mail: { sizes: mail.sizes, where: placed(one, "email") } }),
				},
			];
		}),
	);
	const field = (name: keyof typeof LIMITS, label: string, example: string) =>
		`<div class="field ${name}"><label for="try-${name}">${label}</label><p class="hint" data-left="${name}">${t`Up to ${LIMITS[name]} characters`}</p>${
			name === "desc"
				? `<textarea id="try-${name}" name="${name}" rows="3" maxlength="${LIMITS[name]}" placeholder="${esc(example)}"></textarea>`
				: `<input id="try-${name}" name="${name}" type="text" maxlength="${LIMITS[name]}" placeholder="${esc(example)}">`
		}</div>`;
	const words = {
		sponsored: t`Your business`,
		title: t`A headline that says what you do`,
		desc: t`One or two sentences on why a reader should care.`,
		ctatext: t`See how it works`,
	};
	const line = (width: number) => `<i style="width: ${width}%"></i>`;
	return `<section id="try"><h2>${t`Try your ad`}</h2>
			<p>${t`Type, and see it as a reader would. Nothing is sent or kept.`}</p>
			<div class="two">
				<form method="get" action="/${site.key}/sponsor" data-try="${esc(JSON.stringify(about))}">
					${
						sold.length > 1
							? `<div class="field"><label for="try-package">${t`Package`}</label><select id="try-package" name="package">${sold.map((one) => `<option value="${one.id}">${esc(one.name)}, ${esc(asking(one))}</option>`).join("")}</select></div>`
							: `<input type="hidden" name="package" value="${sold[0].id}">`
					}
					<div class="field" role="radiogroup" aria-label="${t`Kind of ad`}">${offered
						.map(
							(format) =>
								`<label class="agree"><input type="radio" name="format" value="${format}"${format === first ? " checked" : ""}> <span><b>${esc(told(FORMATS[format]))}</b>: ${told(KINDS[format])}</span></label>`,
						)
						.join("")}</div>
					${field("sponsored", t`Business name`, words.sponsored)}
					${pictures ? `<div class="field picture"><label for="try-picture">${t`Picture`}</label><p class="hint">${t`It stays in your browser. You choose it again when you send your request.`}</p><input id="try-picture" type="file" accept="image/*"></div>` : ""}
					${offered.includes("image") ? field("title", t`Headline`, words.title) : ""}
					${offered.some((format) => format !== "banner") ? field("desc", t`Message`, words.desc) + field("ctatext", t`Link text`, words.ctatext) : ""}
					${both ? `<div class="field" data-mailed hidden><label for="try-mail">${t`Picture for emails`}</label><p class="hint">${t`It stays in your browser. You choose it again when you send your request.`}</p><input id="try-mail" type="file" accept="image/*"></div>` : ""}
					<button>${t`Go on with this ad`}</button>
				</form>
				<div class="stage" data-stage data-format="${first}" data-screen="desktop" data-in="${partOf(sold[0], shop) === "email" ? "email" : "web"}">
					${both ? `<p class="screens" data-channels hidden><button type="button" data-channel="web" aria-pressed="true">${t`On the website`}</button> <button type="button" data-channel="email" aria-pressed="false">${t`In an email`}</button></p>` : ""}
					<p class="screens" data-screens hidden><button type="button" data-width="desktop" aria-pressed="true">${t`Computer`}</button> <button type="button" data-width="phone" aria-pressed="false">${t`Phone`}</button></p>
					<div class="sheet">
						<p class="from" aria-hidden="true"><b>${esc(site.name)}</b><span>${t`An email to its readers`}</span></p>
						<div class="lines" aria-hidden="true"><b></b>${line(100)}${line(92)}</div>
						<div class="spot"><span class="label">${esc(site.label)}</span>
							<div class="shown-ad">
								<div class="its-picture" data-part="picture"><span data-part="empty">${t`Your picture`}</span><img alt="" hidden></div>
								<div class="its-words"><strong data-part="sponsored">${words.sponsored}</strong><b data-part="title">${words.title}</b><span data-part="desc">${words.desc}</span><u data-part="ctatext">${words.ctatext}</u></div>
							</div>
						</div>
						<div class="lines" aria-hidden="true">${line(97)}${line(100)}${line(64)}</div>
					</div>
					<p class="hint">${t`Where:`} <span data-part="where">${esc(where(sold[0]))}</span><span class="on-pages">${t`. The fonts and colors are the website’s own.`}</span></p>
				</div>
			</div>
		</section>`;
}

function card(one: Package, shop: Shop, title: "h3" | "h4"): string {
	const { site, when } = shop;
	const { offer, what, takes, free, rules, pays, renews, about, did } = telling(one, shop);
	const hint = (words: string) => (words ? `<p class="hint">${words}</p>` : "");
	const pages = one.choose
		? `<div class="field"><label for="page-${one.id}">${t`Your page`}</label><select id="page-${one.id}" name="page-${one.id}"><option value="">${t`Choose a page`}</option>${pageNames(
				site,
				parts(one.pages),
			)
				.map(({ key, name }) => {
					const said = when(one, [key]);
					return `<option value="${esc(key)}">${esc(name)}${said ? ` (${esc(said)})` : ""}</option>`;
				})
				.join("")}</select></div>`
		: "";
	return `<form class="box" method="get" action="/${site.key}/sponsor"><input type="hidden" name="package" value="${one.id}">
			<${title}>${esc(one.name)}</${title}><p class="price">${esc(asking(one))}</p>${hint(offer)}${hint(rules)}<p>${what}.</p>${about && `<p>${about}</p>`}
			${hint(free || t`Every day of the next year is free.`)}${hint(takes)}${hint(pays)}${hint(renews)}${hint(did)}${pages}
			<button>${one.offers_until ? t`Make an offer` : t`Ask for this`}</button></form>`;
}

/** What each kind of ad needs, how it goes, and where a sponsor finds what is theirs. */
function knowing(shop: Shop): string {
	const { site, spots, sold } = shop;
	const kinds = sold.flatMap((one) => [kindsOf(one, spots), emailKindsOf(one, spots) ?? []].flat());
	const takes = (format: string) => kinds.some((one) => one.formats.includes(format));
	const sizes = [...new Set(kinds.flatMap((one) => one.sizes))];
	const words = t`business name up to ${LIMITS.sponsored} characters, message up to ${LIMITS.desc}, link text up to ${LIMITS.ctatext}`;
	const file = t`PNG, JPEG, GIF or WebP, up to ${MOST_PICTURE / 1_000_000} MB`;
	const needs: Record<string, string> = {
		text: `${words.charAt(0).toUpperCase()}${words.slice(1)}.`,
		image: t`The same, with a headline up to ${LIMITS.title} characters and a picture: 1200 × 628 is best, at least ${LEAST.width} × ${LEAST.height}, ${SHAPE} times as wide as it is high. ${file}.`,
		banner: t`One good picture, which you cut into each size in the form: ${saySizes(sizes)}. Or a finished file of exactly each size, or twice that for sharp screens. ${file}.`,
	};
	return `${
		kinds.every((one) => one.formats.length === 0)
			? ""
			: `<section id="needs"><details class="part"><summary><h2>${t`What your ad needs`}</h2></summary><dl class="needs">${Object.keys(needs)
					.filter(takes)
					.map((format) => `<dt>${esc(told(FORMATS[format]))}</dt><dd>${esc(needs[format])}</dd>`)
					.join("")}</dl></details></section>`
	}
		<section id="how"><h2>${t`How it goes`}</h2><ol>
			<li>${t`<strong>You ask.</strong> Choose a package and a first day, and write your ad. You need no account, and asking isn’t a purchase.`}</li>
			<li>${t`<strong>${esc(site.name)} answers.</strong> Someone reads every request before anything runs.`}</li>
			<li>${sold.every((one) => partOf(one, shop) === "email") ? t`<strong>Your ad runs.</strong> It loads each time a reader opens an email it is in.` : t`<strong>Your ad runs.</strong> Readers see it under the word “${esc(site.label)}”.`}</li>
			<li>${t`<strong>You see what it did.</strong> Your own page shows it day by day, for as long as you have its link.`}</li>
		</ol></section>
		<section id="yours"><h2>${t`Already a sponsor?`}</h2><p>${t`Your private page has your booking, your ad and its results, and you can approve the ad, ask for a change or write about it there. Open the link you got when you sent your request. If you can’t find it, ask ${esc(site.name)} for it.`}</p></section>`;
}

const STYLE = `
main { max-width: 62rem; }
h1 { font-size: clamp(2rem, 6vw, 3.25rem); letter-spacing: -0.02em; }
.hint a { color: inherit; }
header p:not(.hint, .buttons) { max-width: 40rem; font-size: 1.125rem; }
main > section { margin-block: 3.5rem 0; scroll-margin-top: 1rem; }
main > section > h2 { margin-block-start: 0; font-size: 1.5rem; }
h3, h4 { margin: 0; font-size: 1.125rem; }
.cards + .part-of { margin-block-start: 2rem; }
.part-of { margin-block-end: 0.75rem; }
#numbers h3 { margin-block-end: 0.5rem; }
#numbers p + h3 { margin-block-start: 2rem; }
.bar { display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; max-width: 62rem; margin-inline: auto; padding: 1rem 1.25rem 0; }
.bar a { padding-block: 0.25rem; color: inherit; }
.bar [aria-current] { font-weight: 600; text-decoration: none; }
.bar .last { margin-inline-start: auto; }
.note { max-width: 59.5rem; margin: 1rem auto 0; padding: 0.75rem 1rem; border: 1px solid var(--line); border-radius: 0.5rem; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-block-start: 1.5rem; }
.plain { background: none; color: inherit; box-shadow: inset 0 0 0 1px var(--quiet); }
.stats { display: flex; flex-wrap: wrap; gap: 1rem 3rem; margin-block-end: 1.5rem; }
.stats dd { font-size: 2rem; font-weight: 600; line-height: 1.2; }
.chart { display: block; width: 100%; height: 9rem; border-block-end: 1px solid var(--line); touch-action: pan-y; }
.chart .catch { fill: transparent; }
.chart .bar-of { fill: var(--quiet); }
.chart [data-on] .bar-of { fill: CanvasText; }
.ends { display: flex; justify-content: space-between; margin-block: 0.25rem 0.5rem; }
.two { display: grid; gap: 2rem; align-items: start; }
.two > * { min-width: 0; }
.two form > .field { margin-block-end: 1.25rem; }
label[hidden] { display: none; }
.stage { position: sticky; inset-block-start: 1rem; }
.screens { display: flex; gap: 0.5rem; }
.screens button { padding: 0.375rem 0.875rem; background: none; color: inherit; font-weight: 400; box-shadow: inset 0 0 0 1px var(--line); }
.screens [aria-pressed=true] { font-weight: 600; box-shadow: inset 0 0 0 2px CanvasText; }
.sheet { padding: 1.5rem; margin-block-end: 0.75rem; border: 1px solid var(--line); border-radius: 0.5rem; }
[data-screen=phone] .sheet { max-width: 22.5rem; padding: 1rem; }
.from { display: none; margin: 0 0 1.25rem; padding-block-end: 0.75rem; border-block-end: 1px solid var(--line); }
.from > * { display: block; }
[data-in=email] .from { display: block; }
[data-stage][data-in=email] :is(.label, .on-pages) { display: none; }
.lines { display: grid; gap: 0.625rem; }
.lines > * { height: 0.625rem; border-radius: 0.25rem; background: var(--line); opacity: 0.5; }
.lines > b { width: 60%; height: 1.25rem; margin-block-end: 0.25rem; }
.spot { margin-block: 1.5rem; padding: 0.75em 1em; border: 1px solid currentColor; }
.spot .label { display: block; font-size: 0.8em; }
.shown-ad { display: flex; flex-wrap: wrap; gap: 0.75em 1em; margin-block-start: 0.25em; }
.its-picture { position: relative; display: grid; place-items: center; flex: 1 1 10em; max-width: 20em; aspect-ratio: 1.91; overflow: hidden; background: light-dark(#eee, #333); }
.its-picture img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.its-picture [hidden] { display: none; }
.its-words { flex: 2 1 12em; min-width: 0; }
.its-words > * { display: block; }
[data-stage][data-format=text] :is(.its-picture, [data-part=title]), [data-stage][data-format=banner] .its-words { display: none; }
[data-stage][data-format=banner] .its-picture { flex: 0 1 auto; max-width: 100%; }
[data-stage][data-format=banner] .spot { padding: 0; border: 0; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: 1rem; }
.cards .box { display: flex; flex-direction: column; margin: 0; padding: 1.25rem; }
.cards .field { margin-block-end: 1rem; }
.cards button { align-self: start; margin-block-start: auto; }
.price { font-size: 1.5rem; font-weight: 600; }
.needs { grid-template-columns: 1fr; }
section > .part { margin-block: 0; }
.needs dt { color: inherit; font-weight: 600; }
.needs dd { margin-block-end: 0.75rem; max-width: 44rem; }
ol { max-width: 44rem; padding-inline-start: 1.25rem; }
li { margin-block-end: 0.5rem; }
#yours p, #numbers > .hint:not(.ends) { max-width: 44rem; }
@media (min-width: 52rem) { .two { grid-template-columns: 2fr 3fr; gap: 3rem; } }
@media print { .bar, .note, .buttons, #try, button { display: none; } }
`;
