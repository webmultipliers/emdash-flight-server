/** Trying a change against a day that is over: it agrees with the audit, and leaves no trace. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { audit } from "../src/flight/audit.ts";
import { screen } from "../src/flight/screens.ts";
import { NEW, trial } from "../src/flight/trial.ts";
import { save } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const YESTERDAY = "2027-01-09";

/** Two sponsors in a placement, 40% and 30%, a house ad for the rest, and 1,000 requests yesterday. */
async function market() {
	const its = await setUp();
	const { db, sqlite, site, placement, flight, order } = its;
	const sponsor = await add(db, "sponsors", { name: "Contoso" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Contoso",
		desc: "Tea.",
		ctatext: "Try",
		url: "https://contoso.example/",
	});
	const second = await add(db, "orders", { ...its.orderValues, sponsor_id: String(sponsor) });
	const other = await add(db, "flights", { ...its.flightValues, order_id: String(second), creative_id: String(creative), voice: 30 });
	const own = await add(db, "orders", { ...its.orderValues, kind: "house" });
	const house = await add(db, "flights", { ...its.flightValues, order_id: String(own), tier: "house", voice: 0 });
	await add(db, "flights", { voice: 40 }, flight);
	sqlite.exec(`UPDATE changes SET at = ${NOW - 60 * 86400}; DELETE FROM changes WHERE what <> 'Added'`);
	const count = (which: number, served: number) =>
		sqlite
			.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES (?, ?, ?, ?, 1, ?)")
			.run(YESTERDAY, placement, which, site, served);
	sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, 1000, 1000)").run(YESTERDAY, placement);
	count(flight, 400);
	count(other, 300);
	count(house, 300);
	const look = async (given: Record<string, string> = {}) => {
		const tried = await trial(db, await everything(db), { placement: String(placement), day: YESTERDAY, ...given }, NOW);
		assert.ok(tried);
		return { ...tried, part: (id: number) => tried.parts.find((one) => one.flight === id) };
	};
	return { ...its, order, second, other, house, look };
}
const near = (is: number | null | undefined, should: number) =>
	assert.ok(is !== null && is !== undefined && Math.abs(is - should) < 0.001, `${is} is not ${should}`);

test("without a change it says what the audit says", async () => {
	const { db, look, flight, other } = await market();
	const { parts, asked, left } = await look({ how: "off" });
	const { all } = await audit(db, { sponsor: 0, from: YESTERDAY, to: YESTERDAY }, NOW);
	assert.equal(asked, 1000);
	assert.deepEqual(parts.map((one) => [one.flight, one.was, one.got]).sort(), all.map((one) => [one.flight, one.days[0].part, one.got]).sort());
	for (const one of parts) near(one.was, one.got as number);
	for (const one of parts) assert.equal(one.would, one.was);
	assert.deepEqual(parts.map((one) => one.flight).sort(), [flight, other].sort());
	near(left?.was, 0.3);
	near(left?.would, 0.3);
});

test("a new booking takes from what is left first, and too much is shared by everyone", async () => {
	const { db, look, flight, other, house } = await market();
	const some = await look({ voice: "20" });
	assert.deepEqual([some.part(NEW)?.was, some.part(NEW)?.sold], [null, 20]);
	near(some.part(NEW)?.would, 0.2);
	near(some.part(flight)?.would, 0.4);
	near(some.left?.would, 0.1);

	const much = await look({ voice: "80" });
	near(much.left?.would, 0);
	near(
		much.parts.reduce((sum, one) => sum + (one.would ?? 0), 0),
		1.5 -
			much.parts.filter((one) => one.flight !== NEW).reduce((sum, one) => sum + (one.was ?? 0) - (one.would ?? 0), 0) -
			(0.8 - (much.part(NEW)?.would ?? 0)),
	);
	assert.ok((much.part(other)?.would ?? 1) < 0.3, "everyone gets less than they were sold");

	// Where nothing else fills it, sponsors have all of it.
	await save(db, "flights", house, { enabled: false }, ACTOR, NOW - 3 * 86400);
	near((await look({ voice: "20" })).part(NEW)?.would, 20 / 90);
	near((await look({ voice: "20" })).part(flight)?.was, 40 / 70);

	const rest = await look({ how: "rest" });
	assert.equal(rest.part(NEW)?.sold, null);
	near(rest.part(NEW)?.would, 0.3);
});

test("a booking of that day can have another share, or not be there", async () => {
	const { look, flight, other } = await market();
	const more = await look({ flight: String(flight), voice: "60" });
	near(more.part(flight)?.was, 0.4);
	near(more.part(flight)?.would, 0.6);
	near(more.part(other)?.would, 0.3);
	near(more.left?.would, 0.1);
	const gone = await look({ flight: String(flight), how: "off" });
	near(gone.part(flight)?.was, 0.4);
	assert.equal(gone.part(flight)?.would, null);
	near(gone.left?.would, 0.7);
});

test("a change made since that day isn't taken for how it was, and the one that is tried counts all day", async () => {
	const { db, look, flight } = await market();
	await save(db, "flights", flight, { voice: 10 }, ACTOR, NOW);
	near((await look({ how: "off" })).part(flight)?.was, 0.4);
	const { part } = await look({ flight: String(flight), voice: "55" });
	near(part(flight)?.was, 0.4);
	near(part(flight)?.would, 0.55);
});

test("a booking that is still to come is tried as if it ran that day", async () => {
	const { db, look, second, creative, flightValues } = await market();
	const order = await add(db, "orders", { sponsor_id: "1", name: "Spring", kind: "paid", status: "draft", starts: "2027-03-01", ends: "2027-03-31" });
	const later = await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative), starts: "2027-03-01", ends: "2027-03-31" });
	assert.ok(second);
	const still = await look({ how: "off" });
	assert.ok(still.choices.some((one) => one.flight === later && one.sponsor !== ""));
	assert.equal(still.part(later), undefined);
	const { part } = await look({ flight: String(later), voice: "25" });
	assert.equal(part(later)?.was, null);
	near(part(later)?.would, 0.25);
});

test("trying writes nothing, and only a day that is over can be tried", async () => {
	const { db, sqlite, look, flight, placement } = await market();
	const all = await everything(db);
	const written = () => (sqlite.prepare("SELECT total_changes() AS n").get() as { n: number }).n;
	const before = written();
	for (const given of [{}, { voice: "50" }, { flight: String(flight), how: "off" }, { how: "rest" }]) {
		const tried = await look(given as Record<string, string>);
		const drawn = JSON.stringify(screen({ view: "trial" }, all, { changes: [], days: [], images: [], trial: tried } as never, "https://ads.example", NOW));
		assert.match(drawn, /Nothing is saved, counted or sent/);
		assert.equal(drawn.includes("go:flights") && drawn.includes("Keep it as a new flight"), (given as { how?: string }).how !== "off" && !("flight" in given));
	}
	assert.equal(written(), before);
	for (const day of ["2027-01-10", "2027-02-01", "2020-01-01", "x"]) assert.equal((await look({ day })).day, YESTERDAY);
	assert.equal((await look({ voice: "900" })).voice, 100);
	const quiet = await look({ day: "2027-01-08" });
	assert.equal(quiet.asked, 0);
	assert.match(
		JSON.stringify(screen({ view: "trial" }, all, { changes: [], days: [], images: [], trial: quiet } as never, "https://ads.example", NOW)),
		/Nobody asked/,
	);
	assert.ok(placement);
	assert.equal(await trial(db, { ...all, placements: [] }, {}, NOW), null);
});
