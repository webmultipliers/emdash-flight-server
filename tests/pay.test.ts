/** Paying through Stripe, against a stand-in that answers as Stripe's API reference says. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { payments, dropPayment, recordPayment, renew } from "../src/flight/billing.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { deals } from "../src/flight/deals.ts";
import { linksOf } from "../src/flight/links.ts";
import { attemptsOf, connectPay, disconnectPay, lookForPayments, payAccount } from "../src/flight/pay.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { history, remove, save, type Values } from "../src/flight/store.ts";
import { placesOf } from "../src/flight/stripe.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";
const KEY = `rk_live_${"a".repeat(24)}`;
const TEST_KEY = `rk_test_${"b".repeat(24)}`;
type Row = Record<string, unknown>;

/** Stripe, as far as this server sees it. */
function stripe() {
	const sessions = new Map<string, Row>();
	const events: Row[] = [];
	const calls: { method: string; path: string; body: Record<string, string>; headers: Record<string, string> }[] = [];
	const it = {
		sessions,
		events,
		calls,
		/** The permissions the key lacks, by the start of a path. */
		denied: [] as string[],
		down: false,
		unknown: false,
		small: false,
		happened: (type: string, object: Row, created = NOW) => void events.unshift({ id: `evt_${events.length}`, type, created, data: { object: { ...object } } }),
		/** The sponsor pays on the page that was opened last. */
		pays: (more: Row = {}, type = "checkout.session.completed", created = NOW) => {
			const session = [...sessions.values()].at(-1) as Row;
			Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: `pi_${sessions.size}`, url: null, ...more });
			it.happened(type, session, created);
			return session;
		},
		send: async (url: string, init: RequestInit): Promise<Response> => {
			const { pathname, searchParams } = new URL(url);
			const path = pathname.slice("/v1/".length);
			const body = Object.fromEntries(new URLSearchParams(String(init.body ?? "")));
			calls.push({ method: String(init.method), path, body, headers: init.headers as Record<string, string> });
			const wrong = (status: number, code = "") => Response.json({ error: { code, message: "No." } }, { status });
			if (it.down) throw new TypeError("fetch failed");
			if (it.unknown) return wrong(401);
			if (it.denied.some((one) => path.startsWith(one))) return wrong(403);
			if (path === "checkout/sessions") {
				if (it.small) return wrong(400, "amount_too_small");
				const id = `cs_live_${sessions.size + 1}`;
				const session = {
					...{ id, status: "open", payment_status: "unpaid", payment_intent: null, url: `https://checkout.stripe.com/c/pay/${id}` },
					...{ client_reference_id: body.client_reference_id, amount_total: Number(body["line_items[0][price_data][unit_amount]"]) },
					currency: body["line_items[0][price_data][currency]"],
				};
				sessions.set(id, session);
				return Response.json(session);
			}
			const [, , id, verb] = path.split("/");
			if (path.startsWith("checkout/sessions/")) {
				const session = sessions.get(id);
				if (!session) return wrong(404, "resource_missing");
				if (verb === "expire") {
					if (session.status !== "open") return wrong(400);
					Object.assign(session, { status: "expired", url: null });
				}
				return Response.json(session);
			}
			if (path === "events") {
				const list = events.filter((one) => Number(one.created) >= Number(searchParams.get("created[gte]") ?? 0));
				const from = searchParams.get("starting_after") ? list.findIndex((one) => one.id === searchParams.get("starting_after")) + 1 : 0;
				const size = Math.min(2, Number(searchParams.get("limit")));
				return Response.json({ data: list.slice(from, from + size), has_more: list.length > from + size });
			}
			return Response.json({ data: [], has_more: false });
		},
	};
	return it;
}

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
	assert.equal(deals(await everything(db), "2027-01-10")[0].waits, "", "it is the sponsor's turn");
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
	const { service, press, look, paid, its, words, alerts } = await paying();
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
		const { service, press, look, paid } = await paying({ currency, amount });
		await press();
		assert.equal(service.calls.find((one) => one.path === "checkout/sessions")?.body["line_items[0][price_data][unit_amount]"], asked, currency);
		service.pays();
		await look();
		assert.equal((await paid())[0].amount, units, currency);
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
