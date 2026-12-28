/** What the admin says about ads in emails: the three steps to the first one, and who gets which picture now. */

import type { Block } from "@emdash-cms/blocks/server";

import type { Mailed, Shut } from "../inspect.ts";
import type { Reason } from "../engine.ts";
import { type Arrived, NOT_YET, SERVICES, tagOf } from "../mail.ts";
import { percent } from "../report.ts";
import { homeOf, type Site, sellerOf } from "../sites.ts";
import type { Placement, Records } from "../store.ts";
import { brief } from "../time.ts";
import { WHY } from "./test.ts";
import { go, heading, named, open, opens, sells, type Stood, table } from "./shared.ts";

/** The tab with the code of a placement in an email. */
export const IN_EMAIL = "In your email";
/** The same for all of an email's placements, on its own screen. */
export const SETUP = "Setup";

/** What is wrong with the codes in a tag that is loaded already. */
function uncoded({ loads, unnamed, coded }: Arrived): string {
	if (loads === 0) return "";
	const reader = unnamed === loads;
	if (!reader && coded) return "";
	const which = reader && !coded ? "The codes for the email and the reader aren’t" : reader ? "The reader’s code isn’t" : "The email’s code isn’t";
	const so = reader
		? "every reader of an email gets the same ad"
		: "nothing is remembered of an email, and a click after a booking changed can open another ad than the reader saw";
	return `${which} filled in, so ${so}. Paste the code for the service you send with. Some services fill it in only when they really send, so send the test to a list with only you on it.`;
}

/** The code for each placement, one tab for each service. */
function codes(its: Placement[], email: Site, all: Records, server: string): Block {
	const home = homeOf(sellerOf(email, all.sites), server);
	return {
		type: "tab",
		block_id: `services-${email.id}`,
		panels: SERVICES.map(({ name, email: sent, reader, says }) => ({
			label: name,
			blocks: [
				{ type: "context", text: says } as Block,
				...its.flatMap((one): Block[] => [
					...(its.length > 1 ? [{ type: "section", text: one.name } as Block] : []),
					{ type: "code", language: "jsonc", code: tagOf(home, email.key, one, sent, reader) },
				]),
			],
		})),
	} as Block;
}

/** The last step: whether a real email asked for the picture. */
function landed(its: Placement[], came: Arrived[], again: Block): Block[] {
	const of = (one: Placement) => came.find((each) => each.placement === one.id);
	const some = its.filter((one) => of(one)?.first);
	const wrong = its.flatMap((one) => {
		const said = uncoded(of(one) ?? { placement: one.id, first: "", loads: 0, unnamed: 0, coded: false });
		return said ? [{ one, said }] : [];
	});
	return [
		...(some.length === 0
			? [
					{
						type: "banner",
						title: "Not loaded yet",
						description: "Send yourself a test and open it with its pictures on. Then check again.",
					} as Block,
				]
			: [
					table(
						[
							{ key: "name", label: "Placement" },
							{ key: "state", label: "State", format: "badge" },
							{ key: "first", label: "First loaded" },
						],
						its.map((one) => {
							const first = of(one)?.first ?? "";
							return {
								name: one.name,
								state: !first ? "Not loaded yet" : wrong.some((each) => each.one === one) ? "Check its code" : "Works",
								first: first ? brief(first) : "",
							};
						}),
						"",
						"loaded",
					),
				]),
		// The same thing is wrong with all of one template, so it is said once.
		...[...Map.groupBy(wrong, (each) => each.said)].map(
			([said, each]) =>
				({
					type: "banner",
					variant: "alert",
					title: its.length > 1 ? `Check the code of ${each.map(({ one }) => `“${one.name}”`).join(" and ")}` : "Check the code",
					description: said,
				}) as Block,
		),
		again,
	];
}

/** From an email without a placement to one whose picture was loaded. On a placement's own screen the first step is done, so it has the other two. */
export function mailSetup(its: Placement[], email: Site, all: Records, server: string, came: Arrived[], alone = false): Block[] {
	const add = go("Add a placement", { view: "placements", id: "new", given: { site_id: String(email.id) } }, its.length > 0 ? "secondary" : "primary");
	const number = (step: number) => `${alone ? step - 1 : step}. `;
	const place = alone ? { view: "placements" as const, id: its[0].id, tab: IN_EMAIL } : { view: "emails" as const, id: email.id, tab: SETUP };
	return [
		...(alone
			? []
			: [
					heading(`${number(1)}Choose a place for the ad`, add),
					{
						type: "context",
						text:
							its.length > 0
								? `Done: ${its.map((one) => `“${one.name}”`).join(", ")}.`
								: "A placement is one place in the email, with the one size of picture it takes. Its code is here then.",
					} as Block,
				]),
		...(its.length === 0
			? []
			: [
					heading(`${number(2)}Paste its code in your email`),
					{
						type: "context",
						text: "Choose the service you send with, and paste the code where the ad goes. Once is enough: each email you send from then on shows what is booked.",
					} as Block,
					codes(its, email, all, server),
					{ type: "context", text: `Not every service can do this. ${NOT_YET}` } as Block,
					heading(`${number(3)}Send yourself a test`),
					...landed(its, came, {
						type: "actions",
						elements: [go("Check again", place, "secondary"), go("Test its ads", { view: "test", given: { placement: String(its[0].id) } }, "secondary")],
					}),
				]),
	];
}

/** Whether an email still has a step to do: a placement to add, or a first load to wait for. */
export const unfinished = (its: Placement[], came: Arrived[]): boolean => its.length === 0 || !came.some((one) => one.first);

const share = (part: number): string => (part >= 1 ? "Every reader" : `${percent(part, 1)} of readers`);

/** Why a booking shows or not, with what the email's other placements do to it. */
function sayWhy(reason: Reason | Shut, chance: number, aside: boolean): string {
	const others = "readers who get a competitor’s ad in another placement of this email, or one that has the whole email";
	if (chance === 0) return reason === "in" ? `All that could get it are ${others}` : WHY[reason];
	if (aside) return `Can show, but not to ${others}`;
	return reason === "in" ? WHY.in : "Shows where another sponsor steps aside for a competitor";
}

/** Who gets which picture in an email that is opened now. */
export function testingMail(all: Records, stood: Stood[], mailed: Mailed): Block[] {
	const name = named(all);
	const its = all.placements.filter((one) => all.sites.some((site) => site.id === one.site_id && site.channel === "email"));
	const ads = mailed.flights.flatMap((one) => one.ads.map((ad) => ({ ...ad, flight: one.id })));
	const flightOf = (id: number) => stood.find((one) => one.id === id) as Stood;
	const sponsorOf = (id: number) => {
		const order = all.orders.find((one) => one.id === flightOf(id).order_id);
		return order ? name.sponsor(order.sponsor_id) : "";
	};
	return [
		{ type: "context", text: "Who gets which picture in an email that is opened now, and why the others stay out. Nothing is counted." },
		...(its.length > 1
			? [
					{
						type: "form",
						block_id: `test-mail-${mailed.placement}`,
						fields: [
							{
								type: "select",
								action_id: "placement",
								label: "Placement",
								options: its.map((one) => ({ value: String(one.id), label: name.placement(one) })),
								initial_value: String(mailed.placement),
							},
						],
						submit: { label: "Test", action_id: "test" },
					} as Block,
				]
			: [heading(name.placement(its[0]))]),
		...ads.flatMap((ad): Block[] => {
			const creative = all.creatives.find((one) => one.id === ad.creative);
			if (!creative) return [];
			return [
				heading(`${share(ad.part)}: ${sponsorOf(ad.flight)}`),
				{ type: "image", block_id: `mail-${ad.flight}-${ad.creative}`, url: `/v1/image/${creative.img}`, alt: creative.alt },
				{ type: "fields", fields: [{ label: "A click opens", value: ad.to || "Nothing" }] },
			];
		}),
		...(mailed.nothing > 0.0001
			? [
					{
						type: "banner",
						title: mailed.nothing > 0.9999 ? "No reader gets an ad" : `${share(mailed.nothing)} get no ad`,
						description: "The email closes up where it would be. A house ad fills it.",
					} as Block,
				]
			: []),
		heading("Every booking"),
		table(
			[opens("Flight"), { key: "result", label: "Result", format: "badge" }, { key: "tier", label: "Share of voice" }, { key: "why", label: "Why" }],
			mailed.flights.map(({ id, chance, reason, state, aside }) => ({
				open: open("flights", id, sponsorOf(id)),
				result: chance > 0 ? `Shows to ${share(chance).replace("Every", "every")}` : "Out",
				tier: sells(flightOf(id)),
				why: state || sayWhy(reason as Reason | Shut, chance, aside),
			})),
			"No flight is booked in this placement, so it stays empty.",
		),
	];
}
