/**
 * Flight's screens, as Block Kit: a list and a form for each kind of record,
 * and a screen for each other job. The menu and the way to each screen are here;
 * the screens are in screens/. Pure: plugin.ts reads the records and saves the changes.
 *
 * A form's submit action names what it saves (`save:orders:12`). Its block_id
 * holds the newest change's ID: the admin keeps what was typed while a block's
 * ID stays the same, so a form that couldn't be saved stays filled in, and one
 * that was saved starts again from the record.
 */

import type { Block } from "@emdash-cms/blocks/server";

import type { Answer } from "./approvals.ts";
import type { Payment } from "./billing.ts";
import type { ClickDay, Clicked } from "./clicks.ts";
import type { Connection } from "./connections.ts";
import type { Code } from "./html.ts";
import type { Importing } from "./import.ts";
import type { Tested } from "./inspect.ts";
import type { Image } from "./library.ts";
import type { Links } from "./links.ts";
import type { Pick } from "./pick.ts";
import type { AdDid, Report } from "./report.ts";
import { availability } from "./screens/availability.ts";
import { backups } from "./screens/backup.ts";
import { connecting } from "./screens/claude.ts";
import { connections } from "./screens/connections.ts";
import { dealing } from "./screens/deals.ts";
import { fields } from "./screens/forms.ts";
import type { Guide } from "./screens/guide.ts";
import { letters } from "./screens/letters.ts";
import { overview, update, updated } from "./screens/overview.ts";
import { history, library, list, record } from "./screens/records.ts";
import { reports } from "./screens/reports.ts";
import { requests } from "./screens/requests.ts";
import { go } from "./screens/shared.ts";
import { type Staff, staff } from "./screens/staff.ts";
import { testing } from "./screens/test.ts";
import { type Change, type Day, type Lately, ONE, type Records, type SponsorRequest, standing, type Table } from "./store.ts";
import type { Ran } from "./updates.ts";
import { dayIn } from "./time.ts";

export type View = "backup" | "connections" | "deals" | "letters" | "overview" | "availability" | "requests" | "reports" | "test" | "claude" | "staff" | Table;

/** A page in the admin's menu, in a folder or on its own. */
interface MenuPage {
	view: View;
	label: string;
	icon: string;
	group?: string;
}

const folder = (group: string, pages: MenuPage[]): MenuPage[] => pages.map((page) => ({ ...page, group }));

/**
 * The pages in the admin's menu, in order. A folder has the icon of its first page. Issues and mentions
 * aren't in it: a newsletter's and an order's screens lead to them.
 */
export const PAGES: MenuPage[] = [
	{ view: "overview", label: "Overview", icon: "house" },
	...folder("Sales", [
		{ view: "requests", label: "Requests", icon: "handshake" },
		{ view: "deals", label: "Deals", icon: "list" },
		{ view: "sponsors", label: "Sponsors", icon: "users" },
		{ view: "packages", label: "Packages", icon: "tag" },
		{ view: "letters", label: "Emails", icon: "envelope" },
	]),
	...folder("Delivery", [
		{ view: "orders", label: "Orders", icon: "megaphone" },
		{ view: "flights", label: "Flights", icon: "paper-plane-tilt" },
		{ view: "creatives", label: "Creatives", icon: "image" },
		{ view: "test", label: "Test a request", icon: "search" },
	]),
	...folder("Inventory", [
		{ view: "sites", label: "Sites", icon: "globe" },
		{ view: "placements", label: "Placements", icon: "grid" },
		{ view: "newsletters", label: "Newsletters", icon: "newspaper" },
		{ view: "availability", label: "Availability", icon: "calendar" },
	]),
	{ view: "reports", label: "Reports", icon: "chart" },
	...folder("Server", [
		{ view: "staff", label: "People", icon: "user-gear" },
		{ view: "connections", label: "Connections", icon: "link" },
		{ view: "claude", label: "Claude", icon: "robot" },
		{ view: "backup", label: "Backup", icon: "download" },
	]),
];

/** The same, as EmDash takes them. */
export const adminPages = () => PAGES.map(({ view, label, icon, group }) => ({ path: `/${view}`, label, icon, ...(group && { group }) }));

/** What a screen shows: a page, one record on it, or a new one with some fields filled in. */
export interface Place {
	view: View;
	id?: number | "new";
	given?: Record<string, string>;
}

/** What only one record's screen reads. */
export interface Details {
	changes: Change[];
	days: Day[];
	/** On the screens with mentions: what each one's tracked link did, and on one of them by day. */
	clicked?: Map<number, Clicked>;
	clicks?: ClickDay[];
	/** On a flight's screen: what each of its ads did. */
	ads?: AdDid[];
	/** The media library's pictures, newest first, on a creative's screen. */
	images: Image[];
	/** On an HTML ad's screen: its code. */
	code?: Code;
	/** On the Reports screen. */
	report?: Report;
	/** On the screen that tests a request. Null when there is no placement to test. */
	tested?: Tested | null;
	/** On the Requests and Emails screens, and on an administrator’s Overview: whether emails can be sent, and why the latest to the administrators wasn't. */
	emails?: { on: boolean; error: string };
	/** The creative's preview token, while its link works. */
	preview?: string;
	/** On a placement's screen: the link to choose its spot, and what was chosen. */
	pick?: (Pick & { token: string }) | null;
	/** The version there is, on the Overview, when it is newer than this one. */
	newer?: string;
	/** On the Overview and the Backup screen: the versions this server ran, newest first. */
	ran?: Ran[];
	/** On an order's screen: its private links. */
	links?: Links;
	/** On an order's screen: what was recorded as paid. */
	payments?: Payment[];
	/** Where placements are listed or priced: what each did in the last 30 days. */
	lately?: Map<number, Lately>;
	/** On a creative's screen: what its sponsor said about it. */
	said?: Answer[];
	/** On a sponsor's screen: what they asked for. */
	asked?: SponsorRequest[];
	/** On the Overview, until the first ad was served. */
	guide?: Guide;
	/** On the People screen. */
	staff?: Staff;
	/** On the Connections screen. */
	connections?: Connection[];
	/** On the Backup screen: a file from another ad server, and what came from earlier ones. */
	imports?: Importing;
}

export function screen({ view, id, given = {} }: Place, all: Records, details: Details, server: string, now: number): Block[] {
	const today = dayIn(now, all.sites[0]?.time_zone ?? "UTC");
	const stood = all.flights.map((one) => ({ ...one, ...standing(one, all, now), starts: one.starts }));
	if (view === "overview") {
		const [heading, ...rest] = overview(all, stood, today, now, server, details.guide ?? { asked: 0, filled: 0 }, given, details.lately, details.emails);
		return [heading, ...(details.newer ? update(details.newer) : updated(details.ran ?? [], now)), ...rest];
	}
	if (view === "availability") return availability(all, now);
	if (view === "deals") return dealing(all, today);
	if (view === "test") return testing(all, stood, details.tested);
	if (view === "backup") return backups(all, server, details.ran, details.imports);
	if (view === "claude") return connecting(server);
	if (view === "connections") return connections(all, details.connections ?? [], server);
	if (view === "staff") return staff(all, details.staff ?? { people: [], log: [] }, server);
	if (view === "letters") return letters(id, all, details, given);
	if (view === "requests") return requests(id, all, details, given, server, now);
	if (view === "reports") return details.report ? reports(all, details.report, server) : [];
	if (id === "new") {
		return [
			{ type: "header", text: `New ${ONE[view]}` },
			{ type: "actions", elements: [go(`All ${view}`, { view }), ...(view === "creatives" || view === "sites" ? [library(server)] : [])] },
			...(view === "packages" ? history(all, details.lately) : []),
			{
				type: "form",
				block_id: `${view}-new-${all.version}`,
				fields: fields(view, all, id, given, today, details.images),
				submit: { label: `Add ${ONE[view]}`, action_id: `save:${view}:new` },
			},
		];
	}
	if (id !== undefined && all[view].some((one) => one.id === id)) return record(view, id, all, stood, details, given, server, today, now);
	return list(view, all, stood, server, today, details.lately ?? new Map(), details.clicked);
}
