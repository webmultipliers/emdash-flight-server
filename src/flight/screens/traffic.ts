/** Traffic quality, the screen of what counts as a view: whose are left out, who is blocked, the limits, and what becomes of flagged ones (rules.ts). */

import type { Block, FormField } from "@emdash-cms/blocks/server";

import { leftOut } from "../report.ts";
import { DEFAULTS, differing, FATES, FLAGGED, inWords, LABELS, type Rules, SURE } from "../rules.ts";
import type { Records } from "../store.ts";
import { go, heading, open, opens, options, stats, table, typed } from "./shared.ts";

export interface Traffic {
	/** Each website's own rules, with everyone's at 0. */
	rules: Map<number, Rules>;
	/** What came of the last days, on every website. */
	counted: number;
	refused: { reason: string; refused: number }[];
	/** The address whoever looks is at, or empty. */
	address: string;
}

export const NO_RULES: Traffic = { rules: new Map([[0, DEFAULTS]]), counted: 0, refused: [], address: "" };
/** How many days back the page says what was left out. */
export const LOOKS_BACK = 30;

/** An address as a form takes it. A home or an office has a whole range of the new kind, and a computer there keeps changing within it. */
const asRange = (address: string): string =>
	address.includes(":") && !address.includes(".") && !address.split(":").slice(0, 4).includes("")
		? `${address.split(":").slice(0, 4).join(":")}::/64`
		: address;

/** The forms, by the tab each is in. Each says only what is in it, and the rest stays as it was. */
function forms(site: number, rules: Rules, given: Record<string, string>, address: string): Record<"visitors" | "lists" | "flagged" | "limits", Block> {
	const action = `traffic:${site}`;
	const was = (name: keyof Rules, or: string) => typed(given, action, name) ?? or;
	// A save in one tab leaves what was typed in another: a form is a new one only once its own rules are others.
	const form = (tab: string, some: FormField[]): Block => ({
		type: "form",
		block_id: `traffic-${tab}-${site}-${JSON.stringify(some.map((one) => rules[one.action_id as keyof Rules]))}`,
		fields: some,
		submit: { label: "Save", action_id: action },
	});
	const choice = (name: "hosting" | "automated" | "blocked" | "sure" | "flagged", more: string, names: Record<string, string>): FormField => ({
		type: "select",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		options: options(names),
		initial_value: was(name, rules[name]),
	});
	const text = (name: keyof Rules, more: string, value: string, placeholder: string): FormField => ({
		type: "text_input",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		placeholder,
		initial_value: was(name, value),
	});
	const list = (name: "networks" | "trusted" | "addresses" | "countries" | "agents", more: string, placeholder: string): FormField => {
		const value = name === "networks" || name === "trusted" ? rules[name].map((one) => `AS${one}`) : rules[name];
		return { ...text(name, more, value.join(", "), placeholder), multiline: value.length > 5 } as FormField;
	};
	const limit = (name: "day_most" | "click_after" | "network_hour" | "placement_hour", more: string, placeholder: string): FormField =>
		text(name, more, rules[name] === 0 ? "" : String(rules[name]), placeholder);
	const flag = (name: "judging" | "emails", more = ""): FormField => ({
		type: "toggle",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		initial_value: was(name, String(rules[name])) === "true",
	});
	const { out, none } = FATES;
	return {
		visitors: form("visitors", [
			choice("hosting", ", such as Amazon and Google Cloud. Most programs run there, and some VPNs do too", FATES),
			choice("automated", ", by their own word. Websites are tested and copied with them", FATES),
		]),
		lists: form("lists", [
			list("addresses", ` (separated by commas, ranges too.${address ? ` You are at ${asRange(address)}` : ""})`, "203.0.113.7, 203.0.113.0/24"),
			list("networks", " (by their numbers, as flagged views name them)", "AS64500, AS64501"),
			list("countries", " (by their two letters or names)", "NL, Belgium"),
			list("agents", " (part of the name a browser gives itself)", "ExampleMonitor"),
			choice("blocked", ", whom you list here", { out, none }),
			list("trusted", " (by their numbers. They are never flagged, even at a hosting company)", "AS64502"),
		]),
		flagged: form("flagged", [
			flag("judging", ". Each hour is compared with that placement’s own last two weeks"),
			{
				...choice(
					"sure",
					", before it flags something. Less sure finds more, and is wrong more often",
					Object.fromEntries(Object.entries(SURE).map(([key, one]) => [key, one.name])),
				),
				condition: { field: "judging", eq: true },
			},
			choice("flagged", ", also those over a limit", FLAGGED),
			flag("emails"),
		]),
		limits: form("limits", [
			limit("day_most", ", for each flight in its placement (empty for no limit)", "10000"),
			limit("placement_hour", " (what is over it is flagged. Empty for no limit)", "5000"),
			limit("network_hour", ", in each placement (what is over it is flagged. Empty for no limit)", "1000"),
			limit("click_after", ", from when the ad was chosen. The view still counts (empty for one second)", "3"),
		]),
	};
}

/** The tabs with the choices, the same for every website and for one. */
function tabs(site: number, before: { label: string; blocks: Block[] }[], rules: Rules, given: Record<string, string>, address: string): Block {
	const { visitors, lists, flagged, limits } = forms(site, rules, given, address);
	return {
		type: "tab",
		block_id: `tabs-traffic-${site}`,
		panels: [
			...before,
			{ label: "Visitors", blocks: [visitors] },
			{ label: "Block and allow", blocks: [lists] },
			{ label: "Flagged views", blocks: [flagged] },
			{ label: "Limits", blocks: [limits] },
		],
	};
}

export function traffic(id: number | undefined, all: Records, { rules, counted, refused, address }: Traffic, given: Record<string, string>): Block[] {
	const common = rules.get(0) ?? DEFAULTS;
	const site = all.sites.find((one) => one.id === id);
	if (site) {
		const own = rules.get(site.id);
		return [
			{ type: "header", text: `Traffic quality on ${site.name}` },
			{
				type: "actions",
				elements: [
					go("Every website", { view: "traffic" }),
					...(own
						? [
								{
									type: "button" as const,
									action_id: "traffic-drop",
									label: "Use the common rules",
									value: site.id,
									style: "secondary" as const,
									confirm: {
										title: "Use the common rules?",
										text: `What you chose for ${site.name} alone is deleted.`,
										confirm: "Use them",
										deny: "Keep its own",
									},
								},
							]
						: []),
				],
			},
			{
				type: "context",
				text: own
					? "This website has rules of its own. What you change for every website doesn’t change them."
					: "This website goes by the same rules as every website. Save any of these to give it its own.",
			},
			tabs(site.id, [], own ?? common, given, address),
		];
	}
	const left = refused.reduce((so, one) => so + one.refused, 0);
	const several = all.sites.length > 1;
	const overview: Block[] = [
		{
			type: "section",
			text: `${several ? "These rules hold on every website that has none of its own. " : ""}A change goes for new views of ads on websites. What was counted stays.`,
		},
		stats([
			{ label: "Counted", value: counted, description: `The last ${LOOKS_BACK} days` },
			{ label: "Left out", value: left, description: "Views and messages" },
		]),
		...(left > 0 ? [{ type: "context", text: leftOut(refused) } as Block] : []),
		{ type: "actions", elements: [go("See flagged views", { view: "reports" })] },
		...(several
			? [
					heading("One website alone"),
					table(
						[opens("Website"), { key: "rules", label: "Rules" }],
						all.sites.map((one) => {
							const own = rules.get(one.id);
							const names = own ? differing(own, common) : [];
							return {
								open: open("traffic", one.id, one.name),
								rules: !own
									? "The common ones"
									: names.length === 0
										? "Its own, the same for now"
										: names.map((name) => `${LABELS[name]}: ${inWords(own, name)}`).join(". "),
							};
						}),
						"No website yet.",
						"traffic-sites",
					),
				]
			: []),
	];
	return [{ type: "header", text: "Traffic quality" }, tabs(0, [{ label: "Overview", blocks: overview }], common, given, address)];
}
