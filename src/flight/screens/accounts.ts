/** The Sponsor accounts screen: who can sign in for which sponsors, and the links they make their passkeys with. */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { type Listed, ROLES } from "../accounts.ts";
import type { Records } from "../store.ts";
import { brief } from "../time.ts";
import { go, heading, open, opens, options, table, typed } from "./shared.ts";

const GUIDE = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/bookings.md#let-a-sponsor-or-an-agency-sign-in";

const day = (seconds: number): string => brief(new Date(seconds * 1000).toISOString().slice(0, 10));

/** Where an account stands, in a word or two. Without a passkey for this address it lets nobody in. */
function state(one: Listed, host: string): string {
	if (!one.enabled) return "Off";
	if (one.passkeys.some((each) => each.host === host)) return "Can sign in";
	return one.invited > 0 ? "Invited" : "Needs a link";
}

/** The accounts of a list, or of one sponsor's screen. */
export function accountTable(some: Listed[], server: string, empty: string): Block {
	const { hostname } = new URL(server);
	return table(
		[
			opens("Account"),
			{ key: "state", label: "Status", format: "badge" },
			{ key: "sponsors", label: "Sponsors", long: true },
			{ key: "used", label: "Last signed in" },
		],
		some.map((one) => ({
			open: open("accounts", one.id, one.name),
			state: state(one, hostname),
			sponsors: one.linked.map((each) => `${each.name}${each.role === "results" ? " (results only)" : ""}`).join(", ") || "None",
			used: one.used > 0 ? day(one.used) : "Never",
			by: { used: one.used },
		})),
		empty,
		"accounts",
	);
}

const sponsorField = (all: Records, chosen: string): FormField => ({
	type: "select",
	action_id: "sponsor",
	label: "Sponsor",
	options: [{ value: "", label: "Choose one" }, ...all.sponsors.map((one) => ({ value: String(one.id), label: one.name }))],
	initial_value: chosen,
});
const roleField = (chosen: string): FormField => ({
	type: "select",
	action_id: "role",
	label: "What they can do",
	options: options(ROLES),
	initial_value: chosen,
});

const press = (action_id: string, label: string, value: unknown, confirm?: { title: string; text: string; danger?: boolean }): ActionElement =>
	({
		type: "button",
		action_id,
		label,
		value,
		style: confirm?.danger ? "danger" : "secondary",
		...(confirm && { confirm: { title: confirm.title, text: confirm.text, confirm: label, deny: "Cancel", ...(confirm.danger && { style: "danger" }) } }),
	}) as ActionElement;

export function accounts(id: number | "new" | undefined, all: Records, some: Listed[], given: Record<string, string>, server: string, link = ""): Block[] {
	const one = some.find((each) => each.id === id);
	if (one) return account(one, all, given, server, link);
	const adding: Block =
		all.sponsors.length === 0
			? { type: "context", text: "Add a sponsor first." }
			: {
					type: "form",
					block_id: `account-new-${all.version}`,
					fields: [
						{
							type: "text_input",
							action_id: "name",
							label: "Name (they see it too)",
							placeholder: "Ana at Bright Media",
							initial_value: typed(given, "account:new", "name") ?? "",
						},
						sponsorField(all, typed(given, "account:new", "sponsor") ?? given.sponsor ?? ""),
						roleField(typed(given, "account:new", "role") ?? "order"),
					],
					submit: { label: "Add the account", action_id: "account:new" },
				};
	if (id === "new")
		return [
			{ type: "header", text: "New account" },
			{ type: "actions", elements: [go("All accounts", { view: "accounts" })] },
			{ type: "context", text: "Someone who looks after one sponsor or several, such as an agency. You link more sponsors after you add it." },
			adding,
		];
	return [
		{ type: "header", text: "Sponsor accounts" },
		{ type: "actions", elements: [go("Add an account", { view: "accounts", id: "new" }, "primary")] },
		{
			type: "section",
			text: "One sign-in for someone who looks after one sponsor or several. It is optional: the private links of every order go on working without it.",
			accessory: { type: "link", label: "How accounts work", appearance: "secondary", target: { kind: "external", url: GUIDE } },
		},
		accountTable(some, server, "Nobody has an account yet. Add one, link it to its sponsors, then give its owner a link to make a passkey."),
	];
}

function account(one: Listed, all: Records, given: Record<string, string>, server: string, link: string): Block[] {
	const { hostname } = new URL(server);
	const here = one.passkeys.filter((each) => each.host === hostname);
	const elsewhere = [...new Set(one.passkeys.filter((each) => each.host !== hostname).map((each) => each.host))];
	const was = (field: string) => typed(given, `account-link:${one.id}`, field);
	return [
		{ type: "header", text: one.name },
		{ type: "actions", elements: [go("All accounts", { view: "accounts" })] },
		...(one.enabled ? [] : [{ type: "banner", title: "This account is off", description: "Nobody can sign in to it." } as Block]),
		heading("Signing in"),
		table(
			[
				{ key: "what", label: "" },
				{ key: "said", label: "" },
			],
			[
				{ what: "Status", said: state(one, hostname) },
				{ what: "Passkeys", said: here.length === 0 ? "None for this address" : String(here.length) },
				...(elsewhere.length > 0
					? [{ what: "At another address", said: `Passkeys made at ${elsewhere.join(", ")} don’t work here. Give them a new link.` }]
					: []),
				{ what: "Last signed in", said: one.used > 0 ? day(one.used) : "Never" },
				...(one.invited > 0 ? [{ what: "Link", said: `One waits to be used until ${day(one.invited)}` }] : []),
			],
			"",
		),
		...(link
			? [
					{
						type: "banner",
						title: "Send this link now: it isn’t shown again",
						description:
							"It works once, for three days, and whoever opens it gets into the account. Send it only to an address or a number you know is theirs.",
					} as Block,
					{ type: "code", language: "jsonc", code: link } as Block,
					{ type: "context", text: `Later they sign in at ${server}/account.` } as Block,
				]
			: []),
		...(one.enabled
			? [
					{
						type: "actions",
						elements: [
							press(
								"account-invite",
								one.passkeys.length > 0 || one.invited > 0 ? "Make a new link" : "Make a link",
								one.id,
								one.passkeys.length > 0
									? {
											title: "Make a new link?",
											text: "It is for someone who lost their passkey, or whose passkey is for another address. Once it is used, all their earlier passkeys stop working. If someone else may have one, turn the account off first, which ends them now. Be sure that it is them who asks: call them, or write to an address you already had.",
										}
									: undefined,
							),
						],
					} as Block,
				]
			: []),
		heading("Sponsors"),
		table(
			[
				{ key: "sponsor", label: "Sponsor", format: "element" },
				{ key: "role", label: "What they can do" },
				{ key: "end", label: "", format: "element" },
			],
			one.linked.map((each) => ({
				sponsor: open("sponsors", each.sponsor, each.name),
				role: ROLES[each.role],
				end: press(
					"account-unlink",
					"Unlink",
					{ id: one.id, sponsor: each.sponsor },
					{
						title: `Unlink ${each.name}?`,
						text: "They no longer see this sponsor’s bookings here, from their next click. Private links they were sent go on working: replace those on the orders.",
						danger: true,
					},
				),
			})),
			"It isn’t linked to a sponsor, so it shows nothing.",
		),
		{
			type: "accordion",
			block_id: `account-link-box-${one.id}-${one.linked.length}`,
			label: "Link a sponsor, or change what they can do",
			default_open: one.linked.length === 0 || was("sponsor") !== null,
			blocks: [
				{
					type: "form",
					block_id: `account-link-${one.id}-${all.version}`,
					fields: [sponsorField(all, was("sponsor") ?? ""), roleField(was("role") ?? "order")],
					submit: { label: "Save", action_id: `account-link:${one.id}` },
				},
			],
		} as Block,
		heading("The account"),
		{
			type: "form",
			block_id: `account-${one.id}-${all.version}`,
			fields: [
				{ type: "text_input", action_id: "name", label: "Name (they see it too)", initial_value: typed(given, `account:${one.id}`, "name") ?? one.name },
			],
			submit: { label: "Save the name", action_id: `account:${one.id}` },
		},
		{
			type: "actions",
			elements: [
				one.enabled
					? press("account-off", "Turn it off", one.id, {
							title: "Turn it off?",
							text: "They are signed out everywhere, and their passkeys stop working for good. To let them in again, turn it on and make a new link.",
						})
					: press("account-on", "Turn it on", one.id),
				press("account-delete", "Delete", one.id, {
					title: `Delete “${one.name}”?`,
					text: "Their passkeys no longer open anything. The sponsors, their orders and private links stay.",
					danger: true,
				}),
			],
		},
	];
}
