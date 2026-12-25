/** The Emails screen: what sponsors are sent, and each one to read, change and send. */

import type { Block } from "@emdash-cms/blocks/server";

import { onPage } from "../load.ts";
import { HEARS_BACK, type Letter, LETTERS, MOST_PEOPLE, WORDED } from "../sending.ts";
import type { Details, Place } from "../screens.ts";
import type { Records } from "../store.ts";
import { asTemplate, starting } from "./templates.ts";
import { EMAILS, go, type Listing, listing, open, opens, table } from "./shared.ts";

const STATES: Record<Letter["status"], string> = { draft: "Waits for you", waiting: "In line", sent: "Sent", failed: "Not sent", skipped: "Left out" };

/** What became of one, in a word or two. */
const stateOf = (one: Letter): string => (one.status === "sent" && one.returned ? "Came back" : STATES[one.status]);

/** The emails that need the operator. */
export const unread = (all: Records): Letter[] => all.letters.filter((one) => one.status === "draft" || one.status === "failed");

export function letterTable(list: Letter[], its?: Listing): Block {
	return table(
		[
			opens("Email"),
			{ key: "status", label: "Status", format: "badge" },
			{ key: "kind", label: "About" },
			{ key: "address", label: "To" },
			{ key: "at", label: "When", format: "relative_time" },
		],
		list.map((one) => ({
			open: open("letters", one.id, one.subject || "Its words are deleted"),
			status: stateOf(one),
			kind: LETTERS[one.kind] ?? one.kind,
			address: one.address || "Nobody yet",
			at: new Date((one.sent || one.at) * 1000).toISOString(),
		})),
		"No emails yet.",
		"letters",
		its,
	);
}

const NONE = "Emails can’t be sent yet.";

export function letters(id: Place["id"], all: Records, { emails, templates }: Details, given: Record<string, string>): Block[] {
	const one = all.letters.find((each) => each.id === id);
	const off: Block[] = emails?.on ? [] : [{ type: "banner", variant: "alert", title: "No mail service", description: NONE }, EMAILS];
	if (!one) {
		const [on, silent] = [all.sites.filter((site) => site.letters), all.sites.filter((site) => site.letters && !site.reply_to)];
		return [
			{ type: "header", text: "Emails" },
			{
				type: "context",
				text:
					on.length > 0
						? `Sponsors of ${on.map((site) => site.name).join(", ")} are emailed when you answer their request, when an ad waits for their yes, when a payment is due or late, and when their ad goes live. Results are chosen on each order.`
						: "No site emails its sponsors yet. Turn it on in the site’s own screen, under Emails to sponsors.",
			},
			...(on.length > 0 || (all.part?.total ?? 0) > 0 ? off : []),
			...(silent.length > 0
				? [
						{
							type: "banner",
							variant: "alert",
							title: "There is no address for replies",
							description: `Nothing is sent for ${silent.map((site) => site.name).join(", ")} until its screen has one.`,
						} as Block,
					]
				: []),
			letterTable(onPage(all.letters, all.part), listing(all)),
			...(on.length > 0 && emails?.on && !HEARS_BACK
				? [
						{
							type: "context",
							text: "This server isn’t told yet when an email comes back after it was sent. Cloudflare can tell it, once you add a queue.",
						} as Block,
						{
							type: "actions",
							elements: [
								{
									type: "link",
									label: "How to add it",
									appearance: "secondary",
									target: {
										kind: "external",
										url: "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/emails.md#hear-about-an-email-that-comes-back",
									},
								},
							],
						} as Block,
					]
				: []),
		];
	}
	const order = all.orders.find((each) => each.id === one.order_id);
	const buttons = [
		go("All emails", { view: "letters" }),
		...(order ? [go("Open its order", { view: "orders", id: order.id })] : []),
		...(all.requests.some((each) => each.id === one.request_id) ? [go("Open its request", { view: "requests", id: one.request_id })] : []),
	];
	const said = (label: string, action_id: "address" | "subject" | "text", multiline = false) => ({
		type: "text_input" as const,
		action_id,
		label,
		multiline,
		initial_value: given[action_id] ?? one[action_id],
	});
	const back = one.status === "sent" && one.returned !== "";
	const form = {
		type: "form",
		block_id: `letter-${one.id}-${one.at}-${one.status}-${templates?.filled?.which ?? ""}`,
		fields: [said(`To (up to ${MOST_PEOPLE} addresses, with commas between)`, "address"), said("Subject", "subject"), said("Email", "text", true)],
		submit: { label: back ? "Send it again" : "Send it", action_id: `letter:send:${one.id}` },
	} as Block;
	const words = one.text !== "" && WORDED.includes(one.kind);
	return [
		{ type: "header", text: LETTERS[one.kind] ?? "Email" },
		{ type: "actions", elements: buttons },
		...(words && templates && (one.status !== "sent" || back) ? starting("letters", one.id, templates, one.kind) : []),
		...(one.status === "sent"
			? [
					{
						type: "context",
						text: `Sent on ${new Date(one.sent * 1000).toISOString().slice(0, 10)} to ${one.address || "an address that is deleted by now"}.`,
					} as Block,
					{ type: "section", text: one.subject || "Its words are deleted. They are kept for 90 days." } as Block,
					...(one.text && !back ? [{ type: "code", language: "jsonc", code: one.text } as Block] : []),
					...(back
						? [
								{
									type: "banner",
									variant: "alert",
									title: "It came back",
									description: `${one.returned} Cloudflare may send nothing more to that address. Ask the sponsor for another one, change it on their screen too, and send this again.`,
								} as Block,
								form,
							]
						: []),
				]
			: [
					...off,
					...(one.error
						? [
								{
									type: "banner",
									variant: "alert",
									title: one.status === "failed" ? "It wasn’t sent" : "It couldn’t be sent yet",
									description: one.error,
								} as Block,
							]
						: []),
					...(one.status === "waiting" ? [{ type: "context", text: "It is in line and goes by itself. Send it from here to change it first." } as Block] : []),
					form,
					{
						type: "actions",
						elements: [{ type: "button", action_id: "letter-skip", label: "Don’t send it", value: one.id, style: "danger" }],
					} as Block,
				]),
		...(words ? asTemplate("letters", one.id, all) : []),
	];
}
