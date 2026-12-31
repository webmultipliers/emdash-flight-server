/** What every page for sponsors and readers is written in: its head, its look and a site's own, and escaping. Pure, but for the word its script runs by. */

import { newKey } from "./links.ts";
import { IMAGE_KEY } from "./limits.ts";
import { COLOR, type Site } from "./sites.ts";
import { stylesOf } from "./styles.ts";
import { direction, language, scripted } from "./words.ts";

export const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

/** Typed words as paragraphs. */
export const paragraphs = (words: string): string =>
	words
		.split(/\n\s*\n/)
		.filter((one) => one.trim() !== "")
		.map((one) => `<p>${esc(one.trim()).replaceAll("\n", "<br>")}</p>`)
		.join("");

/** The color a button's words are read best in, on another one. */
function over(color: string): string {
	const [red, green, blue] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	// Where black and white are as easy to read as each other.
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.179 ? "#000" : "#fff";
}

/** A site's own look. Its values are checked again here, because a backup can bring any. */
function look(site: Site | undefined): { style: string; own: string; icon: string; logo: string } {
	const color = site && COLOR.test(site.color) ? site.color : "";
	const own = stylesOf(site);
	const file = site && IMAGE_KEY.test(site.logo) ? `/v1/image/${esc(site.logo)}` : "";
	return {
		style: color ? `:root { --brand: ${color}; --over: ${over(color)}; } @media screen { body { border-block-start: 0.375rem solid var(--brand); } }` : "",
		// In an element of its own, so that a mistake in it ends there.
		own: own && `<style>${own}</style>`,
		icon: file ? `<link rel="icon" href="${file}">` : "",
		logo: file ? `<p class="logo"><img src="${file}" alt="${esc(site?.name ?? "")}"></p>` : "",
	};
}

/** What shows where a link to a page is shared. Nothing in it is this product's. A picture's address has to be a whole one. */
function sharing(title: string, { about, server }: { about: string; server: string }, site: Site | undefined): string {
	const [large, small] = [site?.share_image ?? "", site?.logo ?? ""].map((key) => (IMAGE_KEY.test(key) ? key : ""));
	const file = large || small;
	const words = about.replace(/\s+/g, " ").trim();
	const told: [property: string, content: string][] = [
		["type", "website"],
		["title", title],
		["site_name", site?.name ?? ""],
		["description", words.length > MOST_ABOUT ? `${words.slice(0, MOST_ABOUT).replace(/\s+\S*$/, "")}…` : words],
		["image", file && `${server}/v1/image/${file}`],
		["image:alt", file && (site?.name ?? "")],
	];
	return `${told.map(([name, content]) => (content ? `<meta property="og:${name}" content="${esc(content)}">` : "")).join("")}<meta name="twitter:card" content="${large ? "summary_large_image" : "summary"}">`;
}
/** As much of a description as is shown where a link is. */
const MOST_ABOUT = 200;

export const say = (code: number, title: string, words: string): Response => page(code, title, `<h1>${esc(title)}</h1><p>${esc(words)}</p>`);

/** What a page has beyond the plain ones: its own styles and script, and what surrounds its main part. */
export interface Extra {
	/** What goes in its head, as HTML. */
	head?: string;
	/** For a page anyone may pass on: what it is about, as typed, and the address it was opened at. Never for a page whose address is its key. */
	shared?: { about: string; server: string };
	/** The websites that may show it as a part of one of their pages. Never for a page whose address is its key. What it leads to opens in the whole window. */
	framed?: string[];
	style?: string;
	script?: string;
	before?: string;
	after?: string;
}

/** The body is escaped by whoever wrote it. A script runs only when it is ours, by a word made for each answer. */
export function page(
	code: number,
	title: string,
	body: string,
	site?: Site,
	{ head = "", shared, framed = [], style: more = "", script = "", before = "", after = "" }: Extra = {},
): Response {
	const once = script && newKey();
	const { style, own, icon, logo } = look(site);
	// Checked again here, because a backup can bring any.
	const names = framed.filter((one) => /^[a-z0-9.-]+(:\d+)?$/i.test(one));
	const hosts = [...new Set(names.flatMap((one) => [one, one.startsWith("www.") ? one.slice(4) : `www.${one}`]))];
	return new Response(
		`<!doctype html>
<html lang="${language()}" dir="${direction()}"${script && language() !== "en" ? ` data-words="${esc(scripted())}"` : ""}>
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<meta name="robots" content="noindex">
		<title>${esc(title)}</title>
		${icon}${hosts.length > 0 ? '<base target="_top">' : ""}${head}${shared ? sharing(title, shared, site) : ""}
		<style>${STYLE}${more}${style}</style>${own}
	</head>
	<body>
		${before}<main>${logo}${body}</main>${after}${script && `<script nonce="${once}">${script}</script>`}
	</body>
</html>
`,
		{
			status: code,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Content-Security-Policy": `default-src 'none'; ${script && `script-src 'nonce-${once}'; `}style-src 'unsafe-inline'; media-src 'self'; img-src 'self'${script && ` blob:; connect-src 'self'`}; frame-src 'self'; form-action 'self'; frame-ancestors ${hosts.join(" ") || "'none'"}; base-uri 'none'`,
				// A private page's address goes to no other website.
				"Referrer-Policy": "same-origin",
				"X-Content-Type-Options": "nosniff",
			},
		},
	);
}

const STYLE = `
:root { color-scheme: light dark; --brand: CanvasText; --over: Canvas; --line: light-dark(#c9c9c9, #555); --quiet: light-dark(#595959, #b3b3b3); --wrong: light-dark(#b3261e, #ffb4ab); }
* { box-sizing: border-box; }
body { margin: 0; background: Canvas; color: CanvasText; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
main { max-width: 40rem; margin-inline: auto; padding: 3rem 1.25rem 4rem; }
header { margin-block-end: 2rem; }
h1 { margin: 0 0 0.75rem; font-size: 2rem; line-height: 1.2; }
h2 { margin: 2rem 0 0.5rem; font-size: 1.25rem; line-height: 1.3; }
p { margin: 0 0 0.75rem; }
fieldset { min-width: 0; margin: 0 0 2rem; padding: 0; border: 0; }
legend { padding: 0; margin-block-end: 0.5rem; font-size: 1.25rem; font-weight: 600; }
.field { margin-block-end: 1.25rem; }
form > .field { margin-block-end: 2rem; }
.field label { display: block; font-weight: 600; }
pre { margin: 0; padding: 0.75rem 1rem; overflow-x: auto; border-radius: 0.375rem; background: light-dark(#f3f3f3, #262626); font-size: 0.875rem; }
.hint { color: var(--quiet); font-size: 0.9375rem; }
tr:has(+ tr > .said) > * { border: 0; padding-block-end: 0; }
td.said { text-align: start; }
.field .hint, .field .problem { margin: 0; }
input:not([type=radio], [type=checkbox]), select, textarea { display: block; width: 100%; margin-block-start: 0.25rem; padding: 0.625rem; border: 1px solid var(--quiet); border-radius: 0.375rem; background: Field; color: FieldText; font: inherit; }
input[type=date] { max-width: 14rem; }
input:is([type=url], [type=email]) { direction: ltr; }
textarea, .ad p { unicode-bidi: plaintext; }
[aria-invalid=true] { border-color: var(--wrong) !important; }
.package { display: flex; gap: 0.75rem; padding: 1rem; margin-block-end: 0.75rem; border: 1px solid var(--line); border-radius: 0.5rem; cursor: pointer; }
.package:has(:checked) { border-color: CanvasText; box-shadow: inset 0 0 0 1px CanvasText; }
.package input { flex: none; width: 1.125rem; height: 1.125rem; margin: 0.1875rem 0 0; }
.package > span { flex: 1; min-width: 0; }
.package > span > span { display: block; }
.package .named { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 0.75rem; }
.problem { color: var(--wrong); font-weight: 600; }
.box, .ad { padding: 1rem; border: 1px solid var(--line); border-radius: 0.5rem; }
.box { margin-block-end: 1rem; }
.box h2, .box h3 { margin-block-start: 0; }
.needs, .talk ol { padding: 0; list-style: none; }
.talk li { padding-block: 0.75rem; border-block-start: 1px solid var(--line); }
.talk li p { margin-block: 0 0.25rem; overflow-wrap: anywhere; }
.needs li { display: grid; grid-template-columns: 5rem 1fr; gap: 0.75rem; padding-block: 0.375rem; }
.box > :last-child, .ad > :last-child { margin-block-end: 0; }
.ad { margin-block-end: 0.75rem; }
.ad :is(img, video) { display: block; max-width: 100%; height: auto; margin-block-end: 0.75rem; }
.ad audio { display: block; width: 100%; margin-block-end: 0.75rem; }
.ad + figure { margin: 0 0 0.75rem; }
.ad + figure img { display: block; max-width: 100%; height: auto; max-height: 20rem; }
.dark { padding: 1rem; border-radius: 0.5rem; background: #14181a; color: #fff; }
.ad iframe { display: block; max-width: 100%; border: 0; margin-block-end: 0.75rem; color-scheme: light; }
.quote > * { display: block; }
[hidden] { display: none !important; }
.terms { max-height: 16rem; overflow-y: auto; }
.agree { display: flex; gap: 0.75rem; cursor: pointer; }
.agree input { flex: none; width: 1.125rem; height: 1.125rem; margin: 0.1875rem 0 0; }
.field .agree { display: flex; font-weight: 400; }
.agree + .agree { margin-block-start: 0.5rem; }
form:not(:has([data-post]:checked)) .brief, form:not(:has([data-both]:checked)) .for-mail, form:has([data-both]:checked) .not-mail, form:has([data-alone]:checked) :is(.kinds, .picture, .alt, .title, .desc, .ctatext, .for-ad), form:not(:has([data-alone]:checked)) .for-post, form:has([name=format][value=text]:checked) :is(.picture, .alt, .title, .for-image), form:has([name=format][value=banner]:checked) :is(.title, .desc, .ctatext, .for-image), form:has([name=format][value=image]:checked) .for-banner { display: none; }
.unseen { position: absolute; inset-inline-start: -999rem; }
button { padding: 0.75rem 1.5rem; border: 0; border-radius: 0.375rem; background: var(--brand); color: var(--over); font: inherit; font-weight: 600; cursor: pointer; }
.button { display: inline-block; padding: 0.75rem 1.5rem; border-radius: 0.375rem; background: var(--brand); color: var(--over); font-weight: 600; text-decoration: none; }
:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
.wide { overflow-x: auto; margin-block-end: 0.75rem; }
.daily { display: block; width: 100%; height: 8rem; border-block-end: 1px solid var(--line); }
.daily .of { fill: color-mix(in srgb, CanvasText 45%, Canvas); }
.daily .in { fill: CanvasText; }
.daily + .ends { display: flex; justify-content: space-between; margin-block: 0.25rem 0.75rem; }
.verdicts { padding: 0; list-style: none; font-size: 1.125rem; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0.5rem 0.5rem 0.5rem 0; border-block-end: 1px solid var(--line); text-align: end; }
th { font-weight: 400; overflow-wrap: normal; }
th:first-child { text-align: start; }
thead th, .total > * { font-weight: 600; }
dl { display: grid; grid-template-columns: fit-content(8rem) 1fr; gap: 0.25rem 1.5rem; margin: 0; }
dt { color: var(--quiet); }
dd { margin: 0; }
section { margin-block-end: 2rem; }
details { margin-block: 0.75rem; }
button.quiet, .button.quiet { border: 1px solid var(--quiet); background: none; color: inherit; }
.mine, .own { display: grid; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); gap: 0.75rem; margin: 0.5rem 0 1rem; padding: 0; list-style: none; }
.mine label { display: flex; gap: 0.5rem; align-items: center; padding: 0.5rem; border: 1px solid var(--line); border-radius: 0.375rem; font-weight: 400; cursor: pointer; }
.mine label:has(:checked) { border-color: CanvasText; box-shadow: inset 0 0 0 1px CanvasText; }
.mine img, .own img { display: block; width: 100%; height: 5rem; object-fit: contain; }
.mine span { flex: 1; min-width: 0; }
.own li { display: flex; flex-direction: column; gap: 0.5rem; justify-content: space-between; padding: 0.5rem; border: 1px solid var(--line); border-radius: 0.375rem; font-size: 0.875rem; }
.own button { padding: 0.5rem 0.75rem; width: 100%; }
.waiting { margin-block-start: 2.5rem; }
summary { cursor: pointer; text-decoration: underline; }
details[open] > summary { margin-block-end: 1rem; }
.part > summary { text-decoration: none; }
.part { margin-block: 1.75rem; }
.more { margin-block: 0 1.5rem; }
.part > summary > :is(h2, h3) { display: inline; }
.logo { margin-block-end: 1.5rem; }
.logo img { display: block; max-width: 14rem; max-height: 4rem; }
@media (prefers-color-scheme: dark) { .logo img { padding: 0.5rem; border-radius: 0.375rem; background: #fff; } }
.printed { display: none; }
@media print {
	:root { color-scheme: light; }
	body { font-size: 0.8125rem; }
	main { max-width: none; padding: 0; }
	header { margin-block-end: 1rem; }
	h1 { font-size: 1.5rem; }
	h2 { margin-block-start: 1rem; break-after: avoid; }
	a { color: inherit; }
	th, td { padding-block: 0.1875rem; }
	tr, .ad, .box { break-inside: avoid; }
	.ad img { max-height: 10rem; }
	.wide { overflow: visible; }
	.logo img { padding: 0; }
	.hint { font-size: 0.75rem; }
	.shown { display: none; }
	.printed { display: block; }
}
`;
