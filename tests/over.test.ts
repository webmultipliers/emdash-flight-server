/** A flight is over with its order: a decision leaves it out in the query, and never a day early or late. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { booked, decide } from "../src/flight/decide.ts";
import type { Site } from "../src/flight/sites.ts";
import { add, setUp } from "./helpers.ts";

/** When it is another day in each of these: the 9th, the 10th and the 11th. */
const AT = Date.parse("2027-01-10T10:30:00Z") / 1000;
const ZONES = { "Pacific/Pago_Pago": "2027-01-09", UTC: "2027-01-10", "Pacific/Kiritimati": "2027-01-11" };
const DAYS = ["", "2027-01-08", "2027-01-09", "2027-01-10", "2027-01-11"];
const never = () => 0;

test("an order's last day is its flights' last day, by the website's clock, whatever its own is", async () => {
	const { db, orderValues, flightValues, order, flight, site } = await setUp();
	for (const [time_zone, today] of Object.entries(ZONES)) {
		await add(db, "sites", { time_zone }, site);
		for (const theirs of DAYS)
			for (const own of DAYS)
				for (const status of ["authorized", "paused", "draft"]) {
					await add(db, "orders", { ...orderValues, ends: theirs, status }, order);
					await add(db, "flights", { ...flightValues, ends: own }, flight);
					const runs = status === "authorized" && [theirs, own].every((day) => day === "" || day >= today);
					const answer = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", AT);
					assert.equal("token" in (answer?.placements[0] ?? {}), runs, `${time_zone}: an order until "${theirs}", ${status}, a flight until "${own}"`);
				}
	}
});

test("beside flights whose order is over, the others run as they did, and one that shows is replaced as its order ends", async () => {
	const { db, orderValues, flightValues, order, flight } = await setUp();
	const open = await add(db, "orders", { ...orderValues, ends: "" });
	const running = [
		await add(db, "flights", { ...flightValues, order_id: String(open) }),
		await add(db, "flights", { ...flightValues, order_id: String(open), ends: "2027-01-20" }),
	];
	await add(db, "flights", { ...flightValues, order_id: String(open), enabled: false });
	const ask = async (token = "", random = never) =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, "https://shop.example", AT, () => {}, random))?.placements[0] as {
			keep: boolean;
			token?: string;
		};
	const flightOf = (one: { token?: string }) => Number(one.token?.split(".")[2]);
	const drawn = async () => new Set(await Promise.all([0, 0.4, 0.8].map(async (at) => flightOf(await ask("", () => at)))));

	assert.deepEqual(await drawn(), new Set([flight, ...running]));
	const first = await ask();
	assert.equal(flightOf(first), flight);
	assert.deepEqual(await ask(first.token), { keep: true });
	await add(db, "orders", { ...orderValues, ends: "2027-01-09" }, order);
	assert.deepEqual(await drawn(), new Set(running));
	assert.ok(running.includes(flightOf(await ask(first.token))));

	// The ad inspector still finds the one that is over, to say so.
	const site = { ...(await db.prepare("SELECT * FROM sites").first<Site>()), time_zone: "UTC" } as Site;
	const all = await booked(db, site, "top", "2027-01-10", AT);
	assert.deepEqual(
		all.map((one) => one.id),
		[flight, ...running],
	);
	assert.equal(all[0].ends, "2027-01-09");

	// It runs again as soon as its order goes on.
	await add(db, "orders", { ...orderValues, ends: "2027-01-10" }, order);
	assert.deepEqual(await drawn(), new Set([flight, ...running]));
});
