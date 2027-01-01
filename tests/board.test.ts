/** The board of deals: what is on it, where a card can go, and what moving one does. */

import { done, draw, find, has, press, shown, until, window } from "./screen.ts";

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
		card?.ways.map(({ to, button, stays }) => [to, button.action_id, button.confirm?.confirm ?? stays]),
		[
			["Contacted", "stage", true],
			["Proposed", "stage", true],
			["Held", "enlist", "Make them a sponsor"],
			["Lost", "stage", "Mark as lost"],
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
						due: true,
					},
					ways: [
						{ to: "Contacted", button: button("Move to Contacted", "stage", "on"), stays: true },
						{ to: "Lost", button: button("Mark as lost", "stage", "lost"), stays: true },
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

	// Each stage is 100 wide, beside the one before, and the place for lost ones is under them.
	const stages = () => [...box.querySelectorAll<HTMLElement>(".flight-stage")];
	const real = window.Element.prototype.getBoundingClientRect;
	window.Element.prototype.getBoundingClientRect = function (this: Element) {
		const at = stages().indexOf(this as HTMLElement);
		if (at >= 0) return new window.DOMRect(at * 100, 0, 100, 500) as DOMRect;
		if (this.classList.contains("flight-out")) return new window.DOMRect(0, 600, 800, 50) as DOMRect;
		return new window.DOMRect(10, 10, 50, 50) as DOMRect;
	};
	const card = (name: string) => find("li", name, box);
	const x = (name: string) => stages().indexOf(find("section", name, box)) * 100 + 50;
	const mouse = (on: EventTarget, kind: string, clientX: number, clientY: number) =>
		done(() => on.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, clientX, clientY })));
	const drag = async (name: string, to: [number, number], while_ = () => {}) => {
		await mouse(card(name), "mousedown", 20, 20);
		await mouse(document, "mousemove", 30, 20);
		await mouse(document, "mousemove", ...to);
		await mouse(document, "mousemove", to[0] + 1, to[1]);
		while_();
		await mouse(document, "mouseup", ...to);
		// The press that ends a drag is no press on what comes under it, for a moment.
		await done(() => {}, 80);
	};
	const count = sent.length;
	await drag("Contoso", [x("Booked"), 50], () => assert.equal(find("section", "Booked", box).dataset.takes, "no"));
	assert.equal(sent.length, count, "it can't go there");
	await drag("Contoso", [x("Contacted"), 50], () => assert.equal(find("section", "Contacted", box).dataset.over, "true"));
	assert.deepEqual([sent.length, last()], [count + 1, "on"]);
	assert.ok(!has(".flight-out", "", box), "the place for lost ones is there only while one is dragged");
	await drag("Contoso", [50, 620]);
	assert.equal(last(), "lost");

	// An order asks first, also when it was dragged.
	await drag("Spring", [x("Booked"), 50]);
	assert.equal(last(), "lost");
	await press(await shown("button", "Not yet"));
	assert.equal(last(), "lost");
	await drag("Spring", [x("Booked"), 50]);
	await press(await shown("button", "Yes, authorize it"));
	assert.equal(last(), "yes");

	// A finger that holds a card for a moment drags it, and one that moves on scrolls.
	const touch = (kind: string, clientX: number, clientY: number, ms = 20) =>
		done(() => {
			const event = new window.TouchEvent(kind, { bubbles: true, cancelable: true });
			const points = [{ clientX, clientY, identifier: 1 }];
			Object.defineProperty(event, "touches", { value: kind === "touchend" ? [] : points });
			Object.defineProperty(event, "changedTouches", { value: points });
			card("Contoso").dispatchEvent(event);
		}, ms);
	const before = sent.length;
	await touch("touchstart", 20, 20);
	await touch("touchmove", 60, 20, 300);
	assert.ok(!has(".flight-lifted"), "that was a scroll");
	await touch("touchend", 60, 20);
	await touch("touchstart", 20, 20, 300);
	assert.ok(has(".flight-lifted"));
	await touch("touchmove", x("Contacted"), 50);
	await touch("touchmove", x("Contacted") + 1, 50);
	await touch("touchend", x("Contacted") + 1, 50);
	assert.deepEqual([sent.length, last()], [before + 1, "on"]);
	window.Element.prototype.getBoundingClientRect = real;
	await press(find("button", "Contacted 0", box));
	await close();
});

test("a card is in its new stage at once, and back when the server refuses", async () => {
	let answer = () => {};
	const send = () => new Promise<void>((done) => (answer = done));
	const { box, show, close } = await draw(Board, { block: BOARD, send });
	const stage = (name: string) => find("section", name, box);
	await press(find("button", "Move Contoso", box));
	await press(await shown("[role=menuitem]", "Move to Contacted"));
	assert.ok(has("li", "Contoso", stage("Contacted: 1")), "before the server answered");
	assert.ok(!has("li", "Contoso", stage("Prospect: 2")));
	await until(() => document.activeElement === find("button", "Move Contoso", box), "the focus on its button");
	await done(() => answer());
	assert.ok(has("li", "Contoso", stage("Prospect: 3")), "nothing came of it");
	// What the server says replaces what was shown.
	await show({ block: { ...BOARD, columns: BOARD.columns.slice(0, 2) }, send });
	assert.equal(box.querySelectorAll(".flight-stage").length, 2);
	await close();
});

test("an empty stage is closed until someone opens it, and the browser remembers", async () => {
	localStorage.clear();
	const first = await draw(Board, { block: BOARD, send: () => {} });
	assert.equal(find("section", "Contacted", first.box).dataset.shut, "true");
	assert.equal(find("section", "Prospect", first.box).dataset.shut, undefined);
	await press(find("button", "Open Contacted", first.box));
	await press(find("button", "Close Prospect", first.box));
	await first.close();
	const second = await draw(Board, { block: BOARD, send: () => {} });
	assert.equal(find("section", "Contacted", second.box).dataset.shut, undefined);
	assert.equal(find("section", "Prospect", second.box).dataset.shut, "true");
	await second.close();
	localStorage.setItem("flight-board-shut", "{");
	const third = await draw(Board, { block: BOARD, send: () => {} });
	assert.equal(find("section", "Prospect", third.box).dataset.shut, undefined, "what can't be read is no choice");
	await third.close();
	localStorage.clear();
});
