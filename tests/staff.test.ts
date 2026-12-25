/** People who aren't administrators: what each job sees and changes, and that a site they don't work on stays out of it. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { type Mailer, sendAlerts } from "../src/flight/alerts.ts";
import { propose } from "../src/flight/proposals.ts";
import { forget, save, type Values } from "../src/flight/store.ts";
import { everything, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

const REAL = Math.floor(Date.now() / 1000);
const day = (from: number) => new Date((REAL + from * 86400) * 1000).toISOString().slice(0, 10);
const BY = { name: "ada@example.com", via: "screen" } as const;
type Answer = { blocks: { type: string; text?: string }[]; toast?: { type: string; message: string } };

/** Two sites. Everything on the second one has SECRET in it. */
async function two() {
	const records = await setUp();
	const { db, sqlite } = records;
	sqlite.exec(`
		CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT);
		CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);
		INSERT INTO users (id, name, email, role) VALUES ('ada', 'Ada', 'ada@example.com', 50), ('sam', 'Sam', 'sam@example.com', 20), ('kim', '', 'kim@example.com', 10);
	`);
	const put = (table: Parameters<typeof save>[1], values: Values, id: number | null = null) => save(db, table, id, values, BY, REAL);
	await put("orders", { ...records.orderValues, starts: day(-5), ends: day(20) }, records.order);
	const site = await put("sites", { name: "SECRET site", key: "other", domains: "secret.example", time_zone: "UTC" });
	const placement = await put("placements", { site_id: site, name: "SECRET spot", key: "spot" });
	const sponsor = await put("sponsors", { name: "SECRET sponsor", contact: "SECRET <boss@secret.example>", notes: "SECRET notes" });
	const creative = await put("creatives", {
		sponsor_id: sponsor,
		sponsored: "SECRET",
		desc: "SECRET words",
		ctatext: "SECRET",
		url: "https://secret.example/",
	});
	const order = await put("orders", { ...records.orderValues, sponsor_id: sponsor, name: "SECRET deal", starts: day(-5), ends: day(20) });
	const flight = await put("flights", { ...records.flightValues, order_id: order, creative_id: creative, placement_id: placement });
	const mention = await put("mentions", { order_id: order, kind: "post", site_id: site, name: "SECRET post", day: day(4), creative_id: creative });
	const packaged = await put("packages", { site_id: site, name: "SECRET package", placements: [String(placement)], days: 7, amount: "10", currency: "USD" });
	const prospect = await put("prospects", { site_id: site, name: "SECRET lead", contact: "SECRET <lead@secret.example>", pitch: "SECRET pitch", next: day(0) });
	sqlite.exec(`
		INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status)
			VALUES ('k', ${site}, 1, 'SECRET', '${placement}', '', 0, '${day(1)}', '${day(7)}', 'USD', 'SECRET asker', '', 'a@secret.example', 'SECRET', 'x', 'https://secret.example/', '', 'new');
		INSERT INTO waitlist (site_id, package_id, starts, ends, email, at, freed) VALUES (${site}, ${packaged}, '${day(3)}', '${day(9)}', 'wait@secret.example', 1, 1);
		INSERT INTO proposals (site_id, package_id, key, sponsor, price, ends, words, at) VALUES (${site}, ${packaged}, 'SECRET key', 'SECRET prospect', '$1', '${day(9)}', '{}', 1);
		INSERT INTO agreement_asks (order_id, site_id, publisher, sponsor, at) VALUES (${order}, ${site}, 'SECRET publisher', 'SECRET business', 1);
		INSERT INTO agreements (order_id, words, hash, deal, name, at) VALUES (${order}, '{}', 'SECRET hash', '', 'SECRET signer', 1);
		INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES ('l', 'live', ${order}, ${site}, 1, 'boss@secret.example', 'SECRET subject', 'SECRET', 'draft', 0);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('${day(-1)}', ${placement}, ${flight}, ${site}, ${creative}, 777777), ('${day(-1)}', ${records.placement}, ${records.flight}, ${records.site}, ${records.creative}, 5);
		INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES ('${day(-1)}', ${site}, ${flight}, 'bot', 777777);
		INSERT INTO order_changes (order_id, at, kind, voice, was, status, reply) VALUES (${order}, 1, 'share', 77, 40, 'new', 'SECRET');
		INSERT INTO ad_answers (creative_id, order_id, at, status, ad, note, reply) VALUES (${creative}, ${order}, 1, 'new', '{}', 'SECRET', '');
	`);
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<Answer> };
	const as = (id: string, role: number) => {
		const send = (input: object) =>
			route.handler({ input, user: { id, role, email: `${id}@example.com` }, request: { url: "https://ads.example/_emdash/api" } });
		return {
			visit: (view: string, id?: number | "new", given?: object) => send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } }),
			press: (action_id: string, value?: unknown) => send({ type: "block_action", action_id, value }),
			submit: (action_id: string, values: object = {}) => send({ type: "form_submit", action_id, values }),
		};
	};
	const job = (name: string, sites: number[] | "all" = [records.site]) =>
		as("ada", 50).submit("staff:sam", { job: name, ...(sites === "all" ? { all: true } : { sites: sites.map(String) }) });
	const theirs = {
		sites: site,
		placements: placement,
		sponsors: sponsor,
		creatives: creative,
		orders: order,
		flights: flight,
		mentions: mention,
		packages: packaged,
		prospects: prospect,
	};
	return { ...records, theirs, ada: as("ada", 50), sam: as("sam", 20), job, put };
}
/** Everything that is stored, to see whether anything changed. */
const stored = async (db: D1Database) => JSON.stringify(await everything(db));

const VIEWS = [
	"overview",
	"requests",
	"deals",
	"letters",
	"availability",
	"orders",
	"flights",
	"creatives",
	"prospects",
	"sponsors",
	"mentions",
	"placements",
	"packages",
	"sites",
	"test",
	"trial",
	"reports",
	"activity",
	"templates",
	"backup",
	"connections",
	"claude",
	"staff",
	"accounts",
	"version",
];
const MINE = ["sites", "placements", "sponsors", "creatives", "orders", "flights"] as const;

test("someone without a job sees and changes nothing", async () => {
	const { sam, db, order, job, ada } = await two();
	const before = await stored(db);
	for (const view of VIEWS) assert.match(JSON.stringify(await sam.visit(view)), /You don’t have a job here yet/);
	await sam.press("pause", order);
	await sam.submit("staff:sam", { job: "manage", all: true });
	assert.equal(await stored(db), before);

	assert.equal((await job("sell")).toast?.type, "success");
	assert.doesNotMatch(JSON.stringify(await sam.visit("orders")), /You don’t have a job/);
	assert.match(JSON.stringify(await ada.visit("staff")), /sam@example.com: Sell and book, Shop/);
	await job("");
	assert.match(JSON.stringify(await sam.visit("orders")), /You don’t have a job/);
});

test("nobody sees anything of a site they don't work on", async () => {
	const { sam, ada, job, theirs, ids, db } = await two();
	assert.match(JSON.stringify((await ada.visit("orders")).blocks), /SECRET/);
	for (const name of ["read", "sell", "manage"]) {
		await job(name);
		for (const view of VIEWS) {
			const said = JSON.stringify(await sam.visit(view));
			assert.doesNotMatch(said, /SECRET|secret\.example|777,?777/, `${name}: ${view}`);
			assert.doesNotMatch(
				JSON.stringify(await sam.visit(view, undefined, { search: "secret", sponsor: String(theirs.sponsors), placement: String(theirs.placements) })),
				/SECRET|777/,
			);
			assert.doesNotMatch(JSON.stringify(await sam.visit(view, "new", { sponsor_id: String(theirs.sponsors), order_id: String(theirs.orders) })), /SECRET/);
		}
		for (const [view, id] of [...Object.entries(theirs), ["requests", 1], ["letters", 1]] as [string, number][])
			assert.doesNotMatch(JSON.stringify(await sam.visit(view, id)), /SECRET|secret\.example/, `${name}: ${view} ${id}`);
		assert.doesNotMatch(JSON.stringify(await sam.press("find", { words: "secret" })), /SECRET|secret\.example/, `${name}: find`);
		for (const [table, id] of Object.entries(theirs).filter(([view]) => ["orders", "flights", "creatives", "sponsors"].includes(view)) as [string, number][]) {
			const given = { ids: String(id), all: "1", do: table === "flights" ? "off" : "tag", label: "x" };
			const before = await stored(db);
			assert.doesNotMatch(JSON.stringify(await sam.visit(table, "many" as "new", given)), /SECRET|secret\.example/, `${name}: many ${table}`);
			await sam.submit(`many:${table}:${id}`, given);
			await sam.press("many-do", { view: table, given, seen: 1e9 });
			assert.equal(await stored(db), before, `${name}: many ${table}`);
		}
		for (const view of MINE) assert.match(JSON.stringify(await sam.visit(view, ids[view.slice(0, -1) as keyof typeof ids])), /Shop|Northwind/, view);
		for (const view of ["backup", "connections", "claude", "staff", "accounts", "version"]) assert.equal((await sam.visit(view)).blocks[0].text, "Overview");
	}
	assert.match(JSON.stringify(await sam.visit("reports")), /"served":"5"|"value":"5"/);
});

test("nobody changes anything of a site they don't work on", async () => {
	const { sam, db, job, theirs, orderValues, flightValues, creative, order, placement, sponsor } = await two();
	await job("manage");
	const before = await stored(db);
	const about = (view: keyof typeof theirs) => ({ view, id: theirs[view] });
	const tries: [string, () => Promise<Answer>][] = [
		...(Object.keys(theirs) as (keyof typeof theirs)[]).flatMap((view): [string, () => Promise<Answer>][] => [
			[`save ${view}`, () => sam.submit(`save:${view}:${theirs[view]}`, { name: "Mine now", notes: "x", enabled: false })],
			[`delete ${view}`, () => sam.press("delete", about(view))],
		]),
		...["archive", "bring-back"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, about("sponsors"))]),
		...["pause", "resume"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, theirs.orders)]),
		...["link-new", "link-off"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, { id: theirs.orders, kind: "results" })]),
		["notice", () => sam.submit(`notice:orders:${theirs.orders}`, { about: "None" })],
		["figure", () => sam.submit(`figure:orders:${theirs.orders}:new`, { name: "Views", number: "5", starts: day(-2), ends: day(-1), source: "x" })],
		...["show-ask", "show-off"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, { id: theirs.orders })]),
		["figure-off", () => sam.press("figure-off", { id: theirs.orders, figure: 1 })],
		...["teller-new", "teller-off"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, { id: theirs.orders })]),
		["payment", () => sam.submit(`payment:orders:${theirs.orders}`, { amount: "5", day: day(0) })],
		["payment-off", () => sam.press("payment-off", { id: theirs.orders, payment: 1 })],
		["credit", () => sam.submit(`credit:sponsors:${theirs.sponsors}`, { amount: "5", currency: "USD", why: "x" })],
		["credit for an order", () => sam.submit(`credit:orders:${theirs.orders}`, { amount: "5", why: "x" })],
		["credit-use", () => sam.submit(`credit-use:orders:${theirs.orders}`, { amount: "5" })],
		["prices", () => sam.submit(`prices:orders:${theirs.orders}`, { [`flight-${theirs.flights}`]: "5" })],
		["invoice", () => sam.submit(`invoice:orders:${theirs.orders}`, { due: "2027-02-01" })],
		["invoice-note", () => sam.submit(`invoice-note:orders:${theirs.orders}:1`, { amount: "5", note: "x" })],
		["invoice-new", () => sam.press("invoice-new", { id: theirs.orders, invoice: 1 })],
		["invoice-off", () => sam.press("invoice-off", { id: theirs.orders, invoice: 1 })],
		["credit-back", () => sam.press("credit-back", { id: theirs.orders })],
		["credit-end", () => sam.press("credit-end", { id: theirs.sponsors, credit: 1 })],
		["renew", () => sam.submit(`renew:orders:${theirs.orders}`, { starts: day(30) })],
		["preview", () => sam.submit(`preview:${theirs.creatives}`, { page: "https://shop.example/" })],
		["preview-off", () => sam.press("preview-off", theirs.creatives)],
		["pick", () => sam.submit(`pick:${theirs.placements}`, { page: "https://secret.example/" })],
		["pick-use", () => sam.press("pick-use", { id: theirs.placements, seen: "" })],
		["advertise", () => sam.press("advertise", { id: theirs.placements, from: "placements" })],
		...["open-page", "steps-hide", "steps-show"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, theirs.sites)]),
		["pick-drop", () => sam.press("pick-drop", theirs.placements)],
		["move", () => sam.press("move", { id: theirs.flights, starts: day(2), ends: day(9), seen: 1e9, sure: true })],
		["ads", () => sam.submit(`ads:flights:${theirs.flights}`, { add: String(creative) })],
		["change", () => sam.submit("change:leave:1", { reply: "No" })],
		["amend", () => sam.submit(`amend:use:${theirs.orders}:1`, { price: "0" })],
		["change-use", () => sam.press("change-use", { id: creative, change: 1 })],
		["choose", () => sam.submit("choose:versions:1:1", { use: ["1"], reply: "" })],
		["talk", () => sam.submit(`talk:creatives:${theirs.creatives}`, { words: "Hello" })],
		["redeemed", () => sam.submit(`redeemed:creatives:${theirs.creatives}`, { redeemed: "5" })],
		["take", () => sam.submit(`take:sponsors:${theirs.sponsors}`, { pictures: ["1"] })],
		["link-again", () => sam.press("link-again", theirs.creatives)],
		["letter", () => sam.submit("letter:send:1", { address: "me@example.com", subject: "x", text: "x" })],
		["letter-skip", () => sam.press("letter-skip", 1)],
		["answer", () => sam.submit("answer:book:1", { sponsor: "new" })],
		["decline", () => sam.submit("answer:decline:1")],
		["several", () => sam.submit("answer:several:all", { requests: ["1"] })],
		["offered", () => sam.press("offered", 1)],
		["unlist", () => sam.submit("unlist", { waiting: ["1"] })],
		...(["packages", "orders"] as const).map((view): [string, () => Promise<Answer>] => [
			`propose from ${view}`,
			() => sam.submit(`propose:${view}:${theirs[view]}`, { sponsor: "x", starts: day(1), ends: day(9) }),
		]),
		["agree", () => sam.submit(`agree:orders:${theirs.orders}`, { publisher: "x", sponsor: "y" })],
		["touch", () => sam.submit(`touch:prospects:${theirs.prospects}`, { said: "x", next: day(9) })],
		["enlist", () => sam.press("enlist", theirs.prospects)],
		["agree-stop", () => sam.press("agree-stop", theirs.orders)],
		["propose from something else", () => sam.submit("propose:sites:1", { sponsor: "x", starts: day(1), ends: day(9) })],
		...["new", "off", "drop"].map((verb): [string, () => Promise<Answer>] => [
			`proposal-${verb}`,
			() => sam.press(`proposal-${verb}`, { ...about("packages"), proposal: 1 }),
		]),
		["their proposal through an order", () => sam.press("proposal-off", { view: "orders", id: order, proposal: 1 })],
		["delete request", () => sam.press("delete", { view: "requests", id: 1 })],
		["no record", () => sam.press("delete", { view: "orders", id: 1.5 })],
		// Their own forms, with something of the other site in them.
		["their sponsor", () => sam.submit("save:orders:new", { ...orderValues, sponsor_id: String(theirs.sponsors) })],
		["their placement", () => sam.submit("save:flights:new", { ...flightValues, placement_id: String(theirs.placements) })],
		["their order", () => sam.submit("save:flights:new", { ...flightValues, order_id: String(theirs.orders) })],
		["their ad", () => sam.submit("save:flights:new", { ...flightValues, creative_id: String(theirs.creatives) })],
		["their ad in turns", () => sam.submit("save:flights:new", { ...flightValues, more: `${theirs.creatives}:1` })],
		["their site", () => sam.submit("save:placements:new", { site_id: String(theirs.sites), name: "x", key: "x" })],
		[
			"a post on their site",
			() =>
				sam.submit("save:mentions:new", {
					order_id: String(order),
					kind: "post",
					site_id: String(theirs.sites),
					name: "x",
					day: day(4),
					creative_id: String(creative),
				}),
		],
		[
			"book there",
			() => sam.submit("book", { creative_id: String(creative), kind: "paid", share: 1, starts: day(1), placements: [String(theirs.placements)] }),
		],
		[
			"book their ad",
			() => sam.submit("book", { creative_id: String(theirs.creatives), kind: "paid", share: 1, starts: day(1), placements: [String(placement)] }),
		],
		[
			"book by name",
			() =>
				sam.submit("book", {
					sponsored: "SECRET sponsor",
					desc: "x",
					ctatext: "x",
					url: "https://x.example/",
					kind: "paid",
					share: 1,
					starts: day(1),
					placements: [String(placement)],
				}),
		],
		// What only an administrator does, on any site.
		...["key-new", "test-ad", "archive-old"].map((verb): [string, () => Promise<Answer>] => [verb, () => sam.press(verb, { keep: false })]),
		["forget", () => sam.press("forget", sponsor)],
		["a site", () => sam.submit("save:sites:new", { name: "x", key: "x", domains: "x.example", time_zone: "UTC" })],
		["a connection", () => sam.submit("connect:read:new", { name: "Mine", covers: ["orders"] })],
		["a Stripe account", () => sam.submit("stripe", { key: `rk_test_${"a".repeat(24)}` })],
		["a share", () => sam.submit("share", { of: `placement:${theirs.placements}`, name: "Sam", percent: "100", starts: day(30) })],
		["accounts", () => sam.submit("books", { program: "xero" })],
		["no name", () => sam.press("payee-forget", 1)],
		["no Stripe account", () => sam.press("stripe-off", 1)],
		...["test", "on", "off", "key", "delete"].map((verb): [string, () => Promise<Answer>] => [`connect-${verb}`, () => sam.press(`connect-${verb}`, 1)]),
		["what a file from another ad server becomes", () => sam.submit("import:1", { time_zone: "UTC" })],
		...["now", "pictures", "drop", "undo"].map((verb): [string, () => Promise<Answer>] => [`import-${verb}`, () => sam.press(`import-${verb}`, 1)]),
		["a job", () => sam.submit("staff:sam", { job: "manage", all: true })],
		["check", () => sam.submit("check", { page: "https://shop.example/" })],
	];
	for (const [what, attempt] of tries) {
		const answer = await attempt();
		assert.equal(answer.toast?.type, "error", what);
		assert.doesNotMatch(JSON.stringify(answer.blocks), /SECRET/, what);
		assert.equal(await stored(db), before, what);
	}
});

test("each job does what it includes, and no more", async () => {
	const { sam, db, job, order, orderValues, sponsor, creative, placement, site, flight } = await two();
	const pack = await save(
		db,
		"packages",
		null,
		{ site_id: site, name: "Week", placements: [String(placement)], days: 7, amount: "10", currency: "USD" },
		BY,
		REAL,
	);
	const offer = { sponsor: "Contoso", starts: day(1), ends: day(9) };
	await propose(db, "packages", pack, offer, BY, REAL);
	const proposal = { view: "packages", id: pack, proposal: 2 };
	const parties = { publisher: "Us", sponsor: "Contoso Ltd" };
	await job("read");
	assert.doesNotMatch(JSON.stringify((await sam.visit("packages", pack)).blocks), /ads\.example\/proposal|Contoso/);
	assert.match(JSON.stringify((await sam.visit("deals")).blocks), /Contoso/);
	await save(db, "sites", site, { selling: true }, BY, REAL);
	const before = await stored(db);
	for (const view of VIEWS) {
		const drawn = JSON.stringify((await sam.visit(view)).blocks);
		assert.doesNotMatch(drawn, /"action_id":"(save|book|pause|archive|delete|answer|staff)/, view);
	}
	const inPlace = async () => JSON.stringify((await sam.visit("placements", placement)).blocks);
	assert.doesNotMatch(await inPlace(), /"action_id":"advertise"/);
	const screen = JSON.stringify((await sam.visit("orders", order)).blocks);
	assert.match(screen, /"type":"fields".*"label":"Kind","value":"Paid"/);
	assert.doesNotMatch(screen, /"type":"form"|Pause everywhere|ads\.example\/order/);
	for (const attempt of [
		() => sam.press("pause", order),
		() => sam.press("advertise", { id: placement, from: "placements" }),
		() => sam.submit(`propose:packages:${pack}`, offer),
		() => sam.press("proposal-new", proposal),
		() => sam.submit(`agree:orders:${order}`, parties),
		() => sam.submit(`save:orders:${order}`, { name: "x" }),
		() => sam.submit("save:sponsors:new", { name: "x" }),
		() => sam.press("delete", { view: "creatives", id: creative }),
		() => sam.press("move", { id: flight, starts: day(2), ends: "", seen: 1e9, sure: true }),
	])
		assert.equal((await attempt()).toast?.type, "error");
	assert.equal(await stored(db), before);

	await job("sell");
	assert.match(await inPlace(), /"action_id":"advertise"/);
	assert.match((await sam.press("advertise", { id: placement, from: "placements" })).toast?.message ?? "", /It shows from now on/);
	const made = await sam.submit("save:sponsors:new", { name: "New one" });
	assert.equal(made.toast?.message, "Added.");
	assert.match(JSON.stringify(await sam.visit("sponsors")), /New one/, "what someone adds is theirs to see before it is used");
	const booking = { creative_id: String(creative), kind: "paid", share: 1, starts: day(1), placements: [String(placement)] };
	assert.equal((await sam.submit("book", booking)).toast?.message, "Booked.");
	assert.equal((await sam.press("pause", order)).toast?.message, "Paused everywhere it runs.");
	assert.equal((await sam.submit(`save:orders:${order}`, { ...orderValues, name: "Renamed" })).toast?.message, "Saved.");
	assert.match((await sam.submit(`propose:packages:${pack}`, offer)).toast?.message ?? "", /ready to send/);
	assert.match(JSON.stringify((await sam.visit("packages", pack)).blocks), /ads\.example\/proposal/);
	assert.equal((await sam.press("proposal-off", proposal)).toast?.message, "That link no longer works.");
	assert.match((await sam.submit(`agree:orders:${order}`, parties)).toast?.message ?? "", /Send them the order link/);
	assert.match(JSON.stringify((await sam.visit("orders", order)).blocks), /Contoso Ltd/);
	assert.match((await sam.press("agree-stop", order)).toast?.message ?? "", /Nobody is asked/);
	assert.equal((await sam.submit(`save:packages:${pack}`, { name: "x" })).toast?.type, "error");
	const spot = { site_id: String(site), name: "Side", key: "side" };
	assert.equal((await sam.submit("save:placements:new", spot)).toast?.type, "error");
	assert.doesNotMatch(JSON.stringify((await sam.visit("placements")).blocks), /Add a placement/);

	await job("manage");
	assert.equal((await sam.submit("save:placements:new", spot)).toast?.message, "Added.");
	assert.equal((await sam.submit(`save:sites:${site}`, { name: "x" })).toast?.type, "error");
	assert.equal((await sam.press("forget", sponsor)).toast?.type, "error");
});

test("what is used on two sites is only read by someone of one", async () => {
	const { sam, db, job, put, order, sponsor, creative, flight, theirs, flightValues, orderValues } = await two();
	await put("flights", { ...flightValues, order_id: order, creative_id: creative, placement_id: theirs.placements });
	await job("sell");
	const before = await stored(db);
	for (const [view, id] of [
		["orders", order],
		["sponsors", sponsor],
		["creatives", creative],
	] as const) {
		const drawn = JSON.stringify(await sam.visit(view, id));
		assert.match(drawn, /also used on a site you don’t work on/, view);
		assert.doesNotMatch(drawn, /SECRET|"action_id":"save/, view);
		assert.equal((await sam.submit(`save:${view}:${id}`, { ...orderValues, name: "x" })).toast?.type, "error");
	}
	assert.match(String((await sam.press("pause", order)).toast?.message), /also used on a site/);
	assert.equal(await stored(db), before);

	// A flight of their own takes its order's days along, which the other site's flight has as well.
	const move = () => sam.press("move", { id: flight, starts: day(2), ends: day(40), seen: 1e9, sure: true });
	assert.match(String((await move()).toast?.message), /also used on a site/);
	assert.equal(await stored(db), before);

	await job("sell", "all");
	assert.equal((await sam.press("pause", order)).toast?.type, "success");
});

test("a sponsor's new picture goes in an ad only by someone of every site that shows it", async () => {
	const { sam, sqlite, db, job, put, order, sponsor, creative, theirs, flightValues, orderValues } = await two();
	// The order is only on this site, and its ad is on both.
	const other = await put("orders", { ...orderValues, sponsor_id: sponsor, starts: day(-5), ends: day(20) });
	await put("flights", { ...flightValues, order_id: other, creative_id: creative, placement_id: theirs.placements });
	sqlite.exec(
		`INSERT INTO order_changes (id, order_id, creative_id, at, kind, img, img_width, img_height, status) VALUES (50, ${order}, ${creative}, 1, 'picture', 'requests/x.png', 300, 200, 'new')`,
	);
	await job("sell");
	const before = await stored(db);
	assert.match(String((await sam.submit(`amend:use:${order}:50`)).toast?.message), /also used on a site/);
	assert.equal(await stored(db), before);
	assert.equal((await sam.submit(`amend:leave:${order}:50`)).toast?.type, "success", "leaving it as it is changes no ad");
});

test("a job is given by an administrator, for sites that are there", async () => {
	const { ada, job, sam, sqlite } = await two();
	assert.match(String((await job("sell", [])).toast?.message), /Choose their sites/);
	assert.match(String((await job("sell", [99])).toast?.message), /Choose their sites/);
	assert.match(String((await job("boss")).toast?.message), /Choose what they can do/);
	assert.match(String((await ada.submit("staff:ada", { job: "read", all: true })).toast?.message), /administrator can do everything/);
	assert.match(String((await ada.submit("staff:nobody", { job: "read", all: true })).toast?.message), /gone/);
	await job("sell");
	sqlite.exec("UPDATE staff SET job = 'boss'");
	assert.match(JSON.stringify(await sam.visit("orders")), /You don’t have a job/, "a job this version doesn't know gives nothing");
});

test("a booking moves on the calendar: a draft at once, a promised one when it is sure, and never over a newer change", async () => {
	const { ada, sam, db, job, put, flight, order, orderValues, flightValues } = await two();
	interface Drawn {
		type: string;
		seen: number;
		lanes: { bars: { move: { flight: number; starts: string; ends: string; promised?: string } }[] }[];
	}
	const barOf = async (which: number) => {
		const { blocks } = await ada.visit("availability", undefined, { from: day(10) });
		const drawn = (blocks as unknown as Drawn[]).find((one) => one.type === "calendar");
		const move = drawn?.lanes.flatMap((one) => one.bars).find((one) => one.move.flight === which)?.move;
		return move && { ...move, seen: drawn?.seen };
	};
	const days = async (which: number) => ({
		...(await db.prepare("SELECT starts, ends FROM flights WHERE id = ?").bind(which).first<{ starts: string; ends: string }>()),
	});

	// What was promised to a sponsor says so, and stays where it is until someone is sure.
	const promised = await barOf(flight);
	assert.equal(promised?.promised, "authorized");
	const before = await days(flight);
	const unsure = await ada.press("move", { id: flight, starts: day(3), ends: "", seen: promised?.seen });
	assert.match(unsure.toast?.message ?? "", /^Nothing was moved\. This order is authorized/);
	assert.deepEqual(await days(flight), before);
	assert.equal((await ada.press("move", { id: flight, starts: day(3), ends: "", seen: "newest", sure: true })).toast?.type, "error", "without what was seen");

	const moved = await ada.press("move", { id: flight, starts: day(3), ends: "", seen: promised?.seen, sure: true, given: { by: "quarter" } });
	assert.match(moved.toast?.message ?? "", /^Moved: From /);
	assert.deepEqual(await days(flight), { starts: day(3), ends: "" });
	assert.equal(moved.blocks.find((one) => one.type === "header")?.text, "Availability", "it stays on the calendar");
	const log = await db
		.prepare("SELECT actor, what FROM changes WHERE record = 'flight' AND record_id = ? ORDER BY id DESC")
		.bind(flight)
		.first<{ actor: string; what: string }>();
	assert.equal(log?.actor, "ada@example.com");
	assert.match(log?.what ?? "", /first day/i);

	// The same bar again, as it was drawn before that move: someone else's change is never undone.
	const stale = await ada.press("move", { id: flight, starts: day(5), ends: "", seen: promised?.seen, sure: true });
	assert.match(stale.toast?.message ?? "", /was changed since you opened the calendar, so nothing was moved/);
	assert.equal(stale.blocks.find((one) => one.type === "header")?.text, "Availability", "a move that is refused stays there too");
	assert.deepEqual(await days(flight), { starts: day(3), ends: "" });

	// A draft promised nothing, so it moves where it is dropped. A day that isn't one is refused.
	const draft = await put("orders", { ...orderValues, status: "draft", name: "Maybe", starts: day(1), ends: day(30) });
	const held = await put("flights", { ...flightValues, order_id: String(draft), starts: day(4), ends: day(10) });
	const bar = await barOf(held);
	assert.deepEqual([bar?.starts, bar?.ends, bar?.promised], [day(4), day(10), undefined]);
	assert.equal((await ada.press("move", { id: held, starts: "soon", ends: day(12), seen: bar?.seen })).toast?.type, "error");
	assert.match((await ada.press("move", { id: held, starts: day(6), ends: day(12), seen: bar?.seen })).toast?.message ?? "", /^Moved: /);
	assert.deepEqual(await days(held), { starts: day(6), ends: day(12) });
	const daysOf = async (which: number) => ({ ...(await db.prepare("SELECT starts, ends FROM orders WHERE id = ?").bind(which).first()) });
	assert.deepEqual(await daysOf(draft), { starts: day(1), ends: day(30) }, "an order that already has those days stays as it is");
	// A flight shows only on its order's days, so the order gets the ones it lacks.
	const out = await ada.press("move", { id: held, starts: day(20), ends: day(40), seen: (await barOf(held))?.seen });
	assert.match(out.toast?.message ?? "", /^Moved: /);
	assert.deepEqual(await daysOf(draft), { starts: day(1), ends: day(40) }, "and grows where it doesn't");
	// With another flight, the order's days aren't this one's to change.
	await put("flights", { ...flightValues, order_id: String(draft), starts: day(4), ends: day(10) });
	const wide = await ada.press("move", { id: held, starts: day(20), ends: day(50), seen: (await barOf(held))?.seen });
	assert.match(wide.toast?.message ?? "", /^Nothing was moved\. .*has other flights, so change its days on the order first/);
	assert.deepEqual(await days(held), { starts: day(20), ends: day(40) });
	assert.match((await ada.press("move", { id: held, starts: day(22), ends: day(38), seen: (await barOf(held))?.seen })).toast?.message ?? "", /^Moved: /);
	assert.deepEqual(await days(held), { starts: day(22), ends: day(38) });

	// Someone who sells moves it too, and someone who only reads doesn't.
	await job("sell");
	const theirs = await barOf(held);
	assert.match((await sam.press("move", { id: held, starts: day(7), ends: day(13), seen: theirs?.seen })).toast?.message ?? "", /^Moved: /);
	await job("read");
	assert.equal((await sam.press("move", { id: held, starts: day(8), ends: day(14), seen: 1e9 })).toast?.type, "error");
	assert.deepEqual(await days(held), { starts: day(7), ends: day(13) });
	assert.equal(order > 0, true);
});

test("a note waits for the colleague it names, who gets an email without its words", async () => {
	const { ada, sam, job, db, order, sponsor, theirs } = await two();
	await db.prepare("DELETE FROM agreements").run();
	const drawn = async (some: Promise<Answer>) => JSON.stringify((await some).blocks);
	const note = (table: string, id: number, values: object) => ada.submit(`note:${table}:${id}`, values);
	assert.match((await note("orders", order, { text: "Call them", person: "sam" })).toast?.message ?? "", /can’t open this record/, "without a job");
	await job("sell");
	assert.match((await note("orders", theirs.orders, { text: "Call them", person: "sam" })).toast?.message ?? "", /can’t open this record/, "on another site");
	assert.match((await note("orders", order, { text: " ", person: "sam" })).toast?.message ?? "", /Write the note/);
	assert.match((await note("orders", order, { text: "Call them about March", person: "sam" })).toast?.message ?? "", /sam@example\.com gets an email/);
	await note("orders", order, { text: "For everyone", person: "" });

	const sent: { to: string; cc?: string[]; subject: string; text: string }[] = [];
	const mailer: Mailer = { isAvailable: () => true, send: async (one) => void sent.push(one) };
	for (let minute = 0; minute < 3; minute++) await sendAlerts(db, db, mailer, REAL + 60 + minute);
	const hers = sent.filter((one) => one.to === "sam@example.com");
	assert.deepEqual([hers.length, hers[0].cc], [1, undefined]);
	assert.match(hers[0].text, new RegExp(`order #${order}[^]*orders\\?id=${order}$`));
	assert.doesNotMatch(JSON.stringify(sent), /March|everyone/);

	assert.match(await drawn(sam.visit("overview")), /A note for you.*Call them about March/);
	assert.doesNotMatch(await drawn(ada.visit("overview")), /Call them about March/);
	assert.match(await drawn(sam.visit("orders", order)), /Call them about March.*For everyone|For everyone.*Call them about March/);
	const [{ id }] = (await db.prepare("SELECT id FROM notes WHERE person = 'sam'").all<{ id: number }>()).results;
	const [{ id: open }] = (await db.prepare("SELECT id FROM notes WHERE person = ''").all<{ id: number }>()).results;
	await sam.press("note-drop", { id: open });
	assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notes").first<{ n: number }>())?.n, 2, "someone else wrote it");
	await job("read");
	await sam.press("note-done", { id });
	assert.doesNotMatch(await drawn(sam.visit("overview")), /Call them about March/);
	assert.match(await drawn(ada.visit("orders", order)), /for sam@example\.com, done/);

	await forget(db, sponsor, BY, REAL);
	assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notes").first<{ n: number }>())?.n, 0);
});

test("the list of what everyone did leaves out what isn't someone's to see", async () => {
	const { ada, sam, job, order } = await two();
	const drawn = async (some: Promise<Answer>) => JSON.stringify((await some).blocks);
	await job("read");
	await ada.press("pause", order);
	const all = await drawn(ada.visit("activity"));
	assert.match(all, /Paused.*sam@example\.com: Read only.*SECRET deal/);
	const some = await drawn(sam.visit("activity"));
	assert.match(some, /Paused/);
	assert.doesNotMatch(some, /SECRET|Read only|secret/);
	assert.doesNotMatch(await drawn(sam.visit("activity", undefined, { kind: "server" })), /Read only/);
	await job("sell", "all");
	const wide = await drawn(sam.visit("activity"));
	assert.match(wide, /SECRET deal/);
	assert.doesNotMatch(wide, /Read only|every site/, "who has which job is for administrators");
	assert.match(await drawn(ada.submit("activity", { who: "ada@example.com", kind: "flights" })), /"kind":"Flight"/);
	assert.doesNotMatch(await drawn(ada.submit("activity", { who: "ada@example.com", kind: "flights" })), /"kind":"Order"/);
});

test("templates are for whoever works on every site, and a file of them for administrators", async () => {
	const { ada, sam, job, order, theirs } = await two();
	const drawn = async (some: Promise<Answer>) => JSON.stringify((await some).blocks);
	await ada.press("template-keep", { view: "packages", id: theirs.packages });
	await job("sell");
	assert.doesNotMatch(await drawn(sam.visit("templates")), /SECRET|"text":"Templates"/);
	assert.doesNotMatch(await drawn(sam.visit("packages", "new", { template: "1" })), /SECRET/);
	assert.match((await sam.press("template-keep", { view: "orders", id: order })).toast?.message ?? "", /doesn’t include that/);
	assert.match((await sam.press("template-drop", 1)).toast?.message ?? "", /doesn’t include that/);
	await job("sell", "all");
	const all = await drawn(sam.visit("templates"));
	assert.match(all, /SECRET package/);
	assert.doesNotMatch(all, /Bring some from a file/);
	assert.match((await sam.press("template-take", 1)).toast?.message ?? "", /doesn’t include that/);
	await job("read", "all");
	assert.doesNotMatch(await drawn(sam.visit("templates", 1)), /template-drop|"template:1"/);
});
