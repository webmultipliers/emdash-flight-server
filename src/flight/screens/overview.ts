/** The Overview: what is live, what needs attention, and the first steps on an empty server. */

import type { ActionElement, Block } from "@emdash-cms/blocks/server";

import { adsOf } from "../ads.ts";
import { ALLOW } from "../agent.ts";
import { byChannel, type ChannelKey, type Counts } from "../channels.ts";
import { leftOut } from "../report.ts";
import { type Failing, sayFailed } from "../failed.ts";
import { JOBS, type Stuck } from "../jobs.ts";
import { type Reported, REPORTED_DAYS, sayReported } from "../reports.ts";
import { addDays, brief } from "../time.ts";
import type { Today } from "../today.ts";
import type { Details } from "../screens.ts";
import { LATELY, type Lately, needsAttention, type Records, RUNNING } from "../store.ts";
import { isNewer, marked, MODE, type Mode, type Notes, type Ran, UPSTREAM, VERSION } from "../updates.ts";
import { isDue } from "../deals.ts";
import { toOffer } from "../waiting.ts";
import { METER_NAMES, PLANS, sharesOf, SOURCES, type Usage } from "../usage.ts";
import { booking } from "./forms.ts";
import { type Guide, guide, guiding, sell, starting, steps } from "./guide.ts";
import { unread } from "./letters.ts";
import { chart, clash, counts, didOn, didStats, EMAILS, go, heading, named, NUMBERS, open, opens, stats, type Stood, table, timing, total } from "./shared.ts";
import { flightTable } from "./tables.ts";

const ENDS_SOON = 14;
/** The most rows of a list, until all of them are asked for. */
const MOST = 6;
/** How long the Overview says that the server was updated, in seconds. */
const UPDATED = 7 * 86400;

const link = (label: string, url: string): ActionElement => ({ type: "link", label, target: { kind: "external", url }, appearance: "secondary" });
const whatChanged = (version: string) => link("What changed", `https://github.com/${UPSTREAM}/releases/tag/v${version}`);

const COMES: Record<Mode, string> = {
	automatic: "It installs by itself within a few days, unless it needs something from you.",
	offer: "Nothing changes until you say so.",
	stay: "This server stays on its version until you say otherwise.",
};

/** There is a newer version, and where to read about it. Someone who stays is told only when it closes a security hole. */
export function update(news: Notes[], mode = MODE): Block[] {
	const [{ version }] = news;
	const isSafer = marked(news, "Security").length > 0;
	if (mode === "stay" && !isSafer) return [];
	return [
		{
			type: "banner",
			variant: isSafer ? "alert" : "default",
			title: isSafer ? `Version ${version} is available, with a security fix` : `Version ${version} is available`,
			description: `This server runs ${VERSION}. ${COMES[mode]}`,
		},
		{ type: "actions", elements: [go("See what is new", { view: "version" }), whatChanged(version)] },
	];
}

/** The server was updated a short while ago. */
export function updated([is, was]: Ran[], now: number): Block[] {
	if (!is || !was || !isNewer(is.version, was.version) || is.at < now - UPDATED) return [];
	return [
		{
			type: "banner",
			variant: "default",
			title: `This server was updated to ${is.version}`,
			description: `It ran ${was.version} before. If something is wrong since, you can go back.`,
		},
		{ type: "actions", elements: [whatChanged(is.version), go("Go back", { view: "version" })] },
	];
}

/** What the server does by itself, and hasn't for hours. */
export function halted(stopped: Stuck[], now: number): Block[] {
	if (stopped.length === 0) return [];
	const since = (at: number) => {
		const hours = Math.floor((now - at) / 3600);
		return hours < 48 ? `${hours} hours ago` : `${Math.floor(hours / 24)} days ago`;
	};
	const isAll = stopped.length === Object.keys(JOBS).length;
	return [
		{
			type: "banner",
			variant: "alert",
			title: isAll ? "This server does nothing by itself any more" : "Something this server does by itself stopped",
			description: isAll
				? "Ads go on, but nothing below has worked for hours. In Cloudflare’s dashboard, look at the Worker’s triggers: it needs one that runs every minute."
				: "Ads go on as they are. It is tried again every hour. If it doesn’t work by tomorrow, look for a newer version, or report what went wrong.",
		},
		table(
			[
				{ key: "what", label: "" },
				{ key: "said", label: "" },
			],
			stopped.map(({ name, worked, error }) => ({
				what: JOBS[name],
				said: `Last worked ${since(worked)}. ${error ? `What went wrong: ${error}` : "It didn’t say what went wrong."}`,
			})),
			"",
		),
	];
}

/** An update turned the AI tools off (agent.ts). */
const disallowed = (server: string): Block[] => [
	{
		type: "banner",
		variant: "alert",
		title: "Your AI app can’t use this server until you allow it again",
		description:
			"An update changed what it can do here, so all of its tools are off. On the next page, open Flight with the arrow, and switch Agent access off and on.",
	},
	{ type: "actions", elements: [link("Allow the tools", `${server}${ALLOW}`)] },
];

/** What it couldn't answer. A few are only said at the end, because they are normal. */
export function unanswered(its: Failing | undefined, many: boolean): Block[] {
	if (!its || its.many !== many || its.ads + its.pages + its.admin === 0) return [];
	const said = `At least ${sayFailed(its)} failed in the last 24 hours.`;
	return many
		? [
				{
					type: "banner",
					variant: "alert",
					title: "This server couldn’t answer many times",
					description: `${said} Most often a limit of your Cloudflare plan was reached, or Cloudflare had an outage. See the limits here, and cloudflarestatus.com.`,
				},
			]
		: [{ type: "context", text: `${said} So few are no reason to do anything.` }];
}

/** How much of its Cloudflare plan the server used. */
export function limits(used: Usage): Block[] {
	const plan = used.plan ?? "free";
	const { name, each } = PLANS[plan];
	const shares = sharesOf(used);
	const other = plan === "free" ? "paid" : "free";
	const many = (count: number) => Math.round(count).toLocaleString("en-US");
	const on = (which: keyof typeof PLANS, label: string): ActionElement => ({ type: "button", action_id: "on-plan", label, value: which, style: "secondary" });
	return [
		heading("Cloudflare’s limits", used.plan === null ? undefined : on(other, `It is on the ${PLANS[other].name}`)),
		table(
			[
				{ key: "what", label: each === "day" ? "Today, in UTC" : "This month, in UTC" },
				{ key: "share", label: "Used", format: "number" },
				{ key: "used", label: "About", format: "number" },
				{ key: "has", label: `The ${name} has`, format: "number" },
				{ key: "most", label: "Most of it" },
			],
			shares.map(({ meter, used: so, has, percent, most }) => ({
				what: METER_NAMES[meter],
				share: percent > 0 && percent < 1 ? "Under 1%" : `${Math.floor(percent)}%`,
				used: many(so),
				has: many(has),
				most: most ? SOURCES[most] : "Nothing yet",
			})),
			"",
		),
		{
			type: "context",
			text: "An estimate of what this server used, not what will be. Other Workers in your Cloudflare account share the limits and aren’t in it. You get an email at 80%.",
		},
		...(used.plan === null
			? [
					{ type: "context", text: "Which Cloudflare plan is this server on? Until you say so, the free one is meant." } as Block,
					{ type: "actions", elements: [on("free", "The free plan"), on("paid", "The $5 plan")] } as Block,
				]
			: []),
	];
}

/** What is live, what needs attention and what ends soon. */
export function overview(
	all: Records,
	stood: Stood[],
	today: Today,
	now: number,
	server: string,
	seen: Guide,
	given: Record<string, string>,
	did: Map<number, Lately> = new Map(),
	emails?: Details["emails"],
	stopped: Stuck[] = [],
	reported: Reported[] = [],
	used?: Usage,
	failing?: Failing,
	off = false,
): Block[] {
	const title: Block = { type: "header", text: "Overview" };
	const first = all.has.hidden ? [] : guiding(all) ? [...guide(all, stood, server, seen, given), steps(false)] : sell(all, stood, server, today.any);
	// Hidden steps can be found again for as long as they matter.
	const again = all.has.hidden && (guiding(all) || starting(all)) ? [steps(true)] : [];
	// Until something is booked, the rest would only be empty lists.
	if (all.has.flights === 0 && all.has.requests === 0)
		return [
			title,
			...halted(stopped, now),
			...unanswered(failing, true),
			...(off ? disallowed(server) : []),
			...first,
			...(all.placements.length > 0 ? [booking(all, today.any)] : []),
			...again,
		];
	const soon = new Date(Date.parse(`${today.any}T00:00:00Z`) + ENDS_SOON * 86400000).toISOString().slice(0, 10);
	const live = stood.filter((one) => RUNNING.includes(one.state));
	const attention = stood.filter(needsAttention);
	const ending = live.filter((one) => one.ends !== "" && one.ends <= soon).sort((a, b) => a.ends.localeCompare(b.ends));
	const name = named(all);
	const sponsor = (one: Stood) => name.sponsor(all.orders.find((order) => order.id === one.order_id)?.sponsor_id ?? 0);
	const placement = (one: Stood) => {
		const its = all.placements.find((each) => each.id === one.placement_id);
		return its ? name.placement(its) : "";
	};
	const doubles = stood.flatMap((one) => {
		const said = clash(one, all, now);
		return said ? [{ open: open("flights", one.id, sponsor(one)), said }] : [];
	});
	// Each list is cut short, and one of them can be opened on its own.
	const some = <T>(key: string, name: string, rows: T[], draw: (rows: T[]) => Block): Block[] => {
		if (given.all !== undefined && given.all !== key) return [];
		const cut = given.all === undefined && rows.length > MOST;
		return [heading(name, cut ? go(`All ${rows.length}`, { view: "overview", given: { all: key } }) : undefined), draw(cut ? rows.slice(0, MOST) : rows)];
	};
	// One row for each flight that readers reported, the latest first.
	const told = [...Map.groupBy(reported, (one) => one.flight_id)].map(([id, its]) => {
		const flight = stood.find((one) => one.id === id) ?? all.flights.find((one) => one.id === id);
		const whose = flight ? name.sponsor(all.orders.find((order) => order.id === flight.order_id)?.sponsor_id ?? 0) : "";
		return { open: open("flights", id, whose || `Flight #${id}`), said: sayReported(its), last: brief(its[0].last), by: { last: its[0].last } };
	});
	const lists = [
		...(told.length > 0
			? some("reported", `Reported by readers, last ${REPORTED_DAYS} days`, told, (rows) =>
					table([opens("Flight"), { key: "said", label: "What they said", long: true }, { key: "last", label: "Last" }], rows, ""),
				)
			: []),
		...(attention.length > 0
			? some("attention", "Needs attention", attention, (rows) =>
					table(
						[opens("Flight"), { key: "placement", label: "Placement" }, { key: "problems", label: "Problem", long: true }],
						rows.map((one) => ({
							open: open("flights", one.id, sponsor(one)),
							placement: placement(one),
							problems: [...one.problems, ...one.notes].join(" "),
						})),
						"",
					),
				)
			: []),
		...(doubles.length > 0
			? some("doubles", "Sold more than there is", doubles, (rows) => table([opens("Flight"), { key: "said", label: "What to know", long: true }], rows, ""))
			: []),
		...some("live", "Live now", live, (rows) => flightTable(rows, all, "Nothing is live.", today)),
		...(ending.length > 0
			? some("ending", `Ends within ${ENDS_SOON} days`, ending, (rows) =>
					table(
						[opens("Flight"), { key: "placement", label: "Placement" }, { key: "left", label: "Days left" }, { key: "dates", label: "Dates" }, ...NUMBERS],
						rows.map((one) => ({
							open: open("flights", one.id, sponsor(one)),
							placement: placement(one),
							...timing(one.starts, one.ends, today.placement(one.placement_id)),
							...counts(total([one], all)),
						})),
						"",
					),
				)
			: []),
	];
	if (given.all !== undefined) return [title, { type: "actions", elements: [go("Back to the Overview", { view: "overview" })] }, ...lists];
	const on = (one: Lately): ChannelKey => (one.email ? "email" : "web");
	const sums = byChannel([...did.values()], on);
	const daily = (channel: ChannelKey) => {
		const days = new Map<string, { day: string } & Counts>();
		for (const one of did.values())
			for (const { day, served, seen: looked, clicks } of on(one) === channel ? one.days : []) {
				const so = days.get(day) ?? { day, served: 0, seen: 0, clicks: 0 };
				days.set(day, { day, served: so.served + served, seen: so.seen + looked, clicks: so.clicks + clicks });
			}
		return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
	};
	// Pages come first, and what emails did stands under a name of its own.
	const isMailed = sums.email.served + sums.email.clicks > 0;
	const isPaged = sums.web.served + sums.web.clicks > 0;
	const waiting = all.requests.filter((one) => one.status === "new").length;
	const asked = [...new Set(all.amending.map((one) => one.order_id))];
	const free = toOffer(all, today).length;
	const due = all.prospects.filter((one) => isDue(one, today.site(one.site_id))).length;
	const mail = unread(all).length;
	// Ads that readers get before anyone asked them, on sites from before there was a choice.
	const early = all.sites.filter(
		(site) =>
			site.unasked &&
			live.some(
				(one) =>
					one.tier !== "network" &&
					all.placements.some((spot) => spot.id === one.placement_id && spot.site_id === site.id) &&
					adsOf(one).some((ad) => all.creatives.some((each) => each.id === ad.creative && each.needs !== "")),
			),
	);
	return [
		title,
		...halted(stopped, now),
		...unanswered(failing, true),
		...(off ? disallowed(server) : []),
		...first,
		...(emails?.error
			? [
					{
						type: "banner",
						variant: "alert",
						title: "Emails to you don’t arrive",
						description: `So nobody is told when an ad stops or a website goes quiet. Flight tries each one again for two days. The mail service said: ${emails.error}`,
					} as Block,
				]
			: []),
		...early.map(
			(site): Block => ({
				type: "section",
				text: `Ads on ${site.name} load code from other companies before readers agree to it. In many countries readers have to agree first. Say on the site’s screen, under Consent, whether such ads wait.`,
				accessory: go("Open the site", { view: "sites", id: site.id }),
			}),
		),
		...(waiting > 0
			? [
					{
						type: "section",
						text: waiting === 1 ? "A sponsor’s request waits for your answer." : `${waiting} sponsors’ requests wait for your answer.`,
						accessory: go("Open requests", { view: "requests" }, "primary"),
					} as Block,
				]
			: []),
		...(asked.length > 0
			? [
					{
						type: "section",
						text: asked.length === 1 ? "A sponsor asks to change their booking." : `${asked.length} sponsors ask to change their booking.`,
						accessory: asked.length === 1 ? go("Open the order", { view: "orders", id: asked[0] }, "primary") : go("Open deals", { view: "deals" }, "primary"),
					} as Block,
				]
			: []),
		...(free > 0
			? [
					{
						type: "section",
						text:
							free === 1
								? "Days that someone on your waiting list wanted are free. Offer them."
								: `Days that ${free} on your waiting list wanted are free. Offer them.`,
						accessory: go("Open the list", { view: "requests" }, "primary"),
					} as Block,
				]
			: []),
		...(due > 0
			? [
					{
						type: "section",
						text: due === 1 ? "It is time to follow up with a prospect." : `It is time to follow up with ${due} prospects.`,
						accessory: go("Open prospects", { view: "prospects", given: { show: "due" } }, "primary"),
					} as Block,
				]
			: []),
		...(mail > 0
			? [
					{
						type: "section",
						text: mail === 1 ? "An email to a sponsor waits for you." : `${mail} emails to sponsors wait for you.`,
						accessory: go("Open emails", { view: "letters" }, "primary"),
					} as Block,
				]
			: []),
		stats([
			{ label: "Live now", value: live.length },
			{ label: "Need attention", value: attention.length },
			{ label: `End within ${ENDS_SOON} days`, value: ending.length },
			...didStats(didOn(sums), isMailed).map((one, at) => (at === 0 ? { ...one, label: `${one.label}, last ${LATELY} days` } : one)),
		]),
		...(emails && !emails.on
			? [
					{
						type: "context",
						text: "Emails are off, so only this screen says when an ad stops, a website goes quiet or an order ends soon.",
					} as Block,
					EMAILS,
				]
			: []),
		...(all.has.flagged > 0
			? [
					{
						type: "banner",
						title: "Some views don’t look like your readers",
						description: `${all.has.flagged.toLocaleString("en-US")} were flagged in the last ${LATELY} days: far more came than usual, and they went another way than your readers’ do. They count until you take them out.`,
					} as Block,
					{
						type: "actions",
						elements: [go("Look at them", { view: "reports", given: { from: addDays(today.any, -LATELY), to: today.any } })],
					} as Block,
				]
			: []),
		...(isPaged || !isMailed ? chart(daily("web")) : []),
		...(isMailed ? chart(daily("email"), "email") : []),
		booking(all, today.any),
		...lists,
		// Before the first ad there is nothing to say of it, and a first step to take.
		...(used && all.has.served ? limits(used) : []),
		...unanswered(failing, false),
		{ type: "actions", elements: [link("How this server works", `${server}/`)] },
		...again,
		...(all.refused.length > 0 ? [{ type: "context", text: `Last ${LATELY} days. ${leftOut(all.refused)}` } as Block] : []),
	];
}
