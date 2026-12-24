/** What each person's menu in the admin leaves out. Its order and folders are those of PAGES (flight/screens.ts). Pure. */

import { ADMINISTRATOR } from "./flight/alerts.ts";

/** EmDash's own pages that aren't listed. The People and Claude screens lead to the users and the plugins. */
const LEFT_OUT = ["/content-types", "/taxonomies/category", "/taxonomies/tag", "/byline-schema", "/users", "/plugins-manager", "/plugins/registry"];
/** What only an administrator can open. */
const THEIRS = [
	"/plugins/flight/accounts",
	"/plugins/flight/staff",
	"/plugins/flight/backup",
	"/plugins/flight/connections",
	"/plugins/flight/claude",
	"/plugins/flight/version",
];

/**
 * The menu to keep for someone, or null when theirs stays. They can change it under Settings, Sidebars.
 * Before 0.28.0 Flight kept an order with each person too, which started with the dashboard. One that EmDash
 * keeps, because someone moved a page, never does. So the old one goes, with what they hid themselves kept.
 */
export function menuFor({ role, data }: { role: number; data?: Record<string, unknown> | null }) {
	const kept = data?.adminLayout as { nav?: { order?: string[]; hidden?: string[] } } | undefined;
	if (kept !== undefined && kept?.nav?.order?.[0] !== "/") return null;
	const hidden = [...new Set([...LEFT_OUT, ...(role >= ADMINISTRATOR ? [] : THEIRS), ...(kept?.nav?.hidden ?? [])])];
	return { version: 1, nav: { order: [], hidden }, editor: { order: [], hidden: [] } };
}
