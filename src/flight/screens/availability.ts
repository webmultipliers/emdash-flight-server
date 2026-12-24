/** The Availability screen: what each placement has sold, what is on hold and what is left, as lists. */

import type { Block } from "@emdash-cms/blocks/server";

import { held, type Shares, stock } from "../availability.ts";
import { voiceOf } from "../engine.ts";
import type { Placement, Records } from "../store.ts";
import { addDays, brief, dayIn } from "../time.ts";
import { issueTable } from "./newsletters.ts";
import { extra, go, named, open, opens, sells, table, today } from "./shared.ts";

const ENDS_SOON = 30;
/** How many issues of newsletters it lists. */
const ISSUES = 12;

/** The part that is left over some days: one number, or each with its days. */
const left = (days: Shares[]): string => {
	const spans: { starts: string; ends: string; free: number }[] = [];
	for (const { starts, ends, free } of days) {
		const last = spans.at(-1);
		if (last?.free === free) last.ends = ends;
		else spans.push({ starts, ends, free });
	}
	if (spans.length === 1) return `${spans[0].free}%`;
	return spans.map(({ starts, ends, free }) => `${free}% ${brief(starts, false)}${starts === ends ? "" : ` to ${brief(ends, false)}`}`).join("; ");
};

export function availability(all: Records, now: number): Block[] {
	const name = named(all);
	const on = all.placements.filter((one) => one.enabled && all.sites.some((site) => site.id === one.site_id && site.enabled));
	const day = (placement: number) => today(all.placements.find((one) => one.id === placement) as Placement, all, now);
	const first = dayIn(now, all.sites[0]?.time_zone ?? "UTC");
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const running = all.flights.flatMap((flight) => {
		const order = orders.get(flight.order_id);
		const its = on.some((one) => one.id === flight.placement_id) ? held(all, day(flight.placement_id)).find((one) => one.flight === flight.id) : undefined;
		return order && its ? [{ ...its, flight, order, today: day(flight.placement_id) }] : [];
	});
	const row = ({ flight, order }: (typeof running)[number]) => ({
		open: open("orders", order.id, name.order(order)),
		sponsor: name.sponsor(order.sponsor_id),
		placement: name.placement(on.find((one) => one.id === flight.placement_id) as Placement),
		share: voiceOf(flight) > 0 ? `${voiceOf(flight)}%` : sells(flight),
	});
	const columns = [opens("Order"), { key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, { key: "share", label: "Share" }];
	const ending = running
		.filter((one) => one.order.status !== "draft" && one.starts <= one.today && one.today <= one.ends && one.ends <= addDays(one.today, ENDS_SOON))
		.sort((a, b) => a.ends.localeCompare(b.ends));
	const drafts = running.filter((one) => one.order.status === "draft" && one.ends >= one.today);
	return [
		{ type: "header", text: "Availability" },
		{ type: "actions", elements: [go("Overview", { view: "overview" }), go("Packages", { view: "packages" })] },
		{
			type: "tab",
			block_id: "availability",
			panels: [
				{
					label: "Placements",
					blocks: [
						{
							type: "context",
							text: "How much of each placement is left to sell. A draft counts as on hold. When ads are for some pages only, this is the page with the most sold, so other pages can have more left.",
						},
						table(
							[
								opens("Placement"),
								{ key: "site", label: "Site" },
								{ key: "sold", label: "Sold today" },
								{ key: "held", label: "On hold today" },
								{ key: "next", label: "Next day with some left" },
								{ key: "now", label: "Left this month" },
								...extra([
									{ key: "month", label: "Left next month" },
									{ key: "splitting", label: "Splitting the rest", format: "number" },
								]),
							],
							on.map((one) => {
								const its = stock(one.id, all, day(one.id));
								return {
									open: open("placements", one.id, one.name),
									site: all.sites.find((site) => site.id === one.site_id)?.name ?? "",
									by: { next: its.next || "9" },
									sold: `${its.today.sold}%`,
									held: `${its.today.drafts}%`,
									splitting: its.today.splitting,
									next: its.next === day(one.id) ? "Today" : its.next ? brief(its.next) : "None within a year",
									now: left(its.this_month),
									month: left(its.next_month),
								};
							}),
							"No placement is on.",
							"availability",
						),
					],
				},
				...(all.newsletters.length > 0
					? [
							{
								label: "Newsletters",
								blocks: [
									issueTable(
										all.issues
											.filter((one) => one.day >= first && all.newsletters.some((each) => each.id === one.newsletter_id && each.enabled))
											.reverse()
											.slice(0, ISSUES),
										all,
										first,
										"No issues are planned.",
									),
									{ type: "actions", elements: [go("All issues", { view: "issues" })] } as Block,
								],
							},
						]
					: []),
				{
					label: `Ends within ${ENDS_SOON} days: ${ending.length}`,
					blocks: [
						table(
							[...columns, { key: "ends", label: "Last day" }],
							ending.map((one) => ({ ...row(one), ends: brief(one.ends), by: { ends: one.ends } })),
							"Nothing ends soon.",
						),
					],
				},
				{
					label: `On hold: ${drafts.length}`,
					blocks: [
						table(
							[...columns, { key: "from", label: "First day" }, { key: "until", label: "Held until" }],
							drafts.map((one) => ({
								...row(one),
								from: brief(one.starts),
								until: one.until ? brief(one.until) : "No end",
								by: { from: one.starts, until: one.until || "9" },
							})),
							"Nothing is on hold.",
						),
					],
				},
			],
		},
	];
}
