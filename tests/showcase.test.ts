/** The public page of an order that is over: only with its sponsor's yes, and gone with one press on either side. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { linksOf } from "../src/flight/links.ts";
import { askToShow, showcaseOf, shownFor, takeDown } from "../src/flight/showcase.ts";
import { orderPage, shownPage } from "../src/flight/sponsor.ts";
import { forget, save } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";
import "./platform.ts";

const SERVER = "https://ads.example";
const LATER = NOW + 40 * 86_400;
const never = async () => false;

/** An order that ran on 20 of its 31 days, a month later. */
async function over() {
	const records = await setUp();
	const { db, sqlite, site, placement, flight, creative, order, sponsor, orderValues } = records;
	for (let day = 1; day <= 31; day++) {
		const its = `2027-01-${String(day).padStart(2, "0")}`;
		sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, 100, 100)").run(its, placement);
		if (day <= 20)
			sqlite
				.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, 98, 80, 7)")
				.run(its, site, placement, flight, creative);
	}
	const { order: key } = await linksOf(db, order);
	const visit = (query = "", sent?: Record<string, string>) =>
		orderPage(
			new Request(`${SERVER}/order/${key}${query}`, sent && { method: "POST", headers: { Origin: SERVER }, body: new URLSearchParams(sent) }),
			db,
			"order",
			String(key),
			never,
			LATER,
		);
	const read = async (which = "") => {
		const its = which || (await showcaseOf(db, order))?.key || "0".repeat(32);
		return shownPage(new Request(`${SERVER}/shown/${its}`), db, its, never);
	};
	const mark = async () => /name="mark" value="([^"]+)"/.exec(await (await visit("?show")).text())?.[1] ?? "";
	const agree = async (name = "Ada Moss") => visit("", { do: "show", mark: await mark(), name });
	return { ...records, visit, read, agree, mark, sponsor, orderValues };
}

test("only an order that is over, and had an ad, can have one", async () => {
	const { db, order, orderValues } = await over();
	assert.match(((await shownFor(db, order, NOW)) as { why: string }).why, /once its last day is over/);
	await assert.rejects(askToShow(db, order, ACTOR, NOW), /once its last day is over/);
	const words = await shownFor(db, order, LATER);
	assert.ok(!("why" in words));
	assert.deepEqual([words.site, words.ran, words.of, words.spots.length, words.spots[0].spot], ["Shop", 20, 31, 1, "Top"]);
	const house = await add(db, "orders", { ...orderValues, kind: "house", amount: "" });
	await assert.rejects(askToShow(db, house, ACTOR, LATER), /house order/);
	assert.match(((await shownFor(db, order, NOW + 400 * 86_400)) as { why: string }).why, /more than a year ago/);
});

test("nobody can open it without the sponsor's yes to exactly what they read", async () => {
	const { db, sqlite, order, visit, read, agree, mark, sponsor } = await over();
	assert.equal((await visit("?show")).status, 404, "it has to be asked for");
	assert.doesNotMatch(await (await visit()).text(), /id="shown"/);
	await askToShow(db, order, ACTOR, LATER);
	const { key } = (await showcaseOf(db, order)) as { key: string };
	assert.equal((await read(key)).status, 404);
	assert.match(await (await visit()).text(), /would like to show how your ad did/);
	assert.match(await (await visit("?show")).text(), /This is what anyone could read[\s\S]*20 of 31 days/);

	assert.equal((await visit("", { do: "show", mark: "x", name: "Ada Moss" })).status, 409);
	assert.equal((await visit("", { do: "show", mark: await mark(), name: " " })).status, 422);
	assert.equal((await read(key)).status, 404);
	assert.equal((await agree()).status, 303);
	const answer = await read(key);
	assert.deepEqual(
		sqlite
			.prepare("SELECT what FROM changes WHERE record = 'order' AND what LIKE '%public page%' ORDER BY id")
			.all()
			.map((one) => one.what),
		["Sponsor asked for a public page of the results", "Public page of the results agreed to"],
	);
	const html = await answer.text();
	assert.equal(answer.status, 200);
	assert.match(html, /A sponsor advertised here[\s\S]*20 of 31 days/);
	for (const word of ["Northwind", "Ada Moss", "1,250", "USD", "98", "1,960"])
		assert.equal(html.replace(/<style>[\s\S]*<\/style>/, "").includes(word), false, word);

	await save(db, "sponsors", sponsor, { name: "Northwind", website: "https://northwind.example/", listed: true }, ACTOR, LATER);
	assert.match(await (await read(key)).text(), /Northwind advertised here/);
	await save(db, "sponsors", sponsor, { name: "Northwind", website: "https://northwind.example/", listed: false }, ACTOR, LATER);
	assert.doesNotMatch(await (await read(key)).text(), /Northwind/);
});

test("either side takes it down with one press, and removing personal details does too", async () => {
	const { db, sqlite, order, visit, read, agree, sponsor } = await over();
	const up = async () => {
		await askToShow(db, order, ACTOR, LATER);
		await agree();
		return ((await showcaseOf(db, order)) as { key: string }).key;
	};
	const kept = () => sqlite.prepare("SELECT COUNT(*) AS n FROM showcases").get()?.n;
	const gone = async (key: string) => assert.deepEqual([(await read(key)).status, kept()], [404, 0]);
	const first = await up();
	assert.match(await (await visit()).text(), /How your ad did is public[\s\S]*Take it down/);
	assert.equal((await visit("", { do: "unshow" })).status, 303);
	await gone(first);
	const second = await up();
	assert.notEqual(second, first);
	assert.equal(await takeDown(db, order, LATER, ACTOR), true);
	assert.equal(await takeDown(db, order, LATER, ACTOR), false);
	await gone(second);
	const third = await up();
	await forget(db, sponsor, ACTOR, LATER);
	await gone(third);
	assert.equal(JSON.stringify(sqlite.prepare("SELECT * FROM changes").all()).includes("Ada Moss"), false);
});

test("a sponsor who doesn't want it says so once", async () => {
	const { db, sqlite, order, visit } = await over();
	await askToShow(db, order, ACTOR, LATER);
	await visit("", { do: "unshow" });
	assert.equal(await showcaseOf(db, order), null);
	assert.match(JSON.stringify(sqlite.prepare("SELECT subject FROM alerts").all()), /doesn’t want a public page/);
});
