/** Files for an accounting program: every journal adds up to 0, and to what the Reports screen says. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { bookish, booksFile, type Entry, fitted, journalOf, saveBooks } from "../src/flight/books.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { earned } from "../src/flight/earned.ts";
import { writeInvoice, writeNote } from "../src/flight/invoices.ts";
import { accounting } from "../src/flight/screens/books.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;
const LATER = at("2027-02-10");
const XERO = { program: "xero", payments: "journal", received: "610", balances: "800", income: "200", credits: "404", tax: "Tax Exempt" };
const QUICKBOOKS = {
	program: "quickbooks",
	received: "Undeposited Funds",
	balances: "Sponsor deposits",
	income: "Ads",
	credits: "Make-goods",
	item: "Advertising",
};

/** $900.00 over 90 days, $500.00 paid, $100.00 given back and $50.00 of credit used, all in January 2027. */
async function month() {
	const its = await setUp();
	const { db } = its;
	await add(db, "orders", { kind: "comp" }, its.order);
	await add(db, "sponsors", { name: "=Northwind, Inc." }, its.sponsor);
	const id = await add(db, "orders", { ...its.orderValues, amount: "900", starts: "2027-01-01", ends: "2027-03-31" });
	await add(db, "flights", { ...its.flightValues, order_id: String(id), starts: "2027-01-01", ends: "2027-03-31" });
	await recordPayment(db, id, { amount: "500", day: "2027-01-09" }, ACTOR, NOW);
	await recordPayment(db, id, { amount: "100", day: "2027-01-10", back: true }, ACTOR, NOW);
	await giveCredit(db, { sponsor: its.sponsor }, { amount: "50", currency: "USD", why: "x" }, ACTOR, NOW);
	await useCredit(db, id, "50", ACTOR, NOW);
	const file = async (asked: Record<string, string> = {}) => {
		const got = await booksFile(db, new URLSearchParams({ month: "2027-01", currency: "USD", file: "journal", ...asked }), LATER);
		return typeof got === "string" ? got : got.text.trimEnd().split("\r\n");
	};
	return { ...its, id, file };
}

test("a journal adds up to 0, and to the numbers on the Reports screen", async () => {
	const { db } = await month();
	const [shown] = (await earned(db, { sponsor: 0, to: "2027-01-31" }, LATER)).months;
	const entries = await journalOf(db, "2027-01", "USD", true, LATER);
	const sum = (of: Entry[]) => of.reduce((all, one) => all + one.amount, 0);
	const its = (account: string) => sum(entries.filter((one) => one.account === account));
	assert.equal(sum(entries), 0);
	assert.deepEqual(
		{ received: its("received"), income: -its("income"), credits: its("credits") },
		{ received: shown.came + shown.back, income: shown.own + shown.changed, credits: shown.credit },
	);
	assert.equal(its("balances"), -(50000 - 10000 + 5000 - 31000));
	assert.deepEqual(await journalOf(db, "2027-01", "EUR", true, LATER), []);
});

test("Xero gets one signed amount a line, and an amount below 0 stays a number", async () => {
	const { db, file, id } = await month();
	await saveBooks(db, XERO);
	const lines = await file();
	assert.equal(lines[0], "*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount,TrackingName1,TrackingOption1,TrackingName2,TrackingOption2");
	assert.equal(lines[1], `"Advertising January 2027, USD",31 Jan 2027,"Payments: =Northwind, Inc., order #${id}",610,Tax Exempt,500.00,,,,`);
	assert.equal(lines[2], `,,"Payments: =Northwind, Inc., order #${id}",800,Tax Exempt,-500.00,,,,`);
	assert.equal(lines.length, 9);
});

test("QuickBooks gets debits and credits apart, on its own kind of day", async () => {
	const { db, file, id } = await month();
	await saveBooks(db, { ...QUICKBOOKS, dates: "dmy" });
	const lines = await file();
	assert.equal(lines[0], "Journal No.,Journal Date,Account Name,Description,Debits,Credits");
	assert.equal(lines[1], `ADS-2027-01-USD,31/01/2027,Undeposited Funds,"Payments: =Northwind, Inc., order #${id}",500.00,`);
	assert.equal(lines[2], `ADS-2027-01-USD,31/01/2027,Sponsor deposits,"Payments: =Northwind, Inc., order #${id}",,500.00`);
});

test("with invoices, payments stay out of the journal, and a credit note is named instead of sent", async () => {
	const { db, file, id, site } = await month();
	await saveBooks(db, { ...XERO, payments: "invoices", taxed: "GST on Income" });
	await add(db, "sites", { business: "Shop LLC" }, site);
	await writeInvoice(db, id, { tax: "90" }, ACTOR, at("2027-01-20"));
	await writeNote(db, id, 1, { amount: "10", note: "x" }, ACTOR, at("2027-01-21"));
	assert.ok(!(await file()).toString().includes("Payments"));
	const lines = await file({ file: "invoices" });
	assert.equal(lines.length, 2, "one invoice and no credit note");
	assert.equal(String(lines[0]).split(",").length, 27);
	assert.match(String(lines[1]), /^"'=Northwind, Inc\.",{10}SHOP-0001,.*,20 Jan 2027,.*,1,900\.00,,800,GST on Income,,,,,USD,$/);
	assert.deepEqual(
		(await bookish(db, LATER)).papers.map((one) => ({ ...one })),
		[{ month: "2027-01", currency: "USD", invoices: 1, notes: 1, taxed: 1 }],
	);
	await saveBooks(db, { ...QUICKBOOKS, payments: "invoices", received: "" });
	assert.match(String((await file({ file: "invoices" }))[1]), /^SHOP-0001,"'=Northwind, Inc\.",01\/20\/2027,.*,Advertising,.*,1,900\.00,900\.00,USD$/);
});

test("with several websites, each has files of its own that add up to those of all", async () => {
	const { db, file, site, orderValues, flightValues } = await month();
	const other = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "America/New_York" });
	const there = await add(db, "placements", { site_id: String(other), name: "Top", key: "top", selector: "" });
	const second = await add(db, "orders", { ...orderValues, amount: "70" });
	await add(db, "flights", { ...flightValues, order_id: String(second), placement_id: String(there) });
	await recordPayment(db, second, { amount: "70", day: "2027-01-09" }, ACTOR, NOW);
	const sorted = (some: Entry[]) => some.map((one) => JSON.stringify(one)).sort();
	const [all, here, blog] = await Promise.all([0, site, other].map((one) => journalOf(db, "2027-01", "USD", true, LATER, one)));
	assert.deepEqual(sorted([...here, ...blog]), sorted(all));
	assert.deepEqual([...new Set(blog.map((one) => one.order))], [second]);
	await saveBooks(db, QUICKBOOKS);
	assert.match(String((await file({ site: "blog" }))[1]), /^ADS-2027-01-USD-blog,/);
	assert.match(String(await file({ site: "gone" })), /no such website/);
	const reported = await earned(db, { sponsor: 0, to: "2027-02-10" }, LATER);
	const shown = async (sites: { name: string; key: string }[]) =>
		JSON.stringify(accounting(await bookish(db, LATER), reported, sites, "https://ads.example", {}));
	assert.match(
		await shown([
			{ name: "Blog", key: "blog" },
			{ name: "Shop", key: "shop" },
		]),
		/Blog: journal.*currency=USD&site=blog/,
	);
	assert.doesNotMatch(await shown([{ name: "Shop", key: "shop" }]), /one website/);
});

test("there is a file only for a month that is over, once the accounts are named", async () => {
	const { db, file } = await month();
	assert.match(String(await file()), /Name your accounts/);
	await assert.rejects(saveBooks(db, { ...XERO, income: "" }), /Advertising income/);
	await assert.rejects(saveBooks(db, { ...XERO, program: "constructor" }), /Choose your accounting program/);
	await assert.rejects(saveBooks(db, { ...QUICKBOOKS, payments: "invoices", item: "" }), /product or service/);
	await saveBooks(db, XERO);
	assert.match(String(await file({ month: "2027-02" })), /isn’t over yet/);
	assert.match(String(await file({ file: "invoices" })), /no such file/);
	assert.match(String(await file({ month: "2027-13" })), /Choose a month/);
});

test("a journal that is too long is told by sponsor, and then in sums", () => {
	const some = Array.from({ length: 40 }, (_, order) =>
		[1, -1].map((sign): Entry => ({ account: sign > 0 ? "balances" : "income", what: "Earned", sponsor: `S${order % 4}`, order, amount: sign * 10 })),
	).flat();
	assert.equal(fitted(some, 80).length, 80);
	assert.equal(fitted(some, 79).length, 8);
	assert.deepEqual(fitted(some, 7), [
		{ account: "balances", about: "Earned", amount: 400 },
		{ account: "income", about: "Earned", amount: -400 },
	]);
});
