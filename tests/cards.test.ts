/** A cards ad: its cards as they are typed and kept, what a page gets, what each card did, and how a reader moves them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { actsIn, tellActs } from "../src/flight/acts.ts";
import { count } from "../src/flight/count.ts";
import { creativeProblems, picturesOf } from "../src/flight/creative.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { type Piece, piecesIn, scatter } from "../src/flight/inside.ts";
import { keeps } from "../src/flight/library.ts";
import { linksOf, setLink } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import type { Creative } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";
import { rest, shownOn } from "./page.ts";

const ORIGIN = "https://shop.example";
const picture = (letter: string) => `${letter.repeat(26)}.png`;

/** The usual flight with a cards ad in place of its text ad. */
async function dealt() {
	const it = await setUp();
	await add(it.db, "placements", { formats: ["text", "cards"] }, it.placement);
	const { cards: _, ...first } = exampleOf("cards");
	const cards = { card_2_title: "Boards", card_2_url: "https://example.com/2?a=1", card_2_img: picture("B"), card_2_alt: "Three boards" };
	await add(it.db, "creatives", { ...first, ...cards, img_width: "1200", img_height: "628" }, it.creative);
	const ad = async () => (await everything(it.db)).creatives.find((one) => one.id === it.creative) as Creative;
	return { ...it, ad };
}

test("cards are typed one part at a time, and kept as one list", async () => {
	const { db, creative, ad } = await dealt();
	assert.deepEqual(creativeProblems(await ad()), []);
	assert.deepEqual(piecesIn((await ad()).cards), [{ title: "Boards", url: "https://example.com/2?a=1", img: picture("B"), dark: "", alt: "Three boards" }]);
	// A form that sends one part changes only that. One with a gap in it closes up.
	await add(db, "creatives", { card_2_title: "Oak boards", card_4_title: "Sharpeners" }, creative);
	assert.deepEqual(
		piecesIn((await ad()).cards).map((one) => [one.title, one.url]),
		[
			["Oak boards", "https://example.com/2?a=1"],
			["Sharpeners", ""],
		],
	);
	assert.deepEqual(creativeProblems(await ad()), ["The link of card 3 isn’t a full web address, such as https://example.com/.", "Card 3 has no image."]);
	assert.equal(scatter(await ad()).card_3_title, "Sharpeners");
	// Emptied, a card is gone, and one card alone is no cards ad.
	const empty = Object.fromEntries(Object.keys(scatter(await ad())).map((name) => [name, ""]));
	await add(db, "creatives", empty, creative);
	assert.equal((await ad()).cards, "");
	assert.deepEqual(creativeProblems(await ad()), ["It has only one card. It needs two to six."]);
	await assert.rejects(add(db, "creatives", { card_2_img: "../../x.png" }, creative), /media library/);
});

test("every picture of every card is looked at, and none of them can be deleted", async () => {
	const { db, creative, ad } = await dealt();
	await add(db, "creatives", { card_2_dark: picture("E") }, creative);
	assert.deepEqual(
		picturesOf(await ad()).map((one) => one.what),
		["", "Card 2", "Card 2 on a dark page"],
	);
	for (const letter of ["A", "B", "E"]) assert.match((await keeps(db, picture(letter))) ?? "", /an ad uses it/);
	assert.equal(await keeps(db, picture("Z")), null);
});

test("each card is counted once for a showing, beside the ad’s own click", async () => {
	const { db, sqlite, shows, creative, ad, order } = await dealt();
	const shown = (await shows()) as { token: string; format: string; fields: { url: string; cards: Piece[] } };
	assert.equal(shown.format, "cards");
	assert.match(shown.fields.cards[0].url, /^https:\/\/example\.com\/2\?a=1&utm_source=shop/);
	assert.deepEqual(Object.keys(shown.fields.cards[0]), ["title", "url", "img", "alt"], "what is empty isn’t sent");
	const send = (act: unknown, after = 5, token = shown.token) => count(db, { v: 1, token, events: ["served", "seen", "click"], act }, ORIGIN, NOW + after);
	await send("card:2");
	await send("card:2");
	await send("card:1");
	const acts = async () => Object.fromEntries((await actsIn(db, [creative])).map((one) => [one.act, one.times]));
	assert.deepEqual(await acts(), { "card:1": 1, "card:2": 1 });
	assert.deepEqual({ ...sqlite.prepare("SELECT served, seen, clicks FROM totals").get() }, { served: 1, seen: 1, clicks: 1 });
	assert.deepEqual({ ...sqlite.prepare("SELECT reason, refused FROM refused").get() }, { reason: "repeat", refused: 1 });

	// What isn't one of ours, comes too soon or is over the day's limit counts nothing.
	const other = ((await shows()) as { token: string }).token;
	for (const act of ["card:7", "card:1,", "'", 3]) await send(act, 5, other);
	await send("card:2", 0.5, other);
	assert.deepEqual(await acts(), { "card:1": 1, "card:2": 1 });
	sqlite.exec("UPDATE acts SET today = 20000 WHERE act = 'card:2'");
	await send("card:2", 6, other);
	assert.deepEqual(await acts(), { "card:1": 1, "card:2": 1 });

	assert.deepEqual(
		tellActs(await ad(), await actsIn(db, [creative]))?.rows.map((one) => [one.what, one.says, one.times]),
		[
			["Card 1", "Bread knives", 1],
			["Card 2", "Boards", 1],
		],
	);
	await setLink(db, order, "results", true, ACTOR, NOW);
	const key = String((await linksOf(db, order)).results);
	const page = await (await orderPage(new Request(`https://ads.example/results/${key}`), db, "results", key, async () => false, NOW + 60)).text();
	assert.match(page, /What each card did/);
	assert.match(page, /Card 2: Boards<\/th><td>1</);
});

test("a card is a link that counts itself, its picture waits until it is in view, and nothing moves by itself", async () => {
	const cards = [{ title: "<b>Boards</b>", url: "https://example.com/2", img: "B.png", alt: "Three boards" }];
	const first = { sponsored: "Acme", title: "Knives", url: "https://example.com/1", img: "A.png", alt: "A knife" };
	const { root, near, sent, close } = await shownOn("cards", { ...first, cards });
	const links = [...root().querySelectorAll<HTMLAnchorElement>(".card a")];
	assert.deepEqual(
		links.map((one) => [one.href, one.rel, one.querySelector(".title")?.textContent, one.querySelector("img")?.alt]),
		[
			["https://example.com/1", "sponsored nofollow noopener", "Knives", "A knife"],
			["https://example.com/2", "sponsored nofollow noopener", "<b>Boards</b>", "Three boards"],
		],
	);
	const loaded = () => [...root().querySelectorAll("img")].map((one) => one.src);
	assert.deepEqual(loaded(), ["", ""]);
	near.get(links[1].parentElement as Element)?.();
	assert.deepEqual(loaded(), ["", "https://ads.example/v1/image/B.png"]);
	assert.deepEqual(
		[...root().querySelectorAll("button")].map((one) => one.getAttribute("aria-label")),
		["Previous card", "Next card"],
	);
	await rest(1050);
	links[1].click();
	links[1].click();
	links[0].click();
	const clicks = sent.filter((one) => one.body.act);
	assert.deepEqual(
		clicks.map((one) => one.body.act),
		["card:2", "card:1"],
	);
	assert.deepEqual(clicks[0].body.events, ["served", "seen", "click"]);
	close();
});
