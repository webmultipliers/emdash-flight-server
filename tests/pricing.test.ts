/** What a package costs on some days, who is told, and where a first price comes from. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { askingPrice, type Priced, quote, readRises, readSeasons, sayQuote, sayRules, suggested, writeRises, writeSeasons } from "../src/flight/pricing.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import type { Lately, Values } from "../src/flight/store.ts";
import { addDays } from "../src/flight/time.ts";
import { run } from "../src/flight/tools.ts";
import { add, everything, NOW, r2, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const plain: Priced = {
	amount: 30000,
	currency: "USD",
	days: 10,
	placements: "1",
	newsletter_id: 0,
	post: "",
	post_price: null,
	issues_price: null,
	bundle: 0,
	seasons: "",
	early_days: 0,
	early_percent: 0,
	rises: "",
};
const from = (day: string, many = 10) => Array.from({ length: many }, (_, at) => addDays(day, at));

test("seasons are read as people type them, and kept one way", () => {
	assert.equal(writeSeasons(readSeasons("jul −20, December: 25 %") ?? []), "July -20%, December +25%");
	assert.deepEqual(readSeasons(""), []);
	assert.deepEqual(readSeasons("May 0%"), []);
	for (const wrong of ["Winter 20", "December", "December +301%", "July -91%", "May 5, May 6", "ma"]) assert.equal(readSeasons(wrong), null, wrong);
});

test("each rule is a step, a season counts for its days, and the steps add up to the price", () => {
	assert.deepEqual(quote(plain, from("2027-01-11"), "2027-01-10"), { currency: "USD", base: 30000, steps: [], total: 30000 });
	const all = { ...plain, placements: "1,2", bundle: 10, seasons: "January +20%, February -50%", early_days: 30, early_percent: 5 };
	const its = quote(all, from("2027-01-25"), "2026-12-26");
	assert.ok(its);
	assert.deepEqual(sayQuote(its), [
		"Package: $300.00",
		"Taking all of it together, 10% less: −$30.00",
		"January, 20% more for 7 of 10 days: +$37.80",
		"February, 50% less for 3 of 10 days: −$40.50",
		"Asking 30 days ahead or more, 5% less: −$13.37",
	]);
	assert.equal(
		its.total,
		its.steps.reduce((so, one) => so + one.by, its.base),
	);
	assert.equal(quote(all, from("2027-01-25"), "2026-12-27")?.steps.length, 3, "29 days ahead isn't early");
	assert.equal(quote({ ...plain, bundle: 10 }, from("2027-01-25"), "2027-01-10")?.total, 30000, "one placement is no bundle");
	assert.equal(quote({ ...plain, placements: "", newsletter_id: 1, seasons: "March +50%" }, ["2027-02-25", "2027-03-04"], "2027-01-10")?.total, 37500);
	assert.equal(quote({ ...plain, amount: null, seasons: "January +20%" }, from("2027-01-25"), "2027-01-10"), null);
	assert.equal(askingPrice(all).amount, 27000);
	assert.equal(
		sayRules(all),
		"This is 10% less than $300.00, for taking all of it together. It costs 20% more in January, 50% less in February. Ask 30 days ahead or more, and it is 5% less.",
	);
});

test("a first price comes from what was counted, step by step, or says what is missing", () => {
	const did = (more: Partial<Lately> = {}): Lately => ({
		since: "2026-12-12",
		requests: 10_000,
		served: 8000,
		seen: 4000,
		clicks: 0,
		whole: true,
		days: [],
		...more,
	});
	const pack = { placements: "1", voice: 25, pages: "", choose: 0, days: 15, rate: 2000, amount: 5000, currency: "USD" };
	const its = suggested(pack, new Map([[1, did()]]));
	assert.deepEqual(
		its.steps.map((one) => one.is),
		["10,000", "2,500", "1,300", "630", "$13.00"],
	);
	assert.equal(its.price, 1300, "625 seen at $20 for 1,000 is $12.50");
	assert.equal(its.comes, 8000);
	const none = suggested({ ...pack, rate: null }, new Map([[1, did()]]));
	assert.equal(none.price, null);
	assert.equal(none.steps.length, 4);
	const missing = (more: object, lately?: Lately) => suggested({ ...pack, ...more }, new Map(lately && [[1, lately]])).missing;
	assert.match(missing({ voice: 0 }, did()), /share of voice/);
	assert.match(missing({ pages: "topic:a" }, did()), /some pages/);
	assert.match(missing({ placements: "" }), /newsletter/);
	assert.match(missing({}), /yet/);
	assert.match(missing({}, did({ whole: false, since: "2027-01-02" })), /look again on February 1, 2027/);
	assert.match(missing({}, did({ served: 0, seen: 0 })), /No ad was served/);
	assert.match(missing({}, did({ requests: 1, served: 1, seen: 1 })), /Too few/);
});

async function shop(more: Values = {}) {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true }, site);
	const pack = await add(db, "packages", { name: "Top", placements: [String(placement)], days: 7, amount: "300", currency: "usd", ...more });
	const answers = {
		...{ form: "0123456789abcdef0123456789abcdef", package: String(pack), starts: "2027-01-12", sponsored: "Contoso" },
		...{ website: "https://contoso.example/", email: "ada@contoso.example", desc: "Fast.", ctatext: "See", url: "https://contoso.example/", note: "" },
	};
	const ask = (path: string, init?: RequestInit) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => "one",
			async () => false,
			NOW,
			r2().bucket,
			fetch,
			"/* prices */",
		);
	};
	const send = (its: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ ...answers, ...its }).toString(),
		});
	return { ...records, pack, ask, send };
}

test("nobody asks at a price they haven't read, and the price isn't taken from the form", async () => {
	const { db, ask, send, pack } = await shop({ seasons: "January +20%" });
	const page = await (await ask("/shop/sponsor")).text();
	assert.ok(page.includes("It costs 20% more in January.") && page.includes("data-quote") && page.includes("<script nonce="));
	assert.deepEqual(await (await ask(`/shop/sponsor?price=${pack}&starts=2027-01-12`)).json(), {
		quoted: `${pack} 36000 USD`,
		lines: ["On these days: $360.00", "Package: $300.00", "January, 20% more: +$60.00"],
	});
	for (const odd of [`price=${pack}&starts=x`, `price=${pack}&starts=2020-01-01`, "price=99&starts=2027-01-12"])
		assert.equal(await (await ask(`/shop/sponsor?${odd}`)).json(), null, odd);

	for (const quoted of ["", `${pack} 1 USD`, `${pack} 30000 USD`, "99 36000 USD"]) {
		const first = await send({ quoted });
		assert.equal(first.status, 409, quoted);
		const said = await first.text();
		assert.ok(said.includes("On these days it costs $360.00. Nothing was sent yet.") && said.includes(`name="quoted" value="${pack} 36000 USD"`));
	}
	assert.equal((await everything(db)).requests.length, 0);

	const sent = await send({ quoted: `${pack} 36000 USD` });
	assert.equal(sent.status, 303);
	const [made] = (await everything(db)).requests;
	assert.equal(made.amount, 36000);
	assert.deepEqual(JSON.parse(made.agreed).steps, ["Package: $300.00", "January, 20% more: +$60.00"]);

	// What they read stays, whatever becomes of the package.
	await add(db, "packages", { seasons: "", amount: "900" }, pack);
	const home = sent.headers.get("Location") as string;
	assert.ok((await (await ask(home)).text()).includes("$360.00<br>Package: $300.00<br>January, 20% more: +$60.00"));
	assert.ok((await (await ask(`${home}?summary`)).text()).includes("Package: $300.00; January, 20% more: +$60.00"));
	const all = await everything(db);
	assert.match(JSON.stringify(screen({ view: "requests", id: made.id }, all, { changes: [], days: [] } as never, SERVER, NOW)), /How it came about/);
});

test("a package without rules asks nothing more of a sponsor", async () => {
	const { db, ask, send, pack } = await shop();
	assert.equal((await (await ask("/shop/sponsor")).text()).includes("<script"), false);
	assert.equal((await send({ quoted: "99 1 USD" })).status, 303, "that was another package");
	await add(db, "packages", { amount: "400" }, pack);
	assert.equal((await send({ quoted: `${pack} 30000 USD` })).status, 409, "it costs more since they read it");
});

test("the rules are checked as they are saved, and Claude reads the suggestion", async () => {
	const { db, pack } = await shop();
	await assert.rejects(add(db, "packages", { seasons: "Winter 5" }, pack), /Write each month once/);
	await assert.rejects(add(db, "packages", { early_percent: 95 }, pack), /from 0 to 90/);
	await assert.rejects(add(db, "packages", { rate: "ten" }, pack), /Write the rate/);
	await add(db, "packages", { rate: "12.5", seasons: "dec 25", early_days: 30, early_percent: 10 }, pack);
	const all = await everything(db);
	assert.equal(all.packages[0].rate, 1250);
	assert.equal(all.packages[0].amount, 30000, "a rate changes no price");
	const got = JSON.stringify(await run("get", { db, now: NOW, server: SERVER } as never, { kind: "packages", id: pack }));
	assert.ok(got.includes('"rate":"12.50"') && got.includes('"seasons":"December +25%"') && got.includes("suggested_price"), got);
	const shown = JSON.stringify(screen({ view: "packages", id: pack }, all, { changes: [], days: [] } as never, SERVER, NOW));
	assert.match(shown, /A price from the last 30 days/);
});

test("what the last free part costs is read as people type it, and a day counts for the smallest part it fits in", () => {
	assert.equal(writeRises(readRises("25%: +20, last 50 % + 10%") ?? []), "last 50% +10%, last 25% +20%");
	assert.deepEqual(readRises(""), []);
	for (const wrong of ["25%", "last 0% +5%", "last 100% +5%", "last 25% -5%", "25 +5, 25 +6", "25 +301"]) assert.equal(readRises(wrong), null, wrong);
	const one = { ...plain, rises: "last 50% +10%, last 25% +20%" };
	const its = quote(one, from("2027-01-11"), "2027-01-10", undefined, [100, 51, 50, 26, 25, 25, 25, 0, 100, 100]);
	assert.ok(its);
	assert.deepEqual(sayQuote(its), [
		"Package: $300.00",
		"50% or less still free, 10% more for 2 of 10 days: +$6.00",
		"25% or less still free, 20% more for 4 of 10 days: +$24.00",
	]);
	assert.equal(sayRules(one), "Days with 50% or less still free cost 10% more. Days with 25% or less still free cost 20% more.");
});

test("two sponsors who ask for other days are quoted other prices, by what is booked then on the package's pages", async () => {
	const { db, site, sponsor, creative, placement, pack, ask, send } = await shop({ voice: 25, rises: "last 30% +20%" });
	await add(db, "sites", { selling: true, pages: "/a/* = A\n/b/* = B" }, site);
	const book = async (name: string, status: string, pages: string[], ends: string, more: Values = {}) => {
		const order = await add(db, "orders", { name, sponsor_id: String(sponsor), kind: "paid", status, starts: "2027-01-11", ends, currency: "USD", ...more });
		await add(db, "flights", {
			...{ order_id: String(order), creative_id: String(creative), placement_id: String(placement), tier: "paid" },
			...{ voice: 35, starts: "2027-01-11", ends, pages },
		});
	};
	const price = async (starts: string, id = pack, page = "") =>
		((await (await ask(`/shop/sponsor?price=${id}&starts=${starts}&page=${encodeURIComponent(page)}`)).json()) as { lines: string[] } | null)?.lines;
	assert.deepEqual(await price("2027-01-12"), ["On these days: $300.00"]);
	await book("Everywhere", "authorized", [], "2027-01-14");
	assert.deepEqual(await price("2027-01-12"), ["On these days: $300.00"], "65% is free");
	await book("On A", "draft", ["/a/*"], "2027-01-14");
	const some = ["On these days: $325.71", "Package: $300.00", "30% or less still free, 20% more for 3 of 7 days: +$25.71"];
	assert.deepEqual(await price("2027-01-12"), some, "a draft counts, on the page with the least left");
	assert.deepEqual(await price("2027-01-20"), ["On these days: $300.00"]);

	const picks = await add(db, "packages", {
		...{ name: "One page", placements: [String(placement)], days: 7, amount: "300", currency: "usd" },
		...{ voice: 25, rises: "last 30% +20%", pages: ["/a/*", "/b/*"], choose: true },
	});
	assert.equal(await price("2027-01-12", picks), undefined, "it depends on the page");
	assert.deepEqual(await price("2027-01-12", picks, "/a/*"), some);
	assert.deepEqual(await price("2027-01-12", picks, "/b/*"), ["On these days: $300.00"]);

	assert.equal((await send()).status, 409, "they haven't read it");
	const sent = await send({ quoted: `${pack} 32571 USD` });
	assert.equal(sent.status, 303);
	const [kept] = (await everything(db)).requests;
	assert.equal(kept.amount, 32571);
	assert.deepEqual(JSON.parse(kept.agreed).steps, some.slice(1), "the step that applied is kept");
	const page = await (await ask("/shop/sponsor")).text();
	assert.ok(!page.includes("Northwind"), "never by whom");
});

test("an issue with few spots left costs more", async () => {
	const { db, site, order, ask } = await shop();
	const newsletter = await add(db, "newsletters", { site_id: String(site), name: "The Letter", spots: 4 });
	const issues = await Promise.all(["2027-01-14", "2027-01-21"].map((day) => add(db, "issues", { newsletter_id: String(newsletter), day, spots: 4 })));
	const pack = await add(db, "packages", {
		...{ name: "Two issues", placements: [], days: 7, amount: "100", currency: "usd", rises: "last 75% +50%" },
		...{ newsletter_id: String(newsletter), issues: 2 },
	});
	const lines = async () => ((await (await ask(`/shop/sponsor?price=${pack}&starts=2027-01-12`)).json()) as { lines: string[] }).lines;
	assert.equal((await lines())[0], "On these days: $100.00");
	await add(db, "mentions", { order_id: String(order), issue_id: String(issues[1]), url: "https://northwind.example/" });
	assert.deepEqual(await lines(), ["On these days: $125.00", "Package: $100.00", "75% or less still free, 50% more for 1 of 2 issues: +$25.00"]);
});
