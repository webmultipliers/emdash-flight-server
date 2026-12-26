/** What an AI app does to sell. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { NOW, r2, setUp, add, storage } from "./helpers.ts";
import { run } from "../src/flight/tools.ts";

/** A picture's key as the media library makes them. */
const PIC = (letter: string) => `${letter.repeat(26)}.png`;

const caller =
	(db: D1Database) =>
	async (name: string, input: object = {}): Promise<any> =>
		JSON.parse(
			JSON.stringify(
				await run(
					name,
					{
						db,
						library: storage().library,
						bucket: r2().bucket,
						server: "https://ads.example",
						actor: { name: "assistant@example.com", via: "mcp" },
						now: NOW,
					},
					input,
				),
			),
		);

const packaged = (ids: { placement: number }) => ({ name: "Sidebar", placements: [String(ids.placement)], days: 7, voice: 25, amount: "100", currency: "USD" });

test("a proposal is written with a link, which can be replaced, turned off and deleted", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const offer = await add(db, "packages", packaged(ids));
	const { result, proposals } = await call("proposal", { do: "make", package_id: offer, sponsor: "Fabrikam", starts: "2027-03-01", note: "Hello" });
	assert.match(result, /ready to send/);
	const [first] = proposals;
	assert.match(first.private_link, /^https:\/\/ads\.example\/proposal\/[a-f0-9]{32}$/);
	assert.equal(first.holds_until, "2027-01-24", "two weeks, when nobody says");
	const its = { package_id: offer, proposal_id: first.id };
	assert.notEqual((await call("proposal", { do: "new_link", ...its })).proposals[0].private_link, first.private_link);
	assert.equal((await call("proposal", { do: "turn_off", ...its })).proposals[0].private_link, undefined);
	assert.deepEqual((await call("proposal", { do: "delete", ...its })).proposals, []);
	assert.match((await call("proposal", { do: "make", sponsor: "x" })).error, /package or an order/);
	assert.match((await call("proposal", { do: "make", package_id: offer })).error, /who it is for/);
});

test("an insertion order is asked for with the names of the last one, and stopped", async () => {
	const { db, ids, orderValues, flightValues } = await setUp();
	const call = caller(db);
	assert.match((await call("agreement", { do: "ask", order_id: ids.order })).error, /your business/);
	const asked = await call("agreement", { do: "ask", order_id: ids.order, publisher: "Example Media", sponsor: "Northwind Ltd" });
	assert.equal(asked.agreement.asked.publisher, "Example Media");
	const next = await add(db, "orders", { ...orderValues, name: "Next" });
	await add(db, "flights", { ...flightValues, order_id: next });
	assert.equal((await call("agreement", { do: "ask", order_id: next })).agreement.asked.sponsor, "Northwind Ltd");
	assert.equal((await call("agreement", { do: "stop", order_id: next })).agreement.asked, undefined);
	assert.match((await call("agreement", { do: "stop", order_id: next })).error, /Nobody is asked/);
});

test("a public page is asked for only when an order is over, and is taken down", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	assert.ok((await call("public_results", { do: "ask", order_id: ids.order })).error, "it still runs");
	assert.match((await call("public_results", { do: "take_down", order_id: ids.order })).error, /no such page/);
	sqlite.exec(`INSERT INTO showcases (order_id, key) VALUES (${ids.order}, 'k')`);
	assert.match((await call("public_results", { do: "take_down", order_id: ids.order })).result, /Nobody can open/);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS many FROM showcases").get()?.many, 0);
});

test("a prospect is touched, and becomes a sponsor with what their first order starts with", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	const offer = await add(db, "packages", packaged(ids));
	const prospect = await add(db, "prospects", { site_id: ids.site, name: "Tailspin", contact: "t@tailspin.example", package_id: offer, starts: "2027-03-01" });
	const touched = await call("prospect", { do: "touch", prospect_id: prospect, said: "They like it", next: "2027-01-20" });
	assert.equal(touched.record.fields.touched, "2027-01-10");
	assert.match(touched.record.fields.notes, /They like it/);
	const { first_order: first, record } = await call("prospect", { do: "make_sponsor", prospect_id: prospect });
	assert.equal(record.fields.name, "Tailspin");
	assert.deepEqual(first, { sponsor_id: record.id, starts: "2027-03-01", ends: "2027-03-07", amount: "100.00", currency: "USD" });
	const order = await call("save", { kind: "orders", fields: { ...first, kind: "paid", status: "draft", name: "First" } });
	assert.equal(order.error, undefined, "it can be sent as it is");
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS many FROM prospects").get()?.many, 0);
});

test("the waiting list says who waits, and takes an answer", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	const offer = await add(db, "packages", packaged(ids));
	sqlite.exec(`INSERT INTO waitlist (site_id, package_id, starts, ends, email, at, freed) VALUES
		(${ids.site}, ${offer}, '2027-03-01', '2027-03-07', 'a@a.example', 1, 1), (${ids.site}, ${offer}, '2027-03-01', '2027-03-07', 'b@b.example', 2, 0)`);
	const { waiting } = await call("waiting_list");
	assert.deepEqual(
		waiting.map((one: { stands: string }) => one.stands),
		["Free now", "On the list"],
	);
	await call("answer_waiting", { do: "offered", ids: [waiting[0].id] });
	assert.equal((await call("waiting_list")).waiting[0].stands, "Offered");
	assert.match((await call("answer_waiting", { do: "remove", ids: waiting.map((one: { id: number }) => one.id) })).result, /2/);
	assert.equal((await call("waiting_list")).total, 0);
});

test("a template is kept, and what it fills in can be saved as it is", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const offer = await add(db, "packages", { ...packaged(ids), history: true });
	const { template } = await call("change_templates", { do: "keep", from: "packages", id: offer });
	const { fields } = await call("templates", { do: "start", template_id: template.id });
	assert.equal(fields.history, true);
	const made = await call("save", { kind: "packages", fields: { ...fields, amount: "150", name: "Another" } });
	assert.equal(made.error, undefined);
	assert.deepEqual([made.record.fields.voice, made.record.fields.placements], ["25", String(ids.placement)]);
	const cards = JSON.stringify([
		{ title: "Two", url: "https://northwind.example/2", img: PIC("B"), alt: "Two" },
		{ title: "Three", url: "https://northwind.example/3", img: PIC("C"), alt: "Three" },
	]);
	const ad = await add(db, "creatives", {
		...{ sponsor_id: ids.sponsor, format: "cards", sponsored: "Northwind", title: "One", desc: "x", ctatext: "Go", url: "https://northwind.example/" },
		...{ img: PIC("A"), alt: "One", cards },
	});
	const kept = await call("change_templates", { do: "keep", from: "creatives", id: ad });
	const filled = await call("templates", { do: "start", template_id: kept.template.id });
	assert.equal(JSON.parse(filled.fields.cards)[1].title, "Three", "cards are one list, as the save tool takes them");
	assert.equal((await call("save", { kind: "creatives", fields: { ...filled.fields, sponsor_id: ids.sponsor } })).error, undefined);
	assert.equal((await call("change_templates", { do: "change", id: template.id, name: "Ours" })).template.name, "Ours");
	const file = await call("templates", { do: "file" });
	assert.match(file.name, /\.json$/);
	const read = await call("change_templates", { do: "read_file", file: file.text });
	assert.equal(read.waiting.length, 2);
	assert.match((await call("templates", { do: "start", template_id: read.waiting[0].id })).error, /say yes/);
	await call("change_templates", { do: "accept", id: read.waiting[0].id });
	assert.ok((await call("templates", { do: "start", template_id: read.waiting[0].id })).fields);
	assert.equal((await call("change_templates", { do: "delete", id: template.id })).result, "Deleted.");
	assert.ok((await call("templates", { do: "start", template_id: "page" })).fields.whole);
});

test("requests are declined together, and deleted", async () => {
	const { db, sqlite, ids } = await setUp();
	const call = caller(db);
	const ask = sqlite.prepare(
		`INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status)
		VALUES (?, ${ids.site}, 1, 'Sidebar', '${ids.placement}', '', 0, '2027-03-01', '2027-03-07', 'USD', 'Fabrikam', '', 'a@b.example', 'x', 'x', 'https://b.example/', '', 'new')`,
	);
	for (const key of ["a", "b", "c", "d"]) ask.run(key);
	assert.equal((await call("answer_request", { request_id: 1, answer: "decline", also: [2, 3] })).result, "Declined: 3.");
	assert.match((await call("answer_request", { request_id: 4, answer: "book", also: [3] })).error, /one request at a time/);
	await call("answer_request", { request_id: 1, answer: "delete", also: [4] });
	assert.deepEqual(
		sqlite
			.prepare("SELECT id FROM sponsor_requests ORDER BY id")
			.all()
			.map((one) => one.id),
		[2, 3],
	);
});

test("the address for sales is turned on without telling its secret", async () => {
	const { db, sqlite, ids } = await setUp();
	const said = JSON.stringify(await caller(db)("order_link", { order_id: ids.order, link: "sales", action: "replace" }));
	const { address, secret } = sqlite.prepare("SELECT address, secret FROM tellers").get() as { address: string; secret: string };
	assert.ok(address && !said.includes(address) && !said.includes(secret));
	assert.match((await caller(db)("order_link", { order_id: ids.order, link: "sales", action: "off" })).sales, /^Off/);
});
