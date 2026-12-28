/** The Templates screen, what a file brought, and the buttons that keep something as a template and start from one. */

import type { ActionElement, Block, FormField } from "@emdash-cms/blocks/server";

import { said as named } from "../../admin/form.ts";
import { outside } from "../html.ts";
import { linksIn } from "../inside.ts";
import type { Ad } from "../creative.ts";
import type { View } from "../places.ts";
import { LETTERS, type WORDED } from "../sending.ts";
import type { Records } from "../store.ts";
import { type Filled, FROM, KINDS, STARTS, type Template } from "../templates.ts";
import { fields } from "./forms.ts";
import { websOf } from "../sites.ts";
import { go, heading, open, opens, said, table } from "./shared.ts";

/** Where the middleware gives out and takes a file of them. */
export const TEMPLATES = "/_emdash/admin/flight-templates";

/** The most that are offered beside a form. The others are on their own screen. */
const MOST = 5;

export interface Templating {
	list: Template[];
	/** The one that is in the form now. */
	filled?: Filled;
	/** Whether whoever looks can take a file, which is an administrator's. */
	takes?: boolean;
}

const button = (action_id: string, label: string, value: unknown, style: "primary" | "secondary" | "danger" = "secondary"): ActionElement =>
	({ type: "button", action_id, label, value, style }) as ActionElement;

/** Ways to start: from a template, or where there is none, from what is common. */
export function starting(view: View, id: number | "new", { list, filled }: Templating, letter?: string): Block[] {
	const fits = list.filter((one) => one.waits === 0 && one.kind === FROM[view] && (!letter || one.values.for === letter));
	const offers: [string, string][] =
		fits.length > 0 || view !== "packages" ? fits.map((one) => [String(one.id), one.name]) : Object.entries(STARTS).map(([key, one]) => [key, one.name]);
	if (offers.length === 0) return [];
	const place = { view, id, ...(view === "sites" && { tab: "Settings" }) };
	return [
		{ type: "context", text: filled ? `“${filled.name}” is in the form. Nothing is saved yet. Or start from:` : "Start from:" },
		{
			type: "actions",
			elements: [
				...offers.slice(0, MOST).map(([template, name]) => go(name, { ...place, given: { template } })),
				...(offers.length > MOST ? [go("All templates", { view: "templates" })] : []),
			],
		},
	];
}

/** The button that keeps what is on a screen as a template. */
export function asTemplate(view: View, id: number, all: Records): Block[] {
	const label =
		view === "sites"
			? all.sites.find((one) => one.id === id)?.terms
				? "Save its terms as a template"
				: ""
			: view === "letters"
				? "Save its words as a template"
				: "Save as a template";
	return label ? [{ type: "actions", elements: [button("template-keep", label, { view, id })] }] : [];
}

const NOTHING = [undefined, null, "", "0", 0, false];
/** What a form asks that a template never answers. */
const ASKED = ["placements", "site_id", "sponsor_id", "enabled", "offers_until", "html", "coupon_ends", "counts_to"];

/** What a template holds, as its form says it. */
function holding(one: Template, all: Records): Block[] {
	const values = Object.fromEntries(
		Object.entries(one.values).map(([name, value]) => [name, typeof value === "boolean" ? String(Number(value)) : String(value)]),
	);
	if (one.kind === "terms") return [{ type: "section", text: values.terms }];
	if (one.kind === "email")
		return [
			{ type: "fields", fields: [{ label: "Subject", value: values.subject }] },
			{ type: "section", text: values.text },
		];
	const shows = (field: FormField): boolean => {
		const { condition, initial_value: value } = field as { condition?: { in?: string[]; eq?: string }; initial_value?: unknown };
		if (ASKED.includes(field.action_id) || NOTHING.includes(value as string) || (Array.isArray(value) && value.length === 0)) return false;
		return !condition || (condition.in ?? [condition.eq]).includes(values.format ?? "text");
	};
	const its = fields(one.kind, all, "new", values, "", []).filter(shows);
	const words = said({ type: "form", fields: its.map((field) => ({ ...field, label: named(field.label).label })), submit: { label: "", action_id: "" } });
	const links = one.kind === "creatives" ? linksIn({ ...values, cards: cardsIn(values) } as unknown as Ad).filter(({ url }) => url) : [];
	const hosts = values.html ? outside(values.html) : [];
	return [
		words,
		...(links.length > 1 ? [{ type: "context", text: `It leads to ${[...new Set(links.map(({ url }) => url))].join(", ")}` } as Block] : []),
		...(values.html
			? [
					heading("Its HTML"),
					{
						type: "context",
						text: hosts.length > 0 ? `It loads from ${hosts.join(", ")}.` : "It loads nothing from other websites that can be seen in it.",
					} as Block,
					{ type: "code", language: "jsonc", code: values.html } as Block,
				]
			: []),
	];
}

/** The links of an ad's other cards, as a list. */
const cardsIn = (values: Record<string, string>): string =>
	JSON.stringify(
		Object.entries(values)
			.filter(([name]) => /^card_\d+_url$/.test(name))
			.map(([, url]) => ({ url })),
	);

const file = (label: string, server: string, id?: number): ActionElement => ({
	...{ type: "link", label, appearance: "secondary" },
	target: { kind: "external", url: `${server}${TEMPLATES}${id === undefined ? "" : `?id=${id}`}` },
});

export function templates(
	id: number | "new" | "many" | undefined,
	all: Records,
	{ list, takes }: Templating,
	given: Record<string, string>,
	server: string,
): Block[] {
	const one = list.find((each) => each.id === id);
	if (one) return template(one, all, given, server);
	const [waits, kept] = [list.filter((each) => each.waits === 1), list.filter((each) => each.waits === 0)];
	return [
		{ type: "header", text: "Templates" },
		{
			type: "context",
			text: "What your next package, ad, terms or email can start from. A template only fills in a form: nothing is saved or shown until you save that.",
		},
		...(takes || kept.length > 0
			? [
					{
						type: "actions",
						elements: [...(takes ? [file("Bring some from a file", server)] : []), ...(kept.length > 0 ? [file("Download all of them", server, 0)] : [])],
					} as Block,
				]
			: []),
		...(waits.length > 0
			? [
					heading("From your file, waiting for your yes"),
					{ type: "context", text: "Open each one and read it before you keep it. What you leave is deleted within a week." } as Block,
					listed(waits, "Nothing waits."),
					heading("Yours"),
				]
			: []),
		listed(kept, "None yet. Open a package, an ad, a site’s Settings or an email, and press “Save as a template”."),
	];
}

const listed = (some: Template[], empty: string): Block =>
	table(
		[opens("Template"), { key: "kind", label: "Kind" }, { key: "actor", label: "Kept by" }, { key: "at", label: "When", format: "relative_time" }],
		some.map((each) => ({
			open: open("templates", each.id, each.name),
			kind: each.kind === "email" ? `${KINDS.email}: ${LETTERS[each.values.for as (typeof WORDED)[number]]}` : KINDS[each.kind],
			actor: each.actor,
			at: new Date(each.at * 1000).toISOString(),
		})),
		empty,
	);

function template(one: Template, all: Records, given: Record<string, string>, server: string): Block[] {
	const back = go("All templates", { view: "templates" });
	if (one.waits === 1)
		return [
			{ type: "header", text: one.name },
			{ type: "actions", elements: [back] },
			{
				type: "banner",
				variant: "default",
				title: "It came in a file",
				description: "Read what it says and where it leads. Once you keep it, it can fill in a form, and nothing more.",
			},
			...holding(one, all),
			{ type: "actions", elements: [button("template-take", "Keep it", one.id, "primary"), button("template-drop", "Delete it", one.id, "danger")] },
		];
	const use: ActionElement[] =
		one.kind === "terms"
			? websOf(all.sites)
					.slice(0, MOST)
					.map((site) => go(`Use on ${site.name}`, { view: "sites", id: site.id, tab: "Settings", given: { template: String(one.id) } }))
			: one.kind === "email"
				? []
				: [
						go(
							one.kind === "packages" ? "Start a package from it" : "Start an ad from it",
							{ view: one.kind, id: "new", given: { template: String(one.id) } },
							"primary",
						),
					];
	const words: FormField[] = (
		one.kind === "terms"
			? [["terms", "Terms"]]
			: one.kind === "email"
				? [
						["subject", "Subject"],
						["text", "Email. {link} becomes the sponsor’s own link, and {sponsor}, {website}, {days} and {last day} what they are in each email"],
					]
				: []
	).map(([action_id, label]) => ({
		...{ type: "text_input", action_id, label, multiline: action_id !== "subject" },
		initial_value: given[action_id] ?? String(one.values[action_id] ?? ""),
	}));
	return [
		{ type: "header", text: one.name },
		{ type: "actions", elements: [...use, back, file("Download it", server, one.id)] },
		...(one.kind === "email"
			? [
					{
						type: "context",
						text: `For the email “${LETTERS[one.values.for as (typeof WORDED)[number]]}”. Open one that waits for you in the Outbox, and start from this.`,
					} as Block,
				]
			: []),
		...(words.length === 0 ? holding(one, all) : []),
		{
			type: "form",
			block_id: `template-${one.id}-${String(one.name).length}`,
			fields: [{ type: "text_input", action_id: "name", label: "Name of the template", initial_value: given.name ?? one.name }, ...words],
			submit: { label: "Save", action_id: `template:${one.id}` },
		},
		{ type: "actions", elements: [button("template-drop", "Delete this template", one.id, "danger")] },
	];
}
