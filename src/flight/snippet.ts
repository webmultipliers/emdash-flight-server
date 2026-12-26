/** What an operator pastes in their website: the site's script, and a slot for a placement. Pure. */

import { homeOf, type Site } from "./sites.ts";
import type { Placement } from "./store.ts";

export const scriptTag = (site: Pick<Site, "address" | "key">, server: string): string =>
	`<script async referrerpolicy="no-referrer" src="${homeOf(site, server)}/${site.key}/flight.js"></script>`;

/** The height is in the page itself too, so the room is there before the script is. */
export const slotTag = (one: Pick<Placement, "key" | "height">): string =>
	`<div data-flight="${one.key}"${one.height > 0 ? ` style="min-height: ${one.height}px"` : ""}></div>`;
