/** What is pointed out about an ad before anyone approves it, and that none of it is in the way. */

import assert from "node:assert/strict";
import { test } from "node:test";

import type { Ad } from "../src/flight/creative.ts";
import { follow, followed, isPublic, known } from "../src/flight/follow.ts";
import { linksOf } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { contrast, weakSpots } from "../src/flight/spots.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";

const SERVER = "https://ads.example.com";
const GOOD: Ad = {
	...{ format: "text", sponsored: "Northwind", title: "", desc: "Hosting that people look after.", ctatext: "See the plans", url: "https://northwind.com/" },
	...{ img: "", img_width: 0, img_height: 0, alt: "", icon: "" },
};
const about = (ad: Partial<Ad>, html: string | null = null, sizes: string[] = []) => weakSpots({ ...GOOD, ...ad }, html, sizes).spots.map((one) => one.about);

test("an ad's words are looked at, and a good one is left alone", () => {
	assert.deepEqual(weakSpots(GOOD), { spots: [], unsure: [] });
	assert.deepEqual(about({ desc: "Rindfleischetikettierungsüberwachung done right." }), ["Message"]);
	assert.deepEqual(about({ desc: "BEST HOSTING EVER, really!!" }), ["Message", "Message"]);
	assert.deepEqual(about({ desc: "Hosting , managed." }), ["Message"]);
	assert.deepEqual(about({ ctatext: "Click here" }), ["Link text"]);
	assert.deepEqual(about({ url: "http://northwind.com/" }), ["Link"]);
	assert.deepEqual(about({ desc: "Works with NASA and the web." }), [], "one short name in capitals is a name");
});

test("a picture's shape, size and description are looked at, and what can't be is said", () => {
	const image = { format: "image", title: "Better hosting", img: "x", img_width: 1200, img_height: 628, alt: "A rack of servers" };
	assert.deepEqual(about(image), []);
	assert.match(weakSpots({ ...GOOD, ...image }).unsure.join(), /Words inside the picture weren’t looked at/);
	assert.deepEqual(about({ ...image, img_width: 500, img_height: 500 }), ["Picture", "Picture"]);
	for (const alt of ["", "Banner", "a logo", "hero-final.png"]) assert.deepEqual(about({ ...image, alt }), ["What it shows"], alt);
	const banner = { format: "banner", img: "x", img_width: 600, img_height: 500, alt: "Two servers" };
	assert.deepEqual(about(banner), [], "twice 300 by 250");
	assert.deepEqual(about(banner, null, ["728x90"]), ["Picture"]);
	assert.deepEqual(about({ ...banner, img_width: 301 }), ["Picture"]);
});

test("colors too close together are named, with what they were compared with", () => {
	assert.equal(Math.round(contrast([0, 0, 0], [255, 255, 255])), 21);
	const html = { format: "html", alt: "Hosting, from $5" };
	assert.deepEqual(about(html, "<style>.a{background:#fff;color:#ccc}</style>"), ["Colors"]);
	assert.deepEqual(about(html, '<p style="color:#ddd">Hi</p>'), ["Colors"], "on white, where the ad has no background");
	assert.deepEqual(about(html, "<style>body{background:#123}h1{color:white}</style>"), []);
	assert.deepEqual(about(html, "<style>body{background:url(x.png)}h1{color:white}</style>"), [], "nobody knows what the picture looks like");
	assert.match(weakSpots({ ...GOOD, ...html }, "<style>body{background:url(x.png)}h1{color:white}</style>").unsure[0], /couldn’t be read/);
	assert.match(weakSpots({ ...GOOD, ...html }, null).unsure[0], /couldn’t be read/);
	const started = performance.now();
	weakSpots({ ...GOOD, ...html }, `<style>${"/*".repeat(50_000)}${"{color:".repeat(30_000)}`);
	assert.ok(performance.now() - started < 1000, "code made to be slow isn't");
});

test("only an address on the public web is opened, however it is written", () => {
	for (const address of ["https://northwind.com/", "http://www.northwind.co.uk/a?b=c", "https://xn--bcher-kva.com/"])
		assert.equal(isPublic(address, SERVER), true, address);
	for (const address of [
		...[
			"http://127.0.0.1/",
			"http://2130706433/",
			"http://0x7f.1/",
			"http://0177.0.0.1/",
			"http://10.0.0.1/",
			"http://169.254.169.254/latest/meta-data/",
			"http://1.1.1.1/",
		],
		...["http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fd00::1]/", "http://１２７.0.0.1/"],
		...[
			"http://localhost/",
			"http://localhost./",
			"http://a.localhost/",
			"http://printer.local/",
			"http://db.internal/",
			"http://metadata.google.internal/",
			"http://router.lan/",
			"http://intranet/",
		],
		...["https://northwind.com:8443/", "http://northwind.com:22/", "https://user:pass@northwind.com/", "https://northwind.com@127.0.0.1/"],
		...["ftp://northwind.com/", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,x", "gopher://northwind.com/", ""],
		...["https://ads.example.com/_emdash/admin", "https://ADS.example.com./x"],
	])
		assert.equal(isPublic(address, SERVER), false, address);
});

/** A web of made-up answers, and what was asked of it. */
function web(pages: Record<string, number | string | Error>) {
	const asked: { url: string; init?: RequestInit }[] = [];
	const get = (async (url: string, init?: RequestInit) => {
		asked.push({ url, init });
		const page = pages[url] ?? 404;
		if (page instanceof Error) throw page;
		return typeof page === "string"
			? new Response("secret", { status: 302, headers: { Location: page } })
			: new Response(page === 204 ? null : "secret", { status: page });
	}) as typeof fetch;
	return { asked, get };
}

test("a link is followed step by step, and each step is checked before it is taken", async () => {
	const { asked, get } = web({
		...{
			"https://a.com/": 200,
			"https://a.com/www": "https://www.a.com/x",
			"https://www.a.com/x": 200,
			"https://a.com/other": "https://b.com/",
			"https://b.com/": 200,
		},
		...{ "https://a.com/in": "http://169.254.169.254/latest/", "https://a.com/own": `${SERVER}/_emdash/admin`, "https://a.com/js": "javascript:alert(1)" },
		...{ "https://a.com/loop": "/loop", "https://a.com/robots": 403, "https://a.com/busy": 429, "https://a.com/down": 500, "https://a.com/none": 530 },
		...{ "https://a.com/gone": new TypeError("fetch failed"), "https://a.com/slow": new DOMException("x", "TimeoutError") },
	});
	const state = async (path: string) => (await follow(`https://a.com/${path}`, SERVER, get)).state;
	assert.deepEqual([await state(""), await state("www"), await state("other")], ["ok", "ok", "away"]);
	assert.match((await follow("https://a.com/other", SERVER, get)).says, /another website: b\.com, not a\.com/);
	assert.deepEqual([await state("nowhere"), await state("down"), await state("none"), await state("gone")], ["broken", "broken", "broken", "broken"]);
	assert.deepEqual(
		[await state("robots"), await state("busy"), await state("slow")],
		["unsure", "unsure", "unsure"],
		"a website that turns robots away isn't broken",
	);
	assert.deepEqual([await state("in"), await state("own"), await state("js")], ["broken", "broken", "broken"]);
	assert.equal(
		asked.some(({ url }) => /169\.254|ads\.example/.test(url)),
		false,
		"none of those was opened",
	);
	asked.length = 0;
	assert.equal(await state("loop"), "unsure");
	assert.equal(asked.length, 5);
	for (const { init } of asked) {
		assert.equal(init?.redirect, "manual");
		assert.ok(init?.signal);
		assert.doesNotMatch(JSON.stringify(init?.headers), /example\.com|flight|northwind/i, "it says nothing of this server");
	}
	assert.equal((await follow("http://10.0.0.1/", SERVER, get)).state, "unsure");
	assert.equal(asked.length, 5);
});

test("a link is opened once a week, nothing of its page is kept, and a sponsor's page opens none", async () => {
	const { db, sqlite, creative, order } = await setUp();
	const { asked, get } = web({ "https://a.com/": "https://b.com/", "https://b.com/": 200, "https://a.com/off": 404 });
	const look = (now: number) => followed(db, ["https://a.com/", "https://a.com/off", "not a link"], SERVER, now, get);
	assert.equal((await look(NOW)).get("https://a.com/")?.state, "away");
	await look(NOW + 60);
	assert.equal(asked.length, 3);
	await look(NOW + 2 * 3600);
	assert.equal(asked.length, 4, "what was broken is looked at again");
	await look(NOW + 8 * 86400);
	assert.equal(asked.length, 7);
	assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM followed").all()), /secret/);

	await add(db, "creatives", { url: "https://a.com/off", ctatext: "Click here" }, creative);
	const { order: key } = await linksOf(db, order);
	const page = async () => (await orderPage(new Request(`${SERVER}/order/${key}`), db, "order", String(key), async () => false, NOW + 8 * 86400)).text();
	const real = globalThis.fetch;
	globalThis.fetch = () => assert.fail("a stranger's page opens nothing");
	try {
		const read = await page();
		assert.match(read, /Worth a look before you approve[\s\S]*page that isn’t there \(404\)[\s\S]*“Click here”[\s\S]*Approve this ad<\/button>/);
	} finally {
		globalThis.fetch = real;
	}
	assert.equal((await known(db, ["https://never.com/"], NOW)).size, 0);
	assert.equal((await everything(db)).orders[0].status, "authorized", "nothing is stopped");
});
