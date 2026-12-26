/** The addresses of the admin's screens, which the browser's Back, Forward and Reload go by. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { placeAt, searchOf } from "../src/admin/address.ts";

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
