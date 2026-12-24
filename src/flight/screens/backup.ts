/** The Backup screen: everything in one file, a new server made from one, and how this one gets updates and goes back. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import type { Importing } from "../import.ts";
import type { Records } from "../store.ts";
import { AUTOMATIC, momentBefore, type Ran, REPOSITORY, UPSTREAM, VERSION } from "../updates.ts";
import { bringing, waiting } from "./import.ts";
import { heading } from "./shared.ts";

/** Where the middleware answers. */
export const EXPORT = "/_emdash/admin/flight-backup.zip";
export const RESTORE = "/_emdash/admin/flight-restore";

/** How updates come, and the moments before the last ones. */
function updates(ran: Ran[]): Block[] {
	const guide = `https://github.com/${UPSTREAM}/blob/main/docs/updating.md`;
	const button = (label: string, url: string): ActionElement => ({ type: "link", label, appearance: "secondary", target: { kind: "external", url } });
	return [
		{ type: "header", text: "Updates" },
		{
			type: "section",
			text: AUTOMATIC
				? `This server runs ${VERSION}. A new version installs by itself, between three and five days after it comes out. One with something to do by hand, or that touches what you changed yourself, waits for you.`
				: `This server runs ${VERSION}. A new version waits in your GitHub repository until you merge it. It can also install by itself, a few days after it comes out.`,
		},
		{
			type: "actions",
			elements: [
				...(REPOSITORY
					? [button(AUTOMATIC ? "Stop installing by itself" : "Install by itself", `https://github.com/${REPOSITORY}/edit/main/updates.json`)]
					: []),
				button("How updates work", `${guide}#by-itself`),
				button("How to go back", `${guide}#going-back`),
			],
		},
		...(REPOSITORY
			? [
					{
						type: "context",
						text: `The first button opens a file on GitHub. Change ${AUTOMATIC ? "true to false" : "false to true"}, then press Commit changes.`,
					} as Block,
				]
			: []),
		...(ran.length > 1
			? [
					{
						type: "table",
						block_id: "versions",
						page_action_id: "none",
						columns: [
							{ key: "version", label: "Version", format: "text" },
							{ key: "since", label: "First ran", format: "text" },
							{ key: "back", label: "To undo it, put the data back to", format: "text" },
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
	];
}

/** Replacing the key that proves an ad came from here (key.ts). */
function signing(): Block[] {
	const replace = (label: string, keep: boolean, title: string, text: string): ActionElement => ({
		type: "button",
		action_id: "key-new",
		label,
		style: keep ? "secondary" : "danger",
		value: { keep },
		confirm: { title, text, confirm: "Replace it", deny: "Cancel", ...(!keep && { style: "danger" as const }) },
	});
	return [
		heading("The key behind your counts"),
		{
			type: "context",
			text: "This server signs each ad it sends, so nobody else can add to your counts. The key is only in its database. Replace it if someone else may have seen that.",
		},
		{
			type: "actions",
			elements: [
				replace(
					"Replace the key",
					true,
					"Replace the key?",
					"Ads on pages that are open now still count, for a day. Preview links you sent before stop working after about a day. Copy them again from the creative’s screen.",
				),
				replace(
					"Replace it and drop the old one now",
					false,
					"Drop the old key now?",
					"Use this when someone has the old key. What readers do with ads on pages that are open now isn’t counted, for up to five minutes after this. Preview links you sent before stop working. Copy them again from the creative’s screen.",
				),
			],
		},
	];
}

export function backups(all: Records, server: string, ran: Ran[] = [], imports: Importing = { finished: [] }): Block[] {
	return [
		...waiting(imports),
		{ type: "header", text: "Backup" },
		{
			type: "section",
			text: "One file with every record, every count and every picture, in formats anything can read. Download one now and then, and before anything big.",
		},
		{
			type: "actions",
			elements: [{ type: "link", label: "Download everything", appearance: "primary", target: { kind: "external", url: `${server}${EXPORT}` } }],
		},
		{
			type: "banner",
			variant: "default",
			title: "Keep the file to yourself",
			description: "It holds your sponsors’ contact details and the keys of their private links. People’s accounts on this server aren’t in it.",
		},
		heading("Make a server from a backup"),
		...(all.version === 0
			? [
					{ type: "context", text: "This server has nothing in it yet, so it can become the one in a backup." } as Block,
					{
						type: "actions",
						elements: [{ type: "link", label: "Choose a backup", appearance: "secondary", target: { kind: "external", url: `${server}${RESTORE}` } }],
					} as Block,
				]
			: [
					{
						type: "context",
						text: "Only a server with nothing in it can be made from a backup, so it never writes over anything. Set up a new one, open this page there and choose the file.",
					} as Block,
				]),
		...bringing(imports, server),
		...updates(ran),
		...signing(),
	];
}
