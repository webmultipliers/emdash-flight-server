/** The copy that load tests are made with never reaches a server that runs, and a real server keeps its limits. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { disposable } from "../scripts/disposable.mjs";

const config = readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const limits = (text: string) =>
	[...text.matchAll(/namespace: "(\d+)",\s+simple: \{ limit: (\d+), period: (\d+) \}/g)].map(([, namespace, limit, period]) =>
		[namespace, limit, period].join(" "),
	);

test("a real server has its limits, and nothing in its configuration can lift them", () => {
	assert.deepEqual(limits(config), ["1001 300 60", "1003 3000 60", "1004 20000 60", "1002 10 60"]);
	assert.doesNotMatch(config, /disposable|flight-load/);
});

test("a disposable copy has a Worker and limits of its own, and nothing else is different", () => {
	const made = disposable(config, "flight-load-1");
	assert.match(made, /\bname: "flight-load-1",/);
	assert.doesNotMatch(made, /WRANGLER_CI_OVERRIDE_NAME|"emdash-flight-server"/);
	assert.deepEqual(limits(made), ["91001 10000000 60", "91003 10000000 60", "91004 10000000 60", "91002 10 60"]);
	for (const binding of ["DB: !isPreview && bindings.d1()", "FLIGHT_DB: !isPreview && bindings.d1()", "MEDIA: !isPreview && bindings.r2()"])
		assert.ok(made.includes(binding));
});

test("it takes no name that a running server could have, and isn't made twice", () => {
	for (const name of [undefined, "", "emdash-flight-server", "flight-load-", "my-flight-load-1", 'flight-load-1", x: "'])
		assert.throws(() => disposable(config, name), /such as flight-load-1/);
	assert.throws(() => disposable(disposable(config, "flight-load-1"), "flight-load-2"), /doesn't have this once/);
});
