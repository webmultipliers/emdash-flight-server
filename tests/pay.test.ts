/** Paying through Stripe, against a stand-in that answers as Stripe's API reference says. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { payments, dropPayment, recordPayment, renew } from "../src/flight/billing.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { deals } from "../src/flight/deals.ts";
import { linksOf } from "../src/flight/links.ts";
import { attemptsOf, closeStale, connectPay, disconnectPay, lookForPayments, payAccount } from "../src/flight/pay.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, remove, save, type Values } from "../src/flight/store.ts";
import { placesOf } from "../src/flight/stripe.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";
import { KEY, stripe } from "./stripe.ts";

const SERVER = "https://ads.example";
const TEST_KEY = `rk_test_${"b".repeat(24)}`;
const account = async (db: D1Database) => (await db.prepare("SELECT looked, reach FROM pay_accounts").first()) as { looked: number; reach: number };

/** An order that can be paid, and its sponsor's page. */
async function paying(more: Values = {}, key = KEY) {
	const records = await setUp();
	const { db, order, sqlite } = records;
	const service = stripe();
	await connectPay(db, { key }, ACTOR, NOW - 3600, service.send);
	if (Object.keys(more).length > 0) await add(db, "orders", more, order);
	const path = `/order/${(await linksOf(db, order)).order}`;
	const open = (query = "", init?: RequestInit, now = NOW) =>
		orderPage(new Request(`${SERVER}${path}${query}`, init), db, "order", path.split("/")[2], async () => false, now, service.send);
	const words = async (query = "", now = NOW) => (await open(query, undefined, now)).text();
	const press = async (owed?: string, now = NOW, origin = SERVER) => {
		const shown = /name="owed" value="([^"]+)"/.exec(await words("", now))?.[1] ?? "";
		return open(
			"",
			{
				method: "POST",
				headers: { Origin: origin, "Content-Type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({ do: "pay", owed: owed ?? shown }).toString(),
			},
			now,
		);
	};
	const look = (now = NOW, hourly = true) => lookForPayments(db, now, hourly, service.send);
	const its = async () =>
		(await everything(db)).orders.find((one) => one.id === order) as NonNullable<Awaited<ReturnType<typeof everything>>["orders"][number]>;
	const alerts = () =>
		(sqlite.prepare("SELECT subject, text FROM alerts ORDER BY id").all() as { subject: string; text: string }[]).map((one) => `${one.subject}. ${one.text}`);
	const log = async () => (await history(db, "orders", order)).map((one) => one.what);
	return { ...records, service, path, open, words, press, look, its, alerts, log, paid: () => payments(db, order) };
}

test("only a restricted key that can do what is needed is kept, and it is shown nowhere", async () => {
	const { db, sqlite, ids } = await setUp();
	const service = stripe();
	const connect = (key: string) => connectPay(db, { key }, ACTOR, NOW, service.send);
	await assert.rejects(connect(`sk_live_${"a".repeat(24)}`), /can do everything/);
	await assert.rejects(connect(`pk_live_${"a".repeat(24)}`), /publishable/);
	await assert.rejects(connect("rk_live_ short"), /whole restricted key/);
	assert.equal(service.calls.length, 0, "Stripe isn't asked about those");
	service.denied = ["refunds", "checkout"];
	await assert.rejects(connect(KEY), /these permissions in Stripe: Checkout Sessions: Write; Charges and Refunds: Read\./);
	service.unknown = true;
	await assert.rejects(connect(KEY), /doesn’t know the key/);
	service.unknown = false;
	service.down = true;
	await assert.rejects(connect(KEY), /couldn’t be reached/);
	assert.equal(await payAccount(db), null, "nothing was saved");
	Object.assign(service, { denied: [], down: false });
	assert.match(await connect(` ${KEY} `), /^Connected/);
	assert.equal(service.calls.at(-1)?.headers.Authorization, `Bearer ${KEY}`);
	assert.deepEqual([(await payAccount(db))?.live, (await payAccount(db))?.ending], [true, "aaaa"]);

	const all = await everything(db);
	const drawn = JSON.stringify([
		screen({ view: "connections" }, all, { changes: [], days: [], images: [], connections: [], stripe: await payAccount(db) }, SERVER, NOW),
		screen({ view: "orders", id: ids.order }, all, { changes: [], days: [], images: [], payments: [], stripe: await payAccount(db) }, SERVER, NOW),
		sqlite.prepare("SELECT * FROM changes").all(),
	]);
	assert.ok(!drawn.includes(KEY) && drawn.includes("Stripe connected"));
	assert.match(await connect(TEST_KEY), /sandbox/);
	await disconnectPay(db, ACTOR, NOW, service.send);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM pay_accounts").get()?.n, 0);
});

test("a page of the account that only carries an attempt's number pays for nothing", async () => {
	const { service, press, look, paid, order } = await paying();
	await press();
	const [real] = [...service.sessions.values()];
	service.pays({ id: "cs_live_other", amount_total: 1 });
	assert.ok(real && order);
	await look();
	assert.equal((await paid()).length, 0);
});

test("a sponsor pays exactly what is owed, and is told so when they come back", async () => {
	const { service, words, press, open, path, paid, its, alerts, log, look, db, order } = await paying();
	await recordPayment(db, order, { amount: "250.50", day: "2027-01-09" }, ACTOR, NOW);
	assert.match(await words(), /<button>Pay \$1,000\.00<\/button>/);
	const sent = await press();
	const onward = await sent.text();
	assert.equal(sent.status, 200);
	assert.ok(
		onward.includes('http-equiv="refresh" content="0;url=https://checkout.stripe.com/c/pay/cs_live_1"') &&
			onward.includes('href="https://checkout.stripe.com/c/pay/cs_live_1"'),
	);
	const made = service.calls.find((one) => one.path === "checkout/sessions");
	assert.deepEqual(
		["mode", "line_items[0][price_data][unit_amount]", "line_items[0][price_data][currency]", "adaptive_pricing[enabled]"].map((name) => made?.body[name]),
		["payment", "100000", "usd", "false"],
	);
	assert.deepEqual([made?.body.success_url, made?.body.cancel_url], [`${SERVER}${path}?paid={CHECKOUT_SESSION_ID}`, `${SERVER}${path}`]);
	assert.equal(made?.headers["Idempotency-Key"], made?.body.client_reference_id);
	assert.equal(made?.body["line_items[0][price_data][product_data][name]"].includes("Shop"), true);

	service.pays();
	const back = await open("?paid=cs_live_1");
	assert.deepEqual([back.status, back.headers.get("Location")], [303, `${path}#payment`]);
	assert.match(await words(), /Paid\. Thank you\./);
	assert.deepEqual(
		[(await its()).received, (await paid())[0].amount, (await paid())[0].source, (await paid())[0].external],
		[125050, 100000, "stripe", "pi_1"],
	);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0], /was paid: \$1,000\.00.*paid in full/s);
	// The look that comes later, and coming back again, find what is known.
	await look();
	await look(NOW + 600);
	await open("?paid=cs_live_1");
	assert.deepEqual([(await paid()).length, alerts().length, (await log()).filter((one) => one.startsWith("Paid through")).length], [2, 1, 1]);
	await assert.rejects(dropPayment(db, order, (await paid())[0].id, ACTOR, NOW), /Refund it there/);
});

test("a payment is found also when nobody comes back, and a made-up address finds nothing", async () => {
	const { service, press, look, paid, open, its, db } = await paying();
	await press();
	await look(NOW + 60, false);
	assert.equal((await paid()).length, 0);
	assert.equal((await open("?paid=cs_live_made_up")).status, 303);
	assert.equal(service.calls.filter((one) => one.path.includes("made_up")).length, 0);
	// Someone else's shop on the same account.
	service.happened("checkout.session.completed", {
		id: "cs_live_x",
		status: "complete",
		payment_status: "paid",
		client_reference_id: "cart 7",
		amount_total: 5,
		currency: "usd",
	});
	service.happened("checkout.session.completed", {
		id: "cs_live_y",
		status: "complete",
		payment_status: "paid",
		client_reference_id: null,
		amount_total: 5,
		currency: "usd",
	});
	service.pays();
	await look(NOW + 600, false);
	assert.deepEqual([(await paid()).length, (await its()).received], [1, 125050]);
	const asked = service.calls.length;
	await look(NOW + 1200, false);
	assert.equal(service.calls.length, asked, "nobody pays, so Stripe is only asked once an hour");
	assert.equal((await payAccount(db))?.looked, NOW + 600);
});

test("pressing Pay again closes the earlier page, and finds a payment made on it", async () => {
	const { service, press, paid, db, order, words, path } = await paying();
	await press();
	await press();
	assert.deepEqual(
		[...service.sessions.values()].map((one) => one.status),
		["expired", "open"],
	);
	assert.deepEqual((await attemptsOf(db, order)).map((one) => one.status).sort(), ["expired", "open"]);
	service.pays();
	const home = await press();
	assert.deepEqual([home.status, home.headers.get("Location")], [303, `${path}#payment`]);
	assert.deepEqual([service.sessions.size, (await paid()).length], [2, 1]);
	assert.match(await words(), /Paid\. Thank you\./);
});

test("nobody pays another price than the page said, or from another website", async () => {
	const { service, press, db, order } = await paying();
	assert.equal((await press("5 USD")).status, 409);
	await add(db, "orders", { amount: "900" }, order);
	assert.equal((await press("125050 USD")).status, 409);
	assert.equal((await press(undefined, NOW, "https://evil.example")).status, 400);
	assert.equal(service.sessions.size, 0);
	await press();
	await add(db, "orders", { amount: "800" }, order);
	await press();
	assert.deepEqual(
		[...service.sessions.values()].map((one) => [one.status, one.amount_total]),
		[
			["expired", 90000],
			["open", 80000],
		],
	);
});

test("a bank payment holds the days until it comes, and is asked for again when it doesn't", async () => {
	const { service, press, words, open, its, look, paid, alerts } = await paying({
		status: "draft",
		held_until: "2027-01-11",
		prepaid: true,
		starts: "2027-01-20",
	});
	await press();
	service.pays({ payment_status: "unpaid" });
	await open("?paid=cs_live_1");
	assert.match(await words(), /on its way/);
	assert.doesNotMatch(await words(), /<button>Pay/);
	assert.deepEqual([(await its()).held_until, (await its()).status, (await paid()).length], ["2027-01-24", "draft", 0]);
	const [session] = service.sessions.values();
	service.happened("checkout.session.async_payment_failed", session, NOW + 86400);
	await look(NOW + 86400);
	assert.match(await words("", NOW + 86400), /<button>Pay/);
	assert.match(alerts().join(), /didn’t arrive/);
	await press(undefined, NOW + 86400);
	service.pays({ payment_status: "unpaid" }, undefined, NOW + 86400);
	service.pays({}, "checkout.session.async_payment_succeeded", NOW + 4 * 86400);
	await look(NOW + 4 * 86400);
	assert.deepEqual([(await its()).status, (await paid()).length, (await paid())[0].day], ["authorized", 1, "2027-01-14"]);
});

test("a draft that goes live once it is paid does, once, and only when all of it came", async () => {
	const draft = { status: "draft", prepaid: true };
	const { service, press, look, its, log, alerts, words, shows, db, order } = await paying(draft);
	assert.match(await words(), /Your ad runs once it is paid/);
	assert.equal(deals(await everything(db), always("2027-01-10"))[0].waits, "", "it is the sponsor's turn");
	assert.equal((await shows())?.token, undefined);
	await recordPayment(db, order, { amount: "50.50", day: "2027-01-09" }, ACTOR, NOW);
	assert.equal((await its()).status, "draft", "a part isn't enough");
	await press();
	service.pays();
	await look();
	assert.equal((await its()).status, "authorized");
	assert.ok((await log()).includes("Authorized, because it is paid"));
	assert.match(alerts().at(-1) ?? "", /authorized now/);
	assert.ok((await shows())?.token, "and the ad shows");
	// Put back to a draft, it stays one.
	await add(db, "orders", { status: "draft" }, order);
	await look(NOW + 600);
	assert.equal((await its()).status, "draft");
	const again = await renew(db, order, { starts: "2027-02-01" }, ACTOR, NOW);
	assert.equal((await everything(db)).orders.find((one) => one.id === again.id)?.prepaid, 1);
});

test("a draft without that choice, or whose hold ended, waits for the operator", async () => {
	const one = await paying({ status: "draft" });
	await one.press();
	one.service.pays();
	await one.look();
	assert.equal((await one.its()).status, "draft");
	assert.match(one.alerts()[0], /still a draft\. Authorize it/);

	const other = await paying({ status: "draft", prepaid: true, held_until: "2027-01-10" });
	await other.press();
	other.service.pays();
	await other.look(NOW + 86400);
	assert.equal((await other.its()).status, "draft");
	assert.match(other.alerts()[0], /hold on its days had ended/);
	assert.match(await other.words("", NOW + 86400), /Paid\. Thank you\./);

	// Recorded by hand, it goes live as well.
	const third = await paying({ status: "draft", prepaid: true });
	await recordPayment(third.db, third.order, { amount: "1250.50", day: "2027-01-10" }, ACTOR, NOW);
	assert.equal((await third.its()).status, "authorized");
});

test("a refund made in Stripe shows on the order, once, and goes when it fails", async () => {
	const { sqlite, service, press, look, paid, its, words, alerts } = await paying();
	await press();
	service.pays();
	const refund = { id: "re_1", payment_intent: "pi_1", amount: 25050, currency: "usd", status: "pending" };
	service.happened("refund.created", refund);
	service.happened("refund.updated", { ...refund, status: "succeeded" });
	service.happened("refund.created", { ...refund, id: "re_x", payment_intent: "pi_of_a_shop" });
	await look();
	await look(NOW + 300);
	assert.deepEqual(
		(await paid()).map((one) => [one.amount, one.external]),
		[
			[-25050, "re_1"],
			[125050, "pi_1"],
		],
	);
	assert.deepEqual([(await its()).refunded, (await its()).status], [25050, "authorized"]);
	assert.match(await words(), /Part of your payment was given back/);
	service.happened("refund.failed", { ...refund, status: "failed" }, NOW + 600);
	await look(NOW + 660);
	assert.equal((await its()).refunded, 0);
	assert.match(alerts().at(-1) ?? "", /didn’t go through/);
	// Each of the three is data for what the order earned (earned.ts), whatever its words are.
	assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM changes WHERE record = 'order' AND moved LIKE '%"came":%'`).get()?.n, 3);
});

test("a dispute emails the operator once for each turn it takes, and never stops the ad", async () => {
	const { service, press, look, paid, its, alerts, shows } = await paying();
	await press();
	service.pays();
	await look();
	const dispute = { id: "dp_1", payment_intent: "pi_1", amount: 125050, currency: "usd", status: "needs_response" };
	service.happened("charge.dispute.created", dispute);
	await look(NOW + 60);
	service.happened("charge.dispute.updated", { ...dispute, status: "under_review" }, NOW + 60);
	await look(NOW + 120);
	assert.equal(alerts().length, 2);
	assert.match(alerts()[1], /Disputed|disputed at the sponsor’s bank/);
	assert.equal((await paid())[0].disputed, "dp_1:open");
	assert.ok((await shows())?.token);
	service.happened("charge.dispute.closed", { ...dispute, status: "lost" }, NOW + 180);
	await look(NOW + 240);
	await look(NOW + 300);
	assert.deepEqual([alerts().length, (await its()).refunded, (await its()).status], [3, 125050, "authorized"]);
	assert.ok((await shows())?.token);
});

test("two disputes of one payment tell the operator once each, and one that is won after all gives its money back", async () => {
	const { service, press, look, paid, its, alerts } = await paying();
	await press();
	service.pays();
	await look();
	const dispute = (id: string, status: string, amount: number) => ({ id, payment_intent: "pi_1", amount, currency: "usd", status });
	service.happened("charge.dispute.created", dispute("dp_1", "needs_response", 10000));
	service.happened("charge.dispute.created", dispute("dp_2", "needs_response", 20000));
	for (const later of [60, 120, 180]) await look(NOW + later);
	assert.equal(alerts().length, 3, "the payment, and each dispute");
	service.happened("charge.dispute.closed", dispute("dp_1", "lost", 10000), NOW + 240);
	await look(NOW + 300);
	assert.deepEqual([(await its()).refunded, (await paid()).at(-1)?.disputed], [10000, "dp_1:lost,dp_2:open"]);
	service.happened("charge.dispute.closed", dispute("dp_2", "won", 20000), NOW + 360);
	service.happened("charge.dispute.closed", dispute("dp_1", "won", 10000), NOW + 361);
	await look(NOW + 420);
	await look(NOW + 480);
	assert.deepEqual([(await its()).refunded, (await paid()).length, alerts().length], [0, 1, 6]);
});

test("a refund heard of before its payment waits for it", async () => {
	const { service, press, look, its, paid, db } = await paying();
	await press();
	// The payment itself is never listed, only what went back of it.
	service.pays();
	service.events.length = 0;
	const day = 86400;
	service.happened("refund.created", { id: "re_1", payment_intent: "pi_1", amount: 25050, currency: "usd", status: "succeeded" }, NOW + day);
	await look(NOW + day + 60);
	assert.deepEqual([(await its()).received, (await its()).refunded, (await paid()).length], [125050, 25050, 2]);
	// While old pages are left to ask about, nothing that went back is passed over.
	await db.batch(
		[1, 2, 3, 4, 5, 6, 7].map((one) =>
			db
				.prepare("INSERT INTO checkouts (ref, order_id, session, amount, currency, live, status, at, ends) VALUES (?, 0, ?, 1, 'USD', 1, 'open', 1, 2)")
				.bind(`x${one}`, `cs_none_${one}`),
		),
	);
	service.happened("refund.created", { id: "re_2", payment_intent: "pi_1", amount: 100, currency: "usd", status: "succeeded" }, NOW + day + 100);
	await look(NOW + day + 120);
	assert.equal((await its()).refunded, 25050);
	await look(NOW + 2 * day);
	assert.equal((await its()).refunded, 25150);
});

test("more news than one look reads is read piece by piece, the oldest first, and nothing is lost", async () => {
	const { service, press, look, its, alerts, db } = await paying();
	await press();
	service.pays();
	service.happened("refund.created", { id: "re_1", payment_intent: "pi_1", amount: 25050, currency: "usd", status: "succeeded" }, NOW + 1);
	// The stand-in lists 2 on a page, so a look reads 40: here are 200, over most of a day.
	for (let one = 0; one < 200; one++)
		service.happened("refund.created", { id: `re_shop_${one}`, payment_intent: "pi_shop", amount: 1, currency: "usd", status: "succeeded" }, NOW + one * 300);
	const reach = async () => (await account(db)).reach;
	let now = NOW + 200 * 300;
	await look(now);
	assert.ok((await reach()) > 0);
	assert.equal((await its()).received, 0, "nothing is read from the middle");
	let looks = 0;
	for (; (await reach()) > 0 && looks < 40; looks++) {
		now += 600;
		await look(now, false);
	}
	assert.deepEqual([(await its()).received, (await its()).refunded, (await account(db)).looked], [125050, 25050, now]);
	assert.ok(looks < 20, `${looks} looks`);
	assert.equal(alerts().filter((one) => one.includes("Look at your refunds")).length, 0);
});

test("a payment that can't be written down holds up no other one, and is the operator's after a day", async () => {
	const { service, press, look, alerts, db, sqlite, orderValues, its } = await paying();
	await press();
	service.pays();
	const other = await add(db, "orders", { ...orderValues, amount: "10" });
	await db
		.prepare("INSERT INTO checkouts (ref, order_id, session, amount, currency, live, status, at, ends) VALUES (?, ?, 'cs_bad', 1000, 'USD', 1, 'open', ?, ?)")
		.bind("a".repeat(32), other, NOW, NOW + 7200)
		.run();
	const bad = {
		id: "cs_bad",
		client_reference_id: "a".repeat(32),
		payment_status: "paid",
		status: "complete",
		payment_intent: "pi_bad",
		amount_total: 1000,
		currency: "usd",
	};
	service.happened("checkout.session.completed", bad, NOW);
	sqlite.exec("CREATE TRIGGER broken BEFORE INSERT ON payments WHEN NEW.external = 'pi_bad' BEGIN SELECT RAISE(ABORT, 'no'); END");
	await assert.rejects(look(NOW + 60));
	assert.equal((await its()).received, 125050, "the other one is there");
	service.happened("refund.created", { id: "re_1", payment_intent: "pi_1", amount: 100, currency: "usd", status: "succeeded" }, NOW + 90);
	await assert.rejects(look(NOW + 120));
	assert.equal((await its()).refunded, 100);
	const looked = (await account(db)).looked;
	const said = () => alerts().filter((one) => one.includes("Write down a payment"));
	assert.deepEqual([looked < NOW, said().length], [true, 0], "it is asked for again");
	await look(NOW + 86400 + 120);
	await look(NOW + 86400 + 180);
	await look(NOW + 2 * 86400);
	assert.match(said()[0], /cs_bad/);
	assert.deepEqual([said().length, (await account(db)).looked], [1, NOW + 2 * 86400]);
});

test("what Stripe doesn't keep any more is said to the operator once, also when it was disconnected for that long", async () => {
	const { service, press, look, alerts, db } = await paying();
	await press();
	service.pays();
	await look();
	const said = () => alerts().filter((one) => one.includes("Look at your refunds"));
	await disconnectPay(db, ACTOR, NOW + 60, service.send);
	const later = NOW + 35 * 86400;
	service.happened("refund.created", { id: "re_1", payment_intent: "pi_1", amount: 100, currency: "usd", status: "succeeded" }, NOW + 20 * 86400);
	await connectPay(db, { key: KEY }, ACTOR, later, service.send);
	await look(later + 60);
	await look(later + 660);
	assert.equal(said().length, 1);
	assert.match(said()[0], /from 2027-01-10 17:00 UTC to 2027-01-16/);
	assert.equal((await everything(db)).orders[0].refunded, 100, "what it still keeps is read");
});

test("a bank payment that comes after the hold ended doesn't bring the hold back", async () => {
	const { service, press, look, its, alerts } = await paying({ status: "draft", prepaid: true, held_until: "2027-01-10", starts: "2027-01-20" });
	await press();
	service.pays({ payment_status: "unpaid" });
	await look(NOW + 2 * 86400);
	assert.equal((await its()).held_until, "2027-01-10");
	service.pays({}, "checkout.session.async_payment_succeeded", NOW + 4 * 86400);
	await look(NOW + 4 * 86400);
	await look(NOW + 4 * 86400 + 600);
	assert.deepEqual([(await its()).status, (await its()).received], ["draft", 125050]);
	assert.equal(alerts().filter((one) => /hold on its days had ended/.test(one)).length, 1);
});

test("a page that asks for what isn't owed any more is closed, also one that opens in that moment", async () => {
	const { service, press, open, words, its, db, order, look } = await paying();
	const states = () => [...service.sessions.values()].map((one) => one.status);
	service.meanwhile = (path) => {
		service.meanwhile = null;
		return path === "checkout/sessions" ? recordPayment(db, order, { amount: "1000", day: "2027-01-10" }, ACTOR, NOW) : undefined;
	};
	const first = await press();
	assert.deepEqual([first.status, states()], [303, ["expired"]], "nobody is sent to it");
	assert.match(await words(), /Pay \$250\.50/);
	await press();
	assert.deepEqual(states(), ["expired", "open"]);
	await closeStale(db, NOW, service.send);
	assert.deepEqual(states(), ["expired", "open"], "it asks for what is owed");

	// Whatever changes it, the page goes. When Stripe can't be asked, what was saved stays and the next look closes it.
	service.down = true;
	await recordPayment(db, order, { amount: "200", day: "2027-01-10" }, ACTOR, NOW);
	await closeStale(db, NOW, service.send);
	assert.deepEqual([(await its()).received, states()[1]], [120000, "open"]);
	service.down = false;
	await look(NOW + 60);
	assert.equal(states()[1], "expired");
	await press();
	await add(db, "orders", { status: "cancelled" }, order);
	await closeStale(db, NOW, service.send);
	assert.deepEqual(states(), ["expired", "expired", "expired"]);
	assert.equal((await open()).status, 200);
});

test("credit that is used while the page is opened isn't asked for as money", async () => {
	const { service, press, db, order, sponsor, words } = await paying();
	await giveCredit(db, { sponsor }, { amount: "1000", currency: "USD", why: "Fell short." }, ACTOR, NOW);
	service.meanwhile = (path) => {
		service.meanwhile = null;
		return path === "checkout/sessions" ? useCredit(db, order, "1000", ACTOR, NOW, undefined, service.send as typeof fetch) : undefined;
	};
	assert.equal((await press()).status, 303);
	assert.deepEqual(
		[...service.sessions.values()].map((one) => one.status),
		["expired"],
	);
	assert.match(await words(), /Pay \$250\.50/);
});

test("when Stripe can't be asked, the sponsor is told to wait, and the operator once", async () => {
	const { service, press, look, open, words, paid, alerts, db } = await paying();
	service.down = true;
	const refused = await press();
	assert.equal(refused.status, 503);
	assert.match(await refused.text(), /Try again later, or ask Shop/);
	service.down = false;
	await press();
	service.pays();
	service.down = true;
	assert.match(await words("?paid=cs_live_1"), /being checked.*Don’t pay again/s);
	assert.equal(alerts().length, 0, "one bad moment is no news");
	Object.assign(service, { down: false, unknown: true });
	await look(NOW + 600);
	await look(NOW + 1200);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0], /doesn’t know the key/);
	assert.match((await payAccount(db))?.error ?? "", /doesn’t know/);
	// Another key goes on from where the last one stopped.
	service.unknown = false;
	await connectPay(db, { key: `rk_live_${"c".repeat(24)}` }, ACTOR, NOW + 5000, service.send);
	await look(NOW + 5000);
	assert.deepEqual([(await paid()).length, (await payAccount(db))?.error], [1, ""]);
	await open();
});

test("an amount Stripe refuses is said to the operator, once a day", async () => {
	const { service, press, alerts, db, order } = await paying();
	service.small = true;
	assert.equal((await press()).status, 503);
	assert.equal((await press()).status, 503);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0], /below the least Stripe takes/);
	assert.equal((await payAccount(db))?.error, "", "the account itself is fine");
	assert.equal((await attemptsOf(db, order))[0].status, "failed");
	await assert.doesNotReject(connectPay(db, { key: KEY }, ACTOR, NOW, service.send));
});

test("an order's own link, a hold that ended and a cancelled order have no button for Stripe", async () => {
	const linked = await paying({ pay_url: "https://pay.example/1" });
	assert.match(await linked.words(), /href="https:\/\/pay\.example\/1"/);
	assert.doesNotMatch(await linked.words(), /<button>Pay/);
	for (const more of [{ status: "draft", held_until: "2027-01-09" }, { status: "cancelled" }, { kind: "comp" }, { payment: "paid" }]) {
		const { words, press, service } = await paying(more);
		assert.doesNotMatch(await words(), /<button>Pay/);
		await press("125050 USD");
		assert.equal(service.sessions.size, 0, JSON.stringify(more));
	}
	const none = await paying();
	await disconnectPay(none.db, ACTOR, NOW, none.service.send);
	assert.doesNotMatch(await none.words(), /<button>Pay/);
});

test("disconnecting closes the pages that are open, and an order waiting for one isn't deleted", async () => {
	const { service, press, db, sqlite, order, flight } = await paying();
	await press();
	await remove(db, "flights", flight, ACTOR, NOW);
	await assert.rejects(remove(db, "orders", order, ACTOR, NOW), /in use/);
	await disconnectPay(db, ACTOR, NOW, service.send);
	assert.equal([...service.sessions.values()][0].status, "expired");
	await remove(db, "orders", order, ACTOR, NOW);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM checkouts").get()?.n, 0);
});

test("a key of another account closes the pages of the one before, and what was paid there is said", async () => {
	const { service, press, db, alerts } = await paying();
	const other = `rk_live_${"c".repeat(24)}`;
	const elsewhere = stripe();
	/** Two accounts: each answers for its own key. */
	const both: typeof service.send = (url, init) => (JSON.stringify(init.headers).includes(other) ? elsewhere : service).send(url, init);
	const state = () => [...service.sessions.values()].at(-1)?.status;
	const row = async () => (await db.prepare("SELECT status FROM checkouts ORDER BY at DESC, rowid DESC").first<{ status: string }>())?.status;
	await press();
	await connectPay(db, { key: `rk_live_${"d".repeat(24)}` }, ACTOR, NOW, both);
	assert.equal(state(), "open", "another key of the same account changes nothing");
	await connectPay(db, { key: other }, ACTOR, NOW, both);
	assert.deepEqual([state(), await row()], ["expired", "expired"]);
	assert.equal(alerts().length, 0);

	// The old key can't close it any more, and somebody pays.
	await connectPay(db, { key: KEY }, ACTOR, NOW, both);
	await press(undefined, NOW + 1);
	service.meanwhile = async (path) => {
		service.unknown = path.endsWith("/expire");
	};
	await connectPay(db, { key: other }, ACTOR, NOW + 2, both);
	service.meanwhile = null;
	service.pays();
	assert.equal(await row(), "open");
	for (const later of [3, 4]) await lookForPayments(db, NOW + later * 3600, true, both);
	assert.equal(await row(), "expired");
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0], /order #\d+ was paid in your other Stripe account.*1250\.50 USD.*record it/);
});

test("every page that asks for an old price is closed, however many are open", async () => {
	const { service, press, db, sqlite, order } = await paying();
	await press();
	const [first] = [...service.sessions.values()];
	for (let at = 2; at <= 7; at++) {
		service.sessions.set(`cs_live_${at}`, { ...first, id: `cs_live_${at}` });
		const names = (sqlite.prepare("SELECT name FROM pragma_table_info('checkouts')").all() as { name: string }[]).map((one) => one.name);
		const its = names.map((name) => (name === "ref" ? `'ref${at}'` : name === "session" ? `'cs_live_${at}'` : name));
		sqlite.exec(`INSERT INTO checkouts (${names.join(", ")}) SELECT ${its.join(", ")} FROM checkouts LIMIT 1`);
	}
	await add(db, "orders", { amount: "900" }, order);
	await closeStale(db, NOW, service.send);
	assert.deepEqual(new Set([...service.sessions.values()].map((one) => one.status)), new Set(["expired"]));
	assert.equal(service.sessions.size, 7);
});

test("whoever saves something waits only a moment for a Stripe that is slow, and the trigger closes the rest", async () => {
	const { service, press, db, sqlite, order } = await paying();
	await press();
	const [first] = [...service.sessions.values()];
	const names = (sqlite.prepare("SELECT name FROM pragma_table_info('checkouts')").all() as { name: string }[]).map((one) => one.name);
	for (let at = 2; at <= 20; at++) {
		service.sessions.set(`cs_live_${at}`, { ...first, id: `cs_live_${at}` });
		const its = names.map((name) => (name === "ref" ? `'ref${at}'` : name === "session" ? `'cs_live_${at}'` : name));
		sqlite.exec(`INSERT INTO checkouts (${names.join(", ")}) SELECT ${its.join(", ")} FROM checkouts LIMIT 1`);
	}
	await add(db, "orders", { amount: "900" }, order);
	const open = () => [...service.sessions.values()].filter((one) => one.status === "open").length;
	let [now, under, most] = [0, 0, 0];
	mock.method(Date, "now", () => now);
	const slow: typeof service.send = async (url, init) => {
		most = Math.max(most, ++under);
		await new Promise((done) => setImmediate(done));
		now += 1000;
		under--;
		return service.send(url, init);
	};
	await closeStale(db, NOW, slow);
	mock.restoreAll();
	assert.equal(most, 5, "a few at the same time");
	assert.ok(open() > 0 && open() < 20, String(open()));
	await closeStale(db, NOW, service.send, false);
	assert.equal(open(), 0);
});

test("credit closes the page that asks for the whole price, and waits for money that is on its way", async () => {
	const { service, press, look, db, order, sponsor, its } = await paying();
	const use = () => useCredit(db, order, "50", ACTOR, NOW, undefined, service.send as typeof fetch);
	await giveCredit(db, { sponsor }, { amount: "100", currency: "USD", why: "x" }, ACTOR, NOW);
	await press();
	service.down = true;
	await assert.rejects(use(), /can’t be closed now/);
	service.down = false;
	await use();
	assert.equal([...service.sessions.values()][0].status, "expired");
	await press();
	assert.equal([...service.sessions.values()][1].amount_total, 120050);
	service.pays({ payment_status: "unpaid" });
	await look();
	await assert.rejects(use(), /on its way/);
	assert.equal((await its()).credited, 5000);
});

test("a sponsor pays the next part, and then the one after it", async () => {
	const { service, press, words, look, its, alerts } = await paying({
		status: "draft",
		prepaid: true,
		deposit: true,
		parts: "2027-01-15 250.50\n2027-02-15 1000",
	});
	assert.match(await words(), /<button>Pay \$250\.50<\/button>/);
	await press();
	assert.equal([...service.sessions.values()][0].amount_total, 25050);
	service.pays();
	await look();
	await look();
	assert.deepEqual([(await its()).received, (await its()).status], [25050, "authorized"]);
	assert.match(alerts().at(-1) ?? "", /enough for it to go live.*\$1,000\.00 is still owed/);
	assert.match(await words(), /<button>Pay \$1,000\.00<\/button>/);
});

test("currencies Stripe counts its own way arrive as the order says them", async () => {
	for (const [currency, amount, units, asked] of [
		["JPY", "5000", 5000, "5000"],
		["ISK", "5000", 5000, "500000"],
		["KWD", "12.340", 12340, "12340"],
	] as const) {
		const { service, press, look, paid, its } = await paying({ currency, amount });
		await press();
		assert.equal(service.calls.find((one) => one.path === "checkout/sessions")?.body["line_items[0][price_data][unit_amount]"], asked, currency);
		service.pays();
		await look();
		assert.equal((await paid())[0].amount, units, currency);
		service.happened("refund.created", { id: "re_1", payment_intent: "pi_1", amount: Number(asked), currency: currency.toLowerCase(), status: "succeeded" });
		await look(NOW + 60);
		assert.deepEqual([(await paid()).length, (await its()).refunded], [2, units], `${currency} comes back as it came in`);
	}
	assert.doesNotMatch(await (await paying({ currency: "KWD", amount: "12.345" })).words(), /<button>Pay/);
	assert.deepEqual([placesOf("USD"), placesOf("JPY"), placesOf("KWD")], [2, 0, 3]);
});

test("in a sandbox everything works and is called a test", async () => {
	const { service, press, look, words, paid, alerts, db, order } = await paying({}, TEST_KEY);
	assert.match(await words(), /This is a test: no money moves/);
	await press();
	service.pays();
	await look();
	assert.equal((await paid())[0].source, "stripe-test");
	assert.match(alerts()[0], /test in a sandbox/);
	await dropPayment(db, order, (await paid())[0].id, ACTOR, NOW);
	await look(NOW + 60);
	assert.equal((await paid()).length, 0, "a test that was removed stays gone");
	await save(db, "orders", order, { amount: "10" }, ACTOR, NOW);
});

test("money in another currency than the order's isn't counted on it, and the operator hears of it", async () => {
	const { service, press, look, paid, its, alerts } = await paying();
	await press();
	service.pays({ currency: "eur" });
	await look();
	assert.deepEqual([(await paid()).length, (await its()).received], [0, 0]);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0], /in USD now, so the payment isn’t counted on it/);
});

test("a fault of Stripe's own passes, and is no reason to doubt the order", async () => {
	for (const busy of [429, 500, 503]) {
		const { service, press, db, order } = await paying();
		service.busy = busy;
		assert.equal((await press()).status, 503);
		assert.notEqual((await attemptsOf(db, order))[0].status, "failed", `${busy}: only what Stripe refuses for good has failed`);
		service.busy = 0;
		assert.equal((await press()).status, 200);
	}
});

test("a part of the price says that a draft goes live only where it does", async () => {
	const terms = { status: "draft", prepaid: true, deposit: true, parts: "2027-01-15 250.50\n2027-02-15 1000" };
	/** The first part is paid after the operator changed the order. */
	const said = async (more: Values) => {
		const its = await paying(terms);
		await its.press();
		await add(its.db, "orders", more, its.order);
		its.service.pays();
		await its.look();
		assert.match(its.alerts().at(-1) ?? "", /\$1,000\.00 is still owed/);
		return [/enough for it to go live/.test(its.alerts().at(-1) ?? ""), (await its.its()).status];
	};
	assert.deepEqual(await said({}), [true, "authorized"]);
	assert.deepEqual(await said({ status: "authorized" }), [false, "authorized"], "it runs already");
	assert.deepEqual(await said({ prepaid: false }), [false, "draft"], "the operator authorizes it");
	assert.deepEqual(await said({ deposit: false }), [false, "draft"], "all of it comes first");
	assert.deepEqual(await said({ held_until: "2027-01-09" }), [false, "draft"], "its days are free again");
});
