/** Several ads in one flight. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { adsOf, readMore, writeMore } from "../src/flight/ads.ts";
import { renew } from "../src/flight/billing.ts";
import { count } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { adOf, type Candidate, type Contender, explain, inTurn } from "../src/flight/engine.ts";
import { inspect } from "../src/flight/inspect.ts";
import { type AdDid, adsDid, report } from "../src/flight/report.ts";
import { linksOf, setLink } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { loadOrder } from "../src/flight/load.ts";
import { LIFE } from "../src/flight/tokens.ts";
import { remove, standing } from "../src/flight/store.ts";
import { everything, ACTOR, add, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
const VISIT = { keys: [], device: "phone", sizes: ["320x50", "300x250"] };

/** The usual flight with a second ad, which shows once for each three times of the first. */
async function two(more = 1, turns = 3) {
	const it = await setUp();
	const second = await add(it.db, "creatives", {
		sponsor_id: String(it.sponsor),
		sponsored: "Northwind",
		desc: "Free migration.",
		ctatext: "Move",
		url: "https://northwind.example/move",
	});
	await add(it.db, "flights", { turns: String(turns), more: `${second}:${more}` }, it.flight);
	const ask = (random: number, placements: { id: string; token?: string }[] = [{ id: "top" }], shown: string[] = []) =>
		decide(it.db, { v: 1, site: "shop", placements, shown }, ORIGIN, NOW, undefined, () => random);
	return { ...it, second, ask };
}

type Answered = { keep: boolean; token: string; fields: { desc: string } };
const first = (answer: Awaited<ReturnType<typeof decide>>) => answer?.placements[0] as Answered;

const ad = (creative: number, turns = 1, size = "", problems: string[] = []): Contender => ({ creative, turns, size, problems });
const flight = (id: number, ads: Contender[], some: Partial<Candidate> = {}): Candidate => ({
	id,
	order: id,
	creative: ads[0].creative,
	ads,
	tier: "paid",
	voice: 0,
	share: 1,
	starts: "",
	ends: "",
	rules: { pages: [], except: [], devices: [], size: "" },
	spent: null,
	problems: [],
	...some,
});

test("the other ads are read as they are typed", () => {
	assert.equal(writeMore(readMore(" 15:2, 18 ") ?? []), "15:2,18:1");
	assert.deepEqual(["15:0", "15:101", "x", "1:2:3"].map(readMore), [null, null, null, null]);
	assert.deepEqual(adsOf({ creative_id: 4, turns: 3, more: "15:2" }), [
		{ creative: 4, turns: 3 },
		{ creative: 15, turns: 2 },
	]);
});

test("more ads never change what a flight gets", () => {
	const alone = [flight(1, [ad(11)], { voice: 25 }), flight(2, [ad(21)]), flight(3, [ad(31)])];
	const several = [flight(1, [ad(11), ad(12, 5), ad(13)], { voice: 25 }), flight(2, [ad(21), ad(22)]), flight(3, [ad(31)])];
	assert.deepEqual(explain(several, "", VISIT).chances, explain(alone, "", VISIT).chances);
	// One steps aside only when the page shows all of its ads.
	assert.equal(explain(several, "", VISIT, [21]).reasons.get(2), "in");
	assert.equal(explain(several, "", VISIT, [21, 22]).reasons.get(2), "shown");
});

test("ads take turns as often as they were given, and not twice on one page while others remain", () => {
	const one = flight(1, [ad(11, 3), ad(12)]);
	const drawn = Array.from({ length: 100 }, (_, index) => adOf(one, VISIT, [], () => index / 100));
	assert.equal(drawn.filter((id) => id === 11).length, 75);
	assert.equal(
		adOf(one, VISIT, [11], () => 0),
		12,
	);
	assert.equal(
		adOf(one, VISIT, [11, 12], () => 0),
		11,
	);
});

test("an ad with a problem or without room leaves its turns to the others", () => {
	const ids = (one: Candidate) => inTurn(one, VISIT).map((each) => each.creative);
	assert.deepEqual(ids(flight(1, [ad(11, 1, "", ["Broken."]), ad(12)])), [12]);
	assert.deepEqual(ids(flight(1, [ad(11, 1, "728x90"), ad(12, 1, "300x250"), ad(13, 1, "320x50")])), [13]);
	assert.equal(explain([flight(1, [ad(11, 1, "", ["Broken."]), ad(12)])], "", VISIT).reasons.get(1), "in");
	assert.equal(explain([flight(1, [ad(11, 1, "", ["Broken."])])], "", VISIT).reasons.get(1), "invalid");
	assert.equal(explain([flight(1, [ad(11, 1, "728x90")])], "", VISIT).reasons.get(1), "size");
});

test("a decision answers with one of the ads, and one that shows stays", async () => {
	const { ask, db, flight: id, second } = await two();
	assert.equal(first(await ask(0.74)).fields.desc, "Managed hosting.");
	const drawn = first(await ask(0.75));
	assert.equal(drawn.fields.desc, "Free migration.");
	assert.equal(first(await ask(0, [{ id: "top", token: drawn.token }])).keep, true);
	assert.equal(first(await ask(0, undefined, [drawn.token])).fields.desc, "Managed hosting.");
	// Taken out, it leaves the page.
	await add(db, "flights", { more: "" }, id);
	const after = first(await ask(0, [{ id: "top", token: drawn.token }]));
	assert.deepEqual([after.keep, after.fields.desc], [false, "Managed hosting."]);
	assert.equal((await everything(db)).flights[0].turns, 1);
	await remove(db, "creatives", second, ACTOR, NOW);
});

test("each ad's results are told apart, and add up to the flight's", async () => {
	const { ask, db, sqlite, creative, second, sponsor, order, flight: id } = await two(1, 1);
	const show = async (random: number, events: string[]) => {
		const { token } = first(await ask(random));
		await count(db, { v: 1, token, events: ["served"] }, ORIGIN, NOW + 2);
		await count(db, { v: 1, token, events }, ORIGIN, NOW + 3);
		await count(db, { v: 1, token, events }, ORIGIN, NOW + 4);
	};
	await show(0.9, ["seen", "click"]);
	await show(0, ["seen"]);
	await show(0, ["served"]);
	await show(0.9, ["seen"]);
	const did = (await adsDid(db, "flight", id).all<AdDid>()).results.map((one) => ({ ...one }));
	assert.deepEqual(did, [
		{ creative_id: creative, served: 2, seen: 1, clicks: 0, loads: 0, mail_clicks: 0 },
		{ creative_id: second, served: 2, seen: 2, clicks: 1, loads: 0, mail_clicks: 0 },
	]);
	assert.deepEqual(
		(await adsDid(db, "order", order).all<AdDid>()).results.map((one) => ({ ...one })),
		did,
	);
	const { rows } = await report(db, { sponsor, from: "2027-01-01", to: "2027-01-31" });
	assert.deepEqual(rows.map((one) => [one.message, one.served, one.seen, one.clicks]).sort(), [
		["Free migration.", 2, 2, 1],
		["Managed hosting.", 2, 1, 0],
	]);
	const [whole] = (await everything(db)).flights;
	assert.deepEqual([whole.served, whole.seen, whole.clicks], [4, 3, 1]);
	// Only what wasn't the day's first ad is written twice.
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM ad_totals").get()?.n, 1);
	await assert.rejects(remove(db, "creatives", creative, ACTOR, NOW), /in use/);
});

test("a page left open for more than a day gets an ad that counts again", async () => {
	const { db } = await two();
	const ask = (now: number, token = "") => decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, ORIGIN, now, undefined, () => 0);
	const { token } = first(await ask(NOW));
	assert.equal(first(await ask(NOW + LIFE, token)).keep, true);
	const next = first(await ask(NOW + LIFE + 1, token));
	assert.equal(next.keep, false);
	assert.ok(next.token && next.token !== token);
});

test("one ad that can't show is named, and the flight stays live", async () => {
	const { db, state, second, creative, ask } = await two();
	await add(db, "creatives", { desc: "" }, creative);
	const now = await state();
	assert.deepEqual([now.state, now.some, now.problems.length], ["Live", true, 1]);
	assert.match(now.problems[0], new RegExp(`^Ad #${creative}: `));
	assert.equal(first(await ask(0)).fields.desc, "Free migration.");
	await add(db, "creatives", { desc: "" }, second);
	assert.deepEqual([(await state()).state, (await state()).some, "token" in first(await ask(0))], ["Not running", false, false]);
});

test("a save refuses ads that don't belong, and an ad in a flight keeps its sponsor", async () => {
	const { db, flight: id, creative, second } = await two();
	const other = await add(db, "sponsors", { name: "Contoso" });
	const theirs = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Hi.", ctatext: "Go", url: "https://contoso.example/" });
	await assert.rejects(add(db, "flights", { more: `${theirs}:1` }, id), /one sponsor/);
	await assert.rejects(add(db, "flights", { more: `${creative}:1` }, id), /once/);
	await assert.rejects(add(db, "flights", { more: "99:1" }, id), /no creative 99/);
	await assert.rejects(add(db, "flights", { more: "2:x" }, id), /turns/);
	await assert.rejects(add(db, "creatives", { sponsor_id: String(other) }, second), /used by a flight/);
	await assert.rejects(remove(db, "creatives", second, ACTOR, NOW), /in use/);
});

test("a renewal, an order's own page and a tested request have every ad", async () => {
	const { db, order, creative, second } = await two();
	const { id } = await renew(db, order, { starts: "2027-02-01", free: false }, ACTOR, NOW);
	const copy = (await everything(db)).flights.find((one) => one.order_id === id);
	assert.deepEqual([copy?.creative_id, copy?.turns, copy?.more], [creative, 3, `${second}:1`]);
	const its = await loadOrder(db, order);
	assert.deepEqual(its.creatives.map((one) => one.id).sort(), [creative, second]);
	assert.equal(standing(its.flights[0], its, NOW).state, "Live");
	const tested = await inspect(db, await everything(db), {}, NOW);
	assert.deepEqual(tested?.flights.find((one) => one.chance === 1)?.ads, [
		{ creative, part: 0.75 },
		{ creative: second, part: 0.25 },
	]);
});

test("a sponsor sees what each ad did, on the page that is theirs to pass on", async () => {
	const { ask, db, order } = await two(1, 1);
	for (const random of [0, 0.9, 0.9]) await count(db, { v: 1, token: first(await ask(random)).token, events: ["served"] }, ORIGIN, NOW + 2);
	await setLink(db, order, "results", true, ACTOR, NOW);
	const { results } = await linksOf(db, order);
	const page = await (await orderPage(new Request(`https://ads.example/results/${results}`), db, "results", String(results), async () => false, NOW)).text();
	assert.match(page, /<th scope="row">Managed hosting\.<\/th><td>1<\/td>/);
	assert.match(page, /<th scope="row">Free migration\.<\/th><td>2<\/td>/);
});
