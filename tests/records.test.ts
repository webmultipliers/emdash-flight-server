import assert from "node:assert/strict";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test } from "node:test";

import { decide } from "../src/flight/decide.ts";
import { shapeNote } from "../src/flight/creative.ts";
import { fromUnits, toUnits } from "../src/flight/orders.ts";
import { preview, previewToken } from "../src/flight/preview.ts";
import { csv, money, readAsked, report } from "../src/flight/report.ts";
import { MIGRATIONS } from "../src/flight/schema.ts";
import { PAGES, screen } from "../src/flight/screens.ts";
import { book, days, history, load, remove, save, setPaused, setPreview, standing, type Table, type Values } from "../src/flight/store.ts";

const NOW = Date.parse("2027-01-10T17:00:00Z") / 1000;
const ACTOR = { name: "test@example.com", via: "screen" } as const;

/** The part of D1 that Flight uses, over a SQLite database in memory. */
function d1(sqlite: DatabaseSync): D1Database {
	const prepare = (text: string, values: SQLInputValue[] = []) => {
		const run = () => {
			const before = sqlite.prepare("SELECT total_changes() AS n").get() as { n: number };
			const results = sqlite.prepare(text).all(...values);
			const after = sqlite.prepare("SELECT total_changes() AS n, last_insert_rowid() AS id").get() as { n: number; id: number };
			return { results, meta: { changes: after.n - before.n, last_row_id: after.id } };
		};
		return { bind: (...bound: SQLInputValue[]) => prepare(text, bound), run, all: async () => run(), first: async () => run().results[0] ?? null };
	};
	return {
		prepare,
		batch: async (statements: { run: () => unknown }[]) => {
			sqlite.exec("BEGIN");
			try {
				const results = statements.map((one) => one.run());
				sqlite.exec("COMMIT");
				return results;
			} catch (error) {
				sqlite.exec("ROLLBACK");
				throw error;
			}
		},
	} as unknown as D1Database;
}

const add = (db: D1Database, table: Table, values: Values, id: number | null = null) => save(db, table, id, values, ACTOR, NOW);

/** A site, a placement, a sponsor, its creative and its order, and one flight. */
async function setUp() {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	const site = await add(db, "sites", { name: "Shop", key: "shop", domains: "shop.example, https://www.shop.example/", time_zone: "America/New_York" });
	const placement = await add(db, "placements", { site_id: String(site), name: "Top", key: "top", selector: "" });
	const sponsor = await add(db, "sponsors", { name: "Northwind", website: "https://northwind.example/" });
	const creative = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "Northwind", desc: "Managed hosting.", ctatext: "Try it", url: "https://northwind.example/" });
	const orderValues = { sponsor_id: String(sponsor), kind: "paid", status: "authorized", payment: "", starts: "2027-01-01", ends: "2027-01-31", amount: "1,250.50", currency: "usd" };
	const order = await add(db, "orders", orderValues);
	const flightValues = { order_id: String(order), creative_id: String(creative), placement_id: String(placement), tier: "paid", share: 1, starts: "2027-01-01", ends: "" };
	const flight = await add(db, "flights", flightValues);
	const shows = async () => (await decide(db, { v: 1, site: "shop", placements: [{ id: "top" }] }, "https://shop.example", NOW))?.placements[0];
	const state = async () => {
		const all = await load(db);
		return standing(all.flights.find((one) => one.id === flight)!, all, NOW);
	};
	return { sqlite, db, site, placement, sponsor, creative, order, orderValues, flight, flightValues, shows, state };
}

test("money is stored in its smallest unit", () => {
	assert.equal(toUnits("1,250.50", "USD"), 125050);
	assert.equal(toUnits("1250", "JPY"), 1250);
	assert.equal(toUnits("1.005", "USD"), null);
	assert.equal(toUnits("free", "USD"), null);
	assert.equal(fromUnits(125050, "USD"), "1250.50");
	assert.equal(fromUnits(5, "USD"), "0.05");
});

test("a flight's state on screen agrees with what a site is told", async () => {
	const { db, site, placement, sponsor, creative, order, orderValues, flight, flightValues, shows, state } = await setUp();
	const cases: [Table, number, Values, Values, string][] = [
		["orders", order, orderValues, { status: "draft" }, "Order draft"],
		["orders", order, orderValues, { status: "paused" }, "Paused"],
		["orders", order, orderValues, { ends: "2027-01-09" }, "Ended"],
		["orders", order, orderValues, { starts: "2027-01-11" }, "Scheduled"],
		["orders", order, orderValues, { kind: "house" }, "Not running"],
		["flights", flight, flightValues, { enabled: false }, "Off"],
		["flights", flight, flightValues, { starts: "2027-02-01" }, "Not running"],
		["flights", flight, flightValues, { tier: "house" }, "Not running"],
		["placements", placement, { name: "Top" }, { enabled: false }, "Placement off"],
		["sites", site, { name: "Shop", domains: "shop.example", time_zone: "America/New_York" }, { enabled: false }, "Site off"],
		["creatives", creative, { sponsor_id: String(sponsor), sponsored: "Northwind", desc: "Managed hosting.", ctatext: "Try it", url: "https://northwind.example/" }, { url: "http" }, "Not running"],
	];
	for (const [table, id, good, change, expected] of cases) {
		await add(db, table, { ...good, ...change }, id);
		assert.equal((await state()).state, expected);
		assert.equal((await shows())?.token, undefined, expected);
		await add(db, table, { ...good, ...("enabled" in change && { enabled: true }) }, id);
		assert.equal((await state()).state, "Live", `after ${expected}`);
		assert.ok((await shows())?.token, `after ${expected}`);
	}
	const answer = JSON.stringify(await shows());
	for (const secret of ["1250", "USD", "paid", "2027"]) assert.equal(answer.includes(secret), false, secret);
});

test("a flight shows only on its pages and devices, and beats one for every page", async () => {
	const { db, flight, order, sponsor, flightValues, site } = await setUp();
	await add(db, "sites", { pages: "category:hosting Hosting\ncategory:email Email" }, site);
	assert.equal((await load(db)).sites.find((one) => one.id === site)?.domains.length, 2, "what isn’t sent stays");
	const shows = async (keys: string[], device = "phone", own?: string[]) =>
		Boolean(((await decide(db, { v: 1, site: "shop", keys, device, placements: [{ id: "top", ...(own && { keys: own }) }] }, "https://shop.example", NOW))?.placements[0] as { token?: string }).token);

	await add(db, "flights", { pages: ["category:hosting"], devices: ["phone"] }, flight);
	assert.deepEqual([await shows(["category:hosting"]), await shows(["category:email"]), await shows([]), await shows(["category:hosting"], "desktop")], [true, false, false, false]);
	// A list filtered to another category than its page.
	assert.deepEqual([await shows(["category:email"], "phone", ["category:hosting"]), await shows(["category:hosting"], "phone", [])], [true, false]);
	assert.equal((await history(db, "flights", flight))[0].what, "Pages from empty to “category:hosting”, devices from empty to “phone”");
	await assert.rejects(add(db, "flights", { except_pages: ["category:hosting"] }, flight), /both chosen and left out/);
	await assert.rejects(add(db, "flights", { devices: ["watch"] }, flight), /can be chosen/);

	// One left open when its reader moves to another category is replaced.
	const ask = (keys: string[], token = "") => decide(db, { v: 1, site: "shop", keys, device: "phone", placements: [{ id: "top", token }] }, "https://shop.example", NOW);
	const { token } = (await ask(["category:hosting"]))?.placements[0] as { token: string };
	assert.deepEqual([(await ask(["category:hosting"], token))?.placements[0], (await ask(["category:email"], token))?.placements[0]], [{ keep: true }, { keep: false }]);

	const second = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "Anywhere", desc: "Every page.", ctatext: "Go", url: "https://northwind.example/" });
	await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(second) });
	const name = async (keys: string[]) => ((await ask(keys))?.placements[0] as { fields: { sponsored: string } }).fields.sponsored;
	for (let turn = 0; turn < 20; turn++) assert.deepEqual([await name(["category:hosting"]), await name(["category:email"])], ["Northwind", "Anywhere"]);
});

test("an image ad shows its picture, only where a placement takes one", async () => {
	const { db, placement, creative, shows, state } = await setUp();
	const key = "01MAFP86KMF87WG1TJZ8BNNQZP.01MAFP86PC3S99SQ517MQDWD4Z.png";
	await assert.rejects(add(db, "creatives", { format: "image", img: "https://evil.example/a.png" }, creative), /media library/);
	await add(db, "creatives", { format: "image", desc: "" }, creative);
	assert.deepEqual([(await state()).problems, await shows()], [["It has no headline.", "It has no image."], { keep: false }]);
	await add(db, "creatives", { title: "Hosting that stays up", img: key, img_width: 800, img_height: 800, alt: "A server room" }, creative);
	const answer = (await shows()) as { format: string; fields: Record<string, string> };
	assert.deepEqual([answer.format, answer.fields.img, answer.fields.alt, Object.keys(answer.fields).some((name) => /width|sponsor_id|name$/.test(name))], ["image", key, "A server room", false]);
	assert.match(shapeNote((await load(db)).creatives.find((one) => one.id === creative)!) ?? "", /800 by 800/);

	const draw = (images: { key: string; name: string }[]) => JSON.stringify(screen({ view: "creatives", id: creative }, all, { changes: [], days: [], images }, "https://flight.example", NOW));
	const all = await load(db);
	assert.match(draw([]), /No longer in the media library/);
	assert.doesNotMatch(draw([{ key, name: "server.png" }]), /No longer in the media library/);

	await add(db, "placements", { formats: ["text"] }, placement);
	assert.deepEqual([(await state()).problems, await shows()], [["Its placement doesn’t take image ads."], { keep: false }]);
	await assert.rejects(add(db, "placements", { formats: [] }, placement), /at least one/);
	await add(db, "creatives", { format: "text", desc: "Words only." }, creative);
	assert.deepEqual([(await state()).state, Object.keys(((await shows()) as { fields: object }).fields)], ["Live", ["sponsored", "desc", "ctatext", "url"]]);
});

test("records that would break each other are refused, and nothing is saved", async () => {
	const { db, sponsor, creative, order, orderValues, flightValues } = await setUp();
	const other = await add(db, "sponsors", { name: "Contoso" });
	const before = await load(db);
	const refused: [Table, Values, number | null, RegExp][] = [
		["orders", { ...orderValues, sponsor_id: String(other) }, order, /has flights/],
		["orders", { ...orderValues, reference: "https://pay.example/1" }, null, /not a link/],
		["orders", { ...orderValues, amount: "lots" }, null, /as a number/],
		["orders", { ...orderValues, ends: "2026-12-31" }, null, /before the first/],
		["creatives", { sponsor_id: String(other) }, creative, /used by a flight/],
		["flights", { ...flightValues, share: 0 }, null, /share/],
		["flights", { ...flightValues, creative_id: "99" }, null, /Choose a creative/],
		["sponsors", { name: "Northwind" }, null, /already has that name/],
		["sites", { name: "Shop 2", key: "shop", domains: "a.example", time_zone: "UTC" }, null, /already has that key/],
		["sponsors", { name: "Gone" }, 99, /is gone/],
	];
	for (const [table, values, id, reason] of refused) await assert.rejects(add(db, table, values, id), reason);

	const theirs = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso" });
	await assert.rejects(add(db, "flights", { ...flightValues, creative_id: String(theirs) }), /different sponsors/);
	const after = await load(db);
	assert.deepEqual([after.orders, after.flights, after.sponsors], [before.orders, before.flights, before.sponsors]);
	assert.equal(sponsor, before.orders[0].sponsor_id);
});

test("every change is logged with what it was, and saving nothing logs nothing", async () => {
	const { db, order, orderValues } = await setUp();
	await add(db, "orders", { ...orderValues, status: "completed", payment: "paid", amount: "900" }, order);
	await add(db, "orders", { ...orderValues, status: "completed", payment: "paid", amount: "900" }, order);
	const log = await history(db, "orders", order);
	assert.deepEqual(log.map((one) => one.what), ["Status from “authorized” to “completed”, amount from “1250.50” to “900.00”, payment from empty to “paid”", "Added"]);
	assert.equal(log[0].actor, ACTOR.name);
});

test("only a record nothing uses and nothing was counted for can be deleted", async () => {
	const { sqlite, db, site, placement, sponsor, creative, order, flight } = await setUp();
	for (const [table, id] of [["sites", site], ["placements", placement], ["sponsors", sponsor], ["creatives", creative], ["orders", order]] as [Table, number][]) {
		await assert.rejects(remove(db, table, id, ACTOR, NOW), /in use/);
	}
	sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-10', ${placement}, ${flight}, ${site}, ${creative}, 1)`);
	await assert.rejects(remove(db, "flights", flight, ACTOR, NOW), /has counts/);
	assert.deepEqual((await days(db, flight)).map((one) => ({ ...one })), [{ day: "2027-01-10", served: 1, seen: 0, clicks: 0 }]);
	sqlite.exec("DELETE FROM totals");
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	const all = await load(db);
	assert.equal(all.flights.some((one) => one.id === flight) || all.orders.some((one) => one.id === order), false);
	assert.equal((await history(db, "orders", order))[0].what, "Deleted");
});

test("a booking makes every record at once, and pausing its order stops it", async () => {
	const { db, placement, flight, shows } = await setUp();
	await remove(db, "flights", flight, ACTOR, NOW);
	const id = await book(db, { sponsored: "northwind", desc: "Again.", ctatext: "Go", url: "https://northwind.example/", kind: "comp", starts: "2027-01-01", ends: "", share: 1, placements: [String(placement)] }, ACTOR, NOW);
	const all = await load(db);
	const order = all.orders.find((one) => one.id === id)!;
	assert.equal(all.sponsors.filter((one) => one.name.toLowerCase() === "northwind").length, 1);
	assert.deepEqual([order.kind, all.flights.find((one) => one.order_id === id)?.tier], ["comp", "paid"]);
	assert.ok((await shows())?.token);
	await setPaused(db, id, true, ACTOR, NOW);
	assert.equal((await shows())?.token, undefined);
	await assert.rejects(setPaused(db, id, true, ACTOR, NOW), /isn’t running/);
	await setPaused(db, id, false, ACTOR, NOW);
	assert.ok((await shows())?.token);
});

test("a goal is spread over the days a flight has left, and stops it once served", async () => {
	const { sqlite, db, order, flight, shows, state } = await setUp();
	await add(db, "orders", { ends: "2027-01-19" }, order);
	await add(db, "flights", { goal: 100 }, flight);
	const served = (day: string, count: number) => sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) SELECT '${day}', placement_id, id, 1, creative_id, ${count} FROM flights WHERE id = ${flight} ON CONFLICT DO UPDATE SET served = ${count}`);
	const token = ((await shows()) as { token: string }).token;
	const kept = async () => (await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, "https://shop.example", NOW))?.placements[0].keep;
	const now = async () => [(await state()).state, Boolean(((await shows()) as { token?: string }).token), await kept()];

	// Ten days are left, today included, and 100 to serve: ten a day.
	served("2027-01-10", 9);
	assert.deepEqual(await now(), ["Live", true, true]);
	served("2027-01-10", 10);
	assert.deepEqual(await now(), ["Done for today", false, true]);
	// What was missed before raises today's part: 100 - 50 over ten days is five.
	served("2027-01-09", 50);
	served("2027-01-10", 4);
	assert.deepEqual(await now(), ["Live", true, true]);
	served("2027-01-10", 5);
	assert.deepEqual(await now(), ["Done for today", false, true]);
	served("2027-01-10", 50);
	assert.deepEqual(await now(), ["Goal reached", false, false]);
	await assert.rejects(add(db, "flights", { goal: "1.5" }, flight), /whole number/);
	await add(db, "flights", { goal: 0 }, flight);
	assert.deepEqual(await now(), ["Live", true, true]);
});

test("a sponsor's file holds their results and nothing else", async () => {
	const { sqlite, db, sponsor, placement, creative, order, orderValues, flight, flightValues, site } = await setUp();
	const other = await add(db, "sponsors", { name: "Contoso" });
	const theirs = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Not yours", ctatext: "Go", url: "https://contoso.example/" });
	const theirOrder = await add(db, "orders", { ...orderValues, sponsor_id: String(other), kind: "comp", amount: "50" });
	const theirFlight = await add(db, "flights", { ...flightValues, order_id: String(theirOrder), creative_id: String(theirs) });
	await add(db, "creatives", { name: "INTERNAL", desc: '=SUM(A1), "quoted"' }, creative);
	for (const [day, one, ad] of [["2027-01-09", flight, creative], ["2027-01-10", flight, creative], ["2026-12-31", flight, creative], ["2027-01-10", theirFlight, theirs]]) {
		sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('${day}', ${placement}, ${one}, ${site}, ${ad}, 8, 4, 1)`);
	}
	const asked = readAsked({ sponsor: String(sponsor) }, "2027-01-10");
	assert.deepEqual(asked, { sponsor, from: "2027-01-01", to: "2027-01-10" });
	const file = csv("Northwind", await report(db, asked));
	const lines = file.trim().split("\r\n");
	assert.equal(lines.at(-1), "Total,,,,16,8,50%,2,12.5%");
	assert.equal(lines.at(-3), `2027-01-09,Shop,Top,"'=SUM(A1), ""quoted""",8,4,50%,1,12.5%`);
	for (const secret of ["Contoso", "Not yours", "INTERNAL", "1250", "USD", "paid"]) assert.equal(file.includes(secret), false, secret);
	assert.equal((await report(db, { ...asked, sponsor: 0 })).rows.length, 3);

	await add(db, "orders", { payment: "paid" }, order);
	const { orders } = await load(db);
	assert.deepEqual(money(orders, { ...asked, sponsor: 0 }).map((one) => [one.kind, one.amount, one.paid]).sort(), [["Comp or barter", "50.00 USD", ""], ["House", "100.00 USD", ""], ["Paid", "1250.50 USD", "1250.50 USD"]]);
	assert.deepEqual(money(orders, { sponsor: 0, from: "2027-03-01", to: "2027-03-31" }), []);
});

test("a preview link shows its creative on our own sites until it ends or is turned off", async () => {
	const { db, creative } = await setUp();
	const ends = NOW + 100;
	const show = async (token: string, origin = "https://shop.example", now = NOW) => preview(db, { v: 1, site: "shop", token }, origin, now);
	const token = await previewToken(db, creative, ends);
	assert.equal(await show(token), null, "not made yet");
	await setPreview(db, creative, ends, ACTOR, NOW);
	assert.deepEqual([(await show(token))?.fields.sponsored, (await show(token))?.format], ["Northwind", "text"]);
	const other = await previewToken(db, creative, ends + 1);
	for (const refused of [await show(token, "https://evil.example"), await show(token, undefined, ends), await show(other), await show(token.replace(/^\d+/, "1")), await show(token.slice(0, -1) + (token.endsWith("0") ? "1" : "0"))]) assert.equal(refused, null);
	await setPreview(db, creative, 0, ACTOR, NOW);
	assert.equal(await show(token), null);
});

test("every list, form and record can be drawn", async () => {
	const { db } = await setUp();
	const all = await load(db);
	const shown = await report(db, readAsked({}, "2027-01-10"));
	const nothing = { ...all, sites: [], placements: [], sponsors: [], creatives: [], orders: [], flights: [] };
	for (const { view } of PAGES) {
		const records = view === "overview" || view === "reports" ? [] : all[view].map((one) => one.id);
		for (const id of [undefined, "new" as const, ...records]) {
			const blocks = screen({ view, id }, all, { changes: [], days: [], images: [], report: shown }, "https://flight.example", NOW);
			assert.equal(blocks[0].type, "header");
			assert.equal(blocks.some((block) => block.type === "form"), view === "reports" || (view !== "overview" && id !== undefined), `${view} ${id}`);
		}
		assert.ok(screen({ view }, nothing, { changes: [], days: [], images: [], report: shown }, "https://flight.example", NOW).length > 1);
	}
});

test("a database from the version before is brought up to date with its records", async () => {
	const sqlite = new DatabaseSync(":memory:");
	for (const statement of [...MIGRATIONS[0], ...MIGRATIONS[1]]) sqlite.exec(statement);
	sqlite.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
	sqlite.exec("INSERT INTO meta (key, value) VALUES ('version', '2'), ('secret', 'kept')");
	// Two Workers start at the same moment, and both find the old version.
	const [all, same] = await Promise.all([load(d1(sqlite)), load(d1(sqlite))]);
	assert.deepEqual(same, all);
	assert.deepEqual([all.flights.length, all.flights[0].enabled, all.orders[0].amount, all.orders[0].currency], [3, 1, 10000, "USD"]);
	// The plugin's records came along, turned off, under the sponsor already here.
	assert.deepEqual(all.flights.map((one) => standing(one, all, NOW)).map(({ state, problems }) => [state, problems]), [["Placement off", []], ["Live", []], ["Live", []]]);
	assert.deepEqual([all.sponsors.length, all.orders.length, all.sites.find((one) => one.key === "freewp")?.pages.length], [1, 2, 25]);
	assert.equal(sqlite.prepare("SELECT value FROM meta WHERE key = 'secret'").get()?.value, "kept");
});
