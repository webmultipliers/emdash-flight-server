/** The Reports screen. */

import type { Block } from "@emdash-cms/blocks/server";

import { CHANNELS, type ChannelKey } from "../channels.ts";
import { CLICKS_NOTE } from "../clicks.ts";
import { inView, fromHosts, leftOut, MAIL_NOTE, NOTE, type Path, percent, RAN, type Report, type Row, splitOf, sum } from "../report.ts";
import { type Aside, fromWhere } from "../judged.ts";
import type { Records } from "../store.ts";
import type { Audited } from "../audit.ts";
import { brief } from "../time.ts";
import { audits } from "./audit.ts";
import { cameOf } from "./outcomes.ts";
import type { Outcome } from "../outcomes.ts";
import { about } from "../past.ts";
import { ENOUGH, ONE_IN, sayPart } from "../traffic.ts";
import { chart, counts, type Did, extra, heading, RATED, stats, table } from "./shared.ts";

/** Rows added up by what they share, the most served first. */
function grouped<By extends Record<string, string>>(rows: Row[], by: (row: Row) => By) {
	const groups = new Map<string, Row[]>();
	for (const row of rows) groups.set(JSON.stringify(by(row)), [...(groups.get(JSON.stringify(by(row))) ?? []), row]);
	return [...groups.values()].map((group) => ({ ...by(group[0]), ...sum(group) })).sort((a, b) => b.served - a.served);
}

/** What some rows of one channel did. */
const didIn = (channel: ChannelKey, { served, seen, clicks }: { served: number; seen: number; clicks: number }): Did =>
	channel === "email" ? { served: 0, seen: 0, clicks: 0, loads: served, mail_clicks: clicks } : { served, seen, clicks };

/** What became of every time a placement was asked for an ad, and what sold ads and the site's own did, for every sponsor. */
function unsold(path: Path[], channel: ChannelKey): Block[] {
	const isMail = channel === "email";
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
			text: `What became of every time ${isMail ? "an email" : "a page"} asked for an ad, for every sponsor. Sold is what ran in sponsors’ orders, traded and given free too.`,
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
			isMail ? "asked-email" : "asked",
		),
		{
			type: "context",
			text: isMail
				? "An email asks when a mail app loads its picture. Apps that load pictures before anyone opens the email are in it."
				: "A request is counted when the page asks, and an ad when it is drawn a moment later. A reader who leaves in between is in the first number only, so the parts can miss the whole by a little: Columns has that difference.",
		},
		{
			type: "accordion",
			label: "What sold ads and your own did",
			block_id: isMail ? "report-ran-email" : "report-ran",
			default_open: false,
			blocks: [
				table(
					[{ key: "placement", label: "Placement" }, { key: "ran", label: "What ran" }, ...RATED],
					split.flatMap(({ one, name }) =>
						(Object.keys(RAN) as (keyof typeof RAN)[]).flatMap((kind) => {
							const did = one.did[kind];
							return did ? [{ placement: name, ran: RAN[kind], ...counts(didIn(channel, did)) }] : [];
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
				{ key: "usual", label: "Usual", format: "number" },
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

/** Which sponsor and which days a screen is about. */
export const choosing = (all: Records, { sponsor, from, to }: Pick<Report, "sponsor" | "from" | "to">, action: "report" | "finances"): Block => ({
	type: "form",
	block_id: `${action}-${sponsor}-${from}-${to}`,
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
	submit: { label: "Show", action_id: action },
});

/** What was counted on one channel: its numbers, a chart, and each day. */
function results(channel: ChannelKey, { rows, total, mail }: Report): Block[] {
	const byDay = grouped(
		rows.filter((row) => (channel === "email") === Boolean(row.email)),
		(row) => ({ day: row.day }),
	).sort((a, b) => b.day.localeCompare(a.day));
	return [
		stats(
			channel === "email"
				? [
						{ label: CHANNELS.email.delivered, value: mail.loads, description: "of the ad’s picture" },
						...(mail.ahead > 0 ? [{ label: "Loaded ahead", value: mail.ahead, description: "by mail apps, before anyone opened it" }] : []),
						{ label: "Clicks", value: mail.clicks, description: percent(mail.clicks, mail.loads) },
						...(mail.automatic > 0 ? [{ label: "Clicks by software", value: mail.automatic, description: "not in the clicks" }] : []),
					]
				: [
						{ label: "Served", value: total.served },
						{ label: "Seen", value: total.seen, description: percent(total.seen, total.served) },
						{ label: "Clicks", value: total.clicks, description: percent(total.clicks, total.served) },
						...(total.timed > 0 ? [{ label: "Time in view", value: inView(total), description: "on average, once seen, up to 10 s each" }] : []),
					],
		),
		...chart(byDay, channel),
		...(byDay.length > 0
			? [
					{
						type: "accordion",
						label: "Each day in numbers",
						block_id: channel === "email" ? "report-days-email" : "report-days",
						default_open: false,
						blocks: [
							table(
								[{ key: "day", label: "Day" }, ...RATED],
								byDay.map((one) => ({ day: brief(one.day), by: { day: one.day }, ...counts(didIn(channel, one)) })),
								"",
							),
						],
					} as Block,
				]
			: []),
	];
}

/** Results for some days, and a file for the sponsor. */
export function reports(all: Records, shown: Report, delivery: { all: Audited[]; more: boolean } | undefined, server: string, came: Outcome[] = []): Block[] {
	const { sponsor, from, to, rows, mail } = shown;
	const file = `${server}/_emdash/admin/flight-report.csv?${new URLSearchParams({ sponsor: String(sponsor), from, to })}`;
	// What was asked for is of every sponsor, so a channel can be in that list without a result of this one.
	const has = (channel: ChannelKey) =>
		channel === "email"
			? mail.loads + mail.clicks + mail.automatic > 0 || rows.some((row) => row.email)
			: shown.total.served + shown.total.clicks > 0 || rows.some((row) => !row.email);
	const used: ChannelKey[] = has("email") ? (has("web") ? ["web", "email"] : ["email"]) : ["web"];
	const asking = (["web", "email"] as const).filter((channel) => shown.path.some((one) => one.channel === channel));
	/** One part for each channel, under its name where there are several. */
	const apart = (channels: readonly ChannelKey[], draw: (channel: ChannelKey) => Block[]): Block[] =>
		channels.flatMap((channel) => [...(channels.length > 1 ? [heading(CHANNELS[channel].name)] : []), ...draw(channel)]);
	return [
		{ type: "header", text: "Reports" },
		choosing(all, shown, "report"),
		...(used.length > 1
			? [
					{
						type: "tab",
						block_id: "report-channel",
						panels: used.map((channel) => ({ label: CHANNELS[channel].name, blocks: results(channel, shown) })),
					} as Block,
				]
			: results(used[0], shown)),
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
					blocks: [
						...apart(asking.length > 0 ? asking : ["web"], (channel) =>
							unsold(
								shown.path.filter((one) => one.channel === channel),
								channel,
							),
						),
						...abouts(shown.pages),
					],
				},
				{ label: "Sold and served", blocks: audits(delivery ?? { all: [], more: false }, all) },
				{
					label: "Messages",
					blocks: apart(used, (channel) => [
						table(
							[{ key: "sponsor", label: "Sponsor" }, { key: "placement", label: "Placement" }, ...RATED, { key: "message", label: "Message", long: true }],
							grouped(
								rows.filter((row) => (channel === "email") === Boolean(row.email)),
								(row) => ({ sponsor: row.sponsor, message: row.message, placement: `${row.site}: ${row.placement}` }),
							).map(({ served, seen, clicks, ...one }) => ({ ...one, ...counts(didIn(channel, { served, seen, clicks })) })),
							"Nothing was counted on these days.",
						),
					]),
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
					text: [
						...(used.includes("web") ? [NOTE, leftOut(shown.refused), fromHosts(shown.hosted, shown.total.served)] : []),
						used.includes("email") ? MAIL_NOTE : "",
					]
						.filter(Boolean)
						.join(" "),
				},
			],
		},
	];
}
