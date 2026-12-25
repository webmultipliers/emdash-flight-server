/** A coupon: its code, the day it ends, what is counted of it here and what only its shop knows. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { actsIn, redeem, tellActs } from "../src/flight/acts.ts";
import { mailText } from "../src/flight/block.ts";
import { count } from "../src/flight/count.ts";
import { creativeProblems, type Fields } from "../src/flight/creative.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { linksOf } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";
import { rest, shownOn } from "./page.ts";

const day = (after: number) => new Date((NOW + after * 86400) * 1000).toISOString().slice(0, 10);

/** The usual flight with a coupon in place of its text ad. */
async function offered(more = {}) {
	const it = await setUp();
	await add(it.db, "placements", { formats: ["text", "coupon"] }, it.placement);
	await add(it.db, "creatives", { ...exampleOf("coupon"), ...more }, it.creative);
	return { ...it, ad: async () => (await everything(it.db)).creatives[0] };
}

test("a coupon needs a code, and doesn’t show once its last day is over", async () => {
	assert.deepEqual(creativeProblems({ ...exampleOf("coupon"), coupon: "" }), ["It has no code to copy."]);
	assert.deepEqual(creativeProblems({ ...exampleOf("coupon"), coupon: "x".repeat(31) }), ["Its code is over 30 characters."]);
	const { shows, state, db, creative } = await offered({ coupon_ends: day(0) });
	const shown = (await shows()) as { format: string; token: string; fields: Fields };
	assert.deepEqual([shown.format, shown.fields.coupon, shown.fields.coupon_ends], ["coupon", "BREAD20", day(0)]);
	assert.equal((await state()).state, "Live");
	assert.deepEqual(await shows(NOW + 86400, shown.token), { keep: false }, "a page that is still open lets it go");
	await add(db, "creatives", { coupon_ends: day(-1) }, creative);
	assert.deepEqual(await shows(), { keep: false });
	assert.match((await state()).problems.join(), /Its code ended on/);
	assert.match(mailText(exampleOf("coupon"), "k".repeat(16), "Sponsored", "https://ads.example"), /The code is BREAD20, until December 31, 2099\./);
});

test("copies are counted here, and what was redeemed is named as typed, by each side", async () => {
	const { db, shows, creative, order, ad, sqlite } = await offered();
	const { token } = (await shows()) as { token: string };
	for (const _ of [1, 2]) await count(db, { v: 1, token, events: ["served", "seen"], act: "copy" }, "https://shop.example", NOW + 5);
	assert.deepEqual({ ...sqlite.prepare("SELECT served, seen, clicks FROM totals").get() }, { served: 1, seen: 1, clicks: 0 });

	const { order: key, results } = await linksOf(db, order);
	const at = (kind: "order" | "results", init?: RequestInit) =>
		orderPage(
			new Request(`https://ads.example/${kind}/${kind === "order" ? key : results}`, init),
			db,
			kind,
			String(kind === "order" ? key : results),
			async () => false,
			NOW + 60,
		);
	const send = (redeemed: string) =>
		at("order", {
			method: "POST",
			headers: { Origin: "https://ads.example", "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ do: "redeemed", ad: String(creative), redeemed }).toString(),
		});
	assert.match(await (await at("order")).text(), /how often the code was redeemed/);
	assert.equal((await send("1,204")).status, 303);
	assert.equal((await send("many")).status, 422);
	assert.equal((await send("")).status, 422);
	await redeem(db, creative, "us", "900", NOW);
	await redeem(db, creative, "us", "950", NOW + 60);
	const rows = tellActs(await ad(), await actsIn(db, [creative]))?.rows.map((one) => [one.what, one.says.split(" on ")[0], one.times]);
	assert.deepEqual(rows, [
		["Copied", "Counted", 1],
		["Redeemed", "Typed by the sponsor", 1204],
		["Redeemed", "Typed by the website", 950],
	]);
	const page = await (await at("results")).text();
	assert.match(page, /Copied: Counted on the website<\/th><td>1</);
	assert.match(page, /Typed by the sponsor on [^<]*<\/th><td>1,204</);
	assert.doesNotMatch(page, /name="redeemed"/, "a page that is passed on changes nothing");
});

test("the button copies the code, and marks it where the browser doesn’t let it", async () => {
	const fields = { sponsored: "Acme", title: "20% off", ctatext: "See", url: "https://example.com/", coupon: "<BREAD>", coupon_ends: "2027-03-01" };
	const copied: string[] = [];
	const { root, sent, close, window } = await shownOn("coupon", fields);
	assert.equal(root().querySelector(".code")?.textContent, "<BREAD>");
	assert.equal(root().querySelector(".ends")?.textContent, "Until March 1, 2027");
	const button = root().querySelector("button") as HTMLButtonElement;
	const marked: unknown[] = [];
	Object.assign(window, { getSelection: () => ({ selectAllChildren: (one: Element) => marked.push(one.className) }) });
	await rest(1050);
	button.click();
	await rest();
	assert.deepEqual([marked, sent.filter((one) => one.body.act).length], [["code"], 0]);
	Object.defineProperty(window.navigator, "clipboard", { value: { writeText: async (words: string) => copied.push(words) } });
	button.click();
	await rest();
	button.click();
	await rest();
	assert.deepEqual(copied, ["<BREAD>", "<BREAD>"]);
	assert.equal(root().querySelector("[role=status]")?.textContent, "Copied");
	const acts = sent.filter((one) => one.body.act);
	assert.deepEqual(
		acts.map((one) => [one.body.act, one.body.events]),
		[["copy", ["served", "seen"]]],
	);
	close();
});
