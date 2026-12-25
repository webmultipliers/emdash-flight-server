/** What a political order's notice says, for the operator to fill in. Pure. */

import type { Block } from "@emdash-cms/blocks/server";

import { gapsIn, isAimed, MONEY, NOTICE, type NoticeField, noticeOf, ORIGINS } from "../political.ts";
import type { Order, Records } from "../store.ts";
import type { Placed } from "./forms.ts";
import { siteOf } from "../store.ts";
import { options, typed } from "./shared.ts";

export function noticing(order: Order, all: Records, given: Record<string, string>, server: string): Block[] {
	const action = `notice:orders:${order.id}`;
	const its = noticeOf(order.notice);
	const gaps = gapsIn(order);
	const sponsor = all.sponsors.find((one) => one.id === order.sponsor_id)?.name ?? "";
	const or: Partial<Record<NoticeField, string>> =
		order.notice === ""
			? { sponsor, report: siteOf(order, all)?.reply_to ?? "", method: "A fixed price for the place and the days, agreed before it ran" }
			: {};
	const was = (name: NoticeField): string => typed(given, action, name) ?? (its[name] || (or[name] ?? ""));
	const input = (name: NoticeField, more = "", placeholder = ""): Placed => ({
		type: "text_input",
		action_id: name,
		label: `${NOTICE[name]}${more}`,
		initial_value: was(name),
		...(placeholder && { placeholder }),
	});
	const select = (name: NoticeField, choices: Record<string, string>): Placed => ({
		type: "select",
		action_id: name,
		label: NOTICE[name],
		options: [{ value: "", label: "Not said yet" }, ...options(choices)],
		initial_value: was(name),
	});
	const rare = (one: Placed): Placed => ({ ...one, group: "Only where it applies", folds: true });
	const aimed = all.flights.some((one) => one.order_id === order.id && isAimed(one));
	return [
		gaps.length > 0
			? { type: "banner", variant: "alert", title: "Its ads don’t run until this is complete", description: `Missing: ${gaps.join("; ")}.` }
			: {
					type: "banner",
					variant: "default",
					title: "The notice is complete",
					description: "Each of its ads says that it is political and who is behind it, and links to this notice.",
				},
		...(aimed
			? [
					{
						type: "banner",
						variant: "alert",
						title: "One of its flights is for some places only",
						description:
							"A reader’s place comes from their IP address. In the EU, choosing readers of a political ad by personal data takes their explicit consent to just that, which this server doesn’t ask for. Take the places off the flight, or ask someone who knows the law. The label and the notice say it.",
					} as Block,
				]
			: []),
		{
			type: "form",
			block_id: `notice-${order.id}-${all.version}`,
			fields: [
				input("sponsor"),
				input("email", "", "office@example.org"),
				input("address", ", as a postal address", "1 Main Street, Springfield"),
				input("about", ": the election, the vote or the law. Write None where there is none", "City council election, May 2, 2027"),
				select("money", MONEY),
				select("origin", ORIGINS),
				input("method", ", such as a fixed price for the days"),
				input("report", ": an email address you read", "ads@example.com"),
				rare(input("payer", ", where it isn’t the sponsor: name, address and email")),
				rare(input("controller", ": name, address and email")),
				rare(input("campaign", ", if you know it")),
				rare(input("voting", ", when it is about an election", "https://")),
				rare(input("stopped", ", and why")),
			],
			submit: { label: "Save the notice", action_id: action },
		} as Block,
		...(order.notice
			? [
					{
						type: "context",
						text: "The notice, as anyone can read it. The label links to it, and it has the price, the days and the counts by itself:",
					} as Block,
					{ type: "code", language: "jsonc", code: `${server}/notice/${order.notice_key}` } as Block,
				]
			: []),
		{
			type: "context",
			text: "This follows what EU law asks of political ads. It doesn’t make an ad lawful: some countries and companies forbid them, and other rules can apply. Ask someone who knows the law where you are.",
		},
	];
}
