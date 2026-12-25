/** A poll: its answers as they are typed, one more for each showing, and what a reader is told then. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { actsIn, tellActs } from "../src/flight/acts.ts";
import { creativeProblems, type Fields, served } from "../src/flight/creative.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { answer } from "../src/flight/poll.ts";
import { add, everything, NOW, setUp } from "./helpers.ts";
import { rest, shownOn } from "./page.ts";

const ORIGIN = "https://shop.example";

test("a poll has two to five short answers, and at most one of them is right", () => {
	const wrong = (answers: string) => creativeProblems({ ...exampleOf("poll"), answers });
	assert.deepEqual(wrong(""), ["It has no answers to choose from."]);
	assert.deepEqual(wrong("One"), ["It has only one answer to choose from. It needs two to five."]);
	assert.deepEqual(wrong("1\n2\n3\n4\n5\n6"), ["It has more than 5 answers."]);
	assert.deepEqual(wrong(`Yes\n${"x".repeat(41)}`), ["One of its answers is over 40 characters."]);
	assert.deepEqual(wrong("* Yes\n*No"), ["More than one of its answers has a star. Only one can be right."]);
	const fields = served({ ...exampleOf("poll"), answers: "* Yes\nNo" });
	assert.deepEqual(fields.answers, ["Yes", "No"]);
	assert.doesNotMatch(JSON.stringify(fields), /\*|right/, "nobody is told the right one before");
});

test("an answer is one more in its total, once for a showing, and brings how others answered", async () => {
	const { db, shows, creative, placement, sqlite } = await setUp();
	await add(db, "placements", { formats: ["poll"] }, placement);
	await add(db, "creatives", { ...exampleOf("poll"), answers: "* Yes\r\n\r\nNo\nMaybe" }, creative);
	const token = async () => ((await shows()) as { token: string; fields: Fields }).token;
	const say = async (act: string, more: { token?: string; origin?: string; now?: number; bot?: boolean } = {}) =>
		answer(db, { v: 1, token: more.token ?? (await token()), events: ["served", "seen"], act }, more.origin ?? ORIGIN, more.now ?? NOW + 5, more.bot);
	const first = await token();
	assert.deepEqual(await say("answer:2", { token: first }), { ok: true, percents: [0, 100, 0], of: 1, right: 1 });
	// The same showing answers once, whatever it says next.
	assert.equal((await say("answer:1", { token: first }))?.of, 1);
	assert.deepEqual(await say("answer:1"), { ok: true, percents: [50, 50, 0], of: 2, right: 1 });
	// What isn't a reader's gets nothing in, and what isn't from the site gets nothing out.
	assert.equal((await say("answer:3", { bot: true }))?.of, 2);
	assert.equal((await say("answer:3", { now: NOW + 0.5 }))?.of, 2);
	for (const one of [say("answer:6"), say("copy"), say("answer:1", { origin: "https://elsewhere.example" }), say("answer:1", { token: "x" })])
		assert.equal(await one, null);
	sqlite.exec("UPDATE acts SET today = 20000");
	assert.equal((await say("answer:1"))?.of, 2, "past the site’s daily limit nothing is added");
	const ad = (await everything(db)).creatives[0];
	const told = tellActs(ad, await actsIn(db, [creative]));
	assert.deepEqual(
		told?.rows.map((one) => [one.says, one.times]),
		[
			["Yes", 1],
			["No", 1],
			["Maybe", 0],
		],
	);
	assert.match(told?.note ?? "", /no survey/);
});

test("pressing an answer shows the result where it was, and says it to a screen reader", async () => {
	const fields = { sponsored: "Acme", title: "Sharp?", desc: "Teeth help.", ctatext: "See", url: "https://example.com/", answers: ["<i>Yes</i>", "No"] };
	const serve: Record<string, object> = { "/v1/answer": { ok: false } };
	const { root, sent, close } = await shownOn("poll", fields, { serve });
	await rest(1050);
	const buttons = () => [...root().querySelectorAll("button")];
	assert.deepEqual(
		buttons().map((one) => one.textContent),
		["<i>Yes</i>", "No"],
	);
	buttons()[1].click();
	await rest();
	const result = () => root().querySelector(".result") as HTMLElement;
	assert.match(result().textContent ?? "", /Try again/);
	serve["/v1/answer"] = { ok: true, percents: [25, 75], of: 1204, right: 1 };
	buttons()[1].click();
	buttons()[0].click();
	await rest();
	assert.deepEqual(
		sent.filter((one) => one.to === "/v1/answer").map((one) => one.body.act),
		["answer:2", "answer:2"],
	);
	assert.equal(buttons().length, 0);
	assert.deepEqual(
		[...root().querySelectorAll("li")].map((one) => [one.textContent?.trim(), one.className]),
		[
			["<i>Yes</i> ✓ 25%", ""],
			["No 75%", "chosen"],
		],
	);
	assert.equal(result().textContent, "The right answer is “<i>Yes</i>”. Teeth help. (1,204 answers)");
	assert.equal(root().activeElement, result());
	close();
	// A preview counts nothing.
	const preview = await shownOn("poll", fields, { token: "" });
	preview.root().querySelector("button")?.click();
	await rest();
	assert.equal(preview.sent.length, 0);
	assert.match(preview.root().querySelector(".result")?.textContent ?? "", /0 answers/);
	preview.close();
});
