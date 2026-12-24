/** What readers report about an ad: once for each showing, only where the site lets them, and nothing about who it was. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { readReport, report, reported, sayReported } from "../src/flight/reports.ts";
import { screen } from "../src/flight/screens.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
const SERVER = "https://ads.example";

async function reporting(why = true) {
	const its = await setUp();
	const { db, sqlite, shows, site } = its;
	if (why) await add(db, "sites", { why: true }, site);
	const token = async () => ((await shows()) as { token: string }).token;
	const send = async (reason: string, more: { token?: string; origin?: string; after?: number; bot?: boolean } = {}) =>
		report(db, { v: 1, token: more.token ?? (await token()), reason }, more.origin ?? ORIGIN, NOW + (more.after ?? 5), SERVER, more.bot);
	const rows = () =>
		sqlite
			.prepare("SELECT day, flight_id, reason, reports FROM reader_reports ORDER BY reason")
			.all()
			.map((one) => ({ ...one }));
	const alerts = () => (sqlite.prepare("SELECT subject, text FROM alerts ORDER BY id").all() as { subject: string; text: string }[]).map((one) => ({ ...one }));
	return { ...its, token, send, rows, alerts };
}

test("a report can only be one of the reasons, for a showing of ours", () => {
	assert.deepEqual(readReport({ v: 1, token: "t", reason: "broken" }), { token: "t", reason: "broken" });
	for (const bad of [
		null,
		"x",
		{ v: 2, token: "t", reason: "broken" },
		{ v: 1, token: "t", reason: "I hate it" },
		{ v: 1, token: 5, reason: "broken" },
		{ v: 1, token: "t", reason: "toString" },
	])
		assert.equal(readReport(bad), null);
});

test("a showing is reported once, and the operator is told about the first of a day", async () => {
	const { db, sqlite, send, token, rows, alerts, flight } = await reporting();
	const one = await token();
	assert.equal(await send("misleading", { token: one }), true);
	assert.equal(await send("misleading", { token: one }), false, "the same showing again");
	assert.equal(await send("offensive", { token: one }), false, "and with another reason");
	assert.equal(await send("misleading"), true);
	assert.equal(await send("broken"), true);
	assert.deepEqual(rows(), [
		{ day: "2027-01-10", flight_id: flight, reason: "broken", reports: 1 },
		{ day: "2027-01-10", flight_id: flight, reason: "misleading", reports: 2 },
	]);
	const told = alerts();
	assert.equal(told.length, 1, "once a day for a flight, however many come");
	assert.equal(told[0].subject, "A reader reported an ad on Shop");
	assert.match(
		told[0].text,
		new RegExp(`flight #${flight}: it is misleading\\.[\\s\\S]*https://ads\\.example/_emdash/admin/plugins/flight/flights\\?id=${flight}$`),
	);

	// Nothing says who it was: a scrambled code of the showing, which goes after a day or so, and totals.
	assert.deepEqual(
		(sqlite.prepare("SELECT name FROM pragma_table_info('reader_reports')").all() as { name: string }[]).map((each) => each.name),
		["day", "site_id", "placement_id", "flight_id", "creative_id", "reason", "reports"],
	);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM reported_tokens").get() as { n: number }).n, 3);
	await purge(db, NOW + 3 * 86400);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM reported_tokens").get() as { n: number }).n, 0);
	assert.equal(rows().length, 2);
});

test("nothing is kept from a site that didn't turn it on, another website, a bot, an old showing or a made-up one", async () => {
	const off = await reporting(false);
	assert.equal(await off.send("broken"), false);
	const { send, rows, alerts, token } = await reporting();
	assert.equal(await send("broken", { origin: "https://elsewhere.example" }), false);
	assert.equal(await send("broken", { bot: true }), false);
	assert.equal(await send("broken", { after: 2 * 86400 }), false);
	const real = await token();
	assert.equal(await send("broken", { token: real.replace(/^\d+\.\d+\.\d+/, "1.1.999") }), false);
	assert.equal(await send("nonsense"), false);
	assert.deepEqual([rows(), alerts()], [[], []]);
});

test("the admin says what was reported, on the Overview and on the flight", async () => {
	const { db, send, flight, site } = await reporting();
	await send("misleading");
	await send("misleading");
	await send("unsuitable");
	const some = await reported(db, "2026-12-11", { flight });
	assert.equal(sayReported(some), "it is misleading (2), it doesn’t belong here (1)");
	assert.deepEqual(await reported(db, "2027-01-11", { flight }), [], "only since that day");
	assert.equal((await reported(db, "2026-12-11", { sites: [site] })).length, 2);
	assert.deepEqual(await reported(db, "2026-12-11", { sites: [site + 1] }), [], "someone with other sites sees none of it");
	assert.equal((await reported(db, "2026-12-11", {})).length, 2);

	const all = await everything(db);
	const details = { changes: [], days: [], images: [], reported: some };
	const words = (place: Parameters<typeof screen>[0]) => JSON.stringify(screen(place, all, details, "https://ads.example", NOW));
	assert.match(words({ view: "overview" }), /Reported by readers, last 30 days[\s\S]*Northwind[\s\S]*it is misleading \(2\), it doesn’t belong here \(1\)/);
	assert.match(words({ view: "flights", id: flight }), /Reported by readers[\s\S]*it is misleading \(2\)/);
	assert.doesNotMatch(
		JSON.stringify(screen({ view: "flights", id: flight }, all, { ...details, reported: [] }, "https://ads.example", NOW)),
		/Reported by readers/,
	);
});
