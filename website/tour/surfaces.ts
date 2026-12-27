/**
 * The pages of the tour: what the made-up server answered (story.ts), made safe to stand on a public website.
 * A page keeps its words and its look. What it loses is every way to send, pay or sign in, every private key,
 * and every address outside the tour. The build stops when a page no longer says what the tour says about it.
 */

import { drawn } from "./admin.tsx";
import { SERVER, tell, type Told } from "./story.ts";

export type Surface = "kit" | "shop" | "asked" | "proposed" | "agreed" | "pay" | "results" | "booking" | "invoice" | "overview" | "test";

/** The stop that shows each page, for a link from one page to another. */
const SHOWN_AT: Record<Surface, string> = {
	...{
		kit: "offer",
		shop: "ask",
		asked: "ask",
		proposed: "agree",
		agreed: "agree",
		pay: "agree",
		results: "prove",
		booking: "settle",
		invoice: "settle",
		overview: "run",
		test: "run",
	},
};

/** Which page an address of the made-up server is, if the tour has it. */
function pageAt(url: URL): Surface | null {
	const path = url.pathname.replace(/\/$/, "") || "/";
	if (path === "/" || path === "/media-kit") return "kit";
	if (/^\/[a-z-]+\/sponsor$/.test(path)) return "shop";
	if (/^\/[a-z-]+\/sponsor\/[a-f0-9]{32}$/.test(path))
		return url.searchParams.has("agreement") ? (url.searchParams.has("words") ? null : "agreed") : url.searchParams.has("summary") ? null : "booking";
	if (/^\/results\//.test(path)) return "results";
	if (/^\/proposal\//.test(path)) return "proposed";
	if (/^\/invoice\//.test(path)) return "invoice";
	return null;
}

/** Where the website is, as site.ts has it. Not read from there, because that reads every guide. */
const BASE = "/emdash-flight-server/";

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";

/** One page, with nothing left in it that leads out of the tour or does anything. */
function safe({ html, path }: Told, name: Surface): string {
	const at = new URL(path, SERVER);
	// A page of the tour runs nothing: what a script would add is in the playground. Taken out until none is left, so that no part of one can join another.
	let bare = html;
	for (let was = ""; was !== bare; ) {
		was = bare;
		bare = bare.replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, "");
	}
	return (
		bare
			.replace(/<meta[^>]*http-equiv[^>]*>/gi, "")
			.replace(/<head>/, `<head><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="robots" content="noindex">`)
			.replace(/<title>([\s\S]*?)<\/title>/, "<title>Made-up tour: $1</title>")
			// A form keeps its fields and its button, and sends nothing: this method does nothing outside a dialog.
			.replace(/<form\b([^>]*)>/g, (_, rest: string) => `<form${rest.replace(/\s(?:action|method|enctype)="[^"]*"/g, "")} method="dialog">`)
			.replace(/<a\b([^>]*?)\shref="([^"]*)"([^>]*)>/g, (whole, before: string, href: string, after: string) => {
				if (href.startsWith("#")) return whole;
				const to = new URL(href.replace(/&(?:amp|#38);/g, "&"), at);
				const page = to.origin === SERVER ? pageAt(to) : null;
				if (page === name) return `<a${before} href="#"${after}>`;
				return page ? `<a${before} href="${BASE}tour/${SHOWN_AT[page]}" target="_top"${after}>` : `<a${before} role="link" aria-disabled="true"${after}>`;
			})
			// A private link is its own key. None was ever real, and none is printed.
			.replace(/\b[a-f0-9]{32}\b/g, "a-private-key")
	);
}

/** What a drawing in a page calls its own language. It is a name, and nothing is asked there. */
const NAMESPACE = "www.w3.org";

/** What has to be true of a page of the tour, whatever its words become. */
function check(name: Surface, html: string, markers: string[]): void {
	const wrong: string[] = [];
	if (html.length < 2000) wrong.push("is empty");
	for (const marker of markers) if (!html.includes(marker)) wrong.push(`no longer says “${marker}”`);
	if (/<script\b/i.test(html)) wrong.push("has a script");
	if (/<form\b(?![^>]*method="dialog")/i.test(html) || /\saction="/i.test(html)) wrong.push("has a form that can be sent");
	for (const [, , value] of html.matchAll(/\s(src|href|srcset|poster)="([^"]*)"/g))
		if (!/^(#|data:)/.test(value) && !value.startsWith(`${BASE}tour/`)) wrong.push(`leads or loads outside the tour: ${value}`);
	if (/url\(\s*["']?(?!data:)[a-z/]/i.test(html) || /@import/i.test(html)) wrong.push("loads something in its styles");
	for (const [host] of html.matchAll(/\b[\w.-]+@[\w-]+(?:\.[\w-]+)+\b/g))
		if (!host.endsWith(".example")) wrong.push(`has an address that isn't made up: ${host}`);
	for (const [, host] of html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi))
		if (!host.endsWith(".example") && host !== "example.com" && host !== NAMESPACE) wrong.push(`names a real website: ${host}`);
	if (/\b[a-f0-9]{32}\b/.test(html)) wrong.push("prints a private key");
	if (wrong.length > 0) throw new Error(`The tour's page “${name}” ${wrong.join(", and ")}.`);
}

async function make() {
	const { facts, pages, screens, talk } = await tell();
	const money = facts.price;
	const says: Record<Surface, string[]> = {
		kit: [facts.site, facts.pack, money],
		shop: [facts.site, facts.pack, money],
		asked: [facts.sponsor, facts.pack, money],
		proposed: [facts.sponsor, `${facts.share}%`, money],
		agreed: [facts.site, `${facts.share}%`, money, "Dana Whetstone"],
		pay: [`Pay ${money}`, "on a page of Stripe"],
		results: [facts.sponsor, facts.got, facts.served.toLocaleString("en-US"), facts.seen.toLocaleString("en-US")],
		booking: [facts.pack, facts.got, "Paid. Thank you."],
		invoice: [facts.invoice, facts.sponsor, money, "Paid or covered by credit before"],
		overview: ["Live now", facts.sponsor, `${facts.share}%`],
		test: [facts.sponsor, `Shows ${facts.share}% of the time`],
	};
	const told: Record<Surface, Told> = {
		...pages,
		overview: { path: "/_emdash/admin/plugins/flight/overview", html: drawn("Overview", screens.overview) },
		test: { path: "/_emdash/admin/plugins/flight/test", html: drawn("Test a request", screens.test) },
	};
	const made = {} as Record<Surface, string>;
	for (const name of Object.keys(says) as Surface[]) {
		made[name] = safe(told[name], name);
		check(name, made[name], says[name]);
	}
	return { facts, talk, pages: made };
}

let once: ReturnType<typeof make> | undefined;
/** The tour, made once for a build. */
export const tour = (): ReturnType<typeof make> => (once ??= make());
