/**
 * Files for the operator's accounting program: each closed month as a journal
 * that adds up to what the Finances screen says, and its invoices. Flight keeps
 * no books. The names of the accounts are the operator's own, typed once.
 *
 * What a sponsor pays before their ad ran is owed to them until it has. So
 * money goes to an account with the sponsors' balances first, and from there
 * to the income of the month that earned it.
 */

import { earnedLines, openMonth } from "./earned.ts";
import { COUNTS, fromUnits } from "./orders.ts";
import { cell } from "./report.ts";
import { ready } from "./schema.ts";
import { FOR_SITE } from "./scope.ts";
import type { Site } from "./sites.ts";
import { Problem, type Values } from "./store.ts";
import { addDays, inMonth } from "./time.ts";

export type Program = "quickbooks" | "xero";
export const PROGRAMS: Record<Program, string> = { quickbooks: "QuickBooks Online", xero: "Xero" };

/** How days are written for QuickBooks, which asks for it as a file is imported. */
export const DATES: Record<string, string> = { mdy: "Month first, 12/31/2026", dmy: "Day first, 31/12/2026", ymd: "Year first, 2026-12-31" };

/** What is named once. All of it is the operator's own, as it is in their program. */
export const NAMES = {
	received: "Money received",
	balances: "Sponsor balances",
	income: "Advertising income",
	credits: "Credits given",
} as const;
type Account = keyof typeof NAMES;

export interface Books extends Record<Account, string> {
	program: Program;
	/** Whether payments are in the journal, or kept in the program on invoices that are imported. */
	payments: "journal" | "invoices";
	/** Xero's tax rate for lines without tax, and for invoices with some. */
	tax: string;
	taxed: string;
	/** QuickBooks's product or service on an invoice. */
	item: string;
	dates: string;
}

const LONGEST = 100;

export async function booksOf(db: D1Database): Promise<Books | null> {
	await ready(db);
	const kept = await db.prepare("SELECT names FROM books WHERE id = 1").first<{ names: string }>();
	return kept ? (JSON.parse(kept.names) as Books) : null;
}

/** Keep what the operator's program calls each account. */
export async function saveBooks(db: D1Database, values: Values): Promise<void> {
	await ready(db);
	const text = (name: string) => {
		const typed = String(values[name] ?? "").trim();
		if (typed.length > LONGEST || /[\r\n]/.test(typed)) throw new Problem(`Write each name on one line, in up to ${LONGEST} characters.`);
		return typed;
	};
	const program = text("program") as Program;
	if (!Object.hasOwn(PROGRAMS, program)) throw new Problem("Choose your accounting program.");
	const payments = text("payments") === "invoices" ? "invoices" : "journal";
	const books: Books = {
		...{ program, payments, received: text("received"), balances: text("balances"), income: text("income"), credits: text("credits") },
		...{ tax: text("tax"), taxed: text("taxed"), item: text("item"), dates: Object.hasOwn(DATES, text("dates")) ? text("dates") : "mdy" },
	};
	for (const [key, name] of Object.entries(NAMES) as [Account, string][])
		if (books[key] === "" && !(key === "received" && payments === "invoices")) throw new Problem(`Write the account for “${name}”.`);
	if (program === "xero" && books.tax === "") throw new Problem("Write the tax rate for lines without tax, as Xero names it.");
	if (program === "quickbooks" && payments === "invoices" && books.item === "") throw new Problem("Write the product or service for your invoices.");
	await db.prepare("INSERT INTO books (id, names) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET names = excluded.names").bind(JSON.stringify(books)).run();
}

/** One line of a journal. What is above 0 is a debit, and below it a credit. */
export interface Entry {
	account: Account;
	/** What it is, such as "Payments", and whose. */
	what: string;
	sponsor: string;
	order: number;
	amount: number;
}

const lastDay = (month: string): string => addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1);

/**
 * A month in one currency, order by order. It always adds up to 0. With a site,
 * it is of the orders on that one: an order that was deleted is on none, so
 * only the journal of all of them has it.
 */
export async function journalOf(db: D1Database, month: string, currency: string, withPayments: boolean, now: number, site = 0): Promise<Entry[]> {
	const every = (await earnedLines(db, month, month, now)).filter((one) => one.currency === currency);
	const days = [`${month}-01`, lastDay(month), currency, site];
	const here = `(?4 = 0 OR ${FOR_SITE("id")} = ?4)`;
	const [money, credit, owners] = await db.batch([
		db
			.prepare(
				`SELECT p.order_id AS "order", s.name AS sponsor, SUM(MAX(p.amount, 0)) AS came, SUM(MIN(p.amount, 0)) AS back, NOT ${COUNTS("p")} AS apart FROM payments p JOIN orders o ON o.id = p.order_id JOIN sponsors s ON s.id = o.sponsor_id
				WHERE p.day BETWEEN ?1 AND ?2 AND o.currency = ?3 AND ${here} GROUP BY 1, apart ORDER BY 1, apart`,
			)
			.bind(...days),
		db
			.prepare(
				`SELECT c.order_id AS "order", s.name AS sponsor, -SUM(c.amount) AS amount FROM credits c JOIN orders o ON o.id = c.order_id JOIN sponsors s ON s.id = o.sponsor_id
				WHERE c.kind IN ('used', 'back') AND c.day BETWEEN ?1 AND ?2 AND c.currency = ?3 AND ${here} GROUP BY 1 ORDER BY 1`,
			)
			.bind(...days),
		db
			.prepare(
				`SELECT o.id, s.name FROM orders o JOIN sponsors s ON s.id = o.sponsor_id WHERE o.id IN (SELECT value FROM json_each(?1)) AND (?2 = 0 OR ${FOR_SITE("id")} = ?2)`,
			)
			.bind(JSON.stringify([...new Set(every.map((one) => one.order_id))]), site),
	]);
	const whose = new Map((owners.results as { id: number; name: string }[]).map((one) => [one.id, one.name]));
	const lines = site === 0 ? every : every.filter((one) => whose.has(one.order_id));
	const both = (debit: Account, against: Account, amount: number, about: Omit<Entry, "account" | "amount">): Entry[] =>
		amount === 0
			? []
			: [
					{ account: debit, amount, ...about },
					{ account: against, amount: -amount, ...about },
				];
	return [
		...(withPayments
			? (money.results as { order: number; sponsor: string; came: number; back: number; apart: number }[]).flatMap(({ came, back, apart, ...its }) => [
					...both("received", "balances", came, { what: apart ? "Payments for changes that aren’t made" : "Payments", ...its }),
					...both("received", "balances", back, { what: apart ? "Given back for changes that aren’t made" : "Given back", ...its }),
				])
			: []),
		...(credit.results as { order: number; sponsor: string; amount: number }[]).flatMap(({ amount, ...its }) =>
			both("credits", "balances", amount, { what: "Credit used", ...its }),
		),
		...lines.flatMap((one) =>
			both("balances", "income", one.amount, {
				what: one.of === one.month ? "Earned" : `Correction for ${inMonth(one.of)}`,
				sponsor: whose.get(one.order_id) ?? "",
				order: one.order_id,
			}),
		),
	];
}

/** How many lines a program takes in one journal. */
const MOST: Record<Program, number> = { quickbooks: 1000, xero: 300 };

/** The same journal in as few lines as a program takes: order by order, or else by sponsor, or else in sums. Pure. */
export function fitted(entries: Entry[], most: number): { account: Account; about: string; amount: number }[] {
	const ways: ((one: Entry) => string)[] = [
		(one) => `${one.what}: ${one.sponsor || "a deleted order"}, order #${one.order}`,
		(one) => `${one.what}: ${one.sponsor || "deleted orders"}`,
		(one) => (one.what.startsWith("Correction") ? "Corrections" : one.what),
	];
	let lines: { account: Account; about: string; amount: number }[] = [];
	for (const about of ways) {
		const sums = new Map<string, { account: Account; about: string; amount: number }>();
		for (const one of entries) {
			const key = JSON.stringify([one.account, about(one)]);
			const line = sums.get(key) ?? { account: one.account, about: about(one), amount: 0 };
			line.amount += one.amount;
			sums.set(key, line);
		}
		lines = [...sums.values()].filter((one) => one.amount !== 0);
		if (lines.length <= most) break;
	}
	return lines;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A day as the program reads it. */
export function dated(day: string, { program, dates }: Pick<Books, "program" | "dates">): string {
	const [year, month, date] = day.split("-");
	if (program === "xero") return `${Number(date)} ${MONTHS[Number(month) - 1]} ${year}`;
	return dates === "dmy" ? `${date}/${month}/${year}` : dates === "ymd" ? day : `${month}/${date}/${year}`;
}

/** Words are cells of their own. An amount is ours, so one below 0 stays a number. */
const file = (lines: (string | { units: number })[][], currency: string): string =>
	`${lines.map((line) => line.map((one) => (typeof one === "string" ? cell(one) : fromUnits(one.units, currency))).join(",")).join("\r\n")}\r\n`;

const XERO_TRACKING = ["TrackingName1", "TrackingOption1", "TrackingName2", "TrackingOption2"];
const blank = (many: number): string[] => Array.from({ length: many }, () => "");

/** A journal in the columns its program reads. Pure. */
export function journalFile(entries: Entry[], books: Books, month: string, currency: string, site?: Pick<Site, "name" | "key">): string {
	const lines = fitted(entries, MOST[books.program]);
	const day = dated(lastDay(month), books);
	const name = `Advertising ${inMonth(month)}, ${currency}${site ? `, ${site.name}` : ""}`;
	if (books.program === "xero")
		return file(
			[
				["*Narration", "*Date", "Description", "*AccountCode", "*TaxRate", "*Amount", ...XERO_TRACKING],
				...lines.map((one, at) => [
					...(at === 0 ? [name, day] : ["", ""]),
					...[one.about, books[one.account], books.tax, { units: one.amount }, ...blank(XERO_TRACKING.length)],
				]),
			],
			currency,
		);
	return file(
		[
			["Journal No.", "Journal Date", "Account Name", "Description", "Debits", "Credits"],
			...lines.map((one) => [
				...[`ADS-${month}-${currency}${site ? `-${site.key}` : ""}`, day, books[one.account], one.about],
				...(one.amount > 0 ? [{ units: one.amount }, ""] : ["", { units: -one.amount }]),
			]),
		],
		currency,
	);
}

interface Billed {
	code: string;
	kind: string;
	day: string;
	due: string;
	amount: number;
	tax: number;
	sponsor: string;
	about: string;
	reference: string;
}

/** A month's invoices and credit notes in one currency, in the order of their numbers. */
export const documentsOf = async (db: D1Database, month: string, currency: string, site = 0): Promise<Billed[]> =>
	(
		await db
			.prepare(
				`SELECT i.code, i.kind, i.day, i.due, i.amount, i.tax, s.name AS sponsor, json_extract(i.words, '$.about') AS about, COALESCE(json_extract(i.words, '$.reference'), '') AS reference
				FROM invoices i JOIN sponsors s ON s.id = i.sponsor_id WHERE i.day BETWEEN ?1 AND ?2 AND i.currency = ?3 AND (?4 = 0 OR i.site_id = ?4) ORDER BY i.site_id, i.number`,
			)
			.bind(`${month}-01`, lastDay(month), currency, site)
			.all<Billed>()
	).results;

/** Invoices in the columns their program reads. Credit notes aren't in it: neither program takes them from this file. Pure. */
export function invoiceFile(all: Billed[], books: Books, currency: string): string {
	const docs = all.filter((one) => one.kind === "invoice");
	const due = (one: Billed) => dated(one.due || one.day, books);
	if (books.program === "xero")
		return file(
			[
				[
					...["*ContactName", "EmailAddress", "POAddressLine1", "POAddressLine2", "POAddressLine3", "POAddressLine4", "POCity", "PORegion", "POPostalCode"],
					...["POCountry", "*InvoiceNumber", "Reference", "*InvoiceDate", "*DueDate", "InventoryItemCode", "*Description", "*Quantity", "*UnitAmount"],
					...["Discount", "*AccountCode", "*TaxType", ...XERO_TRACKING, "Currency", "BrandingTheme"],
				],
				...docs.map((one) => [
					...[one.sponsor, ...blank(9), one.code, one.reference, dated(one.day, books), due(one), "", one.about, "1", { units: one.amount }],
					...["", books.balances, one.tax > 0 ? books.taxed || books.tax : books.tax, ...blank(XERO_TRACKING.length), currency, ""],
				]),
			],
			currency,
		);
	return file(
		[
			[
				"Invoice No",
				"Customer",
				"Invoice Date",
				"Due Date",
				"Item(Product/Service)",
				"Item Description",
				"Item Quantity",
				"Item Rate",
				"Item Amount",
				"Currency",
			],
			...docs.map((one) => [
				...[one.code, one.sponsor, dated(one.day, books), due(one), books.item, one.about, "1", { units: one.amount }, { units: one.amount }, currency],
			]),
		],
		currency,
	);
}

/** One of the files, or why there is none. */
export async function booksFile(db: D1Database, asked: URLSearchParams, now: number): Promise<{ name: string; text: string } | string> {
	const [month, currency, kind] = ["month", "currency", "file"].map((name) => asked.get(name) ?? "");
	const books = await booksOf(db);
	if (!books) return "Name your accounts first, on the Finances screen.";
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !/^[A-Z]{3}$/.test(currency)) return "Choose a month on the Finances screen.";
	if (month >= openMonth(now)) return `${inMonth(month)} isn’t over yet. Its files are there once it is.`;
	const key = asked.get("site") ?? "";
	const site = key ? await db.prepare("SELECT id, name, key FROM sites WHERE key = ?").bind(key).first<Pick<Site, "id" | "name" | "key">>() : undefined;
	if (site === null) return "There is no such website any more.";
	const name = `${books.program}-${kind}-${month}-${currency.toLowerCase()}${site ? `-${site.key}` : ""}.csv`;
	if (kind === "invoices" && books.payments === "invoices")
		return { name, text: invoiceFile(await documentsOf(db, month, currency, site?.id), books, currency) };
	if (kind !== "journal") return "There is no such file.";
	return { name, text: journalFile(await journalOf(db, month, currency, books.payments === "journal", now, site?.id), books, month, currency, site) };
}

/** What a month's documents are, for the screen: how many there are, and what a file can't say. */
export interface Papers {
	month: string;
	currency: string;
	invoices: number;
	notes: number;
	taxed: number;
}

/** What the Finances screen shows about it. */
export interface Bookish {
	books: Books | null;
	papers: Papers[];
}

export async function bookish(db: D1Database, now: number): Promise<Bookish> {
	const books = await booksOf(db);
	if (books?.payments !== "invoices") return { books, papers: [] };
	const { results } = await db
		.prepare(
			`SELECT substr(day, 1, 7) AS month, currency, SUM(kind = 'invoice') AS invoices, SUM(kind = 'note') AS notes, SUM(kind = 'invoice' AND tax > 0) AS taxed
			FROM invoices WHERE day >= ? AND day < ? GROUP BY 1, 2 ORDER BY 1 DESC, 2`,
		)
		.bind(`${Number(openMonth(now).slice(0, 4)) - 1}${openMonth(now).slice(4)}-01`, `${openMonth(now)}-01`)
		.all<Papers>();
	return { books, papers: results };
}
