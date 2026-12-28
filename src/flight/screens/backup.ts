/** The Backup and import screen: everything in one file, and a new server made from one. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { MOST_FILE, MOST_RECORDS, type Size } from "../backup.ts";
import type { Importing } from "../import.ts";
import type { Records } from "../store.ts";
import { dayIn, written } from "../time.ts";
import { bringing, waiting } from "./import.ts";
import { heading } from "./shared.ts";

/** Where the middleware answers. */
export const EXPORT = "/_emdash/admin/flight-backup.zip";
/** What a new Revive Adserver would get (leave.ts). The file is at the same address with .sql behind it. */
export const LEAVE = "/_emdash/admin/flight-revive";
export const RESTORE = "/_emdash/admin/flight-restore";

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

/** Bytes as people say them, never less than there are. */
const inMb = (bytes: number): string => `${(Math.ceil(bytes / 100_000) / 10).toLocaleString("en-US")} MB`;

/** How big the file is, and whether a server can still be made from it. */
function sized({ files, last }: Size, zone: string): Block {
	const most = `A new server takes a file of up to ${inMb(MOST_FILE)}, of which up to ${inMb(MOST_RECORDS)} are records`;
	const records = last?.records ?? 0;
	const was =
		last &&
		`the last one, from ${written(dayIn(last.at, zone))}, was ${inMb(last.size)}${records > MOST_RECORDS ? `, and its records were ${inMb(records)}` : ""}`;
	const now = `the pictures and files here are ${inMb(files)} of it, before any record`;
	if (files > MOST_FILE || (last && last.size > MOST_FILE) || records > MOST_RECORDS)
		return {
			type: "banner",
			variant: "alert",
			title: "It is too big to make a server from",
			description: `${most}, and ${files > MOST_FILE || !was ? now : was}. Go on downloading it: nothing is missing in it, and any program opens it. ${records > MOST_RECORDS ? "Pictures don’t change that part." : "To make it smaller, delete pictures no ad uses from the media library."}`,
		};
	return { type: "context", text: `${most}. ${was ? `${was[0].toUpperCase()}${was.slice(1)}.` : `${now[0].toUpperCase()}${now.slice(1)}.`}` };
}

export function backups(all: Records, server: string, imports: Importing = { finished: [] }, size?: Size): Block[] {
	return [
		...waiting(imports),
		{ type: "header", text: "Backup and import" },
		{
			type: "section",
			text: "One file with every record, every count and every picture, in formats anything can read. Download one now and then, and before anything big.",
		},
		{
			type: "actions",
			elements: [{ type: "link", label: "Download everything", appearance: "primary", target: { kind: "external", url: `${server}${EXPORT}` } }],
		},
		...(size ? [sized(size, all.sites[0]?.time_zone ?? "UTC")] : []),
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
		heading("Move to Revive Adserver"),
		{
			type: "context",
			text: "Your sites, sponsors, ads and orders as a file for a new Revive, so that you can leave. You read first what it can’t hold, and nothing changes here.",
		},
		{
			type: "actions",
			elements: [{ type: "link", label: "See what would go", appearance: "secondary", target: { kind: "external", url: `${server}${LEAVE}` } }],
		},
		...signing(),
	];
}
