/** What a placement shows when nothing is sold, how it is counted, and what sold ads and the site's own did side by side. */

import "./platform.ts";

import assert from "node:assert/strict";
import { test } from "node:test";

import { audit } from "../src/flight/audit.ts";
import { count } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { type Candidate, explain, stepsOf, thanks } from "../src/flight/engine.ts";
import { THANK_WORDS } from "../src/flight/fills.ts";
import { inspect } from "../src/flight/inspect.ts";
import { readAsked, report, splitOf } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { save, standing } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

type Tested = Awaited<ReturnType<typeof inspect>>;
const ORIGIN = "https://shop.example";
const DAY = "2027-01-10";
type Answer = { keep: boolean; token?: string; format?: string; fields?: { sponsored?: string; words?: string; sponsors?: { name: string; url: string }[] } };

/** The usual site: Northwind has a paid flight, and the site has an ad of its own in each tier that fills. */
async function filling(fills: Record<string, string>, voice = 0) {
	const its = await setUp();
	const { db, sqlite, placement, flightValues } = its;
	await add(db, "placements", fills, placement);
	const sold = (await everything(db)).flights[0];
	await add(db, "flights", { voice }, sold.id);
	const own = await add(db, "sponsors", { name: "Shop" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(own),
		sponsored: "Our shop",
		desc: "Bread.",
		ctatext: "Look",
		url: "https://shop.example/bread",
	});
	const order = await add(db, "orders", { sponsor_id: String(own), kind: "house", status: "authorized", starts: "2027-01-01", ends: "" });
	const flight = (tier: string) =>
		add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative), placement_id: String(placement), tier, ends: "" });
	const ask = async (more: { token?: string; random?: number; hidden?: string[] } = {}) => {
		const waits: Promise<unknown>[] = [];
		const body = { v: 1, site: "shop", placements: [{ id: "top", token: more.token ?? "" }] };
		const answer = await decide(
			db,
			body,
			ORIGIN,
			NOW,
			(wait) => waits.push(wait),
			() => more.random ?? 0,
		);
		await Promise.all(waits);
		return answer?.placements[0] as Answer;
	};
	const stop = () => add(db, "flights", { enabled: false }, sold.id);
	const asked = () => ({ ...(sqlite.prepare("SELECT requests, filled, thanks FROM requests").get() as Record<"requests" | "filled" | "thanks", number>) });
	return { ...its, sold, flight, ask, stop, asked, own };
}

const candidate = (id: number, tier: string, more: Partial<Candidate> = {}): Candidate => ({ ...thanks(), id, order: id, creative: id, tier, ...more });
const VISIT = { keys: [], device: "", sizes: [] };

test("the first step that has something has what nobody bought, and what was sold keeps its part", () => {
	const all = [candidate(1, "paid", { voice: 40 }), candidate(2, "house"), candidate(3, "affiliate"), thanks()];
	const ask = (flights: Candidate[], steps: string[]) => {
		const { chances, reasons } = explain(flights, "", VISIT, [], steps);
		return [Object.fromEntries([...chances].map(([id, chance]) => [id, Math.round(chance * 100)])), Object.fromEntries(reasons)];
	};
	assert.deepEqual(ask(all, ["affiliate", "house"]), [
		{ 1: 40, 3: 60 },
		{ 0: "unused", 1: "in", 2: "step", 3: "in" },
	]);
	assert.deepEqual(ask(all, ["thanks", "house"])[0], { 0: 60, 1: 40 });
	assert.deepEqual(ask([all[0], all[1]], ["affiliate", "house"])[0], { 1: 40, 2: 60 }, "an empty step is passed over");
	assert.deepEqual(ask(all, []), [{ 1: 100 }, { 0: "unused", 1: "in", 2: "unused", 3: "unused" }], "with no step, the sponsor has all of it");
	assert.deepEqual(ask([...all, candidate(4, "paid")], ["house"])[1], { 0: "unused", 1: "in", 2: "house", 3: "unused", 4: "in" });
	assert.deepEqual(stepsOf({ fill_1: "house", fill_2: "house", fill_3: "thanks" }), ["house", "thanks"]);
	assert.deepEqual(stepsOf({ fill_1: "", fill_2: "house", fill_3: "" }), [], "nothing is the end of it");
});

test("a placement goes through its steps, and a pause goes on to the next one", async () => {
	const { db, flight, ask, stop, sponsor } = await filling({ fill_1: "affiliate", fill_2: "house", fill_3: "thanks" });
	const [house, partner] = [await flight("house"), await flight("affiliate")];
	const shown = async () => (await ask()).fields?.sponsored;
	assert.equal(await shown(), "Northwind");
	await stop();
	assert.equal((await inspect(db, await everything(db), {}, NOW))?.flights.find((one) => one.chance === 1)?.id, partner);
	assert.equal(await shown(), "Our shop");
	await add(db, "flights", { enabled: false }, partner);
	assert.equal((await inspect(db, await everything(db), {}, NOW))?.flights.find((one) => one.chance === 1)?.id, house);
	await add(db, "flights", { enabled: false }, house);
	await add(db, "sponsors", { listed: true }, sponsor);
	assert.equal((await ask()).format, undefined, "nobody with an ad here now, so there is nobody to thank");
});

test("the thank-you names who chose to be named, is no ad, and costs an answer under 1 KB", async () => {
	const { db, sqlite, sponsor, ask, asked, sold, site, placement } = await filling({ fill_1: "thanks" }, 50);
	assert.equal((await ask({ random: 0.9 })).fields?.sponsored, "Northwind", "nobody is to be named, so the sponsor has all of it");
	await add(db, "sponsors", { listed: true }, sponsor);
	const answer = await ask({ random: 0.9 });
	assert.deepEqual(answer.fields, { words: THANK_WORDS, sponsors: [{ name: "Northwind", url: "https://northwind.example/" }] });
	assert.equal(answer.format, "thanks");
	assert.ok(JSON.stringify(answer).length < 1024);
	assert.deepEqual(asked(), { requests: 2, filled: 1, thanks: 1 }, "one row, as for any request");

	await count(db, { v: 1, token: answer.token, events: ["served", "seen", "click"] }, ORIGIN, NOW + 5);
	for (const table of ["totals", "used_tokens", "used_together", "refused"])
		assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n, 0, table);

	assert.deepEqual(await ask({ token: answer.token }), { keep: true });
	assert.equal(asked().requests, 2, "what stays is no new request");
	await add(db, "flights", { voice: 100 }, sold.id);
	assert.equal((await ask({ token: answer.token })).fields?.sponsored, "Northwind", "it goes once all of it is sold");

	// Many names are cut to what fits, and not always the same ones.
	await add(db, "flights", { voice: 0, share: 1, enabled: false }, sold.id);
	for (let at = 0; at < 40; at++) {
		const id = await add(db, "sponsors", { name: `Sponsor number ${at}`, website: `https://sponsor-${at}.example/`, listed: true });
		const order = await add(db, "orders", { sponsor_id: String(id), kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-02-01" });
		await add(db, "mentions", { order_id: String(order), kind: "post", site_id: String(site), name: "A post", day: "2027-01-05", url: "https://example.com/" });
	}
	await add(db, "placements", { thanks: "Made possible by" }, placement);
	const many = await ask();
	assert.equal(many.fields?.words, "Made possible by");
	assert.ok((many.fields?.sponsors?.length ?? 0) > 5 && JSON.stringify(many.fields).length <= 1000);
});

test("a flight that its placement doesn't show says so, and the test of a request says which step won", async () => {
	const { db, flight, stop, sponsor, placement } = await filling({ fill_1: "affiliate", fill_2: "thanks" });
	const house = await flight("house");
	await flight("affiliate");
	await add(db, "sponsors", { listed: true }, sponsor);
	const all = await everything(db);
	const { state, problems } = standing(all.flights.find((one) => one.id === house)!, all, NOW);
	assert.deepEqual([state, problems], ["Not running", ["Its placement doesn’t show house ads when nothing is sold."]]);
	const look = async (place: object, tested?: Tested) =>
		JSON.stringify(screen(place as never, await everything(db), { changes: [], days: [], images: [], said: [], tested }, "https://ads.example", NOW));
	await stop();
	const said = await look({ view: "test" }, await inspect(db, await everything(db), { placement }, NOW));
	assert.ok(said.includes("An affiliate’s ad, then a thank-you to sponsors") && said.includes("The first step that has something"), said);
	assert.match(await look({ view: "placements", id: placement }), /How it is counted/);
});

test("reports put what was sold beside the site's own ads and what stayed empty, and the parts are the whole", async () => {
	const { db, sqlite, flight, placement, site, sold } = await filling({ fill_1: "house" });
	const house = await flight("house");
	sqlite.exec(`
		INSERT INTO requests (day, placement_id, requests, filled, thanks) VALUES ('${DAY}', ${placement}, 100, 80, 5);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES
			('${DAY}', ${placement}, ${sold.id}, ${site}, 1, 50, 30, 2), ('${DAY}', ${placement}, ${house}, ${site}, 2, 27, 10, 1);
	`);
	const shown = await report(db, readAsked({}, DAY));
	const [one] = shown.path;
	assert.deepEqual(splitOf(one), { sold: 50, house: 27, affiliate: 0, network: 0, thanks: 5, nothing: 15, lost: 3 });
	assert.deepEqual(one.did, { cash: { served: 50, seen: 30, clicks: 2 }, house: { served: 27, seen: 10, clicks: 1 } });
	assert.equal(shown.total.served, 77, "the same days have the same numbers");
	const drawn = async () => {
		const all = await everything(db);
		return JSON.stringify(
			screen({ view: "reports" }, all, { changes: [], days: [], images: [], report: await report(db, readAsked({}, DAY)) }, "https://ads.example", NOW),
		);
	};
	assert.doesNotMatch(await drawn(), /more often than is counted/);
	sqlite.exec(`UPDATE requests SET requests = 100000 WHERE day = '${DAY}'`);
	assert.match(await drawn(), /more often than is counted.*raise the daily limit/);
	// A trade is sold space, and is named apart.
	await add(db, "orders", { kind: "comp", trade: "Two mentions" }, sold.order_id);
	const [traded] = (await report(db, readAsked({}, DAY))).path;
	assert.deepEqual([Object.keys(traded.did).sort(), splitOf(traded).sold], [["house", "trade"], 50]);
	assert.deepEqual((await report(db, readAsked({}, DAY), [999])).path, [], "only the person's own sites");
});

test("an audit knows what filled the rest on each day, also after that was changed", async () => {
	const { db, sqlite, flight, placement, sold, site } = await filling({ fill_1: "house" }, 50);
	const house = await flight("house");
	const count = (day: string, theirs: number, ours: number) =>
		sqlite.exec(`
			INSERT INTO requests (day, placement_id, requests, filled) VALUES ('${day}', ${placement}, 1000, 1000);
			INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES
				('${day}', ${placement}, ${sold.id}, ${site}, 1, ${theirs}), ('${day}', ${placement}, ${house}, ${site}, 2, ${ours});
		`);
	count("2027-01-11", 500, 500);
	await save(db, "placements", placement, { ...(await everything(db)).placements[0], fill_1: "" }, ACTOR, NOW + 2 * 86400);
	count("2027-01-13", 1000, 0);
	const on = async (day: string) => (await audit(db, { sponsor: 0, from: day, to: day }, NOW + 5 * 86400)).all[0];
	assert.equal((await on("2027-01-11")).verdict, "as");
	const later = await on("2027-01-13");
	assert.deepEqual([later.verdict, later.reasons.map((one) => one.why)], ["more", ["spare"]]);
	// A share it was never sold, had while house ads were there, is no spare part of the placement.
	sqlite.exec("UPDATE totals SET served = 1000 WHERE day = '2027-01-11' AND creative_id = 1");
	sqlite.exec("UPDATE totals SET served = 0 WHERE day = '2027-01-11' AND creative_id = 2");
	assert.deepEqual((await on("2027-01-11")).reasons, []);
});
