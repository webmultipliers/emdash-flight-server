import assert from "node:assert/strict";
import { test } from "node:test";

import { renew } from "../src/flight/billing.ts";
import { deals } from "../src/flight/deals.ts";
import type { Values } from "../src/flight/store.ts";
import { summarize, summary } from "../src/flight/summary.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";

async function desk() {
	const records = await setUp();
	const { db, order } = records;
	const stands = async (values: Values, today = "2027-01-10") => {
		await add(db, "orders", values, order);
		const one = deals(await everything(db), always(today)).find((each) => each.order?.id === order);
		return one && [one.stage, one.open, one.waits];
	};
	return { ...records, stands };
}

test("a deal's stage follows its order", async () => {
	const { stands, db, flight } = await desk();
	const runs = { status: "authorized", starts: "2027-01-01", ends: "2027-01-31" };
	assert.deepEqual(await stands(runs), ["Running", true, ""]);
	assert.deepEqual(await stands(runs, "2026-12-20"), ["Booked", true, ""]);
	assert.match(String(await stands(runs, "2027-01-17")), /^Running,true,It ends on Jan 31, 2027/);
	assert.match(String(await stands(runs, "2027-02-05")), /^Ended,true,It ended on Jan 31, 2027/);
	assert.deepEqual(await stands(runs, "2027-03-10"), ["Ended", false, ""], "a month later it is over");
	assert.match(String(await stands({ ...runs, status: "paused" })), /^Running,true,It is paused/);
	assert.match(String(await stands({ ...runs, status: "draft", held_until: "2027-01-12" })), /^Held,true,Authorize it.*Jan 12, 2027/);
	assert.match(String(await stands({ ...runs, status: "draft", held_until: "2027-01-05" })), /^Held,true,Its hold ended/);
	assert.deepEqual(await stands({ ...runs, status: "draft", held_until: "2026-12-01" }), ["Lost", false, ""]);
	assert.deepEqual(await stands({ ...runs, status: "cancelled" }), ["Lost", false, ""]);
	assert.equal(await stands({ ...runs, kind: "house" }), undefined, "the site's own ads are no deal");
	await add(db, "flights", { enabled: false }, flight);
	assert.match(String(await stands({ ...runs, kind: "paid" })), /no flight that is on/);
});

test("a renewed deal is over once it ends, and one that was only made up for isn't renewed", async () => {
	const { stands, db, order } = await desk();
	await renew(db, order, { starts: "2027-02-01", free: true }, ACTOR, NOW);
	assert.match(String(await stands({}, "2027-02-05")), /^Ended,true/);
	await renew(db, order, { starts: "2027-03-01" }, ACTOR, NOW);
	assert.deepEqual(await stands({}, "2027-02-05"), ["Renewed", false, ""]);
	assert.deepEqual(await stands({}, "2027-01-20"), ["Running", true, ""], "nothing to ask when it is renewed already");
});

test("the weekly summary holds only what waits, and isn't sent when nothing does", async () => {
	const { db, sqlite, order, creative } = await desk();
	const say = async (today = "2027-01-10") => summary(await everything(db), always(today), NOW);
	assert.equal(await say(), null);
	await add(db, "orders", { due: "2027-02-20" }, order);
	assert.equal(await say(), null, "due in six weeks");
	await add(db, "orders", { due: "2027-01-05" }, order);
	await add(db, "creatives", { url: "" }, creative);
	const said = await say();
	assert.match(said?.subject ?? "", /2 things/);
	assert.match(
		said?.text ?? "",
		/Ads that should run and don’t\n- Northwind, flight #1: .+\n\nTo be paid\n- Northwind, order #1: 1250\.50 USD, overdue, due 2027-01-05/,
	);

	const waiting = () => (sqlite.prepare("SELECT COUNT(*) AS many FROM alerts").get() as { many: number }).many;
	const at = (time: string) => summarize(db, Date.parse(time) / 1000);
	await at("2027-01-10T13:00:00Z");
	await at("2027-01-11T12:00:00Z");
	assert.equal(waiting(), 0, "Sunday, and Monday at 7");
	await at("2027-01-11T13:00:00Z");
	await at("2027-01-11T13:00:30Z");
	assert.equal(waiting(), 1, "Monday at 8 in New York, once");
	await at("2027-01-18T13:00:00Z");
	assert.equal(waiting(), 2, "and the week after");
});
