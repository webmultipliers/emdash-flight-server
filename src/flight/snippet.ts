/** What an operator pastes in their website: the site's script, and a slot for a placement. Pure. */

import { homeOf, type Site } from "./sites.ts";
import type { Placement } from "./store.ts";

export const scriptTag = (site: Pick<Site, "address" | "key">, server: string): string =>
	`<script async referrerpolicy="no-referrer" src="${homeOf(site, server)}/${site.key}/flight.js"></script>`;

/** The site's page for sponsors as a part of one of its own pages. Only the site's own domains may show it (page() in shell.ts). */
export const offerFrame = (site: Pick<Site, "address" | "key">, server: string): string =>
	`<iframe src="${homeOf(site, server)}/${site.key}/sponsor" title="Sponsor us" loading="lazy" style="width: 100%; height: 50rem; border: 0"></iframe>`;

/** The height is in the page itself too, so the room is there before the script is. */
export const slotTag = (one: Pick<Placement, "key" | "height">): string =>
	`<div data-flight="${one.key}"${one.height > 0 ? ` style="min-height: ${one.height}px"` : ""}></div>`;
