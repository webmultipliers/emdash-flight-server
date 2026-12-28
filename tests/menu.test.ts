/** The admin's menu: its folders, and that Flight comes first in the EmDash that is installed. */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { fileOf, lacking, sparing } from "../scripts/icons.mjs";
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

test("the admin has the icons its menu names in a file of their own", () => {
	const main = createRequire(createRequire(import.meta.url).resolve("emdash")).resolve("@emdash-cms/admin");
	const admin = dirname(main);
	const its = readdirSync(admin)
		.filter((name) => name.endsWith(".js"))
		.map((name) => readFileSync(join(admin, name), "utf8"))
		.filter((code) => code.includes("const PLUGIN_NAV_ICON_MAP"));
	assert.equal(its.length, 1);
	assert.ok(sparing(its[0]), "EmDash loads its icons another way now: see scripts/icons.mjs");
	assert.equal(sparing("const PLUGIN_NAV_ICON_MAP = {};"), null);
	const names = lacking(
		its[0],
		PAGES.map(({ icon }) => icon),
	);
	assert.ok(names.includes("Robot") && !names.includes("Chart"), names.join());
	const icons = dirname(createRequire(main).resolve("@phosphor-icons/react/ssr"));
	for (const name of names) {
		assert.equal(fileOf(name), `@phosphor-icons/react/dist/ssr/${name}`);
		assert.ok(readFileSync(join(icons, "ssr", `${name}.es.js`), "utf8").includes(` as ${name},`), `There is no icon called ${name}`);
	}
});

test("each folder's pages are together, and a folder and a page never share a name", () => {
	const folders = PAGES.map(({ group }) => group ?? "").filter((group, at, all) => group !== all[at - 1] && group !== "");
	assert.deepEqual(folders, ["Sales", "Delivery", "Inventory", "Server"]);
	for (const { label } of PAGES) assert.ok(!folders.includes(label), label);
});

test("a menu Flight made before is replaced, and one someone arranged stays", () => {
	const theirs = "/plugins/flight/backup";
	const first = menuFor({ role: ADMINISTRATOR });
	assert.deepEqual(first?.nav.order, []);
	assert.ok(first?.nav.hidden.includes("/users") && !first.nav.hidden.includes(theirs));
	assert.ok(menuFor({ role: 20 })?.nav.hidden.includes(theirs));
	assert.equal(menuFor({ role: ADMINISTRATOR, data: { adminLayout: first } }), null);

	const editor = { order: [], hidden: [] };
	const before = { version: 1, nav: { order: ["/", "/plugins/flight/overview"], hidden: ["/content-types", "/plugins/flight/codes"] }, editor };
	const after = menuFor({ role: ADMINISTRATOR, data: { adminLayout: before } });
	assert.deepEqual(after?.nav, { order: [], hidden: [...(first?.nav.hidden ?? []), "/plugins/flight/codes"] });
	const arrangedByThem = { version: 1, nav: { order: ["/plugins/flight/reports", "/users"], hidden: [] }, editor };
	assert.equal(menuFor({ role: ADMINISTRATOR, data: { adminLayout: arrangedByThem } }), null);
});
