/** One change to several records, their tags, and fields of the operator's own. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { addLabel, dropLabel, everyLabel, factsOf, readFacts, readLabels, setFact } from "../src/flight/labels.ts";
import { firstOf, load } from "../src/flight/load.ts";
import { type Asked, type Changeable, changeMany, closedTo, MOST, plan, readChange, wantMany, warned } from "../src/flight/many.ts";
import { history, save, setPaused, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const asks = (table: Changeable, given: Record<string, unknown>): Asked => {
	const asked = readChange(table, given);
	assert.ok(typeof asked !== "string", String(asked));
	return asked;
};
const look = async (db: D1Database, table: Changeable, ids: number[], given: object) => {
	const all = await load(db, await wantMany(db, table, ids, NOW));
	return warned(plan(all, table, ids, asks(table, given as Record<string, unknown>), NOW, await closedTo(db, undefined, all)), all, NOW);
};
const latest = async (db: D1Database) => (await db.prepare("SELECT MAX(id) AS id FROM changes").first<{ id: number }>())?.id ?? 0;
const change = async (db: D1Database, table: Changeable, ids: number[], given: object, seen?: number, sites?: number[]) =>
	changeMany(db, table, ids, asks(table, given as Record<string, unknown>), { ...ACTOR, sites }, NOW, seen ?? (await latest(db)));

test("fifty flights move by a week in one go, each shown first and with one line in its log", async () => {
	const { db, orderValues, flightValues, flight, placement } = await setUp();
	const ids: number[] = [];
	for (let one = 0; one < 50; one++) {
		const order = await add(db, "orders", { ...orderValues, starts: "2027-02-01", ends: "2027-02-14" });
		ids.push(await add(db, "flights", { ...flightValues, order_id: String(order), share: 1, starts: "2027-02-01", ends: one % 2 ? "2027-02-14" : "" }));
	}
	const planned = await look(db, "flights", ids, { do: "move", days: 7 });
	assert.deepEqual(new Set(planned.map((one) => `${one.was} | ${one.will} | ${one.why ?? ""}`)), new Set(["Feb 1 to Feb 14, 2027 | Feb 8 to Feb 21, 2027 | "]));
	assert.equal((await everything(db)).orders[0].starts, "2027-02-01", "looking changes nothing");
	let trips = 0;
	const counting = {
		prepare: (text: string) => {
			trips++;
			return db.prepare(text);
		},
		batch: db.batch,
	} as unknown as D1Database;
	assert.deepEqual(await change(counting, "flights", ids, { do: "move", days: 7 }, await latest(db)), { done: ids, left: [] });
	assert.ok(trips < 45, `${trips} statements, and the free plan has 50`);
	const all = await everything(db);
	for (const id of ids) {
		const moved = all.flights.find((one) => one.id === id);
		const order = all.orders.find((one) => one.id === moved?.order_id);
		assert.deepEqual([order?.starts, order?.ends], ["2027-02-08", "2027-02-21"]);
		const log = await history(db, "flights", id);
		assert.equal(log.length, 2);
		assert.match(log[0].what, /Feb 8|2027-02-08/);
	}
	const other = all.flights.find((one) => one.id === flight);
	assert.deepEqual([other?.starts, other?.placement_id], ["2027-01-01", placement]);
});

test("a flight stays where its order can't go along", async () => {
	const { db, order, flight, flightValues } = await setUp();
	const second = await add(db, "flights", { ...flightValues, starts: "2027-01-05", ends: "2027-01-12" });
	const [one] = await look(db, "flights", [flight], { do: "move", days: 7 });
	assert.match(one.why ?? "", /other flights\. Tick those too/);
	const [inside] = await look(db, "flights", [second], { do: "move", days: 7 });
	assert.equal(inside.why, undefined);
	assert.deepEqual(
		inside.writes.map((write) => write.table),
		["flights"],
	);
	assert.match(inside.note ?? "", /stops until Jan 12/);
	const both = await look(db, "flights", [flight, second], { do: "move", days: 7 });
	assert.ok(both.every((each) => !each.why && /Its order then runs Jan 8 to Feb 7, 2027/.test(each.note ?? "")));
	assert.deepEqual((await change(db, "flights", [flight, second], { do: "move", days: 7 })).done, [flight, second]);
	const all = await everything(db);
	assert.deepEqual([all.orders[0].starts, all.orders[0].ends], ["2027-01-08", "2027-02-07"]);
	assert.equal((await history(db, "orders", order)).length, 2, "the order has one line too");
});

test("what someone else changed meanwhile is left as they left it, with what goes along with it", async () => {
	const { db, orderValues, flightValues, order, flight } = await setUp();
	const other = await add(db, "orders", { ...orderValues, name: "Other" });
	const its = await add(db, "flights", { ...flightValues, order_id: String(other) });
	const seen = await latest(db);
	await setPaused(db, order, true, ACTOR, NOW);
	const did = await change(db, "flights", [flight, its], { do: "move", days: 7 }, seen);
	assert.deepEqual(did, { done: [its], left: [{ id: flight, why: "Someone changed it meanwhile." }] });
	const all = await everything(db);
	assert.equal(all.flights.find((one) => one.id === flight)?.starts, "2027-01-01", "half of it would be worse than none");
	assert.deepEqual(
		all.orders.map((one) => [one.status, one.starts]),
		[
			["authorized", "2027-01-08"],
			["paused", "2027-01-01"],
		],
	);
	const again = await change(db, "orders", [other], { do: "move", days: 7 }, seen);
	assert.equal(again.left[0].why, "Someone changed it meanwhile.");
});

test("orders move with their flights, end, pause, resume and are put away", async () => {
	const { db, order, orderValues, flightValues, flight } = await setUp();
	const over = await add(db, "orders", { ...orderValues, starts: "2026-11-01", ends: "2026-11-30" });
	const moved = await look(db, "orders", [order, over], { do: "move", days: -3 });
	assert.deepEqual(
		moved.map((one) => [one.will, one.why]),
		[
			["Dec 29, 2026 to Jan 28, 2027", undefined],
			["Nov 1 to Nov 30, 2026", "It is over."],
		],
	);
	await change(db, "orders", [order, over], { do: "move", days: -3 });
	let all = await everything(db);
	assert.deepEqual([all.flights[0].starts, all.flights[0].ends], ["2026-12-29", ""]);
	await save(db, "flights", flight, { ...flightValues, starts: "2026-12-29", ends: "2027-01-28" }, ACTOR, NOW);
	await change(db, "orders", [order], { do: "until", ends: "2027-02-10" });
	all = await everything(db);
	assert.deepEqual([all.orders[1].ends, all.flights[0].ends], ["2027-02-10", "2027-02-10"], "one that ended with its order still does");
	assert.deepEqual(await change(db, "orders", [order, over], { do: "pause" }), { done: [order, over], left: [] });
	assert.deepEqual((await change(db, "orders", [order], { do: "pause" })).left[0].why, "Only one that is authorized can be paused.");
	assert.deepEqual((await change(db, "orders", [order, over], { do: "resume" })).done, [order, over]);
	assert.deepEqual(
		(await history(db, "orders", order)).slice(0, 2).map((one) => one.what),
		["Resumed", "Paused"],
	);
	const away = await change(db, "orders", [order, over], { do: "archive" });
	assert.deepEqual([away.done, away.left[0].id], [[over], order]);
	assert.equal((await look(db, "orders", [over], { do: "pause" }))[0].why, "It is archived. Bring it back first.");
	assert.equal((await look(db, "orders", [999], { do: "pause" }))[0].why, "It is gone.");
	await change(db, "flights", [flight], { do: "off" });
	assert.equal((await everything(db)).flights[0].enabled, 0);
});

test("a flight with a price of its own has its order's months worked out again", async () => {
	const { db, order, orderValues, flight, flightValues } = await setUp();
	await save(db, "flights", flight, { ...flightValues, price: "1250.50" }, ACTOR, NOW);
	await save(db, "orders", order, { ...orderValues, ends: "2027-03-31" }, ACTOR, NOW);
	await change(db, "flights", [flight], { do: "until", ends: "2027-02-28" });
	assert.equal((await history(db, "orders", order))[0].what, `Line prices changed with flight #${flight}`);
});

test("tags and own fields go on several at once, and lists find them", async () => {
	const { db, sponsor, order, creative, orderValues, flight } = await setUp();
	const other = await add(db, "orders", { ...orderValues, labels: "Spring, q2", facts: "Rep: Kim" } as Values);
	assert.deepEqual((await change(db, "orders", [order, other], { do: "tag", label: "spring" })).left, [{ id: other, why: "It has that tag already." }]);
	await change(db, "sponsors", [sponsor], { do: "fact", name: "Account manager", value: "Ada" });
	await change(db, "creatives", [creative], { do: "tag", label: "video" });
	await change(db, "orders", [order, other], { do: "fact", name: "rep", value: "Ada" });
	const all = await everything(db);
	assert.deepEqual(
		all.orders.map((one) => [one.labels, one.facts]),
		[
			["Spring,q2", "Rep: Ada"],
			["spring", "rep: Ada"],
		],
	);
	assert.equal(all.sponsors[0].facts, "Account manager: Ada");
	const found = (table: "orders" | "flights" | "creatives", tag: string, search = "") => firstOf(db, { now: NOW, list: { table, tag, search } }, MOST);
	assert.deepEqual(await found("orders", "SPRING"), [other, order]);
	assert.deepEqual(await found("orders", "q2"), [other]);
	assert.deepEqual(await found("orders", "spr"), [], "a part of a tag is another tag");
	assert.deepEqual(await found("flights", "spring"), [flight], "a flight has its order's");
	assert.deepEqual(await found("creatives", "", "video"), [creative]);
	assert.deepEqual((await load(db, { now: NOW, list: { table: "orders" } })).part?.tags, ["q2", "Spring"]);
	await change(db, "orders", [other], { do: "untag", label: "Q2" });
	assert.equal((await everything(db)).orders[0].labels, "Spring");
	const full = Array.from({ length: 20 }, (_, at) => `tag ${at}`).join();
	await add(db, "orders", { ...orderValues, labels: full } as Values, other);
	const did = await change(db, "orders", [order, other], { do: "tag", label: "one more" });
	assert.deepEqual([did.done, did.left], [[order], [{ id: other, why: "A record can have 20 tags." }]]);
	assert.equal((await everything(db)).orders.find((one) => one.id === other)?.labels, full);
});

test("someone with some sites changes nothing that another site uses", async () => {
	const { db, site, order, flight, sponsor, flightValues } = await setUp();
	const second = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	const there = await add(db, "placements", { site_id: String(second), name: "Top", key: "top", selector: "" });
	assert.deepEqual((await change(db, "orders", [order], { do: "tag", label: "a" }, undefined, [site])).done, [order]);
	assert.equal((await change(db, "orders", [order], { do: "tag", label: "b" }, undefined, [second])).left[0].why, "It is gone.");
	await add(db, "flights", { ...flightValues, placement_id: String(there) });
	for (const table of ["orders", "sponsors"] as const)
		assert.match(
			(await change(db, table, [table === "orders" ? order : sponsor], { do: "tag", label: "c" }, undefined, [site])).left[0].why,
			/site you don’t work on/,
		);
	assert.match((await change(db, "flights", [flight], { do: "move", days: 7 }, undefined, [site])).left[0].why, /site you don’t work on/);
});

test("what is missing is said, and never done", async () => {
	const { db, order } = await setUp();
	for (const [table, given, says] of [
		["orders", { do: "delete" }, /Choose what/],
		["sponsors", { do: "move", days: 3 }, /Choose what/],
		["orders", { do: "move", days: 0 }, /how many days/],
		["orders", { do: "move", days: 1.5 }, /how many days/],
		["orders", { do: "until", ends: "soon" }, /last day/],
		["orders", { do: "tag", label: "a, b" }, /one tag/],
		["orders", { do: "fact", name: "a:b" }, /colon/],
		["orders", { do: "fact", name: "" }, /./],
	] as [Changeable, Record<string, unknown>, RegExp][])
		assert.match(String(readChange(table, given)), says, JSON.stringify(given));
	assert.match((await look(db, "orders", [order], { do: "until", ends: "2026-12-01" }))[0].why ?? "", /before its first day/);
	await assert.rejects(
		change(
			db,
			"orders",
			Array.from({ length: MOST + 1 }, (_, at) => at + 1),
			{ do: "pause" },
		),
		/100 records at a time/,
	);
});

test("tags and fields are read as they are typed", () => {
	assert.deepEqual(readLabels(" Spring , q2,, spring\nbig  deal"), { labels: "Spring,q2,big deal" });
	assert.match(String(readLabels("x".repeat(41))), /40/);
	assert.deepEqual(readLabels(addLabel("a,b", "B")), { labels: "a,b" });
	assert.equal(dropLabel("a,B", "b"), "a");
	assert.deepEqual(everyLabel(["b,a", "A,c"]), ["a", "b", "c"]);
	assert.deepEqual(factsOf("Rep: Ada: Lovelace"), [["Rep", "Ada: Lovelace"]]);
	assert.equal(typeof readFacts("no colon"), "string");
	assert.deepEqual(readFacts(setFact("Rep: Ada\nTerms: 30", "rep", "")), { facts: "Terms: 30" });
});

test("a move of an order says that its posts stay on their days", async () => {
	const { db, order, site } = await setUp();
	const note = async (given: object = { do: "move", days: 3 }) => (await look(db, "orders", [order], given))[0].note ?? "";
	const post = async (day: string) => add(db, "mentions", { order_id: String(order), kind: "post", site_id: String(site), name: "A post", day });
	assert.doesNotMatch(await note(), /stay/);
	await post("2027-01-20");
	assert.match(await note(), /Its post or episode stays on its day\./);
	await post("2027-01-21");
	assert.match(await note(), /Its posts and episodes stay on their days\./);
	assert.doesNotMatch(await note({ do: "until", ends: "2027-02-10" }), /stay/);
});

test("flights that take their order along move together, or stay together", async () => {
	const { db, sqlite, orderValues, flightValues, order, flight } = await setUp();
	const second = await add(db, "flights", { ...flightValues, share: 2 });
	const other = await add(db, "orders", { ...orderValues, name: "Other" });
	const alone = await add(db, "flights", { ...flightValues, order_id: String(other) });
	const seen = await latest(db);
	await add(db, "flights", { share: 3 }, second);
	const did = await change(db, "flights", [flight, second, alone], { do: "move", days: 7 }, seen);
	assert.deepEqual([did.done, did.left.map((one) => one.id)], [[alone], [flight, second]], "one of them was changed meanwhile");
	const starts = () => sqlite.prepare("SELECT starts FROM orders WHERE id = ?").get(order)?.starts;
	assert.equal(starts(), "2027-01-01");
	assert.deepEqual((await change(db, "flights", [flight, second], { do: "move", days: 7 })).done, [flight, second]);
	assert.equal(starts(), "2027-01-08");
});

test("a new last day before a flight's first is refused for that one, and changes the others", async () => {
	const { db, sqlite, order, flight, flightValues } = await setUp();
	await add(db, "flights", { starts: "2027-01-01", ends: "2027-01-31" }, flight);
	const late = await add(db, "flights", { ...flightValues, starts: "2027-01-20", ends: "2027-01-31" });
	const over = await add(db, "flights", { ...flightValues, starts: "2027-01-01", ends: "2027-01-09" });
	const did = await change(db, "flights", [flight, late, over], { do: "until", ends: "2027-01-15" });
	assert.deepEqual(did, {
		done: [flight],
		left: [
			{ id: late, why: "That is before its first day." },
			{ id: over, why: "It is over." },
		],
	});
	const ends = (id: number) => sqlite.prepare("SELECT ends FROM flights WHERE id = ?").get(id)?.ends;
	assert.deepEqual([ends(flight), ends(late), ends(over)], ["2027-01-15", "2027-01-31", "2027-01-09"]);
	assert.equal(sqlite.prepare("SELECT ends FROM orders WHERE id = ?").get(order)?.ends, "2027-01-31");
});
