/** Bringing bookings from a spreadsheet: what is read, what is asked, and what comes. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { shares } from "../src/flight/availability.ts";
import { chooseFor, exampleFile, importing, importNow, readImport, undoImport } from "../src/flight/import.ts";
import { type Field, readPrice, readSheet } from "../src/flight/imports/sheet.ts";
import { screen } from "../src/flight/screens.ts";
import { addDays } from "../src/flight/time.ts";
import { ACTOR, everything, NOW, setUp, storage } from "./helpers.ts";

const TODAY = "2027-01-10";
const file = (text: string) => new TextEncoder().encode(text);

async function reading(data: Uint8Array) {
	const { db, sqlite } = await setUp();
	await readImport(db, data, ACTOR, NOW);
	const look = async () => {
		const { waiting } = await importing(db, NOW);
		assert.ok(waiting?.sheet && waiting.plan.asks.sheet && waiting.choices.sheet);
		return { ...waiting, ask: waiting.plan.asks.sheet, sheet: waiting.sheet };
	};
	const { id } = await look();
	/** Send the form as the screen does: every field of it, and what is chosen over it. */
	const choose = async (over: Record<string, string>) => {
		const { choices } = await look();
		const columns = Object.fromEntries(Object.entries(choices.sheet?.columns ?? {}).map(([field, at]) => [`column:${field}`, String(at)]));
		await chooseFor(db, id, { ...columns, voice: "100", ...over });
	};
	return { db, sqlite, id, look, choose };
}

/** The rows a file has, as days of a placement: 20 bookings of two weeks. */
const TWENTY = Array.from({ length: 20 }, (_, at) => {
	const starts = addDays("2027-01-04", at * 14);
	return { sponsor: `Sponsor ${at % 6}`, starts, ends: addDays(starts, 13), price: 400 + at * 100 };
});

/** Whether a day of the only placement is sold, for every booking of a file. */
async function allSold(db: Awaited<ReturnType<typeof setUp>>["db"], placement: string) {
	const all = await everything(db);
	const its = all.placements.find((one) => one.name === placement);
	assert.ok(its);
	const orders = all.orders.filter((one) => /^Sponsor \d$/.test(all.sponsors.find((each) => each.id === one.sponsor_id)?.name ?? ""));
	assert.equal(orders.length, 20);
	assert.ok(orders.every((one) => one.status === "draft"));
	assert.deepEqual(
		orders.map((one) => [one.starts, one.ends]).sort(),
		TWENTY.map((one) => [one.starts, one.ends]),
	);
	// Availability shows every one of their days as promised, and nothing after the last.
	const span = { starts: TWENTY[0].starts, ends: addDays(TWENTY[19].ends, 7) };
	const days = shares(its.id, all, TODAY, span).filter((one) => one.ends >= "2027-02-01");
	assert.deepEqual(
		days.map((one) => [one.starts < "2027-02-01" ? "2027-02-01" : one.starts, one.ends, one.drafts]),
		[
			["2027-02-01", TWENTY[19].ends, 100],
			[addDays(TWENTY[19].ends, 1), span.ends, 0],
		],
	);
	return all;
}

const said = (left: { what: string; why: string }[]) => left.map((one) => `${one.what}: ${one.why}`).join("\n");

test("prices are read as people write them", () => {
	for (const [typed, read] of [
		["$1,200.00", "1200.00"],
		["1.200,50 €", "1200.50"],
		["1,200", "1200"],
		["1.250.000", "1250000"],
		["USD 750", "750"],
		["99,5", "99.5"],
		["on request", null],
		["100-200", null],
		["0.750", "0.750"],
		["0,750 KWD", "0.750"],
	] as const)
		assert.equal(readPrice(typed), read, typed);
	// Three decimals are usual in these, and a comma can be either sign.
	assert.equal(readPrice("2.500 KWD", "KWD"), "2.500");
	assert.equal(readPrice("2,500 KWD", "KWD"), null);
	assert.equal(readPrice("2,500.750 KWD", "KWD"), "2500.750");
	assert.equal(readPrice("1.250.000", "KWD"), "1250000");
	assert.equal(readPrice("2.500", "EUR"), "2500");
});

test("the example comes in without choosing anything", async () => {
	const { db } = await setUp();
	const { db: other, look, id } = await reading(file(await exampleFile(db, NOW)));
	const { plan, ask, choices, sheet } = await look();
	assert.equal(Object.keys(choices.sheet?.columns ?? {}).length, sheet.names.length);
	assert.deepEqual(ask, { order: "", year: "", days: false, places: [], without: false });
	assert.deepEqual([plan.rows.orders.length, plan.rows.flights.length, plan.left], [2, 2, []]);
	await importNow(other, id, ACTOR, NOW);
	const all = await everything(other);
	assert.deepEqual(
		all.orders
			.filter((one) => one.status === "draft")
			.sort((a, b) => a.id - b.id)
			.map((one) => [one.amount, one.payment, one.status]),
		[
			[45000, "paid", "draft"],
			[45000, "unpaid", "draft"],
		],
	);
});

test("the example with 20 bookings sells their days", async () => {
	const { db } = await setUp();
	const head = (await exampleFile(db, NOW)).split("\r\n")[0];
	const name = (await everything(db)).placements[0].name;
	const names = head.replace("\uFEFF", "").split(",");
	const cells = (one: (typeof TWENTY)[number]): Record<string, string> => ({
		Sponsor: one.sponsor,
		Placement: name,
		"First day": one.starts,
		"Last day": one.ends,
		Price: String(one.price),
	});
	const its = await reading(file([head, ...TWENTY.map((one) => names.map((each) => cells(one)[each] ?? "").join(","))].join("\r\n")));
	await importNow(its.db, its.id, ACTOR, NOW);
	await allSold(its.db, name);
});

test("a spreadsheet with a title, both days in one cell and a total", async () => {
	const { db: first } = await setUp();
	const name = (await everything(first)).placements[0].name;
	const words = (day: string, more: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...more }).format(new Date(day));
	const rows = TWENTY.map(
		(one) =>
			`${one.sponsor},ana@example.com,${name.toUpperCase()},"${words(one.starts, {})} – ${words(one.ends, { year: "numeric" })}","$${one.price.toLocaleString("en-US")}.00",x,Call first`,
	);
	const { db, look, id } = await reading(
		file(["Sponsorships,,,,,,", ",,,,,,", "Client,Email,Ad Slot,Run Dates,Fee (USD),Paid?,Notes", ...rows, `Total,,,,"$27,000.00",,`].join("\n")),
	);
	const { plan } = await look();
	assert.equal(plan.rows.orders.length, 20, said(plan.left));
	assert.match(said(plan.left), /Row 24, Total: It has no first day/);
	await importNow(db, id, ACTOR, NOW);
	const all = await allSold(db, name);
	const order = all.orders.find((one) => one.starts === "2027-01-04");
	assert.deepEqual([order?.amount, order?.currency, order?.payment], [40000, "USD", "paid"]);
	assert.equal(all.sponsors.find((one) => one.name === "Sponsor 1")?.contact, "ana@example.com");
});

test("a spreadsheet in other words, letters and dates is asked about once", async () => {
	const { db: first } = await setUp();
	const { name, id: spot } = (await everything(first)).placements[0];
	const day = (one: string) => one.split("-").reverse().join(".");
	const rows = TWENTY.map((one) => `${day(one.starts)};${day(one.ends)};${one.sponsor};Kopfzeile;${one.price},00 €;nein`);
	// As Excel saves it in Germany: with semicolons, in the Windows letters.
	const text = ["Von;Bis;Kunde;Fläche;Preis;Bezahlt", ...rows].join("\r\n");
	const { db, look, id, choose } = await reading(Uint8Array.from(text, (one) => (one === "€" ? 0x80 : one.charCodeAt(0))));
	assert.equal((await look()).sheet.names[3], "Fläche");
	const columns: Partial<Record<Field, number>> = { starts: 0, ends: 1, sponsor: 2, placement: 3, amount: 4, payment: 5 };
	const form = Object.fromEntries(Object.entries(columns).map(([field, at]) => [`column:${field}`, String(at)]));
	await choose(form);
	let now = await look();
	assert.match(now.ask.order, /^04\.01\.2027 to /);
	await assert.rejects(importNow(db, id, ACTOR, NOW), /how the days/);
	await choose({ ...form, order: "day" });
	now = await look();
	assert.deepEqual([now.ask.order, now.ask.places, now.plan.rows.orders.length], ["", ["Kopfzeile"], 0]);
	assert.match(said(now.plan.left), /Rows 2, 3, .*, 21: You have no placement “Kopfzeile”/);
	await choose({ ...form, order: "day", "place:kopfzeile": String(spot) });
	await importNow(db, id, ACTOR, NOW);
	const all = await allSold(db, name);
	const order = all.orders.find((one) => one.starts === "2027-01-04");
	assert.deepEqual([order?.amount, order?.currency, order?.payment], [40000, "EUR", "unpaid"]);
});

test("a spreadsheet without years, with weeks, and a placement that is made", async () => {
	const rows = TWENTY.map(
		(one) =>
			`${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "long" }).format(new Date(one.starts))}\t2\t${one.sponsor}\tFooter strip`,
	);
	const { db, look, id, choose, sqlite } = await reading(file(["Start\tWeeks\tCompany\tWhere", ...rows].join("\n")));
	assert.match((await look()).ask.year, /4 January/);
	await assert.rejects(choose({ year: "27" }), /four numbers/);
	const site = (await everything(db)).sites[0].id;
	await choose({ year: "2027", "place:footer strip": `new:${site}` });
	const { plan } = await look();
	assert.deepEqual([plan.rows.placements.length, plan.rows.orders.length], [1, 20], said(plan.left));
	const shown = JSON.stringify(
		screen({ view: "backup" }, await everything(db), { changes: [], days: [], images: [], imports: await importing(db, NOW) }, "https://ads.example", NOW),
	);
	for (const words of ["Import from a spreadsheet", "Which column is which", "you have no such placement", "Make this placement", "Import this"])
		assert.ok(shown.includes(words), words);
	await importNow(db, id, ACTOR, NOW);
	const all = await allSold(db, "Footer strip");
	// The ad has no words, and says so.
	assert.ok(all.creatives.some((one) => one.name === "Sponsor 0, no words yet" && one.title === ""));
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM letters").get() as { n: number }).n, 0);
	await undoImport(db, storage(), id, ACTOR, NOW);
	assert.ok(!(await everything(db)).placements.some((one) => one.name === "Footer strip"));
});

test("days in other shapes, and rows that don't come say why", async () => {
	const { db: first } = await setUp();
	const name = (await everything(first)).placements[0].name;
	const days: [string, string, string][] = [
		["January 2027", "", "2027-01-01 2027-01-31"],
		["Q2 2027", "", "2027-04-01 2027-06-30"],
		["2027-02", "3 months", "2027-02-01 2027-04-30"],
		["31 Jan 2027", "1 month", "2027-01-31 2027-02-28"],
		["Dec 28 - Jan 3, 2027", "", "2026-12-28 2027-01-03"],
		["5-Jan-27", "11-Jan-27", "2027-01-05 2027-01-11"],
		["Jan-27", "", "2027-01-01 2027-01-31"],
		["46392", "46398", "2027-01-05 2027-01-11"],
		["1/25/2027", "31.1.27", "2027-01-25 2027-01-31"],
		["Mon, March 1st 2027 00:00:00", "to be agreed", "“to be agreed” isn’t a day"],
		["2027-02-30", "", "isn’t a day there is"],
		["2027-02-10", "2027-02-01", "is before its first"],
		["2027-02-10", "ongoing", "It has no last day, so it keeps"],
	];
	const { look } = await reading(
		file(["Sponsor,Placement,Start,End", ...days.map(([from, to], at) => `S${at},${name},"${from}","${to}"`), `,${name},2027-01-01,2027-01-02`].join("\n")),
	);
	const { plan } = await look();
	for (const [at, [from, , wanted]] of days.entries()) {
		const order = plan.rows.orders.find((one) => plan.rows.sponsors.find((each) => each.id === one.sponsor_id)?.name === `S${at}`);
		if (/^\d/.test(wanted)) assert.equal(`${order?.starts} ${order?.ends}`, wanted, from);
		else assert.ok(said(plan.left).includes(`Row ${at + 2}, S${at}: `) && said(plan.left).includes(wanted), `${from}: ${said(plan.left)}`);
	}
	assert.match(said(plan.left), /Row 15: It has no sponsor/);
});

test("what is no table, and what can't be read, is refused", async () => {
	assert.equal(readSheet("Only one line"), null);
	assert.equal(readSheet("Sponsor,Start\n"), null);
	const { db } = await setUp();
	await assert.rejects(readImport(db, file("Hello"), ACTOR, NOW), /saved as CSV/);
	await assert.rejects(readImport(db, file("PK\u0003\u0004 xl/workbook.xml"), ACTOR, NOW), /Excel file/);
});
