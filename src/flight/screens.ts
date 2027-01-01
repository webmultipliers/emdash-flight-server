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

import type { Visits } from "./visits.ts";
import type { Joining } from "./network.ts";
import type { Size } from "./backup.ts";
import type { Asking } from "./screens/amending.ts";
import type { Listed } from "./accounts.ts";
import type { Papers } from "./agreements.ts";
import type { Block } from "@emdash-cms/blocks/server";

import type { Own } from "./shelf.ts";
import type { Talk } from "./talk.ts";
import type { wornOf } from "./worn.ts";
import type { Act } from "./acts.ts";
import type { Answer } from "./approvals.ts";
import type { Followed } from "./follow.ts";
import type { Audited } from "./audit.ts";
import type { Payment } from "./billing.ts";
import type { ClickDay, Clicked } from "./clicks.ts";
import type { Connection } from "./connections.ts";
import type { Credit } from "./credits.ts";
import type { Bookish } from "./books.ts";
import type { Earned } from "./earned.ts";
import type { Sharing } from "./shares.ts";
import type { Code } from "./html.ts";
import type { Importing } from "./import.ts";
import { channelOf } from "./channels.ts";
import type { Arrived } from "./mail.ts";
import type { Mailed, Tested } from "./inspect.ts";
import type { Image } from "./library.ts";
import type { Figure } from "./figures.ts";
import type { Showcase, Shown } from "./showcase.ts";
import type { Outcome, Teller } from "./outcomes.ts";
import type { Links } from "./links.ts";
import type { Attempt, PayAccount } from "./pay.ts";
import type { Pick } from "./pick.ts";
import type { Failing } from "./failed.ts";
import type { Stuck } from "./jobs.ts";
import { isChangeable } from "./many.ts";
import type { Activity } from "./activity.ts";
import type { AskedPage } from "./asked.ts";
import type { Note } from "./notes.ts";
import type { Someone } from "./staff.ts";
import type { Invoice } from "./invoices.ts";
import type { Proposal } from "./proposals.ts";
import type { Listing } from "./screens/invoices.ts";
import type { AdDid, MailDid, Report } from "./report.ts";
import type { Reported } from "./reports.ts";
import { accounts } from "./screens/accounts.ts";
import { availability } from "./screens/availability.ts";
import { backups } from "./screens/backup.ts";
import { connecting } from "./screens/ai.ts";
import { askedFor } from "./screens/asked.ts";
import { connections, type Keys } from "./screens/connections.ts";
import { type Traffic, traffic, NO_RULES } from "./screens/traffic.ts";
import { finances } from "./screens/finances.ts";
import { dealing } from "./screens/deals.ts";
import { fields } from "./screens/forms.ts";
import type { Guide } from "./screens/guide.ts";
import { letters } from "./screens/letters.ts";
import { starting, templates, type Templating } from "./screens/templates.ts";
import { NONE, activity, waiting } from "./screens/activity.ts";
import { changing, type Many } from "./screens/many.ts";
import { overview, update, updated } from "./screens/overview.ts";
import { history, library, list, record } from "./screens/records.ts";
import { reports } from "./screens/reports.ts";
import { requests } from "./screens/requests.ts";
import { go } from "./screens/shared.ts";
import { type Staff, staff } from "./screens/staff.ts";
import { testing } from "./screens/test.ts";
import { trying } from "./screens/trial.ts";
import { version } from "./screens/version.ts";
import type { Trial } from "./trial.ts";
import type { Tagged } from "./check.ts";
import type { View } from "./places.ts";
import { type Change, type Day, type Lately, ONE, type Records, type SponsorRequest, standing } from "./store.ts";
import type { Notes, Ran } from "./updates.ts";
import type { Usage } from "./usage.ts";
import { todayIn } from "./today.ts";

export { adminPages, PAGES, type View } from "./places.ts";

/** What a screen shows: a page, one record on it, a new one with some fields filled in, or a change to several (many.ts), whose IDs are in `given`. */
export interface Place {
	view: View;
	id?: number | "new" | "many";
	given?: Record<string, string>;
	/** Which tab of a record's screen opens, by its name. */
	tab?: string;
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
	/** Where creatives are listed: what each did itself. */
	each?: Map<number, AdDid>;
	/** The media library's pictures, newest first, on a creative's screen. */
	images: Image[];
	/** On an HTML ad's screen: its code. */
	code?: Code;
	/** On the Reports and Finances screens. */
	report?: Report;
	/** On the Finances screen. */
	earned?: Earned;
	/** The same, for administrators: who gets a part of it. */
	sharing?: Sharing;
	/** For administrators: the files for their accounting program. */
	books?: Bookish;
	/** On the Reports screen, an order's and a flight's: whether each booking got what it was sold. */
	audit?: { all: Audited[]; more: boolean };
	/** On the screen that tests a request. Null when there is no placement to test. */
	tested?: Tested | null;
	/** On the same screen: who gets which picture in an email. Null when no email has a placement. */
	mailed?: Mailed | null;
	/** On the screen of an email or of a placement in one: whether its picture was loaded. */
	arrived?: Arrived[];
	/** On the screen of a website or an email: what came of its pages for sponsors lately. */
	visits?: Visits;
	/** On the screen that tries a change. Null when there is no placement to try one in. */
	trial?: Trial | null;
	/** On the Requests and Emails screens, and on an administrator’s Overview: whether emails can be sent, and why the latest to the administrators wasn't. */
	emails?: { on: boolean; error: string };
	/** On an administrator’s Overview: what the server does by itself, and hasn’t for hours. */
	stopped?: Stuck[];
	/** What it couldn't answer in the last day. */
	failing?: Failing;
	/** Whether an update turned the AI tools off. */
	toolsOff?: boolean;
	/** On an administrator’s Overview: how much of its Cloudflare plan the server used. */
	usage?: Usage;
	/** The creative's preview token, while its link works. */
	preview?: string;
	/** On a placement's screen: the link to choose its spot, and what was chosen. */
	pick?: (Pick & { token: string }) | null;
	/** On a site's screen: the tags of a page someone wants to look at. */
	tags?: Tagged;
	/** On the Overview and the Updates screen: what the versions newer than this one change, the newest first. */
	news?: Notes[];
	/** On the Overview and the Updates screen: the versions this server ran, newest first. */
	ran?: Ran[];
	/** On an order's screen: its private links. */
	links?: Links;
	/** On an order's screen: where its sponsor reports sales, or null while that is off. */
	teller?: Teller | null;
	/** On an order's, an ad's and the Reports screen: what came of the clicks. */
	came?: Outcome[];
	/** On an order’s screen: the numbers the operator added to its results. */
	figures?: Figure[];
	/** On an order’s screen: the public page of its results, and what one would say or why there can’t be one. */
	showcase?: { its: Showcase | null; words: Shown | { why: string } };
	/** On a package's and an order's screen: the proposals made from it. On the Deals screen, all of them, without their links. */
	proposals?: Proposal[];
	/** On an order's screen: its invoices and credit notes. On the Finances screen: those of the days it shows. */
	invoices?: Invoice[];
	written?: Listing;
	/** On an order's screen: its insertion orders, and whom the last ones on its site named. */
	papers?: Papers & { last: { publisher: string; sponsor: string } };
	/** On an order's screen: what its sponsor asked to change. */
	/** For an order on the entire network: what joined that and doesn’t have it yet. */
	joining?: Joining[];
	amending?: Asking[];
	/** On an order's screen: what was recorded as paid. */
	payments?: Payment[];
	/** On an order's and a sponsor's screen: every line of the sponsor's credit. */
	credits?: Credit[];
	/** On an order's screen: the pages its sponsor opened to pay. */
	attempts?: Attempt[];
	/** On an order's screen and the Integrations screen: the Stripe account that is connected. */
	stripe?: PayAccount | null;
	/** Where placements are listed or priced: what each did in the last 30 days. */
	lately?: Map<number, Lately>;
	/** On the Backup screen: how big a backup is. */
	size?: Size;
	/** On the Overview and a flight's screen: what readers reported lately. */
	reported?: Reported[];
	/** On a creative's screen: what its sponsor said about it. On an order's: about all their ads. */
	said?: Answer[];
	/** On a creative's screen: what was written about it, and how it read before. */
	talk?: Talk;
	/** What an order's, a flight's or a placement's ads did in emails. */
	mail?: MailDid;
	/** That readers click an ad far less than at first (worn.ts). */
	worn?: Awaited<ReturnType<typeof wornOf>>;
	/** What readers did in one ad besides opening it (acts.ts). */
	acts?: Act[];
	/** On a sponsor's screen: the pictures they keep, and the private page that shows them. */
	own?: { pictures: Own[]; page: string };
	/** On a creative's and a request's screen: whether the links there open. */
	followed?: Map<string, Followed>;
	/** On a sponsor's screen: what they asked for. */
	asked?: SponsorRequest[];
	/** On the History screen. */
	activity?: Activity;
	/** On the screen of what AI apps asked for. */
	requests?: AskedPage;
	/** Whether whoever looks works on some sites only. */
	limited?: boolean;
	/** On a record's screen: its notes, who one can be for, and who looks. On the Overview, the ones for whoever looks, and what they are on. */
	notes?: { its: Note[]; readers: Someone[]; me: string };
	waits?: { notes: Note[]; names: Records };
	/** On the Templates screen, and beside a form that can start from one. */
	templates?: Templating;
	/** On the screen that changes several records at once. */
	many?: Many;
	/** On the Overview, until the first ad was served. */
	guide?: Guide;
	/** On the Accounts screen, and for administrators on a sponsor's: who can sign in. */
	accounts?: Listed[];
	/** The link that was just made for one of them. */
	invite?: string;
	/** On the Team screen. */
	staff?: Staff;
	/** On the Integrations screen. */
	connections?: Connection[];
	keys?: Keys;
	/** On the Traffic screen. */
	traffic?: Traffic;
	/** On the Backup screen: a file from another ad server, and what came from earlier ones. */
	imports?: Importing;
}

export function screen({ view, id, given = {}, tab }: Place, all: Records, details: Details, server: string, now: number): Block[] {
	// It says nothing of what each flight does, which takes long to tell of thousands.
	if (view === "availability") return availability(all, given, now);
	const today = todayIn(all, now);
	const stood = all.flights.map((one) => ({ ...one, ...standing(one, all, now), starts: one.starts }));
	if (view === "overview") {
		const [heading, ...rest] = overview(
			all,
			stood,
			today,
			now,
			server,
			details.guide ?? { asked: 0, filled: 0 },
			given,
			details.lately,
			details.emails,
			details.stopped,
			details.reported,
			details.usage,
			details.failing,
			details.toolsOff,
		);
		return [
			heading,
			...(details.news?.length ? update(details.news) : updated(details.ran ?? [], now)),
			...(details.waits ? waiting(details.waits.notes, details.waits.names) : []),
			...rest,
		];
	}
	if (id === "many") return isChangeable(view) ? changing(view, all, given, details.many ?? {}) : [];
	if (view === "activity") return activity(details.activity ?? NONE, all, details.limited ?? false);
	if (view === "deals") return dealing(all, today, details.proposals);
	if (view === "test") {
		const on = all.placements.find((one) => one.id === Number(given.placement));
		return testing(all, stood, details.tested, details.mailed, on && channelOf(on));
	}
	if (view === "trial") return trying(all, details.trial, today.any);
	if (view === "backup") return backups(all, server, details.imports, details.size);
	if (view === "version") return version({ news: details.news, ran: details.ran });
	if (view === "ai") return connecting(server);
	if (view === "asked") return askedFor(details.requests, id);
	if (view === "traffic") return traffic(typeof id === "number" ? id : undefined, all, details.traffic ?? NO_RULES, given);
	if (view === "connections") return connections(all, details.connections ?? [], details.stripe ?? null, details.keys ?? { all: [], given: {} }, server);
	if (view === "accounts") return accounts(id, all, details.accounts ?? [], given, server, details.invite);
	if (view === "staff") return staff(all, details.staff ?? { people: [], log: [] }, server);
	if (view === "templates") return templates(id, all, details.templates ?? { list: [] }, given, server);
	if (view === "letters") return letters(id, all, details, given);
	if (view === "requests") return requests(id, all, details, given, server, now);
	if (view === "reports") return details.report ? reports(all, details.report, details.audit, server, details.came) : [];
	if (view === "finances") return details.report ? finances(all, details.report, details, given, server) : [];
	if (id === "new") {
		return [
			{ type: "header", text: `New ${ONE[view]}` },
			{
				type: "actions",
				elements: [
					given.back === "overview" ? go("Back to the steps", { view: "overview" }) : go(`All ${view}`, { view }),
					...(view === "creatives" || view === "sites" ? [library(server)] : []),
				],
			},
			...(details.templates ? starting(view, id, details.templates) : []),
			...(view === "packages" ? history(all, details.lately) : []),
			{
				type: "form",
				block_id: `${view}-new-${details.templates?.filled?.which ?? ""}-${all.version}`,
				fields: fields(view, all, id, given, today.any, details.images),
				submit: { label: `Add ${ONE[view]}`, action_id: `save:${view}:new${given.back === "overview" ? ":overview" : ""}` },
			},
		];
	}
	if (id !== undefined && all[view].some((one) => one.id === id)) return record(view, id, all, stood, details, given, server, today, now, tab);
	return list(view, all, stood, server, today, details.lately ?? new Map(), details.clicked, details.each);
}
