/** Sealed offers: what a sponsor sends, what the operator compares, and that nobody learns anything about another one. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { deals } from "../src/flight/deals.ts";
import { bookRequest, declineSeveral, rivalsOf } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import type { Values } from "../src/flight/store.ts";
import { ACTOR, add, always, everything, NOW, r2, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const DAY = 86_400;

async function shop(more: Values = {}) {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true, letters: true, reply_to: "hello@shop.example" }, site);
	const pack = await add(db, "packages", {
		...{ name: "Top", placements: [String(placement)], days: 7, voice: 50, amount: "300", currency: "usd", offers_until: "2027-01-20" },
		...more,
	});
	const ask = (path: string, init?: RequestInit, now = NOW) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => crypto.randomUUID(),
			async () => false,
			now,
			r2().bucket,
			fetch,
			"/* prices */",
			async () => false,
		);
	};
	const send = (name: string, price: string, its: Record<string, string> = {}, now = NOW) =>
		ask(
			"/shop/sponsor",
			{
				method: "POST",
				headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({
					...{ form: crypto.randomUUID().replaceAll("-", ""), package: String(pack), starts: "2027-02-01", sponsored: name },
					...{ website: `https://${name.toLowerCase()}.example/`, email: `ada@${name.toLowerCase()}.example`, desc: "Fast.", ctatext: "See" },
					...{ url: `https://${name.toLowerCase()}.example/`, note: "", quoted: "" },
					...{ [`price-${pack}`]: price, [`share-${pack}`]: "50" },
					...its,
				}).toString(),
			},
			now,
		);
	const read = async (path: string, now = NOW) => (await ask(path, undefined, now)).text();
	const requests = async () => (await everything(db)).requests;
	return { ...records, pack, ask, send, read, requests };
}

test("an offer names its own share and price, and both are checked", async () => {
	const { send, read, requests, pack } = await shop({ seasons: "February +50%", rises: "last 99% +10%", early_days: 1, early_percent: 10 });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Offers from $300.00") && page.includes("January 20, 2027") && page.includes(`name="price-${pack}"`));
	assert.ok(!page.includes("more in February"), "rules of the price don’t count");
	assert.equal(await read(`/shop/sponsor?price=${pack}&starts=2027-02-01`), "null");

	for (const [price, its, said] of [
		["299.99", {}, "Offers start at $300.00."],
		["", {}, "Write your price as a number"],
		["0", {}, "Write your price as a number"],
		["400", { [`share-${pack}`]: "51" }, "from 1 to 50"],
		["400", { [`share-${pack}`]: "0" }, "from 1 to 50"],
		["400", { [`share-${pack}`]: "2.5" }, "from 1 to 50"],
	] as [string, Record<string, string>, string][]) {
		const answer = await send("Contoso", price, its);
		assert.equal(answer.status, 422);
		assert.ok((await answer.text()).includes(said), said);
	}
	assert.equal((await requests()).length, 0);

	assert.equal((await send("Contoso", "1,250.50", { [`share-${pack}`]: "25" })).status, 303);
	const [one] = await requests();
	assert.deepEqual([one.amount, one.voice, one.offer_for, one.offers_until], [125050, 25, pack, "2027-01-20"]);
	const agreed = JSON.parse(one.agreed);
	assert.deepEqual([agreed.price, agreed.offer, agreed.steps, agreed.voice], ["$1,250.50", true, undefined, 25]);
});

test("without a least price any price will do, and what has no share asks for none", async () => {
	const { send, read, requests, pack } = await shop({ voice: 0, amount: "" });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Make an offer") && !page.includes(`share-${pack}`));
	assert.equal((await send("Contoso", "1")).status, 303);
	assert.equal((await requests())[0].voice, 0, "one that was sent anyway isn’t read");
});

test("a smaller share fits where a larger one doesn’t", async () => {
	const { db, send, pack, order, creative, placement } = await shop();
	await add(db, "orders", { status: "authorized", starts: "2027-02-01", ends: "2027-02-28" }, order);
	await add(db, "flights", {
		order_id: String(order),
		creative_id: String(creative),
		placement_id: String(placement),
		tier: "paid",
		voice: 70,
		starts: "2027-02-01",
	});
	const answer = await send("Contoso", "400");
	assert.equal(answer.status, 422);
	assert.ok((await answer.text()).includes("50% of the views isn’t free on those days"));
	assert.equal((await send("Contoso", "400", { [`share-${pack}`]: "20" })).status, 303);
});

test("nobody can learn from their pages that there is another offer, how many, or how high", async () => {
	const { db, send, read, requests, pack } = await shop();
	const mask = (page: string) => page.replaceAll(/[a-f0-9]{32}/g, "");
	const before = [await read("/shop/sponsor"), await read(`/shop/sponsor?price=${pack}&starts=2027-02-01`)];
	const mine = (await send("Contoso", "400")).headers.get("Location") as string;
	const pages = async () => [await read(mine), await read(`${mine}?summary`)].map(mask);
	const alone = await pages();
	for (const [name, price] of [
		["Fabrikam", "987.65"],
		["Tailspin", "555.55"],
	])
		assert.equal((await send(name, price)).status, 303);
	assert.deepEqual(await pages(), alone, "one’s own pages stay the same");
	const after = [await read("/shop/sponsor"), await read(`/shop/sponsor?price=${pack}&starts=2027-02-01`)];
	assert.deepEqual(after.map(mask), before.map(mask), "and so does the page for everyone");
	// A number that goes up by one would count them.
	const theirs = (await send("Woodgrove", "600")).headers.get("Location") as string;
	const [last] = await requests();
	assert.ok(last.id > 3 && !(await read(`${theirs}?summary`)).includes(`Request ${last.id}`));

	await declineSeveral(db, [last.id], ACTOR, NOW);
	const told = await read(theirs);
	assert.ok(told.includes("Declined") && !/other|another|higher|chose/i.test(told.slice(told.indexOf("<h1>"), told.indexOf("</header>"))));
});

test("offers end after their last day, in the time zone of the site, and then wait for the operator", async () => {
	const { db, send, read, ask, pack } = await shop();
	await send("Contoso", "400");
	const its = async (day: string) => deals(await everything(db), always(day)).find((one) => one.request);
	assert.equal((await its("2027-01-20"))?.waits, "", "until then there is nothing to do");
	assert.match((await its("2027-01-21"))?.waits ?? "", /Compare them and choose one/);

	const late = NOW + 11 * DAY;
	assert.ok(!(await read("/shop/sponsor", late)).includes(`value="${pack}"`));
	assert.equal((await send("Fabrikam", "500", {}, late)).status, 422);
	assert.equal((await ask("/shop/sponsor", undefined, late)).status, 200);
	const all = await everything(db);
	const drawn = JSON.stringify(screen({ view: "packages", id: pack }, all, { changes: [], days: [] } as never, SERVER, late));
	assert.ok(drawn.includes("Offers for it ended on January 20, 2027"));
});

test("the chosen offer becomes a draft, and the others that were ticked are turned down with it", async () => {
	const { db, send, requests, pack } = await shop();
	await send("Contoso", "400", { [`share-${pack}`]: "40" });
	await send("Fabrikam", "900");
	await send("Tailspin", "300", { starts: "2027-03-01" });
	const [tailspin, fabrikam, contoso] = await requests();
	assert.deepEqual(
		rivalsOf(contoso, await requests()).map(({ offer, meets }) => [offer.sponsored, meets]),
		[
			["Tailspin", false],
			["Fabrikam", true],
		],
	);
	const all = await everything(db);
	const drawn = JSON.stringify(screen({ view: "requests", id: contoso.id }, all, { changes: [], days: [] } as never, SERVER, NOW));
	assert.ok(drawn.includes("$900.00") && drawn.includes(`"initial_value":["${fabrikam.id}"]`));

	const again = { view: "requests", id: contoso.id, given: { sponsor: "new", others: "" } } as const;
	assert.ok(
		JSON.stringify(screen(again, all, { changes: [], days: [] } as never, SERVER, NOW)).includes('"initial_value":[]'),
		"an unticked one stays unticked",
	);

	const order = await bookRequest(db, contoso.id, null, "", ACTOR, NOW, "2027-02-01", undefined, [fabrikam.id, contoso.id]);
	const now = await everything(db);
	const made = now.orders.find((one) => one.id === order);
	assert.deepEqual([made?.status, made?.amount, now.flights.find((one) => one.order_id === order)?.voice], ["draft", 40000, 40]);
	const states = Object.fromEntries(now.requests.map((one) => [one.sponsored, one.status]));
	assert.deepEqual(states, { Contoso: "booked", Fabrikam: "declined", Tailspin: "new" });
	assert.equal(now.requests.find((one) => one.id === fabrikam.id)?.reply, "");

	// Only offers for the same package can be turned down this way.
	const usual = await add(db, "packages", { name: "Usual", placements: ["1"], days: 7, amount: "10", currency: "usd" });
	await send("Woodgrove", "", { package: String(usual), quoted: `${usual} 1000 USD`, starts: "2027-04-01" });
	const woodgrove = (await requests()).find((one) => one.sponsored === "Woodgrove");
	assert.equal(woodgrove?.offer_for, 0);
	await bookRequest(db, tailspin.id, null, "", ACTOR, NOW, "", undefined, [woodgrove?.id as number]);
	assert.equal((await requests()).find((one) => one.sponsored === "Woodgrove")?.status, "new");
});

test("two offers meet when they share a single day, the last of one and the first of the other", async () => {
	const { send, requests } = await shop();
	// Seven days each: February 1 to 7, then from the 7th, and from the 8th.
	await send("Contoso", "400", { starts: "2027-02-01" });
	await send("Fabrikam", "400", { starts: "2027-02-07" });
	await send("Tailspin", "400", { starts: "2027-02-08" });
	const all = await requests();
	const meeting = (name: string) => {
		const one = all.find((each) => each.sponsored === name);
		assert.ok(one);
		return rivalsOf(one, all)
			.filter((each) => each.meets)
			.map((each) => each.offer.sponsored)
			.sort();
	};
	assert.deepEqual([meeting("Contoso"), meeting("Fabrikam"), meeting("Tailspin")], [["Fabrikam"], ["Contoso", "Tailspin"], ["Fabrikam"]]);
});
