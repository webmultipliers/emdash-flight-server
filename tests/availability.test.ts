/** Which days are sold, and what is said when two bookings are in each other's way. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { clashes, FOREVER, type Held, openings, type Spot, taken } from "../src/flight/availability.ts";
import { rates } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { load, type Order } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { add, NOW, setUp } from "./helpers.ts";

const spot = (more: Partial<Spot> = {}): Spot => ({ sponsor: 0, placement: 1, tier: "paid", voice: 0, pages: [], except: [], devices: [], ...more });
let made = 0;
const booking = (sponsor: number, starts: string, ends: string, more: Partial<Held> = {}): Held => ({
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
	const all = await load(db);
	assert.deepEqual(days(clashes(flight, all, "2027-01-10")), ["2027-01-20 2027-01-31"]);
	assert.deepEqual(days(clashes(second.flight, all, "2027-01-25")), ["2027-01-25 2027-01-31"], "days gone by don't matter");
	const said = async (view: "orders" | "flights" | "overview", id?: number) =>
		JSON.stringify(screen({ view, id }, await load(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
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
			JSON.stringify(await run(name, { db, library: db, server: "https://ads.example", actor: { name: "claude@example.com", via: "mcp" }, now: NOW }, input)),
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

test("an order's flat price is read as effective rates, over the days it has run", () => {
	const order = { amount: 31000, currency: "USD", kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-01-31" } as Order;
	const counts = { served: 4000, seen: 2000, clicks: 10 };
	assert.deepEqual(rates(order, counts, "2027-01-10"), { earned: 10000, day: 1000, served: 2500, seen: 5000, click: 1000 });
	assert.deepEqual(rates(order, { served: 0, seen: 0, clicks: 0 }, "2027-03-01"), { earned: 31000, day: 1000, served: null, seen: null, click: null });
	for (const none of [{ amount: null }, { ends: "" }, { kind: "house" }, { status: "draft" }, { starts: "2027-01-11" }])
		assert.equal(rates({ ...order, ...none }, counts, "2027-01-10"), null, JSON.stringify(none));
});
