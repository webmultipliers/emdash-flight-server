/** The addresses of the admin's screens, which the browser's Back, Forward and Reload go by. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { leadsAway, placeAt, searchOf } from "../src/admin/address.ts";

test("a screen's address leads back to it, from whichever page it was opened", () => {
	for (const at of [{ view: "orders" }, { view: "orders", id: 12 }, { view: "sponsors", id: "new" }, { view: "mentions", id: 3 }] as const)
		for (const page of ["/orders", "/overview"]) assert.deepEqual(placeAt(searchOf(at, page), page), at);
	assert.equal(searchOf({ view: "orders", id: 12 }, "/orders"), "?id=12", "as the guide links to it");
	assert.equal(searchOf({ view: "orders" }, "/orders"), "");
});

test("an address that names nothing we know is the page itself", () => {
	for (const search of ["", "?id=0", "?id=-1", "?id=1.5", "?id=many", "?view=constructor", `?id=${"9".repeat(30)}`])
		assert.deepEqual(placeAt(search, "/orders"), { view: "orders" });
});

test("only a link that takes this tab to another page of the admin asks about a changed form", () => {
	const here = { origin: "https://ads.example", pathname: "/_emdash/admin/plugins/flight/sponsors" };
	const [link, press] = [
		{ ...here, pathname: "/_emdash/admin/plugins/flight/reports", target: "" },
		{ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false },
	];
	assert.ok(leadsAway(link, press, here));
	assert.ok(leadsAway({ ...link, pathname: "/_emdash/admin" }, press, here), "EmDash's own dashboard too");
	assert.ok(!leadsAway({ ...link, target: "_blank" }, press, here));
	assert.ok(!leadsAway(link, { ...press, ctrlKey: true }, here), "a new tab leaves the form where it is");
	assert.ok(!leadsAway({ ...link, pathname: here.pathname }, press, here), "its own name in the menu asks as Back does");
	assert.ok(!leadsAway({ ...link, origin: "https://acme.example" }, press, here), "the browser asks by itself");
});
