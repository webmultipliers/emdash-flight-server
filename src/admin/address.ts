/** The address of a screen in the admin, so that the browser's own Back, Forward and Reload work, and a link to one can be kept. Pure. */

import { PAGES, type View } from "../flight/places.ts";

/** A list or another whole page has no ID. A form for a new record has "new". */
export interface At {
	view: View;
	id?: number | "new";
}

/**
 * What stands behind a page's address for a screen on it.
 *
 * @param page The page in the menu it was opened from, such as "/orders". The menu shows that one as chosen, so it stays.
 */
export function searchOf({ view, id }: At, page: string): string {
	const its = new URLSearchParams();
	if (`/${view}` !== page) its.set("view", view);
	if (id !== undefined) its.set("id", String(id));
	return its.size > 0 ? `?${its}` : "";
}

/** The screen of such an address. One that names nothing we know is the page itself. */
export function placeAt(search: string, page: string): At {
	const its = new URLSearchParams(search);
	const [asked, id] = [its.get("view"), its.get("id") ?? ""];
	// Posts and episodes aren't in the menu.
	const known = asked === "mentions" || PAGES.some((one) => one.view === asked);
	const view = (known ? asked : page.slice(1)) as View;
	return { view, ...(id === "new" ? { id } : /^[1-9]\d{0,14}$/.test(id) && { id: Number(id) }) };
}

/** Whether a press of a link shows another page of the admin in this tab. The same page's own name is a step of its history, and any other page is loaded anew. */
export function leadsAway(
	link: Pick<HTMLAnchorElement, "origin" | "pathname" | "target">,
	press: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
	here: Pick<Location, "origin" | "pathname">,
): boolean {
	const aside = press.button !== 0 || press.metaKey || press.ctrlKey || press.shiftKey || press.altKey || (link.target !== "" && link.target !== "_self");
	return !aside && link.origin === here.origin && link.pathname.startsWith("/_emdash/admin") && link.pathname !== here.pathname;
}
