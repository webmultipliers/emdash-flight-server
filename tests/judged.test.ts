/** What an hour's look at the counts flags, and what the operator says of it. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { LEARNS, noSums, tally, WAYS, wayOf } from "../src/flight/crowd.ts";
import { count, purge } from "../src/flight/count.ts";
import { asides, forgetCrowds, judgeCrowds, say } from "../src/flight/judged.ts";
import { readAsked, report } from "../src/flight/report.ts";
import type { Rules } from "../src/flight/rules.ts";
import { screen } from "../src/flight/screens.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { ACTOR, d1, everything, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
const HOST = 16509;
const HOUR = Math.floor(NOW / 3600);
/** When the hour of NOW is looked at. */
const LOOK = (HOUR + 2) * 3600 + 60;

/** The sums of some hours, as they are kept. */
function summed(crowds: string[]): string {
	const sums = noSums();
	for (const crowd of crowds)
		tally(
			sums,
			new Map(
				(JSON.parse(crowd) as number[][]).map(([network, ...counts]) => {
					const ways = new Array(WAYS).fill(0);
					for (let at = 0; at < counts.length; at += 2) ways[counts[at]] = counts[at + 1];
					return [network, ways];
				}),
			),
		);
	return JSON.stringify({
		...sums,
		of: [...sums.of].map(([network, one]) => [network, one.squared, one.beside, ...one.ways.flatMap((many, way) => (many > 0 ? [way, many] : []))]),
	});
}

/** Two weeks of a placement whose readers come from three networks, and an hour with some of them and a program beside them. */
async function world({ weeks = 2, readers = 30, program = 200, rules = {} as Partial<Rules> } = {}) {
	const its = await setUp();
	const { db, sqlite, placement, shows } = its;
	const [seen, unseen, slow] = [wayOf(2, true, false), wayOf(2, false, false), wayOf(9, true, false)];
	sqlite.prepare("INSERT INTO traffic_rules (site_id, rules) VALUES (0, ?)").run(JSON.stringify({ hosting: "count", ...rules }));
	const add = sqlite.prepare("INSERT INTO crowds (placement_id, hour, came, crowd) VALUES (?, ?, ?, ?)");
	for (let ago = 1; ago <= weeks * LEARNS; ago++) {
		const crowd = [701, 702, 703].map((network, at) => [network, seen, 4 + ((ago + at) % 5), unseen, 3 + ((ago * at) % 4), slow, 1 + (ago % 3)]);
		add.run(
			placement,
			HOUR - ago,
			crowd.reduce((so, one) => so + one[2] + one[4] + one[6], 0),
			JSON.stringify(crowd),
		);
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

const look = (db: D1Database) =>
	TOOLS.set_aside.run.bind(null, { db, actor: { ...ACTOR, via: "mcp" }, now: LOOK } as never) as (
		input: object,
	) => Promise<{ result: string; rows: { aside_id: number; came: number; now: string }[] }>;

test("what one network brings out of proportion is flagged and counts until the operator takes it out", async () => {
	const { db, sqlite, total, aside, tokens } = await world();
	const before = total();
	assert.deepEqual(before, { served: 230, seen: 220, clicks: 200 });
	await judgeCrowds(db, LOOK - 3600);
	assert.deepEqual(await aside(), [], "an hour is looked at once its pages had time to say what became of the ads");
	await judgeCrowds(db, LOOK);
	const [found, ...others] = await aside();
	assert.equal(others.length, 0);
	assert.deepEqual([found.networks, found.came, found.out, found.back, found.placement], [[HOST], 200, 0, 0, "Top"]);
	assert.ok(found.served >= 198 && found.served <= 200, `${found.served} of 200`);
	assert.deepEqual(total(), before, "nothing leaves the counts by itself");
	assert.equal((await everything(db)).has.flagged, found.served);

	await say(db, found.id, "out", ACTOR, LOOK);
	const left = { served: 230 - found.served, seen: 220 - found.seen, clicks: 200 - found.clicks };
	assert.deepEqual(total(), left);
	assert.deepEqual({ ...sqlite.prepare("SELECT SUM(hosted) AS hosted FROM totals").get() }, { hosted: 200 - found.served });
	assert.deepEqual({ ...sqlite.prepare("SELECT reason, refused FROM refused").get() }, { reason: "unlike", refused: found.served });
	assert.equal((await everything(db)).has.flagged, 0);
	await assert.rejects(say(db, found.id, "out", ACTOR, LOOK), /already/);

	// Another look finds nothing new, and what is said of them again isn't counted.
	await judgeCrowds(db, LOOK);
	for (const token of tokens.program.slice(0, 20)) await count(db, { v: 1, token, events: ["served", "seen", "click"] }, ORIGIN, LOOK, false, HOST);
	assert.deepEqual(total(), left);
	// A reader who sees and clicks an ad late still counts.
	await count(db, { v: 1, token: tokens.reader[0], events: ["served", "seen", "click"] }, ORIGIN, LOOK);
	assert.deepEqual(total(), { served: left.served, seen: left.seen + 1, clicks: left.clicks + 1 });
});

test("the operator gets one email and a list in Reports, and can take them out and put them back", async () => {
	const { db, sqlite, total, aside, letters, placement } = await world();
	const before = total();
	await judgeCrowds(db, LOOK);
	assert.equal(letters().filter((one) => /don’t look like your readers in Top on Shop/.test(one)).length, 1);
	const drawn = async (view = "reports") =>
		JSON.stringify(
			screen(
				{ view } as never,
				await everything(db),
				{ changes: [], days: [], images: [], report: await report(db, readAsked({}, "2027-01-10")) },
				"https://ads.example",
				LOOK,
			),
		);
	assert.match(await drawn(), /Flagged views.*AS16509.*take-out.*are-readers/);
	assert.match(await drawn(), /"from":"A hosting company’s network \(AS16509\)","came":200,"usual":\d/);
	assert.match(await drawn("overview"), /flagged in the last/);
	const [{ id }] = await aside();
	await assert.rejects(say(db, id, "out", ACTOR, LOOK, [999]), /isn’t there/);
	await say(db, id, "out", ACTOR, LOOK);
	assert.match(await drawn(), /"out":"Taken out".*Put back/);
	assert.match(await drawn(), /199 views go back in the counts\. The server takes readers like them/);
	assert.doesNotMatch(await drawn(), /take-out/);
	await say(db, id, "readers", ACTOR, LOOK);
	assert.deepEqual(total(), before);
	assert.equal(sqlite.prepare("SELECT SUM(refused) AS refused FROM refused").get()?.refused, 0);
	for (const what of ["out", "readers"] as const) await assert.rejects(say(db, id, what, ACTOR, LOOK), /already/);
	assert.deepEqual(total(), before);
	assert.doesNotMatch(await drawn(), /are-readers/);
	assert.match(await drawn(), /"out":"Counted","back":"Yes"/);
	assert.match(String(sqlite.prepare("SELECT what FROM changes WHERE record = 'placement' ORDER BY id DESC").get()?.what), /put them back/);
	// The placement knows such readers from now on.
	const kept = sqlite.prepare("SELECT crowd FROM crowds WHERE placement_id = ? AND hour = ?").get(placement, HOUR) as { crowd: string };
	assert.match(kept.crowd, /\[16509,\d+,200\]/);
});

test("views that are said to be readers right away were never out of the counts", async () => {
	const { db, sqlite, total, aside } = await world();
	const before = total();
	await judgeCrowds(db, LOOK);
	await say(db, (await aside())[0].id, "readers", ACTOR, LOOK);
	assert.deepEqual(total(), before);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM refused").get()?.n, 0);
	assert.match(String(sqlite.prepare("SELECT what FROM changes WHERE record = 'placement' ORDER BY id DESC").get()?.what), /were readers$/);
});

test("days that were added up already change with what is taken out and put back", async () => {
	const { db, sqlite, aside, flight, creative, site } = await world();
	await judgeCrowds(db, LOOK);
	const [{ id, served }] = await aside();
	sqlite.exec("INSERT INTO meta (key, value) VALUES ('summed', '2027-01-10') ON CONFLICT DO UPDATE SET value = excluded.value");
	sqlite.exec(`INSERT INTO sums (flight_id, creative_id, site_id, served) VALUES (${flight}, ${creative}, ${site}, 500), (${flight}, ${creative}, 99, 7)`);
	const sums = () =>
		sqlite
			.prepare("SELECT served FROM sums ORDER BY site_id")
			.all()
			.map((one) => one.served);
	await say(db, id, "out", ACTOR, LOOK);
	assert.deepEqual(sums(), [500 - served, 7]);
	await say(db, id, "readers", ACTOR, LOOK);
	assert.deepEqual(sums(), [500, 7]);
});

test("a tool shows them, takes them out and puts them back", async () => {
	const { db, total } = await world();
	const before = total();
	await judgeCrowds(db, LOOK);
	const run = look(db);
	const seen = async () => (await run({ do: "look" })).rows;
	const [one, ...others] = await seen();
	assert.deepEqual([others.length, one.came, one.now], [0, 200, "flagged, and counted"]);
	await assert.rejects(run({ do: "take_out" }), /aside_id/);
	assert.match((await run({ do: "take_out", aside_id: one.aside_id })).result, /out of the counts/);
	assert.notDeepEqual(total(), before);
	assert.equal((await seen())[0].now, "taken out");
	assert.match((await run({ do: "are_readers", aside_id: one.aside_id })).result, /count as readers/);
	assert.deepEqual(total(), before);
	assert.equal((await seen())[0].now, "readers");
});

test("a new placement is compared with the busiest one of its website", async () => {
	for (const program of [200, 0]) {
		const { db, sqlite, placement, aside } = await world({ program });
		// Everything it had was another placement's of the same website, and what came in this hour is its first.
		const other = Number(sqlite.prepare("SELECT MAX(id) + 1 AS id FROM placements").get()?.id);
		const columns = (sqlite.prepare("SELECT name FROM pragma_table_info('placements') WHERE name <> 'id'").all() as { name: string }[]).map((one) =>
			one.name === "name" ? "'Side'" : one.name === "key" ? "'side'" : one.name,
		);
		sqlite.exec(`INSERT INTO placements SELECT ${other}, ${columns.join(", ")} FROM placements WHERE id = ${placement}`);
		sqlite.exec(`UPDATE crowds SET placement_id = ${other}`);
		await judgeCrowds(db, LOOK);
		assert.equal((await aside()).length, 0, "without sums of the other there is nothing to compare with");
		sqlite.exec(`DELETE FROM crowds WHERE placement_id = ${placement}`);
		sqlite.exec("DELETE FROM crowd_sums; DELETE FROM meta WHERE key = 'judged'");
		const crowds = sqlite.prepare("SELECT crowd FROM crowds WHERE placement_id = ?").all(other) as { crowd: string }[];
		sqlite.prepare("INSERT INTO crowd_sums (placement_id, hour, sums) VALUES (?, ?, ?)").run(other, HOUR - 1, summed(crowds.map((one) => one.crowd)));
		await judgeCrowds(db, LOOK);
		assert.deepEqual(
			(await aside()).map((one) => [one.placement_id, one.networks]),
			program > 0 ? [[placement, [HOST]]] : [],
		);
	}
});

test("nothing is flagged before the first placement of a website has a week behind it, nor when only its readers came", async () => {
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
		if (!failed) return assert.ok(at > 3);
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

test("a flood that brings one view from each network is flagged as well", async () => {
	const { db, one, total, aside, letters } = await world({ program: 0 });
	for (let at = 0; at < 400; at++) await one(["served", "seen", "click"], 5000 + at);
	await judgeCrowds(db, LOOK);
	const [found, ...others] = await aside();
	assert.deepEqual([found.networks, others], [[], []]);
	assert.ok(found.served > 380 && found.served <= 402, `${found.served} of 400`);
	assert.equal(letters().length, 1);
	await say(db, found.id, "out", ACTOR, LOOK);
	assert.deepEqual((total() as { served: number }).served, 430 - found.served);
	await say(db, found.id, "readers", ACTOR, LOOK);
	assert.equal((total() as { served: number }).served, 430);
});

test("an hour that nobody flagged teaches no more than twice what any before it had", async () => {
	const { db, sqlite, placement, one, aside } = await world({ program: 0 });
	// They do what its readers do, so nothing is flagged.
	for (let at = 0; at < 600; at++) await one(at % 3 === 0 ? ["served"] : ["served", "seen"], 701 + (at % 3), at % 7 === 0 ? 9 : 2);
	const most = Number(sqlite.prepare("SELECT MAX(came) AS most FROM crowds").get()?.most);
	await judgeCrowds(db, LOOK);
	assert.deepEqual(await aside(), []);
	const kept = sqlite.prepare("SELECT came, crowd FROM crowds WHERE placement_id = ? AND hour = ?").get(placement, HOUR) as { came: number; crowd: string };
	assert.ok(kept.came <= 2 * most && kept.came > 1.8 * most, `${kept.came} of 630, where the most was ${most}`);
	assert.equal((JSON.parse(kept.crowd) as number[][]).length, 3);
});

test("what the operator chose about flagged views is done: off, taken out right away, without an email, and networks that always count", async () => {
	const off = await world({ rules: { judging: false } });
	await judgeCrowds(off.db, LOOK);
	assert.deepEqual([await off.aside(), off.letters()], [[], []]);
	assert.ok(off.sqlite.prepare("SELECT 1 FROM crowds WHERE placement_id = ? AND hour = ?").get(off.placement, HOUR), "it still learns");

	const known = await world({ rules: { trusted: [HOST] } });
	await judgeCrowds(known.db, LOOK);
	assert.deepEqual(await known.aside(), []);

	const out = await world({ rules: { flagged: "out", emails: false } });
	const before = out.total();
	await judgeCrowds(out.db, LOOK);
	const [found] = await out.aside();
	assert.deepEqual([found.out > 0, out.letters()], [true, []]);
	assert.notDeepEqual(out.total(), before);
	assert.equal(out.sqlite.prepare("SELECT actor FROM changes WHERE record = 'placement' ORDER BY id DESC").get()?.actor, "Flight");
	await say(out.db, found.id, "readers", ACTOR, LOOK);
	await judgeCrowds(out.db, LOOK);
	assert.deepEqual(out.total(), before, "what the operator put back stays");
});

test("what is over a limit is flagged whatever it looks like, without a week behind it", async () => {
	const { db, sqlite, aside, letters } = await world({ weeks: 0, program: 0, rules: { placement_hour: 20 } });
	await judgeCrowds(db, LOOK);
	const [one, ...others] = await aside();
	assert.deepEqual([one.why, one.came, one.usual, one.served, others], ["limit", 30, 20, 10, []]);
	assert.deepEqual(letters(), ["More views than your limit in Top on Shop"]);
	assert.match(String(sqlite.prepare("SELECT text FROM alerts").get()?.text), /you set a limit of 20\./);
	await say(db, one.id, "out", ACTOR, LOOK);
	assert.deepEqual({ ...sqlite.prepare("SELECT reason, refused FROM refused").get() }, { reason: "over-hour", refused: 10 });
});

test("a network gives up what is over its own limit first, and the placement what is still over its", async () => {
	const { db, aside, letters } = await world({ weeks: 0, readers: 30, program: 60, rules: { network_hour: 50, placement_hour: 60 } });
	await judgeCrowds(db, LOOK);
	const found = (await aside()).map((one) => [one.why, one.networks, one.came, one.usual, one.served]).sort((a, b) => Number(a[4]) - Number(b[4]));
	assert.deepEqual(found, [
		["limit", [HOST], 60, 50, 10],
		["limit", [], 80, 60, 20],
	]);
	assert.equal(letters().length, 1, "one email a day for a placement");
	const page = JSON.stringify(
		screen(
			{ view: "reports" } as never,
			await everything(db),
			{ changes: [], days: [], images: [], report: await report(db, readAsked({}, "2027-01-10")) },
			"https://ads.example",
			LOOK,
		),
	);
	assert.match(page, /"from":"A hosting company’s network \(AS16509\), over your limit of 50","came":60,"usual":""/);
	assert.match(page, /"from":"Everywhere at once, over your limit of 60"/);
	assert.match(page, /10 views stay in the counts\. That can’t be undone\./);
});

test("an hour with more showings than one question to the database brings is looked at to its end", async () => {
	const { db, sqlite, aside } = await world();
	const { name } = sqlite.prepare("SELECT MIN(name) AS name FROM used_together").get() as { name: string };
	const add = sqlite.prepare("INSERT INTO used_together (name, tokens) VALUES (?, '')");
	// Rows of the same hour that say nothing, all of them before the ones that do.
	for (let one = 0; one < 2500; one++) add.run(`${(HOUR * 3600 - 1).toString(16).padStart(8, "0")}-${String(one).padStart(5, "0")}`);
	assert.ok((sqlite.prepare("SELECT MAX(name) AS name FROM used_together WHERE tokens = ''").get() as { name: string }).name < name);
	await judgeCrowds(db, LOOK);
	assert.deepEqual(
		(await aside()).map((one) => one.came),
		[200],
	);
});

test("what is taken out takes its clicks and its part of the time in view with it", async () => {
	const { db, sqlite, aside, total } = await world({ program: 200, readers: 0, weeks: 2 });
	sqlite.exec("UPDATE totals SET seconds = 1000, timed = 200");
	await judgeCrowds(db, LOOK);
	const [one] = await aside();
	const before = total() as Record<string, number>;
	const time = () => ({ ...sqlite.prepare("SELECT seconds, timed FROM totals").get() }) as { seconds: number; timed: number };
	assert.deepEqual([one.seen, one.clicks], [one.served, one.served], "each of them was seen and clicked");
	await say(db, one.id, "out", ACTOR, LOOK);
	assert.equal((total() as typeof before).clicks, before.clicks - one.clicks);
	const left = 1 - one.seen / before.seen;
	assert.ok(Math.abs(time().seconds - 1000 * left) <= 1 && Math.abs(time().timed - 200 * left) <= 1, JSON.stringify([time(), left]));
});

test("hours that were missed are looked at a few at a time, and none is left out", async () => {
	const { db, sqlite } = await world({ program: 0 });
	sqlite.exec(`INSERT INTO meta (key, value) VALUES ('judged', '${HOUR - 5}') ON CONFLICT DO UPDATE SET value = excluded.value`);
	const judged = () => Number(sqlite.prepare("SELECT value FROM meta WHERE key = 'judged'").get()?.value);
	const runs = [];
	for (let run = 0; run < 3; run++) {
		await judgeCrowds(db, LOOK);
		runs.push(judged() - HOUR);
	}
	assert.deepEqual(runs, [-2, 0, 0]);
});
