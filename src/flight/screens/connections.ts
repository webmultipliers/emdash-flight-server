/** The Connections screen: the Stripe account sponsors pay to, and other tools that are told what happens here, or read it. */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { ABOUT, type Connection, type Kind } from "../connections.ts";
import { FILES } from "../feeds.ts";
import type { PayAccount } from "../pay.ts";
import type { Records } from "../store.ts";
import { PERMISSIONS } from "../stripe.ts";
import { heading, options } from "./shared.ts";

const GUIDE = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/connections.md";

function fields(kind: Kind, one?: Connection): FormField[] {
	const chosen = one?.covers.split(",") ?? (kind === "send" ? Object.keys(ABOUT) : ["results"]);
	return [
		{ type: "text_input", action_id: "name", label: "Name, for you", placeholder: kind === "send" ? "CRM" : "Spreadsheet", initial_value: one?.name ?? "" },
		...(kind === "send"
			? [{ type: "text_input" as const, action_id: "url", label: "The address your tool gave you", placeholder: "https://", initial_value: one?.url ?? "" }]
			: []),
		{
			type: "checkbox",
			action_id: "covers",
			label: kind === "send" ? "Tell it when" : "What it can read",
			options: options(kind === "send" ? ABOUT : FILES),
			initial_value: chosen,
		},
		{
			type: "toggle",
			action_id: "people",
			label: "Contact details too: email addresses, and what sponsors wrote to you",
			initial_value: one?.people === 1,
		},
	];
}

/** How a connection is doing, in a line. */
function said(one: Connection): string {
	if (one.error)
		return one.enabled ? `The last try failed. ${one.error} It is tried again, and then told everything in order.` : `It stopped after two days. ${one.error}`;
	if (!one.enabled) return one.kind === "send" ? "Off. Once it is on again, it is told what it missed." : "Off. Its addresses don’t work.";
	const last = one.used ? new Date(one.used * 1000).toISOString().slice(0, 16).replace("T", " ") : "";
	if (one.kind === "send") return last ? `It last took a message on ${last} UTC.` : "Nothing has happened to tell it yet. Send a test to try it.";
	return last ? `It last read on ${last} UTC, or up to an hour later.` : "Nobody has read it yet.";
}

function shown(one: Connection, server: string, version: number): Block {
	const button = (action_id: string, label: string, confirm?: { title: string; text: string; danger?: boolean }): ActionElement => ({
		type: "button",
		action_id,
		label,
		value: one.id,
		style: confirm?.danger ? "danger" : "secondary",
		...(confirm && {
			confirm: { title: confirm.title, text: confirm.text, confirm: label, deny: "Cancel", ...(confirm.danger && { style: "danger" as const }) },
		}),
	});
	const code = (text: string): Block => ({ type: "code", language: "jsonc", code: text });
	const sends = one.kind === "send";
	return {
		type: "accordion",
		block_id: `one-${one.id}`,
		label: `${one.name}: ${one.error ? "not reached" : one.enabled ? (sends ? "is told" : "reads") : "off"}`,
		default_open: one.used === 0 || one.error !== "",
		blocks: [
			{ type: "context", text: said(one) },
			...(sends
				? [{ type: "context", text: "Its signing key, for a tool that checks where a message is from:" } as Block, code(one.secret)]
				: one.covers.split(",").flatMap((file): Block[] => [{ type: "context", text: `${FILES[file]}:` }, code(`${server}/data/${one.secret}/${file}.csv`)])),
			{
				type: "actions",
				elements: [
					...(sends ? [button("connect-test", "Send a test")] : []),
					button(one.enabled ? "connect-off" : "connect-on", one.enabled ? "Turn it off" : "Turn it on"),
					button("connect-key", sends ? "New signing key" : "New addresses", {
						title: sends ? "Replace the key?" : "Replace the addresses?",
						text: sends ? "A tool that checks messages needs the new one." : "The ones it has now stop working at once.",
					}),
					button("connect-delete", "Delete", { title: `Delete “${one.name}”?`, text: "What the tool has already stays there.", danger: true }),
				],
			},
			{
				type: "form",
				block_id: `connection-${one.id}-${version}`,
				fields: fields(one.kind, one),
				submit: { label: "Save", action_id: `connect:${one.kind}:${one.id}` },
			},
		],
	};
}

const adding = (kind: Kind, label: string, version: number): Block => ({
	type: "accordion",
	// Another ID after a save, so that it closes.
	block_id: `add-${kind}-${version}`,
	label,
	blocks: [
		{
			type: "form",
			block_id: `connection-${kind}-${version}`,
			fields: fields(kind),
			submit: { label: "Add it", action_id: `connect:${kind}:new` },
		},
	],
});

const PAYING = "https://github.com/webmultipliers/emdash-flight-server/blob/main/docs/payments.md";
const KEYS = "https://dashboard.stripe.com/apikeys";

/** Stripe: how to connect it, or how it is doing. */
function paying(stripe: PayAccount | null, version: number): Block[] {
	const at = (seconds: number) => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;
	const form: Block = {
		type: "form",
		block_id: `stripe-${version}`,
		fields: [{ type: "secret_input", action_id: "key", label: "Restricted key", placeholder: "rk_live_…" }],
		submit: { label: stripe ? "Use this key instead" : "Connect Stripe", action_id: "stripe" },
	};
	const steps: Block[] = [
		{
			type: "section",
			text: "In Stripe, press Create secret key and choose custom permissions, not full access. Set these, and leave the others at None:",
			accessory: { type: "link", label: "Make the key in Stripe", appearance: "secondary", target: { kind: "external", url: KEYS } },
		},
		{ type: "fields", fields: PERMISSIONS.map(({ name, what }) => ({ label: name, value: what })) },
		{
			type: "context",
			text: "Such a key can’t send your money anywhere. It is kept on this server, never shown again, and is in no backup. To try it first, use one from a Stripe sandbox, which starts with rk_test_.",
		},
		form,
	];
	const intro: Block = {
		type: "section",
		text: stripe
			? "Sponsors pay what an order owes from their private page. The money goes straight to your Stripe account, and the order says that it is paid by itself. You give money back in Stripe, and that shows on the order too."
			: "Let sponsors pay by card or from their bank, straight to your own Stripe account. An order then says by itself that it is paid.",
		accessory: { type: "link", label: "How payments work", appearance: "secondary", target: { kind: "external", url: PAYING } },
	};
	if (!stripe)
		return [
			heading("Payments with Stripe"),
			intro,
			{ type: "accordion", block_id: `stripe-add-${version}`, label: "Connect your Stripe account", blocks: steps },
		];
	return [
		heading("Payments with Stripe"),
		...(stripe.error
			? [
					{
						type: "banner",
						variant: "error",
						title: "Sponsors can’t pay right now",
						description: `${stripe.error} Give it another key below, or wait if Stripe has a problem.`,
					} as Block,
				]
			: stripe.live
				? []
				: [
						{
							type: "banner",
							title: "This is a sandbox",
							description:
								"Payments are only tests. An order paid that way says that it is paid, and runs if it goes live once it is paid. Use a live key before you send sponsors here.",
						} as Block,
					]),
		intro,
		{
			type: "fields",
			fields: [
				{ label: "Payments", value: stripe.live ? "Real" : "Tests, in a sandbox" },
				{ label: "Key", value: `Ends in ${stripe.ending}` },
				{ label: "Last asked", value: at(stripe.looked) },
			],
		},
		{
			type: "accordion",
			block_id: `stripe-change-${version}`,
			label: "Change the key or disconnect",
			default_open: stripe.error !== "",
			blocks: [
				...steps,
				{
					type: "actions",
					elements: [
						{
							type: "button",
							action_id: "stripe-off",
							label: "Disconnect Stripe",
							style: "danger",
							confirm: {
								title: "Disconnect Stripe?",
								text: "Sponsors can no longer pay from their page, and refunds you make in Stripe no longer show here. What was paid stays on its orders.",
								confirm: "Disconnect Stripe",
								deny: "Cancel",
								style: "danger",
							},
						},
					],
				},
			],
		},
	];
}

export function connections(all: Records, some: Connection[], stripe: PayAccount | null, server: string): Block[] {
	return [
		{ type: "header", text: "Connections" },
		...paying(stripe, all.version),
		heading("Other tools"),
		{
			type: "section",
			text: "Let another tool know what happens here, such as a spreadsheet, a CRM or your bookkeeping. It can be told when something changes, or read whenever it likes. None of them can change anything.",
			accessory: { type: "link", label: "How to connect one", appearance: "secondary", target: { kind: "external", url: GUIDE } },
		},
		...some.map((one) => shown(one, server, all.version)),
		adding("send", "Tell a tool when something changes", all.version),
		adding("read", "Let a tool read your numbers", all.version),
		...(some.some((one) => one.kind === "read")
			? [{ type: "context", text: "Whoever has an address can read what is there. Share it only with the tool it is for." } as Block]
			: []),
	];
}
