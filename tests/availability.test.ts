/** Which days are sold, and what is said when two bookings are in each other's way. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { clashes, FOREVER, type Held, openings, type Spot, taken, held, type Shares, stock } from "../src/flight/availability.ts";
import { rates } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import type { Flight, Order } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { everything, add, NOW, setUp, r2 } from "./helpers.ts";

const spot = (more: Partial<Spot> = {}): Spot => ({ sponsor: 0, placement: 1, tier: "paid", voice: 0, pages: [], except: [], devices: [], ...more });
let made = 0;
const booking = (sponsor: number, starts: string, ends: string, more: Partial<Held> = {}): Held => ({
	until: "",
	...spot({ sponsor }),
	flight: ++made,
	starts,
	ends,
	...more,
});
const days = (spans: { starts: string; ends: string }[]) => spans.map(({ starts, ends }) => `${starts} ${ends}`);
const month = (sponsor: number, more: Partial<Held> = {}) => booking(sponsor, "2027-01-01", "2027-01-31", more);

test("any number of sponsors split the same days", () => {
	const all = [1, 2, 3, 4].map((sponsor) => month(sponsor));
	assert.deepEqual(taken(spot(), all), []);
	assert.deepEqual(taken(spot({ voice: 99 }), all), []);
	assert.deepEqual(taken(spot({ voice: 100 }), all)[0].by, [1, 2, 3, 4], "all of the voice leaves them nothing");
	assert.deepEqual(taken(spot({ voice: 100, pages: ["topic:a"] }), all), [], "they still have the other pages");
	assert.equal(taken(spot({ voice: 100 }), [month(1, { pages: ["topic:a"] })]).length, 1);
});

test("a day is sold when the voices would add up to more than 100", () => {
	const all = [booking(1, "2027-01-01", "2027-01-20", { voice: 50 }), booking(2, "2027-01-11", "2027-01-31", { voice: 25 }), month(3)];
	assert.deepEqual(taken(spot({ voice: 20 }), all), []);
	assert.deepEqual(taken(spot({ voice: 25 }), all), [{ starts: "2027-01-11", ends: "2027-01-20", by: [3] }], "exactly 100 leaves nothing to split");
	assert.deepEqual(
		taken(spot({ voice: 50 }), all).map(({ starts, by }) => [starts, by]),
		[["2027-01-01", [3, 1, 2]]],
	);
	assert.deepEqual(taken(spot({ voice: 100 }), all), [{ starts: "2027-01-01", ends: "2027-01-31", by: [1, 3, 2] }]);
	assert.deepEqual(taken(spot({ sponsor: 1, voice: 60 }), all), [], "a sponsor is never in its own way");
	assert.deepEqual(taken(spot(), all), [], "a quarter is still left to split");
});

test("nothing is left to split only when others have all of the voice", () => {
	const all = [month(1, { voice: 100 }), booking(2, "2027-02-02", FOREVER, { tier: "exclusive" })];
	assert.deepEqual(days(taken(spot(), all)), ["2027-01-01 2027-01-31", `2027-02-02 ${FOREVER}`]);
	assert.deepEqual(taken(spot(), [month(1, { voice: 60 }), month(2, { voice: 40 })])[0].by, [1, 2]);
});

test("it is asked of the pages and devices each is for", () => {
	const cases: [Partial<Spot>, Partial<Spot>[], boolean][] = [
		// Split: taken when no page of its own has anything left.
		[{}, [{ pages: ["topic:a"] }], false],
		[{ pages: ["topic:a"] }, [{ pages: ["topic:a"] }], true],
		[{ pages: ["topic:a"] }, [{}], true],
		[{ pages: ["topic:a", "topic:b"] }, [{ pages: ["topic:a"] }], false],
		[{ pages: ["topic:a", "topic:b"] }, [{ pages: ["topic:a"] }, { pages: ["topic:b"] }], true],
		[{ pages: ["topic:a", "/blog/*"] }, [{ pages: ["topic:a"] }], true],
		[{ pages: ["topic:a"] }, [{ pages: ["topic:a", "/blog/*"] }], false],
		[{ pages: ["/blog/one"] }, [{ pages: ["/blog/*"] }], true],
		[{ pages: ["/blog/*"] }, [{ pages: ["/blog/one"] }], false],
		[{}, [{ except: ["topic:a"] }], false],
		[{ except: ["topic:a"] }, [{ except: ["topic:a"] }], true],
		[{ pages: ["topic:b"] }, [{ except: ["topic:a"] }], true],
		[{}, [{ devices: ["phone"] }], false],
		[{ devices: ["phone"] }, [{ devices: ["phone", "tablet"] }], true],
		[{}, [{ placement: 2 }], false],
		// Sold a voice: taken when any page of its own is short of it.
		[{ voice: 10 }, [{ pages: ["topic:a"] }], true],
		[{ voice: 10, pages: ["topic:b"] }, [{ pages: ["topic:a"] }], false],
		[{ voice: 10, except: ["topic:a"] }, [{ pages: ["topic:a"] }], false],
		[{ voice: 10 }, [{ devices: ["phone"] }], true],
		[{ voice: 10, devices: ["desktop"] }, [{ devices: ["phone"] }], false],
	];
	for (const [mine, others, expected] of cases) {
		assert.equal(
			taken(
				spot(mine),
				others.map((one, index) => month(index + 1, { voice: 100, ...one })),
			).length > 0,
			expected,
			JSON.stringify([mine, others]),
		);
	}
});

test("a package starts only where all of its days are free", () => {
	const window = { starts: "2027-01-01", ends: "2027-12-31" };
	assert.deepEqual(days(openings([], 7, window)), ["2027-01-01 2027-12-31"]);
	assert.deepEqual(days(openings([{ starts: "2027-01-10", ends: "2027-01-20" }], 7, window)), ["2027-01-01 2027-01-03", "2027-01-21 2027-12-31"]);
	assert.deepEqual(days(openings([{ starts: "2027-01-05", ends: "2027-01-20" }], 7, window)), ["2027-01-21 2027-12-31"], "too short a gap");
	assert.deepEqual(
		days(
			openings(
				[
					{ starts: "2027-03-01", ends: "2027-03-31" },
					{ starts: "2027-02-01", ends: "2027-03-10" },
				],
				28,
				window,
			),
		),
		["2027-01-01 2027-01-04", "2027-04-01 2027-12-31"],
		"in any order, and overlapping",
	);
	assert.deepEqual(openings([{ starts: "2026-12-01", ends: FOREVER }], 1, window), []);
	assert.deepEqual(days(openings([{ starts: "2027-12-31", ends: FOREVER }], 1, window)), ["2027-01-01 2027-12-30"]);
});

/** Two sponsors on one placement for some of the same days, the second with all of the voice. */
async function doubled() {
	const records = await setUp();
	const { db, placement, orderValues, flightValues } = records;
	const sponsor = await add(db, "sponsors", { name: "Fabrikam", website: "https://fabrikam.example/" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Fabrikam",
		desc: "Fine tools.",
		ctatext: "See",
		url: "https://fabrikam.example/",
	});
	const order = await add(db, "orders", { ...orderValues, sponsor_id: String(sponsor), status: "draft", starts: "2027-01-20", ends: "2027-02-10" });
	const flight = await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative), voice: 100, starts: "2027-01-20" });
	return { ...records, second: { sponsor, order, flight }, placement };
}

test("double bookings are named on the screens of both, and still run", async () => {
	const { db, flight, order, second, shows } = await doubled();
	const all = await everything(db);
	assert.deepEqual(days(clashes(flight, all, "2027-01-10")), ["2027-01-20 2027-01-31"]);
	assert.deepEqual(days(clashes(second.flight, all, "2027-01-25")), ["2027-01-25 2027-01-31"], "days gone by don't matter");
	const said = async (view: "orders" | "flights" | "overview", id?: number) =>
		JSON.stringify(screen({ view, id }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	for (const [view, id, other] of [
		["orders", order, "Fabrikam"],
		["flights", second.flight, "Northwind"],
	] as const) {
		const shown = await said(view, id);
		assert.ok(shown.includes("Sold more than there is") && shown.includes(other), view);
	}
	assert.ok((await said("overview")).includes("Sold more than there is"));
	assert.ok((await shows())?.token, "a warning stops nothing");

	const clear: [Parameters<typeof add>[1], Record<string, unknown>, Record<string, unknown>, number][] = [
		["flights", { voice: 50 }, { voice: 100 }, second.flight],
		["orders", { status: "cancelled" }, { status: "draft" }, second.order],
		["flights", { enabled: false }, { enabled: true }, second.flight],
		["flights", { devices: ["phone"] }, { devices: [] }, second.flight],
	];
	for (const [table, change, back, id] of clear) {
		await add(db, table, change as never, id);
		const now = (await said("overview")).includes("Sold more than there is");
		assert.equal(now, false, JSON.stringify(change));
		await add(db, table, back as never, id);
	}
	assert.ok((await said("overview")).includes("Sold more than there is"));
});

test("a tool says which days are taken, and a flight's record says what it is over", async () => {
	const { db, flight, placement, second } = await doubled();
	const call = async (name: string, input: object): Promise<any> =>
		JSON.parse(
			JSON.stringify(
				await run(
					name,
					{ db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via: "mcp" }, now: NOW },
					input,
				),
			),
		);
	assert.deepEqual((await call("availability", { placement_id: placement })).taken, [{ starts: "2027-01-20", ends: "2027-02-10", sponsors: ["Fabrikam"] }]);
	assert.match((await call("availability", { placement_id: 99 })).error, /no placement 99/);
	assert.deepEqual((await call("get", { kind: "flights", id: flight })).record.booked_over, [
		{ starts: "2027-01-20", ends: "2027-01-31", sponsors: ["Fabrikam"] },
	]);
	await add(db, "flights", { voice: 0 }, second.flight);
	assert.equal((await call("get", { kind: "flights", id: flight })).record.booked_over, undefined);
	assert.deepEqual((await call("availability", { placement_id: placement, voice: 100 })).taken[0].sponsors, ["Northwind", "Fabrikam"]);
});

/** An order without any lines. */
const NONE = { flights: [], mentions: [], placements: [] };
/** One with a flight that did this. */
const did = (counts: { served: number; seen: number; clicks: number }) => ({ ...NONE, flights: [{ order_id: 1, price: null, pays: "", ...counts } as Flight] });

test("an order's flat price is read as effective rates, over the days it has run", () => {
	const order = { id: 1, amount: 31000, currency: "USD", kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-01-31" } as Order;
	const counts = did({ served: 4000, seen: 2000, clicks: 10 });
	assert.deepEqual(rates(order, "2027-01-10", counts), { earned: 10000, day: 1000, on: { web: { served: 2500, seen: 5000, click: 1000 } }, mixed: false });
	assert.deepEqual(rates(order, "2027-03-01", did({ served: 0, seen: 0, clicks: 0 })), {
		earned: 31000,
		day: 1000,
		on: { web: { served: null, seen: null, click: null } },
		mixed: false,
	});
	for (const none of [{ amount: null }, { ends: "" }, { kind: "house" }, { status: "draft" }, { starts: "2027-01-11" }])
		assert.equal(rates({ ...order, ...none }, "2027-01-10", counts), null, JSON.stringify(none));
});

test("a hold ends by itself, and frees its days for everyone", async () => {
	const { db, flight, second, shows } = await doubled();
	await add(db, "orders", { held_until: "2027-01-12" }, second.order);
	const all = await everything(db);
	const others = (today: string) => held(all, today).map((one) => one.flight);
	assert.ok(others("2027-01-12").includes(second.flight), "its last day still counts");
	assert.ok(!others("2027-01-13").includes(second.flight));
	assert.equal(clashes(flight, all, "2027-01-13").length, 0, "nobody is in the way of the one that is sold");
	assert.deepEqual(days(clashes(second.flight, all, "2027-01-13")), ["2027-01-20 2027-01-31"], "authorizing it now would sell too much");
	// Only a draft's hold ends.
	await add(db, "orders", { status: "authorized" }, second.order);
	assert.ok(held(await everything(db), "2027-01-13").some((one) => one.flight === second.flight));
	assert.ok((await shows())?.token);
	await assert.rejects(add(db, "orders", { held_until: "soon" }, second.order), /hold isn’t a date/);
});

test("what is left to sell is said for today, this month and the next", async () => {
	const { db, flight, second, placement } = await doubled();
	await add(db, "flights", { voice: 40 }, flight);
	await add(db, "flights", { voice: 60 }, second.flight);
	const all = await everything(db);
	const its = stock(placement, all, "2027-01-10");
	assert.deepEqual([its.today.sold, its.today.drafts, its.today.free, its.next], [40, 0, 60, "2027-01-10"]);
	const said = (days: Shares[]) => days.map((one) => `${one.starts} ${one.ends} ${one.sold}+${one.drafts} ${one.free}`);
	assert.deepEqual(said(its.this_month), ["2027-01-10 2027-01-19 40+0 60", "2027-01-20 2027-01-31 40+60 0"]);
	assert.deepEqual(said(its.next_month), ["2027-02-01 2027-02-10 0+60 40", "2027-02-11 2027-02-28 0+0 100"]);
	assert.equal(stock(placement, all, "2027-01-25").next, "2027-02-01");

	// On different pages, neither takes from the other.
	await add(db, "sites", { pages: "topic:a A\ntopic:b B" }, 1);
	await add(db, "flights", { pages: ["topic:a"] }, flight);
	await add(db, "flights", { pages: ["topic:b"] }, second.flight);
	assert.equal(stock(placement, await everything(db), "2027-01-25").today.free, 40, "the page with the most sold");

	const shown = JSON.stringify(screen({ view: "availability" }, all, { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.ok(shown.includes("Free: 60% Jan 10 to Jan 19; nothing Jan 20 to Jan 31"), shown);
	const next = JSON.stringify(
		screen({ view: "availability", given: { from: "2027-02-01" } }, all, { changes: [], days: [], images: [] }, "https://ads.example", NOW),
	);
	assert.ok(next.includes("Free: 40% Feb 1 to Feb 10; all of it Feb 11 to Feb 28"), next);
});
