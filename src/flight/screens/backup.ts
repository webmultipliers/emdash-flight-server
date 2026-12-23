/** The Backup screen: everything in one file, and a new server made from one. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Records } from "../store.ts";

/** Where the middleware answers. */
export const EXPORT = "/_emdash/admin/flight-backup.zip";
export const RESTORE = "/_emdash/admin/flight-restore";

export function backups(all: Records, server: string): Block[] {
	return [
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
		{ type: "section", text: "Make a server from a backup" },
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
	];
}
