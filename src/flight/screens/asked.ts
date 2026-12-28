/** The Activity screen, under AI: what each AI app asked this server for, and what came of it. */

import type { Block } from "@emdash-cms/blocks/server";

import { type AskedLine, type AskedPage, KEPT_FOR } from "../asked.ts";
import type { Place } from "../screens.ts";
import { extra, go, opens, table } from "./shared.ts";

/** What came of one, in words. */
export const CAME: Record<AskedLine["came"], [state: string, means: string]> = {
	done: ["Answered", "It got its answer."],
	refused: ["Sent back", "Something in it has to be put right first, and the app was told what."],
	denied: ["Not allowed", "The app or its person may not use this tool."],
	failed: ["Failed", "Something went wrong."],
	lost: ["No answer", "It stopped partway. What it asked for may have been done in part."],
	running: ["Under way", "It has no answer yet."],
};

/** The name of a tool without Flight's own mark. The others are EmDash's. */
const nameOf = (tool: string): string => tool.replace(/^flight__/, "") || "Not said";
const isFlights = (tool: string): boolean => tool.startsWith("flight__");

/** What was sent as a list of names and values, whatever is in what. The fields of a record are said by their own names. */
export function sentIn(sent: string): [name: string, value: string][] {
	const all: [string, string][] = [];
	const walk = (value: unknown, name: string): void => {
		if (value === null || value === undefined || value === "") return;
		if (Array.isArray(value) && value.every((one) => typeof one !== "object")) {
			if (value.length > 0) all.push([name, value.join(", ")]);
		} else if (typeof value === "object") {
			for (const [each, inside] of Object.entries(value))
				walk(inside, each === "fields" ? name : name ? `${name}, ${Array.isArray(value) ? Number(each) + 1 : each}` : each);
		} else all.push([name, typeof value === "boolean" ? (value ? "yes" : "no") : String(value)]);
	};
	if (sent !== "") walk(JSON.parse(sent), "");
	return all;
}

const inShort = (sent: string): string => {
	const words = sentIn(sent)
		.map(([name, value]) => `${name}: ${value}`)
		.join("; ");
	return words.length > 160 ? `${words.slice(0, 159).trimEnd()}…` : words;
};
const whole = (at: number): string => `${new Date(at * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;

function opened(one: AskedLine): Block[] {
	const [state, means] = CAME[one.came];
	const sent = sentIn(one.sent);
	const about = [
		["What came of it", `${state}. ${one.said || means}`],
		["When", whole(one.at)],
		["Who", one.who],
		["App", one.app || "Not known"],
		["IP address", one.ip || "Not known"],
		["Whose tool", isFlights(one.tool) ? "Flight’s" : "EmDash’s own"],
		...(one.took > 0
			? [["Took", one.took < 1000 ? "Less than a second" : `${(one.took / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} seconds`]]
			: []),
	];
	return [
		{ type: "header", text: nameOf(one.tool) },
		{ type: "actions", elements: [go("All AI activity", { view: "asked" })] },
		{ type: "fields", fields: about.map(([label, value]) => ({ label, value })) },
		{ type: "section", block_id: "heading-What was sent", text: "What was sent" },
		sent.length > 0
			? { type: "fields", fields: sent.map(([label, value]) => ({ label, value })) }
			: { type: "context", text: "Nothing: this tool was asked without any values." },
	];
}

export function askedFor(page: AskedPage | undefined, id?: Place["id"]): Block[] {
	const { lines, older, people, apps, asked, one } = page ?? {
		...{ lines: [], older: "", people: [], apps: [] },
		...{ asked: { who: "", app: "", came: "", before: "" }, one: undefined },
	};
	if (id !== undefined && one) return opened(one);
	const { before, ...given } = asked;
	const names = (some: string[]) => some.map((each) => ({ value: each, label: each }));
	return [
		{ type: "header", text: "AI activity" },
		{
			type: "context",
			text: `Everything an AI app asked for, also what it only read. Contact details, letters, files and secrets are left out. Each is kept for ${KEPT_FOR} days. What was changed is under History.`,
		},
		{
			type: "form",
			block_id: `asked-${given.who}-${given.app}-${given.came}`,
			fields: [
				{ type: "select", action_id: "who", label: "Who", options: [{ value: "", label: "Everyone" }, ...names(people)], initial_value: given.who },
				{ type: "select", action_id: "app", label: "App", options: [{ value: "", label: "Every app" }, ...names(apps)], initial_value: given.app },
				{
					type: "select",
					action_id: "came",
					label: "What came of it",
					options: [
						{ value: "", label: "Anything" },
						...Object.entries(CAME)
							.filter(([key]) => key !== "running")
							.map(([value, [label]]) => ({ value, label })),
					],
					initial_value: given.came,
				},
			],
			submit: { label: "Show", action_id: "asked" },
		},
		table(
			[
				opens("Tool"),
				{ key: "sent", label: "What was sent", long: true },
				{ key: "came", label: "What came of it", format: "badge" },
				{ key: "app", label: "App" },
				{ key: "who", label: "Who" },
				{ key: "at", label: "When", format: "relative_time" },
				...extra([{ key: "ip", label: "IP address" }]),
			],
			lines.map((each) => ({
				// What only EmDash kept has nothing more to open.
				open: each.id > 0 ? go(nameOf(each.tool), { view: "asked", id: each.id }) : nameOf(each.tool),
				...{ sent: each.id > 0 ? inShort(each.sent) : "Not kept", came: CAME[each.came][0], app: each.app, who: each.who, ip: each.ip },
				at: new Date(each.at * 1000).toISOString(),
			})),
			older !== "" ? "Nothing like it in the latest ones. Look further back." : "No AI app asked for anything like this yet.",
			"asked",
		),
		...(before !== "" || older !== ""
			? [
					{
						type: "actions",
						elements: [
							...(before !== "" ? [go("The newest", { view: "asked", given })] : []),
							...(older !== "" ? [go("Older", { view: "asked", given: { ...given, before: older } })] : []),
						],
					} as Block,
				]
			: []),
	];
}
