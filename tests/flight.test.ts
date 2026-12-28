import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { read as readCount } from "../src/flight/count.ts";
import { bannerSize, creativeProblems, isWebAddress, type Ad } from "../src/flight/creative.ts";
import { read as readDecide } from "../src/flight/decide.ts";
import { type Candidate, draw, explain, pick } from "../src/flight/engine.ts";
import { matcher, MOST_KEYS, pageKey, readKeys, readPages, ruledOut, type Rules } from "../src/flight/pages.ts";
import { shorten } from "../src/flight/sender.ts";
import { allows, type Site } from "../src/flight/sites.ts";
import { dayIn, isDay, leftToday } from "../src/flight/time.ts";
import { issue, open } from "../src/flight/tokens.ts";

const ANYWHERE: Rules = { pages: [], except: [], devices: [], size: "" };
const VISIT = { keys: ["category:hosting"], device: "phone", sizes: ["320x50"] };
const flight = (id: number, more: Partial<Candidate> = {}): Candidate => ({
	id,
	order: id,
	creative: 100 + id,
	tier: "paid",
	voice: 0,
	share: 1,
	starts: "2027-01-01",
	ends: "",
	rules: ANYWHERE,
	spent: null,
	problems: [],
	...more,
});

/**
 * The rules' cases (tests/fixtures/explain.json). A target is a page rule
 * here, so its reasons have the rules' names, and a lower tier says who has the traffic: sponsors with a share
 * of voice, or any sponsor before a house flight. Cases with hours wait until
 * those are here.
 */
interface RuleCase {
	name: string;
	target?: string;
	shown: number[];
	steps?: string[];
	out?: Record<string, string>;
	visit?: { pages: string[]; device: string };
	flights: {
		id: number;
		zone: string;
		target: string;
		from: number;
		to: number;
		tier: string;
		weight: number;
		creative: number;
		rules?: { on: string[]; except: string[]; devices: string[]; days: number[]; opens: string; closes: string };
	}[];
	expect: { reasons: Record<string, string>; pool: number[]; shares: Record<string, number> };
}
const rules = JSON.parse(readFileSync(new URL("./fixtures/explain.json", import.meta.url), "utf8")) as {
	zone: string;
	target: string;
	now: number;
	cases: RuleCase[];
};
const portable = rules.cases.filter((one) => Object.values(one.out ?? {}).every((why) => why === "goal" || why === "pace"));
const rulesOf = (each: RuleCase["flights"][number]): Rules => ({
	pages: [...(each.rules?.on ?? []), ...(each.target === "any" ? [] : [`term:${each.target}`])],
	except: each.rules?.except ?? [],
	devices: each.rules?.devices ?? [],
	size: "",
});
const hourly = (each: RuleCase["flights"][number]) => Boolean(each.rules && (each.rules.days.length > 0 || each.rules.opens || each.rules.closes));

test("some of the cases apply", () => assert.ok(portable.length > 0));

for (const one of portable) {
	test(`case: ${one.name}`, () => {
		const day = (time: number) => new Date(time * 1000).toISOString().slice(0, 10);
		// The cases end a flight by the second. Here a flight ends with its day, so one over by now ended the day before, and one yet to start starts the day after.
		const firstDay = (from: number) => day(from > rules.now ? from + 86400 : from);
		const lastDay = (to: number) => (to === 0 ? "" : day(to < rules.now ? to - 86400 : to));
		const flights = one.flights
			.filter((each) => each.zone === rules.zone && !hourly(each))
			.map((each) =>
				flight(each.id, {
					creative: each.creative,
					tier: each.tier,
					share: each.weight,
					starts: firstDay(each.from),
					ends: lastDay(each.to),
					rules: rulesOf(each),
					spent: (one.out?.[each.id] as "goal" | "pace") ?? null,
				}),
			);
		const target = one.target ?? rules.target;
		const visit = { keys: [...(one.visit?.pages ?? []), `term:${target}`], device: one.visit?.device ?? "", sizes: [] };
		const { reasons, chances } = explain(flights, day(rules.now), visit, one.shown, one.steps);
		// Without the ones that have hours, the others split theirs.
		const there = Object.entries(one.expect.shares).filter(([id]) => flights.some((each) => each.id === Number(id)));
		const whole = there.reduce((sum, [, share]) => sum + share, 0);
		const split = Object.fromEntries(there.map(([id, share]) => [id, Math.round((share / whole) * 1000) / 10]));
		assert.deepEqual(Object.fromEntries([...chances].map(([id, chance]) => [id, Math.round(chance * 1000) / 10])), split);
		for (const each of flights) {
			const reason = one.expect.reasons[each.id];
			assert.equal(reasons.get(each.id), reason === "target" ? "page" : reason === "lower-tier" ? (each.tier === "house" ? "house" : "full") : reason);
		}
	});
}

test("dates include their first and last day", () => {
	const flights = [flight(1, { starts: "2027-01-05", ends: "2027-01-05" }), flight(2, { starts: "2027-01-06" }), flight(3, { ends: "2027-01-04" })];
	const { reasons, chances } = explain(flights, "2027-01-05", VISIT);
	assert.deepEqual([...chances.keys()], [1]);
	assert.equal(reasons.get(2), "not-started");
	assert.equal(reasons.get(3), "ended");
});

test("a flight with a problem never runs", () => {
	assert.equal(explain([flight(1, { problems: ["No link."] })], "2027-01-05", VISIT).chances.size, 0);
});

test("page and device rules, with exceptions first", () => {
	const out = (rules: Partial<Rules>, visit = VISIT) => ruledOut({ ...ANYWHERE, ...rules }, visit);
	assert.equal(out({}), null);
	assert.equal(out({ pages: ["category:hosting"], devices: ["phone"] }), null);
	assert.equal(out({ pages: ["category:email"] }), "page");
	assert.equal(out({ pages: ["category:hosting"], except: ["category:hosting"] }), "except");
	assert.equal(out({ devices: ["desktop"] }), "device");
	// A page that says nothing, as every page of a site that prints no keys.
	const silent = { keys: [], device: "", sizes: [] };
	assert.deepEqual(
		[out({}, silent), out({ pages: ["category:hosting"] }, silent), out({ except: ["category:email"] }, silent), out({ devices: ["phone"] }, silent)],
		[null, "page", "except", "device"],
	);
	// Its address is always known, so one that isn't on the list isn't left out.
	assert.deepEqual(
		[
			out({ except: ["/blog/*"] }, silent),
			out({ except: ["/blog/*"] }, { ...silent, keys: ["/blog/*"] }),
			out({ except: ["/blog/*", "topic:x"] }, { ...silent, keys: ["/shop"] }),
		],
		[null, "except", "except"],
	);
	assert.deepEqual([out({ size: "320x50" }), out({ size: "728x90" })], [null, "size"]);
});

test("page keys are read or left out", () => {
	assert.deepEqual(readKeys(["category:hosting", 4, "Category:x", "a b:c", "type:category"]), ["category:hosting", "type:category"]);
	assert.equal(readKeys(Array(60).fill("a:b")).length, MOST_KEYS);
	assert.deepEqual(readPages("category:hosting  Web Hosting\n\n page:home"), {
		pages: [
			{ key: "category:hosting", name: "Web Hosting" },
			{ key: "page:home", name: "page:home" },
		],
		bad: null,
	});
	assert.equal(readPages("Hosting").bad, "Hosting");
	assert.deepEqual(readPages("/blog/* The blog\n/pricing/").pages, [
		{ key: "/blog/*", name: "The blog" },
		{ key: "/pricing", name: "/pricing" },
	]);
});

test("a page is told by its address, on any website", () => {
	const at = (typed: string, path: string, search = "") => {
		const [, pattern, query] = matcher(pageKey(typed)!);
		const asked = new URLSearchParams(search);
		return new RegExp(pattern).test(path) && Object.entries(query).every(([name, value]) => asked.has(name) && new RegExp(value).test(asked.get(name)!));
	};
	const cases: [string, string, string, boolean][] = [
		["/", "/", "", true],
		["/", "/blog", "", false],
		["/blog/*", "/blog", "", true],
		["/blog/*", "/blog/", "", true],
		["/blog/*", "/blog/2027/a-post.html", "", true],
		["/blog/*", "/blogging", "", false],
		["/blog", "/blog/", "", true],
		["/blog", "/blog/a-post", "", false],
		["/*/reviews", "/shoes/reviews/", "", true],
		["/a.b(c)", "/a.b(c)", "", true],
		["/a.b", "/axb", "", false],
		["/café", "/caf%C3%A9", "", true],
		["/search?type=jobs", "/search", "q=x&type=jobs", true],
		["/search?type=jobs", "/search", "type=jobs-old", false],
		["/?cat=*", "/", "cat=12", true],
		["/?cat=*", "/", "", false],
		["/*", "/anything/at/all", "", true],
	];
	for (const [typed, path, search, expected] of cases) assert.equal(at(typed, path, search), expected, `${typed} at ${path}?${search}`);
	for (const bad of ["blog", "//evil.example/", "/a,b", "/a#b", "/*/*/*/*/*", "https://example.com/blog"]) assert.equal(pageKey(bad), null, bad);
});

test("of one order's banners, the widest there is room for shows", () => {
	const banner = (id: number, size: string, order: number) => flight(id, { order, rules: { ...ANYWHERE, size } });
	const flights = [banner(1, "728x90", 1), banner(2, "320x50", 1), banner(3, "320x50", 2)];
	const pool = (sizes: string[]) => [...explain(flights, "2027-01-05", { ...VISIT, sizes }).chances.keys()];
	assert.deepEqual([pool(["728x90", "320x50"]), pool(["320x50"]), pool([])], [[1, 3], [2, 3], []]);
	assert.deepEqual(
		[
			[728, 90],
			[1456, 180],
			[700, 90],
		].map(([img_width, img_height]) => bannerSize({ img_width, img_height }, ["728x90"])),
		["728x90", "728x90", ""],
	);
});

/** Each flight's chance in percent, and why the others have none. */
const split = (flights: Candidate[], shown: number[] = []) => {
	const { reasons, chances } = explain(flights, "2027-01-05", VISIT, shown);
	return Object.fromEntries(flights.map(({ id }) => [id, chances.has(id) ? Math.round(chances.get(id)! * 1000) / 10 : reasons.get(id)]));
};
const sold = (id: number, voice: number, more: Partial<Candidate> = {}) => flight(id, { voice, ...more });
const house = (id: number) => flight(id, { tier: "house" });

test("a share of voice is that part of the traffic, whoever else is there", () => {
	assert.deepEqual(split([sold(1, 25), flight(2)]), { 1: 25, 2: 75 });
	assert.deepEqual(split([sold(1, 25), flight(2), flight(3, { share: 2 })]), { 1: 25, 2: 25, 3: 50 });
	assert.deepEqual(split([sold(1, 25), sold(2, 50), flight(3)]), { 1: 25, 2: 50, 3: 25 });
	assert.deepEqual(
		split([sold(1, 25, { rules: { ...ANYWHERE, pages: ["category:hosting"] } }), flight(2)]),
		{ 1: 25, 2: 75 },
		"being aimed here takes no more than was sold",
	);
});

test("house flights have what sponsors leave, and nothing stays empty", () => {
	assert.deepEqual(split([sold(1, 25), house(2)]), { 1: 25, 2: 75 });
	assert.deepEqual(split([flight(1), house(2)]), { 1: 100, 2: "house" });
	assert.deepEqual(split([sold(1, 25)]), { 1: 100 });
	assert.deepEqual(split([sold(1, 20), sold(2, 60)]), { 1: 25, 2: 75 });
	assert.deepEqual(split([house(1), flight(2, { tier: "house", voice: 90 })]), { 1: 50, 2: 50 }, "a house flight is never sold a voice");
});

test("all of the voice leaves nothing to split, and too much is scaled down", () => {
	assert.deepEqual(split([sold(1, 100), flight(2), house(3)]), { 1: 100, 2: "full", 3: "house" });
	assert.deepEqual(split([flight(1, { tier: "exclusive" }), flight(2)]), { 1: 100, 2: "full" });
	assert.deepEqual(split([sold(1, 100), sold(2, 25)]), { 1: 80, 2: 20 });
});

test("a page's repeats step aside only in what is split", () => {
	assert.deepEqual(split([sold(1, 40), flight(2), flight(3)], [101, 102]), { 1: 40, 2: "shown", 3: 60 });
	assert.deepEqual(split([sold(1, 100), flight(2)], [101]), { 1: 100, 2: "full" });
});

test("a draw follows the chances", () => {
	const chances = new Map([
		[1, 0.25],
		[2, 0.75],
	]);
	assert.deepEqual(
		[0, 0.2499, 0.25, 0.9999].map((mark) => pick(chances, () => mark)),
		[1, 1, 2, 2],
	);
	assert.equal(
		pick(
			new Map([
				[1, 0.1],
				[2, 0.2],
			]),
			() => 0.99,
		),
		2,
		"what rounding leaves goes to the last",
	);
	assert.equal(
		pick(new Map(), () => 0),
		null,
	);
	for (let turn = 0; turn < 1000; turn++) assert.ok(draw() >= 0 && draw() < 1);
	const got = { 1: 0, 2: 0 } as Record<number, number>;
	for (let turn = 0; turn < 20000; turn++) got[pick(chances, draw)!]++;
	assert.ok(Math.abs(got[1] / 20000 - 0.25) < 0.02, `${got[1]}`);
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
	assert.deepEqual(readCount({ v: 1, token: "t", events: ["click"] }), { token: "t", seen: true, click: true, time: 0, act: "", automated: false });
	assert.deepEqual(readCount({ v: 1, token: "t", events: ["served"] }), { token: "t", seen: false, click: false, time: 0, act: "", automated: false });
	// Seconds in view come with what was seen, whole, and no more than ten for a showing.
	const time = (events: string[], given: unknown) => readCount({ v: 1, token: "t", events, time: given })?.time;
	assert.deepEqual([time(["seen"], 4), time(["click"], 900), time(["served"], 4)], [4, 10, 0]);
	assert.deepEqual([time(["seen"], 0), time(["seen"], -3), time(["seen"], 2.5), time(["seen"], "4"), time(["seen"], null)], [0, 0, 0, 0, 0]);
	for (const bad of [null, {}, { v: 1, token: "t", events: [] }, { v: 1, token: "t", events: ["bought"] }, { v: 2, token: "t", events: ["served"] }])
		assert.equal(readCount(bad), null);
});

test("a question is read or refused", () => {
	assert.deepEqual(readDecide({ v: 1, site: "shop", placements: [{ id: "sidebar" }], shown: ["a", 1] }), {
		site: "shop",
		placements: [{ id: "sidebar", token: "", keys: [], sizes: [] }],
		device: "",
		about: { language: "", source: "", less: false },
		shown: ["a"],
		said: "no",
		hidden: [],
		automated: false,
	});
	assert.deepEqual(
		readDecide({
			v: 1,
			site: "shop",
			keys: ["/blog/*", "<b>"],
			device: "phone",
			placements: [
				{ id: "a", sizes: ["320x50", 5] },
				{ id: "b", keys: ["topic:email"] },
				{ id: "c", keys: [] },
			],
		}),
		{
			site: "shop",
			placements: [
				{ id: "a", token: "", keys: ["/blog/*"], sizes: ["320x50"] },
				{ id: "b", token: "", keys: ["topic:email"], sizes: [] },
				{ id: "c", token: "", keys: [], sizes: [] },
			],
			device: "phone",
			about: { language: "", source: "", less: false },
			shown: [],
			said: "no",
			hidden: [],
			automated: false,
		},
	);
	for (const bad of [
		null,
		undefined,
		"shop",
		{ v: 1, site: "shop", placements: [] },
		{ v: 1, site: "shop", placements: [null] },
		{ v: 1, site: "shop", placements: ["a"] },
		{ v: 1, site: "The Shop", placements: [{ id: "a" }] },
		{ v: 1, site: "shop", placements: Array(21).fill({ id: "a" }) },
	])
		assert.equal(readDecide(bad), null);
});

test("only a site's own domains may ask", () => {
	const site = { domains: ["example.com", "localhost:8080"] } as Site;
	assert.ok(allows(site, "https://example.com"));
	assert.ok(allows(site, "http://localhost:8080"));
	assert.ok(allows(site, "https://www.example.com"));
	for (const origin of [null, "null", "https://evil.example.com", "https://example.com.evil.test"]) assert.equal(allows(site, origin), false);
});

test("addresses are shortened", () => {
	assert.equal(shorten("203.0.113.9"), "203.0.113");
	assert.equal(shorten("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2");
	assert.equal(shorten("2001:db8::1"), "2001:db8:0:0");
	assert.deepEqual([shorten("2001:db8:1:2::9", 3), shorten("203.0.113.9", 3)], ["2001:db8:1", "203.0.113"], "for a day's requests");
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
	const good: Ad = {
		format: "text",
		sponsored: "Northwind",
		title: "",
		desc: "Managed hosting.",
		ctatext: "Try it",
		url: "https://northwind.example/",
		img: "",
		img_width: 0,
		img_height: 0,
		alt: "",
		icon: "",
	};
	assert.deepEqual(creativeProblems(good), []);
	assert.equal(creativeProblems({ ...good, desc: "x".repeat(141), url: "javascript:alert(1)" }).length, 2);
	assert.equal(isWebAddress("https://user:pass@example.com/"), false);
});
