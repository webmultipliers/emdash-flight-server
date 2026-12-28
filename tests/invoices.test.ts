/** Invoices and credit notes: to the cent, without gaps, and never changed. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { backup, restore } from "../src/flight/backup.ts";
import { recordPayment } from "../src/flight/billing.ts";
import { useCredit, giveCredit } from "../src/flight/credits.ts";
import { billable, billedSoFar, type Invoice, invoicePage, invoicesOf, setInvoice, type Words, writeInvoice, writeNote } from "../src/flight/invoices.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { ready } from "../src/flight/schema.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { screen } from "../src/flight/screens.ts";
import { forget, history, type Order, remove, type Values } from "../src/flight/store.ts";
import { ACTOR, add, d1, everything, NOW, setUp, storage } from "./helpers.ts";

const SERVER = "https://flight.example";
const PARTS = "2027-01-15 250.50\n2027-02-15 500\n2027-03-15 500";

async function billing(more: Values = {}) {
	const its = await setUp();
	const { db, order: id, site, sponsor } = its;
	await add(db, "sites", { business: "Loaf Ltd\n1 Mill Lane", pay_to: "Bank account 123", tax_label: "VAT 20%", invoice_prefix: "INV-" }, site);
	await add(db, "sponsors", { billing: "Shop Inc\n2 High Street" }, sponsor);
	await add(db, "orders", { amount: "1250.50", parts: PARTS, ...more }, id);
	const write = (values: Values = {}, now = NOW) => writeInvoice(db, id, values, ACTOR, now);
	const read = () => invoicesOf(db, id);
	const say = async (one: Invoice) => (await invoicePage(new Request(`${SERVER}/invoice/x`), db, one.key as string, async () => false)).text();
	const order = async () => (await everything(db)).orders.find((one) => one.id === id) as Order;
	return { ...its, id, write, read, say, order };
}

test("the parts of an order are billed one after the other, to the cent", async () => {
	const { write, read, order } = await billing();
	assert.equal(await write({ tax: "41.75" }), "INV-0001");
	assert.equal(await write(), "INV-0002");
	assert.equal(await write({ what: "rest" }), "INV-0003");
	const docs = await read();
	assert.deepEqual(
		docs.map((one) => [one.amount, one.tax, one.due]),
		[
			[25050, 4175, "2027-01-15"],
			[50000, 0, "2027-02-15"],
			[50000, 0, "2027-03-15"],
		],
	);
	assert.equal(billedSoFar(docs), 125050);
	assert.equal((await order()).invoiced, 125050);
	await assert.rejects(write(), /nothing left to bill/);
});

test("a tool that sends the same call twice writes one invoice, and one credit note", async () => {
	const { db, id, read } = await billing();
	const tool = { ...ACTOR, via: "api" as const };
	const write = (values: Values = {}, now = NOW) => writeInvoice(db, id, values, tool, now);
	await write();
	await assert.rejects(write({}, NOW + 60), /INV-0001 was written for this order a moment ago/);
	assert.equal(await write({ due: "2027-02-15" }, NOW + 60), "INV-0002");
	assert.equal(await write({}, NOW + 700), "INV-0003");
	const [one] = (await read()).filter((each) => each.code === "INV-0001");
	const note = (words: string, now: number) => writeNote(db, id, one.id, { amount: "10", note: words }, tool, now);
	await note("Fewer days", NOW + 700);
	await assert.rejects(note("Fewer days", NOW + 760), /a moment ago/);
	await note("Fewer days, the second week", NOW + 760);
	assert.equal((await read()).length, 5);
});

test("a page says what was billed, to whom, and what is left to pay", async () => {
	const { db, id, write, read, say } = await billing();
	await recordPayment(db, id, { amount: "100", day: "2027-01-10" }, ACTOR, NOW);
	await write({ tax: "41.75", note: "Your order <b>77</b>" });
	const said = await say((await read())[0]);
	for (const each of [
		"Invoice INV-0001",
		"Loaf Ltd<br>1 Mill Lane",
		"Shop Inc<br>2 High Street",
		"$250.50 of $1,250.50",
		"$208.75",
		"VAT 20%",
		"$41.75",
		"-$100.00",
		"$150.50",
		"Bank account 123",
		"&#60;b&#62;77",
	])
		assert.ok(said.includes(each), each);
	assert.doesNotMatch(said, /<script|<b>77/);
});

test("a credit note takes back what is left of an invoice, and no more", async () => {
	const { db, id, write, read, say } = await billing();
	await write({ what: "rest", tax: "250.10" });
	const [one] = await read();
	const note = (values: Values) => writeNote(db, id, one.id, values, ACTOR, NOW);
	await assert.rejects(note({ amount: "2000", note: "x" }), /Only \$1,250\.50/);
	await assert.rejects(note({ amount: "100" }), /Say what it corrects/);
	await assert.rejects(note({ amount: "100", tax: "100", note: "x" }), /less than/);
	await assert.rejects(note({ amount: "1200", tax: "10", note: "x" }), /more tax/);
	assert.equal(await note({ amount: "250.50", tax: "50.10", note: "Two days without your ad" }), "INV-0002");
	assert.equal(billable((await everything(db)).orders[0], 100000)?.rest.amount, 25050);
	assert.equal(await note({ amount: "1000", note: "Cancelled" }), "INV-0003");
	const docs = await read();
	assert.equal(billedSoFar(docs), 0);
	assert.equal(docs[2].tax, 20000);
	const said = await say(docs[1]);
	assert.match(said, /Credit note INV-0002[\s\S]*Invoice INV-0001 of[\s\S]*Two days without your ad/);
	await assert.rejects(note({ amount: "1", note: "x" }), /Nothing is left/);
	// All of it can be billed again, and its currency can change again.
	await add(db, "orders", { currency: "EUR" }, id);
	assert.equal(await write({ what: "rest" }), "INV-0004");
	await assert.rejects(add(db, "orders", { currency: "USD" }, id), /has an invoice/);
});

test("two at once bill a part once, and the numbers of a site have no gaps", async () => {
	const { db, write, id, sponsor, placement, creative, sqlite } = await billing();
	const both = await Promise.allSettled([write(), write()]);
	assert.equal(both.filter((one) => one.status === "fulfilled").length, 1);
	const others = await Promise.all(
		[1, 2, 3].map(async () => {
			const order = await add(db, "orders", {
				sponsor_id: sponsor,
				kind: "paid",
				status: "draft",
				starts: "2027-03-01",
				ends: "2027-03-31",
				amount: "10",
				currency: "USD",
			});
			await add(db, "flights", { order_id: order, placement_id: placement, creative_id: creative, tier: "paid", starts: "2027-03-01", ends: "2027-03-31" });
			return order;
		}),
	);
	await Promise.all([...others.map((one) => writeInvoice(db, one, {}, ACTOR, NOW)), write()]);
	const numbers = (sqlite.prepare("SELECT number FROM invoices ORDER BY number").all() as { number: number }[]).map((one) => one.number);
	assert.deepEqual(numbers, [1, 2, 3, 4, 5]);
	await assert.rejects(remove(db, "orders", id, ACTOR, NOW), /in use/);
});

test("numbers go on from where the operator says, and a site never takes another's", async () => {
	const { db, site, write, sponsor, creative } = await billing();
	await add(db, "sites", { invoice_first: 120 }, site);
	assert.equal(await write(), "INV-0120");
	assert.equal(await write(), "INV-0121");
	const other = await add(db, "sites", {
		name: "Other",
		domains: "other.example",
		time_zone: "UTC",
		key: "other",
		business: "Loaf Ltd",
		invoice_prefix: "inv-",
		invoice_first: 121,
	});
	const placement = await add(db, "placements", { site_id: other, name: "Side", key: "side" });
	const order = await add(db, "orders", {
		sponsor_id: sponsor,
		kind: "paid",
		status: "draft",
		starts: "2027-03-01",
		ends: "2027-03-31",
		amount: "10",
		currency: "USD",
	});
	await add(db, "flights", { order_id: order, placement_id: placement, creative_id: creative, tier: "paid", starts: "2027-03-01", ends: "2027-03-31" });
	await assert.rejects(writeInvoice(db, order, {}, ACTOR, NOW), /Another of your sites/);
	await add(db, "sites", { invoice_prefix: "" }, other);
	assert.equal(await writeInvoice(db, order, {}, ACTOR, NOW), "OTHER-0121");
	await assert.rejects(add(db, "sites", { invoice_prefix: "A B" }, other), /letters, numbers/);
});

test("one never changes with its order, its sponsor or its site", async () => {
	const { db, id, site, sponsor, write, read, say } = await billing();
	await write({ what: "rest" });
	const [one] = await read();
	const before = await say(one);
	await add(db, "orders", { amount: "1", parts: "", ends: "2027-12-31" }, id);
	await add(db, "sponsors", { billing: "Someone else" }, sponsor);
	await add(db, "sites", { business: "Another Ltd", pay_to: "Elsewhere" }, site);
	assert.equal(await say(one), before);
	const drawn = JSON.stringify(
		screen({ view: "orders", id }, await everything(db), { changes: [], days: [], images: [], payments: [], invoices: await read() }, SERVER, NOW),
	);
	assert.match(drawn, /Its invoices bill \$1,249\.50 more than its price/);
	// The sponsor's personal details are the one thing that goes.
	await forget(db, sponsor, ACTOR, NOW);
	const after = await say(one);
	assert.doesNotMatch(after, /High Street/);
	assert.match(after, /\$1,250\.50/);
	assert.ok(!JSON.stringify(await history(db, "sponsors", sponsor)).includes("High Street"));
});

test("a link that is off shows nothing, and the sponsor's page lists the others", async () => {
	const { db, id, write, read, say } = await billing();
	await write();
	await write();
	const [first, second] = await read();
	await setInvoice(db, id, first.id, false, ACTOR, NOW);
	assert.match(await say(first), /There is nothing here/);
	const page = await (await orderPage(new Request(`${SERVER}/order/x`), db, "order", (await linksOf(db, id)).order as string, async () => false, NOW)).text();
	assert.ok(page.includes(`/invoice/${second.key}`));
	assert.ok(!page.includes(String(first.key)));
	await assert.rejects(setInvoice(db, id + 1, second.id, false, ACTOR, NOW), /isn’t one of this order/);
});

test("what credit and earlier payments cover is off what is to pay", async () => {
	const { db, id, sponsor, write, read } = await billing({ parts: "" });
	await giveCredit(db, { sponsor }, { amount: "50.50", currency: "USD", why: "Sorry" }, ACTOR, NOW);
	await useCredit(db, id, "50.50", ACTOR, NOW);
	await recordPayment(db, id, { amount: "200", day: "2027-01-10" }, ACTOR, NOW);
	await write();
	assert.equal((JSON.parse((await read())[0].words) as Words).covered, 25050);
});

test("an order that isn't paid with money, or has nothing in it, has no invoice", async () => {
	const { db, write, id, site, sponsor } = await billing({ parts: "" });
	const empty = await add(db, "orders", {
		sponsor_id: sponsor,
		kind: "paid",
		status: "draft",
		starts: "2027-03-01",
		ends: "2027-03-31",
		amount: "10",
		currency: "USD",
	});
	await assert.rejects(writeInvoice(db, empty, {}, ACTOR, NOW), /something to bill/);
	await add(db, "orders", { kind: "comp" }, id);
	await assert.rejects(write(), /Only a paid order/);
	await add(db, "orders", { kind: "paid" }, id);
	await add(db, "sites", { business: "" }, site);
	await assert.rejects(write(), /Write your business/);
});

test("its sponsor is emailed the link once, and an email that waits loses a link that was turned off", async () => {
	const { db, id, site, sponsor, sqlite, write, read } = await billing();
	await rememberServer(db, SERVER);
	await add(db, "sponsors", { contact: "ann@shop.example" }, sponsor);
	await add(db, "sites", { letters: "check", reply_to: "me@example.com" }, site);
	await correspond(db, NOW);
	await write();
	const mails = () =>
		sqlite.prepare("SELECT subject, text, status FROM letters WHERE kind = 'invoice'").all() as { subject: string; text: string; status: string }[];
	await correspond(db, NOW + 60);
	await correspond(db, NOW + 9 * 86400);
	const [one] = await read();
	assert.equal(mails().length, 1);
	assert.match(mails()[0].subject, /Invoice INV-0001/);
	assert.ok(mails()[0].text.includes(`${SERVER}/invoice/${one.key}`));
	await setInvoice(db, id, one.id, false, ACTOR, NOW);
	await correspond(db, NOW + 120);
	assert.equal(mails().length, 0);
});

test("a server made from a backup goes on with the next number", async () => {
	const { db, id, write } = await billing();
	const shelf = storage();
	await write();
	await write();
	const file = new Uint8Array(await new Response((await backup(db, shelf.library, shelf.bucket, "0.54.0", NOW)) as never).arrayBuffer());
	const [next, other] = [d1(new DatabaseSync(":memory:")), storage()];
	await ready(next);
	await restore(next, other.library, other.bucket, file, NOW);
	assert.deepEqual(await invoicesOf(next, id), await invoicesOf(db, id));
	assert.equal(await writeInvoice(next, id, {}, ACTOR, NOW), "INV-0003");
});

test("money that came in is taken off the invoices one after the other, and once", async () => {
	const { db, id, write, read, say } = await billing();
	await recordPayment(db, id, { amount: "300", day: "2027-01-10" }, ACTOR, NOW);
	await write({ tax: "41.75" });
	await write();
	await write({ what: "rest" });
	const docs = await read();
	assert.deepEqual(
		docs.map((one) => (JSON.parse(one.words) as Words).covered),
		[25050, 4950, 0],
	);
	const taxed = await say(docs[0]);
	assert.ok(taxed.includes("$208.75") && taxed.includes("$41.75"), "what it bills, and the tax in it");
	assert.ok(!(await say(docs[1])).includes("VAT 20%"));
	assert.ok((await say(docs[1])).includes("$450.50"), "what is left to pay of it");
});

test("an invoice takes only a day that exists, and less tax than its amount", async () => {
	const { write, read } = await billing();
	await assert.rejects(write({ due: "2027-02-30" }), /isn’t a date/);
	await assert.rejects(write({ tax: "250.50" }), /less than \$250\.50/);
	await assert.rejects(write({ tax: "a lot" }), /Write the tax as an amount/);
	assert.equal((await read()).length, 0);
	await write({ tax: "250.49", due: "2027-02-28" });
	assert.deepEqual([(await read())[0].tax, (await read())[0].due], [25049, "2027-02-28"]);
});

test("a credit note can take back all of the tax with a part of the amount", async () => {
	const { db, id, write, read } = await billing();
	await write({ what: "rest", tax: "250.10" });
	const [one] = await read();
	const note = (amount: string, tax: string) => writeNote(db, id, one.id, { amount, tax, note: "x" }, ACTOR, NOW);
	await assert.rejects(note("1000", "250.11"), /The tax is a part of the amount, so it is less than \$250\.10/);
	assert.equal(await note("1000", "250.10"), "INV-0002");
	assert.deepEqual([(await read())[1].amount, (await read())[1].tax].map(Math.abs), [100000, 25010]);
});
