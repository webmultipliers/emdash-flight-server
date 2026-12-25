/**
 * Look at one page of a website for its script and slots, as the first-run
 * guide asks (screens/guide.ts). It reads what the web server sends, so what a
 * page adds later with JavaScript isn't seen: a request for an ad is the proof.
 */

import { startOf } from "./body.ts";
import type { Placement } from "./store.ts";
import { allows, homeOf, type Site } from "./sites.ts";
import type { Page } from "./pages.ts";
import { isMarked } from "./positions.ts";
import { topicsIn } from "./topics.ts";

/** How long a page may take, in milliseconds, and how much of it is read, in characters. */
const TIME_LIMIT = 10000;
const MOST = 2_000_000;

export interface Checked {
	/** The address the page ended up at. */
	page: string;
	/** What to put right, or nothing. */
	problems: string[];
}

/** What is wrong with a page as it was sent. Pure. */
export function faults(html: string, site: Site, placements: Placement[], server: string): string[] {
	// What is commented out isn't on the page, and scripts write a slash as \/.
	const text = html.replace(/<!--[\s\S]*?-->/g, "").replaceAll("\\/", "/");
	const problems: string[] = [];

	// Its address wherever it stands: plugins that delay scripts move it to an attribute of their own.
	const scripts = [...text.matchAll(/((?:https?:)?\/\/[^\s"'<>/]+)\/([a-z][a-z0-9-]*)\/flight\.js/g)].map(([, origin, key]) => ({
		host: origin.replace(/^(https?:)?\/\//, ""),
		key,
	}));
	// Its script works at each address the server has. The one to copy has the site's own.
	const hosts = [new URL(server).host, site.address];
	const own = `${homeOf(site, server)}/${site.key}/flight.js`;
	if (scripts.length === 0)
		problems.push("The script isn’t on this page. Paste it in the page’s code, or in your theme’s header or footer so that every page has it.");
	else if (!scripts.some((one) => hosts.includes(one.host) && one.key === site.key)) {
		const [found] = scripts;
		problems.push(
			hosts.includes(found.host)
				? `The page has another site’s script, “${found.key}”. This site’s is ${own}.`
				: `The page’s script comes from another address, ${found.host}. This site’s is ${own}.`,
		);
	}

	const marked = [...text.matchAll(/\sdata-flight\s*=\s*["']?([^\s"'>]+)/g)].map(([, key]) => key);
	const its = placements.filter((one) => one.site_id === site.id);
	const unknown = [...new Set(marked)].filter((key) => !its.some((one) => one.key === key));
	if (unknown.length > 0) problems.push(`The page has a slot for “${unknown[0].slice(0, 40)}”, which isn’t the key of a placement on ${site.name}.`);
	// One that goes next to an element needs no slot.
	const waiting = its.filter((one) => one.enabled && isMarked(one));
	if (
		unknown.length === 0 &&
		waiting.length > 0 &&
		waiting.length === its.filter((one) => one.enabled).length &&
		!waiting.some((one) => marked.includes(one.key))
	)
		problems.push(`The slot isn’t on this page. Put the one for “${waiting[0].name}” where the ad goes, or choose its spot by clicking on the page.`);
	return problems;
}

/** Open a page of a website, one of its own domains only, and read what its web server sends. */
async function open(address: string, site: Site, get: typeof fetch): Promise<{ page: string; html: string } | { page: string; problem: string }> {
	const said = (problem: string, page = address) => ({ page, problem });
	if (!/^https?:\/\//i.test(address) || !URL.canParse(address)) return said("Write the page’s full address, such as https://example.com/.");
	const outside = (url: string) =>
		`The page is on ${new URL(url).host}, which isn’t one of ${site.name}’s domains, so the server refuses its requests. Add it on the site’s page.`;
	if (!allows(site, new URL(address).origin)) return said(outside(address));
	try {
		const response = await get(address, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(TIME_LIMIT) });
		const page = response.url || address;
		if (!allows(site, new URL(page).origin)) return said(outside(page), page);
		if (!response.ok)
			return said(
				`The website answered with an error (${response.status}). Its protection against robots may have stopped this check, so open the page yourself.`,
				page,
			);
		return { page, html: new TextDecoder().decode(await startOf(response, MOST)) };
	} catch {
		return said("The page didn’t open in time. Check its address, or open it yourself.");
	}
}

/** Open a page and say what is wrong with it. */
export async function check(address: string, site: Site, placements: Placement[], server: string, get: typeof fetch = fetch): Promise<Checked> {
	const opened = await open(address, site, get);
	return { page: opened.page, problems: "problem" in opened ? [opened.problem] : faults(opened.html, site, placements, server) };
}

/** The tags a page has for search engines, for a site's list of topics. */
export interface Tagged {
	page: string;
	problem?: string;
	topics: Page[];
}
export async function tagsOf(address: string, site: Site, get: typeof fetch = fetch): Promise<Tagged> {
	const opened = await open(address, site, get);
	return "problem" in opened ? { ...opened, topics: [] } : { page: opened.page, topics: topicsIn(opened.html) };
}
