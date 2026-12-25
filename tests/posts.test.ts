/** A sponsored post or an episode in a package, and what each part of a package costs. */

import "./platform.ts";

import assert from "node:assert/strict";
import { test } from "node:test";

import { type Discount, type Priced, pricesOf, quote, sayQuote, sayRules } from "../src/flight/pricing.ts";
import { pricedLines } from "../src/flight/prices.ts";
import { propose } from "../src/flight/proposals.ts";
import { bookRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { forget, remove, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";

const { mediaKit } = await import("../src/flight/kit.ts");

const SERVER = "https://ads.example";
const DAY = "2027-01-12";

/** A site that sells a package, with whatever else it needs. */
async function shop(pack: Values) {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true }, site);
	const id = await add(db, "packages", {
		...{ name: "Launch", placements: [String(placement)], days: 14, voice: "25", amount: "500", currency: "usd", post: "post", post_price: "400" },
		...pack,
	});
	const ask = (path: string, init?: RequestInit) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => crypto.randomUUID(),
			async () => false,
			NOW,
			storage().bucket,
		);
	};
	const send = (more: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				...{ form: crypto.randomUUID().replaceAll("-", ""), package: String(id), starts: DAY, sponsored: "Contoso", website: "https://contoso.example/" },
				...{ email: "ada@contoso.example", desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start", note: "" },
				...{ brief: "How we moved\n<b>200</b> shops", ...more },
			}).toString(),
		});
	const read = async (path: string) => (await ask(path)).text();
	/** Book the only request, and what came of it. */
	const book = async () => {
		const [request] = (await everything(db)).requests;
		const order = await bookRequest(db, request.id, null, "", ACTOR, NOW);
		const all = await everything(db);
		const its = <T extends { order_id: number }>(some: T[]) => some.filter((one) => one.order_id === order);
		return { all, order: all.orders.find((one) => one.id === order)!, flights: its(all.flights), mentions: its(all.mentions) };
	};
	return { ...records, id, ask, send, read, book };
}

const pack: Priced = {
	...{ amount: 50000, currency: "USD", days: 14, placements: "1", newsletter_id: 0, post: "post", post_price: 40000, issues_price: null },
	...{ bundle: 0, seasons: "", rises: "", early_days: 0, early_percent: 0 },
};
const code: Discount = { code: "SPRING10", percent: 10, amount: null, currency: "USD" };
const days = Array.from({ length: 14 }, (_, at) => `2027-07-${String(at + 1).padStart(2, "0")}`);

test("a discount leaves the post's price alone, and a wide code doesn't", () => {
	const its = quote(pack, days, "2027-01-10", code)!;
	assert.deepEqual([its.total, its.shares], [49000, { ads: 9000, issues: 0, post: 40000 }]);
	assert.deepEqual(sayQuote(its), ["Sponsored post: $400.00", "Ad space: $100.00", "Code SPRING10, 10% less on the ad space: −$10.00"]);
	const wide = quote(pack, days, "2027-01-10", { ...code, wide: 1 })!;
	assert.deepEqual([wide.total, wide.shares], [45000, { ads: 9000, issues: 0, post: 36000 }]);
	const off = { ...code, percent: 0, amount: 25000 };
	assert.equal(quote(pack, days, "2027-01-10", off)?.total, 40000, "an amount never takes more than the prices it is for");
	assert.equal(quote(pack, days, "2027-01-10", { ...off, wide: 1 })?.total, 25000);
});

test("every rule changes only the ad space, where each part has its price", () => {
	const all = { ...pack, seasons: "July +50%", bundle: 10, early_days: 30, early_percent: 20, rises: "last 25% +100%" };
	const its = quote(
		all,
		days,
		"2027-01-10",
		undefined,
		days.map(() => 10),
	)!;
	// 100 less 10%, then 50% and 100% of that more, then 20% less.
	assert.deepEqual([its.total, its.shares], [40000 + 18000, { ads: 18000, issues: 0, post: 40000 }]);
	assert.ok(its.steps.every(({ why }) => why.includes("on the ad space")));
	assert.match(sayRules(all), /^Sponsored post: \$400\.00\. Ad space: \$100\.00\. Taking all of it together makes the ad space 10% less\./);
	// With one price, they change all of it, as before.
	const one = quote({ ...all, post_price: null }, days, "2027-01-10", undefined, [])!;
	assert.deepEqual([one.total, one.shares], [50000 * 0.9 * 1.5 * 0.8, undefined]);
});

test("what nobody typed is the rest, and without ad space everything moves together", () => {
	const three = { ...pack, newsletter_id: 1, issues_price: 7000 };
	assert.deepEqual(pricesOf(three), { ads: 3000, issues: 7000, post: 40000 });
	assert.equal(pricesOf({ ...three, issues_price: null }), null, "nobody said how the rest is divided");
	assert.equal(pricesOf({ ...pack, amount: null }), null);
	const letter = { ...pack, placements: "", newsletter_id: 1, issues_price: null };
	const its = quote(letter, ["2027-07-01"], "2027-01-10", code)!;
	assert.deepEqual([its.total, its.shares], [45000, { ads: 0, issues: 9000, post: 36000 }]);
});

test("one request for a post and a share of a placement becomes one order, one flight and one mention, each at its price", async () => {
	const { db, send, read, book, site } = await shop({});
	await add(db, "codes", { site_id: String(site), code: "SPRING10", percent: 10, currency: "usd" });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("in 25% of the views, and a sponsored post that Shop makes with you") && page.includes("What it should be about"), page);
	assert.ok(page.includes("Sponsored post: $400.00. Ad space: $100.00."));

	const without = await send({ brief: "" });
	assert.ok(without.status === 422 && (await without.text()).includes("Write what the post should be about."));
	const sent = await send({ code: "spring10", quoted: "1 49000 USD" });
	assert.equal(sent.status, 303, await sent.text());
	const path = sent.headers.get("Location") as string;
	const summary = await read(`${path}?summary`);
	assert.ok(summary.includes("Sponsored post, out on January 12, 2027") && summary.includes("&#60;b&#62;200&#60;/b&#62; shops"));
	assert.ok(summary.includes("Code SPRING10, 10% less on the ad space: −$10.00") && summary.includes("$490.00"));
	assert.ok((await read(path)).includes("&#60;b&#62;200&#60;/b&#62; shops"));

	const { all, order, flights, mentions } = await book();
	assert.deepEqual([order.amount, order.status, flights.length, mentions.length], [49000, "draft", 1, 1]);
	assert.deepEqual([flights[0].price, mentions[0].price], [9000, 40000]);
	assert.equal(pricedLines(order, all)?.length, 2, "they count at once");
	assert.deepEqual([mentions[0].kind, mentions[0].site_id, mentions[0].day, mentions[0].name], ["post", site, DAY, "Sponsored post"]);
	assert.ok(mentions[0].creative_id === flights[0].creative_id && mentions[0].key.length === 12);
	const told = await read(path);
	assert.ok(told.includes("Sponsored post, January 12, 2027") && told.includes("$400.00") && told.includes("$90.00"));

	await forget(db, order.sponsor_id, ACTOR, NOW);
	const [kept] = (await everything(db)).requests;
	assert.ok(kept.brief === "" && !kept.agreed.includes("shops"));
});

test("a package can be a post alone, which needs no ad", async () => {
	const { db, id, ask, send, read, book, site } = await shop({ name: "A post", placements: [], voice: "0", amount: "400", post_price: "" });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("A sponsored post that Shop makes with you") && !page.includes('name="desc"') && !page.includes("Takes "), page);
	const kit = await (await mediaKit(db, null, NOW)).text();
	assert.ok(kit.includes("A sponsored post that Shop makes with you") && !kit.includes('id="try"') && !kit.includes('id="needs"'));
	const sent = await send({ desc: "", ctatext: "" });
	assert.equal(sent.status, 303, await sent.text());
	const drawn = async (view: "requests" | "orders", which: number) =>
		JSON.stringify(screen({ view, id: which }, await everything(db), { changes: [], days: [], images: [], said: [] }, SERVER, NOW));
	assert.ok((await drawn("requests", 1)).includes("What it should be about"));
	const { order, flights, mentions, all } = await book();
	assert.deepEqual([flights.length, mentions.length, mentions[0].creative_id, mentions[0].link], [0, 1, 0, "https://contoso.example/start"]);
	assert.deepEqual([order.starts, order.ends, mentions[0].price], [DAY, DAY, null]);
	assert.equal(
		all.creatives.some((one) => one.sponsor_id === order.sponsor_id),
		false,
	);
	const theirs = await read(sent.headers.get("Location") as string);
	assert.ok(theirs.includes("What your ad still needs") === true && !theirs.includes("There is no ad yet"), theirs);
	await assert.rejects(remove(db, "sites", site, ACTOR, NOW), /in use/);
	assert.equal((await ask(`/shop/sponsor?price=${id}&starts=${DAY}`)).status, 200);
	assert.match(await propose(db, "packages", id, { sponsor: "Fabrikam", starts: DAY, ends: "2027-01-20" }, ACTOR, NOW), /ready to send/);
});

test("prices of parts that can't be true aren't kept", async () => {
	const { db, id, site } = await shop({});
	await assert.rejects(add(db, "packages", { amount: "300" }, id), /cost more than all of it/);
	await assert.rejects(add(db, "packages", { amount: "" }, id), /price of all of it/);
	const letter = await add(db, "newsletters", { site_id: String(site), name: "Letter", spots: 1 });
	await assert.rejects(add(db, "packages", { newsletter_id: String(letter), issues: 1 }, id), /each cost, or neither/);
	await add(db, "packages", { newsletter_id: String(letter), issues: 1, issues_price: "40" }, id);
	const [kept] = (await everything(db)).packages;
	assert.deepEqual(pricesOf(kept), { ads: 6000, issues: 4000, post: 40000 });
	await add(db, "packages", { post: "", newsletter_id: "" }, id);
	const [plain] = (await everything(db)).packages;
	assert.deepEqual([plain.post_price, plain.issues_price], [null, null], "a price goes with its part");
});
