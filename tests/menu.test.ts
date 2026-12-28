/** The admin's menu: its folders, and that Flight comes first in the EmDash that is installed. */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { arranged } from "../scripts/menu.mjs";
import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { PAGES } from "../src/flight/screens.ts";
import { menuFor } from "../src/menu.ts";

test("the installed EmDash can be given Flight's order", () => {
	const admin = dirname(createRequire(createRequire(import.meta.url).resolve("emdash")).resolve("@emdash-cms/admin"));
	const its = readdirSync(admin)
		.filter((name) => name.endsWith(".js"))
		.map((name) => readFileSync(join(admin, name), "utf8"))
		.filter((code) => code.includes("const NAV_GROUP_LABELS"));
	assert.equal(its.length, 1);
	const code = arranged(its[0]);
	assert.ok(code, "EmDash's menu is written differently now: see scripts/menu.mjs");
	const groups = [...code.matchAll(/\["(\w+)", (?:flatEntries|groupNavItems|collections)/g)].map(([, key]) => key);
	assert.deepEqual(groups, ["plugins", "content", "manage", "admin"]);
	assert.match(code, /admin: null,\s*plugins: null/);
	assert.equal(arranged("const NAV_GROUP_LABELS = {};"), null);
});

test("each folder's pages are together, every name is one word, and a folder and a page never share one", () => {
	const folders = PAGES.map(({ group }) => group ?? "").filter((group, at, all) => group !== all[at - 1] && group !== "");
	assert.deepEqual(folders, ["Sales", "Delivery", "Testing", "Inventory", "AI", "Admin"]);
	for (const { label } of PAGES) assert.ok(!folders.includes(label) && !label.includes(" "), label);
});

test("each channel is a page of the inventory by its own name", () => {
	const inventory = PAGES.filter(({ group }) => group === "Inventory").map(({ view, label }) => [view, label]);
	assert.deepEqual(inventory.slice(0, 2), [
		["sites", "Web"],
		["emails", "Email"],
	]);
});

test("a menu Flight made before is replaced, and one someone arranged stays", () => {
	const theirs = "/plugins/flight/backup";
	const first = menuFor({ role: ADMINISTRATOR });
	assert.deepEqual(first?.nav.order, []);
	assert.ok(first?.nav.hidden.includes("/users") && !first.nav.hidden.includes(theirs));
	assert.ok(menuFor({ role: 20 })?.nav.hidden.includes(theirs));
	assert.equal(menuFor({ role: ADMINISTRATOR, data: { adminLayout: first } }), null);

	// Someone with a job and a menu from before a page was added loses the ones they can't open, and nothing else.
	const mine = { version: 1, nav: { order: ["/plugins/flight/reports"], hidden: ["/plugins/flight/codes", theirs] }, editor: { order: [], hidden: [] } };
	const now = menuFor({ role: 20, data: { adminLayout: mine } });
	assert.deepEqual([now?.nav.order, now?.nav.hidden?.slice(0, 2)], [mine.nav.order, mine.nav.hidden]);
	for (const page of ["traffic", "asked", "version"]) assert.ok(now?.nav.hidden?.includes(`/plugins/flight/${page}`), page);
	for (const page of ["reports", "finances", "activity"]) assert.ok(!now?.nav.hidden?.includes(`/plugins/flight/${page}`), page);
	assert.equal(menuFor({ role: 20, data: { adminLayout: now } }), null);

	const editor = { order: [], hidden: [] };
	const before = { version: 1, nav: { order: ["/", "/plugins/flight/overview"], hidden: ["/content-types", "/plugins/flight/codes"] }, editor };
	const after = menuFor({ role: ADMINISTRATOR, data: { adminLayout: before } });
	assert.deepEqual(after?.nav, { order: [], hidden: [...(first?.nav.hidden ?? []), "/plugins/flight/codes"] });
	const arrangedByThem = { version: 1, nav: { order: ["/plugins/flight/reports", "/users"], hidden: [] }, editor };
	assert.equal(menuFor({ role: ADMINISTRATOR, data: { adminLayout: arrangedByThem } }), null);
});
