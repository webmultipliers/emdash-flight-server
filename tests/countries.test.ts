/** The countries a flight is for: how they are typed, and what a request from each is answered. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { held, taken } from "../src/flight/availability.ts";
import { countryName, countryOf, readCountries } from "../src/flight/countries.ts";
import { decide } from "../src/flight/decide.ts";
import { inspect } from "../src/flight/inspect.ts";
import { load } from "../src/flight/store.ts";
import { add, NOW, setUp } from "./helpers.ts";

test("countries are read by their letters or names", () => {
	assert.deepEqual(readCountries("us, Canada; uk"), { countries: "US,CA,GB", bad: null });
	assert.deepEqual(readCountries(" "), { countries: "", bad: null });
	assert.deepEqual(readCountries("US, Atlantis"), { countries: "", bad: "Atlantis" });
	for (const none of ["ZZ", "EU", "XA", "QQ", "constructor", "European Union"]) assert.equal(countryOf(none), null, none);
	assert.equal(countryName("DE"), "Germany");
});

test("a flight for some countries shows only there, and never where the country isn't known", async () => {
	const { db, sqlite, flight } = await setUp();
	await add(db, "flights", { countries: "US, Canada" }, flight);
	const shows = async (country?: string) => {
		const answer = await decide(
			db,
			{ v: 1, site: "shop", shown: [], placements: [{ id: "top" }] },
			"https://shop.example",
			NOW,
			undefined,
			() => 0,
			false,
			country,
		);
		return answer?.placements[0].keep === false && "token" in answer.placements[0];
	};
	assert.deepEqual([await shows("US"), await shows("CA"), await shows("FR"), await shows("T1"), await shows()], [true, true, false, false, false]);
	const kept = JSON.stringify(["totals", "requests"].flatMap((table) => sqlite.prepare(`SELECT * FROM ${table}`).all()));
	assert.equal(kept.includes("FR") || kept.includes("CA"), false, "where a reader is isn't kept");

	const all = await load(db);
	const reason = async (country: string) => (await inspect(db, all, { page: "/", country }, NOW))?.flights[0].reason;
	assert.deepEqual([await reason("canada"), await reason("fr"), await reason("")], ["in", "country", "country"]);
	await assert.rejects(add(db, "flights", { countries: ["Narnia"] }, flight), /isn’t a country/);
});

test("all of one country is free where another was sold", async () => {
	const { db, flight } = await setUp();
	await add(db, "flights", { countries: ["US"], voice: 100 }, flight);
	const all = await load(db);
	const want = { sponsor: 99, placement: all.placements[0].id, tier: "paid", voice: 100, pages: [], except: [], devices: [] };
	const clash = (countries?: string[]) => taken({ ...want, countries }, held(all, "2027-01-10")).length > 0;
	assert.deepEqual([clash(["CA"]), clash(["CA", "US"]), clash()], [false, true, true]);
});
