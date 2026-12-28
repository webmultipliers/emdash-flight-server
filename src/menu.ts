/** What each person's menu in the admin leaves out. Its order and folders are those of PAGES (flight/places.ts). Pure. */

import { ADMINISTRATOR } from "./flight/alerts.ts";
import { PAGES } from "./flight/places.ts";
import { canSee } from "./flight/staff.ts";

/** EmDash's own pages that aren't listed. The Team and AI apps screens lead to the users and the plugins. */
const LEFT_OUT = ["/content-types", "/taxonomies/category", "/taxonomies/tag", "/byline-schema", "/users", "/plugins-manager", "/plugins/registry"];
/** What only an administrator can open. */
const THEIRS = PAGES.filter(({ view }) => !canSee({ job: "read" }, view)).map(({ view }) => `/plugins/flight/${view}`);

type Part = { order: string[]; hidden: string[] };
/** What EmDash keeps with each person: their menu, and the order of its editor's parts. */
type Layout = { version: number; nav: Part; editor: Part };
const NOTHING: Part = { order: [], hidden: [] };

/**
 * The menu to keep for someone, or null when theirs stays. They can change it under Settings, Sidebars.
 * Before 0.28.0 Flight kept an order with each person too, which started with the dashboard. One that EmDash
 * keeps, because someone moved a page, never does. So the old one goes, with what they hid themselves kept.
 * Whoever isn't an administrator doesn't get a page that was added since and that they can't open.
 */
export function menuFor({ role, data }: { role: number; data?: Record<string, unknown> | null }): Layout | null {
	const kept = data?.adminLayout as Partial<Layout> | undefined;
	const theirs = role >= ADMINISTRATOR ? [] : THEIRS;
	const had = kept?.nav?.hidden ?? [];
	if (kept !== undefined && kept?.nav?.order?.[0] !== "/")
		return theirs.every((one) => had.includes(one))
			? null
			: { version: 1, ...kept, editor: kept.editor ?? NOTHING, nav: { order: kept.nav?.order ?? [], hidden: [...new Set([...had, ...theirs])] } };
	const hidden = [...new Set([...LEFT_OUT, ...theirs, ...had])];
	return { version: 1, nav: { order: [], hidden }, editor: NOTHING };
}
