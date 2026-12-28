/** What draws the admin's screens, part by part: tables, forms, the picker of placements, the calendar, and what holds them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import type { Block, BlockInteraction } from "@emdash-cms/blocks";

import type { CalendarBlock, Mark } from "../src/flight/calendar.ts";
import type { Listing } from "../src/flight/screens/shared.ts";
import { done, draw, field, find, has, key, press, type, shown } from "./screen.ts";

const { Blocks } = await import("../src/admin/Blocks.tsx");
const { Table } = await import("../src/admin/Table.tsx");
const { Calendar } = await import("../src/admin/Calendar.tsx");
const { Form } = await import("../src/admin/Form.tsx");

type Pressed = { type: string; action_id: string; value?: unknown; values?: Record<string, unknown> };
/** Where what is pressed goes. */
function taking() {
	const sent: Pressed[] = [];
	return { sent, send: (what: BlockInteraction) => void sent.push(what as Pressed), last: () => sent.at(-1) };
}
const cells = (box: HTMLElement, row: number) => [...box.querySelectorAll(`tbody tr:nth-child(${row}) td`)].map((one) => one.textContent);
const column = (box: HTMLElement) => [...box.querySelectorAll("tbody tr td:first-child")].map((one) => one.textContent);

const COLUMNS = [
	{ key: "open", label: "Order", format: "element" as const },
	{ key: "status", label: "Status", format: "badge" as const },
	{ key: "served", label: "Served", format: "number" as const },
	{ key: "note", label: "Note", off: true as const },
];
const rowOf = (id: number, name: string, served: number) => ({
	open: { type: "button", action_id: "go:orders", label: `#${id} ${name}`, value: { view: "orders", id } },
	status: "Running",
	served,
	note: `Note ${id}`,
});
const LIST: Listing = {
	view: "orders",
	page: 1,
	size: 2,
	total: 40,
	search: "",
	show: "",
	sort: "",
	sorts: ["open", "served"],
	site: 0,
	saved: [],
	shares: true,
	tag: "",
	tags: [],
	ticks: true,
	shows: [
		{ key: "", label: "All", many: 40 },
		{ key: "live", label: "Running", many: 3 },
	],
	sites: [],
};
const list = (more: Partial<Listing> = {}) => ({
	type: "table" as const,
	block_id: "orders",
	columns: COLUMNS,
	rows: [rowOf(1, "Beta", 5), rowOf(2, "Alpha", 1200)],
	list: { ...LIST, ...more },
});

test("a table that came whole is sorted and paged here", async () => {
	localStorage.clear();
	const { sent, send } = taking();
	const rows = Array.from({ length: 30 }, (_, at) => rowOf(at + 1, `Order ${String(30 - at).padStart(2, "0")}`, at * 100));
	const { box, close } = await draw(Table, { block: { type: "table", block_id: "some", columns: COLUMNS, rows }, send });
	assert.equal(column(box).length, 25);
	assert.deepEqual(cells(box, 1), ["#1 Order 30", "Running", "0"]);
	await press(find("button", "Served", box));
	assert.deepEqual(cells(box, 1), ["#30 Order 01", "Running", "2,900"], "a number starts with the most");
	assert.equal(find("th", "Served", box).getAttribute("aria-sort"), "descending");
	await press(find("button", "Next", box));
	assert.equal(column(box).length, 5);
	await press(find("button", "Order", box));
	assert.equal(column(box)[0], "#30 Order 01", "and another order starts at the first page");
	assert.equal(column(box).length, 25);
	assert.deepEqual(sent, [], "without asking the server");
	await press(find("button", "#30 Order 01", box));
	assert.deepEqual(sent, [{ type: "block_action", action_id: "go:orders", value: { view: "orders", id: 30 } }]);
	await close();
});

test("a long list is sorted, paged and filtered by the server", async () => {
	localStorage.clear();
	const { send, last, sent } = taking();
	const { box, close } = await draw(Table, { block: list({ sort: "open", page: 2 }), send });
	const given = () => (last()?.value as { given: object }).given;
	assert.deepEqual(column(box), ["#1 Beta", "#2 Alpha"], "rows stay as the server sent them");
	await press(find("button", "Served", box));
	assert.deepEqual(last(), { type: "block_action", action_id: "go:orders", value: { view: "orders", given: { sort: "-served" } } });
	await press(find("button", "Next", box));
	assert.deepEqual(given(), { sort: "open", page: "3" });
	await press(find("[role=tab]", "Running", box));
	assert.deepEqual(given(), { show: "live" });
	assert.ok(!has("button", "Status", box), "and only by what the server can sort");
	assert.equal(sent.length, 3);
	await close();
});

test("a search waits until someone stopped typing, or presses Enter", async () => {
	localStorage.clear();
	const { sent, send } = taking();
	const { box, show, close } = await draw(Table, { block: list(), send });
	const search = find<HTMLInputElement>("input[type=search]", "", box);
	await type(search, "no");
	await type(search, "north");
	assert.equal(sent.length, 0);
	await done(() => {}, 450);
	assert.deepEqual(
		sent.map((one) => one.value),
		[{ view: "orders", given: { search: "north" } }],
	);
	// What was typed while the answer was on its way stays.
	await type(search, "northwind");
	await show({ block: list({ search: "north" }), send });
	assert.equal(search.value, "northwind");
	await key(search, "Enter");
	await done(() => {}, 450);
	assert.equal(sent.length, 2, "Enter doesn't wait, and what waited isn't sent as well");
	await show({ block: list({ search: "northwind" }), send });
	// Going back brings another search.
	await show({ block: list({ search: "" }), send });
	assert.equal(search.value, "");
	await close();
});

test("what is ticked stays as the pages turn, and is changed together", async () => {
	localStorage.clear();
	const { send, last } = taking();
	const { box, show, close } = await draw(Table, { block: list(), send });
	const tick = (name: string) => press(find("[role=checkbox]", name, box));
	await tick("Tick #1 Beta");
	assert.ok(has("button", "Change it", box));
	await show({ block: { ...list({ page: 2 }), rows: [rowOf(3, "Gamma", 1), rowOf(4, "Delta", 2)] }, send });
	assert.equal(find("[role=checkbox]", "Tick #3 Gamma", box).getAttribute("aria-checked"), "false");
	await tick("Tick all on this page");
	await press(find("button", "Change them", box));
	assert.deepEqual(last()?.value, { view: "orders", id: "many", given: { ids: "1,3,4" } });
	await press(find("button", "Change all 40 in this list", box));
	assert.deepEqual(last()?.value, { view: "orders", id: "many", given: { all: "1" } });
	await tick("Tick all on this page");
	assert.ok(box.textContent?.includes("1 ticked"), "the ones of this page are taken off again");
	await show({ block: { ...list(), block_id: "flights" }, send });
	assert.ok(!box.textContent?.includes("ticked"), "and another list starts with none");
	await close();
});

test("the columns someone chose are there again, for that list alone", async () => {
	localStorage.clear();
	const { send } = taking();
	const heads = (box: HTMLElement) => [...box.querySelectorAll("th")].map((one) => one.textContent);
	const first = await draw(Table, { block: list(), send });
	assert.deepEqual(heads(first.box), ["Order", "Status", "Served"]);
	await press(find("button", "Columns", first.box));
	await press(await shown("[role=menuitemcheckbox]", "Note"));
	await press(await shown("[role=menuitemcheckbox]", "Status"));
	assert.deepEqual(heads(first.box), ["Order", "Served", "Note"]);
	assert.ok(!has("[role=menuitemcheckbox]", "Order"), "the name of a record always shows");
	await first.close();
	const again = await draw(Table, { block: list(), send });
	assert.deepEqual(heads(again.box), ["Order", "Served", "Note"]);
	await again.show({ block: { ...list(), block_id: "flights" }, send });
	assert.deepEqual(heads(again.box), ["Order", "Status", "Served"]);
	await again.close();
});

test("a view is saved with the search and the columns, opened, and deleted by whoever made it", async () => {
	localStorage.clear();
	const { send, last } = taking();
	const mine = { id: 7, name: "Ends soon", given: { search: "north" }, columns: { note: true }, shared: false, yours: true };
	const { box, show, close } = await draw(Table, { block: list({ search: "north", saved: [mine] }), send });
	await press(find("button", "Views", box));
	await press(await shown("[role=menuitem]", "Save this view"));
	assert.equal(find<HTMLButtonElement>("[role=dialog] button", "Save").disabled, true, "a view needs a name");
	await type(field("Name"), "Mine");
	await press(find("[role=switch]", "For everyone here"));
	await press(await shown("[role=dialog] button", "Save"));
	assert.deepEqual(last(), {
		type: "block_action",
		action_id: "view-save",
		value: { list: "orders", name: "Mine", given: { search: "north" }, columns: {}, shared: true },
	});
	await press(find("button", "Views", box));
	await press(await shown("[role=menuitemcheckbox]", "Ends soon"));
	assert.deepEqual(last()?.value, { view: "orders", given: { search: "north" } });
	assert.ok(has("th", "Note", box), "with its columns");
	await show({ block: list({ search: "north", saved: [mine] }), send });
	// The menu is still open after a view was chosen in it.
	await press(await shown("[role=menuitem]", "Delete “Ends soon”"));
	assert.deepEqual(last(), { type: "block_action", action_id: "view-drop", value: { id: 7, list: "orders", given: { search: "north" } } });
	await close();
});

test("an empty list says why it is empty", async () => {
	const { send } = taking();
	const none = (more: Partial<Listing>, total = 40) => ({
		...list({ ...more, total: 0, shows: [{ key: "", label: "All", many: total }] }),
		rows: [],
		empty_text: "No orders yet.",
	});
	const { box, show, close } = await draw(Table, { block: none({}, 0), send });
	const says = () => box.querySelector(".flight-none")?.textContent;
	assert.equal(says(), "No orders yet.");
	await show({ block: none({ search: "boots" }), send });
	assert.equal(says(), "Nothing here has “boots” in its name.");
	await show({ block: none({ show: "live" }), send });
	assert.equal(says(), "Nothing is in this view.");
	await close();
});

const formOf = (fields: object[]) => ({ type: "form", block_id: "f", fields, submit: { label: "Save", action_id: "save:orders:1" } }) as never;

test("a form sends every field, also those that nobody touched or that don't show", async () => {
	const { sent, send } = taking();
	const block = formOf([
		{ type: "text_input", action_id: "name", label: "Name", initial_value: "Beta" },
		{
			type: "select",
			action_id: "kind",
			label: "Kind",
			initial_value: "paid",
			options: [
				{ value: "paid", label: "Paid" },
				{ value: "trade", label: "Trade" },
			],
		},
		{ type: "text_input", action_id: "gets", label: "What you get", initial_value: "Boots", condition: { field: "kind", eq: "trade" } },
		{ type: "text_input", action_id: "price", label: "Price", initial_value: "", condition: { field: "kind", in: ["paid", "part"] } },
		{ type: "toggle", action_id: "on", label: "On", description: "Whether it runs", initial_value: true },
		{
			type: "checkbox",
			action_id: "days",
			label: "Days",
			initial_value: ["mo"],
			options: [
				{ value: "mo", label: "Monday" },
				{ value: "tu", label: "Tuesday" },
			],
		},
	]);
	const { box, close } = await draw(Form, { block, send, main: true });
	const form = box.querySelector(".flight-form") as HTMLElement;
	assert.ok(!box.textContent?.includes("What you get"), "a field of another kind isn't shown");
	assert.equal(form.dataset.changed, undefined);
	await type(field("Price", box), "20");
	assert.equal(form.dataset.changed, "true");
	await type(field("Price", box), "");
	assert.equal(form.dataset.changed, undefined, "and back as it was, nothing changed");
	await type(field("Price", box), "30");
	await press(find("[role=switch]", "On", box));
	await press(find("[role=checkbox]", "Tuesday", box));
	await press(find("button", "Save", box));
	assert.deepEqual(sent, [
		{
			type: "form_submit",
			action_id: "save:orders:1",
			block_id: "f",
			values: { name: "Beta", kind: "paid", gets: "Boots", price: "30", on: false, days: ["mo", "tu"] },
		},
	]);
	await close();
});

test("Enter sends a form from a line of text and not from several, and a wrong number isn't sent", async () => {
	const { sent, send } = taking();
	const block = formOf([
		{ type: "text_input", action_id: "name", label: "Name", initial_value: "Beta" },
		{ type: "text_input", action_id: "words", label: "Words", multiline: true, initial_value: "" },
		{ type: "number_input", action_id: "share", label: "Share", min: 1, max: 100, group: "More", folds: true },
	]);
	const { box, close } = await draw(Form, { block, send, main: true });
	await key(find("textarea", "", box), "Enter");
	assert.equal(sent.length, 0);
	await key(field("Name", box), "Enter");
	assert.equal(sent.length, 1);

	const part = box.querySelector("[data-part=More]") as HTMLElement;
	assert.match(part.textContent ?? "", /Nothing set\./);
	await press(find("button", "More", part));
	await type(part.querySelector("input") as HTMLInputElement, "500");
	await press(find("button", "More", part));
	assert.match(part.textContent ?? "", /Set: Share\./);
	assert.equal(find("button", "More", part).getAttribute("aria-expanded"), "false");
	await press(find("button", "Save", box));
	assert.equal(sent.length, 1);
	assert.equal(find("button", "More", part).getAttribute("aria-expanded"), "true", "the part with what is wrong opens");
	await type(part.querySelector("input") as HTMLInputElement, "50");
	await press(find("button", "Save", box));
	assert.equal(sent.length, 2);
	await close();
});

test("placements are picked by website, one by one, or as the entire network", async () => {
	const { send, last } = taking();
	const at = (value: string, label: string, site: number) => ({ value, label, site: { id: site, name: site === 1 ? "Shop" : "Blog" } });
	const block = formOf([
		{
			type: "checkbox",
			action_id: "placements",
			label: "Placements",
			options: [],
			initial_value: ["3"],
			places: [at("1", "Top", 1), at("2", "Side", 1), at("3", "Foot", 2), { ...at("4", "Old", 2), off: true }],
			bound: { field: "network", none: "", kinds: [{ value: "text", label: "Text ads", places: ["1", "3"] }] },
		},
		{ type: "text_input", action_id: "network", label: "Network", initial_value: "", within: "placements" },
	]);
	const { box, close } = await draw(Form, { block, send, main: true });
	const save = async () => {
		await press(find("button", "Save", box));
		return last()?.values;
	};
	const tick = (label: string) => press(find("[role=checkbox]", label, box));
	assert.equal(find("[role=checkbox]", "Blog", box).getAttribute("aria-checked"), "mixed");
	await tick("Shop");
	assert.deepEqual((await save())?.placements, ["1", "2", "3"]);
	assert.ok(box.textContent?.includes("3 placements on 2 websites"));
	await tick("Side");
	assert.deepEqual((await save())?.placements, ["1", "3"]);
	await tick("Blog");
	assert.deepEqual((await save())?.placements, ["1", "3", "4"], "a website that was partly ticked is ticked whole");
	await tick("Blog");
	assert.deepEqual((await save())?.placements, ["1"]);

	await press(find("[role=radio]", "The entire network", box));
	assert.ok(box.textContent?.includes("Today: 2 placements on 2 websites"));
	assert.equal((await save())?.network, "text");
	await press(find("[role=radio]", "Placements you choose", box));
	assert.deepEqual(await save(), { placements: ["1"], network: "" });
	await close();
});

test("websites and emails are ticked in lists of their own, and emails also beside the entire network", async () => {
	const { last, send } = taking();
	const at = (value: string, label: string, id: number, name: string, email = false) => ({
		...{ value, label, hint: "Banner", site: { id, name, ...(email && { email }) } },
	});
	const block = formOf([
		{
			...{ type: "checkbox", action_id: "placements", label: "Placements", options: [], initial_value: ["1"] },
			places: [
				at("1", "Top", 1, "Shop"),
				at("2", "Side", 1, "Shop"),
				at("3", "First", 7, "Weekly", true),
				at("4", "End", 7, "Weekly", true),
				at("5", "Only", 8, "Daily", true),
			],
			bound: { field: "network", none: "", kinds: [{ value: "text", label: "Text ads", places: ["1", "2"] }] },
		},
		{ type: "text_input", action_id: "network", label: "Network", initial_value: "", within: "placements" },
	]);
	const { box, close } = await draw(Form, { block, send, main: true });
	const save = async () => {
		await press(find("button", "Save", box));
		return last()?.values;
	};
	const tick = (label: string) => press(find("[role=checkbox]", label, box));
	assert.deepEqual(
		[...box.querySelectorAll(".flight-channel")].map((one) => one.textContent),
		["Websites", "Emails"],
	);
	await tick("Every email");
	assert.deepEqual((await save())?.placements, ["1", "3", "4", "5"]);
	assert.ok(box.textContent?.includes("1 placement on 1 website and 3 in 2 emails"));
	await tick("Daily");
	assert.equal(find("[role=checkbox]", "Every email", box).getAttribute("aria-checked"), "mixed");
	await press(find("[role=radio]", "The entire network", box));
	assert.ok(box.textContent?.includes("In emails too (optional)"));
	assert.ok(box.textContent?.includes("2 placements in 1 email"));
	assert.ok(!has("[role=checkbox]", "Shop", box), "websites are the network's");
	await press(find("button", "Clear", box));
	await tick("Daily");
	// The website's stays ticked, for whoever goes back.
	assert.deepEqual(await save(), { placements: ["1", "5"], network: "text" });
	await close();
});

test("a tab keeps what was typed in it, and what was saved can lead to another", async () => {
	const { send } = taking();
	const tabs = (more: object = {}, last = "Notes") =>
		({
			type: "tab",
			block_id: "tabs-orders-1",
			panels: [
				{ label: "Settings", blocks: [formOf([{ type: "text_input", action_id: "name", label: "Name", initial_value: "Beta" }])] },
				{ label: last, blocks: [{ type: "context", text: "No notes." }] },
			],
			...more,
		}) as unknown as Block;
	const { box, show, close } = await draw(Blocks, { blocks: [tabs()], send });
	const open = () => find("[role=tab][aria-selected=true]", "", box).textContent;
	await type(field("Name", box), "Typed");
	await press(find("[role=tab]", "Notes", box));
	assert.ok(!has("input", "", box), "only one tab is in sight");
	await press(find("[role=tab]", "Settings", box));
	assert.equal(field("Name", box).value, "Typed");
	await show({ blocks: [tabs({ default_tab: 1 })], send });
	assert.equal(open(), "Notes");
	await show({ blocks: [tabs({ default_tab: 1 }, "Changes")], send });
	assert.equal(open(), "Settings", "a tab that is gone leads to the first");
	await close();
});

test("a screen's parts are drawn as what they are, and link only to whole addresses", async () => {
	const { send, last } = taking();
	const link = (url: string, label: string) => ({ type: "link", label, target: { kind: "external", url } });
	const blocks = [
		{ type: "header", text: "Orders" },
		{ type: "actions", elements: [{ type: "button", label: "Add", action_id: "go:orders", value: { view: "orders", id: "new" } }] },
		{
			type: "table",
			columns: [
				{ key: "a", label: "" },
				{ key: "b", label: "" },
			],
			rows: [{ a: "Price", b: 1200 }],
		},
		{ type: "code", code: "https://ads.example/order/1" },
		{ type: "accordion", label: "More", blocks: [{ type: "context", text: "Hidden words" }] },
		{ type: "section", block_id: "heading-1", text: "Flights" },
		{ type: "actions", elements: [link("https://shop.example/", "The website"), link("javascript:alert(1)", "A script"), link("/_emdash", "Half an address")] },
	] as unknown as Block[];
	const { box, close } = await draw(Blocks, { blocks, send });
	assert.equal(find("dt", "", box).textContent, "Price");
	assert.equal(find("dd", "", box).textContent, "1,200");
	assert.equal(find("h3", "", box).textContent, "Flights");
	assert.ok(!box.textContent?.includes("Hidden words"));
	await press(find("button", "More", box));
	assert.ok(box.textContent?.includes("Hidden words"));
	await press(find(".flight-top button", "Add", box));
	assert.deepEqual(last()?.value, { view: "orders", id: "new" });
	assert.deepEqual([...box.querySelectorAll("a")].map((one) => one.getAttribute("href")).filter(Boolean), ["https://shop.example/"]);
	await close();
});

const says = (free: number, sold = 100 - free): Mark =>
	({ free, sold, held: 0, says: `${free}% free`, long: free === 0 ? "Sold out" : `${free}% free` }) as Mark;
function month(): CalendarBlock {
	const days = Array.from({ length: 7 }, (_, at) => `2027-01-0${at + 1}`);
	const move = { flight: 9, starts: "2027-01-02", ends: "2027-01-03" };
	const open = (label: string, id: number) => ({ type: "button", action_id: "go:orders", label, value: { view: "orders", id } }) as never;
	const bar = { open: open("#5 Beta", 5), from: 2, to: 3, line: 1, says: "Beta, half", name: "Beta", part: "Half", tone: 1, last: "", until: 0, move };
	return {
		type: "calendar",
		block_id: "calendar",
		title: "January 2027",
		shown: { by: "month", site: 0, page: 1, day: "", lane: "", starts: "2027-01-01", ends: "2027-01-07" },
		before: "",
		after: "2027-02-01",
		sites: [],
		days: 7,
		today: 1,
		months: [],
		seen: 44,
		cells: days.map((starts, at) => ({ starts, ends: starts, label: String(at + 1), name: `January ${at + 1}`, days: 1 })),
		lanes: [
			{
				key: "p1",
				open: null,
				name: "Top",
				free: "Free but for two days",
				note: "",
				head: { says: "Mostly free", is: "part" },
				joined: true,
				cells: days.map((_, at) => says(at === 1 || at === 2 ? 0 : 100)),
				bars: [
					bar,
					{ ...bar, open: open("#6 Promised", 6), name: "Gamma", line: 2, move: { ...move, flight: 10, promised: "authorized" } },
					{ ...bar, open: open("#7 Kept", 7), name: "Kept one", line: 3, kept: true, move: undefined },
				],
				more: 0,
			},
		],
		total: 1,
		size: 10,
		chosen: null,
	} as unknown as CalendarBlock;
}

test("a day of the calendar is pressed, reached with the arrow keys, and closed again", async () => {
	const { send, last } = taking();
	const block = month();
	const { box, show, close } = await draw(Calendar, { block, send });
	const row = find("[role=group]", "Days of Top", box);
	const days = [...row.querySelectorAll<HTMLButtonElement>("button[data-day]")];
	assert.deepEqual(
		days.map((one) => one.tabIndex),
		[0, -1, -1, -1, -1, -1, -1],
		"the Tab key stops once in a row",
	);
	days[0].focus();
	await key(days[0], "ArrowRight");
	assert.equal(document.activeElement, days[1]);
	await key(days[1], "End");
	assert.equal(document.activeElement, days[6]);
	await key(days[6], "ArrowRight");
	assert.equal(document.activeElement, days[6]);
	await press(days[2]);
	assert.deepEqual(last()?.value, { view: "availability", given: { by: "month", from: "2027-01-01", day: "2027-01-03", lane: "p1" } });
	await show({ block: { ...block, shown: { ...block.shown, day: "2027-01-03", lane: "p1" }, chosen: { title: "January 3", rows: [], more: 0 } }, send });
	assert.ok(box.textContent?.includes("Nothing is booked."));
	assert.equal(days[2].tabIndex, 0);
	await press(find("button", "Close this day", box));
	assert.deepEqual(last()?.value, { view: "availability", given: { by: "month", from: "2027-01-01" } });
	await press(find("button", "Later", box));
	assert.deepEqual(last()?.value, { view: "availability", given: { by: "month", from: "2027-02-01" } });
	await close();
});

test("a booking on the calendar is dragged by whole days, and one that was promised asks first", async () => {
	const { send, last, sent } = taking();
	const { box, close } = await draw(Calendar, { block: month(), send });
	const bar = (name: string) => find<HTMLButtonElement>(".flight-booked", name, box);
	const drag = async (one: HTMLButtonElement, by: number, pointerType = "mouse") => {
		assert.ok(one.parentElement);
		one.parentElement.getBoundingClientRect = () => ({ width: 700 }) as DOMRect;
		const at = (name: string, clientX: number) => done(() => one.dispatchEvent(new PointerEvent(name, { bubbles: true, button: 0, clientX, pointerType })));
		await at("pointerdown", 100);
		await at("pointermove", 100 + by);
		await at("pointerup", 100 + by);
		await done(() => one.click());
	};
	const given = { by: "month", from: "2027-01-01" };
	await drag(bar("#5 Beta"), 190);
	assert.deepEqual(sent, [
		{ type: "block_action", action_id: "move", value: { id: 9, starts: "2027-01-04", ends: "2027-01-05", seen: 44, sure: false, given } },
	]);
	assert.ok(!has("section", "Move Beta", box), "the click after a drag isn't a press");

	await drag(bar("#6 Promised"), -100);
	assert.equal(sent.length, 1);
	assert.ok(box.textContent?.includes("Gamma was promised these days"));
	await press(find("button", "Move to Jan 1 to Jan 2", box));
	assert.deepEqual(last()?.value, { id: 10, starts: "2027-01-01", ends: "2027-01-02", seen: 44, sure: true, given });

	await press(bar("#5 Beta"));
	assert.equal(find<HTMLButtonElement>("button", "Choose other days", box).disabled, true);
	await press(find("button", "A day later", box));
	await press(find("button", "A day later", box));
	await press(find("button", "Move to Jan 4 to Jan 5", box));
	assert.deepEqual(last()?.value, { id: 9, starts: "2027-01-04", ends: "2027-01-05", seen: 44, sure: true, given });

	await drag(bar("#7 Kept"), 200);
	assert.deepEqual(last(), { type: "block_action", action_id: "go:orders", value: { view: "orders", id: 7 } }, "days that are kept only open their order");
	await close();
});
