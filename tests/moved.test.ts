import assert from "node:assert/strict";
import { test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { earned } from "../src/flight/earned.ts";
import { type Asked, changeMany, readChange } from "../src/flight/many.ts";
import { save, setPaused } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

/** An order with a price and a flight, and the newest line of a record's log. */
async function booked(values: Record<string, unknown> = {}) {
	const { db, sqlite } = await setUp();
	const sponsor = await add(db, "sponsors", { name: "Acme" });
	const creative = await add(db, "creatives", { sponsor_id: sponsor, title: "Boots", url: "https://acme.example" });
	const days = { starts: "2027-01-01", ends: "2027-03-31" };
	const order = await add(db, "orders", {
		sponsor_id: sponsor,
		name: "Spring",
		kind: "paid",
		status: "authorized",
		amount: "900",
		currency: "USD",
		...days,
		...values,
	});
	const flight = await add(db, "flights", { order_id: order, creative_id: creative, placement_id: 1, tier: "paid", voice: "50", ...days });
	const moved = (record: string, id: number) =>
		JSON.parse(String(sqlite.prepare("SELECT moved FROM changes WHERE record = ? AND record_id = ? ORDER BY id DESC LIMIT 1").get(record, id)?.moved || "{}"));
	return { db, sqlite, order, flight, moved };
}

test("every way to change what the audit and the earnings read keeps it as data", async () => {
	const { db, order, flight, moved } = await booked();
	const seen = async () => (await everything(db)).version;

	await setPaused(db, order, true, ACTOR, NOW);
	assert.deepEqual(moved("order", order), { status: ["authorized", "paused"] });
	await setPaused(db, order, false, ACTOR, NOW);
	assert.deepEqual(moved("order", order), { status: ["paused", "authorized"] });

	await save(db, "flights", flight, { voice: "25" }, ACTOR, NOW);
	assert.deepEqual(moved("flight", flight), { voice: [50, 25] });
	await changeMany(db, "flights", [flight], readChange("flights", { do: "off" }) as Asked, ACTOR, NOW, await seen());
	assert.deepEqual(moved("flight", flight), { enabled: [1, 0] });

	// What nobody works anything out from isn't kept twice, and least of all what is about people.
	await save(db, "orders", order, { name: "Summer", notes: "Call Jo" }, ACTOR, NOW);
	assert.deepEqual(moved("order", order), {});

	const paid = await booked({ status: "draft", prepaid: true });
	await recordPayment(paid.db, paid.order, { amount: "900", day: "2027-01-01" }, ACTOR, NOW);
	assert.deepEqual(paid.moved("order", paid.order), { status: ["draft", "authorized"] });
});

test("what an order earned doesn't depend on the words of the log", async () => {
	const { db, sqlite, order } = await booked();
	const at = (day: string) => Date.parse(`${day}T12:00:00Z`) / 1000;
	await recordPayment(db, order, { amount: "900", day: "2027-01-09" }, ACTOR, NOW);
	await save(db, "orders", order, { status: "cancelled" }, ACTOR, at("2027-02-11"));
	const now = async () => (await earned(db, { sponsor: 0, to: "2027-02-20" }, at("2027-02-20"))).months.map((one) => [one.month, one.own + one.changed]);
	const before = await now();
	assert.deepEqual(before[0], ["2027-02", 10000], "ten days of $10");
	sqlite.exec("UPDATE changes SET what = 'Said another way' WHERE moved <> ''");
	assert.deepEqual(await now(), before);
});
