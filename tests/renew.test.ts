/** A sponsor renews before the days after theirs are offered: how long, what is kept meanwhile, and who is told. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { clashes, held, shares } from "../src/flight/availability.ts";
import { renew } from "../src/flight/billing.ts";
import { bookedIn, calendar } from "../src/flight/calendar.ts";
import { deals } from "../src/flight/deals.ts";
import { decide } from "../src/flight/decide.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond } from "../src/flight/letters.ts";
import { linkAddress, linksOf } from "../src/flight/links.ts";
import { load } from "../src/flight/load.ts";
import { renewsUntil, renewTime } from "../src/flight/orders.ts";
import { ask, bookRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage, shopOf } from "../src/flight/sponsor.ts";
import { addDays } from "../src/flight/time.ts";
import { watch } from "../src/flight/watch.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";

const DAY = 86400;
/** Some day of January 2027, in seconds. */
const on = (day: number) => NOW + (day - 10) * DAY;
const plain = (words: string) => words.replaceAll("\u00a0", " ");

/** An order from January 1 to 31 with all of a placement, and a package that wants all of it too. */
async function office(renew_days = 5) {
	const records = await setUp();
	const { db, order, flight, placement, site } = records;
	await add(db, "flights", { voice: 100 }, flight);
	await add(db, "orders", { renew_days }, order);
	await add(db, "sites", { selling: true }, site);
	await add(db, "packages", { name: "A week", placements: [String(placement)], days: 7, voice: 100 });
	const offered = async (day: number) => {
		const shop = await shopOf(db, "shop", on(day));
		assert.ok(shop);
		return { open: shop.open(shop.sold[0], [])[0]?.starts, says: plain(shop.when(shop.sold[0], [])) };
	};
	return { ...records, offered };
}

test("the time starts when an order nears its end, and is never longer than the order", () => {
	const order = { kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-01-31", renew_days: 5 };
	assert.equal(renewsUntil(order), "2027-01-22", "five days from the 17th, when its end is two weeks away");
	assert.equal(renewsUntil({ ...order, renew_days: 14 }), "2027-01-31");
	assert.equal(renewsUntil({ ...order, starts: "2027-01-25", renew_days: 14 }), "2027-01-31", "a short one is asked halfway, and has until its last day");
	assert.equal(renewsUntil({ ...order, status: "paused" }), "2027-01-22");
	for (const none of [{ renew_days: 0 }, { ends: "" }, { kind: "house" }, { status: "draft" }, { status: "cancelled" }, { status: "completed" }])
		assert.equal(renewsUntil({ ...order, ...none }), "", JSON.stringify(none));
	// What a package promises is what its order then gives.
	for (const [days, given, has] of [
		[31, 5, 5],
		[7, 7, 3],
		[2, 7, 0],
		[1, 7, 0],
		[366, 14, 14],
	]) {
		assert.equal(renewTime(days, given), has, `${days} days`);
		const ends = addDays("2027-01-01", days - 1);
		const its = { ...order, ends, renew_days: given };
		assert.equal(renewsUntil(its), has < given ? ends : addDays(ends, given - Math.min(14, Math.floor((days - 1) / 2))));
	}
});

test("the page for sponsors leaves out the days after an order while its sponsor can renew, and offers them afterwards", async () => {
	const { db, offered, order } = await office();
	for (const day of [10, 17, 22]) {
		const { open, says } = await offered(day);
		assert.equal(open, "2027-03-04", `a renewal would have February 1 to March 3, asked on the ${day}th`);
		assert.match(says, /on hold until January 22, 2027, and may come free after that/);
		assert.doesNotMatch(says, /Northwind|renew/i);
	}
	assert.equal((await offered(23)).open, "2027-02-01");
	await add(db, "orders", { renew_days: 0 }, order);
	assert.equal((await offered(10)).open, "2027-02-01", "without such days nothing is kept");
});

test("a renewal takes the place of the days that were kept, and one that is cancelled gives them back", async () => {
	const { db, order, offered, placement } = await office();
	const count = async () => held(await everything(db), "2027-01-18").map((one) => [one.starts, one.ends, one.kept ?? false]);
	assert.deepEqual(await count(), [
		["2027-01-01", "2027-01-31", false],
		["2027-02-01", "2027-03-03", true],
	]);
	const { id } = await renew(db, order, { starts: "2027-02-01" }, ACTOR, on(18));
	assert.deepEqual(await count(), [
		["2027-02-01", "2027-03-03", false],
		["2027-01-01", "2027-01-31", false],
	]);
	const all = await everything(db);
	assert.equal(all.orders.find((one) => one.id === id)?.renew_days, 5, "a renewal can be renewed the same way");
	// Read for one placement, the order that goes on from it may not be there, and still counts.
	assert.equal(held(await load(db, { now: on(18), booked: [placement] }), "2027-01-18").filter((one) => one.kept).length, 0);
	await add(db, "orders", { status: "cancelled" }, id);
	assert.equal((await count()).length, 2);
	assert.equal((await offered(18)).open, "2027-03-04");
});

test("what is kept is on hold on every screen, can't be moved, and never changes what is served", async () => {
	const { db, order, sponsor, placement } = await office();
	const all = await everything(db);
	const [now, then] = shares(placement, all, "2027-01-18", { starts: "2027-01-20", ends: "2027-02-10" });
	assert.deepEqual([now.sold, now.drafts, then.starts, then.sold, then.drafts, then.free], [100, 0, "2027-02-01", 0, 100, 0]);
	const booked = bookedIn(all, on(18));
	const [bar] = calendar(all, booked, { from: "2027-02-01", day: "2027-02-03" }, on(18)).lanes[0].bars;
	assert.deepEqual([bar.kept, bar.move, bar.held, bar.until], [true, undefined, undefined, 0]);
	assert.match(plain(bar.says), /Northwind, 100%, Feb 1 to Mar 3, 2027\. Kept for them to renew until Jan 22, 2027/);
	const drawn = plain(JSON.stringify(screen({ view: "availability" }, all, { changes: [], days: [], images: [] }, "https://ads.example", on(18))));
	assert.match(drawn, /On hold: 1/);
	assert.match(drawn, /"why":"A renewal"/);
	assert.match(
		plain(JSON.stringify(screen({ view: "orders", id: order }, all, { changes: [], days: [], images: [] }, "https://ads.example", on(18)))),
		/days after it are kept for its sponsor until Jan 22, 2027/,
	);

	const other = await add(db, "sponsors", { name: "Contoso" });
	const ad = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Hi.", ctatext: "Go", url: "https://contoso.example/" });
	const terms = { kind: "paid", status: "authorized", payment: "", starts: "2027-02-01", ends: "2027-02-28", amount: "", currency: "usd" };
	const second = await add(db, "orders", { sponsor_id: String(other), ...terms });
	const its = { creative_id: String(ad), placement_id: String(placement), tier: "paid", voice: 100, share: 1, starts: "2027-02-01", ends: "" };
	const flight = await add(db, "flights", { order_id: String(second), ...its });
	const after = await everything(db);
	assert.deepEqual(
		clashes(flight, after, "2027-01-18").map((one) => one.by),
		[[sponsor]],
		"the operator is warned",
	);
	assert.deepEqual(clashes(flight, after, "2027-01-23"), [], "until the time is over");
	const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", on(33));
	assert.equal((answer?.placements[0] as { fields?: { sponsored: string } }).fields?.sponsored, "Contoso");
});

test("the operator hears when the time starts and when it is over, and nothing once they renewed", async () => {
	const { db, sqlite, order, placement } = await office();
	const told = async (day: number) => {
		sqlite.prepare("DELETE FROM alerts").run();
		sqlite
			.prepare("INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, 5, 5) ON CONFLICT DO NOTHING")
			.run(placement, new Date(on(day) * 1000).toISOString().slice(0, 10));
		await watch(db, on(day));
		return (sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[]).map((one) => `${one.subject}: ${one.text}`);
	};
	assert.deepEqual(await told(16), []);
	const [starts, ...more] = await told(17);
	assert.match(starts, /order ends on 2027-01-31: .*Ask them now: the days after it are kept for them until 2027-01-22/);
	assert.equal(more.length, 0);
	assert.deepEqual(await told(22), []);
	const [over, ...rest] = await told(23);
	assert.match(over, /^Northwind’s time to renew first is over: .*Others can have those days now/);
	assert.equal(rest.length, 0);
	assert.deepEqual(await told(24), [], "once");

	const other = await office();
	await renew(other.db, other.order, { starts: "2027-02-01" }, ACTOR, on(18));
	await watch(other.db, on(23));
	assert.equal((other.sqlite.prepare("SELECT COUNT(*) AS n FROM alerts WHERE subject LIKE '%renew%'").get() as { n: number }).n, 0);

	const deal = async (day: string) => plain(deals(await everything(db), always(day)).find((one) => one.order?.id === order)?.waits ?? "");
	assert.match(await deal("2027-01-18"), /kept for them until Jan 22, 2027/);
	assert.doesNotMatch(await deal("2027-01-23"), /kept/);
});

test("the sponsor is asked once, by email and on their page, and not after the time is over", async () => {
	const { db, sqlite, site, sponsor, order } = await office();
	await rememberServer(db, "https://ads.example");
	await add(db, "sponsors", { contact: "mai@northwind.example Mai" }, sponsor);
	await add(db, "sites", { letters: "check", reply_to: "desk@shop.example" }, site);
	await correspond(db, NOW);
	const letters = () =>
		sqlite.prepare("SELECT subject, text FROM letters WHERE kind = 'renew' AND status <> 'skipped'").all() as { subject: string; text: string }[];
	await correspond(db, on(16));
	assert.deepEqual(letters(), []);
	await correspond(db, on(17));
	await correspond(db, on(18));
	const [letter, ...more] = letters();
	assert.equal(more.length, 0);
	assert.equal(letter.subject, "Keep your place on Shop?");
	assert.match(letter.text, /runs until January 31, 2027[\s\S]*aren’t offered to anyone else until January 22, 2027/);

	const { order: key } = await linksOf(db, order);
	assert.ok(key);
	const page = async (day: number) => {
		const request = new Request(linkAddress("https://ads.example", "order", key));
		return plain((await (await orderPage(request, db, "order", key, async () => false, on(day))).text()) as string);
	};
	assert.match(await page(18), /aren’t offered to anyone else until January 22, 2027\./);
	for (const day of [16, 23]) assert.doesNotMatch(await page(day), /anyone else until/);
	await correspond(db, on(23));
	assert.deepEqual(letters(), [], "one that nobody sent in time goes");
});

test("a package’s days go along to the order that is booked from it, and are in what was agreed", async () => {
	const { db, sqlite } = await office(0);
	await add(db, "packages", { renew_days: 7 }, 1);
	const { sites, packages } = await everything(db);
	const ad = { desc: "Hello there", ctatext: "Go", url: "https://contoso.example/" };
	const answers = { package: "1", page: "", agree: "", starts: "2027-02-01", sponsored: "Contoso", website: "", email: "kim@contoso.example", note: "", ...ad };
	await ask(db, sites[0], packages[0], answers, "", "one", "https://ads.example", NOW);
	// What was agreed stays, whatever becomes of the package.
	await add(db, "packages", { renew_days: 0 }, 1);
	const { agreed } = sqlite.prepare("SELECT agreed FROM sponsor_requests").get() as { agreed: string };
	assert.equal(JSON.parse(agreed).renew_days, 3, "a week’s package is halfway three days before its end");
	await bookRequest(db, 1, null, "", ACTOR, NOW);
	assert.equal((await everything(db)).orders[0].renew_days, 7);
	await assert.rejects(add(db, "packages", { renew_days: 15 }, 1), /The days to renew first must be a whole number from 0 to 14/);
});

test("a sponsor books the same again on their page, once, as a draft, and only while nobody else has those days", async () => {
	const { db, sqlite, order, orderValues, sponsor, creative, placement, flightValues } = await office();
	const { order: key } = await linksOf(db, order);
	const page = (day: number, body?: Record<string, string>) =>
		orderPage(
			new Request(`https://ads.example/order/${key}`, {
				...(body && {
					method: "POST",
					headers: { Origin: "https://ads.example", "Content-Type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams(body).toString(),
				}),
			}),
			db,
			"order",
			String(key),
			async () => false,
			on(day),
		);
	const seenOn = async (day: number) => /name="seen" value="([^"]*)"/.exec(await (await page(day)).text())?.[1].replaceAll("&#44;", ",");
	assert.equal(await seenOn(10), undefined, "its end isn't near");
	const seen = (await seenOn(18)) as string;
	assert.match(seen, /^2027-02-01 2027-03-03 /);
	assert.match(await (await page(18)).text(), /The same again: February 1, 2027 to March 3, 2027. Price: \$1,250.50/);
	assert.equal((await page(18, { do: "again", seen: "2027-02-01 2027-03-03 $1.00" })).status, 409, "another price than they read");

	// Once the time to renew first is over, someone else can have the days.
	const other = await add(db, "sponsors", { name: "Contoso" });
	const theirs = await add(db, "orders", { ...orderValues, sponsor_id: String(other), starts: "2027-02-10", ends: "2027-02-12" });
	const ad = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Bread.", ctatext: "Buy", url: "https://contoso.example/" });
	const booked = { ...flightValues, order_id: String(theirs), creative_id: String(ad), placement_id: String(placement), voice: 50, starts: "2027-02-10" };
	const taking = await add(db, "flights", booked);
	assert.equal(await seenOn(25), undefined);
	assert.equal((await page(25, { do: "again", seen })).status, 409);
	await add(db, "flights", { enabled: false }, taking);
	assert.equal(await seenOn(25), seen);

	const made = await page(25, { do: "again", seen });
	const all = await everything(db);
	const next = all.orders.find((one) => one.follows === order)!;
	assert.deepEqual([made.status, made.headers.get("Location")], [303, `/order/${(await linksOf(db, next.id)).order}`]);
	assert.deepEqual([next.status, next.starts, next.ends, next.amount, next.sponsor_id], ["draft", "2027-02-01", "2027-03-03", 125050, sponsor]);
	assert.equal(all.flights.find((one) => one.order_id === next.id)?.creative_id, creative);
	assert.equal((await page(25, { do: "again", seen })).headers.get("Location"), made.headers.get("Location"));
	assert.equal(await seenOn(25), undefined);
	const alerts = sqlite.prepare("SELECT subject FROM alerts").all() as { subject: string }[];
	assert.deepEqual(
		alerts.map((one) => one.subject),
		[`A sponsor wants to go on (order #${order})`],
	);
	assert.equal((await everything(db)).orders.filter((one) => one.follows === order).length, 1);
});
