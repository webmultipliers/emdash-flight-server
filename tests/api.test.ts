/** The API: what a program does with a key, and that no key gives more than it says. */

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ApiKey, May } from "../src/flight/api.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import type { Values } from "../src/flight/store.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { BY, day, REAL, two } from "./two.ts";

const { closeMonths } = await import("../src/flight/earned.ts");
const { handleFlight } = await import("../src/flight/router.ts");
const { CALLS_OF, dropKey, NO_CALL, keysOf, renewKey, saveKey, setKey } = await import("../src/flight/api.ts");

type Told = Record<string, unknown> & { error?: string };

/** The server with two sites, and a program for each key. */
async function served() {
	const world = await two();
	const env = {
		FLIGHT_DB: world.db,
		DB: world.db,
		MEDIA: { get: async () => null },
		FLIGHT_LIMIT: { limit: async () => ({ success: true }) },
	} as unknown as FlightEnv;
	const ask = async (key: string | null, path: string, body?: unknown, init: RequestInit = {}): Promise<{ status: number; told: Told; headers: Headers }> => {
		const answer = await handleFlight(
			new Request(`https://ads.example/api/v1/${path}`, {
				method: body === undefined ? "GET" : "POST",
				headers: key === null ? {} : { Authorization: `Bearer ${key}` },
				...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
				...init,
			}),
			env,
		);
		assert.ok(answer);
		return { status: answer.status, told: (await answer.json()) as Told, headers: answer.headers };
	};
	let made = 0;
	const program = async (may: May, more: Values = {}) => {
		made++;
		const { key = "" } = await saveKey(world.db, null, { name: `Program ${made}`, may, all: true, ...more }, BY, REAL);
		return { key, call: (name: string, sent: unknown = {}) => ask(key, name, sent), look: (path = "") => ask(key, path) };
	};
	const mine = { all: false, sites: [String(world.site)] };
	// Sold on its own, so that it says for itself what a website does.
	const about = { name: "SECRET email", key: "mail", sold_with: "", time_zone: "UTC", business: "PERSON", reply_to: "person@mail.example" };
	world.theirs = { ...world.theirs, emails: await world.put("emails", about) } as typeof world.theirs;
	return { ...world, env, ask, program, mine };
}

/** Every row there is, but those of the keys, whose calls are counted, and the months, which whoever reads a report first closes. */
function kept(sqlite: Awaited<ReturnType<typeof two>>["sqlite"]): string {
	const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('api_keys', 'months', 'sqlite_sequence')").all();
	return JSON.stringify(tables.map(({ name }) => [name, sqlite.prepare(`SELECT * FROM "${name}"`).all()]));
}

test("a program books a draft with a key, and reads its results", async () => {
	const { program, placement, sqlite, site } = await served();
	const form = await program("draft");
	const { status, told: found } = await form.call("overview");
	assert.equal(status, 200);
	assert.ok((found.placements as { id: number }[]).some((one) => one.id === placement));
	const booking = {
		...{ booking: "autumn-1", sponsor: "Contoso", desc: "Tents that last.", ctatext: "See them", url: "https://contoso.example/" },
		...{ placements: [placement], kind: "paid", starts: day(3), ends: day(9), amount: "120.00", currency: "USD" },
	};
	const { status: booked, told } = await form.call("book", booking);
	assert.equal(booked, 200);
	const { order, flights } = told as { order: { id: number; fields: Record<string, string> }; flights: { id: number; fields: { creative_id: string } }[] };
	assert.equal(order.fields.status, "draft");
	const { told: twice } = await form.call("book", booking);
	assert.equal((twice.order as { id: number }).id, order.id, "the same booking is made once");
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('${day(-1)}', ${placement}, ${flights[0].id}, ${site}, ${flights[0].fields.creative_id}, 40, 30, 2)`,
	);
	const { told: results } = await form.call("get", { kind: "flights", id: flights[0].id });
	assert.deepEqual(
		(results.days as { served: number; clicks: number }[]).map((one) => [one.served, one.clicks]),
		[[40, 2]],
	);
	const { told: report } = await form.call("report", { from: day(-2), to: day(0) });
	assert.ok((report.rows as { sponsor: string }[]).some((one) => one.sponsor === "Contoso"));
	const log = sqlite.prepare("SELECT actor, via FROM changes WHERE record = 'order' AND record_id = ?").all(order.id);
	assert.deepEqual({ ...log[0] }, { actor: "Program 1", via: "api" });
});

test("a key is shown once, and one that is replaced, off or deleted stops at once", async () => {
	const { program, db, ask, sqlite } = await served();
	const { key, look } = await program("read");
	assert.match(key, /^flight_[a-f0-9]{48}$/);
	assert.equal((await look()).status, 200);
	assert.ok(!kept(sqlite).includes(key) && !JSON.stringify(sqlite.prepare("SELECT * FROM api_keys").all()).includes(key), "it is kept nowhere");
	const [one] = await keysOf(db);
	assert.ok(!("hash" in one));
	const { key: next } = await renewKey(db, one.id, BY, REAL);
	assert.deepEqual([(await look()).status, (await ask(next, "")).status], [401, 200]);
	await setKey(db, one.id, false, BY, REAL);
	assert.equal((await ask(next, "")).status, 401);
	await setKey(db, one.id, true, BY, REAL);
	assert.equal((await ask(next, "")).status, 200);
	await dropKey(db, one.id, BY, REAL);
	assert.equal((await ask(next, "")).status, 401);
	for (const wrong of [null, "", "flight_", "x".repeat(500), "flight_' OR 1=1"]) assert.equal((await ask(wrong, "overview", {})).status, 401);
	const said = sqlite
		.prepare("SELECT what FROM changes WHERE what LIKE 'API key%'")
		.all()
		.map((each) => String(each.what));
	assert.equal(said.length, 5);
	assert.ok(!said.join().includes("flight_"));
});

test("a key stops at its calls a day, and a sender at the server's limit", async () => {
	const { program, db, ask, env, sqlite } = await served();
	const { key, look } = await program("read", { most: 2 });
	assert.deepEqual([(await look()).status, (await look()).status], [200, 200]);
	const full = await look();
	assert.equal(full.status, 429);
	assert.ok(Number(full.headers.get("Retry-After")) > 0);
	assert.equal((await keysOf(db))[0].calls, 2);
	sqlite.exec("UPDATE api_keys SET day = '2020-01-01'");
	assert.equal((await look()).status, 200, "another day starts over");
	const both: string[] = [];
	env.FLIGHT_LIMIT = {
		limit: async ({ key: what }: { key: string }) => ({ success: Boolean(both.push(what)) && !what.startsWith("api:") }),
	} as unknown as RateLimit;
	assert.equal((await ask(key, "")).status, 429);
	assert.equal((await keysOf(db))[0].calls, 1, "it isn't looked up then");
});

test("what a program can't send is refused in words, and changes nothing", async () => {
	const { program, ask, sqlite, order } = await served();
	const { key, call, look } = await program("manage", { people: true });
	const before = kept(sqlite);
	const got: [number, Promise<{ status: number; told: Told }>][] = [
		[404, call("explode")],
		[404, call("constructor")],
		[405, look("overview")],
		[405, call("")],
		[400, ask(key, "overview", "{")],
		[422, ask(key, "overview", "[]")],
		[413, ask(key, "save", `"${"x".repeat(1_100_000)}"`)],
		[422, call("get", { kind: "orders" })],
		[422, call("get", { kind: "orders", id: order, extra: 1 })],
		[422, call("get", { kind: "orders", id: 999 })],
		[422, call("save", { kind: "sites", id: 1, fields: { name: "Mine now" } })],
		[422, call("delete", { kind: "sites", id: 1 })],
		[422, call("save", { kind: "emails", fields: { name: "Another" } })],
		[422, call("save", { kind: "orders", id: order, fields: { made_up: 1 } })],
	];
	for (const [status, answer] of got) {
		const { status: its, told } = await answer;
		assert.equal(its, status, JSON.stringify(told).slice(0, 200));
		assert.ok(told.error && told.error.length > 5);
	}
	assert.equal(kept(sqlite), before);
});

/** Something to send with every call, about records given. A new call has to be added here. */
const sending = (its: Record<string, number>): Record<string, Record<string, unknown>[]> => ({
	overview: [{}],
	images: [{}],
	inventory: [{}, { from: day(0), to: day(20) }],
	report: [{}, { from: day(-20), to: day(20) }, { order_id: its.orders, totals_only: true }],
	requests: [{}, { show: "waiting" }],
	emails: [{}, { show: "yours" }],
	quote: [{ package_id: its.packages, starts: day(5) }],
	find: [{ words: "secret" }, { words: "person" }, { words: String(its.orders) }],
	deals: [{ closed: true, proposals: true }],
	server: [{}],
	activity: [{}, { kind: "orders" }],
	website_code: [{ site_id: its.sites }, { site_id: its.emails }],
	check_page: [{ site_id: its.sites, page: "https://elsewhere.example/" }],
	try_change: [{ placement_id: its.placements }],
	list: ["sites", "emails", "placements", "packages", "codes", "sponsors", "creatives", "orders", "flights", "mentions"].map((kind) => ({ kind })),
	get: ["sites", "emails", "placements", "packages", "sponsors", "creatives", "orders", "flights", "mentions"].map((kind) => ({ kind, id: its[kind] })),
	availability: [{ placement_id: its.placements }, { package_id: its.packages }],
	test_request: [{ placement_id: its.placements }],
	book: [
		{ booking: "mine", creative_id: its.creatives, placements: [its.placements], kind: "house", starts: day(1) },
		{
			booking: "two",
			sponsor: "Fabrikam",
			desc: "x",
			ctatext: "x",
			url: "https://fabrikam.example/",
			placements: [its.placements],
			kind: "house",
			starts: day(1),
		},
	],
	renew: [{ order_id: its.orders, starts: day(40) }],
	save: [
		{ kind: "orders", id: its.orders, fields: { name: "Changed" } },
		{ kind: "sponsors", id: its.sponsors, fields: { website: "https://changed.example/" } },
		{ kind: "creatives", id: its.creatives, fields: { desc: "Changed" } },
		{ kind: "flights", id: its.flights, fields: { enabled: false } },
		{ kind: "placements", id: its.placements, fields: { name: "Changed" } },
		{ kind: "packages", id: its.packages, fields: { name: "Changed" } },
		{ kind: "mentions", id: its.mentions, fields: { name: "Changed" } },
		{ kind: "orders", fields: { sponsor_id: its.sponsors, kind: "house", status: "draft", starts: day(1) } },
		{ kind: "creatives", fields: { sponsor_id: its.sponsors, format: "text", desc: "x", ctatext: "x", url: "https://x.example/" } },
		{
			kind: "flights",
			fields: { order_id: its.orders, creative_id: its.creatives, placement_id: its.placements, tier: "paid", starts: day(1), enabled: true },
		},
		{ kind: "placements", fields: { site_id: its.sites, name: "New spot" } },
	],
	pause: [{ order_id: its.orders }, { sponsor_id: its.sponsors }],
	record_payment: [{ order_id: its.orders, amount: "10.00", day: day(0) }],
	credit: [
		{ do: "look", sponsor_id: its.sponsors },
		{ do: "look", order_id: its.orders },
		{ do: "give", sponsor_id: its.sponsors, amount: "5.00", currency: "USD", why: "Sorry" },
		{ do: "give", order_id: its.orders, amount: "5.00", why: "Sorry" },
	],
	invoice: [
		{ do: "look", order_id: its.orders },
		{ do: "write", order_id: its.orders, what: "rest" },
	],
	answer_request: [
		{ request_id: its.requests, answer: "decline" },
		{ request_id: its.requests, answer: "book" },
		{ request_id: its.requests, answer: "delete" },
	],
	answer_change: [{ change_id: its.changes, answer: "leave" }],
	answer_order_change: [{ order_id: its.orders, change_id: its.amendments, answer: "leave" }],
	preview_link: [{ creative_id: its.creatives, page: "https://secret.example/" }],
	archive: [
		{ kind: "orders", id: its.orders },
		{ kind: "sponsors", id: its.sponsors },
	],
	delete: [
		{ kind: "mentions", id: its.mentions },
		{ kind: "packages", id: its.packages },
		{ kind: "sponsors", id: its.sponsors },
	],
	answer_email: [{ email_id: its.letters, action: "leave" }],
	order_link: [
		{ order_id: its.orders, link: "order", action: "replace" },
		{ order_id: its.orders, link: "sales", action: "replace" },
	],
	proposal: [
		{ do: "make", package_id: its.packages, sponsor: "x", starts: day(5) },
		{ do: "turn_off", package_id: its.packages, proposal_id: 1 },
	],
	agreement: [
		{ do: "ask", order_id: its.orders, publisher: "x", sponsor: "x" },
		{ do: "stop", order_id: its.orders },
	],
	public_results: [{ do: "ask", order_id: its.orders }],
	prospect: [
		{ do: "touch", prospect_id: its.prospects, said: "x" },
		{ do: "make_sponsor", prospect_id: its.prospects },
	],
	waiting_list: [{}, { site_id: its.sites }],
	answer_waiting: [
		{ do: "offered", ids: [1] },
		{ do: "remove", ids: [1] },
	],
	templates: [{}, { do: "start", template_id: "page" }],
	change_templates: [{ do: "keep", from: "packages", id: its.packages }],
	write_to_sponsor: [{ creative_id: its.creatives, words: "Hello" }],
	coupon_redeemed: [{ creative_id: its.creatives, times: 3 }],
	take_pictures: [{ sponsor_id: its.sponsors, pictures: [1] }],
	html_ad: [{ creative_id: its.creatives, files: [{ name: "index.html", text: "<p>x</p>" }] }],
	check_links: [{ creative_id: its.creatives, do: "they_work" }],
	own_ad: [{ do: "advertise", placement_id: its.placements }, { do: "test" }, { do: "open_page", site_id: its.sites }],
	pick_spot: [{ do: "look", placement_id: its.placements }],
	move_booking: [{ flight_id: its.flights, starts: day(1), promised: true }],
	change_many: [
		{ kind: "orders", ids: [its.orders], do: "pause" },
		{ kind: "flights", ids: [its.flights], do: "off", go: true, seen: 1_000_000 },
	],
	order_prices: [
		{ do: "split", order_id: its.orders, first: day(1), many: 2 },
		{ do: "lines", order_id: its.orders, lines: [] },
	],
	set_aside: [{ do: "look" }, { do: "take_out", aside_id: 1 }, { do: "are_readers", aside_id: 1 }],
	remove_payment: [{ order_id: its.orders, payment_id: 1 }],
	own_numbers: [{ do: "look", order_id: its.orders }],
	notes: [{ do: "look", kind: "orders", id: its.orders }],
	guide: [{}, { page: "start" }],
});

const RANK: May[] = ["read", "draft", "sell", "manage"];

test("a key without the right job, or without contact details, is refused, whatever the call", async () => {
	const { program, sqlite, theirs } = await served();
	assert.deepEqual([...Object.keys(CALLS_OF), ...Object.keys(NO_CALL)].sort(), Object.keys(TOOLS).sort(), "every tool is a call, or says why it isn't");
	const all = sending({ ...theirs, requests: 1, changes: 1, amendments: 1, letters: 1 });
	assert.deepEqual(Object.keys(all).sort(), Object.keys(CALLS_OF).sort());
	const programs = Object.fromEntries(await Promise.all(RANK.map(async (may) => [may, await program(may)])));
	const before = kept(sqlite);
	for (const [name, { least, people }] of Object.entries(CALLS_OF))
		for (const may of RANK) {
			if (!people && RANK.indexOf(may) >= RANK.indexOf(least)) continue;
			for (const sent of all[name]) assert.equal((await programs[may].call(name, sent)).status, 403, `${name} with ${may}`);
		}
	// What a seller doesn't change, as for a person with that job.
	for (const kind of ["placements", "packages"])
		assert.equal((await programs.sell.call("save", { kind, id: theirs[kind as "placements"], fields: { name: "Changed" } })).status, 422);
	assert.equal(kept(sqlite), before);
});

test("a key for one site reads and changes nothing of another", async () => {
	const { program, mine, db, sqlite, theirs } = await served();
	const all = sending({ ...theirs, requests: 1, changes: 1, amendments: 1, letters: 1 });
	const { call, look } = await program("manage", { ...mine, people: true });
	// A month that is over is written down by whoever looks first, which is no change to the other site.
	await closeMonths(db, REAL);
	const before = kept(sqlite);
	for (const [name, sent] of Object.entries(all))
		for (const one of sent) {
			const { status, told } = await call(name, one);
			const about = JSON.stringify(one);
			assert.ok(!/SECRET|secret\.example|777777/.test(JSON.stringify(told)), `${name} ${about}: ${JSON.stringify(told).slice(0, 300)}`);
			const { reads, every } = CALLS_OF[name];
			// These name a record of the other site.
			const asks = !["get", "availability", "test_request", "quote", "website_code", "check_page", "try_change"].includes(name);
			const none = name === "set_aside" && one.do === "look";
			assert.equal(status, every ? 403 : (reads && asks) || none ? 200 : 422, `${name} ${about}: ${JSON.stringify(told).slice(0, 200)}`);
		}
	for (const path of ["", "openapi.json"]) assert.ok(!JSON.stringify((await look(path)).told).includes("SECRET"), path);
	assert.equal(kept(sqlite), before);
	const every = await program("manage", { people: true });
	assert.ok(JSON.stringify((await every.call("get", { kind: "orders", id: theirs.orders })).told).includes("SECRET"), "one for every site does");
});

test("a record that another site uses too is not one site's program's to change", async () => {
	const { program, mine, sqlite, placement, theirs, order, put, flightValues } = await served();
	// The other site's sponsor books on this one as well.
	await put("flights", { ...flightValues, order_id: theirs.orders, creative_id: theirs.creatives, placement_id: placement });
	const { call } = await program("manage", { ...mine, people: true });
	assert.equal((await call("get", { kind: "orders", id: theirs.orders })).status, 200);
	const before = kept(sqlite);
	const all = sending({ ...theirs, requests: 1, changes: 1, amendments: 1, letters: 1 });
	for (const name of [
		"save",
		"pause",
		"record_payment",
		"credit",
		"invoice",
		"answer_change",
		"answer_order_change",
		"archive",
		"order_link",
		"renew",
		"agreement",
		"public_results",
	])
		for (const sent of all[name].filter((one) => one.fields === undefined || one.id !== undefined))
			assert.equal((await call(name, sent)).status, 422, `${name} ${JSON.stringify(sent)}`);
	assert.equal(kept(sqlite), before);
	assert.equal((await call("save", { kind: "orders", id: order, fields: { name: "Changed" } })).status, 200, "its own it can");
});

test("what opens an order used on two sites is not one site's program's to have", async () => {
	const { program, mine, sqlite, sponsor, theirs, order, creative, site, put, flightValues } = await served();
	const { call } = await program("manage", { ...mine, people: true });
	const told = async (name: string, sent: unknown = {}) => (await call(name, sent)).told as Record<string, unknown>;
	const link = "/order/0123456789abcdef0123456789abcdef";
	sqlite.exec(`
		INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES ('m', 'live', ${order}, ${site}, 1, 'a@b.example', 'x', 'See https://ads.example${link}', 'sent', 0);
		INSERT INTO credits (sponsor_id, order_id, kind, amount, currency, day, at, why) VALUES (${sponsor}, 0, 'given', 7700, 'USD', '2026-01-01', 1, 'ELSEWHERE'), (${sponsor}, ${order}, 'given', 1100, 'USD', '2026-01-01', 1, 'HERE');
	`);
	const look = { do: "look", order_id: order };
	assert.ok((await told("get", { kind: "orders", id: order })).links);
	assert.ok(JSON.stringify(await told("emails")).includes(link));
	assert.match(JSON.stringify(await told("credit", look)), /balance.*ELSEWHERE/);
	// Now the sponsor and the order are on the other site too.
	await put("flights", { ...flightValues, order_id: order, creative_id: creative, placement_id: theirs.placements });
	assert.equal((await told("get", { kind: "orders", id: order })).links, undefined);
	assert.ok(!JSON.stringify(await told("emails")).includes(link));
	const credit = await call("credit", look);
	assert.doesNotMatch(JSON.stringify(credit.told), /ELSEWHERE|balance/);
});

test("nothing about people is told without contact details", async () => {
	const { program, sqlite, theirs, sponsor, order, creative, site, ada } = await served();
	await ada.submit("connect:read:new", { name: "x", covers: ["results"] });
	sqlite.exec(`
		UPDATE sponsors SET contact = 'PERSON <person@mail.example>', notes = 'PERSON', billing = 'PERSON', facts = 'Manager: PERSON';
		UPDATE orders SET facts = 'Manager: PERSON';
		UPDATE creatives SET facts = 'Manager: PERSON';
		UPDATE sites SET reply_to = 'person@mail.example', business = 'PERSON', pay_to = 'PERSON';
		UPDATE changes SET actor = 'person@mail.example';
		UPDATE sponsor_requests SET email = 'person@mail.example', note = 'PERSON', brief = 'PERSON', reply = 'PERSON', key = 'PERSONkey';
		UPDATE ad_answers SET note = 'PERSON', reply = 'PERSON';
		UPDATE order_changes SET reply = 'PERSON';
		UPDATE prospects SET name = 'PERSON', contact = 'person@mail.example', notes = 'PERSON', pitch = 'PERSON', source = 'PERSON';
		INSERT INTO codes (site_id, code, note, percent) VALUES (${site}, 'SPRING10', 'PERSON', 10);
		INSERT INTO ad_notes (creative_id, order_id, at, side, name, words) VALUES (${creative}, ${order}, 1, 'us', 'PERSON', 'PERSON'), (${theirs.creatives}, ${theirs.orders}, 1, 'sponsor', '', 'PERSON');
	`);
	const all = sending({ ...theirs, requests: 1, changes: 1, amendments: 1, letters: 1 });
	const own = sending({ ...theirs, sites: site, sponsors: sponsor, orders: order, creatives: creative, requests: 1, changes: 1, amendments: 1, letters: 1 });
	const { call, look } = await program("manage");
	const told: string[] = [];
	for (const [name, { people }] of Object.entries(CALLS_OF)) {
		if (people || name === "delete") continue;
		for (const sent of [...all[name], ...own[name]]) {
			const text = JSON.stringify((await call(name, sent)).told);
			assert.ok(!/PERSON|person@/i.test(text.replace(/"personal"/g, "")), `${name} ${JSON.stringify(sent)}: ${/.{0,80}person.{0,80}/i.exec(text)}`);
			assert.ok(!/\/(order|results|invoice)\/[a-f0-9]{32}/.test(text), `${name}: a private link`);
			told.push(text);
		}
	}
	assert.ok(told.join().includes("SECRET deal"), "what isn't about people is told");
	assert.ok(!/PERSON/.test(JSON.stringify((await look("openapi.json")).told)));
	assert.equal((await call("list", { kind: "prospects" })).status, 422, "nobody asked a prospect");
	const before = kept(sqlite);
	assert.equal((await call("save", { kind: "sponsors", id: sponsor, fields: { contact: "me@me.example" } })).status, 422);
	assert.equal(kept(sqlite), before);
	const { call: with_ } = await program("manage", { people: true });
	const sponsorTold = (await with_("get", { kind: "sponsors", id: sponsor })).told as { record: { fields: Record<string, string> } };
	assert.match(sponsorTold.record.fields.contact, /person@mail\.example/, "a key with them gets them");
	assert.equal((await with_("list", { kind: "prospects" })).status, 200);
});

test("the server describes its own calls, for the key that asks", async () => {
	const { program, placement } = await served();
	const { told } = await (await program("draft")).look("openapi.json");
	const described = told as unknown as { info: { description: string }; servers: { url: string }[]; paths: Record<string, { post: { requestBody: object } }> };
	assert.match(described.servers[0].url, /^https:\/\/[^/]+\/api\/v1$/);
	assert.ok(described.info.description.includes(`placement ${placement}:`));
	assert.deepEqual(
		Object.keys(described.paths).filter((path) => ["/book", "/save", "/emails"].includes(path)),
		["/book"],
	);
	assert.ok(JSON.stringify(described.paths["/book"].post.requestBody).includes('"placements"'));
	const { told: all } = await (await program("manage", { people: true })).look("openapi.json");
	const save = (all.paths as Record<string, { post: { description: string; requestBody: object } }>)["/save"].post;
	assert.ok(save.description.includes("**orders**") && !save.description.includes("**sites**"));
	assert.ok(!JSON.stringify(save.requestBody).includes('"sites"'));
});

test("an administrator makes a key on the Integrations screen, and nobody else does", async () => {
	const { ada, sam, job, db, site } = await served();
	const form = { name: "Booking form", may: "draft", all: false, sites: [String(site)], people: false, most: 500 };
	const made = JSON.stringify(await ada.submit("api:new", form));
	const [key] = /flight_[a-f0-9]{48}/.exec(made) ?? [];
	assert.ok(key && made.includes("it isn’t shown again"));
	assert.ok(!JSON.stringify(await ada.visit("connections")).includes("flight_"), "it is shown once");
	const [one] = await keysOf(db);
	assert.deepEqual([one.may, one.sites, one.people, one.most], ["draft", String(site), 0, 500] satisfies unknown[]);
	const wrong = JSON.stringify(await ada.submit("api:new", { ...form, may: "sell" }));
	assert.ok(wrong.includes("Another key has that name.") && wrong.includes('"initial_value":"sell"'), "what was typed stays");
	assert.match(JSON.stringify(await ada.submit("api:new", { ...form, name: "Other", sites: [] })), /Choose its sites/);
	await job("manage", "all");
	const before = JSON.stringify(await keysOf(db));
	for (const answer of [
		await sam.submit("api:new", { ...form, name: "Mine" }),
		await sam.submit(`api:${one.id}`, { ...form, may: "manage" }),
		await sam.press("api-key", one.id),
		await sam.press("api-off", one.id),
		await sam.press("api-delete", one.id),
	])
		assert.equal(answer.toast?.type, "error");
	assert.ok(!JSON.stringify(await sam.visit("connections")).includes("Booking form"));
	assert.equal(JSON.stringify(await keysOf(db)), before);
	await ada.press("api-off", one.id);
	assert.equal(((await keysOf(db))[0] as ApiKey).enabled, 0);
});
