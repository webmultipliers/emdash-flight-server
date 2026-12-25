/** Political ads: what the label says, the public notice, and that one with a gap doesn't run. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { renew } from "../src/flight/billing.ts";
import { purge } from "../src/flight/count.ts";
import { noticePage } from "../src/flight/notice.ts";
import { gapsIn, noticeOf, readNotice, writeNotice } from "../src/flight/political.ts";
import { forget, history } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";
import { shownOn } from "./page.ts";
import "./platform.ts";

const FULL = {
	sponsor: "Citizens for <Trees>",
	email: "office@trees.example",
	address: "1 Main Street, Springfield",
	money: "private",
	origin: "inside",
	method: "A fixed price for the days",
	about: "City council election, May 2, 2027",
	report: "ads@shop.example",
};
const never = async () => false;

async function marked(notice: Partial<typeof FULL> & Record<string, string> = FULL) {
	const records = await setUp();
	await add(records.db, "orders", { political: true, notice: writeNotice(notice) }, records.order);
	const order = async () => (await everything(records.db)).orders.find((one) => one.id === records.order)!;
	const open = async (json = false, key = "") =>
		noticePage(new Request("https://ads.example/notice"), records.db, key || (await order()).notice_key, json, never);
	return { ...records, its: order, open };
}

test("a notice is kept as it was typed, and only what can't be read is refused", () => {
	assert.deepEqual(readNotice("email: office@trees.example\nabout:  None \n\nmethod:"), { notice: "email: office@trees.example\nabout: None" });
	assert.equal(noticeOf("about: Vote: yes or no").about, "Vote: yes or no");
	// A line can't be made to say something about another field.
	assert.equal(writeNotice({ about: "None\nmoney: public" }), "about: None money: public");
	for (const [wrong, says] of [
		["who: me", /can’t be read/],
		["email: me", /email address in full/],
		["money: gold", /public or private/],
		["origin: Mars", /where the money is from/],
		["voting: javascript:alert(1)", /full address/],
		[`about: ${"x".repeat(151)}`, /150 characters/],
	] as const)
		assert.match(String(readNotice(wrong)), says);
});

test("a political ad says so, names who is behind it and links to its notice", async () => {
	const { shows, its, state, db, flight, order } = await marked();
	const shown = await shows();
	assert.equal(shown?.fields?.words, "Political advertisement");
	assert.deepEqual(shown?.fields?.notice, {
		by: "Sponsored by Citizens for <Trees>. About: City council election, May 2, 2027.",
		link: "Transparency notice",
		key: (await its()).notice_key,
	});
	assert.equal((await state()).state, "Live");
	await add(db, "orders", { notice: writeNotice({ ...FULL, about: "none", controller: "Big Oak Ltd.", payer: "Ada" }) }, order);
	await add(db, "flights", { countries: "US" }, flight);
	const near = await import("../src/flight/decide.ts").then(({ decide }) =>
		decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW, undefined, undefined, false, "US"),
	);
	assert.match(JSON.stringify(near), /Sponsored by Citizens for <Trees>, controlled by Big Oak Ltd\. Paid for by Ada\. Shown by where readers are\./);
});

test("any other ad is told nothing more", async () => {
	const { shows } = await setUp();
	assert.ok(!("notice" in (await shows())!.fields!) && !("words" in (await shows())!.fields!));
});

test("one whose notice has a gap doesn't run, and the flight says what is missing", async () => {
	for (const name of ["email", "address", "money", "origin", "method", "about", "report"] as const) {
		const { shows, state, its } = await marked({ ...FULL, [name]: "" });
		assert.equal((await shows())?.token, undefined, name);
		const { state: is, problems } = await state();
		assert.equal(is, "Not running");
		assert.equal(problems.length, 1);
		assert.match(problems[0], /its notice lacks: .+ Fill it in/);
		assert.equal(gapsIn(await its()).length, 1);
	}
	const { shows, db, order } = await marked();
	await add(db, "orders", { amount: "" }, order);
	assert.equal((await shows())?.token, undefined);
	await add(db, "orders", { kind: "comp", trade_value: "50" }, order);
	assert.ok((await shows())?.token);
	await add(db, "orders", { political: false, notice: "" }, order);
	assert.equal((await shows())?.fields?.notice, undefined);
});

test("anyone can read the notice, as a page and as JSON, with what the order knows", async () => {
	const { open, sqlite, site, placement, flight, creative, db, order } = await marked({ ...FULL, voting: "https://city.example/vote" });
	sqlite
		.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', ?, ?, ?, ?, 1900, 800, 37)")
		.run(site, placement, flight, creative);
	const page = await open();
	const html = await page.text();
	assert.equal(page.status, 200);
	for (const words of [
		"Citizens for &#60;Trees",
		"1,250.50",
		"Private, from inside the EU",
		"City council election",
		"1,900 times, seen 800 times",
		"Top: Every page",
		"No personal data",
	])
		assert.ok(html.includes(words), words);
	assert.ok(html.includes('href="https://city.example/vote"') && html.includes('href="mailto:ads@shop.example"'));
	const json = (await (await open(true)).json()) as Record<string, unknown>;
	assert.deepEqual([json.complete, json.voting, json.starts, json.publisher], [true, "https://city.example/vote", "2027-01-01", "Shop"]);
	await add(db, "flights", { cities: "Austin, Texas, US" }, flight);
	assert.match(await (await open()).text(), /IP address says they are in/);
	assert.equal((await open(false, "0".repeat(32))).status, 404);
	await add(db, "orders", { political: false }, order);
	assert.equal((await open()).status, 404);
});

test("its address stays, a renewal gets its own, and the log repeats nothing of it", async () => {
	const { db, order, its } = await marked();
	const { notice_key: key } = await its();
	assert.match(key, /^[a-f0-9]{32}$/);
	await add(db, "orders", { political: false }, order);
	await add(db, "orders", { political: true }, order);
	assert.equal((await its()).notice_key, key);
	const { id } = await renew(db, order, { starts: "2027-02-01", until: "", free: false }, ACTOR, NOW);
	const next = (await everything(db)).orders.find((one) => one.id === id)!;
	assert.deepEqual([next.political, next.notice], [1, (await its()).notice]);
	assert.match(next.notice_key, /^[a-f0-9]{32}$/);
	assert.notEqual(next.notice_key, key);
	assert.doesNotMatch(JSON.stringify(await history(db, "orders", order)), /trees|Main Street/i);
});

test("it goes with the sponsor's personal details, or seven years after the last day", async () => {
	const { db, its } = await marked();
	await purge(db, NOW + 6 * 365 * 86_400);
	assert.notEqual((await its()).notice, "");
	await purge(db, NOW + 7.2 * 365.25 * 86_400);
	assert.equal((await its()).notice, "");
	const other = await marked();
	await forget(other.db, other.sponsor, ACTOR, NOW);
	assert.equal((await other.open()).status, 404);
	assert.equal((await other.shows())?.token, undefined);
});

test("the page draws it as text, and opening the notice is no click on the ad", async () => {
	const notice = { by: "Sponsored by <b>Trees</b>.", link: "Transparency notice", key: "a".repeat(32) };
	const { root, sent, document, close } = await shownOn("cards", {
		...{ sponsored: "Trees", title: "Vote", desc: "x", ctatext: "Go", url: "https://trees.example/", img: "", alt: "", cards: [] },
		...{ words: "Political advertisement", notice },
	});
	const line = root().querySelector(".notice") as HTMLElement;
	assert.equal(root().querySelector(".label")?.textContent, "Political advertisement");
	assert.equal(document.querySelector("flight-message")?.getAttribute("aria-label"), "Political advertisement");
	assert.equal(line.textContent, "Sponsored by <b>Trees</b>. Transparency notice");
	assert.equal(line.getAttribute("part"), "notice");
	const link = line.querySelector("a") as HTMLAnchorElement;
	assert.equal(link.href, `https://ads.example/notice/${"a".repeat(32)}`);
	link.dispatchEvent(new (document.defaultView as Window & typeof globalThis).MouseEvent("click", { bubbles: true, cancelable: true }));
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.ok(!sent.some((one) => one.body.events?.includes("click")));
	close();
});
