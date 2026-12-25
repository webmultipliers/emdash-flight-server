/** Newsletters, their issues and the sponsors in them, as lists and as what belongs to one of each. */

import type { Block } from "@emdash-cms/blocks/server";

import { EVERY, filled, issueProblems, MOST_ISSUES, takers } from "../newsletters.ts";
import { mailHtml, mailLoss, mailProblems, mailText } from "../block.ts";
import { type Clicked, type ClickDay, CLICKS_NOTE, goAddress } from "../clicks.ts";
import { lapsed, STATUSES } from "../orders.ts";
import { creativeProblems } from "../creative.ts";
import { type Issue, type Mention, mentionLink, type Newsletter, placeOf, type Records } from "../store.ts";
import { asRead } from "../days.ts";
import { addDays, brief } from "../time.ts";
import { extra, go, heading, type Listing, named, open, opens, options, stats, table } from "./shared.ts";

/** An issue's sponsors, who take a spot or gave it up. */
const inIssue = (issue: number, all: Records): Mention[] => all.mentions.filter((one) => one.issue_id === issue);

export function newsletterTable(newsletters: Newsletter[], all: Records, day: string, list?: Listing): Block {
	const some = takers(all);
	return table(
		[
			opens("Newsletter"),
			{ key: "site", label: "Site" },
			{ key: "state", label: "Status", format: "badge" },
			{ key: "next", label: "Next issue" },
			{ key: "planned", label: "Issues planned", format: "number" },
			{ key: "free", label: "Spots open in them", format: "number" },
		],
		newsletters.map((one) => {
			const ahead = all.issues.filter((issue) => issue.newsletter_id === one.id && issue.day >= day);
			return {
				open: open("newsletters", one.id, one.name),
				site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
				state: one.enabled ? "On" : "Off",
				by: { next: ahead.at(-1)?.day ?? "9" },
				next: ahead.length > 0 ? brief(ahead[ahead.length - 1].day) : "None planned",
				planned: ahead.length,
				free: ahead.reduce((sum, issue) => sum + filled(issue, some, day).open, 0),
			};
		}),
		"No newsletters yet.",
		"newsletters",
		list,
	);
}

export function issueTable(issues: Issue[], all: Records, day: string, empty: string, list?: Listing): Block {
	const name = named(all);
	const some = takers(all);
	return table(
		[
			opens("Issue"),
			{ key: "spots", label: "Spots", format: "number" },
			{ key: "sold", label: "Sold", format: "number" },
			{ key: "held", label: "On hold", format: "number" },
			{ key: "free", label: "Open", format: "number" },
			{ key: "who", label: "Sponsors", long: true },
			{ key: "problems", label: "Problem", long: true },
		],
		issues.map((one) => {
			const { sold, held, open: free } = filled(one, some, day);
			const orders = inIssue(one.id, all).flatMap((mention) => all.orders.find((order) => order.id === mention.order_id) ?? []);
			return {
				open: open("issues", one.id, name.issue(one)),
				by: { open: one.day },
				spots: one.spots,
				sold,
				held,
				free: one.day < day ? 0 : free,
				who: [...new Set(orders.filter((order) => order.status !== "cancelled" && !lapsed(order, day)).map((order) => name.sponsor(order.sponsor_id)))].join(
					", ",
				),
				problems: issueProblems(one, all, day).join(" "),
			};
		}),
		empty,
		"issues",
		list,
	);
}

/** The issues that are still to come, the next one first, and then the others. */
export function issueTables(issues: Issue[], all: Records, day: string): Block[] {
	const ahead = issues.filter((one) => one.day >= day).reverse();
	const sent = issues.filter((one) => one.day < day);
	return [issueTable(ahead, all, day, "No issues are planned."), ...(sent.length > 0 ? [heading("Before today"), issueTable(sent, all, day, "")] : [])];
}

export function mentionTable(mentions: Mention[], all: Records, day: string, clicked: Map<number, Clicked> = new Map(), list?: Listing): Block {
	const name = named(all);
	return table(
		[
			opens("Sponsor"),
			{ key: "where", label: "Where" },
			{ key: "status", label: "Order’s status", format: "badge" },
			{ key: "ad", label: "Ad" },
			{ key: "clicks", label: "Clicks (estimate)", format: "number" },
			...extra([
				{ key: "order", label: "Order" },
				{ key: "automatic", label: "Look automatic", format: "number" },
			]),
		],
		mentions.map((one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			const creative = all.creatives.find((each) => each.id === one.creative_id);
			return {
				open: open("mentions", one.id, order ? name.sponsor(order.sponsor_id) : ""),
				where: name.mention(one),
				order: order ? name.order(order) : "",
				status: order ? (lapsed(order, day) ? "Hold ended" : (STATUSES[order.status] ?? order.status)) : "",
				ad: creative ? name.creative(creative) : "None yet",
				...(clicked.get(one.id) ?? { clicks: 0, automatic: 0 }),
			};
		}),
		"No mentions yet.",
		"mentions",
		list,
	);
}

/** What belongs to a newsletter: the form that plans its issues, and the issues. */
export function planning(newsletter: Newsletter, all: Records, day: string): Block[] {
	const its = all.issues.filter((one) => one.newsletter_id === newsletter.id);
	// After the last one that is planned, as far apart as the two before it.
	const [last, before] = its.map((one) => one.day);
	const apart = last && before ? Math.round((Date.parse(last) - Date.parse(before)) / 86400000) : 7;
	const next = last && last >= day ? addDays(last, apart || 7) : day;
	const every = apart === 14 ? "fortnight" : apart >= 28 && apart <= 31 ? "month" : apart === 1 ? "day" : "week";
	return [
		{
			type: "accordion",
			label: "Plan its issues",
			block_id: `plan-${newsletter.id}-${all.version}`,
			default_open: its.every((one) => one.day < day),
			blocks: [
				{
					type: "form",
					block_id: `plan-form-${newsletter.id}-${all.version}`,
					fields: [
						{ type: "date_input", action_id: "starts", label: "Day of the first one", initial_value: next },
						{ type: "select", action_id: "every", label: "How often it goes out", options: options(EVERY), initial_value: every },
						{ type: "number_input", action_id: "many", label: "How many issues", min: 1, max: MOST_ISSUES, initial_value: 12 },
					],
					submit: { label: "Plan them", action_id: `plan:newsletters:${newsletter.id}` },
				},
				{ type: "context", text: "A day that has an issue already keeps it. You can change or delete each one on its own screen." },
			],
		},
		heading("Issues", go("Add one issue", { view: "issues", id: "new", given: { newsletter_id: String(newsletter.id), spots: String(newsletter.spots) } })),
		...issueTables(its, all, day),
	];
}

/** The sponsors in an issue. */
export function inside(issue: Issue, all: Records, day: string, clicked?: Map<number, Clicked>): Block[] {
	return [
		heading(
			"Sponsors in it",
			all.has.orders > 0 ? go("Add a sponsor to it", { view: "mentions", id: "new", given: { issue_id: String(issue.id) } }) : undefined,
		),
		mentionTable(inIssue(issue.id, all), all, day, clicked),
		{ type: "context", text: "Open one to copy its ad into your newsletter." },
	];
}

/** A mention's tracked link, what to paste where it goes, and what came of it. */
export function linking(mention: Mention, all: Records, server: string, days: ClickDay[]): Block[] {
	const its = all.creatives.find((one) => one.id === mention.creative_id);
	const ad = its && asRead(its, placeOf(mention, all).day, true);
	const label = all.sites.find((one) => one.id === placeOf(mention, all).site_id)?.label ?? "Sponsored";
	const to = mentionLink(mention, all);
	if (mention.key === "")
		return [{ type: "section", text: "Its tracked link isn’t made yet, because the server was just updated. Open this again in a minute." }];
	const code = (text: string, language: "jsonc" = "jsonc"): Block => ({ type: "code", language, code: text });
	const wrong = its && ad ? [...creativeProblems(its), ...(mention.kind === "issue" ? mailProblems(ad) : [])] : [];
	const sum = (what: "clicks" | "automatic") => days.reduce((so, one) => so + one[what], 0);
	const paste: Block[] =
		mention.kind !== "issue" || !ad || to === ""
			? []
			: [
					{
						type: "accordion",
						label: "The ad to paste into your newsletter",
						block_id: `mail-${mention.id}-${all.version}`,
						default_open: true,
						blocks: [
							...(mailLoss(ad) ? [{ type: "section", text: mailLoss(ad) } as Block] : []),
							{
								type: "context",
								text: "You paste it, and every reader gets the same. Once the issue is sent, nothing in it changes or stops, and only clicks on its link are counted, as an estimate.",
							},
							{ type: "section", text: "Where your tool takes HTML, such as an HTML or code block:" },
							code(mailHtml(ad, mention.key, label, server)),
							{ type: "section", text: "Where it takes only words:" },
							code(mailText(ad, mention.key, label, server)),
							{
								type: "context",
								text: "Copy it again after you change the ad. Its link always goes to the ad’s newest address. The HTML ends with a link that no reader sees: only programs follow it, and that tells them apart.",
							},
						],
					},
				];
	return [
		...(wrong.length > 0 ? [{ type: "banner", variant: "alert", title: "Look at its ad again", description: wrong.join(" ") } as Block] : []),
		{
			type: "section",
			text: to ? `Its tracked link opens ${to}` : "Its tracked link has nowhere to go yet. Choose an ad above, or write the address it leads to.",
		},
		code(goAddress(server, mention.key)),
		...paste,
		stats([
			{ label: "Clicks (estimate)", value: sum("clicks") },
			{ label: "Look automatic", value: sum("automatic") },
			{ label: "Repeats, counted once", value: days.reduce((so, one) => so + one.repeats, 0) },
		]),
		table(
			[
				{ key: "day", label: "Day" },
				{ key: "clicks", label: "Clicks (estimate)", format: "number" },
				{ key: "automatic", label: "Look automatic", format: "number" },
			],
			days.map(({ day, clicks, automatic }) => ({ day: brief(day), by: { day }, clicks, automatic })),
			"No clicks yet. They show here about twenty minutes after they happen, from the day before it is out.",
		),
		{ type: "context", text: CLICKS_NOTE },
	];
}
