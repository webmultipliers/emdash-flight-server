/** Emails to sponsors: when each is written, who sends it, and what happens when it can't be sent. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { type Mailer, sendAlerts } from "../src/flight/alerts.ts";
import { say } from "../src/flight/approvals.ts";
import { recordPayment } from "../src/flight/billing.ts";
import { rememberServer } from "../src/flight/address.ts";
import { correspond, letterDue, reportDays, sendLetter, sendLetters, skipLetter } from "../src/flight/letters.ts";
import { setLink } from "../src/flight/links.ts";
import { readEvent, takeReturned } from "../src/flight/returned.ts";
import { ask, bookRequest, declineRequest, deleteRequest } from "../src/flight/requests.ts";
import { type Kind, type Letter, MOST_PEOPLE, recipients } from "../src/flight/sending.ts";
import { stopPage } from "../src/flight/sponsor.ts";
import { weWrote } from "../src/flight/talk.ts";
import { csv, report } from "../src/flight/report.ts";
import { contactsOf, forget, lately, type Order, sayLately, type Values } from "../src/flight/store.ts";
import { everything, ACTOR, add, d1, NOW, setUp, emailOf } from "./helpers.ts";

const SERVER = "https://ads.example";
const DAY = 86400;

/** @param how What the site chose, or null to leave it as it was made. */
async function office(how: string | null = "check") {
	const records = await setUp();
	const { db, sqlite, site, sponsor, order } = records;
	await rememberServer(db, SERVER);
	await add(db, "sponsors", { contact: "Front desk\nmai@northwind.example Mai" }, sponsor);
	const sent: Parameters<Mailer["send"]>[0][] = [];
	let error: unknown;
	const mailer: Mailer = {
		isAvailable: () => true,
		send: async (message) => {
			if (error) throw error;
			sent.push(message);
		},
	};
	const change = async (values: Values, now = NOW) => {
		await add(db, "orders", values, order);
		await correspond(db, now);
	};
	const list = () => sqlite.prepare("SELECT * FROM letters WHERE status <> 'skipped' ORDER BY id").all() as unknown as Letter[];
	if (how !== null) {
		// Nothing shows yet, and what there is when it is turned on stays without an email.
		await add(db, "orders", { status: "draft" }, order);
		await add(db, "sites", { letters: how, reply_to: "desk@shop.example" }, site);
		await correspond(db, NOW);
		assert.deepEqual(list(), []);
	}
	const request = async (sponsored = "Contoso") => {
		if ((await everything(db)).packages.length === 0) await add(db, "packages", { name: "Top for a week", placements: [String(records.placement)], days: 7 });
		const { sites, packages } = await everything(db);
		const ad = { desc: "Hello there", ctatext: "Go", url: "https://contoso.example/" };
		const answers = { package: "1", page: "", agree: "", starts: "2027-01-12", sponsored, website: "", email: "kim@contoso.example", note: "", ...ad };
		await ask(db, sites[0], packages[0], answers, "", "one", SERVER, NOW);
		return (sqlite.prepare("SELECT MAX(id) AS id FROM sponsor_requests").get() as { id: number }).id;
	};
	return {
		...records,
		sent,
		mailer,
		change,
		list,
		request,
		send: (now = NOW) => sendLetters(db, mailer, now),
		fail: (why: unknown) => (error = why),
	};
}

test("nothing is written until a site asks for it, and then only about what is new", async () => {
	const { db, list, change, site } = await office(null);
	await change({ due: "2027-01-12" });
	assert.deepEqual(list(), []);
	await add(db, "sites", { letters: "auto", reply_to: "desk@shop.example" }, site);
	await correspond(db, NOW);
	await correspond(db, NOW + DAY);
	assert.deepEqual(list(), [], "it was live and due before that");
	await add(db, "orders", { due: "2027-01-14" }, 1);
	await correspond(db, NOW + DAY);
	assert.deepEqual(
		list().map((one) => one.kind),
		["pay"],
	);
});

test("an answered request is one email, for the operator to read, change and send", async () => {
	const { db, list, request, send, sent } = await office();
	const [yes, no] = [await request(), await request("Fabrikam")];
	await bookRequest(db, yes, null, "See you soon.", ACTOR, NOW, "2027-01-20");
	await declineRequest(db, no, "Not a fit.", ACTOR, NOW);
	await correspond(db, NOW);
	await correspond(db, NOW + 3600);
	const [first, second, ...more] = list().sort((a, b) => a.kind.localeCompare(b.kind));
	assert.equal(more.length, 0, "their own words need no approval");
	assert.deepEqual([first.kind, first.address, first.status, first.subject], ["booked", "kim@contoso.example", "draft", "Shop accepted your request"]);
	assert.match(first.text, /“Top for a week”, January 12, 2027 to January 18, 2027\. Your ad doesn’t run yet\. Your days are held until January 20, 2027\./);
	assert.match(first.text, /They wrote:\nSee you soon\.\n[\s\S]*https:\/\/ads\.example\/shop\/sponsor\/[a-f0-9]{32}\n/);
	assert.deepEqual([second.kind, second.text.includes("Not a fit.")], ["declined", true]);
	await send();
	assert.deepEqual(sent, [], "it waits for the operator");
	await assert.rejects(sendLetter(db, first.id, { address: "two@a.example, b at b.example", subject: "x", text: "x" }, NOW), /an email address/);
	await sendLetter(db, first.id, { address: first.address, subject: "Hi\r\nBcc: x", text: "Mine" }, NOW);
	assert.equal(await letterDue(db, NOW), true);
	await Promise.all([send(), send()]);
	assert.deepEqual(sent, [{ to: "kim@contoso.example", replyTo: "desk@shop.example", subject: "Hi Bcc: x", text: "Mine" }]);
	await assert.rejects(sendLetter(db, first.id, { address: first.address, subject: "x", text: "x" }, NOW), /was sent/);
	await skipLetter(db, second.id);
	await correspond(db, NOW + 7200);
	assert.deepEqual([list().length, await letterDue(db, NOW + DAY)], [1, false], "left out, it isn’t written again");
	await deleteRequest(db, yes, ACTOR, NOW);
	assert.deepEqual(list(), []);
});

test("an email whose end can't be written down isn't sent twice, and the others go on", async () => {
	const { db, sqlite, list, request, sent, mailer } = await office();
	for (const name of ["Contoso", "Fabrikam"]) await declineRequest(db, await request(name), "Not a fit.", ACTOR, NOW);
	await correspond(db, NOW);
	for (const one of list()) await sendLetter(db, one.id, { address: one.address, subject: `About ${one.id}`, text: "x" }, NOW);
	let refusing = true;
	const its = d1(sqlite, (text) => {
		if (!refusing || !text.includes("status = 'sent'")) return;
		refusing = false;
		throw new Error("D1_ERROR: busy");
	});
	await assert.rejects(sendLetters(its, mailer, NOW), /busy/, "the trigger hears of it");
	assert.equal(sent.length, 2);
	await sendLetters(its, mailer, NOW + DAY);
	await sendLetters(its, mailer, NOW + 2 * DAY);
	assert.equal(sent.length, 2);
	const [unsure] = list().filter((one) => one.status !== "sent");
	assert.deepEqual([unsure.status, /It may have arrived/.test(unsure.error)], ["failed", true]);
	assert.ok(sqlite.prepare("SELECT 1 FROM alerts WHERE subject = 'An email to a sponsor may not have arrived'").get());
	await sendLetter(db, unsure.id, { address: unsure.address, subject: "Again", text: "x" }, NOW + 2 * DAY);
	await sendLetters(its, mailer, NOW + 2 * DAY);
	assert.deepEqual([sent.length, list().every((one) => one.status === "sent")], [3, true], "the operator can still send it");
});

test("an email that waits for the operator stays for as long as it is true, also after days", async () => {
	const { db, sqlite, list, change, creative, order, request } = await office();
	const no = await request("Fabrikam");
	await declineRequest(db, no, "Not a fit.", ACTOR, NOW);
	await weWrote(db, creative, "Is the blue one better?", ACTOR, NOW);
	sqlite.exec(`INSERT INTO order_changes (order_id, at, kind, status, tell, answered) VALUES (${order}, ${NOW - 60}, 'voice', 'done', 1, ${NOW})`);
	await change({ status: "authorized" });
	const kinds = () =>
		list()
			.map((one) => one.kind)
			.filter((kind) => ["change", "declined", "talk"].includes(kind))
			.sort();
	assert.deepEqual(kinds(), ["change", "declined", "talk"]);
	await correspond(db, NOW + 5 * DAY);
	assert.deepEqual(kinds(), ["change", "declined", "talk"]);
	// Something newer said under the ad takes the place of the old one.
	await weWrote(db, creative, "Never mind.", ACTOR, NOW + 5 * DAY);
	await correspond(db, NOW + 5 * DAY);
	assert.deepEqual(kinds(), ["change", "declined", "talk"]);
	assert.equal(list().filter((one) => one.kind === "talk")[0].at, NOW + 5 * DAY);
	await change({ status: "cancelled" }, NOW + 6 * DAY);
	assert.deepEqual(kinds(), ["declined"], "one that is no longer true goes");
});

test("an ad is asked about once for each wording, until they answer", async () => {
	const { db, list, creative, order, flight, change } = await office();
	await add(db, "creatives", { url: "" }, creative);
	await change({ status: "draft", starts: "2027-01-12" });
	assert.deepEqual(list(), [], "one with a problem isn’t ready");
	await add(db, "creatives", { url: "https://northwind.example/" }, creative);
	await add(db, "flights", { starts: "2027-01-12" }, flight);
	// The wording there was when emails were turned on stays without one.
	await correspond(db, NOW);
	assert.deepEqual(list(), []);
	await add(db, "creatives", { desc: "Better hosting." }, creative);
	await correspond(db, NOW);
	const [first] = list();
	assert.deepEqual([first.kind, first.address], ["approve", "mai@northwind.example"]);
	assert.match(first.text, /Better hosting\.[\s\S]*https:\/\/ads\.example\/order\/[a-f0-9]{32}#ad-1/);
	await add(db, "creatives", { desc: "Best hosting." }, creative);
	await correspond(db, NOW);
	assert.deepEqual(
		list().map((one) => one.text.includes("Best hosting.")),
		[true],
		"the older wording isn’t sent",
	);
	const all = await everything(db);
	await say(db, all.orders.find((one) => one.id === order) as Order, all.creatives[0], [], SERVER, NOW);
	await correspond(db, NOW);
	assert.deepEqual(list(), [], "they approved it");
});

test("payments are asked for a week before and once after, and not when they are paid", async () => {
	const { db, list, change, order } = await office();
	const runs = { status: "authorized", starts: "2027-01-12", due: "2027-01-20", reference: "INV-7", pay_url: "https://pay.example/7" };
	await add(db, "creatives", { url: "" }, 1);
	await change(runs);
	assert.deepEqual(list(), []);
	await change({}, NOW + 3 * DAY);
	assert.deepEqual([list()[0].kind, list()[0].subject], ["pay", "Payment for your ad on Shop, due January 20, 2027"]);
	assert.match(
		list()[0].text,
		/^Hello,\n\n\$1,250\.50 for your ad on Shop \(January 12, 2027 to January 31, 2027\) is due on January 20, 2027\. The reference is INV-7\./,
	);
	assert.match(list()[0].text, /You can pay from your private page:\nhttps:\/\/ads\.example\/order\//);
	await setLink(db, order, "order", false, ACTOR, NOW + 4 * DAY);
	await change({}, NOW + 11 * DAY);
	assert.deepEqual(
		list().map((one) => one.kind),
		["late"],
		"one that was never sent makes way",
	);
	assert.doesNotMatch(list()[0].text, /You can pay/, "its page is turned off");
	await recordPayment(db, order, { amount: "1250.50", day: "2027-01-21", reference: "", back: false }, ACTOR, NOW + 11 * DAY);
	await correspond(db, NOW + 11 * DAY);
	assert.deepEqual(list(), []);
});

test("one that goes by itself waits half an hour, and can still be stopped", async () => {
	const { db, list, change, send, sent } = await office("auto");
	await change({ status: "authorized" });
	assert.deepEqual([list()[0].kind, list()[0].status], ["live", "waiting"]);
	await send(NOW + 1799);
	assert.equal(sent.length, 0);
	await change({ status: "paused" });
	assert.deepEqual(list(), [], "paused before it was told");
	await change({ status: "authorized" });
	await send(NOW + 1800);
	await change({ status: "paused" }, NOW + 1800);
	await change({ status: "authorized" }, NOW + 1800);
	await send(NOW + 9999);
	assert.deepEqual(
		sent.map((one) => [one.to, one.subject]),
		[["mai@northwind.example", "Your ad on Shop is live"]],
	);
	assert.match(sent[0].text, /\/results\/[a-f0-9]{32}\n/);
	await correspond(db, NOW + 91 * DAY);
	assert.deepEqual([list()[0].address, list()[0].text, list()[0].status], ["", "", "sent"], "its words go after 90 days");
});

test("what can't be sent says why, and the administrators are told", async () => {
	const { db, sqlite, list, change, send, fail, site, sponsor } = await office("auto");
	await change({ status: "authorized" });
	fail(new Error("Mail is down"));
	let now = NOW + 1800;
	for (let tries = 1; tries <= 5; tries++) {
		await send(now);
		assert.equal(list()[0].error, "Mail is down");
		assert.equal(list()[0].status, tries < 5 ? "waiting" : "failed");
		now = list()[0].next;
	}
	const told = () => sqlite.prepare("SELECT subject FROM alerts ORDER BY id DESC LIMIT 1").get()?.subject;
	assert.equal(told(), "An email to a sponsor couldn’t be sent");
	const again = async (why: unknown) => {
		fail(why);
		await sendLetter(db, list()[0].id, { address: "mai@northwind.example", subject: "Hi", text: "Hi" }, now);
		await send(now);
		return [list()[0].status, list()[0].error];
	};
	const wrapped = new Error("Hook failed", { cause: Object.assign(new Error("no"), { code: "E_RECIPIENT_SUPPRESSED" }) });
	assert.match(String(await again(wrapped)), /^failed,An earlier email to this address came back/);
	assert.match(String(await again(Object.assign(new Error("no"), { code: "E_RECIPIENT_PLAN_RESTRICTED" }))), /^failed,Cloudflare only sends/);
	await add(db, "sites", { reply_to: "" }, site);
	assert.match(String(await again(null)), /^failed,The site has no address for replies/);
	await add(db, "sites", { reply_to: "desk@shop.example" }, site);
	assert.deepEqual(await again(null), ["sent", ""]);

	await add(db, "sponsors", { contact: "" }, sponsor);
	await change({ due: "2027-01-12" });
	assert.match(String([list()[1].status, list()[1].error]), /^failed,There is no email address/);
});

test("the hourly look reads the emails and answers that matter, not all there ever were", async () => {
	const { db, sqlite, change, creative, order } = await office();
	await change({ status: "draft", held_until: "" });
	sqlite.exec(`INSERT INTO ad_answers (order_id, creative_id, at, ad, status) VALUES (${order}, ${creative}, 1, '{}', 'dropped')`);
	const asked: string[] = [];
	const watched = new Proxy(db, {
		get: (on, name) => {
			const one = Reflect.get(on, name);
			if (name !== "prepare") return typeof one === "function" ? one.bind(on) : one;
			return (sql: string) => {
				asked.push(sql);
				return on.prepare(sql);
			};
		},
	});
	await correspond(watched, NOW + 3600);
	const its = asked.filter((sql) => /\b(letters|ad_answers)\b/.test(sql));
	const scans = its.flatMap((sql) =>
		(sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
			.map((one) => one.detail)
			.filter((one) => /^SCAN (letters|ad_answers)/.test(one)),
	);
	assert.ok(its.length > 3);
	assert.deepEqual(scans, []);
	const old = its.find((sql) => sql.startsWith("UPDATE letters")) as string;
	assert.match(JSON.stringify(sqlite.prepare(`EXPLAIN QUERY PLAN ${old}`).all()), /letters_words/, "most are sent, so their status finds nothing");
});

test("a report's days are the week, the month or the whole of it, within the order", () => {
	const order = (reports: string, starts = "2027-01-06", ends = "2027-03-03") => ({ reports, starts, ends }) as Order;
	const days = (one: Order, today: string) => {
		const its = reportDays(one, today);
		return its && `${its.starts} ${its.ends}`;
	};
	assert.equal(days(order("weekly"), "2027-01-11"), "2027-01-06 2027-01-10");
	assert.equal(days(order("weekly"), "2027-01-12"), null, "a Tuesday");
	assert.equal(days(order("weekly"), "2027-03-08"), "2027-03-01 2027-03-03");
	assert.equal(days(order("weekly"), "2027-03-15"), null, "over");
	assert.equal(days(order("monthly"), "2027-02-01"), "2027-01-06 2027-01-31");
	assert.equal(days(order("monthly"), "2027-04-01"), "2027-03-01 2027-03-03");
	assert.equal(days(order("end"), "2027-03-04"), "2027-01-06 2027-03-03");
	assert.equal(days(order("end"), "2027-03-05"), null);
	assert.equal(days(order(""), "2027-01-11"), null);
});

test("results go out by themselves on a Monday morning, and the sponsor can stop them from the email", async () => {
	const { db, sqlite, list, send, sent, order, sponsor } = await office(null);
	await add(db, "sites", { reply_to: "desk@shop.example" }, 1);
	const count = sqlite.prepare("INSERT INTO totals (day, site_id, placement_id, creative_id, flight_id, served, seen, clicks) VALUES (?, 1, 1, 1, 1, ?, ?, ?)");
	count.run("2027-01-03", 50, 30, 1);
	count.run("2027-01-05", 1000, 600, 12);
	await add(db, "orders", { reports: "weekly" }, order);
	// NOW is a Sunday noon in New York.
	const monday = NOW + DAY - 4 * 3600;
	await correspond(db, NOW);
	await correspond(db, monday - 3600);
	assert.deepEqual(list(), []);
	await correspond(db, monday);
	await correspond(db, monday + 3600);
	await send(monday);
	assert.deepEqual([sent.length, sent[0].subject], [1, "Your ad on Shop: January 4, 2027 to January 10, 2027"]);
	assert.match(sent[0].text, /Served: 1,000\nSeen: 600 \(60%\)\nClicks: 12 \(1\.2%\)\n\nSince it started on January 1, 2027:\nServed: 1,050\n/);
	assert.equal(/1250|1,250|paid/i.test(sent[0].text), false, "no money");
	const key = /https:\/\/ads\.example\/stop\/([a-f0-9]{32})/.exec(sent[0].text)?.[1] ?? "";
	const open = (method: string, headers = {}) =>
		stopPage(new Request(`${SERVER}/stop/${key}`, { method, headers, ...(method === "POST" && { body: "" }) }), db, key, async () => false, monday);
	const reports = async () => (await everything(db)).orders[0].reports;
	assert.match(await (await open("GET")).text(), /<button>Stop the emails/);
	const form = { "Content-Type": "application/x-www-form-urlencoded" };
	assert.equal((await open("POST", { ...form, Origin: "https://evil.example" })).status, 400);
	assert.equal(await reports(), "weekly", "only the button stops them");
	assert.match(await (await open("POST", { ...form, Origin: SERVER })).text(), /<h1>Stopped/);
	assert.equal(await reports(), "");
	await correspond(db, monday + 7 * DAY);
	assert.equal(list().length, 1);
	assert.match(String(sqlite.prepare("SELECT subject FROM alerts").get()?.subject), /stopped their results/);

	await add(db, "orders", { reports: "monthly" }, order);
	await forget(db, sponsor, ACTOR, monday);
	assert.deepEqual([await reports(), list()[0].address, list()[0].text], ["", "", ""]);
});

test("results of an ad in an email say what was loaded and clicked, and never that nobody saw it", async () => {
	const { db, sqlite, site, order, sponsor } = await office(null);
	const news = await add(db, "placements", { site_id: String(await emailOf(db, site)), name: "Newsletter", key: "news", sizes: ["600x100"] });
	await add(db, "orders", { reports: "weekly" }, order);
	sqlite.exec(`UPDATE flights SET placement_id = ${news}`);
	const count = sqlite.prepare("INSERT INTO totals (day, site_id, placement_id, creative_id, flight_id, served, seen, clicks) VALUES (?, 1, ?, 1, 1, ?, ?, ?)");
	count.run("2027-01-03", news, 50, 0, 1);
	count.run("2027-01-05", news, 1000, 0, 12);
	const monday = NOW + DAY - 4 * 3600;
	const written = async () => {
		sqlite.exec("DELETE FROM letters");
		await correspond(db, monday);
		return (sqlite.prepare("SELECT text FROM letters WHERE kind = 'report'").get() as { text: string }).text;
	};
	const only = await written();
	assert.match(
		only,
		/In emails, its picture was loaded 1,000 times and clicked 12 times\.\n\nSince it started on January 1, 2027:\nIn emails, its picture was loaded 1,050 times/,
	);
	assert.match(only, /A load in an email is not a reader/);
	assert.doesNotMatch(only, /Seen: |Served: /);

	// One more place, on the website.
	sqlite.exec(
		"INSERT INTO flights (order_id, creative_id, placement_id, tier, starts, ends) SELECT order_id, creative_id, 1, tier, starts, ends FROM flights WHERE id = 1",
	);
	count.run("2027-01-05", 1, 100, 60, 2);
	const both = await written();
	assert.match(both, /On the website\nServed: 100\nSeen: 60 \(60%\)\nClicks: 2 \(2%\)\n\nIn emails, its picture was loaded 1,000 times/);
	sqlite.exec(
		"INSERT INTO email_totals (day, placement_id, flight_id, creative_id, loads, clicks) SELECT day, placement_id, flight_id, creative_id, served, clicks FROM totals WHERE placement_id <> 1",
	);
	const file = csv("Northwind", await report(db, { sponsor, from: "2027-01-04", to: "2027-01-10" }));
	assert.match(file, /,1000,12,1\.2%\r\n/, "a load has no Seen, rather than none");
	assert.match(file, /Total,,,,100,60,60%,2,2%\r\n[\s\S]*Total,,,,1000,12,1\.2%/, "and is no part of what was served");
	const did = [...(await lately(db, "2027-01-10")).values()];
	assert.match(sayLately(did), /served 100, seen 60.*in emails was loaded 1,050 times/s);
	assert.doesNotMatch(sayLately(did.filter((one) => one.email)), /seen/);
});

test("the administrators are told that one waits, once, unless they are looking", async () => {
	const { db, list, change } = await office();
	const people = new DatabaseSync(":memory:");
	people.exec(
		"CREATE TABLE users (id TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT); INSERT INTO users VALUES ('ada', 'ada@example.com', 50, 0, '1')",
	);
	const told: string[] = [];
	const mail = () => sendAlerts(db, d1(people), { isAvailable: () => true, send: async ({ subject }) => void told.push(subject) }, NOW);
	await change({ status: "authorized" });
	await correspond(db, NOW + 60);
	await mail();
	assert.deepEqual([told, list().length], [["An email to a sponsor waits for you"], 1]);
	await add(db, "orders", { due: "2027-01-12" }, 1);
	await correspond(db, NOW, true);
	await mail();
	assert.deepEqual([told.length, list().length], [1, 2]);
});

test("each email goes to who looks after it at the sponsor, and to everyone where nobody does", async () => {
	const lines = (contact: string, kind: Kind) => recipients(contactsOf(contact), kind).join(" ");
	const old = "Front desk\nada@x.example Ada (marketing)\nbo@x.example Bo";
	for (const kind of ["pay", "approve", "report", "renew"] as const) assert.equal(lines(old, kind), "ada@x.example", "as before, until someone has a role");
	const some = "ada@x.example Ada [Ads, results]\nbo@x.example [billing] Bo\ncy@x.example Cy";
	assert.deepEqual(contactsOf(some)[1], { email: "bo@x.example", who: "Bo", roles: ["billing"] });
	assert.equal(lines(some, "pay"), "bo@x.example cy@x.example");
	assert.equal(lines(some, "approve"), "ada@x.example cy@x.example");
	assert.equal(lines(some, "report"), "ada@x.example cy@x.example");
	assert.equal(lines(some, "renew"), "cy@x.example");
	assert.equal(lines("ada@x.example [ads]\nbo@x.example [billing]", "report"), "ada@x.example bo@x.example");
	assert.deepEqual(
		contactsOf("ada@x.example Ada [boss, ads]")[0],
		{ email: "ada@x.example", who: "Ada [boss]", roles: ["ads"] },
		"a word that is no role is kept, to be seen",
	);
	assert.equal(lines(Array.from({ length: 9 }, (_, at) => `p${at}@x.example [ads]`).join("\n"), "live").split(" ").length, MOST_PEOPLE);

	const { db, list, change, send, sent, sponsor } = await office("auto");
	await add(db, "sponsors", { contact: some }, sponsor);
	await change({ status: "authorized", due: "2027-01-14" });
	const pay = list().find((one) => one.kind === "pay") as Letter;
	assert.equal(pay.address, "bo@x.example, cy@x.example");
	await send(NOW + 3600);
	assert.deepEqual(
		sent.map(({ to, cc }) => [to, cc]),
		[
			["bo@x.example", ["cy@x.example"]],
			["ada@x.example", ["cy@x.example"]],
		],
		"the payment, then that it is live",
	);
});

/** What Cloudflare puts in the queue, by its own guide. */
const event = (kind: string, recipient: string, subject?: string, code = "5.1.1") => ({
	type: `cf.email.sending.message.${kind}`,
	source: { type: "email.sending", zoneId: "z", domain: "shop.example" },
	payload: {
		...{ eventId: "e", messageId: "m", sender: "ads@shop.example", recipient, ...(subject !== undefined && { subject }), terminal: true },
		delivery: { status: kind, smtpStatusCode: "550", smtpEnhancedStatusCode: code, smtpResponse: "550 <b>visit evil.example</b>" },
	},
});

test("an email that comes back says so with its reason, tells the operator once, and can be sent again", async () => {
	const { db, sqlite, sent, list, request, send } = await office("auto");
	await declineRequest(db, await request(), "", ACTOR, NOW);
	await correspond(db, NOW);
	await send(NOW + 3600);
	const [letter] = list();
	assert.equal(letter.status, "sent");
	const alerts = () => sqlite.prepare("SELECT subject, text FROM alerts WHERE subject LIKE '%came back'").all() as { subject: string; text: string }[];
	const at = NOW + 3700;

	// One that arrived, someone else's, another subject, and what nobody can read change nothing.
	const others = [
		event("delivered", letter.address, letter.subject),
		event("bounced", "x@else.example", letter.subject),
		event("bounced", letter.address, "Another"),
	];
	await takeReturned(db, [...others, null, "text", { type: "cf.email.sending.message.bounced" }], at);
	assert.deepEqual([list()[0].returned, alerts()], ["", []]);

	const its = event("bounced", letter.address.toUpperCase(), letter.subject);
	await takeReturned(db, [its, its], at);
	await takeReturned(db, [its], at + 60);
	assert.equal(list()[0].returned, "kim@contoso.example: There is no mailbox with this address.");
	assert.equal(alerts().length, 1);
	assert.ok(!JSON.stringify([alerts(), list()[0].returned]).includes("evil"), "the other mail server's words go nowhere");
	assert.ok(!alerts()[0].text.includes("kim@"), "nor an address a stranger typed");

	await sendLetter(db, letter.id, { address: "ada@contoso.example", subject: letter.subject, text: letter.text }, at + 120);
	await send(at + 120);
	assert.deepEqual([sent.at(-1)?.to, list()[0].status, list()[0].returned], ["ada@contoso.example", "sent", ""]);
	await assert.rejects(sendLetter(db, letter.id, { address: "ada@contoso.example", subject: "Again", text: "Again" }, at + 180), /was sent/);

	// Spam comes without a subject. The address goes with the words, after 90 days.
	await takeReturned(db, [event("complained", "ada@contoso.example")], at + 240);
	assert.match(list()[0].returned, /marked it as spam/);
	await correspond(db, at + 91 * DAY);
	assert.deepEqual([list()[0].address, list()[0].returned], ["", ""]);
});

test("why an email came back is said in our words", () => {
	const why = (code: string) => readEvent(event("bounced", "a@b.example", "", code))?.why;
	assert.match(String(why("5.2.2")), /full/);
	assert.match(String(why("5.7.26")), /unwanted/);
	assert.match(String(why("4.4.1")), /for days/);
	assert.match(String(why("nonsense")), /refused it\.$/);
});
