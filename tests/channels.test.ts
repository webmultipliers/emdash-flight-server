/** What a site sells by the date: its dates, the package that has some, one booking and one page with all of it. */

import "./platform.ts";

import assert from "node:assert/strict";
import { test } from "node:test";

import { bookedIn, calendar } from "../src/flight/calendar.ts";
import { type Channel, dateOpenings, datesFor, datesOf, readDates, type Spot, writeDates } from "../src/flight/channels.ts";
import { renew } from "../src/flight/billing.ts";
import { bookRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { remove } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";

const SERVER = "https://ads.example";
const TODAY = "2027-01-10";

const show: Channel = { id: 3, site_id: 1, name: "The show", kind: "episode", weekdays: "tue", dates: "2027-01-19 0\n2027-01-21 2", spots: 1, enabled: 1 };
const booked = (day: string, status = "authorized", held_until = ""): Spot => ({ id: 1, channel_id: 3, day, status, held_until });

test("a channel is out on its weekdays and on dates of its own, and each has its room", () => {
	assert.deepEqual(datesOf(show, TODAY, "2027-02-02"), [
		{ day: "2027-01-12", spots: 1 },
		{ day: "2027-01-21", spots: 2 },
		{ day: "2027-01-26", spots: 1 },
		{ day: "2027-02-02", spots: 1 },
	]);
	assert.equal(readDates("2027-03-01 2\nsoon"), "soon");
	assert.equal(readDates("2027-02-30"), "2027-02-30");
	assert.equal(writeDates(readDates("2027-03-08, 2027-03-01  2") as Map<string, number | null>), "2027-03-01 2\n2027-03-08");
});

test("a package gets the next free dates from its first day on, and can't start where there are too few", () => {
	const pack = { channels: "3:2", days: 14 };
	const dated = { channels: [show], spots: [booked("2027-01-12"), booked("2027-01-21")] };
	const days = (starts: string, spots = dated.spots) => datesFor(pack, starts, { channels: [show], spots }, TODAY)?.map((one) => one.day);
	assert.deepEqual(days("2027-01-13"), ["2027-01-21", "2027-01-26"], "one of the two spots is left");
	assert.equal(days("2027-01-11"), undefined, "the 12th is taken, and the 26th is after its 14 days");
	// A hold that ran out and an order that was canceled take nothing.
	assert.deepEqual(days("2027-01-11", [booked("2027-01-12", "draft", "2027-01-09")]), ["2027-01-12", "2027-01-21"]);
	assert.deepEqual(days("2027-01-11", [booked("2027-01-12", "canceled")]), ["2027-01-12", "2027-01-21"]);
	assert.deepEqual(dateOpenings(pack, dated, { starts: "2027-01-11", ends: "2027-01-31" }, TODAY), [{ starts: "2027-01-13", ends: "2027-01-31" }]);
	assert.deepEqual(dateOpenings(pack, { ...dated, channels: [{ ...show, enabled: 0 }] }, { starts: "2027-01-11", ends: "2027-01-31" }, TODAY), []);
});

/** A site with a podcast and a video show, and a package of its sidebar, two episodes and a video. */
async function shop() {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true }, site);
	const podcast = await add(db, "channels", { site_id: String(site), name: "The show", kind: "episode", weekdays: ["tue"], spots: "1" });
	const videos = await add(db, "channels", {
		site_id: String(site),
		name: "Shop TV",
		kind: "video",
		weekdays: [],
		dates: "2027-01-22\n2027-03-01",
		spots: "2",
	});
	const pack = await add(db, "packages", {
		...{ name: "Everywhere", placements: [String(placement)], days: "14", voice: "25", amount: "500", currency: "usd", post_price: "300" },
		...{ [`channel_${podcast}`]: "2", [`channel_${videos}`]: "1" },
	});
	const ask = (path: string, init?: RequestInit, now = NOW) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => crypto.randomUUID(),
			async () => false,
			now,
			storage().bucket,
		);
	};
	const send = (more: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				...{
					form: crypto.randomUUID().replaceAll("-", ""),
					package: String(pack),
					starts: "2027-01-12",
					sponsored: "Contoso",
					website: "https://contoso.example/",
				},
				...{ email: "ada@contoso.example", desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start", note: "", brief: "How we moved" },
				...more,
			}).toString(),
		});
	const read = async (path: string, now = NOW) => (await ask(path, undefined, now)).text();
	return { ...records, podcast, videos, pack, ask, send, read };
}

test("one request for the site, a podcast and a video becomes one order with a date for each, and one page of results", async () => {
	const { db, podcast, videos, ask, pack, send, read } = await shop();
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("2 dates in The show (podcast episode)") && page.includes("one date in Shop TV (video)"), page);
	const price = (await (await ask(`/shop/sponsor?price=${pack}&starts=2027-01-12`)).json()) as { lines: string[]; quoted: string };
	assert.ok(
		price.lines.includes("The show: January 12, 2027 and January 19, 2027") && price.lines.includes("Shop TV: January 22, 2027"),
		price.lines.join("|"),
	);

	// Whoever read other dates reads them again, and is asked first.
	assert.equal((await send({ quoted: `${pack} 50000 USD 2027-01-12` })).status, 409);
	assert.equal((await send({ brief: "" })).status, 422);
	const sent = await send({ quoted: price.quoted });
	assert.equal(sent.status, 303, await sent.text());
	const path = sent.headers.get("Location") as string;
	assert.ok((await read(path)).includes("The show: January 12, 2027 and January 19, 2027"));

	const [request] = (await everything(db)).requests;
	const id = await bookRequest(db, request.id, null, "", ACTOR, NOW);
	const all = await everything(db);
	const [order, its] = [all.orders.find((one) => one.id === id)!, all.mentions.filter((one) => one.order_id === id).sort((a, b) => a.day.localeCompare(b.day))];
	assert.deepEqual(
		its.map((one) => [one.channel_id, one.kind, one.day, one.price]),
		[
			[podcast, "episode", "2027-01-12", 10000],
			[podcast, "episode", "2027-01-19", 10000],
			[videos, "video", "2027-01-22", 10000],
		],
	);
	assert.deepEqual([order.amount, order.status, order.ends], [50000, "draft", "2027-01-25"]);

	// Its dates are taken now, so the next one starts later.
	assert.equal((await send()).status, 422);

	await add(db, "orders", { status: "authorized" }, id);
	await add(db, "mentions", { reach: "900" }, its[0].id);
	const results = await read(path, NOW + 14 * 86400);
	assert.ok(
		["Podcast episodes", "Heard by", "Videos", "Watched by", "The show", "Shop TV", "900"].every((one) => results.includes(one)),
		results,
	);

	// Renewed, each is on the next free date of its channel.
	const { id: next } = await renew(db, id, { starts: "2027-02-08" }, ACTOR, NOW);
	assert.deepEqual(
		(await everything(db)).mentions
			.filter((one) => one.order_id === next)
			.sort((a, b) => a.day.localeCompare(b.day))
			.map((one) => [one.channel_id, one.day]),
		[
			[podcast, "2027-02-09"],
			[podcast, "2027-02-16"],
			[videos, "2027-03-01"],
		],
	);
});

test("a date can be booked over its room, and that is said everywhere", async () => {
	const { db, podcast, order, orderValues, mentionValues } = Object.assign(await shop(), { mentionValues: { name: "Ours", day: "2027-01-19" } });
	await add(db, "orders", { ...orderValues, status: "authorized" }, order);
	const one = await add(db, "mentions", { ...mentionValues, order_id: String(order), channel_id: String(podcast) });
	const drawn = async (place: Parameters<typeof screen>[0]) =>
		JSON.stringify(screen(place, await everything(db), { changes: [], days: [], images: [], said: [] }, SERVER, NOW));
	assert.ok(!(await drawn({ view: "mentions", id: one })).includes("has room for"));
	const two = await add(db, "mentions", { ...mentionValues, order_id: String(order), channel_id: String(podcast) });
	assert.ok((await drawn({ view: "mentions", id: two })).includes("2 sponsors are booked in The show on January 19, 2027, and it has room for 1."));
	assert.ok((await drawn({ view: "channels", id: podcast })).includes("Overbooked"));
	const off = await add(db, "mentions", { ...mentionValues, day: "2027-01-20", order_id: String(order), channel_id: String(podcast) });
	assert.ok((await drawn({ view: "mentions", id: off })).includes("isn’t out on January 20, 2027"));

	const all = await everything(db);
	const lane = calendar(all, bookedIn(all, NOW), {}, NOW).lanes.find((each) => each.key === `channels-${podcast}`)!;
	assert.deepEqual([lane.free, lane.cells[11]?.mark, lane.cells[18]?.mark, lane.cells[19]], ["2 of 3 dates have room", "1", "0", null]);

	await assert.rejects(remove(db, "channels", podcast, ACTOR, NOW), /in use/);
	await assert.rejects(add(db, "channels", { dates: "next week" }, podcast), /can’t be read/);
});
