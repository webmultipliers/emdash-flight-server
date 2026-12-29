/** Every button on every screen of the admin, pressed once on a server of its own: each does something, or says why it doesn't. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PAGES } from "../src/flight/places.ts";
import { addAccount } from "../src/flight/accounts.ts";
import { saveKey } from "../src/flight/api.ts";
import { recordPayment } from "../src/flight/billing.ts";
import { saveConnection } from "../src/flight/connections.ts";
import { giveCredit, useCredit } from "../src/flight/credits.ts";
import { keepFigure } from "../src/flight/figures.ts";
import { TRIES } from "../src/flight/found.ts";
import { chooseFor, importNow, readImport } from "../src/flight/import.ts";
import { writeInvoice } from "../src/flight/invoices.ts";
import { load } from "../src/flight/load.ts";
import { addNote } from "../src/flight/notes.ts";
import { openPick } from "../src/flight/pick.ts";
import { saveRules } from "../src/flight/rules.ts";
import { setShare } from "../src/flight/shares.ts";
import { setArchived } from "../src/flight/store.ts";
import { keepTemplate } from "../src/flight/templates.ts";
import { saveView } from "../src/flight/views.ts";
import { storage } from "./helpers.ts";
import { env } from "./platform.ts";
import { type Answer, BY, day, REAL, two } from "./two.ts";

interface Button {
	type: string;
	action_id: string;
	label?: string;
	value?: unknown;
}
type Its = Awaited<ReturnType<typeof full>>;

const tablesOf = ({ sqlite }: Pick<Awaited<ReturnType<typeof two>>, "sqlite">) =>
	(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((one) => one.name);

/** A server with something of everything, so that its screens have all of their buttons. */
async function full() {
	const its = await two();
	const { sqlite, db, put, sponsor, creative, placement, site, order, theirs } = its;
	const shelf = storage();
	Object.assign(env, { MEDIA: shelf.bucket });
	// Nothing here reaches another server.
	globalThis.fetch = async () => new Response("{}", { status: 500 });
	const all = () => load(db, { now: REAL, ids: { sponsors: [sponsor], orders: [order], packages: [theirs.packages], creatives: [creative] } });

	await put("sites", { business: "Loaf Ltd", selling: true, listing: true, reply_to: "me@shop.example", address: "ads.shop.example" }, site);
	// An order that is over and paid, one that is long over, and one that waits.
	const past = await put("orders", { ...its.orderValues, name: "Past", starts: day(-60), ends: day(-30), amount: "100" });
	const ran = await put("flights", { ...its.flightValues, order_id: past, starts: day(-60), ends: day(-30), voice: 50 });
	for (let at = 60; at >= 30; at--)
		sqlite.exec(
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('${day(-at)}', ${placement}, ${ran}, ${site}, ${creative}, 100, 60, 1); INSERT INTO requests (day, placement_id, requests, filled) VALUES ('${day(-at)}', ${placement}, 200, 200)`,
		);
	// What isn't in the log yet on a day isn't audited for it.
	sqlite.exec(`UPDATE changes SET at = ${REAL - 90 * 86400}`);
	const gone = await put("sponsors", { name: "Gone Ltd" });
	const old = await put("orders", { ...its.orderValues, sponsor_id: gone, name: "Old", starts: day(-800), ends: day(-700), amount: "", kind: "comp" });
	await recordPayment(db, past, { amount: "40", day: day(-40) }, BY, REAL);
	await writeInvoice(db, past, {}, BY, REAL);
	await giveCredit(db, { sponsor }, { amount: "30", currency: "USD", why: "Sorry" }, BY, REAL);
	await useCredit(db, past, "10", BY, REAL);
	await keepFigure(db, past, null, { name: "Newsletter opens", number: "12", starts: day(-60), ends: day(-50), source: "Mail" }, BY, REAL);
	await setShare(db, { name: "Pat", of: `placement:${placement}`, percent: "10", starts: day(0) }, day(0).slice(0, 7), BY, REAL);
	await addNote(db, db, { table: "orders", id: past, text: "Call them", person: "ada" }, { ...BY, id: "ada" }, REAL, "https://ads.example");
	await saveView(db, { id: "ada", name: "ada@example.com", administrator: true, shares: true }, { list: "orders", name: "Mine", given: {}, columns: {} }, REAL);
	await saveConnection(db, "send", null, { name: "CRM", url: "https://crm.example/in", covers: ["orders"] }, BY, REAL);
	await saveKey(db, null, { name: "Script", may: "read", all: true }, BY, REAL);
	const account = await addAccount(db, { name: "Ann", sponsor: String(sponsor), role: "order" }, BY, REAL);
	await keepTemplate(db, "packages", theirs.packages, await all(), BY, REAL);
	sqlite.exec(`UPDATE templates SET waits = 1; UPDATE placements SET fill_1 = 'network', fill_2 = 'house' WHERE id = ${placement}`);
	await openPick(db, placement, REAL);
	sqlite.exec(`UPDATE picks SET selector = '#top', position = 'after', page = '/' WHERE placement_id = ${placement}`);
	sqlite.exec(`UPDATE creatives SET preview_ends = ${REAL + 86400} WHERE id = ${creative}`);
	// An archived sponsor, an ad whose link is dead, more orders than one page of the list holds, and an account to be paid with.
	await setArchived(db, "sponsors", gone, true, BY, REAL);
	const dead = await put("creatives", { sponsor_id: sponsor, sponsored: "Dead", desc: "Bread", ctatext: "Buy", url: "https://gone.example/" });
	sqlite.prepare("UPDATE creatives SET found = ? WHERE id = ?").run(JSON.stringify({ dead: { "https://gone.example/": [TRIES, "Not found"] } }), dead);
	const columns = (sqlite.prepare("SELECT name FROM pragma_table_info('orders') WHERE name != 'id'").all() as { name: string }[])
		.map((one) => `"${one.name}"`)
		.join();
	sqlite.exec(
		`WITH RECURSIVE many (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM many WHERE n < 60) INSERT INTO orders (${columns}) SELECT ${columns} FROM many, orders WHERE id = ${order}`,
	);
	sqlite.exec(`INSERT INTO pay_accounts (id, secret, live, at, looked) VALUES (1, 'x', 0, 1, 1)`);
	// Two imports: one is done and waits for its pictures, one waits for an answer.
	const exported = new Uint8Array(readFileSync(new URL("./fixtures/revive.sql", import.meta.url)));
	await readImport(db, exported, BY, REAL);
	const { id: done } = sqlite.prepare("SELECT id FROM imports").get() as { id: number };
	await chooseFor(db, done, { time_zone: "UTC", currency: "USD", pictures: "https://ads.harbour.example.com/images" });
	await importNow(db, done, BY, REAL);
	await readImport(db, exported, BY, REAL);
	// An hour of views that waits for a word, today for the server and the website, because reports open on this month, and a website with rules of its own for what counts.
	sqlite.exec(
		`INSERT INTO set_aside (placement_id, hour, networks, came, usual, served, seen, clicks, crowd, taken) VALUES (${placement}, ${Math.floor(REAL / 86400) * 24 + 12}, '[[64500,50]]', 50, 2, 40, 10, 0, '[]', '[]')`,
	);
	await saveRules(db, site, { countries: "NL" }, BY, REAL);
	const tables = tablesOf(its);
	const more: [string, number][] = [
		["orders", past],
		["orders", old],
		["sponsors", gone],
		["creatives", dead],
		["accounts", account],
		["templates", 1],
		["traffic", site],
	];
	return { ...its, tables, more };
}
/** A server on which nothing was ever sold, with one ad that was served if it is asked for: its first screen leads to a first sale. */
async function early(served: boolean) {
	const its = await two();
	const { sqlite, put, site, placement } = its;
	for (const one of [
		"flights",
		"mentions",
		"orders",
		"creatives",
		"sponsors",
		"sponsor_requests",
		"prospects",
		"packages",
		"totals",
		"waitlist",
		"letters",
		"agreements",
		"agreement_asks",
		"order_changes",
		"ad_answers",
		"proposals",
	])
		sqlite.exec(`DELETE FROM ${one}`);
	sqlite.exec(`DELETE FROM placements WHERE id != ${placement}; DELETE FROM sites WHERE id != ${site}`);
	if (served) {
		await its.ada.press("test-ad", placement);
		sqlite.exec(
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) SELECT '${day(0)}', placement_id, id, ${site}, creative_id, 1 FROM flights`,
		);
		await put("packages", { site_id: site, name: "A week", placements: [String(placement)], days: 7, amount: "10", currency: "USD" });
	}
	const none: [string, number][] = [];
	return { ...its, tables: tablesOf(its), more: none };
}
const WORLDS = { full, "nothing yet": () => early(false), "one ad served": () => early(true) };
type World = keyof typeof WORLDS;
const kept = ({ sqlite, tables }: Its) => JSON.stringify(tables.map((name) => sqlite.prepare(`SELECT * FROM ${name}`).all()));

/** Every button in what a screen says, wherever it is in it. */
function* buttonsIn(some: unknown): Generator<Button> {
	if (typeof some !== "object" || some === null) return;
	const one = some as Button;
	if (one.type === "button" && typeof one.action_id === "string") yield one;
	for (const inner of Object.values(some)) yield* buttonsIn(inner);
}

/** Sent by a part that is drawn, not by a button in what a screen says. tests/drawing.test.ts sends them, and what they do has tests of its own. */
const DRAWN = ["many-do", "view-save", "view-drop", "move"];
/** What each server's screens are opened at: the menu, and the records that have something to press. */
async function places(its: Its, world: World): Promise<[at: string, view: string, id?: number][]> {
	if (world !== "full") return [["overview", "overview"]];
	const { theirs, order, sponsor, creative, flight, placement, site, more } = its;
	const ours = { orders: order, sponsors: sponsor, creatives: creative, flights: flight, placements: placement, sites: site };
	return [
		...PAGES.map(({ view }): [string, string] => [view, view]),
		...[...Object.entries({ ...theirs, requests: 1, letters: 1 }), ...Object.entries(ours), ...more].map(([view, id]): [string, string, number] => [
			`one of ${view}`,
			view,
			id,
		]),
	];
}

test("every button does something, or says why it can't", async () => {
	const found = new Map<string, { button: Button; path: Button[]; at: string; world: World }>();
	const nothing: string[] = [];
	for (const world of Object.keys(WORLDS) as World[]) {
		// The same button for another record is no other one.
		const take = (screen: unknown, at: string, path: Button[]) => {
			for (const button of buttonsIn(screen)) {
				const name = `${button.action_id.replace(/\d+/g, "")} on ${at}`;
				if (!button.action_id.startsWith("go:") && !found.has(name)) found.set(name, { button, path, at, world });
			}
		};
		const its = await WORLDS[world]();
		for (const [at, view, id] of await places(its, world)) take(await its.ada.visit(view, id), at, []);
		// What is taken while this runs is pressed too: a press can bring buttons of its own, such as the one that takes it back.
		for (const [name, step] of found) {
			if (step.world !== world) continue;
			const { button, path, at } = step;
			const own = await WORLDS[world]();
			for (const one of path) await own.ada.press(one.action_id, one.value);
			const before = kept(own);
			const answer: Answer = await own.ada.press(button.action_id, button.value);
			if (!answer.toast && kept(own) === before) nothing.push(name);
			if (path.length < 3) take(answer, at, [...path, button]);
		}
	}
	assert.deepEqual(nothing, []);

	const plugin = readFileSync(new URL("../src/flight/plugin.ts", import.meta.url), "utf8");
	const known = [...plugin.matchAll(/^\t\tcase "([a-z-]+)":/gm)].map((one) => one[1]);
	const pressed = new Set([...found.values()].map((one) => one.button.action_id));
	assert.deepEqual(
		known.filter((one) => !pressed.has(one) && !DRAWN.includes(one)),
		[],
		"nothing here has a button for these: add what brings it on to full(), so that it is pressed",
	);
});
