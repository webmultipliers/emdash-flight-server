/** The Team screen: what each person who isn't an administrator can do, and where. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Someone } from "../staff.ts";
import { JOBS } from "../staff.ts";
import type { Records } from "../store.ts";
import { sellers } from "../sites.ts";
import { options } from "./shared.ts";

export interface Staff {
	people: Someone[];
	log: { at: number; actor: string; what: string }[];
}

const WHAT = [
	"Read only: every screen about their sites, prices included, and nothing to change.",
	"Sell and book: also requests, prospects, sponsors, creatives, orders, flights, payments and emails.",
	"Sell, book and manage placements: also placements, packages and discount codes.",
	"Only an administrator changes a site, its script, backups, AI access and this page.",
];

export function staff(all: Records, { people, log }: Staff, server: string): Block[] {
	const others = people.filter((one) => !one.administrator);
	const administrators = people.filter((one) => one.administrator).map((one) => one.email);
	return [
		{ type: "header", text: "Team" },
		{
			type: "section",
			text: "Let someone sell or look things up without giving them the server. Invite them under Users as a Contributor, so that they can upload pictures. Then choose here what they can do. Until you do, they see nothing.",
			accessory: { type: "link", label: "Open Users", appearance: "secondary", target: { kind: "external", url: `${server}/_emdash/admin/users` } },
		},
		{ type: "context", text: `${administrators.length === 1 ? "Administrator" : "Administrators"}: ${administrators.join(", ")}.` },
		...WHAT.map((text): Block => ({ type: "context", text })),
		...(others.length === 0 ? [{ type: "empty", title: "Nobody else can sign in yet." } as Block] : []),
		...others.map(
			({ id, name, email, job, sites }): Block => ({
				type: "accordion",
				label: `${name || email}: ${job ? JOBS[job] : "Nothing yet"}`,
				default_open: job === undefined,
				blocks: [
					...(name ? [{ type: "context", text: email } as Block] : []),
					{
						type: "form",
						block_id: `staff-${id}-${all.version}`,
						fields: [
							{ type: "select", action_id: "job", label: "What they can do", options: options({ "": "Nothing", ...JOBS }), initial_value: job ?? "" },
							...(sellers(all.sites).length > 1
								? [
										{
											type: "checkbox" as const,
											action_id: "sites",
											label: "On these sites: an email that is sold with one comes with it",
											options: sellers(all.sites).map((one) => ({ value: String(one.id), label: one.name })),
											initial_value: (sites ?? []).map(String),
										},
										{
											type: "toggle" as const,
											action_id: "all",
											label: "On every site, also ones you add later",
											initial_value: job !== undefined && sites === undefined,
										},
									]
								: []),
						],
						submit: { label: "Save", action_id: `staff:${id}` },
					},
				],
			}),
		),
		...(log.length > 0
			? [
					{
						type: "accordion",
						label: "Latest changes",
						blocks: [
							{
								type: "table",
								block_id: "staff-log",
								page_action_id: "none",
								columns: [
									{ key: "at", label: "When", format: "relative_time" },
									{ key: "actor", label: "Who", format: "text" },
									{ key: "what", label: "What", format: "text" },
								],
								rows: log.map((one) => ({ ...one, at: new Date(one.at * 1000).toISOString() })),
							},
						],
					} as Block,
				]
			: []),
	];
}
