/** The screen of what counts as a view: whose are left out, who is blocked, the limits, and what becomes of flagged ones (rules.ts). */

import type { Block } from "@emdash-cms/blocks/server";

import { leftOut } from "../report.ts";
import { DEFAULTS, differing, FATES, FLAGGED, inWords, LABELS, type Rules, SURE } from "../rules.ts";
import type { Records } from "../store.ts";
import type { Placed } from "./forms.ts";
import { go, heading, open, opens, options, stats, table, typed } from "./shared.ts";

export interface Counting {
	/** Each website's own rules, with everyone's at 0. */
	rules: Map<number, Rules>;
	/** What came of the last days, on every website. */
	counted: number;
	refused: { reason: string; refused: number }[];
	/** The address whoever looks is at, or empty. */
	address: string;
}

export const NO_RULES: Counting = { rules: new Map([[0, DEFAULTS]]), counted: 0, refused: [], address: "" };
/** How many days back the page says what was left out. */
export const LOOKS_BACK = 30;

/** An address as a form takes it. A home or an office has a whole range of the new kind, and a computer there keeps changing within it. */
const asRange = (address: string): string =>
	address.includes(":") && !address.includes(".") && !address.split(":").slice(0, 4).includes("")
		? `${address.split(":").slice(0, 4).join(":")}::/64`
		: address;

function fields(rules: Rules, given: Record<string, string>, action: string, address: string): Placed[] {
	const was = (name: keyof Rules, or: string) => typed(given, action, name) ?? or;
	const part = (group: string, folds: boolean, some: Placed[]): Placed[] => some.map((one) => ({ ...one, group, ...(folds && { folds }) }));
	const choice = (name: "hosting" | "automated" | "blocked" | "sure" | "flagged", more: string, names: Record<string, string>): Placed => ({
		type: "select",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		options: options(names),
		initial_value: was(name, rules[name]),
	});
	const text = (name: keyof Rules, more: string, value: string, placeholder: string): Placed => ({
		type: "text_input",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		placeholder,
		initial_value: was(name, value),
	});
	const list = (name: "networks" | "trusted" | "addresses" | "countries" | "agents", more: string, placeholder: string): Placed => {
		const value = name === "networks" || name === "trusted" ? rules[name].map((one) => `AS${one}`) : rules[name];
		return { ...text(name, more, value.join(", "), placeholder), multiline: value.length > 5 } as Placed;
	};
	const limit = (name: "day_most" | "click_after" | "network_hour" | "placement_hour", more: string, placeholder: string): Placed =>
		text(name, more, rules[name] === 0 ? "" : String(rules[name]), placeholder);
	const flag = (name: "judging" | "emails", more = ""): Placed => ({
		type: "toggle",
		action_id: name,
		label: `${LABELS[name]}${more}`,
		initial_value: was(name, String(rules[name])) === "true",
	});
	const { out, none } = FATES;
	return [
		...part("Visitors", false, [
			choice("hosting", ", such as Amazon and Google Cloud. Most programs run there, and some VPNs do too", FATES),
			choice("automated", ", by their own word. Websites are tested and copied with them", FATES),
			choice("blocked", ", whom you list under Block and allow", { out, none }),
		]),
		...part("Flagged views", false, [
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
		...part("Block and allow", true, [
			list("addresses", ` (separated by commas, ranges too.${address ? ` You are at ${asRange(address)}` : ""})`, "203.0.113.7, 203.0.113.0/24"),
			list("networks", " (by their numbers, as flagged views name them)", "AS64500, AS64501"),
			list("countries", " (by their two letters or names)", "NL, Belgium"),
			list("agents", " (part of the name a browser gives itself)", "ExampleMonitor"),
			list("trusted", " (by their numbers. They are never flagged, even at a hosting company)", "AS64502"),
		]),
		...part("Limits", true, [
			limit("day_most", ", for each flight in its placement (empty for no limit)", "10000"),
			limit("placement_hour", " (what is over it is flagged. Empty for no limit)", "5000"),
			limit("network_hour", ", in each placement (what is over it is flagged. Empty for no limit)", "1000"),
			limit("click_after", ", from when the ad was chosen. The view still counts (empty for one second)", "3"),
		]),
	];
}

const form = (all: Records, site: number, rules: Rules, given: Record<string, string>, address: string): Block => {
	const action = `counting:${site}`;
	return {
		type: "form",
		block_id: `counting-${site}-${all.version}`,
		fields: fields(rules, given, action, address),
		submit: { label: "Save", action_id: action },
	};
};

export function counting(id: number | undefined, all: Records, { rules, counted, refused, address }: Counting, given: Record<string, string>): Block[] {
	const common = rules.get(0) ?? DEFAULTS;
	const site = all.sites.find((one) => one.id === id);
	if (site) {
		const own = rules.get(site.id);
		return [
			{ type: "header", text: `What counts on ${site.name}` },
			{
				type: "actions",
				elements: [
					go("Every website", { view: "counting" }),
					...(own
						? [
								{
									type: "button" as const,
									action_id: "counting-drop",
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
					: "This website goes by the same rules as every website. Save this form to give it its own.",
			},
			form(all, site.id, own ?? common, given, address),
		];
	}
	const left = refused.reduce((so, one) => so + one.refused, 0);
	const several = all.sites.length > 1;
	return [
		{ type: "header", text: "What counts" },
		{
			type: "section",
			text: `Choose whose views count, whom to block, and what is too much. ${several ? "This holds on every website that has no rules of its own. " : ""}It goes for ads on websites, from now on: what was counted stays as it is.`,
		},
		stats([
			{ label: "Counted", value: counted, description: `The last ${LOOKS_BACK} days` },
			{ label: "Left out", value: left, description: "Views and messages" },
		]),
		...(left > 0 ? [{ type: "context", text: leftOut(refused) } as Block] : []),
		{ type: "actions", elements: [go("See flagged views", { view: "reports" })] },
		form(all, 0, common, given, address),
		...(several
			? [
					heading("One website alone"),
					table(
						[opens("Website"), { key: "rules", label: "Rules" }],
						all.sites.map((one) => {
							const own = rules.get(one.id);
							const names = own ? differing(own, common) : [];
							return {
								open: open("counting", one.id, one.name),
								rules: !own
									? "The common ones"
									: names.length === 0
										? "Its own, the same for now"
										: names.map((name) => `${LABELS[name]}: ${inWords(own, name)}`).join(". "),
							};
						}),
						"No website yet.",
						"counting-sites",
					),
				]
			: []),
	];
}
