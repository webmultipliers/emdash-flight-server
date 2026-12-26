/** What an AI app does around the ads: notes, files, accounting, other tools and the guides. */

import "./platform.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

import { add, NOW, setUp, storage } from "./helpers.ts";
import { run } from "../src/flight/tools.ts";
import { ANSWER } from "../src/flight/tools/shared.ts";
import { wordsOf } from "../src/flight/tools/office.ts";

async function served() {
	const records = await setUp();
	const { library, bucket, sqlite: shelf } = storage();
	shelf.exec("INSERT INTO users (id, name, email, role) VALUES ('ada', 'Ada', 'ada@example.com', 50)");
	const call = async (name: string, input: object = {}): Promise<any> => {
		const answer = await run(
			name,
			{ db: records.db, library, bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via: "mcp" }, now: NOW },
			input,
		);
		assert.ok(ANSWER.safeParse(answer).success, `${name} answers as it says`);
		return JSON.parse(JSON.stringify(answer));
	};
	return { ...records, call };
}

test("a note is written for a colleague, done and deleted", async () => {
	const { call, order, sqlite } = await served();
	const on = { kind: "orders", id: order };
	const { notes, can_be_left_one: who, result } = await call("notes", { ...on, do: "add", text: "Call them", for_person: "ada@example.com" });
	assert.match(result, /gets an email/);
	assert.deepEqual(who, ["ada@example.com"]);
	assert.equal(notes[0].text, "Call them");
	assert.ok(!JSON.stringify(sqlite.prepare("SELECT * FROM alerts").all()).includes("Call them"));
	const note_id = notes[0].note_id;
	assert.ok((await call("notes", { ...on, do: "done", note_id })).notes[0].done);
	assert.equal((await call("notes", { ...on, do: "delete", note_id })).notes.length, 0);
	assert.match((await call("notes", { ...on, do: "delete", note_id })).error, /isn’t on this record/);
	assert.match((await call("notes", { ...on, do: "add", text: "x", for_person: "no@example.com" })).error, /Nobody/);
	assert.match((await call("notes", { kind: "orders", id: 9, do: "look" })).error, /gone/);
	assert.match((await call("notes", { kind: "stripe", id: 1, do: "look" })).error, /no notes/);
});

test("the guide is read page by page, as words", async () => {
	const { call } = await served();
	assert.deepEqual((await call("guide")).pages, [{ page: "start", title: "From nothing to a sold ad", parts: ["Add a site", "Then"] }]);
	assert.match((await call("guide", { page: "start" })).text, /One & two\.[\s\S]*## Add a site[\s\S]*- Press Sites/);
	assert.doesNotMatch((await call("guide", { page: "start", part: "Then" })).text, /Press/);
	assert.match((await call("guide", { page: "start", part: "Else" })).error, /Add a site, Then/);
	assert.match((await call("guide", { page: "nothing" })).error, /There are start/);
	assert.equal(wordsOf('<p>See <a class="x" href="https://a.example/">this</a> &lt;b&gt;</p>'), "See this (https://a.example/) <b>");
	assert.equal(wordsOf("<h2>One</h2><!-- no --><script>if (a < b) x()</script ><STYLE>p{}</STYLE><p>Two</p>"), "## One\n\nTwo", "what isn't shown is left out");
});

test("the accounts are named, and a month's file is made", async () => {
	const { call, order } = await served();
	assert.match((await call("accounting", { do: "look" })).accounts, /Not named/);
	assert.match((await call("accounting", { do: "file", month: "2026-12" })).error, /Name your accounts/);
	const accounts = { program: "quickbooks", payments: "journal", received: "Bank", balances: "Clearing", income: "Ads", credits: "Discounts" };
	assert.equal((await call("accounting", { do: "accounts", accounts })).accounts.income, "Ads");
	assert.equal((await call("accounting", { do: "accounts", accounts: { income: "Advertising" } })).accounts.received, "Bank", "the rest stays");
	await call("record_payment", { order_id: order, amount: "10.00", day: "2026-12-05" });
	const file = await call("accounting", { do: "file", month: "2026-12" });
	assert.match(file.name, /journal-2026-12-usd\.csv/);
	assert.match(file.text, /Bank/);
	assert.match((await call("accounting", { do: "file", month: "2026-12", site_id: 9 })).error, /no site 9/);
});

test("the plan and the first steps are chosen", async () => {
	const { call, sqlite } = await served();
	assert.equal((await call("settings", { plan: "paid", first_steps: false })).result, "Saved.");
	const kept = Object.fromEntries(
		sqlite
			.prepare("SELECT key, value FROM meta")
			.all()
			.map(({ key, value }) => [key as string, value]),
	);
	assert.deepEqual([kept.plan, kept.steps], ["paid", "hidden"]);
	assert.match((await call("settings")).error, /what to change/);
});

test("a connection is added without contact details, and its key and address are never told", async () => {
	const { call, sqlite } = await served();
	const { connections, result } = await call("connections", {
		do: "save",
		kind: "send",
		name: "Books",
		url: "https://hooks.example/HIDDEN",
		covers: ["orders"],
	});
	assert.match(result, /^Added/);
	const id = connections[0].connection_id;
	assert.equal(connections[0].contact_details, false);
	const secret = String(sqlite.prepare("SELECT secret FROM connections").get()?.secret);
	assert.equal((await call("connections", { do: "off", connection_id: id })).connections[0].on, false);
	sqlite.exec("UPDATE connections SET people = 1");
	const renamed = await call("connections", { do: "save", connection_id: id, name: "Ledger" });
	assert.deepEqual([renamed.connections[0].name, renamed.connections[0].contact_details], ["Ledger", true], "what a person chose stays");
	assert.ok(!JSON.stringify(renamed).includes(secret) && !JSON.stringify(renamed).includes("HIDDEN"));
	assert.equal(sqlite.prepare("SELECT url FROM connections").get()?.url, "https://hooks.example/HIDDEN");
	assert.equal((await call("connections", { do: "delete", connection_id: id })).connections.length, 0);
	assert.match((await call("connections", { do: "on" })).error, /Give the connection/);
	assert.match((await call("connections", { do: "on", connection_id: id })).error, /gone/);
});

test("a spreadsheet is read, asked about, imported as drafts and undone", async () => {
	const { call } = await served();
	assert.match((await call("import_bookings", { do: "example" })).text, /Top/);
	const text = "Client,Start,End,Spot\nFabrikam,03/04/2027,05/04/2027,Top\n";
	const read = await call("import_bookings", { do: "read", text });
	assert.equal(read.error, undefined);
	const { import_id, questions } = read.waiting;
	const order = questions.find((one: { name: string }) => one.name === "order");
	assert.ok(order, JSON.stringify(questions).slice(0, 400));
	assert.match((await call("import_bookings", { do: "answer", import_id, answers: { order: "maybe" } })).error, /takes/);
	assert.match((await call("import_bookings", { do: "answer", import_id, answers: { what: "x" } })).error, /Nothing asks/);
	const answered = await call("import_bookings", { do: "answer", import_id, answers: { order: "day" } });
	assert.equal(answered.waiting.would_make.flights, 1, JSON.stringify(answered).slice(0, 600));
	assert.equal(answered.waiting.first_of_each.flights[0].starts, "2027-04-03");
	const done = await call("import_bookings", { do: "import", import_id });
	assert.match(done.result, /^Imported: /);
	assert.equal(done.waiting, undefined);
	const { records } = await call("list", { kind: "orders", search: "Fabrikam" });
	assert.equal(records[0].fields.status, "draft");
	assert.match((await call("import_bookings", { do: "pictures", import_id })).result, /left to copy: 0/);
	assert.match((await call("import_bookings", { do: "undo", import_id })).result, /^Undone/);
	assert.equal((await call("list", { kind: "orders", search: "Fabrikam" })).total, 0);
	const second = await call("import_bookings", { do: "read", text });
	await call("import_bookings", { do: "put_away", import_id: second.waiting.import_id });
	assert.equal((await call("import_bookings", { do: "look" })).waiting, undefined);
	assert.match((await call("import_bookings", { do: "read" })).error, /file’s text/);
	assert.match((await call("import_bookings", { do: "import" })).error, /Give the import/);
	assert.match((await call("import_bookings", { do: "answer", import_id })).error, /already/);
});

test("the records leave for a new Revive, and a sponsor's file has only theirs", async () => {
	const { db, call, sponsor } = await served();
	const { would_have: has, size, text } = await call("leave_for_revive");
	assert.ok(has.length > 0 && size > 0 && text === undefined);
	assert.match((await call("leave_for_revive", { whole: true })).text, /INSERT/);
	await add(db, "sponsors", { name: "Fabrikam" });
	const file = await call("report", { sponsor_id: sponsor, csv: true });
	assert.match(file.text, /Northwind/);
	assert.doesNotMatch(file.text, /Fabrikam/);
	assert.match((await call("report", { csv: true })).error, /Choose a sponsor/);
});
