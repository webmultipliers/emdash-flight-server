/** People who aren't administrators: what each job sees and changes, and that a site they don't work on stays out of it. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { save, type Values } from "../src/flight/store.ts";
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
		CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, status TEXT, created_at TEXT);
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
	const newsletter = await put("newsletters", { site_id: site, name: "SECRET letter", spots: 1 });
	const issue = await put("issues", { newsletter_id: newsletter, day: day(4), name: "SECRET issue", spots: 1 });
	const mention = await put("mentions", { order_id: order, kind: "issue", issue_id: issue, creative_id: creative });
	const packaged = await put("packages", { site_id: site, name: "SECRET package", placements: [String(placement)], days: 7, amount: "10", currency: "USD" });
	sqlite.exec(`
		INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status)
			VALUES ('k', ${site}, 1, 'SECRET', '${placement}', '', 0, '${day(1)}', '${day(7)}', 'USD', 'SECRET asker', '', 'a@secret.example', 'SECRET', 'x', 'https://secret.example/', '', 'new');
		INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES ('l', 'live', ${order}, ${site}, 1, 'boss@secret.example', 'SECRET subject', 'SECRET', 'draft', 0);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('${day(-1)}', ${placement}, ${flight}, ${site}, ${creative}, 777777), ('${day(-1)}', ${records.placement}, ${records.flight}, ${records.site}, ${records.creative}, 5);
		INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES ('${day(-1)}', ${site}, ${flight}, 'bot', 777777);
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
		newsletters: newsletter,
		issues: issue,
		mentions: mention,
		packages: packaged,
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
	"sponsors",
	"newsletters",
	"issues",
	"mentions",
	"placements",
	"packages",
	"sites",
	"test",
	"reports",
	"backup",
	"connections",
	"claude",
	"staff",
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
	const { sam, ada, job, theirs, ids } = await two();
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
		for (const view of MINE) assert.match(JSON.stringify(await sam.visit(view, ids[view.slice(0, -1) as keyof typeof ids])), /Shop|Northwind/, view);
		for (const view of ["backup", "connections", "claude", "staff", "version"]) assert.equal((await sam.visit(view)).blocks[0].text, "Overview");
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
		["payment", () => sam.submit(`payment:orders:${theirs.orders}`, { amount: "5", day: day(0) })],
		["payment-off", () => sam.press("payment-off", { id: theirs.orders, payment: 1 })],
		["renew", () => sam.submit(`renew:orders:${theirs.orders}`, { starts: day(30) })],
		["preview", () => sam.submit(`preview:${theirs.creatives}`, { page: "https://shop.example/" })],
		["preview-off", () => sam.press("preview-off", theirs.creatives)],
		["pick", () => sam.submit(`pick:${theirs.placements}`, { page: "https://secret.example/" })],
		["pick-use", () => sam.press("pick-use", { id: theirs.placements, seen: "" })],
		["pick-drop", () => sam.press("pick-drop", theirs.placements)],
		["ads", () => sam.submit(`ads:flights:${theirs.flights}`, { add: String(creative) })],
		["plan", () => sam.submit(`plan:newsletters:${theirs.newsletters}`, { starts: day(9), every: "7", many: 2 })],
		["change", () => sam.submit("change:leave:1", { reply: "No" })],
		["change-use", () => sam.press("change-use", { id: creative, change: 1 })],
		["letter", () => sam.submit("letter:send:1", { address: "me@example.com", subject: "x", text: "x" })],
		["letter-skip", () => sam.press("letter-skip", 1)],
		["answer", () => sam.submit("answer:book:1", { sponsor: "new" })],
		["decline", () => sam.submit("answer:decline:1")],
		["several", () => sam.submit("answer:several:all", { requests: ["1"] })],
		["delete request", () => sam.press("delete", { view: "requests", id: 1 })],
		["plan by another name", () => sam.submit(`plan:placements:${theirs.newsletters}`, { starts: day(9), every: "7", many: 2 })],
		["no record", () => sam.press("delete", { view: "orders", id: 1.5 })],
		// Their own forms, with something of the other site in them.
		["their sponsor", () => sam.submit("save:orders:new", { ...orderValues, sponsor_id: String(theirs.sponsors) })],
		["their placement", () => sam.submit("save:flights:new", { ...flightValues, placement_id: String(theirs.placements) })],
		["their order", () => sam.submit("save:flights:new", { ...flightValues, order_id: String(theirs.orders) })],
		["their ad", () => sam.submit("save:flights:new", { ...flightValues, creative_id: String(theirs.creatives) })],
		["their ad in turns", () => sam.submit("save:flights:new", { ...flightValues, more: `${theirs.creatives}:1` })],
		["their site", () => sam.submit("save:placements:new", { site_id: String(theirs.sites), name: "x", key: "x" })],
		[
			"their issue",
			() => sam.submit("save:mentions:new", { order_id: String(order), kind: "issue", issue_id: String(theirs.issues), creative_id: String(creative) }),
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
	const { sam, db, job, order, orderValues, sponsor, creative, placement, site } = await two();
	await job("read");
	const before = await stored(db);
	for (const view of VIEWS) {
		const drawn = JSON.stringify((await sam.visit(view)).blocks);
		assert.doesNotMatch(drawn, /"action_id":"(save|book|pause|archive|delete|answer|staff)/, view);
	}
	const screen = JSON.stringify((await sam.visit("orders", order)).blocks);
	assert.match(screen, /"type":"fields".*"label":"Kind","value":"Paid"/);
	assert.doesNotMatch(screen, /"type":"form"|Pause everywhere|ads\.example\/order/);
	for (const attempt of [
		() => sam.press("pause", order),
		() => sam.submit(`save:orders:${order}`, { name: "x" }),
		() => sam.submit("save:sponsors:new", { name: "x" }),
		() => sam.press("delete", { view: "creatives", id: creative }),
	])
		assert.equal((await attempt()).toast?.type, "error");
	assert.equal(await stored(db), before);

	await job("sell");
	const made = await sam.submit("save:sponsors:new", { name: "New one" });
	assert.equal(made.toast?.message, "Added.");
	assert.match(JSON.stringify(await sam.visit("sponsors")), /New one/, "what someone adds is theirs to see before it is used");
	const booking = { creative_id: String(creative), kind: "paid", share: 1, starts: day(1), placements: [String(placement)] };
	assert.equal((await sam.submit("book", booking)).toast?.message, "Booked.");
	assert.equal((await sam.press("pause", order)).toast?.message, "Paused everywhere it runs.");
	assert.equal((await sam.submit(`save:orders:${order}`, { ...orderValues, name: "Renamed" })).toast?.message, "Saved.");
	const spot = { site_id: String(site), name: "Side", key: "side" };
	assert.equal((await sam.submit("save:placements:new", spot)).toast?.type, "error");
	assert.doesNotMatch(JSON.stringify((await sam.visit("placements")).blocks), /Add a placement/);

	await job("manage");
	assert.equal((await sam.submit("save:placements:new", spot)).toast?.message, "Added.");
	assert.equal((await sam.submit(`save:sites:${site}`, { name: "x" })).toast?.type, "error");
	assert.equal((await sam.press("forget", sponsor)).toast?.type, "error");
});

test("what is used on two sites is only read by someone of one", async () => {
	const { sam, db, job, put, order, sponsor, creative, theirs, flightValues, orderValues } = await two();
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
	await job("sell", "all");
	assert.equal((await sam.press("pause", order)).toast?.type, "success");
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
