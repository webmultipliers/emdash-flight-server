/** Flights for some words, languages, kinds of visit, places and the reader's own hours: how each is typed, chosen and explained. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { held, taken } from "../src/flight/availability.ts";
import { decide, type Near, read } from "../src/flight/decide.ts";
import { inspect } from "../src/flight/inspect.ts";
import { readLanguages } from "../src/flight/languages.ts";
import { CAME_FROM, finder, NO_AIMS, pageKey, rulesOf, SOURCES } from "../src/flight/pages.ts";
import { inPlace, readPlaces } from "../src/flight/regions.ts";
import { tagsOf } from "../src/flight/check.ts";
import { screen } from "../src/flight/screens.ts";
import { topicsIn } from "../src/flight/topics.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";
import { onPage } from "./page.ts";

const TEXAS: Near = { region: ["Texas", "TX"], city: "Austin", zone: "America/Chicago" };

/** A site with one flight, asked as a page would. */
async function asking() {
	const world = await setUp();
	const ask = async (visit: object = {}, near: Near = {}, { keys = [] as string[], country = "US", now = NOW } = {}) => {
		const body = { v: 1, site: "shop", keys, shown: [], placements: [{ id: "top" }], visit };
		return decide(world.db, body, "https://shop.example", now, undefined, () => 0, false, country, false, near);
	};
	const shows = async (...args: Parameters<typeof ask>) => {
		const [first] = (await ask(...args))?.placements ?? [];
		return first !== undefined && "token" in first;
	};
	const why = async (values: Record<string, unknown>) =>
		(await inspect(world.db, await everything(world.db), { page: "/", ...values }, NOW))?.flights[0].reason;
	return { ...world, ask, shows, why };
}

test("places are read with their country, and a name that repeats needs its region", () => {
	assert.deepEqual(readPlaces("Texas, us\nÎle-de-France, France", "regions"), { places: "Texas, US;Île-de-France, FR", bad: null });
	assert.deepEqual(readPlaces("Austin, Texas, US; Paris, FR", "cities"), { places: "Austin, Texas, US;Paris, FR", bad: null });
	for (const bad of ["Texas", "Texas, Narnia", ", US", "Austin, Texas, US"]) assert.equal(readPlaces(bad, "regions").bad, bad, bad);
	const paris = { country: "US", region: ["Texas", "TX"], city: "Paris" };
	assert.deepEqual(
		[inPlace([], ["Paris, FR"], paris), inPlace([], ["Paris, TX, US"], paris), inPlace([], ["Paris, US"], paris), inPlace(["texas, US"], [], paris)],
		[false, true, true, true],
	);
	assert.equal(inPlace(["Ile de France, FR"], [], { country: "FR", region: ["Île-de-France", "IDF"] }), true, "accents and dashes make no difference");
	assert.equal(inPlace(["Texas, US"], ["Austin, US"], {}), false);
});

test("a flight for some regions or cities shows only there, and nothing keeps where a reader is", async () => {
	const { db, sqlite, flight, ask, shows, why } = await asking();
	await add(db, "flights", { regions: "Texas, US", cities: "Boston, Massachusetts, US" }, flight);
	const boston = { region: ["Massachusetts", "MA"], city: "Boston" };
	assert.deepEqual(
		[await shows({}, TEXAS), await shows({}, boston), await shows({}, { ...boston, city: "Salem" }), await shows({}, {})],
		[true, true, false, false],
	);
	assert.equal(await shows({}, TEXAS, { country: "MX" }), false, "the country has to fit too");
	const answer = JSON.stringify(await ask({}, TEXAS));
	const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('flights', 'changes')").all() as { name: string }[];
	const kept = JSON.stringify(tables.map(({ name }) => sqlite.prepare(`SELECT * FROM "${name}"`).all()));
	for (const word of ["Texas", "Austin", "Boston", "Chicago"]) assert.equal((answer + kept).includes(word), false, word);

	assert.deepEqual(
		[
			await why({ country: "US", region: "tx" }),
			await why({ country: "US", region: "Texas" }),
			await why({ country: "US", region: "Ohio" }),
			await why({ country: "US" }),
		],
		["place", "in", "place", "place"],
	);
	await assert.rejects(add(db, "flights", { regions: "Texas" }, flight), /Texas/);
});

test("a flight goes by the reader's own clock when it says so, and doesn't show where that isn't known", async () => {
	const { db, flight, ask, shows, why } = await asking();
	// It is noon in New York, 11 in Chicago and 6 in the evening in Berlin.
	await add(db, "flights", { hours: "10-12", clock: "reader" }, flight);
	const at = (zone?: string) => shows({}, { zone });
	assert.deepEqual(
		[await at("America/Chicago"), await at("America/New_York"), await at("Europe/Berlin"), await at(), await at("Nowhere/Land")],
		[true, false, false, false, false],
	);
	const late = await ask({}, TEXAS, { now: NOW + 3500 });
	assert.equal(late?.again, 101, "the page asks again as the reader's hour ends");
	assert.deepEqual([await why({ clock: "11" }), await why({ clock: "12" }), await why({})], ["in", "hours", "hours"]);
});

test("a flight is for the pages in a language, the kinds of visit and the readers it names", async () => {
	const { db, flight, shows, why } = await asking();
	assert.deepEqual(readLanguages("nl, German"), { languages: "nl,de", bad: null });
	assert.equal(readLanguages("Klingonish").bad, "Klingonish");

	await add(db, "flights", { languages: "nl", sources: ["search", "social"], data: "full" }, flight);
	const fits = { language: "nl", source: "search", less: false };
	assert.deepEqual(
		[
			await shows(fits),
			await shows({ ...fits, language: "en" }),
			await shows({ ...fits, source: "direct" }),
			await shows({ ...fits, less: true }),
			await shows(),
		],
		[true, false, false, false, false],
	);
	const said = { language: "nl", source: "social" };
	assert.deepEqual(
		[await why(said), await why({ ...said, language: "" }), await why({ ...said, source: "" }), await why({ ...said, less: "1" })],
		["in", "language", "source", "data"],
	);
	await add(db, "flights", { languages: "", sources: [], data: "less" }, flight);
	assert.deepEqual([await shows({ less: true }), await shows()], [true, false]);
});

test("what a page says about its visit is read, or left out", () => {
	const about = (visit: unknown) => read({ v: 1, site: "shop", placements: [{ id: "top" }], visit })?.about;
	assert.deepEqual(about({ language: "nl", source: "search", less: true }), { language: "nl", source: "search", less: true });
	const none = { language: "", source: "", less: false };
	for (const bad of [null, "nl", { language: "<b>", source: "https://search.example/?q=me", less: "yes" }]) assert.deepEqual(about(bad), none);
	assert.ok(JSON.stringify({ visit: { language: "nl", source: "search", less: false } }).length <= 100, "a question grows by a hundred bytes at most");
});

test("which websites are taken for a search engine or a social network", () => {
	const kind = (host: string) => CAME_FROM.find(([, hosts]) => new RegExp(hosts).test(host))?.[0] ?? "link";
	for (const host of ["www.google.com", "google.co.uk", "www.bing.com", "duckduckgo.com", "search.yahoo.com"]) assert.equal(kind(host), "search", host);
	for (const host of ["l.facebook.com", "t.co", "www.reddit.com", "x.com", "out.reddit.com", "lnkd.in"]) assert.equal(kind(host), "social", host);
	for (const host of ["news.example", "docs.google.com", "notfacebook.com", "facebook.com.evil.test", "netflix.com"]) assert.equal(kind(host), "link", host);
	assert.ok(CAME_FROM.every(([one]) => one in SOURCES));
});

test("a word is listed like a page, found whole, and read without its accents", async () => {
	assert.deepEqual(["word:Sourdough", "word:rye-bread", "word:パン", "word:", "word:a,b"].map(pageKey), [
		"word:sourdough",
		"word:rye-bread",
		"word:パン",
		null,
		null,
	]);
	const found = (key: string, text: string) => new RegExp(finder(key)[1], "u").test(text);
	assert.deepEqual(
		[
			found("word:rye", "a rye loaf"),
			found("word:rye", "fryer"),
			found("word:rye-bread", "rye  bread"),
			found("word:café", "the cafe there"),
			found("word:パン", "おいしいパンを焼く"),
		],
		[true, false, true, true, true],
	);
	const { db, site, flight, shows, why } = await asking();
	await add(db, "sites", { pages: "word:sourdough Sourdough\nword:rye Rye\ntopic:baking Baking\n/blog/* Blog" }, site);
	await add(db, "flights", { pages: ["word:sourdough", "word:rye", "/blog/*"] }, flight);
	const on = (...keys: string[]) => shows({}, {}, { keys });
	assert.deepEqual([await on("/blog/*", "word:rye"), await on("/blog/*"), await on("word:rye"), await on()], [true, false, false, false]);
	assert.deepEqual([await why({ page: "/blog/a", targeting: "word:rye" }), await why({ page: "/blog/a" })], ["in", "words"]);
	await add(db, "flights", { pages: [], except_pages: ["word:sourdough"] }, flight);
	assert.deepEqual([await on("word:sourdough"), await on("/blog/*"), await on()], [false, true, true], "the script knows every page's words");
});

test("two bookings clash only where somebody could be for both", async () => {
	const { db, flight } = await setUp();
	await add(db, "flights", { tier: "paid", voice: 100, regions: "Texas, US", languages: "en", sources: ["search"] }, flight);
	const all = await everything(db);
	const want = { sponsor: 99, placement: all.placements[0].id, tier: "paid", voice: 100 };
	const clash = (aims: Partial<typeof NO_AIMS>) => taken({ ...want, ...rulesOf({ ...NO_AIMS, ...aims }) }, held(all, "2027-01-10")).length > 0;
	assert.deepEqual(
		[clash({}), clash({ regions: "Ohio, US" }), clash({ cities: "Austin, Texas, US" }), clash({ languages: "nl" }), clash({ sources: "social,search" })],
		[true, false, true, false, true],
	);
});

const TAGS = `<!doctype html><head><title>Rye</title>
<!-- <meta property="article:tag" content="Old"> -->
<meta property="article:section" content="Home &amp; Baking"><meta content='Crème brûlée' property='article:tag'><meta name=KEYWORDS content="bread, Rye Bread, _Oats">
<script type="application/ld+json; charset=utf-8">{"@graph":[{"@type":"Article","articleSection":["Recipes"],"keywords":[{"@type":"DefinedTerm","name":"Sourdough"},"Rye bread"]},{"@type":"ItemList","itemListElement":[{"@type":"Article","keywords":"Knives"}]}]}</script>
<script type="application/ld+json">{broken</script></head><body><div data-flight="top"></div></body>`;

test("a page's tags for search engines are its topics, on the server and in the browser alike", async () => {
	const found = topicsIn(TAGS);
	const keys = ["topic:home-baking", "topic:creme-brulee", "topic:bread", "topic:rye-bread", "topic:oats", "topic:recipes", "topic:sourdough"];
	assert.deepEqual(
		found.map((one) => one.key),
		keys,
	);
	assert.deepEqual([found[0].name, found[1].name], ["Home & Baking", "Crème brûlée"]);
	assert.deepEqual(topicsIn("<meta name=description content=bread>"), []);

	const { asked, close } = await onPage(TAGS, {
		topics: ["creme-brulee", "sourdough", "knives", "old", "bread", "recipes", "home-baking", "rye-bread", "oats", "pizza"],
	});
	assert.deepEqual(asked[0].placements[0].keys.sort(), [...keys].sort());
	close();
	const { asked: few, close: end } = await onPage(TAGS, { topics: ["bread", "pizza"] });
	assert.deepEqual(few[0].placements[0].keys, ["topic:bread"], "only what is on the site's list is sent");
	assert.equal(/creme|recipes|Sourdough/i.test(JSON.stringify(few)), false);
	end();
});

test("topics that the page sets itself win over its tags", async () => {
	const site = { topics: ["bread"] };
	const keys = async (html: string, before?: string) => {
		const { asked, close } = await onPage(html, site, before);
		close();
		return asked[0].placements[0].keys;
	};
	assert.deepEqual(await keys(`<meta name="flight-targeting" content="topic:cake level:new">${TAGS}`), ["topic:cake", "level:new"]);
	assert.deepEqual(await keys(`<meta name="flight-targeting" content="level:new">${TAGS}`), ["level:new", "topic:bread"]);
	assert.deepEqual(await keys(TAGS.replace('data-flight="top"', 'data-flight="top" data-flight-targeting="topic:cake"')), ["topic:cake"]);
	assert.deepEqual(await keys(TAGS, "window.flight = { cmd: [() => flight.setConfig({ targeting: { topic: [] } })] };"), []);
});

test("an article with ordinary tags gets the ad for its topic, and the site's screen offers the tags of a page", async () => {
	const { db, site, flight } = await setUp();
	await add(db, "sites", { pages: "topic:bread Bread" }, site);
	await add(db, "flights", { pages: ["topic:bread"] }, flight);
	const { asked, close } = await onPage(TAGS, { topics: ["bread"] }, "", (sent) => decide(db, sent, "https://shop.example", NOW, undefined, () => 0));
	assert.deepEqual(asked[0].placements[0].keys, ["topic:bread"]);
	close();
	const without = await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW, undefined, () => 0);
	assert.equal("token" in (without?.placements[0] ?? {}), false);

	const all = await everything(db);
	const get = (async () => new Response(TAGS)) as unknown as typeof fetch;
	const tags = await tagsOf("https://shop.example/rye/", all.sites[0], get);
	assert.equal(tags.topics.length, 7);
	assert.match((await tagsOf("https://elsewhere.example/", all.sites[0], get)).problem ?? "", /isn’t one of/);
	const drawn = JSON.stringify(screen({ view: "sites", id: site }, all, { changes: [], days: [], images: [], tags }, "https://ads.example", NOW));
	assert.match(drawn, /topic:creme-brulee Crème brûlée/);
	assert.equal(drawn.includes('"value":"topic:bread bread"'), false, "one that is listed isn't offered again");
});
