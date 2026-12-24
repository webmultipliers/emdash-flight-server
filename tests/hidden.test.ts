/** A sponsor a reader asked their browser not to show: another ad shows instead, only where the site lets readers, and nothing says who asked. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { decide, MOST_HIDDEN, read } from "../src/flight/decide.ts";
import { outBy } from "../src/flight/engine.ts";
import { codeOf, replaceKey } from "../src/flight/key.ts";
import { add, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
type Shown = { keep: boolean; token?: string; sponsor?: string; fields?: { sponsored: string } };

/** Two sponsors in one placement, on a site that lets readers ask about an ad. */
async function hiding(why = true) {
	const its = await setUp();
	const { db, sqlite, site, placement } = its;
	if (why) await add(db, "sites", { why: true }, site);
	const sponsor = await add(db, "sponsors", { name: "Contoso" });
	const creative = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Contoso",
		desc: "Backups.",
		ctatext: "Look",
		url: "https://contoso.example/",
	});
	const order = await add(db, "orders", {
		sponsor_id: String(sponsor),
		kind: "paid",
		status: "authorized",
		payment: "",
		starts: "2027-01-01",
		ends: "2027-01-31",
	});
	const flight = await add(db, "flights", {
		order_id: String(order),
		creative_id: String(creative),
		placement_id: String(placement),
		tier: "paid",
		share: 1,
		starts: "2027-01-01",
		ends: "",
	});
	const waits: Promise<unknown>[] = [];
	const ask = async (hidden?: unknown, more: { token?: string; random?: number; bot?: boolean } = {}) => {
		const answer = await decide(
			db,
			{ v: 1, site: "shop", placements: [{ id: "top", token: more.token ?? "" }], ...(hidden !== undefined && { hidden }) },
			ORIGIN,
			NOW,
			(wait) => waits.push(wait),
			() => more.random ?? 0,
			more.bot,
		);
		await Promise.all(waits);
		return answer?.placements[0] as Shown;
	};
	const tally = () =>
		sqlite
			.prepare("SELECT day, flight_id, times FROM hidden_totals ORDER BY flight_id")
			.all()
			.map((one) => ({ ...one }));
	return { ...its, other: { sponsor, flight }, ask, tally };
}

test("what a browser says is hidden is a short list of the names it was given", () => {
	const body = { v: 1, site: "shop", placements: [{ id: "top" }] };
	const code = "0123456789abcdef";
	assert.deepEqual(read(body)?.hidden, []);
	assert.deepEqual(read({ ...body, hidden: [code, 7, "Northwind", "0123", { code }, code.toUpperCase()] })?.hidden, [code]);
	assert.deepEqual(read({ ...body, hidden: "all" })?.hidden, []);
	assert.equal(read({ ...body, hidden: Array(500).fill(code) })?.hidden.length, MOST_HIDDEN);
});

test("a hidden sponsor's ad doesn't show, and the other one does", async () => {
	const { db, ask, tally, ids, other } = await hiding();
	const first = await ask();
	assert.equal(first.fields?.sponsored, "Northwind");
	assert.match(first.sponsor ?? "", /^[0-9a-f]{16}$/);
	assert.equal(first.sponsor, await codeOf(db, ids.sponsor));
	assert.notEqual(first.sponsor, await codeOf(db, other.sponsor));
	assert.deepEqual(tally(), []);

	for (const random of [0, 0.3, 0.6, 0.99]) assert.equal((await ask([first.sponsor], { random })).fields?.sponsored, "Contoso");
	assert.deepEqual(tally(), [{ day: "2027-01-10", flight_id: ids.flight, times: 4 }]);

	// With both hidden the placement stays empty, and a name nobody has changes nothing.
	assert.deepEqual(await ask([first.sponsor, await codeOf(db, other.sponsor)]), { keep: false });
	assert.equal((await ask(["f".repeat(16)])).fields?.sponsored, "Northwind");
	// A bot's request is answered the same and counted nowhere.
	await ask([first.sponsor], { bot: true });
	assert.deepEqual(
		tally().map((one) => one.times),
		[5, 1],
	);
});

test("an ad on the page goes when its sponsor is hidden", async () => {
	const { ask } = await hiding();
	const first = await ask();
	assert.deepEqual(await ask(undefined, { token: first.token }), { keep: true });
	const next = await ask([first.sponsor], { token: first.token });
	assert.equal(next.keep, false);
	assert.equal(next.fields?.sponsored, "Contoso");
});

test("a sponsor keeps its name when the signing key is replaced", async () => {
	const { db, ask } = await hiding();
	const first = await ask();
	await replaceKey(db, NOW, false);
	assert.equal((await ask()).sponsor, first.sponsor);
	assert.equal((await ask([first.sponsor])).fields?.sponsored, "Contoso");
});

test("a site that didn't turn it on gives no names and hears none", async () => {
	const { db, ask, tally, ids } = await hiding(false);
	const first = await ask();
	assert.equal("sponsor" in first, false);
	assert.equal((await ask([await codeOf(db, ids.sponsor)])).fields?.sponsored, "Northwind");
	assert.deepEqual(tally(), []);
});

test("nothing kept says who asked", async () => {
	const { sqlite, ask } = await hiding();
	await ask([(await ask()).sponsor]);
	assert.deepEqual(
		(sqlite.prepare("SELECT name FROM pragma_table_info('hidden_totals')").all() as { name: string }[]).map((one) => one.name),
		["day", "site_id", "flight_id", "times"],
	);
});

test("a reader's choice is the last reason, so it is only counted where the ad could have shown", () => {
	const flight = {
		id: 1,
		creative: 1,
		tier: "paid",
		share: 1,
		voice: 0,
		starts: "2027-01-01",
		ends: "",
		problems: [],
		rules: { pages: [], except: [], devices: ["phone"], countries: [], size: "" },
		owner: { sponsor: 7, categories: [], whole: false },
	} as unknown as Parameters<typeof outBy>[0];
	const visit = { keys: [], device: "desktop", sizes: [], hidden: [7] };
	assert.equal(outBy(flight, "2027-01-10", visit), "device");
	assert.equal(outBy(flight, "2027-01-10", { ...visit, device: "phone" }), "hidden");
	assert.equal(outBy(flight, "2027-01-10", { ...visit, device: "phone", hidden: [8] }), null);
});
