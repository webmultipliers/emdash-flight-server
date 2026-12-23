/** Newsletters, their issues and the sponsors in them, as lists and as what belongs to one of each. */

import type { Block } from "@emdash-cms/blocks/server";

import { EVERY, filled, issueProblems, MOST_ISSUES, takers } from "../newsletters.ts";
import { lapsed, STATUSES } from "../orders.ts";
import type { Issue, Mention, Newsletter, Records } from "../store.ts";
import { addDays } from "../time.ts";
import { go, named, OPEN, open, options, table } from "./shared.ts";

/** An issue's sponsors, who take a spot or gave it up. */
const inIssue = (issue: number, all: Records): Mention[] => all.mentions.filter((one) => one.issue_id === issue);

export function newsletterTable(newsletters: Newsletter[], all: Records, day: string): Block {
	const some = takers(all);
	return table(
		[
			OPEN,
			{ key: "name", label: "Newsletter" },
			{ key: "site", label: "Site" },
			{ key: "state", label: "State", format: "badge" },
			{ key: "next", label: "Next issue" },
			{ key: "planned", label: "Issues planned", format: "number" },
			{ key: "free", label: "Spots open in them", format: "number" },
		],
		newsletters.map((one) => {
			const ahead = all.issues.filter((issue) => issue.newsletter_id === one.id && issue.day >= day);
			return {
				open: open("newsletters", one.id, one.name),
				name: one.name,
				site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
				state: one.enabled ? "On" : "Off",
				next: ahead.at(-1)?.day ?? "None planned",
				planned: ahead.length,
				free: ahead.reduce((sum, issue) => sum + filled(issue, some, day).open, 0),
			};
		}),
		"No newsletters yet.",
	);
}

export function issueTable(issues: Issue[], all: Records, day: string, empty: string): Block {
	const name = named(all);
	const some = takers(all);
	return table(
		[
			OPEN,
			{ key: "issue", label: "Issue" },
			{ key: "spots", label: "Spots", format: "number" },
			{ key: "sold", label: "Sold", format: "number" },
			{ key: "held", label: "On hold", format: "number" },
			{ key: "free", label: "Open", format: "number" },
			{ key: "who", label: "Sponsors" },
			{ key: "problems", label: "Problems" },
		],
		issues.map((one) => {
			const { sold, held, open: free } = filled(one, some, day);
			const orders = inIssue(one.id, all).flatMap((mention) => all.orders.find((order) => order.id === mention.order_id) ?? []);
			return {
				open: open("issues", one.id, name.issue(one)),
				issue: name.issue(one),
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
	);
}

/** The issues that are still to come, the next one first, and then the others. */
export function issueTables(issues: Issue[], all: Records, day: string): Block[] {
	const ahead = issues.filter((one) => one.day >= day).reverse();
	const sent = issues.filter((one) => one.day < day);
	return [
		issueTable(ahead, all, day, "No issues are planned."),
		...(sent.length > 0 ? [{ type: "section", text: "Before today" } as Block, issueTable(sent, all, day, "")] : []),
	];
}

export function mentionTable(mentions: Mention[], all: Records, day: string): Block {
	const name = named(all);
	return table(
		[
			OPEN,
			{ key: "sponsor", label: "Sponsor" },
			{ key: "where", label: "Where" },
			{ key: "order", label: "Order" },
			{ key: "status", label: "Order’s status", format: "badge" },
			{ key: "ad", label: "Ad" },
		],
		mentions.map((one) => {
			const order = all.orders.find((each) => each.id === one.order_id);
			const creative = all.creatives.find((each) => each.id === one.creative_id);
			return {
				open: open("mentions", one.id, order ? name.sponsor(order.sponsor_id) : ""),
				sponsor: order ? name.sponsor(order.sponsor_id) : "",
				where: name.mention(one),
				order: order ? name.order(order) : "",
				status: order ? (lapsed(order, day) ? "Hold ended" : (STATUSES[order.status] ?? order.status)) : "",
				ad: creative ? name.creative(creative) : "None yet",
			};
		}),
		"No mentions yet.",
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
		{
			type: "section",
			text: "Issues",
			accessory: go("Add one issue", { view: "issues", id: "new", given: { newsletter_id: String(newsletter.id), spots: String(newsletter.spots) } }),
		},
		...issueTables(its, all, day),
	];
}

/** The sponsors in an issue. */
export function inside(issue: Issue, all: Records, day: string): Block[] {
	return [
		{
			type: "section",
			text: "Sponsors in it",
			...(all.orders.length > 0 && { accessory: go("Add a sponsor to it", { view: "mentions", id: "new", given: { issue_id: String(issue.id) } }) }),
		},
		mentionTable(inIssue(issue.id, all), all, day),
	];
}
