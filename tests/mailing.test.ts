/** Setting up an email in the admin, from its first placement to the first load of its picture, and testing who gets which ad there. */

import assert from "node:assert/strict";
import { test } from "node:test";

import "./platform.ts";
import type { Block } from "@emdash-cms/blocks/server";
import { add, emailOf, everything, NOW, r2, setUp } from "./helpers.ts";

const { arrived, ARRIVED_DAYS, forgetKept, picture, pressed, SERVICES, write } = await import("../src/flight/mail.ts");
const { inspect, inspectMail } = await import("../src/flight/inspect.ts");
const { screen } = await import("../src/flight/screens.ts");
const { IN_EMAIL, mailSetup, SETUP, unfinished } = await import("../src/flight/screens/mailing.ts");

const SERVER = "https://ads.example";
const PNG = (letter: string) => `${letter.repeat(26)}.png`;
const READER = { bot: false, ahead: false, hosted: false, flood: false, only: false };
type Panel = { label: string; blocks: Block[] };
const tabsIn = (blocks: Block[]) =>
	(blocks as unknown as { type: string; block_id?: string; default_tab?: number; panels: Panel[] }[]).filter((one) => one.type === "tab");

/** An email with one placement, a sponsor with half of its readers, and what opens it. */
async function sending() {
	const made = await setUp();
	const { db, site, sponsor, order } = made;
	const { bucket } = r2();
	const email = await emailOf(db, site);
	const top = await add(db, "placements", { site_id: String(email), name: "Top", key: "top", sizes: ["600x100"] });
	const banner = async (owner: number, letter: string, url: string) => {
		await bucket.put(PNG(letter), new TextEncoder().encode(letter));
		return add(db, "creatives", { sponsor_id: String(owner), format: "banner", img: PNG(letter), img_width: 1200, img_height: 200, alt: `Ad ${letter}`, url });
	};
	const book = (its: number, creative: number, values: object = {}) =>
		add(db, "flights", {
			order_id: String(its),
			creative_id: String(creative),
			placement_id: String(top),
			tier: "paid",
			voice: 50,
			starts: "2027-01-01",
			...values,
		});
	const work: Promise<unknown>[] = [];
	const opens = async (reader: string, sent: string, now = NOW, placement = "top") => {
		const asked = { site: "shop", placement, email: sent, reader };
		const answer = await picture(db, bucket, asked, now, READER, (one) => void work.push(one), 0);
		await Promise.all(work.splice(0));
		await write(db);
		return new TextDecoder().decode(await answer.arrayBuffer());
	};
	const clicks = async (reader: string, sent: string) =>
		(await pressed(db, { site: "shop", placement: "top", email: sent, reader }, NOW, READER, (one) => void work.push(one), 0)).headers.get("Location");
	const draws = async (place: object, details: object = {}) =>
		screen(place as never, await everything(db), { changes: [], days: [], images: [], ...details } as never, SERVER, NOW);
	return {
		...made,
		bucket,
		email,
		top,
		banner,
		book,
		opens,
		clicks,
		draws,
		creative: await banner(sponsor, "A", "https://northwind.example/a"),
		order,
		forget: () => forgetKept(db, bucket),
	};
}

test("an email's setup has its three steps, and only the first until there is a placement", async () => {
	const { db, email } = await sending();
	const all = await everything(db);
	const its = all.sites.find((one) => one.id === email) as (typeof all.sites)[number];
	const empty = JSON.stringify(mailSetup([], its, all, SERVER, []));
	assert.match(empty, /1\. Choose a place for the ad/);
	assert.match(empty, /"style":"primary"/, "it is what to press");
	assert.doesNotMatch(empty, /2\. Paste|3\. Send/);

	const placements = all.placements.filter((one) => one.site_id === email);
	const blocks = mailSetup(placements, its, all, SERVER, []);
	const said = JSON.stringify(blocks);
	assert.match(said, /1\. Choose a place[\s\S]*Done: “Top”[\s\S]*2\. Paste its code[\s\S]*3\. Send yourself a test[\s\S]*Not loaded yet/);
	const [services] = tabsIn(blocks);
	assert.deepEqual(
		services.panels.map((one) => one.label),
		SERVICES.map((one) => one.name),
	);
	for (const [at, one] of SERVICES.entries()) {
		const code = JSON.stringify(services.panels[at]);
		assert.ok(code.includes(`e=${one.email}&r=${one.reader}`), `${one.name} has its own two codes`);
		assert.ok(code.includes("/top/img") && code.includes("/top/go"));
	}
	// The placement's own screen has no first step, because it is the placement.
	const alone = JSON.stringify(mailSetup(placements, its, all, SERVER, [], true));
	assert.match(alone, /1\. Paste its code[\s\S]*2\. Send yourself a test/);
	assert.doesNotMatch(alone, /Choose a place|3\. /);
});

test("with several placements each code has its name", async () => {
	const { db, email } = await sending();
	await add(db, "placements", { site_id: String(email), name: "Before the end", key: "end", sizes: ["600x200"] });
	const all = await everything(db);
	const its = all.placements.filter((one) => one.site_id === email);
	const [services] = tabsIn(mailSetup(its, all.sites.find((one) => one.id === email) as never, all, SERVER, []));
	const [first] = services.panels;
	assert.deepEqual(first.blocks.flatMap((one) => (one.type === "section" ? [one.text] : [])).sort(), ["Before the end", "Top"]);
	assert.equal(first.blocks.filter((one) => one.type === "code").length, 2);
});

test("the first load is noticed, also while nothing is booked", async () => {
	const { db, email, top, opens } = await sending();
	const none = { placement: top, first: "", loads: 0, unnamed: 0, coded: false };
	assert.deepEqual(await arrived(db, { email }, NOW), [none]);
	await opens("r1", "issue-1");
	const came = await arrived(db, { email }, NOW);
	assert.deepEqual(came, [{ ...none, first: "2027-01-10" }], "an empty picture proves the tag, and says nothing of its codes");
	assert.deepEqual(await arrived(db, { placement: top }, NOW), came);
	const all = await everything(db);
	const said = JSON.stringify(
		mailSetup(
			all.placements.filter((one) => one.id === top),
			all.sites.find((one) => one.id === email) as never,
			all,
			SERVER,
			came,
		),
	);
	assert.match(said, /"state":"Works","first":"Jan 10, 2027"/);
	assert.doesNotMatch(said, /Not loaded yet|Check the code/);
});

test("a website's placement has no part in it", async () => {
	const { db, site, placement } = await sending();
	assert.deepEqual(await arrived(db, { email: site }, NOW), []);
	assert.deepEqual(await arrived(db, { placement }, NOW), []);
});

test("codes that weren't filled in are said, and forgiven once they are", async () => {
	const { db, email, top, book, order, creative, opens, forget } = await sending();
	await book(order, creative);
	const says = async (now = NOW) => {
		const all = await everything(db);
		const its = all.placements.filter((one) => one.id === top);
		return JSON.stringify(mailSetup(its, all.sites.find((one) => one.id === email) as never, all, SERVER, await arrived(db, { email }, now)));
	};
	await opens("{{subscriber_id}}", "EMAIL");
	assert.match(await says(), /"state":"Check its code"[\s\S]*The codes for the email and the reader aren’t filled in/);
	await opens("{{subscriber_id}}", "issue-1");
	assert.match(await says(), /The reader’s code isn’t filled in, so every reader of an email gets the same ad/);
	await opens("r1", "issue-1");
	assert.match(await says(), /"state":"Works"/);
	// Long after, only what was loaded lately says something.
	const later = NOW + (ARRIVED_DAYS + 2) * 86400;
	forget();
	await opens("r1", "EMAIL", later);
	assert.match(await says(later), /The email’s code isn’t filled in, so nothing is remembered/);
});

test("one of two placements that isn't loaded is told apart", async () => {
	const { db, email, opens, top } = await sending();
	const end = await add(db, "placements", { site_id: String(email), name: "End", key: "end", sizes: ["600x100"] });
	await opens("r1", "issue-1");
	const came = await arrived(db, { email }, NOW);
	assert.deepEqual(
		came.map((one) => [one.placement, one.first]),
		[
			[top, "2027-01-10"],
			[end, ""],
		],
	);
	const all = await everything(db);
	const its = all.placements.filter((one) => one.site_id === email);
	const said = JSON.stringify(mailSetup(its, all.sites.find((one) => one.id === email) as never, all, SERVER, came));
	assert.match(said, /"name":"Top","state":"Works"/);
	assert.match(said, /"name":"End","state":"Not loaded yet"/);
	assert.deepEqual([unfinished([], []), unfinished(its, came.slice(1)), unfinished(its, came)], [true, true, false]);
});

test("an email opens on its setup until its picture was loaded, and on its placements from then on", async () => {
	const { email, draws, top } = await sending();
	const opened = async (first: string) => {
		const [tabs] = tabsIn(await draws({ view: "emails", id: email }, { arrived: [{ placement: top, first, loads: 0, unnamed: 0, coded: false }] }));
		return tabs.panels[tabs.default_tab ?? 0].label;
	};
	assert.deepEqual([await opened(""), await opened("2027-01-10")], [SETUP, "Placements"]);
	const [tabs] = tabsIn(await draws({ view: "placements", id: top }));
	assert.equal(tabs.panels[tabs.default_tab ?? 0].label, IN_EMAIL);
});

test("the test of an email says who gets which picture, and where a click really leads", async () => {
	const { db, order, creative, banner, book, top, opens, clicks } = await sending();
	const other = await add(db, "sponsors", { name: "Contoso", website: "https://contoso.example/" });
	const second = await banner(other, "B", "https://contoso.example/b");
	const theirs = await add(db, "orders", { sponsor_id: String(other), kind: "paid", status: "authorized", starts: "2027-01-01", amount: "100" });
	const a = await book(order, creative);
	const b = await book(theirs, second, { voice: 25 });
	const soon = await book(theirs, second, { voice: 0, starts: "2027-02-01" });
	const all = await everything(db);
	const its = await inspectMail(db, all, {}, NOW);
	assert.equal(its?.placement, top);
	assert.deepEqual(
		its?.flights.map((one) => [one.id, Math.round(one.chance * 1000) / 1000, one.reason, one.ads.map((ad) => ad.creative)]),
		[
			[a, 0.667, "in", [creative]],
			[b, 0.333, "in", [second]],
			[soon, 0, "not-started", []],
		],
	);
	assert.ok((its?.nothing ?? 1) < 1e-9);
	// It is what the picture and the link of a real reader come to.
	for (const reader of ["r1", "r2", "r3", "r4", "r5", "r6"]) {
		const shown = (await opens(reader, "issue-1")) === "A" ? 0 : 1;
		assert.equal(await clicks(reader, "issue-1"), its?.flights[shown].ads[0].to);
	}
});

test("a flight's ads that take turns share its readers, and nothing is counted by a test", async () => {
	const { db, sqlite, order, creative, banner, book, sponsor } = await sending();
	const more = await banner(sponsor, "C", "https://northwind.example/c");
	await book(order, creative, { turns: 1, more: `${more}:3`, voice: 0 });
	const its = await inspectMail(db, await everything(db), {}, NOW);
	assert.deepEqual(
		its?.flights[0].ads.map((one) => [one.creative, one.part]),
		[
			[creative, 0.25],
			[more, 0.75],
		],
	);
	for (const table of ["emails", "email_totals", "requests", "totals"])
		assert.deepEqual({ ...(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as object) }, { n: 0 }, table);
});

test("an email or a placement that is off shows nobody anything, and says which it is", async () => {
	const { db, order, creative, book, email, top, draws } = await sending();
	await book(order, creative);
	const why = async () => {
		const mailed = await inspectMail(db, await everything(db), { placement: String(top) }, NOW);
		return [mailed?.shut, mailed?.nothing, JSON.stringify(await draws({ view: "test", given: { placement: String(top) } }, { mailed, tested: null }))] as const;
	};
	await add(db, "placements", { enabled: false }, top);
	const [spot, none, said] = await why();
	assert.deepEqual([spot, none], ["placement-off", 1]);
	assert.match(said, /No reader gets an ad[\s\S]*Its placement is turned off/);
	await add(db, "emails", { enabled: false }, email);
	const [off, , words] = await why();
	assert.equal(off, "email-off");
	assert.match(words, /Its email is turned off/);
});

test("Test ads has a tab for each channel that has placements, and opens the one it was asked for", async () => {
	const { db, order, creative, book, top, placement, draws } = await sending();
	await book(order, creative);
	const all = await everything(db);
	const [tested, mailed] = [await inspect(db, all, {}, NOW), await inspectMail(db, all, {}, NOW)];
	assert.equal(tested?.placement, placement, "the test for pages never starts with an email's placement");
	const shown = async (given: object) => {
		const [tabs] = tabsIn(await draws({ view: "test", given }, { tested, mailed }));
		return { on: tabs.panels[tabs.default_tab ?? 0].label, web: JSON.stringify(tabs.panels[0]), email: JSON.stringify(tabs.panels[1]) };
	};
	const web = await shown({});
	assert.equal(web.on, "Web");
	assert.doesNotMatch(web.web, new RegExp(`"value":"${top}"`), "an email's placement can't be tested as a page");
	const email = await shown({ placement: String(top) });
	assert.equal(email.on, "Email");
	assert.match(email.email, new RegExp(`Every reader: Northwind[\\s\\S]*/v1/image/${PNG("A")}[\\s\\S]*https://northwind.example/a\\?utm_source=weekly`));
	assert.match(email.email, /"result":"Shows to every reader"/);
	assert.doesNotMatch(email.email, /No reader gets|get no ad/);

	const only = JSON.stringify(await draws({ view: "test" }, { tested: null, mailed }));
	assert.doesNotMatch(only, /"type":"tab"|Add a placement first/);
	assert.match(only, /Every reader: Northwind/);
	const pages = JSON.stringify(await draws({ view: "test" }, { tested, mailed: null }));
	assert.doesNotMatch(pages, /"type":"tab"/);
});

test("a server without an email has nothing to test there", async () => {
	const { db } = await setUp();
	assert.equal(await inspectMail(db, await everything(db), {}, NOW), null);
});
