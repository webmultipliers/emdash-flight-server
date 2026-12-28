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
	| "finances"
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
		{ view: "letters", label: "Outbox", icon: "envelope" },
		{ view: "templates", label: "Templates", icon: "copy" },
	]),
	...folder("Delivery", [
		{ view: "orders", label: "Orders", icon: "megaphone" },
		{ view: "flights", label: "Flights", icon: "paper-plane-tilt" },
		{ view: "creatives", label: "Creatives", icon: "image" },
	]),
	...folder("Testing", [
		{ view: "test", label: "Ads", icon: "flask" },
		{ view: "trial", label: "Bookings", icon: "calendar" },
	]),
	...folder("Inventory", [
		{ view: "sites", label: "Sites", icon: "globe" },
		{ view: "emails", label: "Emails", icon: "envelope" },
		{ view: "placements", label: "Placements", icon: "grid" },
		{ view: "availability", label: "Availability", icon: "calendar" },
		{ view: "packages", label: "Packages", icon: "tag" },
		{ view: "codes", label: "Discounts", icon: "tag" },
	]),
	{ view: "reports", label: "Reports", icon: "chart" },
	{ view: "finances", label: "Finances", icon: "bank" },
	...folder("AI", [
		{ view: "ai", label: "Apps", icon: "robot" },
		{ view: "asked", label: "Activity", icon: "list" },
	]),
	...folder("Admin", [
		{ view: "staff", label: "Team", icon: "user-gear" },
		{ view: "activity", label: "History", icon: "clock" },
		{ view: "traffic", label: "Traffic", icon: "shield" },
		{ view: "connections", label: "Integrations", icon: "link" },
		{ view: "backup", label: "Backup", icon: "download" },
		{ view: "version", label: "Updates", icon: "git-branch" },
	]),
];

/** The same, as EmDash takes them. */
export const adminPages = () => PAGES.map(({ view, label, icon, group }) => ({ path: `/${view}`, label, icon, ...(group && { group }) }));

/** What moving a booking on the calendar asks first, where its order isn't a draft: what its sponsor will see change. */
export const asksOf = (status: string, sponsor: string): string =>
	status === "draft"
		? ""
		: `This order is ${status}, so ${sponsor} was promised these days. Their order page will show the new ones, and their ad shows on them. Emails that were sent keep the old days.`;
