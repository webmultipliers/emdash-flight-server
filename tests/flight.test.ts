import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { read as readCount } from "../src/flight/count.ts";
import { creativeProblems, isWebAddress, type Ad } from "../src/flight/creative.ts";
import { read as readDecide } from "../src/flight/decide.ts";
import { type Candidate, draw, explain, pick } from "../src/flight/engine.ts";
import { MOST_KEYS, readKeys, readPages, ruledOut, type Rules } from "../src/flight/pages.ts";
import { MIGRATIONS } from "../src/flight/schema.ts";
import { shorten } from "../src/flight/sender.ts";
import { allows, type Site } from "../src/flight/sites.ts";
import { dayIn, isDay, leftToday } from "../src/flight/time.ts";
import { issue, open } from "../src/flight/tokens.ts";
import { TRIAL } from "../src/flight/trial.ts";

const ANYWHERE: Rules = { pages: [], except: [], devices: [] };
const VISIT = { keys: ["category:hosting"], device: "phone" };
const flight = (id: number, more: Partial<Candidate> = {}): Candidate => ({ id, creative: 100 + id, tier: "paid", share: 1, starts: "2027-01-01", ends: "", rules: ANYWHERE, spent: null, problems: [], ...more });

/**
 * The plugin's own cases (freewp-flight, tests/fixtures/explain.json). A
 * target is a page rule here, so its reasons have the rules' names. Cases with
 * hours wait until those are here.
 */
interface PluginCase {
	name: string;
	target?: string;
	shown: number[];
	out?: Record<string, string>;
	visit?: { pages: string[]; device: string };
	flights: { id: number; zone: string; target: string; from: number; to: number; tier: string; weight: number; creative: number; rules?: { on: string[]; except: string[]; devices: string[]; days: number[]; opens: string; closes: string } }[];
	expect: { reasons: Record<string, string>; pool: number[] };
}
const plugin = JSON.parse(readFileSync(new URL("./fixtures/explain.json", import.meta.url), "utf8")) as { zone: string; target: string; now: number; cases: PluginCase[] };
const portable = plugin.cases.filter((one) => Object.values(one.out ?? {}).every((why) => why === "goal"));
const RENAMED: Record<string, string> = { target: "page", "any-target": "any-page" };
const rulesOf = (each: PluginCase["flights"][number]): Rules => ({
	pages: [...(each.rules?.on ?? []), ...(each.target === "any" ? [] : [`term:${each.target}`])],
	except: each.rules?.except ?? [],
	devices: each.rules?.devices ?? [],
});
const hourly = (each: PluginCase["flights"][number]) => Boolean(each.rules && (each.rules.days.length > 0 || each.rules.opens || each.rules.closes));

test("some of the plugin's cases apply", () => assert.ok(portable.length > 0));

for (const one of portable) {
	test(`plugin case: ${one.name}`, () => {
		const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);
		// The cases end a flight by the second. Here a flight ends with its day, so one over by now ended the day before, and one yet to start starts the day after.
		const firstDay = (from: number) => day(from > plugin.now ? from + 86400 : from);
		const lastDay = (to: number) => (to === 0 ? "" : day(to < plugin.now ? to - 86400 : to));
		const flights = one.flights
			.filter((each) => each.zone === plugin.zone && !hourly(each))
			.map((each) => flight(each.id, { creative: each.creative, tier: each.tier, share: each.weight, starts: firstDay(each.from), ends: lastDay(each.to), rules: rulesOf(each), spent: one.out?.[each.id] ? "goal" : null }));
		const target = one.target ?? plugin.target;
		const visit = { keys: [...(one.visit?.pages ?? []), `term:${target}`], device: one.visit?.device ?? "" };
		const { reasons, pool } = explain(flights, day(plugin.now), visit, one.shown);
		assert.deepEqual(pool.map((each) => each.id), one.expect.pool.filter((id) => flights.some((each) => each.id === id)));
		for (const each of flights) {
			const reason = one.expect.reasons[each.id];
			assert.equal(reasons.get(each.id), RENAMED[reason] ?? reason);
		}
	});
}

test("dates include their first and last day", () => {
	const flights = [flight(1, { starts: "2027-01-05", ends: "2027-01-05" }), flight(2, { starts: "2027-01-06" }), flight(3, { ends: "2027-01-04" })];
	const { reasons, pool } = explain(flights, "2027-01-05", VISIT);
	assert.deepEqual(pool.map((one) => one.id), [1]);
	assert.equal(reasons.get(2), "not-started");
	assert.equal(reasons.get(3), "ended");
});

test("a flight with a problem never runs", () => {
	assert.equal(explain([flight(1, { problems: ["No link."] })], "2027-01-05", VISIT).pool.length, 0);
});

test("page and device rules, with exceptions first", () => {
	const out = (rules: Partial<Rules>, visit = VISIT) => ruledOut({ ...ANYWHERE, ...rules }, visit);
	assert.equal(out({}), null);
	assert.equal(out({ pages: ["category:hosting"], devices: ["phone"] }), null);
	assert.equal(out({ pages: ["category:email"] }), "page");
	assert.equal(out({ pages: ["category:hosting"], except: ["category:hosting"] }), "except");
	assert.equal(out({ devices: ["desktop"] }), "device");
	// A page that says nothing, as every page of a site that prints no keys.
	const silent = { keys: [], device: "" };
	assert.deepEqual([out({}, silent), out({ pages: ["category:hosting"] }, silent), out({ except: ["category:email"] }, silent), out({ devices: ["phone"] }, silent)], [null, "page", "except", "device"]);
});

test("page keys are read or left out", () => {
	assert.deepEqual(readKeys(["category:hosting", 4, "Category:x", "a b:c", "type:category"]), ["category:hosting", "type:category"]);
	assert.equal(readKeys(Array(60).fill("a:b")).length, MOST_KEYS);
	assert.deepEqual(readPages("category:hosting  Web Hosting\n\n page:home"), { pages: [{ key: "category:hosting", name: "Web Hosting" }, { key: "page:home", name: "page:home" }], bad: null });
	assert.equal(readPages("Hosting").bad, "Hosting");
});

test("a draw follows the shares", () => {
	const pool = [flight(1, { share: 3 }), flight(2, { share: 1 })];
	assert.deepEqual([1, 2, 3, 4].map((mark) => pick(pool, () => mark)?.id), [1, 1, 1, 2]);
	assert.equal(pick([], () => 1), null);
	for (let turn = 0; turn < 1000; turn++) assert.ok([1, 2, 3].includes(draw(3)));
});

test("a token opens only as it was made", async () => {
	const showing = { site: 1, placement: 2, flight: 3, creative: 4, issued: 1800000000 };
	const token = await issue(showing, "secret");
	assert.deepEqual(await open(token, "secret"), showing);
	assert.equal(await open(token, "another"), null);
	assert.equal(await open(token.replace("1.2.3.4", "1.2.9.4"), "secret"), null);
	assert.equal(await open("nonsense", "secret"), null);
	assert.notEqual(await issue(showing, "secret"), token);
});

test("a click was seen, and unreadable messages are refused", () => {
	assert.deepEqual(readCount({ v: 1, token: "t", events: ["click"] }), { token: "t", seen: true, click: true });
	assert.deepEqual(readCount({ v: 1, token: "t", events: ["served"] }), { token: "t", seen: false, click: false });
	for (const bad of [null, {}, { v: 1, token: "t", events: [] }, { v: 1, token: "t", events: ["bought"] }, { v: 2, token: "t", events: ["served"] }]) assert.equal(readCount(bad), null);
});

test("a question is read or refused", () => {
	assert.deepEqual(readDecide({ v: 1, site: "freewp", placements: [{ id: "home-list" }], shown: ["a", 1] }), { site: "freewp", placements: [{ id: "home-list", token: "", keys: [] }], device: "", shown: ["a"] });
	assert.deepEqual(readDecide({ v: 1, site: "freewp", keys: ["category:hosting", "<b>"], device: "phone", placements: [{ id: "a" }, { id: "b", keys: ["category:email"] }, { id: "c", keys: [] }] }), {
		site: "freewp",
		placements: [{ id: "a", token: "", keys: ["category:hosting"] }, { id: "b", token: "", keys: ["category:email"] }, { id: "c", token: "", keys: [] }],
		device: "phone",
		shown: [],
	});
	for (const bad of [null, { v: 1, site: "freewp", placements: [] }, { v: 1, site: "Free WP", placements: [{ id: "a" }] }, { v: 1, site: "freewp", placements: Array(21).fill({ id: "a" }) }]) assert.equal(readDecide(bad), null);
});

test("only a site's own domains may ask", () => {
	const site = { domains: ["example.com", "localhost:8080"] } as Site;
	assert.ok(allows(site, "https://example.com"));
	assert.ok(allows(site, "http://localhost:8080"));
	for (const origin of [null, "null", "https://evil.example.com", "https://example.com.evil.test"]) assert.equal(allows(site, origin), false);
});

test("addresses are shortened", () => {
	assert.equal(shorten("203.0.113.9"), "203.0.113");
	assert.equal(shorten("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2");
	assert.equal(shorten("2001:db8::1"), "2001:db8:0:0");
});

test("days follow the site's clock", () => {
	const now = Date.parse("2027-01-05T03:30:00Z") / 1000;
	assert.equal(dayIn(now, "America/New_York"), "2027-01-04");
	assert.equal(dayIn(now, "UTC"), "2027-01-05");
	assert.equal(leftToday(now, "America/New_York"), 5400);
	assert.ok(isDay("2028-02-29"));
	assert.equal(isDay("2027-02-29"), false);
});

test("a message's problems are named", () => {
	const good: Ad = { format: "text", sponsored: "Northwind", title: "", desc: "Managed hosting.", ctatext: "Try it", url: "https://northwind.example/", img: "", alt: "", icon: "" };
	assert.deepEqual(creativeProblems(good), []);
	assert.equal(creativeProblems({ ...good, desc: "x".repeat(141), url: "javascript:alert(1)" }).length, 2);
	assert.equal(isWebAddress("https://user:pass@example.com/"), false);
});

test("the proof's records are added once, around any made by hand", () => {
	const db = new DatabaseSync(":memory:");
	const run = (statements: string[]) => statements.forEach((one) => db.exec(one));
	run(MIGRATIONS[0]);
	db.exec(`INSERT INTO sites (key, name, domains, time_zone) VALUES ('freewp', 'By hand', '["freewp.com"]', 'America/New_York')`);
	run(TRIAL);
	run(TRIAL);

	assert.deepEqual(
		db.prepare("SELECT s.name AS site, p.key, p.selector, p.position, f.order_id, f.tier FROM flights f JOIN placements p ON p.id = f.placement_id JOIN sites s ON s.id = p.site_id ORDER BY s.id").all().map((row) => ({ ...row })),
		[
			{ site: "By hand", key: "sponsors-page", selector: "", position: "", order_id: 1, tier: "house" },
			{ site: "Flight server", key: "home-page", selector: ".intro", position: "afterend", order_id: 1, tier: "house" },
		],
	);
	for (const table of ["sponsors", "creatives", "orders", "changes"]) {
		assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n, 1, table);
	}
	const ad = db.prepare("SELECT sponsored, desc, ctatext, url FROM creatives").get() as unknown as Ad;
	assert.deepEqual(creativeProblems(ad), []);
});
