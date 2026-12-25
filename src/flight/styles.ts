/**
 * A site's own CSS on the pages its sponsors see. A private page's address is
 * its only key, so nothing in here may lead anywhere: the page's security
 * header stops what a browser would load, and this refuses it by name. It is
 * asked when a site is saved and again where a page is written, because a
 * backup can bring any value. Pure.
 */

import type { Site } from "./sites.ts";

/** The most CSS a site can have, in characters. It is sent with each page. */
export const MOST_STYLES = 20_000;

/** The rules that only say how something looks. Any other, such as @import and @font-face, can load a file. */
const AT = new Set(["media", "supports", "container", "layer", "keyframes", "-webkit-keyframes", "starting-style", "property", "page"]);
/** What takes an address, in any browser. */
const LOADS = /(?:^|[^a-z0-9-])((?:url|src|image|(?:-webkit-)?image-set|(?:-webkit-)?cross-fade|(?:-moz-)?element|paint|url-prefix|domain|document))\s*\(/i;

/** CSS without its comments, and what in it can't be used, or empty. What is returned is what was checked. */
export function readStyles(typed: string): { css: string; bad: string } {
	// Each becomes a space, so that what was around it can't join into something else.
	const css = typed
		.replace(/\r\n?/g, "\n")
		.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ")
		.trim();
	const at = [...css.matchAll(/@([a-z-]*)/gi)].map(([, name]) => name.toLowerCase()).find((name) => !AT.has(name));
	const bad =
		css.length > MOST_STYLES
			? `It is over ${MOST_STYLES.toLocaleString("en-US")} characters.`
			: css.includes("\\")
				? "Leave out backslashes: they can hide an address."
				: /<[/!]/.test(css)
					? "Only CSS goes here, without any HTML."
					: at !== undefined
						? `Leave out @${at}: it isn’t one of the rules that only say how something looks.`
						: LOADS.test(css)
							? `Leave out ${LOADS.exec(css)?.[1].toLowerCase()}(): these pages load nothing, so that nobody else learns their address.`
							: "";
	return { css, bad };
}

/** The CSS a page gets, or nothing while it is off or holds what it can't. */
export function stylesOf(site: Pick<Site, "styles" | "styled"> | undefined): string {
	if (!site?.styled) return "";
	const { css, bad } = readStyles(site.styles ?? "");
	return bad ? "" : css;
}
