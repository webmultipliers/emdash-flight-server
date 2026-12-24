/** The Version screen: what this server runs, what is newer, going back, and what happens when a new one comes out. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { brief } from "../time.ts";
import {
	type Ask,
	ASKS,
	BACK_TO,
	between,
	IS_TEMPLATE,
	isNewer,
	marked,
	MODE,
	type Mode,
	momentBefore,
	type Notes,
	PAST,
	type Ran,
	REPOSITORY,
	titleFor,
	tooOld,
	UPSTREAM,
	VERSION,
} from "../updates.ts";
import { heading } from "./shared.ts";

/** The most versions of a kind that are shown at once. */
const MOST = 5;
const GUIDE = `https://github.com/${UPSTREAM}/blob/main/docs/updating.md`;

/** What the screen is drawn from. All but what the database says is known when the server is built. */
export interface Versions {
	version?: string;
	mode?: Mode;
	repository?: string;
	/** Whether the repository has the workflow behind the buttons. */
	asks?: boolean;
	isTemplate?: boolean;
	/** What this version and the ones before it changed. */
	past?: Notes[];
	/** What the newer ones change, the newest first. */
	news?: Notes[];
	ran?: Ran[];
}

const link = (label: string, url: string, appearance: "primary" | "secondary" = "secondary"): ActionElement => ({
	type: "link",
	label,
	appearance,
	target: { kind: "external", url },
});
/** Markdown as plain words. */
const plain = (text: string): string => text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "");
const day = (at: number): string => brief(new Date(at * 1000).toISOString().slice(0, 10));

const CHOICES: Record<Mode, { is: string; label: string; does: string }> = {
	offer: {
		is: "A new version waits for you. It comes to your GitHub repository as a pull request, and nothing changes until you say so.",
		label: "Ask me first",
		does: "Offers new versions, and installs none by itself.",
	},
	automatic: {
		is: "A new version installs by itself, between three and five days after it comes out. One with something to do by hand, or that touches what you changed yourself, waits for you.",
		label: "Install by itself",
		does: "Installs new versions by itself, a few days after they come out.",
	},
	stay: {
		is: "This server stays on its version. Nothing newer is offered or installed. If a newer one fixes a security problem, the Overview still says so.",
		label: "Stay on this version",
		does: "Keeps this version. Nothing newer is offered or installed.",
	},
};

export function version({
	version: is = VERSION,
	mode = MODE,
	repository = REPOSITORY,
	asks = ASKS,
	isTemplate = IS_TEMPLATE,
	past = PAST,
	news = [],
	ran = [],
}: Versions): Block[] {
	const can = repository !== "" && asks;
	/** A button that opens an issue, filled in. Creating it is what starts the change (scripts/version.mjs). */
	const button = (label: string, ask: Ask, does: string, appearance: "primary" | "secondary" = "secondary"): ActionElement[] =>
		can
			? [
					link(
						label,
						`https://github.com/${repository}/issues/new?${new URLSearchParams({
							title: titleFor(ask),
							body: `${does}\n\nCreate this issue to confirm. Leave the title as it is: it says what to do. The answer comes here as a comment.`,
						})}`,
						appearance,
					),
				]
			: [];
	const whatChanged = (one: string) => link("What changed", `https://github.com/${UPSTREAM}/releases/tag/v${one}`);

	const newer = news.slice(0, MOST).flatMap((one, at): Block[] => {
		const byHand = marked(between(news, is, one.version), "By hand");
		const lines = one.text.split("\n").filter((line) => line.startsWith("- ") && !line.startsWith("- **By hand:"));
		return [
			{ type: "section", text: `${one.version}${at === 0 ? ", the newest" : ""}` },
			...(byHand.length > 0 ? [{ type: "context", text: `To do by hand: ${byHand.map(plain).join(" ")}` } as Block] : []),
			...(lines.length > 0
				? [
						{
							type: "accordion",
							label: `What ${one.version} changes`,
							default_open: at === 0,
							blocks: lines.map((line) => ({ type: "context", text: `• ${plain(line.slice(2))}` }) as Block),
						} as Block,
					]
				: []),
			{
				type: "actions",
				elements: [
					...button(
						`Update to ${one.version}`,
						{ run: one.version },
						`Updates your ad server from ${is} to ${one.version}, once its checks passed.${at === 0 ? "" : ` It then stays on ${one.version}.`}`,
						at === 0 ? "primary" : "secondary",
					),
					whatChanged(one.version),
				],
			},
		];
	});

	const known = [...past, ...news];
	const back = past.filter((one) => isNewer(is, one.version) && !tooOld(one.version)).slice(0, MOST);
	const older = back.flatMap((one): Block[] => {
		const lost = between(known, one.version, is);
		const here = ran.find((each) => each.version === one.version);
		const holes = marked(lost, "Security");
		const costs = marked(lost, "Going back");
		const open = button(
			`Go back to ${one.version}`,
			{ run: one.version },
			`Takes your ad server back from ${is} to ${one.version}, once its checks passed. Your records and counts stay as they are. It then stays on ${one.version}.`,
		);
		return [
			{
				type: "section",
				text: `${one.version}${here ? `, ran here from ${day(here.at)}` : ", never ran here"}`,
				...(open[0] && { accessory: open[0] }),
			},
			...(holes.length > 0 ? [{ type: "banner", variant: "alert", title: "It has a security problem", description: holes.map(plain).join(" ") } as Block] : []),
			...(costs.length > 0 ? [{ type: "context", text: costs.map(plain).join(" ") } as Block] : []),
		];
	});

	const since = ran[0]?.version === is ? ` since ${day(ran[0].at)}` : "";
	return [
		{ type: "header", text: "Version" },
		{
			type: "section",
			text: `This server has run ${is}${since}. ${news[0] ? `The newest is ${news[0].version}.` : "It knows of no newer version. It looks once a day."}`,
		},
		...(marked(news, "Security").length > 0
			? [
					{
						type: "banner",
						variant: "alert",
						title: "A newer version fixes a security problem",
						description: marked(news, "Security").map(plain).join(" "),
					} as Block,
				]
			: []),
		...(can
			? [
					{
						type: "context",
						text: "Each button below opens an issue in your GitHub repository, filled in. Create it to confirm. The change is tested first and runs about ten minutes later, and the issue says how it went. This server holds no key to your code.",
					} as Block,
				]
			: isTemplate
				? [
						{
							type: "banner",
							variant: "default",
							title: "This server runs whatever the project merges",
							description:
								"It deploys from the project’s own repository, so it can’t choose a version by itself. A server that deploys from its own copy of the repository can.",
						} as Block,
					]
				: repository === ""
					? [
							{
								type: "banner",
								variant: "default",
								title: "This server doesn’t know its GitHub repository",
								description: "It was built without one, so there are no buttons here. The documentation says how to change its version by hand.",
							} as Block,
						]
					: [
							{
								type: "banner",
								variant: "default",
								title: "One file is missing for the buttons",
								description:
									"GitHub doesn’t let an update add it. Copy version.yml from the project into the folder .github/workflows of your repository. The buttons are here a few minutes later.",
							} as Block,
							{
								type: "actions",
								elements: [
									link("Open the file to copy", `https://github.com/${UPSTREAM}/blob/v${is}/.github/workflows/version.yml`),
									link("Add it to your repository", `https://github.com/${repository}/new/main?filename=.github/workflows/version.yml`, "primary"),
								],
							} as Block,
						]),
		...(newer.length > 0 ? [heading("Newer versions"), ...newer] : []),
		heading("Go back"),
		...(older.length > 0
			? [
					{
						type: "context",
						text: "Going back changes the software. Your sponsors, orders and counts stay as they are.",
					} as Block,
					...older,
				]
			: [
					{
						type: "context",
						text: `There is no version to go back to with a button yet. ${BACK_TO} is the first that can be. The documentation has the way by hand.`,
					} as Block,
				]),
		...(isTemplate
			? []
			: [
					heading("When a new version comes out"),
					{ type: "section", text: CHOICES[mode].is } as Block,
					...(can
						? [
								{
									type: "actions",
									elements: (Object.keys(CHOICES) as Mode[])
										.filter((one) => one !== mode)
										.flatMap((one) => button(CHOICES[one].label, { mode: one }, CHOICES[one].does)),
								} as Block,
							]
						: []),
				]),
		...(ran.length > 1
			? [
					heading("If the data itself is wrong"),
					{
						type: "context",
						text: "Going back leaves the data alone. Cloudflare can put it back to a moment before an update, which also removes everything recorded since. The documentation says how.",
					} as Block,
					{
						type: "table",
						block_id: "versions",
						page_action_id: "none",
						columns: [
							{ key: "version", label: "Version", format: "text" },
							{ key: "since", label: "Started", format: "text" },
							{ key: "back", label: "The moment before it", format: "text" },
						],
						// The oldest one known has nothing before it.
						rows: ran.slice(0, -1).map((one) => ({
							version: one.version,
							since: new Date(one.at * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC",
							back: momentBefore(one),
						})),
					} as Block,
				]
			: []),
		{ type: "actions", elements: [link("How versions work", GUIDE)] },
	];
}
