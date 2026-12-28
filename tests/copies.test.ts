/** A flight that is made from another one is sold for exactly as much: each of its columns is copied, or named here with why not. */

import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { amend, COPIED, quoting, type Weighed, type Wish } from "../src/flight/amend.ts";
import { rememberServer } from "../src/flight/address.ts";
import { recordPayment, renew } from "../src/flight/billing.ts";
import { isFilling, TIERS } from "../src/flight/engine.ts";
import { writeInvoice } from "../src/flight/invoices.ts";
import { correspond, sendLetters } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { namedOn } from "../src/flight/named.ts";
import { SOLD } from "../src/flight/orders.ts";
import { forget } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";

/** What each column of a flight is here, never what it is when nobody said. A new column needs a value. */
const SET: Record<string, string | number> = {
	...{ order_id: 1, creative_id: 1, placement_id: 1, tier: "exclusive", share: 4, voice: 30, goal: 900, turns: 3, more: "[[2,1]]" },
	...{ starts: "2027-01-02", ends: "2027-01-30", enabled: 1, pages: '["/blog/*"]', except_pages: '["/shop"]', devices: '["phone"]' },
	...{ regions: "Texas, US", cities: "Austin, Texas, US", languages: "nl", sources: "search", data: "less", clock: "reader" },
	...{ countries: '["US"]', weekdays: "[1,2,3]", hours: "9-17", price: 70000, pays: "trade", joined: 1 },
};
const row = (sqlite: DatabaseSync, id: number) => ({ ...sqlite.prepare("SELECT * FROM flights WHERE id = ?").get(id) }) as Record<string, unknown>;

async function filled(more: Record<string, string | number> = {}) {
	const its = await setUp();
	const { db, sqlite, flight, sponsor } = its;
	await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "Northwind", desc: "Boots.", ctatext: "See", url: "https://northwind.example/" });
	const values = { ...SET, ...more };
	const columns = (sqlite.prepare("PRAGMA table_info(flights)").all() as { name: string; dflt_value: string | null }[]).filter((one) => one.name !== "id");
	for (const { name, dflt_value } of columns) {
		assert.ok(name in values, `Say in this test what a flight’s new column ${name} is, and whether a renewal and a pause copy it.`);
		if (!(name in more) && name !== "enabled") assert.notEqual(String(values[name]), dflt_value?.replaceAll("'", ""), `${name} has to be something`);
		sqlite.prepare(`UPDATE flights SET ${name} = ? WHERE id = ?`).run(values[name], flight);
	}
	return { ...its, columns: columns.map((one) => one.name), its: row(sqlite, flight) };
}
/** Every column but those that are named has to be as it was. */
function same(copy: Record<string, unknown>, from: Record<string, unknown>, columns: string[], but: Record<string, unknown>) {
	for (const name of columns) assert.deepEqual(copy[name], name in but ? but[name] : from[name], name);
}

test("a renewal copies every column of a flight, and only moves its days", async () => {
	const { db, sqlite, order, columns, its } = await filled();
	const next = await renew(db, order, { starts: "2027-02-01" }, ACTOR, NOW);
	const copy = sqlite.prepare("SELECT id FROM flights WHERE order_id = ?").get(next.id) as { id: number };
	same(row(sqlite, copy.id), its, columns, { order_id: next.id, starts: "2027-02-02", ends: "2027-03-02", joined: 0 });
});

test("a break copies every column of a flight to the part after it", async () => {
	const all = (await setUp()).sqlite
		.prepare("PRAGMA table_info(flights)")
		.all()
		.map((one) => String(one.name));
	assert.deepEqual([...COPIED.split(", "), "id", "starts", "ends", "price"].sort(), all.sort());
	// One with a goal can't have a break, and what a trade is worth isn't split.
	const { db, sqlite, site, placement, order, flight, columns, its } = await filled({ goal: 0, pays: "", price: 125050, starts: "2027-01-01", ends: "" });
	const pack = await add(db, "packages", {
		...{ site_id: String(site), name: "Top spot", placements: [String(placement)], voice: 30, price: "1250.50", currency: "USD", days: 31, open: true },
		...{ changing: true, voice_least: 20, voice_most: 60, pause_most: 10 },
	});
	sqlite.prepare("UPDATE orders SET package_id = ? WHERE id = ?").run(pack, order);
	const wish: Wish = { kind: "pause", starts: "2027-01-15", days: 5 };
	const { mark } = (await quoting(db, order, wish, NOW)) as Weighed;
	const back = `https://ads.example/order/${(await linksOf(db, order)).order}`;
	assert.equal((await amend(db, order, wish, mark, "Shop", back, NOW)).did, "made");
	const [first, second] = [row(sqlite, flight), row(sqlite, flight + 1)];
	same(first, its, columns, { ends: "2027-01-14", price: first.price });
	same(second, its, columns, { starts: "2027-01-20", price: second.price });
	assert.equal(Number(first.price) + Number(second.price), 125050);
});

test("a tier is sold when it isn't one of what fills an empty place, and only SOLD() says so in SQL", async () => {
	const { sqlite, db, site, sponsor, flight } = await setUp();
	for (const tier of TIERS) assert.equal(sqlite.prepare(`SELECT ${SOLD(`'${tier}'`)} AS sold`).get()?.sold, isFilling(tier) ? 0 : 1, tier);
	await add(db, "sponsors", { listed: true }, sponsor);
	assert.equal((await namedOn(db, site, "2027-01-10")).length, 1);
	for (const tier of TIERS.filter(isFilling)) {
		sqlite.prepare("UPDATE flights SET tier = ? WHERE id = ?").run(tier, flight);
		assert.equal((await namedOn(db, site, "2027-01-10")).length, 0, tier);
	}
	const { readdirSync, readFileSync } = await import("node:fs");
	const folder = new URL("../src/flight/", import.meta.url);
	const files = (readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith(".ts") && name !== "orders.ts");
	const own = files.filter((name) =>
		/\btier\s*(?:<>|!=(?!=)|NOT IN\b|=(?!=)\s*'(?:house|affiliate|network)')/.test(readFileSync(new URL(name, folder), "utf8")),
	);
	assert.deepEqual(own, [], "these say for themselves which tiers are sold");
});

test("removing personal details takes out billing details and what was written with an answer", async () => {
	const { db, sqlite, sponsor, order, creative } = await setUp();
	const person = "Ada Lovelace, 12 Secret Street";
	await add(db, "sponsors", { contact: "ada@northwind.example Ada", billing: person, notes: person }, sponsor);
	sqlite
		.prepare("INSERT INTO ad_answers (order_id, creative_id, at, ad, note, status, reply) VALUES (?, ?, ?, '{}', ?, 'new', ?)")
		.run(order, creative, NOW, person, person);
	await forget(db, sponsor, ACTOR, NOW);
	const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
	for (const { name } of tables) assert.doesNotMatch(JSON.stringify(sqlite.prepare(`SELECT * FROM "${name}"`).all()), /Lovelace|Secret Street|ada@/, name);
});

test("the name of a sponsor who is a person goes too, once it is changed, and so does an address in what a mail service said", async () => {
	const { db, sqlite, sponsor, order } = await setUp();
	await add(db, "sites", { business: "Loaf Ltd", letters: "auto", reply_to: "desk@shop.example" }, 1);
	await add(db, "sponsors", { name: "Ada Lovelace" }, sponsor);
	await add(db, "sponsors", { name: "Countess Ada", contact: "ada@northwind.example" }, sponsor);
	await writeInvoice(db, order, {}, ACTOR, NOW);
	await rememberServer(db, "https://ads.example");
	await correspond(db, NOW);
	await recordPayment(db, order, { amount: "1", day: "2027-01-10" }, ACTOR, NOW);
	sqlite.exec(
		`INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES ('x', 'live', 1, 1, ${NOW}, 'ada@northwind.example', 'Hi', 'Hi', 'waiting', 1)`,
	);
	const refuses = { isAvailable: () => true, send: async () => Promise.reject(new Error("E_VALIDATION_ERROR: <ada@northwind.example> is no address")) };
	await sendLetters(db, refuses, NOW);
	assert.match(String(sqlite.prepare("SELECT error FROM letters WHERE key = 'x'").get()?.error), /the address/);
	const everywhere = () =>
		(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
			.map(({ name }) => `${name}: ${JSON.stringify(sqlite.prepare(`SELECT * FROM "${name}"`).all())}`)
			.join("\n");
	await forget(db, sponsor, ACTOR, NOW);
	assert.doesNotMatch(everywhere(), /Lovelace|ada@/);
	await add(db, "sponsors", { name: "Sponsor 1" }, sponsor);
	assert.doesNotMatch(everywhere(), /Lovelace|Countess|ada@/);
	assert.equal(JSON.parse(String(sqlite.prepare("SELECT words FROM invoices").get()?.words)).to, "Sponsor 1");
});
