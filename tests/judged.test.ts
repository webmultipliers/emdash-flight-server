/** What an hour's look at the counts sets aside, and how it is put back. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { LEARNS, wayOf } from "../src/flight/crowd.ts";
import { count, purge } from "../src/flight/count.ts";
import { asides, forgetCrowds, judgeCrowds, putBack } from "../src/flight/judged.ts";
import { readAsked, report } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { ACTOR, d1, everything, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
const HOST = 16509;
const HOUR = Math.floor(NOW / 3600);
/** When the hour of NOW is looked at. */
const LOOK = (HOUR + 2) * 3600 + 60;

/** Two weeks of a placement whose readers come from three networks, and an hour with some of them and a program beside them. */
async function world({ weeks = 2, readers = 30, program = 200 } = {}) {
	const its = await setUp();
	const { db, sqlite, placement, shows } = its;
	const [seen, unseen, slow] = [wayOf(2, true, false), wayOf(2, false, false), wayOf(9, true, false)];
	const add = sqlite.prepare("INSERT INTO crowds VALUES (?, ?, ?)");
	for (let ago = 1; ago <= weeks * LEARNS; ago++) {
		const crowd = [701, 702, 703].map((network, at) => [network, seen, 4 + ((ago + at) % 5), unseen, 3 + ((ago * at) % 4), slow, 1 + (ago % 3)]);
		add.run(placement, HOUR - ago, JSON.stringify(crowd));
	}
	const tokens: { reader: string[]; program: string[] } = { reader: [], program: [] };
	const one = async (events: string[], network: number, after = 2) => {
		const { token } = (await shows()) as { token: string };
		await count(db, { v: 1, token, events }, ORIGIN, NOW + after, false, network);
		return token;
	};
	for (let at = 0; at < readers; at++) tokens.reader.push(await one(at % 3 === 0 ? ["served"] : ["served", "seen"], 701 + (at % 3), at % 7 === 0 ? 9 : 2));
	for (let at = 0; at < program; at++) tokens.program.push(await one(["served", "seen", "click"], HOST));
	const total = (table = "totals") => ({
		...(sqlite
			.prepare(`SELECT COALESCE(SUM(served), 0) AS served, COALESCE(SUM(seen), 0) AS seen, COALESCE(SUM(clicks), 0) AS clicks FROM ${table}`)
			.get() as object),
	});
	const letters = () => (sqlite.prepare("SELECT subject FROM alerts").all() as { subject: string }[]).map((x) => x.subject);
	const aside = () => asides(db, "2027-01-01", "2027-01-31");
	return { ...its, tokens, total, letters, aside, one };
}

test("what one network brings out of proportion is taken out of every count, and the readers stay", async () => {
	const { db, sqlite, total, aside, tokens } = await world();
	assert.deepEqual(total(), { served: 230, seen: 220, clicks: 200 });
	await judgeCrowds(db, LOOK - 3600);
	assert.deepEqual(await aside(), [], "an hour is looked at once its pages had time to say what became of the ads");
	await judgeCrowds(db, LOOK);
	const [found, ...others] = await aside();
	assert.equal(others.length, 0);
	assert.deepEqual([found.networks, found.came, found.back, found.placement], [[HOST], 200, 0, "Top"]);
	assert.ok(found.served >= 198 && found.served <= 200, `${found.served} of 200`);
	const left = { served: 230 - found.served, seen: 220 - found.seen, clicks: 200 - found.clicks };
	assert.deepEqual(total(), left);
	assert.deepEqual({ ...sqlite.prepare("SELECT SUM(hosted) AS hosted FROM totals").get() }, { hosted: 200 - found.served });
	assert.deepEqual({ ...sqlite.prepare("SELECT reason, refused FROM refused").get() }, { reason: "unlike", refused: found.served });

	// Another look finds nothing new, and what else is said of them isn't counted.
	await judgeCrowds(db, LOOK);
	for (const token of tokens.program.slice(0, 20)) await count(db, { v: 1, token, events: ["served", "seen", "click"] }, ORIGIN, LOOK, false, HOST);
	assert.deepEqual(total(), left);
	// A reader who sees and clicks an ad late still counts.
	await count(db, { v: 1, token: tokens.reader[0], events: ["served", "seen", "click"] }, ORIGIN, LOOK);
	assert.deepEqual(total(), { served: left.served, seen: left.seen + 1, clicks: left.clicks + 1 });
});

test("the operator gets one email, a list in Reports and a way to put them back", async () => {
	const { db, sqlite, total, aside, letters, placement } = await world();
	const before = total();
	await judgeCrowds(db, LOOK);
	assert.equal(letters().filter((one) => /don’t look like your readers in Top on Shop/.test(one)).length, 1);
	const drawn = async () =>
		JSON.stringify(
			screen(
				{ view: "reports" },
				await everything(db),
				{ changes: [], days: [], images: [], report: await report(db, readAsked({}, "2027-01-10")) },
				"https://ads.example",
				LOOK,
			),
		);
	assert.match(await drawn(), /Set aside.*AS16509.*put-back/);
	const [{ id }] = await aside();
	await assert.rejects(putBack(db, id, ACTOR, LOOK, [999]), /isn’t there/);
	await putBack(db, id, ACTOR, LOOK);
	assert.deepEqual(total(), before);
	assert.equal(sqlite.prepare("SELECT SUM(refused) AS refused FROM refused").get()?.refused, 0);
	await assert.rejects(putBack(db, id, ACTOR, LOOK), /already/);
	assert.deepEqual(total(), before);
	assert.doesNotMatch(await drawn(), /put-back/);
	assert.match(String(sqlite.prepare("SELECT what FROM changes WHERE record = 'placement' ORDER BY id DESC").get()?.what), /Put back/);
	// The placement knows such readers from now on.
	const kept = sqlite.prepare("SELECT crowd FROM crowds WHERE placement_id = ? AND hour = ?").get(placement, HOUR) as { crowd: string };
	assert.match(kept.crowd, /\[16509,\d+,200\]/);
});

test("days that were added up already get back what is put back", async () => {
	const { db, sqlite, aside, flight, creative, site } = await world();
	await judgeCrowds(db, LOOK);
	const [{ id, served }] = await aside();
	sqlite.exec("INSERT INTO meta (key, value) VALUES ('summed', '2027-01-10') ON CONFLICT DO UPDATE SET value = excluded.value");
	sqlite.exec(`INSERT INTO sums (flight_id, creative_id, site_id, served) VALUES (${flight}, ${creative}, ${site}, 10), (${flight}, ${creative}, 99, 7)`);
	await putBack(db, id, ACTOR, LOOK);
	const sums = sqlite.prepare("SELECT served FROM sums ORDER BY site_id").all();
	assert.deepEqual(
		sums.map((one) => one.served),
		[10 + served, 7],
	);
});

test("a tool shows them and puts them back", async () => {
	const { db, total, aside } = await world();
	const before = total();
	await judgeCrowds(db, LOOK);
	const run = (input: object) => TOOLS.set_aside.run({ db, actor: { ...ACTOR, via: "mcp" }, now: LOOK } as never, input as never);
	const { rows } = (await run({ do: "look" })) as { rows: { aside_id: number; put_back: boolean; came: number }[] };
	assert.deepEqual([rows.length, rows[0].came, rows[0].put_back], [1, 200, false]);
	await assert.rejects(run({ do: "put_back" }) as Promise<unknown>, /aside_id/);
	await run({ do: "put_back", aside_id: rows[0].aside_id });
	assert.deepEqual(total(), before);
	assert.ok((await aside())[0].back > 0);
});

test("nothing is set aside before a placement has a week behind it, nor when only its readers came", async () => {
	for (const how of [{ weeks: 0 }, { weeks: 0.9 }, { program: 0 }]) {
		const { db, total, aside, sqlite, placement } = await world(how);
		const before = total();
		await judgeCrowds(db, LOOK);
		assert.deepEqual([await aside(), total()], [[], before], JSON.stringify(how));
		assert.ok(sqlite.prepare("SELECT 1 FROM crowds WHERE placement_id = ? AND hour = ?").get(placement, HOUR), "the hour is remembered");
	}
});

test("a look that fails half way changes nothing, and the next one does it all", async () => {
	const looked = async (failing: number) => {
		const { sqlite, total, aside, letters } = await world({ readers: 12, program: 60 });
		let left = failing;
		const db = d1(sqlite, (text) => {
			if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(text) && --left === 0) throw new Error("D1_ERROR: refused by the test");
		});
		const failed = await judgeCrowds(db, LOOK).then(
			() => false,
			() => true,
		);
		await judgeCrowds(d1(sqlite), LOOK);
		return { failed, came: [total(), (await aside()).length, letters().length] };
	};
	const { came: should } = await looked(0);
	assert.deepEqual(should.slice(1), [1, 1]);
	for (let at = 1; ; at++) {
		const { failed, came } = await looked(at);
		assert.deepEqual(came, should, `write ${at} failed`);
		if (!failed) return assert.ok(at > 6);
	}
});

test("hours nothing is compared with any more are forgotten", async () => {
	const { db, sqlite } = await world({ readers: 1, program: 0 });
	const kept = () => sqlite.prepare("SELECT COUNT(*) AS n FROM crowds").get()?.n;
	await forgetCrowds(db, NOW);
	assert.equal(kept(), 2 * LEARNS);
	await forgetCrowds(db, NOW + 86400 * 20);
	assert.equal(kept(), 0);
	await purge(db, NOW);
});

test("a flood that brings one view from each network is taken out as well", async () => {
	const { db, one, total, aside, letters } = await world({ program: 0 });
	for (let at = 0; at < 400; at++) await one(["served", "seen", "click"], 5000 + at);
	await judgeCrowds(db, LOOK);
	const [found, ...others] = await aside();
	assert.deepEqual([found.networks, others], [[], []]);
	assert.ok(found.served > 380 && found.served <= 402, `${found.served} of 400`);
	assert.deepEqual((total() as { served: number }).served, 430 - found.served);
	assert.equal(letters().length, 1);
	await putBack(db, found.id, ACTOR, LOOK);
	assert.equal((total() as { served: number }).served, 430);
});
