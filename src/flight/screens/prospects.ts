/** What a prospect's own screen adds to their form: what to do next, and turning them into a sponsor. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { keptUntil, LONGEST } from "../prospects.ts";
import type { Prospect, Records } from "../store.ts";
import { addDays, brief } from "../time.ts";
import { go, stats, typed } from "./shared.ts";
import { prospectState } from "./tables.ts";

/** How far ahead the next follow-up is, unless they choose another day. */
const AGAIN = 14;

export function pitching(one: Prospect, all: Records, given: Record<string, string>, day: string): Block[] {
	const action = `touch:prospects:${one.id}`;
	const was = (name: string) => typed(given, action, name);
	const pack = all.packages.find((each) => each.id === one.package_id);
	const from = pack && `propose:packages:${pack.id}`;
	const offer: ActionElement[] = pack
		? [
				go("Write them a proposal", {
					view: "packages",
					id: pack.id,
					given: {
						[`${from}.sponsor`]: one.name,
						[`${from}.past`]: String(pack.history),
						...(one.starts >= day && { [`${from}.starts`]: one.starts }),
					},
				}),
			]
		: [];
	return [
		stats([
			{ label: "Now", value: prospectState(one, day) },
			{ label: "Follow up", value: one.next ? brief(one.next) : "No day yet" },
			{ label: "Last touch", value: one.touched ? brief(one.touched) : "None yet" },
		]),
		{
			type: "actions",
			elements: [
				{
					type: "button",
					action_id: "enlist",
					label: "Make them a sponsor",
					style: "primary",
					value: one.id,
					confirm: {
						title: "Make them a sponsor?",
						text: "Their contacts and your notes move to the sponsor, and they leave this list. The form for their first order comes next, filled in from what is here.",
						confirm: "Make them a sponsor",
						deny: "Cancel",
					},
				},
				...offer,
			],
		},
		{
			type: "context",
			text: `The server never writes to a prospect. ${pack ? "" : "Choose a package below to write them a proposal from it. "}They didn’t ask to be here, so they are deleted after ${brief(keptUntil(one))}, a year after the last touch or planned follow-up.`,
		},
		{
			type: "accordion",
			label: "I was in touch today",
			block_id: `touch-box-${one.id}-${all.version}`,
			default_open: was("next") !== null || prospectState(one, day) === "Follow up",
			blocks: [
				{
					type: "form",
					block_id: `touch-${one.id}-${all.version}`,
					fields: [
						{
							type: "text_input",
							action_id: "said",
							label: `What came of it (optional, up to ${LONGEST} characters). It goes on top of your notes, with the day`,
							multiline: true,
							initial_value: was("said") ?? "",
						},
						{
							type: "date_input",
							action_id: "next",
							label: "Follow up again on (empty for never)",
							initial_value: was("next") ?? addDays(day, AGAIN),
						},
					],
					submit: { label: "Write it down", action_id: action },
				},
			],
		} as Block,
	];
}
