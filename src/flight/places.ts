/** The pages in the admin's menu. The browser reads this too (src/admin/index.tsx), so it takes nothing else along. */

import type { Table } from "./store.ts";

export type View =
	| "backup"
	| "connections"
	| "traffic"
	| "deals"
	| "letters"
	| "templates"
	| "overview"
	| "availability"
	| "requests"
	| "reports"
	| "activity"
	| "test"
	| "trial"
	| "ai"
	| "asked"
	| "staff"
	| "version"
	| "accounts"
	| Table;

/** A page in the admin's menu, in a folder or on its own. */
interface MenuPage {
	view: View;
	label: string;
	icon: string;
	group?: string;
}

const folder = (group: string, pages: MenuPage[]): MenuPage[] => pages.map((page) => ({ ...page, group }));

/**
 * The pages in the admin's menu, in order. A folder has the icon of its first page. Posts and episodes
 * aren't in it: an order's screen leads to them.
 */
export const PAGES: MenuPage[] = [
	{ view: "overview", label: "Overview", icon: "house" },
	...folder("Sales", [
		{ view: "requests", label: "Requests", icon: "handshake" },
		{ view: "deals", label: "Deals", icon: "list" },
		{ view: "prospects", label: "Prospects", icon: "user-plus" },
		{ view: "sponsors", label: "Sponsors", icon: "users" },
		{ view: "accounts", label: "Accounts", icon: "key" },
		{ view: "packages", label: "Packages", icon: "tag" },
		{ view: "codes", label: "Discount codes", icon: "tag" },
		{ view: "letters", label: "Emails", icon: "envelope" },
		{ view: "templates", label: "Templates", icon: "copy" },
	]),
	...folder("Delivery", [
		{ view: "orders", label: "Orders", icon: "megaphone" },
		{ view: "flights", label: "Flights", icon: "paper-plane-tilt" },
		{ view: "creatives", label: "Creatives", icon: "image" },
		{ view: "test", label: "Test a request", icon: "search" },
		{ view: "trial", label: "Try a change", icon: "flask" },
	]),
	...folder("Inventory", [
		{ view: "sites", label: "Sites", icon: "globe" },
		{ view: "placements", label: "Placements", icon: "grid" },
		{ view: "availability", label: "Availability", icon: "calendar" },
	]),
	{ view: "reports", label: "Reports", icon: "chart" },
	{ view: "activity", label: "Activity", icon: "clock" },
	...folder("Server", [
		{ view: "staff", label: "People", icon: "user-gear" },
		{ view: "traffic", label: "Traffic quality", icon: "shield" },
		{ view: "connections", label: "Connections", icon: "link" },
		{ view: "ai", label: "AI", icon: "robot" },
		{ view: "asked", label: "AI requests", icon: "list" },
		{ view: "backup", label: "Backup", icon: "download" },
		{ view: "version", label: "Version", icon: "git-branch" },
	]),
];

/** The same, as EmDash takes them. */
export const adminPages = () => PAGES.map(({ view, label, icon, group }) => ({ path: `/${view}`, label, icon, ...(group && { group }) }));

/** What moving a booking on the calendar asks first, where its order isn't a draft: what its sponsor will see change. */
export const asksOf = (status: string, sponsor: string): string =>
	status === "draft"
		? ""
		: `This order is ${status}, so ${sponsor} was promised these days. Their order page will show the new ones, and their ad shows on them. Emails that were sent keep the old days.`;
