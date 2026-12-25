/** A page that says it has no ads, such as for a member: it asks nothing, places nothing, and leaves no room. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { onPage, rest } from "./page.ts";

const SLOTS = '<main><p id="intro">Welcome</p><div data-flight="top"></div></main>';
const OFF = '<meta name="flight-ads" content="off">';
const spot = { id: "after", selector: "#intro", position: "afterend", sizes: [], onlyBanners: false, height: 250 };
const site = { placements: [{ id: "top", selector: "", position: "", sizes: [], onlyBanners: false, height: 250 }, spot] };
const queue = (code: string) => `window.flight = { cmd: [] }; window.flight.cmd.push(() => { ${code} });`;

/** A page, what it asked, everything it sent, and how its slots are. */
async function read(html: string, before = "") {
	const sent: object[] = [];
	const slots = "window.look = () => [...document.querySelectorAll('[data-flight]')].map((one) => [one.dataset.flight, one.hidden, one.style.minHeight]);";
	const page = await onPage(html, site, slots + before, async (one) => {
		sent.push(one);
		return null;
	});
	const look = () => JSON.parse(String(page.window.eval("JSON.stringify(look())"))) as [string, boolean, string][];
	/** Do something on the page, and wait until it came to rest. */
	const run = async (code: string) => {
		const its = page.window.eval(code);
		await rest(300);
		return its;
	};
	return { ...page, sent, look, run };
}

test("a page that says so in its markup or in JavaScript sends nothing and moves nothing, and the same page without it asks", async () => {
	const plain = await read(SLOTS);
	assert.deepEqual(plain.asked.flatMap((one) => one.placements.map(({ id }) => id)).sort(), ["after", "top"]);
	assert.deepEqual(plain.look(), [
		["after", true, "250px"],
		["top", true, "250px"],
	]);
	plain.close();

	for (const [html, before] of [
		[OFF + SLOTS, ""],
		[SLOTS, queue("flight.setConfig({ ads: false })")],
		[SLOTS, queue("flight.setConfig({ ads: false, load: 'now' }); flight.request()")],
	]) {
		const { sent, look, close } = await read(html, before);
		assert.deepEqual(sent, []);
		assert.deepEqual(look(), [["top", true, ""]], "nothing is placed, and the slot leaves no room");
		close();
	}
});

test("what the page says in JavaScript goes before its markup, and can change", async () => {
	const { asked, run, look, close } = await read(OFF + SLOTS, queue("flight.setConfig({ ads: true })"));
	assert.equal(asked.length > 0, true);
	const before = asked.length;
	await run("flight.setConfig({ ads: false }); flight.request()");
	assert.equal(asked.length, before);
	assert.deepEqual(
		look().map(([, hidden]) => hidden),
		[true, true],
	);
	await run("flight.setConfig({ ads: true })");
	assert.equal(asked.length > before, true);
	close();
});

test("a page can hear that a slot stays empty, once", async () => {
	const { run, look, close } = await read(OFF + SLOTS, `window.heard = 0; document.addEventListener("flight:empty", () => window.heard++);`);
	await run("document.body.append('More')");
	assert.equal(await run("window.heard"), 1);
	assert.equal(look().length, 1);
	close();
});

test("nothing is put at the window's edge, between a list's items or over the page either", async () => {
	const spots = ["edge:bottom", "every:3", "leaving"].map((position, at) => ({
		...{ id: `spot-${at}`, selector: "main", position, sizes: [], onlyBanners: false, height: 0 },
	}));
	// These need another script of the server, which a page without ads doesn't load.
	const loads = async (html: string) => {
		const { window, asked, close } = await onPage(html, { placements: spots });
		const scripts = [...window.document.querySelectorAll("script")].map((one) => one.src);
		close();
		return { scripts, asked };
	};
	assert.deepEqual((await loads("<main></main>")).scripts, ["https://ads.example/v1/places.js"]);
	assert.deepEqual(await loads(`${OFF}<main></main>`), { scripts: [], asked: [] });
});
