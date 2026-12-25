/** Late payments: followed up on the days the operator chose, each once, until they are paid. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { recordPayment } from "../src/flight/billing.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond, sendLetters, tellLate } from "../src/flight/letters.ts";
import type { Values } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

const at = (day: string) => Date.parse(`${day}T18:00:00Z`) / 1000;

async function late(how: Values = {}, more: Values = {}) {
	const its = await setUp();
	const { db, sqlite, order, site, sponsor } = its;
	await rememberServer(db, "https://ads.example");
	await add(db, "sponsors", { contact: "Ann <ann@shop.example>" }, sponsor);
	await add(db, "sites", { letters: "auto", reply_to: "me@example.com", ...how }, site);
	await correspond(db, NOW);
	await add(db, "orders", { due: "2027-01-15", ...more }, order);
	const mails: { subject: string; text: string }[] = [];
	const mailer = { isAvailable: () => true, send: async (mail: { subject: string; text: string }) => void mails.push(mail) };
	/** Every hour of a day's trigger, twice, and what is sent after it. */
	const day = async (one: string) => {
		for (const now of [at(one), at(one) + 3600]) {
			await correspond(db, now);
			await tellLate(db, now);
			await sendLetters(db, mailer as never, now + 1900);
		}
		return mails.splice(0).map((mail) => mail.subject);
	};
	const told = () => sqlite.prepare("SELECT subject FROM alerts WHERE subject LIKE '%still owes%'").all().length;
	return { ...its, day, told, mailer, mails };
}

test("without steps a late payment gets one email, as before", async () => {
	const { day, told } = await late();
	assert.equal((await day("2027-01-16")).length, 1);
	for (const one of ["2027-01-17", "2027-01-23", "2027-02-20"]) assert.deepEqual(await day(one), []);
	assert.equal(told(), 0);
});

test("each step comes once, and stops once it is paid", async () => {
	const { db, order, day, told } = await late({ chase: "14, 3,7", chase_tell: "10" });
	const got: string[] = [];
	for (let one = 16; one <= 27; one++) if ((await day(`2027-01-${one}`)).length > 0) got.push(String(one));
	assert.deepEqual(got, ["18", "22"]);
	assert.equal(told(), 1);
	await recordPayment(db, order, { amount: "1250.50", day: "2027-01-28" }, ACTOR, at("2027-01-28"));
	for (const one of ["2027-01-29", "2027-01-30"]) assert.deepEqual(await day(one), []);
	assert.equal(told(), 1);
});

test("one that waits to go is dropped when the money comes first", async () => {
	const { db, sqlite, order, mailer, mails } = await late();
	const now = at("2027-01-16");
	await correspond(db, now);
	await recordPayment(db, order, { amount: "1250.50", day: "2027-01-16" }, ACTOR, now + 600);
	await sendLetters(db, mailer as never, now + 1900);
	assert.deepEqual(mails, []);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM letters WHERE kind = 'late'").get()?.n, 0);
});

test("nobody is asked for money that is on its way", async () => {
	for (const status of ["sent", "open"]) {
		const { sqlite, order, day, told } = await late({ chase_tell: "1" });
		const ends = at("2027-01-16") + 3600;
		sqlite
			.prepare("INSERT INTO checkouts (ref, order_id, session, amount, currency, live, status, at, ends) VALUES ('a', ?, 'cs_1', 5, 'USD', 1, ?, ?, ?)")
			.run(order, status, ends - 7200, ends);
		assert.deepEqual(await day("2027-01-16"), []);
		assert.equal(told(), 0);
		sqlite.exec("UPDATE checkouts SET status = 'failed'");
		assert.equal((await day("2027-01-17")).length, 1);
		assert.equal(told(), 1);
	}
});

test("each part is followed up on its own", async () => {
	const { day } = await late({ chase: "1,5" }, { amount: "100", parts: "2027-01-15 40\n2027-01-18 60" });
	const got: Record<string, string[]> = {};
	for (let one = 16; one <= 24; one++) {
		const mails = await day(`2027-01-${one}`);
		if (mails.length > 0) got[one] = mails.map((mail) => /January \d+/.exec(mail)?.[0] ?? "");
	}
	// The second part is due within a week, so it had its first email too.
	assert.deepEqual(got, { 16: ["January 15", "January 18"], 19: ["January 18"], 20: ["January 15"], 23: ["January 18"] });
});
