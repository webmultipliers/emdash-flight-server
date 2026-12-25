/** Discount codes: what they take off, how often, and that nobody learns which ones there are. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { quote, sayQuote } from "../src/flight/pricing.ts";
import { bookRequest, declineRequest, deleteRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { remove, type Values } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const WRONG = "This code doesn’t work.";

async function shop(code: Values = {}) {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true }, site);
	const make = (name: string, more: Values = {}) =>
		add(db, "packages", { name, placements: [String(placement)], days: 7, amount: "300", currency: "usd", ...more });
	const pack = await make("Top");
	const other = await make("Other");
	const id = await add(db, "codes", { site_id: String(site), code: "spring 10", percent: 10, ...code });
	let tired = false;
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
			r2().bucket,
			fetch,
			"/* prices */",
			async () => tired,
		);
	};
	const send = (its: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				...{ form: crypto.randomUUID().replaceAll("-", ""), package: String(pack), starts: "2027-01-12", sponsored: "Contoso" },
				...{ website: "https://contoso.example/", email: "ada@contoso.example", desc: "Fast.", ctatext: "See", url: "https://contoso.example/", note: "" },
				...{ code: "Spring10", quoted: `${pack} 27000 USD` },
				...its,
			}).toString(),
		});
	const price = async (typed: string, its = pack) =>
		(await ask(`/shop/sponsor?price=${its}&starts=2027-01-12&code=${typed}`)).json() as Promise<{ quoted: string; problem?: string }>;
	const requests = async () => (await everything(db)).requests;
	return { ...records, pack, other, id, ask, send, price, requests, tire: () => (tired = true) };
}

test("a code comes off last, and never takes a price below nothing", () => {
	const pack = {
		amount: 30000,
		currency: "USD",
		days: 7,
		placements: "1",
		newsletter_id: 0,
		post: "",
		post_price: null,
		issues_price: null,
		bundle: 0,
		seasons: "January +10%",
		early_days: 0,
		early_percent: 0,
		rises: "",
	};
	const code = { code: "SPRING10", percent: 10, amount: null, currency: "USD" };
	const its = quote(pack, ["2027-01-12"], "2027-01-10", code);
	assert.deepEqual(its && sayQuote(its), ["Package: $300.00", "January, 10% more: +$30.00", "Code SPRING10, 10% less: −$33.00"]);
	assert.equal(quote(pack, ["2027-02-12"], "2027-01-10", { ...code, percent: 0, amount: 50000 })?.total, 0);
});

test("a sponsor sees the new price before sending, and it is kept with the request", async () => {
	const { price, send, requests, db, id, ask, pack } = await shop();
	assert.deepEqual(await price("spring10"), {
		quoted: `${pack} 27000 USD`,
		lines: ["On these days: $270.00", "Package: $300.00", "Code SPRING10, 10% less: −$30.00"],
	});
	const page = await (await ask("/shop/sponsor")).text();
	assert.ok(page.includes("Discount code (optional)") && !/spring10/i.test(page));

	const first = await send({ quoted: "" });
	assert.equal(first.status, 409);
	assert.ok((await first.text()).includes("On these days it costs $270.00"));
	assert.equal((await send()).status, 303);
	const [made] = await requests();
	assert.equal(made.amount, 27000);
	assert.equal(made.code_id, id);
	assert.ok(JSON.parse(made.agreed).steps.includes("Code SPRING10, 10% less: −$30.00"));
	assert.equal((await everything(db)).codes[0].used, 1);
});

test("a code that doesn't work says only that, whatever the reason", async () => {
	const { price, send, db, id, pack, other, requests, tire } = await shop();
	const plain = { quoted: `${pack} 30000 USD`, lines: ["On these days: $300.00"], problem: WRONG };
	const refused = async (why: string, code = "SPRING10") => {
		assert.deepEqual(await price(code), plain, why);
		const answer = await send({ code });
		assert.equal(answer.status, 422, why);
		assert.ok((await answer.text()).includes(WRONG), why);
	};
	await refused("wrong", "SPRING11");
	for (const [why, values] of Object.entries({
		ended: { ends: "2027-01-09" },
		off: { ends: "", enabled: false },
		"another package": { enabled: true, packages: [String(other)] },
		"another currency": { packages: [], percent: 0, amount: "50", currency: "EUR" },
	})) {
		await add(db, "codes", values, id);
		await refused(why);
	}
	await add(db, "codes", { currency: "USD", ends: "2027-01-10" }, id);
	assert.equal((await price("SPRING10")).quoted, `${pack} 25000 USD`, "its last day still counts");
	await add(db, "packages", { amount: "" }, pack);
	assert.equal((await send()).status, 422, "there is no price to take it off");
	await add(db, "packages", { amount: "300" }, pack);
	tire();
	assert.equal((await price("SPRING10")).problem, "Too many tries. Wait a minute, then try the code again.");
	assert.ok((await (await send({ quoted: `${pack} 25000 USD` })).text()).includes("Too many tries"));
	assert.equal((await requests()).length, 0);
});

test("a code works as often as it says, also at the same moment, and a declined request gives its use back", async () => {
	const { send, requests, db, id, ask } = await shop({ uses: 2 });
	const answers = await Promise.all([send(), send(), send(), send()]);
	assert.deepEqual(answers.map((one) => one.status).sort(), [303, 303, 422, 422], "two requests, whoever comes first");
	const [last, first] = await requests();
	assert.equal((await send()).status, 422);

	await declineRequest(db, first.id, "", ACTOR, NOW);
	const form = "0123456789abcdef0123456789abcdef";
	const sent = await send({ form });
	assert.equal(sent.status, 303);
	const again = await send({ form });
	assert.equal(again.headers.get("Location"), sent.headers.get("Location"), "sent twice, it is one use and one request");
	assert.equal((await ask(sent.headers.get("Location") as string)).status, 200);
	assert.equal((await send()).status, 422);

	// A booking stays when its request is deleted, and so does its use. One that nobody answered gives it back.
	await bookRequest(db, last.id, null, "", ACTOR, NOW);
	await deleteRequest(db, last.id, ACTOR, NOW);
	assert.equal((await everything(db)).codes[0].used, 2);
	const [open] = (await requests()).filter((one) => one.status === "new");
	await deleteRequest(db, open.id, ACTOR, NOW);
	assert.equal((await everything(db)).codes[0].used, 1);
	await assert.rejects(remove(db, "codes", id, ACTOR, NOW), /in use/);
});

test("a code is checked as it is saved, and has its own list and screen", async () => {
	const { db, site, id, pack } = await shop();
	const bad = (values: Values, said: RegExp) => assert.rejects(add(db, "codes", { site_id: String(site), code: "SUMMER", percent: 5, ...values }), said);
	await bad({ code: "abc" }, /4 to 24/);
	await bad({ code: "50% off" }, /4 to 24/);
	await bad({ code: "Spring10" }, /same word/);
	await bad({ percent: 0 }, /a percentage or an amount/);
	await bad({ amount: "5" }, /a percentage or an amount/);
	await bad({ packages: ["99"] }, /isn’t one that can be chosen/);
	await add(db, "codes", { packages: [String(pack)], uses: 5 }, id);
	await assert.rejects(remove(db, "packages", pack, ACTOR, NOW), /in use/);
	const all = await everything(db);
	const draw = (which?: number | "new") => JSON.stringify(screen({ view: "codes", id: which }, all, { changes: [], days: [] } as never, SERVER, NOW));
	assert.ok(draw().includes("SPRING10") && draw().includes("0 of 5"));
	assert.ok(draw(id).includes("Percent off") && draw(id).includes("shop/sponsor"));
	assert.ok(draw("new").includes("Who it is for"));
});
