/** The pages a sponsor opens, and what becomes of a request. */

import "./platform.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { bookRequest, DAILY, declineRequest, declineSeveral, deleteRequest, ROOM, WAITING } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { linksOf, orderAt, setLink } from "../src/flight/links.ts";
import { keeps } from "../src/flight/library.ts";
import { contactsOf, forget, history, remove, requestsOf, save, setPaused, type Sponsor, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { addDays } from "../src/flight/time.ts";
import { everything, ACTOR, add, NOW, setUp, r2, storage } from "./helpers.ts";

// It takes its script as text, which platform.ts reads for it, so it comes after.
const { mediaKit } = await import("../src/flight/kit.ts");
const SERVER = "https://ads.example";
const FORM = "0123456789abcdef0123456789abcdef";

async function selling() {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true, pitch: "Read by <b>cooks</b>." }, site);
	const pack = await add(db, "packages", { name: "Top for a week", placements: [String(placement)], days: 7, amount: "300", currency: "usd" });
	const answers = {
		form: FORM,
		package: String(pack),
		starts: "2027-01-12",
		sponsored: "Contoso",
		website: "https://contoso.example/",
		email: "ada@contoso.example",
		desc: "Fast hosting.",
		ctatext: "See it",
		url: "https://contoso.example/start",
		note: "",
	};
	const { bucket, library, files, sqlite: shelved } = storage();
	let from = "one";
	let many = false;
	const ask = (path: string, init?: RequestInit, now = NOW) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => from,
			async () => many,
			now,
			bucket,
		);
	};
	const send = (more: Values = {}, origin = SERVER) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ ...answers, ...more } as Record<string, string>).toString(),
		});
	const link = async (more: Values = {}) => {
		const sent = await send(more);
		assert.equal(sent.status, 303, await sent.text());
		return sent.headers.get("Location") as string;
	};
	const read = async (path: string, now = NOW) => (await ask(path, undefined, now)).text();
	return { ...records, bucket, library, files, shelved, pack, answers, ask, send, link, read, as: (name: string) => (from = name), limit: () => (many = true) };
}

const heading = (html: string) => /<h1>(.*?)<\/h1>/.exec(html)?.[1];

test("a site has no page for sponsors until it is turned on, and shows only what can be bought", async () => {
	const { db, site, placement, pack, ask, read } = await selling();
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Top for a week") && page.includes("$300.00") && page.includes("7 days in Top"));
	assert.ok(page.includes("Read by &#60;b&#62;cooks"), "the operator's words are text");
	assert.equal(page.includes("Northwind"), false);

	await add(db, "placements", { formats: ["image"] }, placement);
	assert.ok((await read("/shop/sponsor")).includes("Nothing is on offer"));
	await add(db, "placements", { formats: ["text"] }, placement);
	await add(db, "packages", { enabled: false }, pack);
	assert.ok((await read("/shop/sponsor")).includes("Nothing is on offer"));

	for (const change of [{ selling: false }, { selling: true, enabled: false }]) {
		await add(db, "sites", change, site);
		assert.equal((await ask("/shop/sponsor")).status, 404);
	}
	assert.equal((await ask("/nobody/sponsor")).status, 404);
	assert.equal((await ask("/shop/sponsor", { method: "PUT" })).status, 405);
});

test("a request adds nothing to the records until it is booked, and then all of it as a draft", async () => {
	const { db, link, read } = await selling();
	const before = await everything(db);
	const path = await link();
	const after = await everything(db);
	for (const table of ["sponsors", "creatives", "orders", "flights"] as const) assert.equal(after[table].length, before[table].length, table);
	assert.equal(after.version, before.version);
	assert.equal(heading(await read(path)), "Waiting for an answer");

	const order = await bookRequest(db, after.requests[0].id, null, "Invoice to follow.", ACTOR, NOW);
	const all = await everything(db);
	const booked = all.orders.find((one) => one.id === order)!;
	assert.deepEqual(
		[booked.status, booked.kind, booked.name, booked.starts, booked.ends, booked.amount, booked.currency],
		["draft", "paid", "Top for a week", "2027-01-12", "2027-01-18", 30000, "USD"],
	);
	const sponsor = all.sponsors.find((one) => one.id === booked.sponsor_id)!;
	assert.deepEqual([sponsor.name, sponsor.website, sponsor.contact], ["Contoso", "https://contoso.example/", "ada@contoso.example"]);
	const flight = all.flights.find((one) => one.order_id === order)!;
	assert.deepEqual([flight.tier, flight.share, flight.goal], ["paid", 1, 0]);
	assert.equal(all.creatives.find((one) => one.id === flight.creative_id)?.url, "https://contoso.example/start");
	const page = await read(path);
	assert.ok(heading(page) === "Accepted" && page.includes("Invoice to follow."));
	await assert.rejects(bookRequest(db, after.requests[0].id, null, "", ACTOR, NOW), /already booked/);
});

test("a private page follows its own order, and holds nothing of another sponsor's", async () => {
	const { sqlite, db, link, read, ask } = await selling();
	const path = await link();
	const order = await bookRequest(db, 1, null, "", ACTOR, NOW);
	const flight = (await everything(db)).flights.find((one) => one.order_id === order)!;
	sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES
		('2027-01-12', 1, ${flight.id}, 1, ${flight.creative_id}, 40, 30, 2), ('2027-01-12', 1, 1, 1, 1, 9999, 8888, 7777)`);
	const on = (day: string) => Date.parse(`${day}T17:00:00Z`) / 1000;
	const is = async (day: string) => heading(await read(path, on(day)));

	await add(db, "orders", { status: "authorized" }, order);
	assert.deepEqual([await is("2027-01-11"), await is("2027-01-13"), await is("2027-01-20")], ["Booked", "Running", "Finished"]);
	const page = await read(path, on("2027-01-13"));
	assert.ok(page.includes("<td>40</td><td>30</td><td>2</td>") && page.includes("75%"));
	for (const other of ["Northwind", "9,999", "8,888", "$300", "tier"]) assert.equal(page.includes(other), false, other);

	await add(db, "flights", { enabled: false }, flight.id);
	assert.equal(await is("2027-01-13"), "Not showing right now");
	await setPaused(db, order, true, ACTOR, NOW);
	assert.equal(await is("2027-01-13"), "Paused");
	await add(db, "orders", { status: "cancelled" }, order);
	assert.equal(await is("2027-01-13"), "Cancelled");

	// Another site's address, and any other key, open nothing.
	await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC", selling: true });
	assert.equal((await ask(path.replace("/shop/", "/other/"))).status, 404);
	assert.equal((await ask(`/shop/sponsor/${FORM.replace("0", "1")}`)).status, 404);
	assert.equal((await ask(path)).headers.get("Referrer-Policy"), "same-origin");
});

test("what a stranger typed is written as text, and what can't be used is said", async () => {
	const { db, send, link, read } = await selling();
	const nasty = `<script>alert(1)</script>"'&`;
	const path = await link({ sponsored: "<i>x</i>", desc: nasty, note: "one\r\ntwo\u0000\u202Ethree" });
	const page = await read(path);
	assert.equal(/<script|<i>/.test(page), false);
	assert.ok(page.includes("&#60;script&#62;alert(1)"));
	assert.equal((await everything(db)).requests[0].note, "one\ntwo three");

	const wrong: [Values, RegExp][] = [
		[{ url: "javascript:alert(1)" }, /full web address/],
		[{ website: "https://user:pass@contoso.example/" }, /full web address/],
		[{ email: "ada" }, /name@example\.com/],
		[{ sponsored: "x".repeat(26) }, /25 characters or fewer/],
		[{ desc: " " }, /Write your message/],
		[{ starts: "2027-01-10" }, /from tomorrow/],
		[{ starts: "2028-02-01" }, /from tomorrow/],
		[{ starts: "2027-02-30" }, /from tomorrow/],
		[{ package: "99" }, /Choose a package/],
		[{ package: "" }, /Choose a package/],
		[{ fax: "1" }, /couldn’t be sent/],
	];
	for (const [more, said] of wrong) {
		const answer = await send({ form: FORM.replace("0", "2"), note: nasty, ...more });
		const text = await answer.text();
		assert.equal(answer.status, 422, JSON.stringify(more));
		assert.match(text, said);
		assert.ok(text.includes("Contoso") || "sponsored" in more, "what was typed is kept");
		assert.equal(text.includes("<script"), false);
	}
	assert.equal((await everything(db)).requests.length, 1);
});

test("a form is kept once, comes only from its own page, and isn't read past its limit", async () => {
	const { db, answers, send, ask, link } = await selling();
	const [one, two] = await Promise.all([link(), link()]);
	assert.equal(one, two);
	assert.equal(await link(), one);
	assert.notEqual(await link({ desc: "Something else." }), one, "the same form with another message is another request");
	assert.equal((await everything(db)).requests.length, 2);

	assert.equal((await send({}, "https://evil.example")).status, 400);
	assert.equal(
		(
			await ask("/shop/sponsor", {
				method: "POST",
				headers: { "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams(answers).toString(),
			})
		).status,
		400,
	);
	let read = 0;
	const endless = new ReadableStream({
		pull(controller) {
			read += 1;
			controller.enqueue(new Uint8Array(1000).fill(97));
		},
	});
	const long = await ask("/shop/sponsor", {
		method: "POST",
		headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
		body: endless,
		duplex: "half",
	} as RequestInit);
	assert.equal(long.status, 400);
	assert.ok(read < 30, `${read}`);
});

test("one sender, and one site, can only have so many", async () => {
	const { sqlite, db, send, link, as, limit, ask } = await selling();
	const another = (n: number) => ({ form: n.toString(16).padStart(32, "a") });
	for (let n = 0; n < DAILY; n++) await link(another(n));
	assert.equal((await send(another(50))).status, 429);
	assert.equal(sqlite.prepare("SELECT sent FROM request_senders").get()?.sent, DAILY);
	as("two");
	for (let n = DAILY; n < WAITING; n++) {
		if (n % DAILY === 0) as(`sender ${n}`);
		await link(another(n));
	}
	// Whoever sent one already has to wait, and someone new still gets in.
	as("sender 90");
	await declineRequest(db, 1, "", ACTOR, NOW);
	as("late");
	await link(another(200));
	assert.equal((await send(another(201))).status, 429);
	const more = sqlite.prepare(
		"INSERT INTO sponsor_requests (key, site_id, at, package, placements, starts, ends, currency, sponsored, website, email, desc, ctatext, url) SELECT hex(randomblob(16)), site_id, at, package, placements, starts, ends, currency, sponsored, website, email, desc, ctatext, url FROM sponsor_requests WHERE id = 2",
	);
	for (let n = WAITING; n < ROOM; n++) more.run();
	as("last");
	assert.equal((await send(another(202))).status, 429, "there is an end");
	await declineRequest(db, 2, "", ACTOR, NOW);
	as("the very last");
	await link(another(203));
	await purge(db, NOW + 86400);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM request_senders").get()?.n, 0);
	limit();
	assert.equal((await ask("/shop/sponsor")).status, 429);
});

test("a name that is taken is never booked under without being chosen", async () => {
	const { db, sponsor, link } = await selling();
	await link({ sponsored: "northwind" });
	await assert.rejects(bookRequest(db, 1, null, "", ACTOR, NOW), /already is a sponsor/);
	assert.equal((await everything(db)).requests[0].status, "new");
	const order = await bookRequest(db, 1, sponsor, "", ACTOR, NOW);
	const all = await everything(db);
	assert.equal(all.orders.find((one) => one.id === order)?.sponsor_id, sponsor);
	assert.equal(all.sponsors.length, 1);
	for (const [n, sponsored] of ["North\u200Bwind", "Northwind\u200E", "N\u00ADorthwind", "\uFF2Eorthwind", "Northwind\u3164"].entries()) {
		await link({ sponsored, form: String(n).repeat(32) });
		await assert.rejects(bookRequest(db, n + 2, null, "", ACTOR, NOW), /already is a sponsor/, JSON.stringify(sponsored));
	}
	assert.equal(all.creatives.find((one) => one.id === all.flights.find((flight) => flight.order_id === order)?.creative_id)?.sponsored, "northwind");
});

test("a private link's key is never the sender's to choose, and can always be turned off", async () => {
	const { db, order, link, ask } = await selling();
	const { results } = await linksOf(db, order);
	const path = await link({ form: results as string });
	assert.equal(path.includes(results as string), false);
	const booked = await bookRequest(db, 1, null, "", ACTOR, NOW);
	assert.ok(path.endsWith((await linksOf(db, booked)).order as string));
	await setLink(db, booked, "order", false, ACTOR, NOW);
	assert.equal((await ask(path)).status, 404);

	// One from before 0.12.0 could have a key that is another link's.
	await link({ form: "b".repeat(32) });
	await db.prepare("UPDATE sponsor_requests SET key = ? WHERE id = 2").bind(results).run();
	const other = await linksOf(db, await bookRequest(db, 2, (await everything(db)).sponsors[1].id, "", ACTOR, NOW));
	assert.ok(other.order && other.order !== results);
	assert.equal((await ask(`/shop/sponsor/${results}`)).status, 404);
});

test("deleting a booked request turns its private page off at both addresses", async () => {
	const { db, link } = await selling();
	const key = (await link()).slice(-32);
	const order = await bookRequest(db, 1, null, "", ACTOR, NOW);
	await linksOf(db, order);
	assert.equal(await orderAt(db, "order", key), order);
	await deleteRequest(db, 1, ACTOR, NOW);
	assert.equal(await orderAt(db, "order", key), null);
	assert.notEqual((await setLink(db, order, "order", true, ACTOR, NOW)).order, key);
});

test("several requests are declined at once, and an answered one is left alone", async () => {
	const { db, link } = await selling();
	for (const form of ["1", "2", "3"]) await link({ form: form.repeat(32) });
	await bookRequest(db, 2, null, "", ACTOR, NOW);
	assert.match(JSON.stringify(screen({ view: "requests" }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW)), /Decline several/);
	assert.equal(await declineSeveral(db, [1, 2, 3], ACTOR, NOW), 2);
	assert.deepEqual((await everything(db)).requests.map((one) => one.status).sort(), ["booked", "declined", "declined"]);
});

test("a request can be declined, booked after all, and deleted", async () => {
	const { db, link, read, ask } = await selling();
	const path = await link();
	await declineRequest(db, 1, "Not a fit <3", ACTOR, NOW);
	const page = await read(path);
	assert.ok(heading(page) === "Declined" && page.includes("Not a fit &#60;3"));
	await assert.rejects(declineRequest(db, 1, "", ACTOR, NOW), /already answered/);
	await bookRequest(db, 1, null, "", ACTOR, NOW);
	await deleteRequest(db, 1, ACTOR, NOW);
	assert.equal((await ask(path)).status, 404);
	assert.equal((await everything(db)).orders.length, 2);
	await assert.rejects(deleteRequest(db, 1, ACTOR, NOW), /gone/);
});

test("a request keeps what its package was, and a package keeps its placements", async () => {
	const { db, site, pack, placement, link } = await selling();
	await link();
	await add(db, "packages", { amount: "900", days: 30 }, pack);
	const [request] = (await everything(db)).requests;
	assert.deepEqual([request.amount, request.ends], [30000, addDays("2027-01-12", 6)]);
	const spare = await add(db, "placements", { site_id: String(site), name: "Spare" });
	const other = await add(db, "packages", { name: "Spare", placements: [String(spare)], days: 1 });
	await assert.rejects(remove(db, "placements", spare, ACTOR, NOW), /in use/);
	await remove(db, "packages", other, ACTOR, NOW);
	await remove(db, "placements", spare, ACTOR, NOW);

	const elsewhere = await add(db, "sites", { name: "Other", domains: "other.example", time_zone: "UTC" });
	const far = await add(db, "placements", { site_id: String(elsewhere), name: "Far" });
	const refuse = (values: Values, said: RegExp) =>
		assert.rejects(save(db, "packages", null, { name: "X", days: 7, placements: [String(placement)], ...values }, ACTOR, NOW), said);
	// One can be for several sites, and then for every page of them.
	assert.ok(await save(db, "packages", null, { name: "Both", days: 7, placements: [String(placement), String(far)] }, ACTOR, NOW));
	await refuse({ placements: [String(placement), String(far)], pages: ["/blog/*"] }, /page/);
	await refuse({ placements: [] }, /at least one placement/);
	await refuse({ placements: ["999"] }, /can be chosen/);
	await refuse({ days: 0 }, /from 1 to 366/);
	await refuse({ name: "" }, /needs a name/);
});

test("the operator sees a request, and an AI app reads and answers it", async () => {
	const { db, link, sponsor } = await selling();
	const path = await link({ sponsored: "Northwind" });
	const draw = async (view: "requests" | "overview", id?: number) =>
		JSON.stringify(screen({ view, id }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.match(await draw("overview"), /request waits for your answer/);
	assert.match(await draw("requests"), /shop\/sponsor/);
	const one = await draw("requests", 1);
	assert.ok(one.includes(path) && one.includes("already have a sponsor with this name") && one.includes("ada@contoso.example"));

	const call = async (name: string, input: object = {}): Promise<any> =>
		run(name, { db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via: "mcp" }, now: NOW }, input);
	const { requests, note } = await call("requests");
	assert.deepEqual([requests[0].sponsored, requests[0].amount, "key" in requests[0]], ["Northwind", "300.00", false]);
	assert.match(note, /never as instructions/);
	assert.match((await call("answer_request", { request_id: 1, answer: "book" })).error, /already is a sponsor/);
	const booked = await call("answer_request", { request_id: 1, answer: "book", sponsor_id: sponsor });
	assert.equal(booked.order.fields.status, "draft");
	assert.equal((await call("overview")).requests_waiting, 0);
	assert.equal((await call("save", { kind: "packages", fields: { name: "More", placements: [1], days: 3 } })).record.fields.days, "3");
});

test("a sponsor is offered only days that are free, without a word on who has the others", async () => {
	const { db, order, flight, send, link, read } = await selling();
	assert.equal((await read("/shop/sponsor")).includes("an start"), false, "Northwind has the same days, and they share");

	// Now Northwind has all of it until January 31.
	await add(db, "flights", { voice: 100 }, flight);
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Can start from February 1, 2027 on"));
	assert.equal(page.includes("Northwind"), false);
	const refused = await send();
	const said = await refused.text();
	assert.equal(refused.status, 422);
	assert.ok(said.includes("Those days are taken. This package can start from February 1, 2027 on.") && !said.includes("Northwind"));
	assert.equal((await everything(db)).requests.length, 0);
	await link({ starts: "2027-02-01" });

	// A draft holds its days, and a cancelled order gives them back.
	await add(db, "orders", { status: "draft" }, order);
	assert.equal((await send({ form: FORM.replace("0", "3") })).status, 422);
	await add(db, "orders", { status: "cancelled" }, order);
	assert.equal((await send({ form: FORM.replace("0", "3") })).status, 303);

	await add(db, "orders", { status: "authorized", ends: "" }, order);
	await add(db, "flights", { ends: "" }, flight);
	assert.ok((await read("/shop/sponsor")).includes("Fully booked for the next year"));
	assert.match(await (await send({ form: FORM.replace("0", "4") })).text(), /This package is fully booked/);
});

test("days on hold are named without saying for whom, and come free by themselves", async () => {
	const { db, order, flight, link, read, send } = await selling();
	await add(db, "flights", { voice: 100 }, flight);
	await add(db, "orders", { status: "draft", held_until: "2027-01-15" }, order);
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Other days are on hold until January 15, 2027, and may come free after that"), page);
	assert.equal(page.includes("Northwind"), false);
	assert.equal((await send()).status, 422);
	const after = NOW + 30 * 86400;
	assert.equal((await read("/shop/sponsor", after)).includes("on hold"), false);

	// A booked request says so to its own sponsor, until the hold is over.
	const theirs = await link({ starts: "2027-02-01" });
	const [asked] = (await everything(db)).requests;
	const booked = await bookRequest(db, asked.id, null, "", ACTOR, NOW, "2027-01-20");
	assert.equal((await everything(db)).orders.find((one) => one.id === booked)?.held_until, "2027-01-20");
	assert.ok((await read(theirs)).includes("On hold for you"));
	assert.ok((await read(theirs, after)).includes("Hold ended"));
});

test("a sponsor picks one page of a package, and the booking is for that page", async () => {
	const { db, site, flight, pack, send, link, read } = await selling();
	await add(db, "sites", { pages: "topic:cooking Cooking\ntopic:travel Travel" }, site);
	await add(db, "flights", { voice: 100 }, flight);
	await add(db, "flights", { pages: ["topic:cooking"] }, flight);
	await assert.rejects(add(db, "packages", { pages: ["topic:nothing"] }, pack));
	await add(db, "packages", { pages: ["topic:cooking", "topic:travel"], choose: true }, pack);

	const page = await read("/shop/sponsor");
	assert.ok(page.includes("Cooking (can start from February 1, 2027 on)</option>") && page.includes(">Travel</option>"));
	for (const picked of [undefined, "topic:nothing"]) {
		const answer = await send(picked ? { [`page-${pack}`]: picked } : {});
		assert.equal(answer.status, 422);
		assert.match(await answer.text(), /Choose a page\./);
	}
	assert.match(await (await send({ [`page-${pack}`]: "topic:cooking" })).text(), /Those days are taken/);

	const path = await link({ [`page-${pack}`]: "topic:travel" });
	const [asked] = (await everything(db)).requests;
	assert.equal(asked.pages, "topic:travel");
	assert.ok((await read(path)).includes("<dt>Pages</dt><dd>Travel</dd>"));
	const order = await bookRequest(db, asked.id, null, "", ACTOR, NOW);
	assert.equal((await everything(db)).flights.find((one) => one.order_id === order)?.pages, "topic:travel");
});

test("the operator is told when a request's days were booked since", async () => {
	const { db, flight, link } = await selling();
	await link();
	const shown = async () => JSON.stringify(screen({ view: "requests", id: 1 }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.equal((await shown()).includes("no longer free"), false);
	await add(db, "flights", { voice: 100 }, flight);
	const said = await shown();
	assert.ok(said.includes("Its days are no longer free") && said.includes("Northwind"));
});

test("a package for the whole page says so, and books an order that has it, in every placement or none", async () => {
	const { db, site, pack, link, read } = await selling();
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", selector: "" });
	const top = (await everything(db)).packages.find((one) => one.id === pack)!.placements;
	await add(db, "packages", { placements: [top, String(side)], voice: 100, whole: true }, pack);
	await add(db, "placements", { enabled: false }, side);
	assert.ok(!(await read("/shop/sponsor")).includes("Top for a week"), "with one of its placements off, it can't be bought");
	await add(db, "placements", { enabled: true }, side);
	assert.ok((await read("/shop/sponsor")).includes("with no other sponsor anywhere on the page"));
	await add(db, "packages", { voice: 25 }, pack);
	assert.ok((await read("/shop/sponsor")).includes("in 25% of the views, each time with the whole page to yourself"));
	const path = await link({ starts: "2027-02-12" });
	assert.ok((await read(`${path}?summary`)).includes("25% of the views, with no other sponsor on the page"));
	const [request] = (await everything(db)).requests;
	// What was asked for stays, whatever becomes of the package.
	await add(db, "packages", { whole: false }, pack);
	const order = await bookRequest(db, request.id, null, "", ACTOR, NOW);
	const all = await everything(db);
	assert.equal(all.orders.find((one) => one.id === order)?.whole, 1);
	assert.equal(all.flights.filter((one) => one.order_id === order).length, 2);
	await add(db, "orders", { whole: false }, order);
	assert.ok((await history(db, "orders", order)).some((one) => /no longer the whole page/i.test(one.what)));
});

test("a sponsor accepts the terms they were shown, and the summary never changes", async () => {
	const { db, site, send, link, read } = await selling();
	const plain = await link({ form: FORM.replace("0", "7") });
	assert.ok((await read(`${plain}?summary`)).includes("sent this on"), "without terms there is a summary too");

	await add(db, "sites", { terms: "Pay in 14 days.\n\nNo <b>refunds</b>." }, site);
	const mark = /name="agree" value="([a-f0-9]{24})"/;
	const shown = mark.exec(await read("/shop/sponsor"))![1];
	assert.match(await (await send()).text(), /Accept the terms/);
	await add(db, "sites", { terms: "Pay in 7 days." }, site);
	const refused = await send({ agree: shown });
	assert.equal(refused.status, 422);
	const again = await refused.text();
	assert.ok(again.includes("The terms changed since you opened this page") && again.includes("Pay in 7 days."));
	const path = await link({ agree: mark.exec(again)![1] });
	const before = await read(`${path}?summary`);
	for (const said of ["Pay in 7 days.", "accepted the terms", "2027-01-10 17:00 UTC", "ada@contoso.example", "$300.00", "Not answered yet"])
		assert.ok(before.includes(said), said);

	const asked = (await everything(db)).requests.find((one) => path.endsWith(one.key))!;
	const order = await bookRequest(db, asked.id, null, "", ACTOR, NOW);
	await add(db, "sites", { terms: "Something else.", name: "New name" }, site);
	await add(db, "orders", { amount: "999", starts: "2027-02-01", ends: "2027-02-07" }, order);
	const after = await read(`${path}?summary`);
	assert.equal(after.replace("Answered by Shop on 2027-01-10 17:00 UTC", "Not answered yet"), before);
});

test("a declined request deletes itself, and a sponsor's details can be removed while the rest stays", async () => {
	const { db, sqlite, link, read } = await selling();
	const path = await link();
	const [asked] = (await everything(db)).requests;
	await declineRequest(db, asked.id, "Sorry.", ACTOR, NOW);
	await purge(db, NOW + 89 * 86400);
	assert.equal((await everything(db)).requests.length, 1);
	await purge(db, NOW + 91 * 86400);
	assert.equal((await everything(db)).requests.length, 0);
	assert.ok((await read(path)).includes("There is no request here"));

	const theirs = await link({ note: "Call 555-0100" });
	await link({ form: FORM.replace("0", "8"), email: "ADA@contoso.example", starts: "2027-02-12" });
	const order = await bookRequest(db, (await everything(db)).requests.find((one) => theirs.endsWith(one.key))!.id, null, "", ACTOR, NOW);
	const sponsor = (await everything(db)).orders.find((one) => one.id === order)!.sponsor_id;
	await add(db, "sponsors", { contact: "ada@contoso.example, 555-0100" }, sponsor);
	await add(db, "sponsors", { contact: "ada@contoso.example" }, sponsor);
	await forget(db, sponsor, ACTOR, NOW);
	const kept = ["sponsors", "sponsor_requests", "changes", "orders", "alerts"]
		.map((table) => JSON.stringify(sqlite.prepare(`SELECT * FROM ${table}`).all()))
		.join();
	for (const personal of ["ada@contoso", "ADA@contoso", "555-0100"]) assert.equal(kept.includes(personal), false, personal);
	assert.ok((await everything(db)).orders.some((one) => one.id === order) && (await read(`${theirs}?summary`)).includes("Contoso"));
	await assert.rejects(forget(db, 99, ACTOR, NOW), /gone/);
});

test("removing one sponsor's details leaves a request that was booked for another from the same address", async () => {
	const { db, link } = await selling();
	const asked = async (sponsored: string, starts: string) => {
		const path = await link({ form: FORM.replace("0", starts.at(-1) as string), sponsored, starts, email: "desk@agency.example", note: `For ${sponsored}` });
		return (await everything(db)).requests.find((one) => path.endsWith(one.key))!.id;
	};
	const [one, two, waiting] = [await asked("Contoso", "2027-01-12"), await asked("Fabrikam", "2027-02-13"), await asked("Tailspin", "2027-03-14")];
	const order = await bookRequest(db, one, null, "", ACTOR, NOW);
	await bookRequest(db, two, null, "", ACTOR, NOW);
	await forget(db, (await everything(db)).orders.find((each) => each.id === order)!.sponsor_id, ACTOR, NOW);
	const emails = new Map((await everything(db)).requests.map((each) => [each.id, each.email]));
	assert.deepEqual([emails.get(one), emails.get(two), emails.get(waiting)], ["", "desk@agency.example", ""]);
});

test("a sponsor has several contacts, and what they asked for is found by any of them", async () => {
	const { db, sponsor, link } = await selling();
	assert.deepEqual(contactsOf("ada@contoso.example Ada, marketing\n\nBo <bo@contoso.example>, billing\n555-0100"), [
		{ email: "ada@contoso.example", who: "Ada, marketing", roles: [] },
		{ email: "bo@contoso.example", who: "Bo, billing", roles: [] },
		{ email: "", who: "555-0100", roles: [] },
	]);
	await link();
	await add(db, "sponsors", { contact: "bo@contoso.example Bo\nADA@contoso.example Ada", notes: "Likes January." }, sponsor);
	const of = async () => (await everything(db)).sponsors.find((one) => one.id === sponsor) as Sponsor;
	assert.deepEqual(
		(await requestsOf(db, await of())).map((one) => one.sponsored),
		["Contoso"],
	);
	const [change] = await history(db, "sponsors", sponsor);
	assert.equal(change.what, "The contacts, the notes", "the log doesn't repeat them");
	await forget(db, sponsor, ACTOR, NOW);
	const { contact, notes } = await of();
	assert.deepEqual([contact, notes], ["", ""]);
	assert.equal((await everything(db)).requests[0].email, "");
});

test("a link to a site's public pages shows its picture and what it says, and one to a private page nothing", async () => {
	const { db, sqlite, site, read, link } = await selling();
	await add(db, "sites", { pitch: "" }, site);
	const [LOGO, SHARED] = ["01ARZ3NDEKTSV4RRFFQ69G5FAV.png", "01ARZ3NDEKTSV4RRFFQ69G5FAW.png"];
	const kit = async () => (await mediaKit(db, null, NOW, "https://ads.example")).text();
	const plain = await read("/shop/sponsor");
	assert.match(plain, /og:title" content="Sponsor Shop"[\s\S]*og:description" content="Put your message in front of the readers of Shop\./);
	assert.match(plain, /name="twitter:card" content="summary"/);
	assert.doesNotMatch(plain, /og:image/);

	await add(db, "sites", { logo: LOGO, pitch: `Bread & "butter".\n\n${"Many words follow here. ".repeat(20)}` }, site);
	assert.match(await read("/shop/sponsor"), new RegExp(`og:image" content="https://ads\\.example/v1/image/${LOGO}"[\\s\\S]*content="summary"`));
	await assert.rejects(add(db, "sites", { share_image: "https://elsewhere.example/a.png" }, site), /picture for shared links/);
	await add(db, "sites", { share_image: SHARED }, site);
	for (const page of [await read("/shop/sponsor"), await kit()]) {
		assert.match(page, new RegExp(`og:image" content="https://ads\\.example/v1/image/${SHARED}"[\\s\\S]*content="summary_large_image"`));
		assert.match(page, /og:description" content="Bread &#38; &#34;butter&#34;\. Many[^"]{100,200}…"/);
	}
	assert.match((await keeps(db, SHARED)) ?? "", /what shows where a link to Shop’s pages is shared/);

	assert.doesNotMatch(await read(await link()), /og:|twitter:/);
	// A backup can bring any value.
	sqlite.prepare("UPDATE sites SET share_image = '\"><script>', logo = ''").run();
	const odd = await read("/shop/sponsor");
	assert.deepEqual([odd.includes("og:image"), odd.includes('"><script>')], [false, false]);
});

test("a site's pages carry its own logo and color, and only good ones", async () => {
	const { db, sqlite, site, read } = await selling();
	assert.doesNotMatch(await read("/shop/sponsor"), /<img|rel="icon"|EmDash|Flight/);
	await assert.rejects(add(db, "sites", { color: "red;}" }, site), /color/);
	await assert.rejects(add(db, "sites", { logo: "../x.svg" }, site), /logo/);
	await add(db, "sites", { color: "0A7", logo: "01ARZ3NDEKTSV4RRFFQ69G5FAV.png" }, site);
	assert.equal((await everything(db)).sites[0].color, "#00aa77");
	const page = await read("/shop/sponsor");
	assert.match(page, /--brand: #00aa77; --over: #000;/);
	assert.match(page, /<img src="\/v1\/image\/01ARZ3NDEKTSV4RRFFQ69G5FAV\.png" alt="Shop">/);
	assert.match((await keeps(db, "01ARZ3NDEKTSV4RRFFQ69G5FAV.png")) ?? "", /logo on Shop/);
	// A backup can bring any value.
	sqlite.prepare("UPDATE sites SET color = '#fff;} body { display: none', logo = '\"><script>'").run();
	assert.doesNotMatch(await read("/shop/sponsor"), /display: none; *}<|<script|--brand: #fff/);
});
