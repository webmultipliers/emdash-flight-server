/** What a browser script and the server each hold a copy of, because one can't read the other: that both say the same. */

import "./platform.ts";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { MOST_TIME } from "../src/flight/count.ts";
import { MOST_HIDDEN, MOST_PLACEMENTS } from "../src/flight/decide.ts";
import { MOST_KEYS } from "../src/flight/pages.ts";
import { MOST_PICTURE } from "../src/flight/pictures.ts";
import { REASONS } from "../src/flight/reports.ts";

const read = (file: string) => readFileSync(new URL(`../src/flight/${file}`, import.meta.url), "utf8");
/** What `const NAME = …;` says in a file. */
const said = (file: string, name: string): string => {
	const found = new RegExp(`const ${name} = (.+);`).exec(read(file))?.[1];
	assert.ok(found, `${file} has no ${name}`);
	return found;
};
const numberIn = (file: string, name: string) => Number(said(file, name).replaceAll("_", ""));

test("the script asks and counts within the limits of the server", () => {
	assert.equal(numberIn("client/flight.js", "MOST_KEYS"), MOST_KEYS);
	assert.equal(numberIn("client/flight.js", "MOST_HIDDEN"), MOST_HIDDEN);
	assert.equal(numberIn("client/flight.js", "MOST"), MOST_PLACEMENTS);
	assert.equal(numberIn("client/flight.js", "MOST_TIME"), MOST_TIME * 1000);
	assert.equal(numberIn("client/cut.js", "MOST"), MOST_PICTURE);
});

test("a reader is offered the reasons that the server takes", () => {
	const offered = [...said("client/why.js", "REASONS").matchAll(/(\w+): "([^"]*)"/g)].map(([, key, words]) => [key, words]);
	assert.deepEqual(Object.fromEntries(offered), REASONS);
});

test("an HTML ad's frame and its page know its link by the same address", () => {
	assert.equal(said("client/frame.js", "PLACE"), said("html.ts", "PLACE"));
});
