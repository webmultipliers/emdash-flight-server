/**
 * The versions of an ad a sponsor sent, side by side and in place: each on a
 * real page of the website, in a frame as wide as a phone and one as wide as a
 * computer. Only for whoever works here, and nothing on it is counted.
 *
 * Each frame opens the page with a preview link of its own (preview.ts), so it
 * is the website's own script that draws the ad. Some websites don't let
 * themselves be shown in a frame. Then each version still opens in a tab.
 */

import type { Answer } from "./approvals.ts";
import type { Creative } from "./store.ts";

/** The page that shows them. */
export const VERSIONS_PAGE = "/_emdash/admin/flight-versions";

const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

export interface Sight {
	name: string;
	/** The page with the preview link's end, or empty without a page. */
	address: string;
}

const WIDTHS: Record<string, { name: string; width: number; height: number; scale: number }> = {
	phone: { name: "A phone", width: 390, height: 720, scale: 0.8 },
	computer: { name: "A computer", width: 1280, height: 800, scale: 0.42 },
};

/** The page's HTML. The style is its own, as on the other pages of the server outside the admin's frame. */
export function versionsPage(ad: Creative, waiting: Answer[], sights: Sight[], page: string, device: string, problem = ""): string {
	const shown = Object.hasOwn(WIDTHS, device) ? device : "phone";
	const { width, height, scale } = WIDTHS[shown];
	const here = (which: string) => `?creative=${ad.id}&amp;page=${esc(encodeURIComponent(page))}&amp;on=${which}`;
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Versions of ${esc(ad.name || `creative ${ad.id}`)}</title>
<style>:root{color-scheme:light dark}body{margin:2rem auto;max-width:90rem;padding:0 1.25rem;font:1rem/1.5 system-ui,sans-serif}h1{line-height:1.2}h2{font-size:1.125rem;margin:0}form{display:flex;flex-wrap:wrap;gap:.5rem;align-items:end}label{flex:1 1 20rem}input{display:block;box-sizing:border-box;width:100%;padding:.625rem;font:inherit}button{padding:.625rem 1.25rem;border:0;border-radius:.375rem;background:CanvasText;color:Canvas;font:inherit;font-weight:600}nav{display:flex;gap:1rem;margin-block:1.5rem}nav a{padding-block:.5rem}nav a[aria-current]{font-weight:700;text-decoration:none}.all{display:flex;gap:1.5rem;overflow-x:auto;padding-block-end:.5rem}.one{flex:none;max-width:100%}.one p{margin-block:.25rem .5rem}.frame{width:${width * scale}px;height:${height * scale}px;max-width:100%;overflow:hidden;border:1px solid;border-radius:.5rem;background:#fff}iframe{width:${width}px;height:${height}px;border:0;transform:scale(${scale});transform-origin:0 0;color-scheme:light}</style></head>
<body><p><a href="/_emdash/admin/plugins/flight/creatives?id=${ad.id}">Back to the ad</a></p>
<h1>${waiting.length > 1 ? `${waiting.length} versions, side by side` : "The change, beside the ad as it is"}</h1>
<form method="get"><input type="hidden" name="creative" value="${ad.id}"><input type="hidden" name="on" value="${shown}"><label>A page with a placement on it<input type="url" name="page" value="${esc(page)}" placeholder="https://" required></label><button>Show them there</button></form>
${problem ? `<p role="alert"><strong>${esc(problem)}</strong></p>` : ""}
${
	sights.length === 0
		? ""
		: `<nav aria-label="How wide">${Object.entries(WIDTHS)
				.map(([key, one]) => `<a href="${here(key)}"${key === shown ? ' aria-current="page"' : ""}>${one.name}</a>`)
				.join("")}</nav>
<div class="all">${sights
				.map(
					(one) =>
						`<section class="one"><h2>${esc(one.name)}</h2><p><a href="${esc(one.address)}" target="_blank" rel="noreferrer">Open it in a tab</a></p><div class="frame"><iframe title="${esc(one.name)}" src="${esc(one.address)}" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe></div></section>`,
				)
				.join("")}</div>
<p>Scroll in each to the ad. Nothing here is counted. An empty frame means that the website doesn’t let itself be shown in one: open the version in a tab instead.</p>`
}
</body></html>`;
}
