/** The board of deals: what is on it, where a card can go, and what moving one does. */

import { draw, done, find, has, press, shown } from "./screen.ts";

import assert from "node:assert/strict";
import { test } from "node:test";

import type { BoardBlock } from "../src/flight/board.ts";
import { deals } from "../src/flight/deals.ts";
import { load } from "../src/flight/load.ts";
import { boardOf } from "../src/flight/screens/board.ts";
import { moveDeal } from "../src/flight/stage.ts";
import { dayIn } from "../src/flight/time.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";

const { Board } = await import("../src/admin/Board.tsx");

const TODAY = dayIn(NOW, "UTC");

async function desk() {
	const records = await setUp();
	const { db, site, placement, order } = records;
	const pack = await add(db, "packages", { name: "Header for a week", placements: [String(placement)], days: 7, amount: "500", currency: "usd" });
	const prospect = await add(db, "prospects", { site_id: String(site), name: "Contoso", package_id: String(pack) });
	const read = () => load(db, { now: NOW, current: true });
	const board = async () => {
		const all = await read();
		return boardOf(
			deals(all, always(TODAY)).filter((one) => one.open),
			all,
		);
	};
	const column = async (stage: string) => {
		const its = (await board()).columns.find((one) => one.stage === stage);
		assert.ok(its);
		return its;
	};
	const move = async (view: string, id: number, to: string, seen?: unknown) =>
		moveDeal(db, view, id, { to, seen: seen === undefined ? (await read()).version : seen }, ACTOR, NOW);
	return { ...records, order, pack, prospect, board, column, move, read };
}

test("each column says how many deals it has and what they come to, and a card where it can go", async () => {
	const { db, order, prospect, column, site, pack } = await desk();
	await add(db, "orders", { name: "Spring", status: "draft", kind: "paid", amount: "1200", currency: "USD", starts: "2027-03-01", ends: "2027-03-31" }, order);
	await add(db, "prospects", { site_id: String(site), name: "Fabrikam", package_id: String(pack) });
	const first = await column("Prospect");
	assert.deepEqual([first.many, first.worth], [2, "$1,000.00"]);
	const card = first.cards.find((one) => one.key === `prospect-${prospect}`);
	assert.deepEqual(
		card?.ways.map(({ to, button }) => [to, button.action_id]),
		[
			["Contacted", "stage"],
			["Proposed", "stage"],
			["Held", "enlist"],
			["Lost", "stage"],
		],
	);
	const held = await column("Held");
	assert.equal(held.worth, "$1,200.00");
	assert.deepEqual(
		held.cards[0].ways.map(({ to, button }) => [to, button.confirm?.confirm]),
		[
			["Booked", "Authorize it"],
			["Lost", "Cancel the order"],
		],
	);

	// What is traded is no money, and what runs moves by its days alone.
	await add(db, "orders", { kind: "comp", trade: "Flour", trade_value: "900" }, order);
	assert.equal((await column("Held")).worth, "");
	await add(db, "orders", { status: "authorized", starts: "2027-01-01", ends: "" }, order);
	assert.deepEqual((await column("Running")).cards[0].ways, []);
});

test("a column draws a part of a long list, and counts all of it", async () => {
	const { sqlite, site, column } = await desk();
	sqlite.exec(
		`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60) INSERT INTO prospects (site_id, name, at) SELECT ${site}, 'P' || i, 1 FROM n`,
	);
	const its = await column("Prospect");
	assert.deepEqual([its.many, its.cards.length], [61, 50]);
});

test("moving a card keeps a prospect's stage, and authorizes or cancels a draft, once", async () => {
	const { db, prospect, order, column, move, read } = await desk();
	assert.equal(await move("prospects", prospect, "proposed"), "Moved to Proposed.");
	assert.equal((await column("Proposed")).cards[0].key, `prospect-${prospect}`);
	assert.match(await move("prospects", prospect, "lost"), /last tab/);
	await assert.rejects(move("prospects", prospect, "won"), /can’t go there/);
	await assert.rejects(move("sites", 1, "authorized"), /can’t go there/);
	await assert.rejects(move("prospects", prospect, "new", "newest"), /Nothing was moved/);

	await add(db, "orders", { status: "draft", starts: "2027-03-01", ends: "2027-03-31" }, order);
	const before = (await read()).version;
	assert.equal(await move("orders", order, "authorized"), "Authorized.");
	assert.equal((await column("Booked")).many, 1);
	await assert.rejects(move("orders", order, "cancelled"), /Only a draft/);
	await add(db, "orders", { status: "draft" }, order);
	await assert.rejects(move("orders", order, "cancelled", before), /was changed since/);
	assert.match(await move("orders", order, "cancelled"), /free for others/);
	assert.equal((await everything(db)).orders.find((one) => one.id === order)?.status, "cancelled");
});

const button = (label: string, action_id: string, value: unknown, confirm?: object) => ({
	type: "button",
	label,
	action_id,
	value,
	...(confirm && { confirm }),
});
const ASK = { title: "Authorize Spring?", text: "Its ads run.", confirm: "Yes, authorize it", deny: "Not yet" };
const BOARD = {
	type: "board",
	block_id: "board",
	columns: [
		{
			stage: "Prospect",
			many: 3,
			worth: "$500.00",
			cards: [
				{
					...{
						key: "a",
						open: button("#1 Contoso", "go:prospects", { view: "prospects", id: 1 }),
						about: "A week",
						worth: "$500.00",
						dates: "",
						waits: "Follow up.",
					},
					ways: [
						{ to: "Contacted", button: button("Move to Contacted", "stage", "on") },
						{ to: "Lost", button: button("Mark as lost", "stage", "lost") },
					],
				},
			],
		},
		{ stage: "Contacted", many: 0, worth: "", cards: [] },
		{
			stage: "Held",
			many: 1,
			worth: "",
			cards: [
				{
					...{ key: "b", open: button("#2 Spring", "go:orders", { view: "orders", id: 2 }), about: "", worth: "", dates: "", waits: "" },
					ways: [{ to: "Booked", button: button("Authorize it", "stage", "yes", ASK) }],
				},
			],
		},
		{
			stage: "Booked",
			many: 1,
			worth: "",
			cards: [{ ...{ key: "c", open: button("#3 Fixed", "go:orders", { view: "orders", id: 3 }), about: "", worth: "", dates: "", waits: "" }, ways: [] }],
		},
	],
} as unknown as BoardBlock;

test("a card is moved with its button, dragged with a mouse, and asks before an order goes live", async () => {
	const sent: { action_id?: string; value?: unknown }[] = [];
	const { box, close } = await draw(Board, { block: BOARD, send: (one: object) => void sent.push(one) });
	const last = () => sent.at(-1)?.value;
	assert.ok(box.textContent?.includes("And 2 more"));
	await press(find("button", "Contoso", box));
	assert.deepEqual(last(), { view: "prospects", id: 1 });
	await press(find("button", "Move Contoso", box));
	await press(await shown("[role=menuitem]", "Move to Contacted"));
	assert.equal(last(), "on");
	assert.ok(!has("button", "Move Fixed", box), "one that only the days move has no button");

	const card = (name: string) => find("li", name, box);
	const fire = (on: HTMLElement, kind: string) => {
		const event = new Event(kind, { bubbles: true, cancelable: true });
		return done(() => on.dispatchEvent(event)).then(() => event.defaultPrevented);
	};
	const stage = (name: string) => find("section", name, box);
	const drag = async (name: string, to: () => HTMLElement) => {
		await fire(card(name), "dragstart");
		const takes = await fire(to(), "dragover");
		if (takes) await fire(to(), "drop");
		await fire(card(name), "dragend");
		return takes;
	};
	const count = sent.length;
	assert.equal(await drag("Contoso", () => stage("Booked")), false, "it can't go there");
	assert.equal(sent.length, count);
	assert.equal(await drag("Contoso", () => stage("Contacted")), true);
	assert.deepEqual([sent.length, last()], [count + 1, "on"]);
	assert.ok(!has(".flight-out", "", box), "the place for lost ones is there only while one is dragged");
	await drag("Contoso", () => find(".flight-out", "", box));
	assert.equal(last(), "lost");

	// An order asks first, also when it was dragged.
	await drag("Spring", () => stage("Booked"));
	assert.equal(last(), "lost");
	await press(await shown("button", "Not yet"));
	assert.equal(last(), "lost");
	await drag("Spring", () => stage("Booked"));
	await press(await shown("button", "Yes, authorize it"));
	assert.equal(last(), "yes");

	// A finger scrolls the stages, so it drags nothing.
	await done(() => card("Contoso").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" })));
	assert.equal(await fire(card("Contoso"), "dragstart"), true);
	await press(find("button", "Contacted 0", box));
	await close();
});
