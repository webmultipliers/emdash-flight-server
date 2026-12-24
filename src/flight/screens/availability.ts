/** The Availability screen: a calendar of what is sold, on hold and free, and lists of what ends and what waits. */

import type { Block } from "@emdash-cms/blocks/server";

import { type Booked, bookedIn, calendar, sayPart } from "../calendar.ts";
import { FOREVER } from "../availability.ts";
import type { Placement, Records } from "../store.ts";
import { brief } from "../time.ts";
import { go, named, open, opens, table } from "./shared.ts";

/** How many bookings a list here holds. The next ones are on the calendar, and in Orders. */
const MOST = 200;
const cut = (many: number): Block[] => (many > MOST ? [{ type: "context", text: `The first ${MOST} of ${many.toLocaleString("en-US")}.` }] : []);

export function availability(all: Records, given: Record<string, string>, now: number): Block[] {
	const name = named(all);
	const booked = bookedIn(all, now);
	const drawn = calendar(all, booked, given, now);
	const { ends, site } = drawn.shown;
	const placements = new Map(all.placements.map((one) => [one.id, one]));
	const here = booked.filter((one) => site === 0 || placements.get(one.placement)?.site_id === site);
	const row = ({ order, placement, ...one }: Booked) => ({
		open: open("orders", order.id, name.order(order)),
		sponsor: name.sponsor(order.sponsor_id),
		placement: name.placement(placements.get(placement) as Placement),
		share: sayPart({ ...one, placement }),
	});
	const columns = [opens("Order"), { key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, { key: "share", label: "Share" }];
	const ending = here
		.filter((one) => one.order.status !== "draft" && !one.kept && one.ends !== FOREVER && one.ends <= ends)
		.sort((a, b) => a.ends.localeCompare(b.ends));
	const drafts = here.filter((one) => one.kept || one.order.status === "draft").sort((a, b) => a.starts.localeCompare(b.starts));
	const last = brief(ends);
	return [
		{ type: "header", text: "Availability" },
		{ type: "actions", elements: [go("Overview", { view: "overview" }), go("Packages", { view: "packages" })] },
		drawn as unknown as Block,
		{
			type: "tab",
			block_id: "availability",
			panels: [
				{
					label: `Ends by ${last}: ${ending.length}`,
					blocks: [
						table(
							[columns[0], { key: "ends", label: "Last day" }, ...columns.slice(1)],
							ending.slice(0, MOST).map((one) => ({ ...row(one), ends: brief(one.ends), by: { ends: one.ends } })),
							`Nothing ends from today to ${last}.`,
						),
						...cut(ending.length),
					],
				},
				{
					label: `On hold: ${drafts.length}`,
					blocks: [
						table(
							[...columns, { key: "from", label: "First day" }, { key: "until", label: "Held until" }, { key: "why", label: "For" }],
							drafts.slice(0, MOST).map((one) => ({
								...row(one),
								from: brief(one.starts),
								why: one.kept ? "A renewal" : "A draft",
								until: one.until ? brief(one.until) : "No end",
								by: { from: one.starts, until: one.until || "9" },
							})),
							"Nothing is on hold.",
						),
						...cut(drafts.length),
					],
				},
			],
		},
	];
}
