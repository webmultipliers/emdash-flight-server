/** What an ad still waits for: the same list on both sides, one reminder, and one word to the operator when the day is over. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { say } from "../src/flight/approvals.ts";
import { renew } from "../src/flight/billing.ts";
import { deals } from "../src/flight/deals.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { load, loadOrder } from "../src/flight/load.ts";
import { needsOf } from "../src/flight/needs.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import type { Values } from "../src/flight/store.ts";
import { watch } from "../src/flight/watch.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const DAY = 86400;

async function desk() {
	const its = await setUp();
	const { db, sqlite, order, sponsor, site } = its;
	await rememberServer(db, SERVER);
	await add(db, "sponsors", { contact: "mai@northwind.example" }, sponsor);
	await add(db, "sites", { letters: "check", reply_to: "desk@shop.example" }, site);
	await correspond(db, NOW);
	const { order: key } = await linksOf(db, order);
	return {
		...its,
		change: (values: Values) => add(db, "orders", values, order),
		page: async (now = NOW) => (await orderPage(new Request(`${SERVER}/order/${key}`), db, "order", String(key), async () => false, now)).text(),
		needs: async (answers: Parameters<typeof needsOf>[2] = [], today = "2027-01-10") => {
			const all = await loadOrder(db, order);
			return needsOf(all.orders[0], all, answers, today).map((one) => [one.what, one.done, one.says]);
		},
		letters: () =>
			sqlite.prepare("SELECT key, kind, subject, text FROM letters WHERE kind = 'ad'").all() as { key: string; kind: string; subject: string; text: string }[],
		alerts: () => (sqlite.prepare("SELECT subject, text FROM alerts WHERE subject LIKE '%was needed by%'").all() as { subject: string; text: string }[]) ?? [],
	};
}

test("the list says what is missing in plain words, and the sponsor and the operator read the same one", async () => {
	const { db, creative, order, change, page, needs } = await desk();
	await change({ status: "draft", starts: "2027-02-01", ends: "2027-02-28", ad_due: "2027-01-14" });
	assert.deepEqual(await needs(), [
		["words", true, ""],
		["approved", false, "The ad isn’t approved yet."],
		["paid", false, "$1,250.50 is still to be paid."],
	]);
	await add(db, "creatives", { format: "image", title: "", img: "", alt: "" }, creative);
	const list = await needs();
	assert.deepEqual(list.slice(0, 2), [
		["words", false, "Missing: the headline and what it shows, for people who can’t see it."],
		["picture", false, "The picture is missing."],
	]);
	const read = await page();
	assert.match(read, /What your ad still needs/);
	assert.match(read, /January 14, 2027<\/strong>: 4 days left/);
	const all = await load(db, { now: NOW, whole: { orders: [order] } });
	const seen = JSON.stringify(screen({ view: "orders", id: order }, all, { changes: [], days: [], images: [], said: [] }, SERVER, NOW));
	for (const [, , says] of list) for (const text of [read, seen]) assert.ok(text.includes(String(says)), String(says));

	await change({ status: "authorized", starts: "2027-01-01" });
	await add(db, "creatives", { format: "text" }, creative);
	assert.equal((await page()).includes("still needs"), false, "once it shows, there is nothing to wait for");
});

test("a sponsor is reminded once in the last days, and the operator hears once that the day is over", async () => {
	const { db, creative, order, change, letters, alerts, needs } = await desk();
	await change({ status: "draft", starts: "2027-02-01", ends: "2027-02-28", ad_due: "2027-01-14" });
	await correspond(db, NOW);
	assert.deepEqual(letters(), [], "four days are left");
	await correspond(db, NOW + DAY);
	await correspond(db, NOW + 2 * DAY);
	assert.deepEqual(
		letters().map((one) => one.subject),
		["Your ad on Shop is needed by January 14, 2027"],
	);
	assert.match(letters()[0].text, /3 days left\.\n\nWhat is still missing:\n- Your yes\. The ad isn’t approved/);
	assert.doesNotMatch(letters()[0].text, /\$/, "money has emails of its own");

	const all = await everything(db);
	const [sold, ad] = [all.orders.find((one) => one.id === order), all.creatives.find((one) => one.id === creative)];
	assert.ok(sold && ad);
	await watch(db, NOW + 4 * DAY);
	assert.deepEqual(alerts(), [], "it is the last day");
	await watch(db, NOW + 5 * DAY);
	await watch(db, NOW + 5 * DAY + 3600);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0].text, /The sponsor’s yes\. The ad isn’t approved[\s\S]*Nothing was cancelled/);
	assert.match(deals(await everything(db), always("2027-01-15")).find((one) => one.order?.id === order)?.waits ?? "", /needed by Jan 14, 2027/);
	assert.equal((await everything(db)).orders[0].status, "draft", "nothing is cancelled");

	await say(db, sold, ad, [], SERVER, NOW + 5 * DAY);
	await watch(db, NOW + 6 * DAY);
	assert.doesNotMatch(deals(await everything(db), always("2027-01-16")).find((one) => one.order?.id === order)?.waits ?? "", /needed by/);
	assert.equal(alerts().length, 1);

	const next = await renew(db, order, { starts: "2027-03-01" }, ACTOR, NOW);
	assert.equal((await everything(db)).orders.find((one) => one.id === next.id)?.ad_due, "", "a renewal has a day of its own");
	assert.equal((await needs())[2][0], "paid");
});
