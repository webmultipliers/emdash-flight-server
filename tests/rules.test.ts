/** The operator's rules about whose views count: what each does to a view, how they are kept, and the page they are changed on. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { count } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { type Hour, overLimits, WAYS, without } from "../src/flight/crowd.ts";
import {
	barred,
	changed,
	DEFAULTS,
	dropRules,
	FATES,
	FLAGGED,
	inWords,
	isListed,
	readRules,
	type Rules,
	rulesOf,
	saveRules,
	type Sender,
	SURE,
} from "../src/flight/rules.ts";
import { screen } from "../src/flight/screens.ts";
import type { Values } from "../src/flight/store.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { add, ACTOR, everything, NOW, setUp } from "./helpers.ts";

const ORIGIN = "https://shop.example";
const isHost = (network: number) => network === 16509;
const why = (rules: Partial<Rules>, sender: Sender) => {
	const its = barred({ ...DEFAULTS, ...rules }, sender, isHost);
	return its && `${its.reason}${its.ads ? "" : ", no ads"}`;
};

test("an address is one of a list, by itself or in a range, of the old kind and the new", () => {
	for (const [address, one, is] of [
		["203.0.113.7", "203.0.113.7", true],
		["203.0.113.8", "203.0.113.7", false],
		["203.0.113.255", "203.0.113.0/24", true],
		["203.0.114.0", "203.0.113.0/24", false],
		["::ffff:203.0.113.7", "203.0.113.0/24", true],
		["2001:db8:0:0:0:0:0:1", "2001:db8::1", true],
		["2001:db8:1:2:ffff::9", "2001:db8:1:2::/64", true],
		["2001:db8:1:3::9", "2001:db8:1:2::/64", false],
		["2001:db8::1", "203.0.113.0/24", false],
		["", "203.0.113.0/24", false],
	] as const)
		assert.equal(isListed(address, [one]), is, `${address} in ${one}`);
});

test("who is left out, and why: an address or a browser first, and a network that always counts before the rest", () => {
	assert.equal(why({}, { network: 7922 }), null);
	assert.equal(why({}, { network: 16509 }), "hosting");
	assert.equal(why({ hosting: "none" }, { network: 16509 }), "hosting, no ads");
	assert.equal(why({ hosting: "count" }, { network: 16509 }), null);
	assert.equal(why({ trusted: [16509] }, { network: 16509 }), null);
	assert.equal(why({}, { automated: true }), "automated");
	assert.equal(why({ automated: "count" }, { automated: true }), null);
	assert.equal(why({ automated: "count" }, { automated: true, network: 16509 }), "hosting");
	assert.equal(why({ networks: [7922], blocked: "none" }, { network: 7922 }), "blocked, no ads");
	assert.equal(why({ countries: ["NL"] }, { country: "NL" }), "blocked");
	assert.equal(why({ countries: ["NL"], trusted: [5] }, { country: "NL", network: 5 }), null);
	assert.equal(why({ addresses: ["203.0.113.7"], trusted: [5] }, { address: "203.0.113.7", network: 5 }), "blocked");
	assert.equal(why({ agents: ["examplemonitor"] }, { agent: "Mozilla/5.0 ExampleMonitor/2" }), "blocked");
});

test("what is typed is read, and a mistake is named", () => {
	const rules = changed(DEFAULTS, {
		networks: "AS64500, 64501\nas 64500",
		addresses: "203.0.113.7, 2001:DB8::/32",
		countries: "nl, Belgium",
		agents: "ExampleMonitor",
		day_most: "10,000",
		click_after: "",
		judging: false,
	});
	assert.deepEqual(
		[rules.networks, rules.addresses, rules.countries, rules.agents, rules.day_most, rules.click_after, rules.judging, rules.hosting],
		[[64500, 64501], ["203.0.113.7", "2001:db8::/32"], ["NL", "BE"], ["examplemonitor"], 10000, 0, false, "out"],
	);
	for (const [values, said] of [
		[{ networks: "Amazon" }, /“Amazon” isn’t the number/],
		[{ addresses: "203.0.113" }, /“203.0.113” isn’t an address/],
		[{ addresses: "203.0.113.0/33" }, /isn’t an address/],
		[{ addresses: "0.0.0.0/0" }, /too large/],
		[{ countries: "Atlantis" }, /“Atlantis” isn’t a country/],
		[{ agents: "Moz" }, /4 to 100/],
		[{ agents: "Mozilla" }, /every browser/],
		[{ networks: "64500", trusted: "64500" }, /can’t be blocked and always count/],
		[{ day_most: "-1" }, /Most views of an ad a day is a whole number/],
		[{ click_after: "61" }, /up to 60/],
		[{ hosting: "maybe" }, /Hosting companies/],
		[{ sure: "constructor" }, /How sure/],
		[{ networks: Array.from({ length: 201 }, (_, at) => String(at + 1)) }, /up to 200/],
	] as const)
		assert.throws(() => changed(DEFAULTS, values as Values), said, JSON.stringify(values).slice(0, 60));
	assert.deepEqual(readRules('{"hosting":"count"}'), { ...DEFAULTS, hosting: "count" }, "what was added later has its default");
});

test("rules are everyone's until a website has its own, and each change is in the log", async () => {
	const { db, sqlite, site } = await setUp();
	assert.deepEqual([...(await rulesOf(db))], [[0, DEFAULTS]]);
	await saveRules(db, 0, { hosting: "count", addresses: "203.0.113.7" }, ACTOR, NOW);
	await saveRules(db, site, { day_most: 5 }, ACTOR, NOW);
	await saveRules(db, 0, { hosting: "none" }, ACTOR, NOW);
	const all = await rulesOf(db);
	assert.deepEqual([all.get(0)?.hosting, all.get(site)?.hosting, all.get(site)?.day_most], ["none", "count", 5]);
	const log = () =>
		sqlite
			.prepare("SELECT what FROM changes WHERE record = 'server' ORDER BY id")
			.all()
			.map((one) => String(one.what));
	assert.equal(log().length, 3);
	assert.ok(log()[0].includes("Blocked addresses: 1") && !log()[0].includes("203.0.113.7"), "whose address it is stays on the page");
	assert.equal(await saveRules(db, 0, { hosting: "none" }, ACTOR, NOW), "Nothing changed.");
	await dropRules(db, site, ACTOR, NOW);
	assert.equal((await rulesOf(db)).size, 1);
	assert.equal(log().length, 4);
	await assert.rejects(dropRules(db, 0, ACTOR, NOW), /Choose a website/);
	await assert.rejects(saveRules(db, 99, {}, ACTOR, NOW), /gone/);
});

/** A website with rules, what it asks and counts, and what was written. */
async function ruled(rules: Record<string, unknown>) {
	const its = await setUp();
	const { db, sqlite } = its;
	await saveRules(db, 0, rules, ACTOR, NOW);
	const shows = async (sender: Sender = {}, now = NOW) => {
		const done: Promise<unknown>[] = [];
		const body = { v: 1, site: "shop", placements: [{ id: "top" }], ...(sender.automated && { automated: true }) };
		const answer = await decide(db, body, ORIGIN, now, (work) => done.push(work), undefined, false, sender.country, false, {}, sender);
		await Promise.all(done);
		return answer?.placements[0] as { token?: string };
	};
	const send = (token: string | undefined, events: string[], sender: Sender = {}, after = 5) =>
		count(db, { v: 1, token, events, ...(sender.automated && { automated: true }) }, ORIGIN, NOW + after, false, sender.network, sender);
	const total = () => sqlite.prepare("SELECT served, seen, clicks FROM totals").get() as { served: number; seen: number; clicks: number } | undefined;
	const refused = () =>
		Object.fromEntries(
			sqlite
				.prepare("SELECT reason, refused FROM refused ORDER BY reason")
				.all()
				.map((one) => [one.reason, one.refused]),
		);
	const asked = () => sqlite.prepare("SELECT COALESCE(SUM(requests), 0) AS n FROM requests").get()?.n;
	return { ...its, shows, send, total: () => ({ ...total() }), refused, asked };
}

test("whoever is left out sees ads that don't count, or none", async () => {
	const { shows, send, total, refused, asked, db } = await ruled({ countries: "NL", networks: "64500", blocked: "none" });
	for (const sender of [{ network: 16509 }, { automated: true }]) {
		const { token } = await shows(sender);
		assert.ok(token);
		await send(token, ["served", "seen", "click"], sender);
	}
	for (const sender of [{ country: "NL" }, { network: 64500 }]) assert.equal((await shows(sender)).token, undefined);
	assert.deepEqual([total(), refused(), asked()], [{}, { automated: 1, hosting: 1 }, 0]);
	const { token } = await shows();
	await send(token, ["served", "seen"], { country: "NL" });
	assert.deepEqual([total(), refused()], [{}, { automated: 1, blocked: 1, hosting: 1 }]);
	await send(token, ["served", "seen"]);
	assert.deepEqual([total(), asked()], [{ served: 1, seen: 1, clicks: 0 }, 1]);
	assert.ok(db);
});

test("past the most views a day an ad still shows, and nothing about those views counts", async () => {
	const { shows, send, total, refused } = await ruled({ day_most: 2 });
	const tokens = await Promise.all([1, 2, 3].map(async () => (await shows()).token));
	for (const token of tokens) await send(token, ["served"]);
	assert.deepEqual([total(), refused()], [{ served: 2, seen: 0, clicks: 0 }, { ceiling: 1 }]);
	for (const token of tokens) await send(token, ["served", "seen", "click"]);
	assert.deepEqual([total(), refused()], [{ served: 2, seen: 2, clicks: 2 }, { ceiling: 1 }], "the ones that count go on, and the other is said once");
	await send(tokens[0], ["served", "seen", "click"]);
	assert.deepEqual(refused(), { ceiling: 1, repeat: 1 });
});

test("a click sooner than the operator counts one is left out, and its view counts", async () => {
	const { shows, send, total, refused } = await ruled({ click_after: 4 });
	await send((await shows()).token, ["served", "seen", "click"], {}, 3);
	assert.deepEqual([total(), refused()], [{ served: 1, seen: 1, clicks: 0 }, { "quick-click": 1 }]);
	await send((await shows()).token, ["served", "seen", "click"], {}, 4);
	assert.deepEqual(total(), { served: 2, seen: 2, clicks: 1 });
});

test("an hour over a limit gives up what is over it, in proportion, and never of a network that always counts", () => {
	const ways = (first: number, second: number) => [first, second, ...new Array(WAYS - 2).fill(0)];
	const hour: Hour = new Map([
		[1, ways(60, 40)],
		[2, ways(30, 0)],
		[3, ways(50, 0)],
	]);
	const many = (aside: Map<number, number[]>) => [...aside].map(([network, some]) => [network, some.reduce((so, one) => so + one, 0)]);
	assert.deepEqual(overLimits(hour, { network: 0, placement: 0 }), []);
	const [one, ...others] = overLimits(hour, { network: 50, placement: 0 });
	assert.deepEqual([one.networks, one.came, one.usual, one.aside.get(1)?.slice(0, 2), others], [[1], 100, 50, [30, 20], []]);
	const both = overLimits(hour, { network: 50, placement: 100 }, [3]);
	assert.deepEqual([both[1].networks, both[1].came, both[1].usual], [[], 130, 100]);
	assert.equal(
		many(both[1].aside).reduce((so, [, some]) => so + some, 0),
		30,
	);
	assert.ok(!both[1].aside.has(3));
	assert.deepEqual(without([one], [1]), []);
	assert.deepEqual(without([one], [2]), [one]);
});

test("the page has everyone's rules, and one for each website once there are more", async () => {
	const { db, site } = await setUp();
	const page = async (id?: number, given = {}) => {
		const rules = await rulesOf(db);
		const counting = { rules, counted: 5, refused: [{ reason: "hosting", refused: 3 }], address: "2001:db8:1:2:3:4:5:6" };
		return JSON.stringify(
			screen({ view: "traffic", id, given }, await everything(db), { changes: [], days: [], images: [], traffic: counting }, "https://flight.example", NOW),
		);
	};
	const first = await page();
	assert.match(first, /"traffic:0"/);
	assert.deepEqual(
		[...first.matchAll(/"label":"(Overview|Visitors|Block and allow|Flagged views|Limits)","blocks"/g)].map((one) => one[1]),
		["Overview", "Visitors", "Block and allow", "Flagged views", "Limits"],
	);
	assert.match(first, /You are at 2001:db8:1:2::\/64/);
	assert.match(first, /3 came from hosting companies/);
	assert.doesNotMatch(first, /One website alone/);
	assert.match(await page(undefined, { "traffic:0.addresses": "typed wrong" }), /typed wrong/);
	await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	await saveRules(db, site, { hosting: "count" }, ACTOR, NOW);
	assert.match(await page(), /One website alone.*They see ads, and their views count/);
	assert.match(await page(site), /rules of its own.*"traffic:1"/);
	assert.match(await page(site), /traffic-drop/);
	assert.doesNotMatch(await page(site + 1), /traffic-drop/);
});

test("a form shows what is kept: numbers as they were typed, a switch as it is, and room for a long list", async () => {
	const { db } = await setUp();
	await saveRules(db, 0, { networks: "64500", addresses: "1.1.1.1, 1.1.1.2, 1.1.1.3, 1.1.1.4, 1.1.1.5, 1.1.1.6", day_most: 9000, emails: "false" }, ACTOR, NOW);
	const page = async (address: string) =>
		screen(
			{ view: "traffic", given: {} },
			await everything(db),
			{ changes: [], days: [], images: [], traffic: { rules: await rulesOf(db), counted: 0, refused: [], address } },
			"https://flight.example",
			NOW,
		);
	const all: Record<string, { initial_value: unknown; multiline?: boolean }> = {};
	JSON.stringify(await page("203.0.113.7"), (_, value) => {
		if (value?.action_id && value.type) all[value.action_id] = value;
		return value;
	});
	const values = (...names: string[]) => names.map((name) => all[name].initial_value);
	assert.deepEqual(values("networks", "trusted", "day_most", "placement_hour", "judging", "emails"), ["AS64500", "", "9000", "", true, false]);
	assert.deepEqual([all.addresses.multiline, all.networks.multiline], [true, false]);
	// An address of the old kind, and one that is cut short, are said as they are.
	for (const address of ["203.0.113.7", "::ffff:203.0.113.7", "2001:db8::1"])
		assert.ok(JSON.stringify(await page(address)).includes(`You are at ${address})`), address);
});

test("the log says each choice in words", () => {
	const rules: Rules = { ...DEFAULTS, countries: ["NL"], networks: [64500], agents: ["ExampleMonitor"], day_most: 10_000 };
	const names = ["sure", "flagged", "hosting", "countries", "networks", "agents", "trusted", "judging", "day_most", "network_hour"] as const;
	assert.deepEqual(
		names.map((name) => inWords(rules, name)),
		[SURE.very.name, FLAGGED.wait, FATES.out, "Netherlands", "AS64500", "ExampleMonitor", "none", "on", "10,000", "no limit"],
	);
	assert.equal(inWords({ ...rules, judging: false }, "judging"), "off");
});

test("a tool says the rules and what was left out, changes only what it is given, and takes a website's own away", async () => {
	const { db, site, sqlite, shows, send } = await ruled({ hosting: "none" });
	const run = TOOLS.traffic_quality.run.bind(null, { db, actor: { ...ACTOR, via: "mcp" }, now: NOW } as never) as (input: object) => Promise<{
		result?: string;
		every_website: Rules;
		own_rules: Record<string, Rules>;
		last_30_days: { counted: number; left_out: { reason: string; refused: number }[] };
	}>;
	await send((await shows()).token, ["served"]);
	await send((await shows()).token, ["served"], { automated: true });
	const first = await run({ do: "look" });
	assert.deepEqual([first.result, first.every_website, first.own_rules], [undefined, { ...DEFAULTS, hosting: "none" }, {}]);
	assert.deepEqual([first.last_30_days.counted, first.last_30_days.left_out.map((one) => [one.reason, one.refused])], [1, [["automated", 1]]]);
	await assert.rejects(run({ do: "save" }), /Say what to change/);
	const own = await run({ do: "save", site_id: site, addresses: ["203.0.113.0/24"], day_most: 500 });
	assert.ok(own.result);
	assert.deepEqual(own.own_rules[site], { ...DEFAULTS, hosting: "none", addresses: ["203.0.113.0/24"], day_most: 500 });
	assert.deepEqual(own.every_website, first.every_website);
	assert.equal(sqlite.prepare("SELECT via FROM changes ORDER BY id DESC LIMIT 1").get()?.via, "mcp");
	assert.deepEqual((await run({ do: "use_common", site_id: site })).own_rules, {});
});
