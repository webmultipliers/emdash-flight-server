/** What the website's pages share: the documents as they are in the repository, and what is said about each. */

import { execFileSync } from "node:child_process";

import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";
import { JSDOM } from "jsdom";

import { readDocs } from "../src/docs.ts";
import { UPSTREAM } from "../src/flight/updates.ts";
import type { Tiers } from "./cost.ts";

export const NAME = "Flight";
/** What it is, for whoever meets the name first here. */
export const WHAT = "an ad server built with EmDash and Cloudflare";
export const REPOSITORY = `https://github.com/${UPSTREAM}`;
export const DEPLOY = `https://deploy.workers.cloudflare.com/?url=${REPOSITORY}`;
/** Shows Google Search Console that the website is the project's. Google looks for it again now and then, so it stays. */
export const GOOGLE = "eK-o0lqYZa0ZitPuKr8tAQdRqp9se1UOeDwaGeYfAms";
export const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
/** A page's whole address, for search engines and for whoever shares it. */
export const whole = (path: string): string => new URL(BASE + path, import.meta.env.SITE).href;

export const documents = await readDocs(`${BASE}docs/`);

/** Where a document is in the repository. */
export const fileOf = (name: string): string => (name === "readme" || name === "changelog" ? `${name.toUpperCase()}.md` : `docs/${name}.md`);

export const plain = (html: string): string => (JSDOM.fragment(html).textContent ?? "").replace(/\s+/g, " ").trim();

/** What a guide is about, for a search result and the list of guides, where its first words need the rest of the page to be understood. */
const ABOUT: Record<string, string> = {
	accounting: "Write invoices for sponsorships, share the money with partners, and make files for QuickBooks Online and Xero.",
	ai: "Connect Claude, ChatGPT or another AI app to your ad server, and ask it for reports, answers and draft bookings.",
	client: "Ask the ad server for an ad from an app, a server or a page without its script, and draw it yourself.",
	compare:
		"A self-hosted alternative to Revive Adserver, Broadstreet and Sponsy for direct sponsorships: what each does, and when another is the better choice.",
	connections: "Send news of requests and orders to your team’s chat or customer list, and let a spreadsheet read your numbers.",
	emails: "Which emails the server sends to you and to your sponsors, when, and how to set them up.",
	implementation: "Put ads on any website with one script and one empty element, and style them as your own.",
	importing: "Bring your bookings from a spreadsheet, Google Ad Manager, Revive Adserver or Paved, and look at everything before you import it.",
	payments: "Let sponsors pay you directly by card through your own Stripe account, or by invoice. No commission is taken.",
	readme: "Install a free, self-hosted ad server for direct sponsorships in your own Cloudflare account.",
	scaling: "What one ad asks of a self-hosted ad server on Cloudflare, what was measured, and the steps that let it serve more readers.",
	selling: "Sell sponsorships on your website: packages with prices, a page where sponsors ask for a week, proposals and a media kit.",
	tour: "One sponsorship in eleven screens of the admin, from the first pitch to the day the sponsor books again.",
};

/** The title of a guide in search results, as someone would look for it who doesn't know the product. Its short name stays in the menus. */
const SEARCHED: Record<string, string> = {
	accounting: "Invoices, partner shares and accounting files for sponsorships",
	admin: "The admin of your ad server, screen by screen",
	ads: "Ten kinds of sponsored ad, and what each needs",
	ai: "Connect an AI app to your ad server with MCP",
	api: "Ad server API for bookings and reports",
	backup: "Back up or move your ad server",
	bookings: "Run a sponsorship from request to results",
	changelog: "What changed in each version",
	client: "Show ads in an app, without a script",
	compare: "Alternatives to Sponsy, Broadstreet and Revive Adserver",
	connections: "Connect your ad server to chat, a CRM or a spreadsheet",
	consent: "Which sponsored ads need a reader’s consent",
	costs: "What a self-hosted ad server costs",
	"email-ads": "Sell and show ads in the emails you send",
	emails: "Set up emails to you and your sponsors",
	"ghost-and-emdash": "Show sponsors’ ads on Ghost or EmDash",
	implementation: "Put ads on any website with one script",
	importing: "Import bookings from Google Ad Manager or Revive Adserver",
	never: "Promises this ad server keeps to sponsors and readers",
	network: "Sell and run ads across a network of websites",
	"own-domain": "Use your own domain for your ad server",
	payments: "Take sponsorship payments with Stripe",
	privacy: "What the ad server keeps about readers and sponsors",
	readme: "Install a self-hosted ad server on Cloudflare",
	scaling: "How a self-hosted ad server on Cloudflare scales",
	selling: "Set up sponsorship packages, prices and a media kit",
	start: "Sell your first ad on your own website",
	tour: "One sponsorship in eleven screens",
	traffic: "Keep bots and fake views out of your ad numbers",
	updating: "Update your ad server, or go back a version",
	wordpress: "Show sponsors’ ads on WordPress",
};
export const searched = (name: string): string => SEARCHED[name] ?? documents[name].title;

const git = (...args: string[]): string => execFileSync("git", args, { encoding: "utf8" }).trim();
/** A copy of only the newest commit would say that everything changed in it. */
const hasHistory = git("rev-parse", "--is-shallow-repository") === "false";
/** The day a document last changed, or nothing where that can't be known. */
export const changed = (name: string): string | undefined =>
	(hasHistory && git("log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d", "--", fileOf(name))) || undefined;

/** The guide as it is written, with links that work outside the repository. */
export function markdownOf(name: string, text: string): string {
	const from = new URL(fileOf(name), "https://repository.example/");
	const to = (address: string, raw: boolean): string => {
		if (/^(?:[a-z]+:|#)/i.test(address)) return address;
		const { pathname, hash } = new URL(address, from);
		const guide = Object.keys(documents).find((one) => `/${fileOf(one)}` === pathname);
		if (guide) return `${whole(`docs/${guide}.md`)}${hash}`;
		return raw ? `https://raw.githubusercontent.com/${UPSTREAM}/main${pathname}` : `${REPOSITORY}/blob/main${pathname}${hash}`;
	};
	return text
		.split(/(^```[\s\S]*?^```)/m)
		.map((part, at) =>
			at % 2 === 1
				? part
				: part
						.replace(/(!?)\]\(([^)\s]+)\)/g, (_, _bang, address: string) => `](${to(address, /\.(?:png|webp)$/.test(address))})`)
						.replace(/\b(src|srcset)="([^"]+)"/g, (_, attribute: string, address: string) => `${attribute}="${to(address, true)}"`),
		)
		.join("");
}

const PICTURES = Object.values(import.meta.glob<ImageMetadata>("../docs/**/*.png", { import: "default", eager: true }));
/** The pictures of a guide, smaller, and no larger than a phone needs on a phone. Each says its height, so that nothing jumps as it comes. */
export async function pictured(html: string): Promise<string> {
	const parts = await Promise.all(
		html.split(/(<(?:img|source)\b[^>]*>)/).map(async (tag) => {
			const [, attribute, address] = /^<(?:img|source)\b[^>]*?\b(src|srcset)="([^"]*)"/.exec(tag) ?? [];
			const picture = PICTURES.find(({ src }) => src === address);
			if (!picture) return tag;
			const widths = [480, 800, 1200].filter((one) => one < picture.width);
			const { src, srcSet } = await getImage({
				src: picture,
				format: "webp",
				quality: 85,
				widths: [...widths, picture.width],
				width: picture.width,
				height: picture.height,
			});
			const sizes = `srcset="${srcSet.attribute}" sizes="(max-width: 48rem) 92vw, 44rem"`;
			if (attribute === "srcset") return tag.replace(/srcset="[^"]*"/, sizes);
			const shown = Number(/\bwidth="(\d+)"/.exec(tag)?.[1]);
			const height = shown && !/\bheight=/.test(tag) ? ` height="${Math.round((shown * picture.height) / picture.width)}"` : "";
			return tag.replace(/src="[^"]*"/, `src="${src}" ${sizes}${height}`);
		}),
	);
	return parts.join("");
}

/** What a document is about: that, or whole sentences of its first paragraph, as many as a search result shows. */
export function about(name: string): string {
	if (name in ABOUT) return ABOUT[name];
	const first = plain(/<p>(.*?)<\/p>/s.exec(documents[name].html)?.[1] ?? "");
	let said = "";
	for (const sentence of first.split(/(?<=[.?!]) /)) {
		if (said && sentence.endsWith(":")) break;
		if (said && said.length + sentence.length > 160) break;
		said = `${said} ${sentence}`.trim();
	}
	return said;
}

/** A part of the README by its title's address, without the title. The build stops when it is gone. */
export function part(slug: string): string {
	const found = new RegExp(`<h2 id="${slug}"[^>]*>.*?</h2>(.*?)(?=<h2 |$)`, "s").exec(documents.readme.html)?.[1];
	if (!found) throw new Error(`README.md has no part "${slug}" any more, and the website shows it.`);
	return found;
}

/** What the README opens with, and its picture of the admin. */
export function opening() {
	const { html } = documents.readme;
	const claim = /^\s*<p><strong>(.*?)<\/strong>/s.exec(html);
	const picture = /<img [^>]*?src="([^"]*overview[^"]*)"/.exec(html);
	if (!claim || !picture) throw new Error("README.md doesn't open with a claim, or has no picture of the Overview any more, and the website shows them.");
	return { claim: plain(claim[1]), picture: picture[1] };
}

/** The numbers of a part of the README, so that the home page never says older ones. */
export function costs() {
	const said = plain(part("what-it-costs"));
	const find = (what: RegExp) => {
		const found = what.exec(said)?.[1];
		if (!found) throw new Error(`README.md doesn't say ${what} under "What it costs" any more, and the website shows it.`);
		return found;
	};
	return {
		free: find(/about ([\d,]+) ads a day/),
		paid: find(/about ([\d.]+ million) ads a month/),
		more: `${Math.round(Number(find(/another million cost about \$([\d.]+\d)/)) * 100)} cents`,
		until: find(/up to about ([\d.]+ million)/),
	};
}

/** The steps of the price, from the table docs/costs.md begins with, for the calculator. The build stops when it says them another way. */
export function tiers(): Tiers {
	const said = plain(documents.costs.html.replace(/<\/t[dh]>/g, " | "));
	const find = (what: RegExp): number => {
		const found = what.exec(said)?.[1];
		if (!found) throw new Error(`docs/costs.md doesn't say ${what} in its first table any more, and the calculator needs it.`);
		return Number(found.replaceAll(",", ""));
	};
	const day = find(/Up to about ([\d,]+) ads a day \| Nothing/);
	return {
		day,
		free: day * 30,
		fee: find(/Up to about [\d.]+ million ads a month \| \$([\d.]+) a month/),
		paid: Math.round(find(/Up to about ([\d.]+) million ads a month \|/) * 1_000_000),
		more: find(/Up to about [\d.]+ million a month \| \$([\d.]+) more/),
		until: Math.round(find(/Up to about ([\d.]+) million a month \|/) * 1_000_000),
		beyond: find(/More than that \| \$([\d.]+) more/),
	};
}

/** The guides by what someone came to do. One that no group names is in the last. */
const GROUPS: [string, string[]][] = [
	["Start", ["start", "tour", "readme", "network", "compare", "never", "costs"]],
	["Sell", ["selling", "bookings", "traffic", "payments", "accounting", "emails"]],
	["Put ads on your website", ["ads", "wordpress", "ghost-and-emdash", "implementation", "client", "email-ads"]],
	["Look after your readers", ["consent", "privacy"]],
	["Connect other programs", ["importing", "connections", "api", "ai"]],
	["Run your server", ["admin", "own-domain", "backup", "updating", "scaling", "changelog"]],
];
export const groups = GROUPS.map(([title, names], at) => ({
	title,
	/** Its address on the page of all guides. */
	key: title.toLowerCase().replaceAll(" ", "-"),
	names: [
		...names.filter((name) => name in documents),
		...(at === GROUPS.length - 1 ? Object.keys(documents).filter((name) => !GROUPS.some(([, some]) => some.includes(name))) : []),
	],
}));
