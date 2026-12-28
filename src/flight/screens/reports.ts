/** The Reports screen. */

import type { Block } from "@emdash-cms/blocks/server";

import { CLICKS_NOTE } from "../clicks.ts";
import { inView, fromHosts, leftOut, money as worth, NOTE, type Path, percent, RAN, type Report, type Row, splitOf, sum, trades } from "../report.ts";
import { type Earned, MONTHS } from "../earned.ts";
import { type Aside, fromWhere } from "../judged.ts";
import { invoiceTable, type Listing } from "./invoices.ts";
import { priceIn } from "../orders.ts";
import type { Bookish } from "../books.ts";
import type { Sharing } from "../shares.ts";
import type { Records } from "../store.ts";
import type { Audited } from "../audit.ts";
import { brief, inMonth } from "../time.ts";
import { audits } from "./audit.ts";
import { accounting } from "./books.ts";
import { cameOf } from "./outcomes.ts";
import type { Outcome } from "../outcomes.ts";
import { splitting } from "./shares.ts";
import { about } from "../past.ts";
import { ENOUGH, ONE_IN, sayPart } from "../traffic.ts";
import { chart, counts, extra, heading, open, opens, RATED, stats, table } from "./shared.ts";

/** Rows added up by what they share, the most served first. */
function grouped<By extends Record<string, string>>(rows: Row[], by: (row: Row) => By) {
	const groups = new Map<string, Row[]>();
	for (const row of rows) groups.set(JSON.stringify(by(row)), [...(groups.get(JSON.stringify(by(row))) ?? []), row]);
	return [...groups.values()].map((group) => ({ ...by(group[0]), ...sum(group) })).sort((a, b) => b.served - a.served);
}

/** What was earned in each month, beside the money that came in, and what changed afterwards. */
function byMonth({ months, open: still, corrections }: Earned, all: Records): Block[] {
	const said = (units: number, currency: string) => (units === 0 ? "" : priceIn(units, currency));
	const apart = months.filter((one) => one.apart !== 0);
	return [
		{
			type: "context",
			text: `The ${MONTHS} months up to the last day above. Each price is spread evenly over its order’s days, whatever day it was paid. What each line costs is spread over that line’s own. Only you see this.`,
		},
		table(
			[
				{ key: "month", label: "Month" },
				{ key: "earned", label: "Earned", format: "number" },
				{ key: "changed", label: "Of that, corrections", format: "number" },
				{ key: "came", label: "Money that came in", format: "number" },
				{ key: "back", label: "Given back", format: "number" },
				{ key: "credit", label: "Credit used", format: "number" },
			],
			months.map((one) => ({
				month: `${inMonth(one.month)}${one.month === still ? " (still open)" : ""}`,
				earned: priceIn(one.own + one.changed, one.currency),
				changed: said(one.changed, one.currency),
				came: said(one.came, one.currency),
				back: said(-one.back, one.currency),
				credit: said(one.credit, one.currency),
				by: { month: one.month, earned: one.own + one.changed, changed: one.changed, came: one.came, back: -one.back, credit: one.credit },
			})),
			"No paid order ran in these months.",
		),
		{
			type: "context",
			text: "A month is closed when it is over, and what was earned in it never changes after that. If one of its orders changes later, the difference is a correction in the month that is open then. Money is told by the day it came in. Credit is no money, and the orders that used it are earned in full.",
		},
		...(apart.length > 0
			? [
					{
						type: "context",
						text: `Money that came in, less what was given back, also has what sponsors paid for changes that aren’t made: ${apart.map((one) => `${priceIn(one.apart, one.currency)} in ${inMonth(one.month)}`).join(", ")}. It counts for no order until its change is made.`,
					} as Block,
				]
			: []),
		...(corrections.length > 0
			? [
					heading("Corrections"),
					table(
						[
							opens("Order"),
							{ key: "sponsor", label: "Sponsor" },
							{ key: "month", label: "Counted in" },
							{ key: "of", label: "About" },
							{ key: "amount", label: "Amount", format: "number" },
							{ key: "why", label: "What changed", long: true },
						],
						corrections.slice(0, 200).map((one) => ({
							open:
								all.orders.some((each) => each.id === one.order_id) || one.sponsor
									? open("orders", one.order_id, all.orders.find((each) => each.id === one.order_id)?.name || "Order")
									: `Order #${one.order_id}`,
							sponsor: one.sponsor,
							month: inMonth(one.month),
							of: inMonth(one.of),
							amount: priceIn(one.amount, one.currency),
							why: one.why,
							by: { month: one.month, of: one.of, amount: one.amount },
						})),
						"",
					),
				]
			: []),
		{
			type: "context",
			text: "An order without a price or a last day isn’t in it, because its price can’t be spread. One that was cancelled earned the days before that, up to what came in for it.",
		},
	];
}

/** What became of every time a placement was asked for an ad, and what sold ads and the site's own did, for every sponsor. */
function unsold(path: Path[]): Block[] {
	const split = path.map((one) => ({ one, its: splitOf(one), name: `${one.site}: ${one.placement}` }));
	const any = (part: "affiliate" | "network" | "thanks") => split.some(({ its }) => its[part] > 0);
	const parts = [
		{ key: "sold", label: "Sold" },
		{ key: "house", label: "House ads" },
		...(any("affiliate") ? [{ key: "affiliate", label: "Affiliate’s ads" }] : []),
		...(any("network") ? [{ key: "network", label: "Other companies’ tags" }] : []),
		...(any("thanks") ? [{ key: "thanks", label: "Thank-you" }] : []),
		{ key: "nothing", label: "Nothing shown" },
	] as { key: Exclude<keyof ReturnType<typeof splitOf>, "lost">; label: string }[];
	return [
		{
			type: "context",
			text: "What became of every time a page asked for an ad, for every sponsor. Sold is what ran in sponsors’ orders, traded and given free too.",
		},
		table(
			[
				{ key: "placement", label: "Placement" },
				{ key: "requests", label: "Asked for", format: "number" },
				...parts.map((part) => ({ ...part, format: "number" as const })),
				...extra([{ key: "lost", label: "Chosen, not counted", format: "number" }]),
			],
			split.map(({ one, its, name }) => ({
				placement: name,
				requests: one.requests,
				lost: its.lost,
				...Object.fromEntries(
					parts.map(({ key }) => [key, one.requests > 0 ? `${its[key].toLocaleString("en-US")} (${percent(its[key], one.requests)})` : its[key]]),
				),
				by: { requests: one.requests, lost: its.lost, ...Object.fromEntries(parts.map(({ key }) => [key, its[key]])) },
			})),
			"Nothing was asked for on these days.",
			"asked",
		),
		{
			type: "context",
			text: "A request is counted when the page asks, and an ad when it is drawn a moment later. A reader who leaves in between is in the first number only, so the parts can miss the whole by a little: Columns has that difference.",
		},
		{
			type: "accordion",
			label: "What sold ads and your own did",
			block_id: "report-ran",
			default_open: false,
			blocks: [
				table(
					[{ key: "placement", label: "Placement" }, { key: "ran", label: "What ran" }, ...RATED],
					split.flatMap(({ one, name }) =>
						(Object.keys(RAN) as (keyof typeof RAN)[]).flatMap((kind) => {
							const did = one.did[kind];
							return did ? [{ placement: name, ran: RAN[kind], ...counts(did) }] : [];
						}),
					),
					"Nothing was counted on these days.",
				),
			],
		},
	];
}

/** What doesn't look like readers, each hour with what gave it away, and what the operator can say of it. */
function flagged(aside: Aside[]): Block[] {
	return [
		{
			type: "context",
			text: "Far more came than that placement’s last two weeks explain, from one place or as a flood from everywhere, and they didn’t do what its readers do, or it is over a limit you set. They count until you take them out, unless you chose that they go right away. If they were readers, say so, and readers like them aren’t flagged again.",
		},
		table(
			[
				{ key: "when", label: "Hour" },
				{ key: "placement", label: "Placement" },
				{ key: "from", label: "Where from" },
				{ key: "came", label: "Came", format: "number" },
				{ key: "usual", label: "Usual, about", format: "number" },
				...extra([
					{ key: "served", label: "Flagged", format: "number" },
					{ key: "seen", label: "Of those, seen", format: "number" },
					{ key: "clicks", label: "Clicks", format: "number" },
				]),
				{ key: "out", label: "Counted", format: "element" },
				{ key: "back", label: "Readers", format: "element" },
			],
			aside.map((one) => ({
				when: new Date(one.at * 1000).toLocaleString("en-US", { timeZone: one.time_zone, month: "short", day: "numeric", hour: "numeric" }),
				placement: `${one.site}: ${one.placement}`,
				from: `${fromWhere(one.networks)}${one.why === "limit" ? `, over your limit of ${one.usual.toLocaleString("en-US")}` : ""}`,
				came: one.came,
				usual: one.why === "limit" ? "" : one.usual,
				served: one.served,
				seen: one.seen,
				clicks: one.clicks,
				out:
					one.back > 0 || one.out > 0
						? one.back > 0
							? "Counted"
							: "Taken out"
						: {
								type: "button",
								action_id: "take-out",
								label: "Take out",
								value: { id: one.id, placement: one.placement_id },
								confirm: {
									title: "Take these views out?",
									text: `${one.served.toLocaleString("en-US")} views leave the counts and sponsors’ results. You can put them back.`,
									confirm: "Take them out",
									deny: "Leave them in",
								},
							},
				back:
					one.back > 0
						? "Yes"
						: {
								type: "button",
								action_id: "are-readers",
								label: one.out > 0 ? "Put back" : "They’re readers",
								value: { id: one.id, placement: one.placement_id },
								confirm: {
									title: "Were these readers?",
									text: `${one.served.toLocaleString("en-US")} views ${one.out > 0 ? "go back in" : "stay in"} the counts. ${one.why === "limit" ? "That can’t be undone." : "The server takes readers like them for yours from then on, and that can’t be undone."}`,
									confirm: "They were readers",
									deny: "Not yet",
								},
							},
				by: { when: one.at },
			})),
			"Nothing was flagged on these days.",
			"aside",
		),
	];
}

/** What part of each placement's requests came from each listed page, topic and word. */
function abouts(pages: Report["pages"]): Block[] {
	if (pages.length === 0) return [];
	return [
		{
			type: "accordion",
			label: "What the pages were about",
			block_id: "report-abouts",
			default_open: false,
			blocks: [
				table(
					[
						{ key: "page", label: "About" },
						{ key: "said", label: "Part of requests", format: "number" },
						{ key: "placement", label: "Placement" },
						{ key: "times", label: "Asked for, about", format: "number" },
						{ key: "since", label: "Counted since" },
					],
					pages.map(({ site, placement, page, part }) => ({
						page,
						placement: `${site}: ${placement}`,
						said: sayPart(part) || "Too few to say",
						times: part.asked < ENOUGH || part.times === 0 ? "" : about(part.times),
						since: brief(part.since),
						by: { said: part.times / part.asked, times: part.times, since: part.since },
					})),
					"",
					"abouts",
				),
				{
					type: "context",
					text: `An estimate, from every request while a placement has few on a day and one in ${ONE_IN} after that. A page can fit several of them, so they don’t add up. It is what happened, not a promise.`,
				},
			],
		},
	];
}

/** Results for some days, a file for the sponsor, and what the orders are worth. */
export function reports(
	all: Records,
	shown: Report,
	delivery: { all: Audited[]; more: boolean } | undefined,
	server: string,
	month?: Earned,
	papers?: Listing,
	shared?: Sharing & { given: Record<string, string>; books?: Bookish },
	came: Outcome[] = [],
): Block[] {
	const { sponsor, from, to, rows, total: totals } = shown;
	const file = `${server}/_emdash/admin/flight-report.csv?${new URLSearchParams({ sponsor: String(sponsor), from, to })}`;
	const traded = trades(all, shown);
	const byDay = grouped(rows, (row) => ({ day: row.day })).sort((a, b) => b.day.localeCompare(a.day));
	return [
		{ type: "header", text: "Reports" },
		{
			type: "form",
			block_id: `report-${sponsor}-${from}-${to}`,
			fields: [
				{
					type: "select",
					action_id: "sponsor",
					label: "Sponsor",
					options: [{ value: "0", label: "Every sponsor" }, ...all.sponsors.map((one) => ({ value: String(one.id), label: one.name }))],
					initial_value: String(sponsor),
				},
				{ type: "date_input", action_id: "from", label: "First day", initial_value: from },
				{ type: "date_input", action_id: "to", label: "Last day", initial_value: to },
			],
			submit: { label: "Show", action_id: "report" },
		},
		stats([
			{ label: "Served", value: totals.served },
			{ label: "Seen", value: totals.seen, description: percent(totals.seen, totals.served - totals.loads) },
			{ label: "Clicks", value: totals.clicks, description: percent(totals.clicks, totals.served) },
			...(totals.timed > 0 ? [{ label: "Time in view", value: inView(totals), description: "on average, once seen, up to 10 s each" }] : []),
		]),
		...chart(byDay),
		...(byDay.length > 0
			? [
					{
						type: "accordion",
						label: "Each day in numbers",
						block_id: "report-days",
						default_open: false,
						blocks: [
							table(
								[{ key: "day", label: "Day" }, ...RATED],
								byDay.map((one) => ({ day: brief(one.day), by: { day: one.day }, ...counts(one) })),
								"",
							),
						],
					} as Block,
				]
			: []),
		sponsor === 0
			? { type: "context", text: "Choose a sponsor to download a file to send them." }
			: {
					type: "actions",
					elements: [{ type: "link", label: "Download the file for this sponsor", appearance: "primary", target: { kind: "external", url: file } }],
				},
		{
			type: "tab",
			block_id: "report",
			panels: [
				{
					label: "Placements",
					blocks: [...unsold(shown.path), ...abouts(shown.pages)],
				},
				{ label: "Sold and served", blocks: audits(delivery ?? { all: [], more: false }, all) },
				{
					label: "Messages",
					blocks: [
						table(
							[{ key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, ...RATED, { key: "message", label: "Message", long: true }],
							grouped(rows, (row) => ({ sponsor: row.sponsor, message: row.message, placement: `${row.site}: ${row.placement}` })).map((one) => ({
								...one,
								...counts(one),
							})),
							"Nothing was counted on these days.",
						),
					],
				},
				...(shown.aside.length > 0 ? [{ label: "Flagged views", blocks: flagged(shown.aside) }] : []),
				...(came.length > 0 ? [{ label: "What came of it", blocks: cameOf(came) }] : []),
				...(shown.links.length > 0
					? [
							{
								label: "Posts and episodes",
								blocks: [
									{ type: "context", text: "They are counted their own way, so they aren’t in the numbers above." } as Block,
									table(
										[
											{ key: "sponsor", label: "Sponsor" },
											{ key: "where", label: "Where" },
											{ key: "day", label: "Day" },
											{ key: "people", label: "Reached", format: "number" },
											{ key: "clicks", label: "Clicks (estimate)", format: "number" },
											{ key: "automatic", label: "Look automatic", format: "number" },
										],
										shown.links.map((one) => ({
											...one,
											where: `${{ post: "Post: ", episode: "Episode: " }[one.kind] ?? ""}${one.name}`,
											people: one.reach,
										})),
										"",
									),
									{ type: "context", text: CLICKS_NOTE } as Block,
								],
							},
						]
					: []),
				{
					label: "Money",
					blocks: [
						{
							type: "context",
							text: "Orders that run on these days. Cash, trades and what you gave free are never added together: a value you stated is no money. An order that is paid and traded in parts is on the line of each. Only you see this.",
						},
						table(
							[
								{ key: "what", label: "What it is" },
								{ key: "orders", label: "Orders", format: "number" },
								{ key: "part", label: "Part for these days" },
								{ key: "amount", label: "Their full amounts" },
								{ key: "paid", label: "Paid so far" },
								{ key: "received", label: "What you got is worth" },
							],
							worth(all, shown).map((one) => ({ ...one })),
							"No orders on these days.",
						),
						...(traded.length > 0
							? [
									heading("What you got for your trades"),
									table(
										[
											opens("Order"),
											{ key: "sponsor", label: "Sponsor" },
											{ key: "trade", label: "What you got", long: true },
											{ key: "worth", label: "It is worth" },
											{ key: "value", label: "Yours would have cost" },
										],
										traded.map(({ order: one, amount }) => ({
											open: open("orders", one.id, one.name || "Order"),
											sponsor: all.sponsors.find((each) => each.id === one.sponsor_id)?.name ?? "",
											trade: one.trade || "Not said",
											worth: one.trade_value === null ? "No value stated" : priceIn(one.trade_value, one.currency),
											value: amount === null ? "No value stated" : priceIn(amount, one.currency),
										})),
										"",
									),
								]
							: []),
						{
							type: "context",
							text: "The part for these days spreads each price evenly over its order’s days, so months add up. An order without a last day has no part. What you got for a trade is in full, so an order that runs into the next report is in both.",
						},
					],
				},
				{
					label: "Earned by month",
					blocks: month
						? [...byMonth(month, all), ...(shared?.books && sponsor === 0 ? accounting(shared.books, month, all.sites, server, shared.given) : [])]
						: [],
				},
				{ label: "Invoices", blocks: papers ? invoiceTable(papers) : [] },
				...(month && shared ? [{ label: "Shares", blocks: splitting(month, shared, all, shared.given) }] : []),
			],
		},
		...(shown.more
			? [
					{
						type: "context",
						text: "There was more than one report holds, so the numbers by message and by day miss the earliest days: choose fewer days.",
					} as Block,
				]
			: []),
		{
			type: "accordion",
			label: "How this is counted",
			block_id: "report-counted",
			default_open: false,
			blocks: [
				{
					type: "context",
					text: [NOTE, leftOut(shown.refused), fromHosts(shown.hosted, shown.total.served)].filter(Boolean).join(" "),
				},
			],
		},
	];
}
