/** Which days are sold, and what is said when two bookings are in each other's way. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { clashes, FOREVER, type Held, meets, openings, type Spot, taken } from "../src/flight/availability.ts";
import { MIGRATIONS } from "../src/flight/schema.ts";
import { screen } from "../src/flight/screens.ts";
import { load } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { add, NOW, setUp } from "./helpers.ts";

const spot = (more: Partial<Spot> = {}): Spot => ({ sponsor: 0, placement: 1, tier: "paid", pages: [], except: [], devices: [], ...more });
let made = 0;
const booking = (sponsor: number, starts: string, ends: string, more: Partial<Held> = {}): Held => ({ ...spot({ sponsor }), flight: ++made, order: made, draft: false, starts, ends, ...more });
const days = (spans: { starts: string; ends: string }[]) => spans.map(({ starts, ends }) => `${starts} ${ends}`);

test("two flights are in each other's way only where one request could be for both", () => {
	const cases: [Partial<Spot>, Partial<Spot>, boolean][] = [
		[{}, {}, true],
		[{}, { placement: 2 }, false],
		[{}, { pages: ["topic:cooking"] }, true],
		[{ pages: ["topic:cooking"] }, { pages: ["topic:travel"] }, false],
		[{ pages: ["topic:cooking", "topic:travel"] }, { pages: ["topic:travel"] }, true],
		[{ pages: ["topic:cooking"] }, { pages: ["/recipes/"] }, true],
		[{ pages: ["/a"] }, { pages: ["/b"] }, false],
		[{ pages: ["/blog/*"] }, { pages: ["/blog/one"] }, true],
		[{ pages: ["/blog/*"] }, { pages: ["/shop/*"] }, false],
		[{ pages: ["topic:cooking"] }, { except: ["topic:cooking"] }, false],
		[{ pages: ["topic:cooking", "topic:travel"] }, { except: ["topic:cooking"] }, true],
		[{ devices: ["phone"] }, { devices: ["desktop"] }, false],
		[{ devices: ["phone"] }, {}, true],
	];
	for (const [one, other, expected] of cases) {
		assert.equal(meets(spot(one), spot(other)), expected, JSON.stringify([one, other]));
		assert.equal(meets(spot(other), spot(one)), expected, `turned around: ${JSON.stringify([one, other])}`);
	}
});

test("a day is taken once as many sponsors as there is room for have it", () => {
	const all = [booking(1, "2027-01-01", "2027-01-20"), booking(2, "2027-01-11", "2027-01-31")];
	assert.deepEqual(days(taken(spot(), all, 1)), ["2027-01-01 2027-01-31"]);
	assert.deepEqual(taken(spot(), all, 1)[0].by, [1, 2]);
	assert.deepEqual(days(taken(spot(), all, 2)), ["2027-01-11 2027-01-20"]);
	assert.deepEqual(taken(spot(), all, 3), []);
	assert.deepEqual(taken(spot(), all, 0), [], "0 is any number");
	assert.deepEqual(days(taken(spot({ sponsor: 1 }), all, 1)), ["2027-01-11 2027-01-31"], "a sponsor is never in its own way");
	assert.deepEqual(days(taken(spot(), [booking(1, "2027-01-01", "2027-01-05"), booking(1, "2027-01-03", "2027-01-09")], 2)), [], "one sponsor's two bookings take one place");
	assert.deepEqual(days(taken(spot(), [booking(1, "2027-01-01", FOREVER)], 1)), [`2027-01-01 ${FOREVER}`]);
	assert.deepEqual(days(taken(spot(), [booking(1, "2027-01-01", "2027-01-05"), booking(2, "2027-01-07", "2027-01-09")], 1)), ["2027-01-01 2027-01-05", "2027-01-07 2027-01-09"]);
});

test("sponsors on different pages leave room on each", () => {
	const all = [booking(1, "2027-01-01", "2027-01-31", { pages: ["topic:cooking"] }), booking(2, "2027-01-01", "2027-01-31", { pages: ["topic:travel"] })];
	assert.deepEqual(taken(spot(), all, 2), []);
	assert.deepEqual(taken(spot({ pages: ["topic:garden"] }), all, 1), []);
	assert.equal(taken(spot({ pages: ["topic:travel"] }), all, 1).length, 1);
});

test("an Exclusive flight needs its pages to itself, whatever the room", () => {
	const paid = [booking(1, "2027-01-01", "2027-01-31")];
	const alone = [booking(1, "2027-01-01", "2027-01-31", { tier: "exclusive" })];
	for (const room of [0, 1, 5]) {
		assert.equal(taken(spot({ tier: "exclusive" }), paid, room).length, 1, `${room}`);
		assert.equal(taken(spot(), alone, room).length, 1, `${room}`);
	}
	assert.equal(taken(spot({ pages: ["topic:a"] }), [booking(1, "2027-01-01", "2027-01-31", { tier: "exclusive", pages: ["topic:b"] })], 5).length, 0);
});

test("a package starts only where all of its days are free", () => {
	const window = { starts: "2027-01-01", ends: "2027-12-31" };
	assert.deepEqual(days(openings([], 7, window)), ["2027-01-01 2027-12-31"]);
	assert.deepEqual(days(openings([{ starts: "2027-01-10", ends: "2027-01-20" }], 7, window)), ["2027-01-01 2027-01-03", "2027-01-21 2027-12-31"]);
	assert.deepEqual(days(openings([{ starts: "2027-01-05", ends: "2027-01-20" }], 7, window)), ["2027-01-21 2027-12-31"], "too short a gap");
	assert.deepEqual(days(openings([{ starts: "2027-03-01", ends: "2027-03-31" }, { starts: "2027-02-01", ends: "2027-03-10" }], 28, window)), ["2027-01-01 2027-01-04", "2027-04-01 2027-12-31"], "in any order, and overlapping");
	assert.deepEqual(openings([{ starts: "2026-12-01", ends: FOREVER }], 1, window), []);
	assert.deepEqual(days(openings([{ starts: "2027-12-31", ends: FOREVER }], 1, window)), ["2027-01-01 2027-12-30"]);
});

/** Two sponsors, on one placement for the same days. */
async function doubled() {
	const records = await setUp();
	const { db, placement, orderValues, flightValues } = records;
	const sponsor = await add(db, "sponsors", { name: "Fabrikam", website: "https://fabrikam.example/" });
	const creative = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "Fabrikam", desc: "Fine tools.", ctatext: "See", url: "https://fabrikam.example/" });
	const order = await add(db, "orders", { ...orderValues, sponsor_id: String(sponsor), status: "draft", starts: "2027-01-20", ends: "2027-02-10" });
	const flight = await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative), starts: "2027-01-20" });
	return { ...records, second: { sponsor, order, flight }, placement };
}

test("a placement that was there before has no limit, and a new one takes one sponsor", async () => {
	const { sqlite, db, placement } = await setUp();
	assert.equal((await load(db)).placements[0].room, 1);
	const last = MIGRATIONS.flat().find((one) => one.includes("ADD COLUMN room"));
	assert.match(last ?? "", /DEFAULT 0/);
	sqlite.exec("INSERT INTO placements (site_id, name, key) VALUES (1, 'Old', 'old')");
	assert.equal((await load(db)).placements.find((one) => one.id !== placement)?.room, 0);
	for (const room of ["-1", "1.5", "many"]) await assert.rejects(add(db, "placements", { room }, placement), room);
});

test("double bookings are named on the screens of both, and still run", async () => {
	const { db, flight, order, second, placement, shows } = await doubled();
	const all = await load(db);
	assert.deepEqual(days(clashes(flight, all, "2027-01-10")), ["2027-01-20 2027-01-31"]);
	assert.deepEqual(days(clashes(second.flight, all, "2027-01-25")), ["2027-01-25 2027-01-31"], "days gone by don't matter");
	const said = async (view: "orders" | "flights" | "calendar" | "overview", id?: number) => JSON.stringify(screen({ view, id }, await load(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	for (const [view, id, other] of [["orders", order, "Fabrikam"], ["flights", second.flight, "Northwind"]] as const) {
		const shown = await said(view, id);
		assert.ok(shown.includes("Booked over another sponsor") && shown.includes(`also booked by ${other}`), view);
	}
	assert.ok((await said("overview")).includes("Booked over another sponsor"));
	assert.ok((await said("calendar")).includes("2027-01-20 to 2027-01-31"));
	assert.ok((await shows())?.token, "a warning stops nothing");

	const clear: [Parameters<typeof add>[1], Record<string, unknown>, Record<string, unknown>, number][] = [
		["placements", { room: 2 }, { room: 1 }, placement],
		["orders", { status: "cancelled" }, { status: "draft" }, second.order],
		["flights", { enabled: false }, { enabled: true }, second.flight],
		["flights", { devices: ["phone"] }, { devices: [] }, second.flight],
	];
	for (const [table, change, back, id] of clear) {
		await add(db, table, change as never, id);
		const now = (await said("overview")).includes("Booked over another sponsor");
		assert.equal(now, "devices" in change, JSON.stringify(change));
		await add(db, table, back as never, id);
	}
	assert.ok((await said("overview")).includes("Booked over another sponsor"));
});

test("the calendar says how much of each month is free", async () => {
	const { db } = await doubled();
	const blocks = screen({ view: "calendar" }, await load(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW) as unknown as { rows?: Record<string, string>[] }[];
	const [row] = blocks.find((one) => one.rows)!.rows!;
	assert.deepEqual([row.m0, row.m1, row.m2], ["Full", "18 days free", "Free"]);
	assert.ok(JSON.stringify(screen({ view: "calendar" }, { ...(await load(db)), placements: [] }, { changes: [], days: [], images: [] }, "https://ads.example", NOW)).includes("Add a placement first"));
});

test("a tool says which days are taken, and a flight's record says what it is over", async () => {
	const { db, flight, placement } = await doubled();
	// biome-ignore lint/suspicious/noExplicitAny: an answer is read as the JSON it is.
	const call = async (name: string, input: object): Promise<any> => JSON.parse(JSON.stringify(await run(name, { db, library: db, actor: { name: "claude@example.com", via: "mcp" }, now: NOW }, input)));
	assert.deepEqual((await call("availability", { placement_id: placement })).taken, [{ starts: "2027-01-10", ends: "2027-02-10", sponsors: ["Northwind", "Fabrikam"] }]);
	assert.match((await call("availability", { placement_id: 99 })).error, /no placement 99/);
	assert.deepEqual((await call("get", { kind: "flights", id: flight })).record.booked_over, [{ starts: "2027-01-20", ends: "2027-01-31", sponsors: ["Fabrikam"] }]);
	await add(db, "placements", { room: 0 }, placement);
	assert.equal((await call("get", { kind: "flights", id: flight })).record.booked_over, undefined);
	assert.deepEqual((await call("availability", { placement_id: placement, exclusive: true })).taken.length, 1);
});
