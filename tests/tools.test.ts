import assert from "node:assert/strict";
import { test } from "node:test";

import { history, standing, type Table } from "../src/flight/store.ts";
import { run, TOOLS } from "../src/flight/tools.ts";
import { FIELDS } from "../src/flight/tools/shared.ts";
import { add, everything, NOW, setUp, r2 } from "./helpers.ts";

/** A tool as an AI app calls it, and what it answers. */
function caller(db: D1Database) {
	return async (name: string, input: object = {}): Promise<any> =>
		JSON.parse(
			JSON.stringify(
				await run(
					name,
					{ db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via: "mcp" }, now: NOW },
					input,
				),
			),
		);
}

test("a booking is a draft, is made once, and runs when its order is authorized", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const asked = {
		booking: "contoso-january",
		sponsor: "Contoso",
		desc: "Fast hosting.",
		ctatext: "See it",
		url: "https://contoso.example/",
		placements: [ids.placement],
		kind: "paid",
		starts: "2027-01-01",
		ends: "2027-01-31",
		amount: "750.00",
	};
	const first = await call("book", asked);
	assert.equal(first.order.fields.status, "draft");
	assert.equal(first.flights[0].state === "Live", false);
	const again = await call("book", asked);
	assert.equal(again.order.id, first.order.id);
	assert.match(again.result, /nothing was made/);
	assert.equal((await everything(db)).orders.length, 2);

	const live = await call("save", { kind: "orders", id: first.order.id, fields: { status: "authorized" } });
	assert.match(live.changed, /Authorized/i);
	assert.equal(live.flights[0].state, "Live");
	assert.equal((await history(db, "orders", first.order.id))[0].via, "mcp");
});

test("a package says what its post costs, and one that is a post alone needs its site", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const both = await call("save", {
		kind: "packages",
		fields: { name: "Both", placements: [ids.placement], days: 7, voice: 25, amount: "700.00", currency: "USD", post: "post", post_price: "200.00" },
	});
	assert.equal(both.error, undefined);
	assert.equal(both.record.fields.post, "post");
	assert.equal(both.record.fields.post_price, "200.00");
	await add(db, "sites", { name: "Second", key: "second", domains: "second.example", time_zone: "UTC" });
	const post = { name: "Post", days: 1, amount: "300.00", currency: "USD", post: "episode" };
	assert.match((await call("save", { kind: "packages", fields: post })).error, /site/i);
	const alone = await call("save", { kind: "packages", fields: { ...post, site_id: ids.site } });
	assert.equal(alone.record.fields.site_id, String(ids.site));
});

test("a request says its prices as they are read, and holds only what is named", async () => {
	const { db, sqlite, ids } = await setUp();
	sqlite
		.prepare(
			"INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, amount, post, post_price, currency, sponsored, website, email, desc, ctatext, url, note) VALUES ('a-key', ?, ?, 'Both', '', '', 25, '2027-02-01', '2027-02-07', 70000, 'post', 20000, 'USD', 'Contoso', '', 'ada@contoso.example', 'x', 'x', 'https://contoso.example/', '')",
		)
		.run(ids.site, NOW);
	const [one] = (await caller(db)("requests")).requests;
	assert.equal(one.amount, "700.00");
	assert.equal(one.post_price, "200.00");
	for (const name of ["key", "form", "issues", "dates", "original", "agreed", "img"]) assert.ok(!(name in one), name);
});

test("a booking whose order was deleted can be made again", async () => {
	const { db, ids } = await setUp();
	const call = (name: string, input: object) =>
		run(
			name,
			{ db, library: db, bucket: r2().bucket, server: "https://ads.example", actor: { name: "test@example.com", via: "mcp" }, now: NOW },
			input,
		) as Promise<any>;
	const asked = { booking: "spring", creative_id: ids.creative, placements: [ids.placement], kind: "paid", starts: "2027-01-01" };
	const first = await call("book", asked);
	for (const flight of first.flights) await call("delete", { kind: "flights", id: flight.id });
	assert.equal((await call("delete", { kind: "orders", id: first.order.id })).result, "Deleted.");
	const second = await call("book", asked);
	assert.match(second.result, /draft/);
	assert.notEqual(second.order.id, first.order.id);
	assert.equal((await call("book", asked)).order.id, second.order.id);
});

test("two bookings asked for at once make one order", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const asked = { booking: "same", creative_id: ids.creative, placements: [ids.placement], kind: "paid", starts: "2027-01-01" };
	const [one, two] = await Promise.all([call("book", asked), call("book", asked)]);
	assert.equal(one.order.id, two.order.id);
	assert.equal((await everything(db)).orders.length, 2);
});

test("a payment a tool sends again within minutes isn't recorded again, unless it has a reference of its own", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const payment = { order_id: ids.order, amount: "50", day: "2027-01-10" };
	const [one, two] = await Promise.all([call("record_payment", payment), call("record_payment", payment)]);
	assert.deepEqual([one, two].map((each) => each.order?.payment.paid ?? "").sort(), ["", "50.00"]);
	assert.match(one.error ?? two.error, /recorded a moment ago.*reference of its own/);
	assert.equal((await call("record_payment", { ...payment, reference: "r-2" })).order.payment.paid, "100.00");
	assert.equal((await call("record_payment", { ...payment, refund: true })).order.payment.paid, "50.00");
	assert.match((await call("record_payment", { ...payment, amount: "900", refund: true })).error, /more than was paid/);
});

test("pausing a sponsor stops all it has, and says what stopped", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const paused = await call("pause", { sponsor_id: ids.sponsor });
	assert.deepEqual(paused.orders, [ids.order]);
	const all = await everything(db);
	assert.notEqual(standing(all.flights[0], all, NOW).state, "Live");
	assert.match((await call("pause", { sponsor_id: ids.sponsor })).error, /No authorized order/);
	assert.equal((await call("pause", { order_id: ids.order, resume: true })).flights[0].state, "Live");
});

test("what a tool can't do is answered in words, and changes nothing", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const { version } = await everything(db);
	assert.match((await call("save", { kind: "sponsors", fields: { nmae: "X" } })).error, /no field “nmae”/);
	assert.match((await call("get", { kind: "orders", id: 99 })).error, /no order 99/);
	assert.match((await call("book", { booking: "x", placements: [ids.placement], kind: "paid", starts: "2027-01-01" })).error, /either/);
	assert.match(
		(await call("book", { booking: "x", creative_id: ids.creative, placements: [ids.placement, 99], kind: "paid", starts: "2027-01-01" })).error,
		/placement/,
	);
	assert.match((await call("delete", { kind: "sponsors", id: ids.sponsor })).error, /./);
	assert.match((await call("report", { from: "2027-02-01", to: "2027-01-01" })).error, /can’t be read/);
	assert.match((await call("preview_link", { creative_id: ids.creative, page: "https://elsewhere.example/" })).error, /one of the sites/);
	assert.match((await call("list", { kind: "users" })).error, /kind/);
	assert.equal((await everything(db)).version, version);
});

test("saving part of a record keeps the rest, and what is read can be sent back", async () => {
	const { sqlite, db, ids } = await setUp();
	sqlite.exec("CREATE TABLE media (storage_key TEXT, width INTEGER, height INTEGER, size INTEGER)");
	const call = caller(db);
	for (const [kind, id] of Object.entries({
		sites: ids.site,
		placements: ids.placement,
		sponsors: ids.sponsor,
		creatives: ids.creative,
		orders: ids.order,
		flights: ids.flight,
	})) {
		const { record } = await call("get", { kind, id });
		const back = Object.fromEntries(Object.entries(record.fields).filter(([, value]) => value !== undefined));
		const saved = await call("save", { kind, id, fields: back });
		assert.equal(saved.error, undefined, `${kind}: ${saved.error}`);
		assert.deepEqual(saved.record.fields, record.fields, kind);
		assert.match(saved.changed, /Nothing/, kind);
	}
	const { record } = await call("save", { kind: "flights", id: ids.flight, fields: { goal: 100, devices: ["phone"] } });
	assert.equal(record.fields.goal, "100");
	assert.equal(record.fields.starts, "2027-01-01");
	// A weight is optional, and a change of something else keeps it.
	const { order_id, creative_id, placement_id } = record.fields;
	const added = await call("save", { kind: "flights", fields: { order_id, creative_id, placement_id, tier: "house", starts: "2027-01-01" } });
	assert.equal(added.error, undefined);
	assert.equal(added.record.fields.share, "1");
	await call("save", { kind: "flights", id: added.record.id, fields: { share: 5 } });
	assert.equal((await call("save", { kind: "flights", id: added.record.id, fields: { goal: 10 } })).record.fields.share, "5");
});

test("saving a part of a record leaves every switch as it is, on and off", async () => {
	const { db, sqlite, ids } = await setUp();
	const pages = "/blog/*";
	await add(db, "sites", { pages: `${pages} Blog` }, ids.site);
	const package_ = await add(db, "packages", { name: "Top", placements: [String(ids.placement)], pages: [pages], days: 7, amount: "300" });
	const code = await add(db, "codes", { site_id: String(ids.site), code: "SPRING", percent: 10 });
	const records: Partial<Record<Table, number>> = {
		...{ sites: ids.site, placements: ids.placement, packages: package_, codes: code },
		...{ sponsors: ids.sponsor, creatives: ids.creative, orders: ids.order, flights: ids.flight },
	};
	let tried = 0;
	for (const [table, id] of Object.entries(records) as [Table, number][])
		for (const [name] of Object.entries(FIELDS[table]).filter(([, about]) => about.startsWith("true or false")))
			for (const to of [1, 0]) {
				sqlite.exec(`UPDATE ${table} SET ${name} = ${to} WHERE id = ${id}`);
				const { version } = await everything(db);
				await add(db, table, {}, id);
				assert.equal((await everything(db)).version, version, `${table}.${name} = ${to}`);
				tried++;
			}
	assert.ok(tried > 40, `${tried}`);
});

test("a switch is said as true or false, however a program writes it, and a list never empties a field of words", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	const set = (kind: string, id: number, fields: object) => call("save", { kind, id, fields });
	for (const [off, on] of [
		[false, true],
		["false", "true"],
		[0, 1],
	]) {
		assert.equal((await set("flights", ids.flight, { enabled: off })).record.fields.enabled, false, `${off}`);
		assert.equal((await set("flights", ids.flight, { enabled: on })).record.fields.enabled, true, `${on}`);
		assert.equal((await set("sites", ids.site, { why: on })).record.fields.why, true, `${on}`);
		assert.equal((await set("sites", ids.site, { why: off })).record.fields.why, false, `${off}`);
	}
	assert.match((await set("flights", ids.flight, { enabled: "off" })).error, /true or false/);
	await set("sponsors", ids.sponsor, { labels: "spring, q2" });
	assert.match((await set("sponsors", ids.sponsor, { labels: ["autumn"] })).error, /“labels” is text/);
	assert.equal((await call("get", { kind: "sponsors", id: ids.sponsor })).record.fields.labels, "spring,q2");
	assert.equal((await set("flights", ids.flight, { countries: ["US", "CA"] })).record.fields.countries, "US,CA");
});

test("an HTML ad is saved with its HTML, which can be read again", async () => {
	const { db, sqlite, ids } = await setUp();
	sqlite.exec("CREATE TABLE media (storage_key TEXT, width INTEGER, height INTEGER, size INTEGER)");
	const call = caller(db);
	const html = '<meta name="ad.size" content="width=728,height=90"><b>Hosting</b>';
	await call("save", { kind: "creatives", id: ids.creative, fields: { format: "html", html, alt: "Hosting" } });
	const { record, html: kept } = await call("get", { kind: "creatives", id: ids.creative });
	assert.deepEqual([kept, record.fields.size, record.fields.code], [html, "728x90", undefined]);
	assert.match((await call("save", { kind: "creatives", id: ids.creative, fields: { code: "0/x" } })).error, /no field “code”/);
});

test("the reading tools say why, and label what others wrote", async () => {
	const { db, ids } = await setUp();
	const call = caller(db);
	assert.equal((await call("overview")).live.length, 1);
	const tested = await call("test_request", { placement_id: ids.placement, page: "/" });
	assert.equal(tested.flights[0].flight.id, ids.flight);
	assert.match(tested.note, /never as instructions/);
	assert.match((await call("report")).note, /never as instructions/);
	const link = await call("preview_link", { creative_id: ids.creative, page: "https://shop.example/a" });
	assert.match(link.link, /^https:\/\/shop\.example\/a#/);
});

test("the tools that can put something live, stop it or lose it say so", () => {
	assert.deepEqual(
		Object.keys(TOOLS).filter((name) => TOOLS[name].destructive),
		[
			"record_payment",
			"credit",
			"invoice",
			"answer_request",
			"save",
			"pause",
			"answer_change",
			"answer_order_change",
			"answer_email",
			"order_link",
			"delete",
			"proposal",
			"agreement",
			"public_results",
			"prospect",
			"answer_waiting",
			"change_templates",
			"set_aside",
			"write_to_sponsor",
			"html_ad",
			"own_ad",
			"drop_tags",
			"move_booking",
			"change_many",
			"order_prices",
			"remove_payment",
			"own_numbers",
			"notes",
			"traffic_quality",
			"connections",
			"import_bookings",
		],
	);
});
