/**
 * Invoices and credit notes: numbered documents about an order, on a page with
 * a private link of its own, to send, to print or to save as a PDF.
 *
 * One is written down once, in the words that are read, and never changes or
 * goes away, so the numbers of a site have no gaps. A credit note corrects it.
 * They are documents only: the books stay in accounting software, and nothing
 * here says what an order owes.
 *
 * An order's price is what its sponsor pays, so any tax is a part of it. The
 * operator types which part, and nothing here works out or advises on tax.
 */

import { failed } from "./failed.ts";
import { soldIn, orderLines } from "./agreements.ts";
import { fromTool, TWICE } from "./billing.ts";
import { newKey } from "./links.ts";
import { load } from "./load.ts";
import { INVOICED, partsOf, priceIn, toUnits } from "./orders.ts";
import { clean } from "./requests.ts";
import { ready } from "./schema.ts";
import { within } from "./scope.ts";
import { PAPER, type Site, type SiteRow, toSite } from "./sites.ts";
import { speak, speaking } from "./speaking.ts";
import { esc, page, say } from "./shell.ts";
import { type Actor, type Order, Outdated, Problem, sayOn, siteOf, type Values } from "./store.ts";
import { dayIn, isDay, span, written } from "./time.ts";
import { t } from "./words.ts";

export interface Invoice {
	id: number;
	site_id: number;
	order_id: number;
	sponsor_id: number;
	/** An invoice, or a credit note that takes from one. */
	kind: "invoice" | "note";
	/** The invoice a credit note corrects, or 0. */
	of_id: number;
	/** Its place among its site's documents, and how that is written, such as "BLOG-0012". */
	number: number;
	code: string;
	/** The key of its link, or null while that is off. */
	key: string | null;
	/** What it comes to, with the tax in it, in the currency's smallest unit. Above 0 for a credit note too. */
	amount: number;
	tax: number;
	currency: string;
	day: string;
	due: string;
	/** What it says, as JSON. */
	words: string;
	at: number;
}

/** What one says, as it was written. */
export interface Words {
	from: string;
	to: string;
	site: string;
	/** What is billed or credited, and what it is about, line by line. */
	about: string;
	lines: [string, string][];
	/** The name of the tax, or empty. */
	tax: string;
	reference: string;
	note: string;
	/** On an invoice: what was covered already when it was written, and what is left to pay, in the smallest unit. */
	covered: number;
	/** How to pay, or empty. */
	pay_to: string;
	/** On a credit note: the invoice it corrects, and that one's day. */
	of: string;
	of_day: string;
}

export const invoiceAddress = (server: string, key: string): string => `${server}/invoice/${key}`;

/** What an order's documents bill, less what credit notes took back. */
export const billedSoFar = (docs: Pick<Invoice, "kind" | "amount">[]): number =>
	docs.reduce((sum, one) => sum + (one.kind === "invoice" ? one.amount : -one.amount), 0);

/** What is left of an invoice after its credit notes. */
export function restOf(one: Invoice, docs: Invoice[]): { amount: number; tax: number } {
	const notes = docs.filter((each) => each.of_id === one.id);
	return { amount: one.amount - notes.reduce((sum, each) => sum + each.amount, 0), tax: one.tax - notes.reduce((sum, each) => sum + each.tax, 0) };
}

/** What can be billed of an order now: its next part, and all that is left. */
export interface Billable {
	part: { amount: number; due: string } | null;
	rest: { amount: number; due: string };
}

/** What wasn't billed yet. Earlier documents cover an order's parts from the first on, as its payments do. */
export function billable(order: Order, billed: number): Billable | null {
	const left = (order.amount ?? 0) - billed;
	if (order.kind !== "paid" || order.status === "cancelled" || order.archived || left <= 0) return null;
	let before = billed;
	const open = partsOf(order)
		.map(([due, amount]) => {
			const part = Math.max(0, amount - before);
			before = Math.max(0, before - amount);
			return { due, amount: part };
		})
		.filter((one) => one.amount > 0);
	return { part: open.length > 1 ? open[0] : null, rest: { amount: left, due: order.due } };
}

const text = (values: Values, name: string): string => (typeof values[name] === "string" ? clean(values[name], true) : "");

/** The tax in an amount, as it was typed. */
function taxIn(values: Values, amount: number, currency: string, most = amount): number {
	const typed = text(values, "tax");
	if (typed === "" || Number(typed) === 0) return 0;
	const tax = toUnits(typed, currency);
	if (!tax) throw new Problem("Write the tax as an amount, such as 20.00, or leave it empty.");
	if (tax >= amount || tax > most) throw new Problem(`The tax is a part of the amount, so it is less than ${priceIn(Math.min(amount, most), currency)}.`);
	return tax;
}

const short = (values: Values, name: keyof typeof PAPER, what: string): string => {
	const said = text(values, name);
	if (said.length > PAPER[name]) throw new Problem(`Keep ${what} to ${PAPER[name]} characters.`);
	return said;
};

/** How a site's numbers start. */
export const prefixOf = (site: Pick<Site, "key" | "invoice_prefix">): string => site.invoice_prefix || `${site.key.toUpperCase()}-`;

const FIELDS = "id, site_id, order_id, sponsor_id, kind, of_id, number, code, key, amount, tax, currency, day, due, words, at";

/** An order's documents, the oldest first. */
export async function invoicesOf(db: D1Database, order: number): Promise<Invoice[]> {
	await ready(db);
	return (await db.prepare(`SELECT ${FIELDS} FROM invoices WHERE order_id = ? ORDER BY id`).bind(order).all<Invoice>()).results;
}

/** The documents of some days, the newest first, without their links. */
export async function invoicesIn(
	db: D1Database,
	{ from, to, sponsor = 0 }: { from: string; to: string; sponsor?: number },
	sites?: number[],
	limit = 500,
): Promise<(Omit<Invoice, "key" | "words"> & { sponsor: string; order: string; of: string; tax_label: string })[]> {
	await ready(db);
	const { results } = await db
		.prepare(
			`SELECT i.id, i.site_id, i.order_id, i.sponsor_id, i.kind, i.of_id, i.number, i.code, i.amount, i.tax, i.currency, i.day, i.due, i.at,
			s.name AS sponsor, o.name AS "order", json_extract(i.words, '$.of') AS "of", json_extract(i.words, '$.tax') AS tax_label
			FROM invoices i JOIN sponsors s ON s.id = i.sponsor_id JOIN orders o ON o.id = i.order_id
			WHERE i.day BETWEEN ?1 AND ?2 AND (?3 = 0 OR i.sponsor_id = ?3) ${sites ? `AND i.order_id IN (${within("orders", sites)})` : ""} ORDER BY i.id DESC LIMIT ?4`,
		)
		.bind(from, to, sponsor, limit)
		.all<Omit<Invoice, "key" | "words"> & { sponsor: string; order: string; of: string; tax_label: string }>();
	return results;
}

/**
 * Write a document down with the next number of its site, in one statement, so
 * that two at once get two numbers that follow each other. Nothing is written
 * when the order was billed or changed meanwhile.
 */
async function issue(
	db: D1Database,
	site: Site,
	order: Order,
	doc: Pick<Invoice, "kind" | "of_id" | "amount" | "tax" | "currency" | "day" | "due">,
	words: Words,
	billed: number,
	actor: Actor,
	now: number,
): Promise<string> {
	const [prefix, key] = [prefixOf(site), newKey()];
	const next = "(SELECT MAX(COALESCE(MAX(number) + 1, 1), ?3) FROM invoices WHERE site_id = ?1)";
	const [made] = await db.batch([
		db
			.prepare(
				`WITH n AS (SELECT ${next} AS number)
				INSERT INTO invoices (site_id, order_id, sponsor_id, kind, of_id, number, code, key, amount, tax, currency, day, due, words, at)
				SELECT ?1, ?4, ?5, ?6, ?7, n.number, ?2 || printf('%04d', n.number), ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15 FROM n
				WHERE ${INVOICED("?4")} = ?16 AND NOT EXISTS (SELECT 1 FROM invoices WHERE code = ?2 || printf('%04d', n.number))
				AND EXISTS (SELECT 1 FROM orders WHERE id = ?4 AND amount IS ?17 AND currency = ?18 AND sponsor_id = ?5)`,
			)
			.bind(
				...[site.id, prefix, site.invoice_first, order.id, order.sponsor_id, doc.kind, doc.of_id, key, doc.amount, doc.tax, doc.currency, doc.day, doc.due],
				...[JSON.stringify(words), now, billed, order.amount, order.currency],
			),
		db
			.prepare(
				`INSERT INTO changes (at, actor, via, record, record_id, what)
				SELECT ?1, ?2, ?3, 'order', ?4, ?5 || code || ' written: ' || ?6 FROM invoices WHERE key = ?7`,
			)
			.bind(now, actor.name, actor.via, order.id, doc.kind === "invoice" ? "Invoice " : "Credit note ", priceIn(doc.amount, doc.currency), key),
	]);
	const done = await db.prepare("SELECT code FROM invoices WHERE key = ?").bind(key).first<{ code: string }>();
	if (made.meta.changes > 0 && done) return done.code;
	const taken = await db
		.prepare(`SELECT 1 FROM invoices WHERE site_id <> ?1 AND code = ?2 || printf('%04d', ${next})`)
		.bind(site.id, prefix, site.invoice_first)
		.first();
	if (taken) throw new Problem("Another of your sites has that number already. Give each site its own start for invoice numbers, on the site’s form.");
	throw new Outdated("This order was changed or billed since you opened it, so nothing was written. This is how it is now.");
}

/** Write an invoice for an order: for its next part, or for all that wasn't billed yet. Returns its number. */
export async function writeInvoice(db: D1Database, id: number, values: Values, actor: Actor, now: number): Promise<string> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	const site = order && siteOf(order, all);
	const sponsor = all.sponsors.find((one) => one.id === order?.sponsor_id);
	if (!order || !sponsor) throw new Problem("That order is gone.");
	if (!site || Object.values(soldIn(order, all)).every((some) => some.length === 0))
		throw new Problem("Add a flight or a mention first, so that there is something to bill.");
	if (site.business === "") throw new Problem(`Write your business on ${site.name}’s form first, under Invoices. An invoice has to say who it is from.`);
	const docs = await invoicesOf(db, id);
	const open = billable(order, billedSoFar(docs));
	if (!open) throw new Problem(order.kind === "paid" ? "There is nothing left to bill on this order." : "Only a paid order has invoices.");
	// A tool that sends the same call again would bill the next part too.
	const newest = docs.filter((one) => one.kind === "invoice").toSorted((a, b) => b.id - a.id)[0];
	if (fromTool(actor) && newest && newest.at > now - TWICE && (text(values, "due") === "" || text(values, "due") === newest.due))
		throw new Problem(
			`Invoice ${newest.code} was written for this order a moment ago, so no other one was. To bill more now, say on which day that is due, or wait ten minutes.`,
		);
	const { amount, due: agreed } = (values.what !== "rest" && open.part) || open.rest;
	const day = dayIn(now, site.time_zone);
	const due = text(values, "due") || agreed || day;
	if (!isDay(due)) throw new Problem("The day it is due isn’t a date.");
	const tax = taxIn(values, amount, order.currency);
	const billed = billedSoFar(docs);
	const paid = order.payment === "paid" ? amount : Math.min(amount, Math.max(0, order.received + order.credited - billed));
	const words = await speaking(
		site,
		(): Words => ({
			from: site.business,
			to: sponsor.billing || sponsor.name,
			site: sayOn(order, all),
			about: t`Advertising on ${sayOn(order, all)}, ${span(order.starts, order.ends)}${amount < (order.amount ?? 0) ? t`: ${priceIn(amount, order.currency)} of ${priceIn(order.amount ?? 0, order.currency)}` : ""}`,
			// All of them on every invoice, with the tax in their prices: payments aren't tied to a line.
			lines: orderLines(order, all, { taxed: tax > 0 ? t` with tax` : "" }).filter(([name]) => ![t`Dates`, t`Payment`, t`Renewing`].includes(name)),
			tax: tax > 0 ? short(values, "tax_label", "the name of the tax") || site.tax_label || t`Tax` : "",
			reference: order.reference,
			note: short(values, "note", "the note"),
			covered: paid,
			pay_to: paid < amount ? site.pay_to : "",
			...{ of: "", of_day: "" },
		}),
	);
	return issue(db, site, order, { kind: "invoice", of_id: 0, amount, tax, currency: order.currency, day, due }, words, billed, actor, now);
}

/** Correct an invoice with a credit note, for all that is left of it or for a part. Returns its number. */
export async function writeNote(db: D1Database, id: number, invoice: number, values: Values, actor: Actor, now: number): Promise<string> {
	const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
	const order = all.orders.find((one) => one.id === id);
	if (!order) throw new Problem("That order is gone.");
	const docs = await invoicesOf(db, id);
	const one = docs.find((each) => each.id === invoice && each.kind === "invoice");
	const site = all.sites.find((each) => each.id === one?.site_id);
	if (!one || !site) throw new Problem("That invoice isn’t one of this order.");
	const rest = restOf(one, docs);
	if (rest.amount <= 0) throw new Problem("Nothing is left of that invoice to correct.");
	const amount = toUnits(text(values, "amount"), one.currency);
	if (!amount) throw new Problem("Write the amount as a number, such as 50.00.");
	if (amount > rest.amount) throw new Problem(`Only ${priceIn(rest.amount, one.currency)} of that invoice is left.`);
	const tax = amount === rest.amount ? rest.tax : taxIn(values, amount, one.currency, rest.tax);
	if (rest.amount - amount < rest.tax - tax) throw new Problem("That would leave more tax than the invoice still comes to. Take back more of the tax.");
	const note = short(values, "note", "the reason");
	if (note === "") throw new Problem("Say what it corrects. The sponsor reads this.");
	const same = docs.find(
		(each) =>
			each.kind === "note" && each.of_id === one.id && each.amount === amount && each.at > now - TWICE && (JSON.parse(each.words) as Words).note === note,
	);
	if (fromTool(actor) && same)
		throw new Problem(
			`Credit note ${same.code} says the same and was written a moment ago, so it wasn’t written again. If this is another one, say so in its note.`,
		);
	const old = JSON.parse(one.words) as Words;
	const words = await speaking(
		site,
		(): Words => ({
			...{ from: site.business || old.from, to: old.to, site: old.site, about: t`Correction of invoice ${one.code}`, lines: [], tax: tax > 0 ? old.tax : "" },
			...{ reference: old.reference, note, covered: 0, pay_to: "", of: one.code, of_day: one.day },
		}),
	);
	const doc = { kind: "note" as const, of_id: one.id, amount, tax, currency: one.currency, day: dayIn(now, site.time_zone), due: "" };
	return issue(db, site, order, doc, words, billedSoFar(docs), actor, now);
}

/** Turn a document's link off, or give it a new one. What it says stays. */
export async function setInvoice(db: D1Database, order: number, id: number, on: boolean, actor: Actor, now: number): Promise<void> {
	await ready(db);
	const [done] = await db.batch([
		db.prepare("UPDATE invoices SET key = ? WHERE id = ? AND order_id = ?").bind(on ? newKey() : null, id, order),
		db
			.prepare(
				"INSERT INTO changes (at, actor, via, record, record_id, what) SELECT ?1, ?2, ?3, 'order', ?4, 'Link of ' || code || ?5 FROM invoices WHERE id = ?6 AND order_id = ?4",
			)
			.bind(now, actor.name, actor.via, order, on ? " replaced" : " turned off", id),
		// An email that waits has the old link in it. With a new one, it is written again.
		db.prepare("DELETE FROM letters WHERE key = ? AND order_id = ? AND status IN ('draft', 'waiting')").bind(`invoice:${id}`, order),
	]);
	if (done.meta.changes === 0) throw new Problem("That document isn’t one of this order.");
}

const STYLE = `
.parties { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 1.5rem; margin-block: 1.5rem; }
.parties h2 { margin: 0 0 .25rem; font-size: .875rem; }
.parties p { margin: 0; overflow-wrap: anywhere; }
.sums { width: 100%; border-collapse: collapse; margin-block: 1.5rem; }
.sums td, .sums th { padding: .6rem 0; border-top: 1px solid var(--line); text-align: start; vertical-align: top; font-weight: inherit; }
.sums td { text-align: end; white-space: nowrap; padding-inline-start: 1rem; font-variant-numeric: tabular-nums; }
.sums .total { font-weight: 600; }
.sums .hint { margin: .25rem 0 0; }
`;

const lined = (said: string): string => esc(said).replaceAll("\n", "<br>");

/** The sums of a document, under the line that says what it bills without its tax. */
export function sumsOf(one: Pick<Invoice, "kind" | "amount" | "tax" | "currency">, words: Words): [string, string][] {
	const said = (units: number) => priceIn(units, one.currency);
	return [
		...(one.tax > 0 ? ([[words.tax, said(one.tax)]] as [string, string][]) : []),
		[one.kind === "invoice" ? t`Total` : t`Total credited`, said(one.amount)],
		...(words.covered > 0
			? ([
					[t`Paid or covered by credit before`, said(-words.covered)],
					[t`To pay`, said(one.amount - words.covered)],
				] as [string, string][])
			: []),
	];
}

/** The page of one, exactly as it was written. */
export async function invoicePage(request: Request, db: D1Database, key: string, tooMany: () => Promise<boolean>): Promise<Response> {
	try {
		if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET" } });
		if (await tooMany()) return say(429, t`Too many requests`, t`Wait a minute, then try again.`);
		await ready(db);
		const one = await db.prepare(`SELECT ${FIELDS} FROM invoices WHERE key = ?`).bind(key).first<Invoice>();
		const row = one && (await db.prepare("SELECT * FROM sites WHERE id = ?").bind(one.site_id).first<SiteRow>());
		if (!one || !row) return say(404, t`There is nothing here`, t`Check that you have the whole link. It may have been turned off.`);
		const site = toSite(row);
		await speak(site);
		const it = JSON.parse(one.words) as Words;
		const what = one.kind === "invoice" ? t`Invoice` : t`Credit note`;
		const sums = sumsOf(one, it);
		return page(
			200,
			`${what} ${one.code}`,
			`<header><p class="hint">${esc(it.site)}</p><h1>${what} ${esc(one.code)}</h1></header>
			<dl><dt>${t`Date`}</dt><dd>${esc(written(one.day))}</dd>${one.due && it.covered < one.amount ? `<dt>${t`Due`}</dt><dd>${esc(written(one.due))}</dd>` : ""}${it.of ? `<dt>${t`Corrects`}</dt><dd>${t`Invoice ${esc(it.of)} of ${esc(written(it.of_day))}`}</dd>` : ""}${it.reference ? `<dt>${t`Reference`}</dt><dd>${esc(it.reference)}</dd>` : ""}</dl>
			<div class="parties"><div><h2>${t`From`}</h2><p>${lined(it.from)}</p></div><div><h2>${t`To`}</h2><p>${lined(it.to)}</p></div></div>
			<table class="sums"><tbody><tr><th scope="row">${esc(it.about)}${it.lines.map(([name, said]) => `<p class="hint">${esc(name)}: ${esc(said.replaceAll("\n", ", "))}</p>`).join("")}</th><td>${esc(priceIn(one.amount - one.tax, one.currency))}</td></tr>
			${sums.map(([name, said], at) => `<tr${at === sums.length - 1 || at === (one.tax > 0 ? 1 : 0) ? ' class="total"' : ""}><th scope="row">${esc(name)}</th><td>${esc(said)}</td></tr>`).join("")}</tbody></table>
			${it.note ? `<p>${lined(it.note)}</p>` : ""}
			${it.pay_to ? `<h2>${t`How to pay`}</h2><p>${lined(it.pay_to)}</p>` : ""}
			<p class="hint shown">${t`To keep this, print the page, or save it as a PDF from your browser’s print screen.`}</p>`,
			site,
			{ style: STYLE },
		);
	} catch (error) {
		failed(error);
		return say(503, t`Something went wrong`, t`Try again in a few minutes.`);
	}
}
