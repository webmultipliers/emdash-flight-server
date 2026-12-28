/** The admin's forms: a field's name stays short, what explains it goes under it, and a long form comes in its parts. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { heard } from "../src/admin/answers.ts";
import { grouped, said, sayWhat } from "../src/admin/form.ts";
import { bySite, found, sayPicked, tickOf } from "../src/admin/places.ts";
import { canChoose } from "../src/admin/table.ts";
import { fields } from "../src/flight/screens/forms.ts";
import type { Records } from "../src/flight/store.ts";

test("a label's name ends at its first sentence, colon, comma or bracket", () => {
	assert.deepEqual(said("Link"), { label: "Link", hint: "" });
	assert.deepEqual(said("Last day (leave empty for no end)"), { label: "Last day", hint: "Leave empty for no end." });
	assert.deepEqual(said("Name, for your own lists"), { label: "Name", hint: "For your own lists." });
	assert.deepEqual(said("Ad unit “Side, right (2)”, as the file names it"), { label: "Ad unit “Side, right (2)”", hint: "As the file names it." });
	assert.deepEqual(said("Status: only an Authorized order runs"), { label: "Status", hint: "Only an Authorized order runs." });
	assert.deepEqual(said("Day it is out. A sponsor gets a link to it"), {
		label: "Day it is out",
		hint: "A sponsor gets a link to it.",
	});
});

test("a comma in a number is no end, and a bracket in the middle of the words closes", () => {
	assert.deepEqual(said("What 1,000 seen ads are worth to you (optional). Sponsors never see it"), {
		label: "What 1,000 seen ads are worth to you",
		hint: "Optional. Sponsors never see it.",
	});
	assert.equal(said("Share of voice, in percent (0 splits what is left)").hint, "In percent (0 splits what is left).");
});

test("what a switch explains comes after what its label did", () => {
	assert.deepEqual(said("On", "Off shows nothing here."), { label: "On", hint: "Off shows nothing here." });
	assert.deepEqual(said("The whole page: no other sponsor shows on it", "One without a flight stays empty."), {
		label: "The whole page",
		hint: "No other sponsor shows on it. One without a flight stays empty.",
	});
});

test("fields of one part stand together, in the order they came", () => {
	const parts = grouped([{ id: 1 }, { id: 2, group: "Price" }, { id: 3, group: "Price" }, { id: 4 }, { id: 5, group: "Payment" }]);
	assert.deepEqual(
		parts.map((one) => [one.title, one.fields.map((field) => field.id)]),
		[
			["", [1]],
			["Price", [2, 3]],
			["", [4]],
			["Payment", [5]],
		],
	);
});

const EMPTY = {
	sponsors: [],
	creatives: [],
	orders: [],
	flights: [],
	placements: [],
	sites: [],
	mentions: [],
	packages: [],
	codes: [],
	requests: [],
	prospects: [],
} as unknown as Records;

test("a long form comes in its parts, and loses no field for it", () => {
	for (const view of ["orders", "packages", "sites"] as const) {
		const all = fields(view, EMPTY, "new", {}, "2027-01-01", []);
		const titles = [...new Set(all.map((one) => one.group ?? ""))];
		assert.equal(titles[0], "", view);
		assert.ok(titles.length > 3, view);
		// Each part is in one piece, so the admin draws it once.
		assert.equal(grouped(all).length, titles.length, view);
		assert.equal(new Set(all.map((one) => `${one.action_id}:${JSON.stringify(one.condition ?? "")}`)).size, all.length, view);
	}
	assert.ok(fields("mentions", EMPTY, "new", {}, "2027-01-01", []).every((one) => one.group === undefined));
});

test("only a list, or a table that leaves a column out or has many, offers to choose its columns", () => {
	const few = [
		{ key: "open", label: "Flight" },
		{ key: "status", label: "Status" },
	];
	assert.equal(canChoose(few, "flights", false, 9), false);
	assert.equal(canChoose(few, "flights", true, 1), true);
	assert.equal(canChoose([...few, { key: "note", label: "Note", off: true }], "flights", false, 9), true);
	assert.equal(canChoose([...few, { key: "note", label: "Note", off: true }], "", false, 9), false);
	assert.equal(canChoose([...few, { key: "note", label: "Note", off: true }], "flights", false, 2), false, "two rows are read at a glance");
});

test("a closed part of a form says what is set in it, by name", () => {
	const part = [
		{ action_id: "due", label: "Payment due" },
		{ action_id: "parts", label: "Paid in parts: a day and an amount on each line" },
		{ action_id: "link", label: "Payment link, such as one from PayPal" },
		{ action_id: "early", label: "Goes live once it is paid" },
	];
	assert.equal(sayWhat(part, { due: "", parts: undefined, early: false }), "Nothing set.");
	assert.equal(sayWhat(part, { due: "2027-01-01", parts: "x", early: 0 }), "Set: Payment due, Paid in parts.");
	assert.equal(
		sayWhat(part, { due: "2027-01-01", parts: "x", link: "https://pay.example", early: true }),
		"Set: Payment due, Paid in parts, Payment link and 1 more.",
	);
});

test("a save says what became of it, also when something else was pressed meanwhile", () => {
	const save = { type: "form_submit" as const, block_id: "orders-1", action_id: "save", values: {} };
	const open = { type: "block_action" as const, action_id: "go:orders", value: { view: "orders" } };
	const refused = { blocks: [], toast: { type: "error" as const, message: "Its dates share no day." } };
	for (const late of [false, true]) assert.deepEqual(heard(save, refused, late), refused.toast);
	assert.equal(heard(open, refused, true), undefined);
	// Without an answer nobody knows whether it was done. Its own screen has a banner for that.
	assert.match(heard(save, new Error("The server didn’t answer."), true)?.message ?? "", /may not have been done.*didn’t answer/);
	assert.equal(heard(save, new Error("The server didn’t answer."), false), undefined);
	assert.equal(heard({ type: "page_load", page: "/orders" }, new Error("x"), true), undefined);
});

const SPOTS = [
	{ value: "1", label: "Header", site: { id: 1, name: "The Daily Loaf" } },
	{ value: "2", label: "Sidebar", site: { id: 1, name: "The Daily Loaf" } },
	{ value: "3", label: "Header", site: { id: 2, name: "Trail Notes" } },
];

test("placements are picked by their website, which is ticked, in part or not at all", () => {
	assert.deepEqual(
		bySite(SPOTS).map(({ site, places }) => [site.name, places.length]),
		[
			["The Daily Loaf", 2],
			["Trail Notes", 1],
		],
	);
	assert.deepEqual([tickOf(["1", "2"], []), tickOf(["1", "2"], ["2", "3"]), tickOf(["1", "2"], ["1", "2"])], ["none", "some", "all"]);
	assert.equal(sayPicked(SPOTS), "3 placements on 2 websites");
	assert.equal(sayPicked(SPOTS.slice(2)), "1 placement on 1 website");
	const mail = { value: "9", label: "First", site: { id: 9, name: "Weekly", email: true } };
	assert.deepEqual([sayPicked([mail]), sayPicked([...SPOTS, mail])], ["1 placement in 1 email", "3 placements on 2 websites and 1 in 1 email"]);
});

test("a placement is found by its name, by its website's, or by both", () => {
	const ids = (words: string) => found(SPOTS, words).map((one) => one.value);
	assert.deepEqual([ids(""), ids("loaf"), ids("HEAD"), ids("trail head"), ids("kettle")], [["1", "2", "3"], ["1", "2"], ["1", "3"], ["3"], []]);
});

test("a package picks its placements and the entire network in one place", () => {
	const placement = (id: number, site_id: number, more = {}) => ({
		...{ id, site_id, name: `P${id}`, key: `p${id}`, formats: "text,banner", sizes: "300x250", position: "", enabled: 1, network: 1 },
		...more,
	});
	const site = (id: number) => ({ id, name: `S${id}`, key: `s${id}`, enabled: 1, pages: [], channel: "web", sold_with: 0 });
	const none = { sponsors: [], creatives: [], orders: [], flights: [], packages: [], codes: [], mentions: [], prospects: [], requests: [] };
	const form = (sites: number[], placements: object[]) =>
		fields("packages", { ...none, sites: sites.map(site), placements } as unknown as Records, "new", {}, "2027-01-01", []) as any[];
	const its = form([1, 2], [placement(1, 1), placement(2, 2, { network: 0 }), placement(3, 2, { enabled: 0 })]);
	const field = its.find((one) => one.action_id === "placements");
	assert.deepEqual(field.places[0], { value: "1", label: "P1", site: { id: 1, name: "S1" }, hint: "Text ad, 300 × 250", off: false });
	assert.equal(field.places[2].off, true);
	// What is in the network today is worked out by the server: neither one that was taken out of it nor one that is off.
	assert.deepEqual(
		field.bound.kinds.map((one: { value: string; places: string[] }) => [one.value, one.places]),
		[
			["text", ["1"]],
			["image", []],
			["banner", ["1"]],
		],
	);
	assert.equal(its.find((one) => one.action_id === "network").within, "placements");
	// A price for its emails is asked where there are some, and each place says that it is in one.
	const asks = (some: any[]) => some.some((one) => one.action_id === "email_price");
	const mailed = form([1], [placement(1, 1), placement(2, 1, { position: "email" })]);
	assert.deepEqual([asks(its), asks(mailed)], [false, true]);
	const places = mailed.find((one) => one.action_id === "placements").places;
	assert.deepEqual([places[0].site.email, places[1].site.email], [undefined, true]);
	// With one website, its placements are all there is.
	const alone = form([1], [placement(1, 1)]);
	assert.equal(alone.find((one) => one.action_id === "placements").bound, undefined);
	assert.equal(
		alone.some((one) => one.action_id === "network"),
		false,
	);
});
