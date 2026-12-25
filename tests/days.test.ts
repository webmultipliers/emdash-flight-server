/** An ad that changes on set days and one that counts down: what it says on each, in an answer, in a report, in an email and on a page that stays open. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { mailText } from "../src/flight/block.ts";
import { count } from "../src/flight/count.ts";
import { type Ad, creativeProblems, picturesOf, served } from "../src/flight/creative.ts";
import { asRead, dayProblems, insideOf, onDay, turnsOf, versionOn } from "../src/flight/days.ts";
import { exampleOf } from "../src/flight/formats.ts";
import { preview, previewToken } from "../src/flight/preview.ts";
import { report } from "../src/flight/report.ts";
import { setPreview } from "../src/flight/store.ts";
import { ACTOR, add, NOW, setUp } from "./helpers.ts";
import { shownOn } from "./page.ts";

const ORIGIN = "https://shop.example";
const DAY = 86400;
const picture = (letter: string) => `${letter.repeat(26)}.png`;
const changing = (stretches: object[], more: Partial<Ad> = {}): Ad => ({ ...exampleOf("image"), stretches: JSON.stringify(stretches), ...more });

test("each change begins on its day, in any order, and leaves what it doesn’t say as it was", () => {
	const ad = changing([
		{ from: "2027-03-10", desc: "Last week." },
		{ from: "2027-03-01", title: "Spring", img: picture("X"), alt: "Spring bread" },
	]);
	assert.deepEqual(creativeProblems(ad), []);
	assert.deepEqual(onDay(ad, "2027-02-28").title, ad.title);
	const spring = onDay(ad, "2027-03-01");
	assert.deepEqual([spring.title, spring.desc, spring.img, spring.alt, spring.dark], ["Spring", ad.desc, picture("X"), "Spring bread", ""]);
	assert.deepEqual([onDay(ad, "2027-04-01").title, onDay(ad, "2027-04-01").desc], ["Spring", "Last week."]);
	assert.deepEqual(
		["2027-02-28", "2027-03-01", "2027-03-09", "2027-03-10"].map((day) => versionOn(ad, day)),
		["", "2027-03-01", "2027-03-01", "2027-03-10"],
	);
	assert.deepEqual(turnsOf(ad), ["2027-03-01", "2027-03-10"]);
	assert.deepEqual(insideOf(ad), [
		{ name: "From March 1, 2027", says: "Spring · another image" },
		{ name: "From March 10, 2027", says: "Last week." },
	]);
	assert.ok(picturesOf(ad).some((one) => one.key === picture("X") && one.what === "From Mar 1, 2027"));
	assert.equal(JSON.stringify(served(ad, "", { day: "2027-02-01", left: 1 })).includes("Spring"), false, "nobody is told what comes");
	// A banner has no words to change.
	assert.equal(onDay({ ...ad, format: "banner" }, "2027-04-01").title, ad.title);
});

test("every change is checked like the ad itself, before its day", () => {
	assert.deepEqual(creativeProblems(changing([{ from: "2027-03-01", title: "x".repeat(91), img: picture("X") }])), [
		"From Mar 1, 2027: Its headline is over 90 characters.",
		"From Mar 1, 2027: Its image has no description for people who can’t see it.",
	]);
	assert.deepEqual(dayProblems(changing([{ from: "", title: "a" }])), ["One of its changes doesn’t say from which day."]);
	assert.deepEqual(
		dayProblems(
			changing([
				{ from: "2027-03-01", title: "a" },
				{ from: "2027-03-01", title: "b" },
			]),
		),
		["Two of its changes begin on the same day."],
	);
	const text = { ...exampleOf("text"), desc: "Ends {countdown}" };
	assert.deepEqual(dayProblems(text), ["It counts down, but not to which day.", "It doesn’t say what it shows once its countdown is over."]);
	assert.deepEqual(dayProblems({ ...text, desc: "Ends", counts_to: "2027-03-01" }), [
		"It has a day to count down to, but none of its texts has {countdown} in it.",
	]);
	assert.deepEqual(dayProblems({ ...text, counts_to: "2027-03-01", after: "x".repeat(141) }), ["What it says after its countdown is too long."]);
});

test("a countdown is read as days left, then today, then what comes after", () => {
	const ad = { ...exampleOf("text"), desc: "Ends {countdown}", counts_to: "2027-03-10", after: "Over." };
	const says = (day: string) => asRead(ad, day).desc;
	assert.deepEqual(["2027-03-01", "2027-03-09", "2027-03-10", "2027-03-11"].map(says), ["Ends in 9 days", "Ends tomorrow", "Ends today", "Over."]);
	assert.match(mailText(asRead(ad, "2027-03-01", true), "k".repeat(16), "Sponsored", "https://ads.example"), /Ends on Mar 10, 2027/);
	assert.deepEqual(turnsOf(ad), ["2027-03-10", "2027-03-11"]);
	assert.deepEqual(served(ad, "", { day: "2027-03-08", left: 60 }).countdown, { days: 2, seconds: 60 });
	const over = served(ad, "", { day: "2027-03-11", left: 60 });
	assert.deepEqual([over.desc, over.countdown, over.after], ["Over.", undefined, undefined]);
});

test("an answer has the words of its day, an open page gets the next ones, and the report says what was read on each day", async () => {
	const it = await setUp();
	const { db, creative } = it;
	const first = await it.shows();
	const day = (after: number) => new Date((NOW + after * DAY) * 1000).toISOString().slice(0, 10);
	await add(db, "creatives", { then_1_from: day(1), then_1_desc: "From tomorrow on." }, creative);
	const today = (await it.shows()) as { token: string; fields: { desc: string } };
	assert.equal(today.fields.desc, (first as typeof today).fields.desc);
	await count(db, { v: 1, token: today.token, events: ["served"] }, ORIGIN, NOW + 5);
	const next = (await it.shows(NOW + DAY, today.token)) as typeof today;
	assert.deepEqual(await it.shows(NOW + 60, today.token), { keep: true }, "what a page has already stays for the day");
	assert.equal(next.fields.desc, "From tomorrow on.");
	await count(db, { v: 1, token: next.token, events: ["served"] }, ORIGIN, NOW + DAY + 5);
	const { rows } = await report(db, { sponsor: 0, from: day(-1), to: day(2) });
	assert.deepEqual(
		rows.map((one) => one.message),
		["From tomorrow on.", today.fields.desc],
	);
	await assert.rejects(add(db, "creatives", { then_1_from: "soon" }, creative), /2027-03-01/);

	// A preview link shows any day, by the day behind it.
	await setPreview(db, creative, NOW + 9 * DAY, ACTOR, NOW, `${ORIGIN}/`);
	const token = await previewToken(db, creative, NOW + 9 * DAY);
	const says = async (more: string) => (await preview(db, { v: 1, site: "shop", token: token + more }, ORIGIN, NOW))?.fields.desc;
	assert.deepEqual([await says(""), await says(`.${day(5)}`), await says(".never")], [today.fields.desc, "From tomorrow on.", undefined]);
});

test("a page left open past midnight counts on, and never below nothing", async () => {
	const fields = { sponsored: "Acme", title: "Ends {countdown}", url: "https://example.com/", cards: [], countdown: { days: 1, seconds: 60 }, after: "Over." };
	let later = 0;
	const every: (() => void)[] = [];
	const { root, close } = await shownOn("cards", fields, {
		prepare(window) {
			const real = Date.now;
			window.Date.now = () => real() + later;
			Object.assign(window, { setInterval: (run: () => void) => every.push(run) });
		},
	});
	// Cards never count down. This only runs the part every kind shares.
	const says = (seconds: number) => {
		later = seconds * 1000;
		for (const run of every) run();
		return root().querySelector(".title")?.textContent;
	};
	assert.deepEqual([0, 50, 70, DAY + 50, DAY + 70, 9 * DAY].map(says), ["Ends tomorrow", "Ends tomorrow", "Ends today", "Ends today", "Over.", "Over."]);
	close();
});
