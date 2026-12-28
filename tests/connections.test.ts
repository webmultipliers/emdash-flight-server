/** Other tools: the messages they get, and the addresses they read. */

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mock, test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { type Connection, connectionsOf, deliver, dropConnection, renewSecret, saveConnection, sendTest, setConnected } from "../src/flight/connections.ts";
import { giveCredit } from "../src/flight/credits.ts";
import { invoicesOf, writeInvoice, writeNote } from "../src/flight/invoices.ts";
import { remove, save } from "../src/flight/store.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");
const CRM = "https://hooks.crm.example/in/abc";

interface Got {
	url: string;
	headers: Record<string, string>;
	raw: string;
	body: { type: string; timestamp: string; data: { what: string; order?: Record<string, unknown>; request?: Record<string, unknown> } };
}

/** A server with one connection of each kind, and the tool the first one tells. */
async function connected(covers = ["requests", "orders"], people = false) {
	const records = await setUp();
	const { db, sqlite } = records;
	await saveConnection(db, "send", null, { name: "CRM", url: CRM, covers, people }, ACTOR, NOW);
	const got: Got[] = [];
	const tool = {
		answer: () => new Response("ok"),
		send: async (url: string, init: RequestInit) => {
			const answer = tool.answer();
			if (answer.ok) got.push({ url, headers: init.headers as Record<string, string>, raw: String(init.body), body: JSON.parse(String(init.body)) });
			return answer;
		},
	};
	const one = async (): Promise<Connection> => (await connectionsOf(db))[0];
	const ask = (status = "new") =>
		sqlite.exec(
			`INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, amount, currency, sponsored, website, email, "desc", ctatext, url, note, status, img)
			VALUES ('${"c".repeat(30)}' || (SELECT COUNT(*) FROM sponsor_requests), ${records.site}, ${NOW}, 'A month', '', '', 0, '2027-02-01', '2027-02-28', 5000, 'USD', 'Acme', 'https://acme.example/', 'jo@acme.example', 'x', 'x', 'https://acme.example/', 'Call me', '${status}', 'requests/hidden')`,
		);
	return { ...records, got, tool, one, ask, tell: (now = NOW) => deliver(db, now, tool.send) };
}

test("a tool is told about a request and an order, in a message it can check", async () => {
	const { db, got, one, ask, tell, order, orderValues } = await connected();
	await tell();
	assert.equal(got.length, 0, "what was there before isn't news");
	ask();
	await save(db, "orders", order, { ...orderValues, status: "paused" }, ACTOR, NOW);
	await tell();
	assert.deepEqual(
		got.map((each) => each.body.type),
		["request.received", "order.changed"],
	);
	const [request, changed] = got;
	assert.equal(request.url, CRM);
	assert.deepEqual([request.body.data.request?.sponsor, request.body.data.request?.amount, request.body.data.request?.status], ["Acme", 50, "New"]);
	assert.deepEqual([changed.body.data.order?.id, changed.body.data.order?.status, changed.body.data.order?.sponsor], [order, "Paused", "Northwind"]);
	assert.deepEqual([changed.body.data.order?.amount, changed.body.data.order?.site], [1250.5, "Shop"]);
	const { "webhook-id": id, "webhook-timestamp": at, "webhook-signature": signature } = changed.headers;
	const { secret } = await one();
	const key = Buffer.from(secret.slice("whsec_".length), "base64");
	assert.equal(signature, `v1,${createHmac("sha256", key).update(`${id}.${at}.${changed.raw}`).digest("base64")}`);
	await tell(NOW + 60);
	assert.equal(got.length, 2, "nothing is told twice");
});

test("a message that can't be written is tried again, and says so", async () => {
	const { db, sqlite, got, one, tell, order, orderValues } = await connected();
	await tell();
	await save(db, "orders", order, { ...orderValues, status: "paused" }, ACTOR, NOW);
	sqlite.exec("ALTER TABLE payments RENAME TO payments_away");
	await tell();
	assert.deepEqual([got.length, (await one()).tries, (await one()).error], [0, 1, "This server couldn’t write the message."]);
	sqlite.exec("ALTER TABLE payments_away RENAME TO payments");
	await tell(NOW + 600);
	assert.deepEqual([got.length, (await one()).tries, (await one()).error], [1, 0, ""]);
});

test("contact details, and the keys of private pages, stay here unless they are asked for", async () => {
	for (const people of [false, true]) {
		const { db, sponsor, got, ask, tell, order, orderValues } = await connected(undefined, people);
		await save(db, "sponsors", sponsor, { name: "Northwind", contact: "Ada, ada@northwind.example" }, ACTOR, NOW);
		ask();
		await save(db, "orders", order, { ...orderValues, status: "paused" }, ACTOR, NOW);
		await tell();
		const all = got.map((each) => each.raw).join();
		for (const private_ of ["jo@acme.example", "Call me", "ada@northwind.example"]) assert.equal(all.includes(private_), people, private_);
		for (const never of ["ccccc", "requests/hidden", ACTOR.name]) assert.equal(all.includes(never), false, never);
	}
});

test("only what was chosen is told, a payment too, and a deleted record by its number", async () => {
	const { db, got, ask, tell, order, sponsor, orderValues } = await connected(["orders"]);
	ask();
	await save(db, "sponsors", sponsor, { name: "Northwind Ltd" }, ACTOR, NOW);
	await recordPayment(db, order, { amount: "250.50", day: "2027-01-09" }, ACTOR, NOW);
	const extra = await add(db, "orders", { ...orderValues, status: "draft" });
	await remove(db, "orders", extra, ACTOR, NOW);
	await tell();
	assert.deepEqual(
		got.map((each) => [each.body.type, each.body.data.order?.id]),
		[
			["order.changed", order],
			["order.deleted", extra],
		],
	);
	assert.deepEqual([got[0].body.data.order?.paid, got[0].body.data.order?.owed], [250.5, 1000]);
});

test("a tool that can't be reached is told later, in order, and nothing is lost", async () => {
	const { db, sqlite, got, tool, one, tell, order, orderValues } = await connected();
	const change = async (status: string) => save(db, "orders", order, { ...orderValues, status }, ACTOR, NOW);
	await change("paused");
	tool.answer = () => new Response("no", { status: 500 });
	await tell();
	assert.match((await one()).error, /500/);
	await change("authorized");
	tool.answer = () => new Response("ok");
	await tell(NOW + 60);
	assert.equal(got.length, 0, "it waits before it tries again");
	await tell(NOW + 200);
	assert.deepEqual(
		got.map((each) => each.body.data.what.toLowerCase().includes("paused")),
		[true, true],
	);
	assert.equal((await one()).error, "");

	await change("paused");
	tool.answer = () => Response.redirect("https://hooks.crm.example/login", 302);
	let now = NOW + 300;
	for (let tries = 0; tries < 40 && (await one()).enabled; tries++) {
		now = Math.max(now, (await one()).next);
		await tell(now);
	}
	const stopped = await one();
	assert.equal(stopped.enabled, 0);
	assert.ok(now - NOW > 40 * 3600 && now - NOW < 60 * 3600, `it stopped after ${(now - NOW) / 3600} hours`);
	const alerts = sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[];
	assert.equal(alerts.length, 1);
	assert.ok(alerts[0].subject.includes("CRM") && !alerts[0].text.includes(CRM));
	tool.answer = () => new Response("ok");
	await tell(now + 60);
	assert.equal(got.length, 2, "off is off");
	await setConnected(db, stopped.id, true, ACTOR, now);
	await tell(now + 120);
	assert.equal(got.length, 3, "and then it hears what it missed");
});

test("many changes come over a few minutes, each once, also when two triggers run at once", async () => {
	const { db, got, tell, order, orderValues } = await connected();
	for (let at = 0; at < 25; at++) await save(db, "orders", order, { ...orderValues, reference: `PO ${at}` }, ACTOR, NOW);
	for (const minute of [0, 1, 2, 3]) await Promise.all([tell(NOW + minute * 60), tell(NOW + minute * 60)]);
	assert.equal(got.length, 25);
	assert.equal(new Set(got.map((each) => each.headers["webhook-id"])).size, 25);
});

test("Google's scripts answer with a redirect of their own, which is a yes only from them", async () => {
	const { db, tool, one } = await connected();
	const { id } = await one();
	tool.answer = () => new Response(null, { status: 302, headers: { Location: "https://script.googleusercontent.com/macros/echo" } });
	await assert.rejects(sendTest(db, id, NOW, tool.send), /leads to another/);
	await saveConnection(db, "send", id, { name: "Sheet", url: "https://script.google.com/macros/s/x/exec", covers: ["orders"] }, ACTOR, NOW);
	assert.match(await sendTest(db, id, NOW, tool.send), /took the test/);
});

test("a connection needs a name, a safe address and something to tell, and its log holds no key", async () => {
	const { db, sqlite, one } = await connected();
	const good = { name: "Books", url: "https://books.example/x", covers: ["orders"] };
	for (const wrong of [
		{ name: "" },
		{ url: "http://books.example/x" },
		{ url: "https://localhost/x" },
		{ url: "https://me:pass@books.example/" },
		{ covers: [] },
		{ covers: ["secrets"] },
	])
		await assert.rejects(saveConnection(db, "send", null, { ...good, ...wrong }, ACTOR, NOW), Error, JSON.stringify(wrong));
	await assert.rejects(saveConnection(db, "read", (await one()).id, good, ACTOR, NOW), /gone/);
	for (let at = 0; at < 9; at++) await saveConnection(db, "send", null, good, ACTOR, NOW);
	await assert.rejects(saveConnection(db, "send", null, good, ACTOR, NOW), /10 connections/);
	await dropConnection(db, (await one()).id, ACTOR, NOW);
	const log = JSON.stringify(sqlite.prepare("SELECT what FROM changes WHERE record = 'server'").all());
	assert.ok(log.includes("Books") && log.includes("deleted") && !log.includes("https://") && !log.includes("whsec_"));
});

/** A connection that reads, and its address. */
async function reading(covers: string[], people = false) {
	const records = await setUp();
	const { db, sqlite } = records;
	await saveConnection(db, "read", null, { name: "Sheet", covers, people }, ACTOR, NOW);
	let open = true;
	const env = { FLIGHT_DB: db, FLIGHT_LIMIT: { limit: async () => ({ success: open }) } } as unknown as FlightEnv;
	const key = async () => (await connectionsOf(db))[0].secret;
	const get = async (path: string, init?: RequestInit) =>
		(await handleFlight(new Request(`https://ads.example/data/${await key()}/${path}`, init), env)) as Response;
	const days = "?from=2027-01-01&to=2027-01-31";
	return { ...records, sqlite, env, key, get, days, close: () => (open = false) };
}

test("a spreadsheet reads results, orders and payments, and nothing that wasn't ticked", async () => {
	const { db, sqlite, get, days, site, placement, flight, creative, order } = await reading(["results", "orders", "payments", "links"]);
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', ${placement}, ${flight}, ${site}, ${creative}, 100, 80, 3)`,
	);
	await recordPayment(db, order, { amount: "250.50", day: "2027-01-09", reference: "=1+1" }, ACTOR, NOW);
	await recordPayment(db, order, { amount: "50", day: "2027-01-10", back: true }, ACTOR, NOW);
	const results = await get(`results.csv${days}`);
	assert.equal(
		await results.text(),
		"day,site,placement,sponsor,ad,served,seen,clicks,seconds,timed,in_email,channel,loads\r\n2027-01-05,Shop,Top,Northwind,Managed hosting.,100,80,3,0,0,no,web,\r\n",
	);
	assert.deepEqual([results.headers.get("Cache-Control"), results.headers.get("X-Robots-Tag")], ["no-store", "noindex"]);
	const orders = (await (await get(`orders.json${days}`)).json()) as { rows: Record<string, unknown>[] };
	assert.deepEqual([orders.rows.length, orders.rows[0].paid, orders.rows[0].owed, orders.rows[0].payment], [1, 200.5, 1000, "Part refunded"]);
	const payments = await (await get(`payments.csv${days}`)).text();
	assert.ok(payments.includes(",250.5,USD,'=1+1,,,no\r\n") && payments.includes(",-50,USD,,,,no\r\n"));
	assert.equal(await (await get(`links.csv${days}`)).text(), "day,sponsor,kind,name,address,reached,clicks,automatic\r\n");
	for (const path of ["requests.csv", "sponsors.csv", "meta.json"]) assert.equal((await get(path)).status, 404, path);
});

test("a spreadsheet reads money in its own signs: a credit note is below 0", async (t) => {
	// What is asked for is answered with what the clock says.
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	t.after(() => mock.timers.reset());
	const { db, get, days, order, sponsor, site } = await reading(["credits", "invoices", "earned", "outcomes", "figures"]);
	await add(db, "sites", { business: "Shop LLC, 1 Main Street" }, site);
	await writeInvoice(db, order, {}, ACTOR, NOW);
	const [bill] = await invoicesOf(db, order);
	await writeNote(db, order, bill.id, { amount: "50", note: "A day was missing" }, ACTOR, NOW);
	await giveCredit(db, { sponsor }, { amount: "20", currency: "USD", why: "Sorry" }, ACTOR, NOW);
	const read = async (file: string) => ((await (await get(`${file}.json${days}`)).json()) as { rows: Record<string, unknown>[] }).rows;
	assert.deepEqual(
		(await read("invoices")).map((one) => [one.kind, one.amount, one.currency, one.sponsor]),
		[
			["invoice", 1250.5, "USD", "Northwind"],
			["credit note", -50, "USD", "Northwind"],
		],
	);
	assert.deepEqual(
		(await read("credits")).map((one) => [one.amount, one.why, one.credit_id === one.id]),
		[[20, "Sorry", true]],
	);
	const earned = await read("earned");
	assert.deepEqual(
		earned.map((one) => [one.month, one.order_id, one.sponsor, one.closed]),
		[["2027-01", order, "Northwind", "no"]],
	);
	for (const file of ["credits", "invoices", "earned", "outcomes", "figures"]) {
		const [first, ...others] = (await (await get(`${file}.csv${days}`)).text()).trimEnd().split("\r\n");
		assert.deepEqual([first.includes("order_id"), others.length], [true, (await read(file)).length], file);
	}
});

test("the columns of a file are the same with rows and without, and personal ones only when asked for", async () => {
	for (const people of [false, true]) {
		const { sqlite, db, sponsor, site, get, days } = await reading(["orders", "requests"], people);
		await save(db, "sponsors", sponsor, { name: "Northwind", contact: "Ada, ada@northwind.example" }, ACTOR, NOW);
		sqlite.exec(
			`INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status)
			VALUES ('k', ${site}, ${NOW}, 'A month', '', '', 0, '2027-02-01', '2027-02-28', 'USD', 'Acme', '', 'jo@acme.example', 'x', 'x', 'x', 'Call me', 'new')`,
		);
		for (const file of ["orders", "requests"]) {
			const text = await (await get(`${file}.csv${days}`)).text();
			const { rows } = (await (await get(`${file}.json${days}`)).json()) as { rows: object[] };
			assert.equal(rows.length, 1, file);
			assert.equal(text.split("\r\n")[0], Object.keys(rows[0]).join(","), file);
			assert.equal(/jo@acme|Call me|ada@northwind/.test(text), people, file);
		}
	}
});

test("an address that is off, replaced, guessed or misused answers nothing", async () => {
	const { db, sqlite, get, key, env, days, close } = await reading(["results", "orders"]);
	const { id } = (await connectionsOf(db))[0];
	const before = await key();
	assert.equal((await get("results.csv", { method: "POST" })).status, 405);
	assert.equal((await get("results.csv?from=yesterday")).status, 400);
	assert.equal((await get("results.csv?from=2027-02-01&to=2027-01-01")).status, 400);
	await setConnected(db, id, false, ACTOR, NOW);
	assert.equal((await get(`results.csv${days}`)).status, 404);
	await setConnected(db, id, true, ACTOR, NOW);
	await renewSecret(db, id, ACTOR, NOW);
	assert.equal(((await handleFlight(new Request(`https://ads.example/data/${before}/results.csv`), env)) as Response).status, 404);
	assert.equal((await get(`results.csv${days}`)).status, 200);
	// Part of a file would be read as all of it.
	sqlite.exec(
		"WITH RECURSIVE n (x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 5001) INSERT INTO orders (sponsor_id, name, kind, status, starts, ends, currency) SELECT 1, '', 'house', 'draft', '2027-01-01', '', 'USD' FROM n",
	);
	assert.equal((await get(`orders.csv${days}`)).status, 422);
	close();
	assert.equal((await get(`results.csv${days}`)).status, 429);
});

test("the key of a connection that is told doesn't open an address", async () => {
	const { db, sqlite, env } = await reading(["results"]);
	await saveConnection(db, "send", null, { name: "CRM", url: CRM, covers: ["orders"] }, ACTOR, NOW);
	sqlite.exec(`UPDATE connections SET secret = '${"a".repeat(32)}', covers = 'results' WHERE kind = 'send'`);
	assert.equal(((await handleFlight(new Request(`https://ads.example/data/${"a".repeat(32)}/results.csv`), env)) as Response).status, 404);
});
