/**
 * The conversation on the page about AI apps. The questions and the sentences are written here. Everything they say
 * about the made-up server comes from its own tools, called as an AI app calls them while the website is built, on the
 * records of the tour (tour/story.ts). The build stops when an answer no longer says what a sentence does.
 */

import { priceIn, toUnits } from "../../src/flight/orders.ts";
import { dayIn } from "../../src/flight/time.ts";
import { run, TOOLS } from "../../src/flight/tools.ts";
import type { Desk } from "../../src/flight/tools/shared.ts";

export interface Call {
	name: string;
	/** What was sent, as the app sends it. */
	sent: string;
	/** The part of the answer the sentence is from, as the tool gave it. */
	answered: string;
	/** Whether the tool is marked, so that an app asks first. */
	marked: boolean;
}
export interface Turn {
	/** Its place on the page, and in the website's other parts. */
	key: string;
	when: string;
	you: string;
	calls: Call[];
	says: string;
	table?: { head: string[]; rows: string[][] };
}

/** Each tool answers in a shape of its own. What is read of it is checked with `sure()`. */
type Answer = any;

function sure(holds: unknown, what: string): asserts holds {
	if (!holds) throw new Error(`The website's conversation says that ${what}, and the server's tools don't any more.`);
}
/** A day of the made-up week by its name, because its date would only grow old. */
const named = (day: string): string => new Date(`${day}T00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const list = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Calls a tool, and keeps what was sent and the part of the answer that is shown. */
function asker(desk: Desk) {
	const calls: Call[] = [];
	const call = async (name: string, sent: object, shown: (answer: Answer) => object): Promise<Answer> => {
		const answer: Answer = JSON.parse(JSON.stringify(await run(name, desk, sent)));
		sure(!answer.error, `${name} answers (${answer.error})`);
		calls.push({ name, sent: JSON.stringify(sent), answered: JSON.stringify(shown(answer), null, 2), marked: TOOLS[name].destructive });
		return answer;
	};
	return { calls, call };
}

/** Thursday afternoon, while the week runs: why one sponsor's ad isn't on a page. */
export async function onThursday(desk: Desk, placement: number): Promise<Turn[]> {
	const { calls, call } = asker(desk);
	const { flights } = await call(
		"test_request",
		{ placement_id: placement, page: "/news/flour-prices", targeting: "topic:news", device: "phone" },
		({ flights: all }) => ({
			flights: all.map((one: Answer) => ({
				sponsor: one.flight.sponsor,
				state: one.flight.state,
				chance: one.chance,
				reason: one.reason,
				pages: one.flight.fields.pages,
			})),
		}),
	);
	const missing = flights.find((one: Answer) => one.reason === "page");
	sure(missing?.flight.sponsor === "Copper Kettle" && missing.flight.state === "Live", "Copper Kettle is live and not for news pages");
	sure(missing.flight.fields.pages === "topic:recipes", "Copper Kettle is for recipe pages");
	const shown = flights.filter((one: Answer) => one.reason === "in").map((one: Answer) => `${one.flight.sponsor} (${Math.round(one.chance * 100)}%)`);
	sure(shown.length === 3 && shown.every((one: string) => !one.startsWith("Copper")), "three sponsors can show on a news page");
	return [
		{
			key: "why",
			when: "Thursday, 3 PM",
			you: "Copper Kettle says their ad isn’t on our news stories. Is something broken?",
			calls,
			says: `Nothing is broken. Their booking is live, but it is for recipe pages only, so a news page never gets it. The chance on such a page is split between ${list(shown)}.`,
		},
	];
}

/** Monday morning, when the week is over: what was delivered, what else could have been sold, and the next week. */
export async function onMonday(desk: Desk, placement: number, order: number, week: [string, string]): Promise<Turn[]> {
	const when = "Monday, 9 AM";
	const turns: Turn[] = [];

	const checked = asker(desk);
	const { deals } = await checked.call("deals", {}, ({ deals: all }) => ({
		deals: all.map((one: Answer) => ({ order_id: one.order_id, sponsor: one.sponsor, stage: one.stage })),
	}));
	const report = await checked.call("report", { from: week[0], to: week[1], totals_only: true }, ({ sold_and_served: { note, bookings } }) => ({
		sold_and_served: { note, bookings: bookings.map(({ order_id, sold, got, result }: Answer) => ({ order_id, sold, got, result })) },
	}));
	const rows: string[][] = report.sold_and_served.bookings.map((one: Answer) => [
		deals.find((deal: Answer) => deal.order_id === one.order_id)?.sponsor,
		one.sold,
		one.got,
		one.result,
	]);
	sure(rows.length === 4 && rows.every(([name]) => name), "four bookings ran");
	const [kept, open] = [rows.filter(([, , , result]) => result.startsWith("As sold")), rows.filter(([, , , result]) => !result.startsWith("As sold"))];
	sure(
		kept.length === 3 && open.length === 1 && open[0][0] === "Copper Kettle" && open[0][3] === "Can’t be told",
		"all but Copper Kettle got what they were sold",
	);
	turns.push({
		key: "delivered",
		when,
		you: "Did everyone get what they bought last week?",
		calls: checked.calls,
		says: `${list(kept.map(([name]) => name))} did. For Copper Kettle I can’t tell you: they bought part of the recipe pages, and the server counts requests for a whole place, not for each page.`,
		table: { head: ["Sponsor", "Sold", "Got, of all views", "Result"], rows },
	});

	const tried = asker(desk);
	const flight = report.sold_and_served.bookings.find((one: Answer) => one.order_id === order).flight_id;
	const { bookings, day } = await tried.call(
		"try_change",
		{ placement_id: placement, day: "2027-03-12", flight_id: flight, voice: 50 },
		({ day: of, bookings: all }) => ({
			day: of,
			bookings: all.map(({ sponsor, by_the_rules, would_have }: Answer) => ({ sponsor, by_the_rules, would_have })),
		}),
	);
	const of = (name: string) => bookings.find((one: Answer) => one.sponsor === name);
	const [acme, mill, rye] = [of("Acme Tools"), of("Millbrook Flour"), of("Rye & Sons")];
	sure(acme.would_have === "50%" && Number.parseFloat(mill.would_have) < Number.parseFloat(mill.by_the_rules) / 2, "Millbrook Flour loses most of its part");
	sure(rye.would_have === rye.by_the_rules, "Rye & Sons keeps its part");
	turns.push({
		key: "what-if",
		when,
		you: "What if I had sold Acme half of it instead of a quarter?",
		calls: tried.calls,
		says: `Take ${named(day)}: Acme Tools would have had ${acme.would_have} instead of ${acme.by_the_rules}. Millbrook Flour, who splits what others leave, would have been left with ${mill.would_have} instead of ${mill.by_the_rules}. Rye & Sons would keep their ${rye.would_have}. That is how a day that is over would have gone, not a forecast.`,
	});

	const renewed = asker(desk);
	const draft = await renewed.call("renew", { order_id: order }, ({ result, order: made, flights }) => ({
		result,
		order: {
			id: made.id,
			status: made.fields.status,
			starts: made.fields.starts,
			ends: made.fields.ends,
			amount: made.fields.amount,
			currency: made.fields.currency,
		},
		flights: flights.map((one: Answer) => ({ sponsor: one.sponsor, placement: one.placement, state: one.state, voice: one.fields.voice })),
	}));
	const { status, starts, ends, amount, currency } = draft.order.fields;
	sure(status === "draft" && draft.flights.length === 1 && draft.flights[0].state === "Order draft", "a renewal is a draft");
	sure(starts === dayIn(desk.now, "UTC"), "the next week starts today");
	turns.push({
		key: "renew",
		when,
		you: "Acme wants another week. Same deal.",
		calls: renewed.calls,
		says: `I made it as a draft: ${named(starts)} to ${named(ends)}, ${draft.flights[0].fields.voice}% of the views, ${priceIn(toUnits(amount, currency) as number, currency)}, with the same ad. No reader sees it until the order is authorized.`,
	});

	const looked = asker(desk);
	const change = { kind: "orders", id: draft.order.id, fields: { status: "authorized" } };
	const { would_change: would } = await looked.call("save", { ...change, dry_run: true }, ({ result, would_change }) => ({ result, would_change }));
	sure(/draft.*authorized/.test(would), "putting it live is a change of its status");
	turns.push({
		key: "ask-first",
		when,
		you: "Put it live.",
		calls: looked.calls,
		says: "That changes one thing: the order goes from draft to authorized. The ad starts today. Shall I?",
	});

	const done = asker(desk);
	const live = await done.call("save", change, ({ changed, flights }) => ({
		changed,
		flights: flights.map((one: Answer) => ({ sponsor: one.sponsor, state: one.state })),
	}));
	sure(live.flights[0].state === "Live", "the renewal is live");
	const { changes } = await done.call("activity", {}, ({ changes: all }) => ({ changes: all.slice(0, 1) }));
	sure(changes[0].through === "mcp" && changes[0].who === desk.actor.name, "the change is logged under the owner's name");
	turns.push({
		key: "live",
		when,
		you: "Yes.",
		calls: done.calls,
		says: "It is live. The change is in the order’s log under your name, marked “through MCP”.",
	});
	return turns;
}
