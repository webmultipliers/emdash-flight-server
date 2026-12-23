/** Tracked links: where they go, which clicks look automatic, and what a sponsor reads about them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { mailHtml, mailProblems, mailText } from "../src/flight/block.ts";
import { clickDays, follow, judge, momentIn, settle, tracked, type Visit } from "../src/flight/clicks.ts";
import { correspond, reportDays } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { planIssues } from "../src/flight/newsletters.ts";
import { renew } from "../src/flight/billing.ts";
import { csv, report } from "../src/flight/report.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { mentionLink, type Order, remove, siteOf } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { noteVersion } from "../src/flight/updates.ts";
import { everything, ACTOR, add, NOW, setUp, storage } from "./helpers.ts";

const SERVER = "https://ads.example";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const DAY = 86400;

/** An order with a spot in the issue of today, January 10. */
async function sent(values: Record<string, unknown> = {}) {
	const its = await setUp();
	const { db, site, order, creative } = its;
	const newsletter = await add(db, "newsletters", { site_id: String(site), name: "The Letter", spots: 2 });
	await planIssues(db, newsletter, { starts: "2027-01-10", every: "week", many: 3 }, ACTOR, NOW);
	const issue = (await everything(db)).issues.at(-1)!.id;
	const mention = await add(db, "mentions", { order_id: String(order), issue_id: String(issue), creative_id: String(creative), key: "acme", ...values });
	/** Follow a link as someone would. Says where it went, or null. */
	const click = async (sender: string, at = NOW, { key = "acme", trap = false, agent = BROWSER, method = "GET", purpose = "" } = {}) => {
		const headers = { "User-Agent": agent, ...(purpose && { "Sec-Purpose": purpose }) };
		const found = await follow(db, key, trap, new Request(`${SERVER}/go/${key}`, { method, headers }), at);
		await found?.keep?.(sender, agent.slice(0, 5));
		return found?.to ?? null;
	};
	const count = async (at = NOW + DAY / 2) => {
		await settle(db, at);
		return (await clickDays(db, mention)).map((one) => [one.day, one.clicks, one.automatic, one.repeats]);
	};
	return { ...its, newsletter, issue, mention, click, count };
}

test("a tracked link goes to the ad's address with the site's tags, whatever became of the order", async () => {
	const { db, click, order, creative, mention } = await sent();
	const to = "https://northwind.example/?utm_source=shop&utm_medium=sponsorship&utm_campaign=order-1&utm_content=the-letter-2027-01-10";
	assert.equal(await click("a"), to);
	const all = await everything(db);
	assert.equal(mentionLink(all.mentions[0], all), to, "the screens say the same");
	await add(db, "orders", { status: "cancelled" }, order);
	assert.equal(await click("a"), to);
	await add(db, "creatives", { url: "https://northwind.example/new", tags: false }, creative);
	assert.equal(await click("a"), "https://northwind.example/new");
	assert.equal(await click("a", NOW, { key: "nobody" }), null);
	await add(db, "mentions", { creative_id: "" }, mention);
	assert.equal(await click("a"), null, "it has nowhere to go");
});

test("clicks are added up once their sender is quiet, and nothing about anyone is kept", async () => {
	const { db, click, count, sqlite, mention } = await sent();
	await click("a");
	await click("a", NOW + 60);
	await click("b", NOW + 60);
	await click("c", NOW + 60, { method: "HEAD" });
	await settle(db, NOW + 300);
	assert.deepEqual(await clickDays(db, mention), [], "it is too early to tell");
	assert.deepEqual(await count(NOW + 700), [["2027-01-10", 2, 0, 1]]);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM link_visits").get()!.n, 0);
	assert.deepEqual(await count(), [["2027-01-10", 2, 0, 1]], "nothing is added twice");
	// The day is the site's: it is still January 10 in New York.
	await click("a", Date.parse("2027-01-11T04:30:00Z") / 1000);
	assert.deepEqual(await count(NOW + DAY), [["2027-01-10", 3, 0, 1]]);
	await assert.rejects(remove(db, "mentions", mention, ACTOR, NOW), /in use/);
});

test("an office that is never quiet is counted after two hours", async () => {
	const { click, count } = await sent();
	for (let at = 0; at <= 7800; at += 300) await click("office", NOW + at);
	const [[, clicks, automatic, repeats]] = await count(NOW + 7800);
	assert.equal(automatic, 0);
	assert.ok(Number(clicks) + Number(repeats) >= 23, "all but the last ten minutes");
});

test("a click before the issue goes out isn't counted, but a day early is", async () => {
	const { click, count } = await sent();
	assert.notEqual(await click("a", NOW - 3 * DAY), null);
	assert.deepEqual(await count(), []);
	await click("a", NOW - DAY);
	assert.deepEqual(await count(), [["2027-01-09", 1, 0, 0]]);
});

test("what looks automatic is counted apart", async () => {
	const { db, click, count, issue } = await sent();
	// It says so.
	await click("bot", NOW, { agent: "Barracuda Sentinel (bot)" });
	await click("ahead", NOW, { purpose: "prefetch;prerender" });
	// It follows the link no reader sees, before or after.
	await click("trap", NOW);
	await click("trap", NOW + 5, { trap: true });
	// Three within ten seconds.
	for (const second of [0, 4, 9]) await click("burst", NOW + second);
	// A person, twice in ten seconds.
	await click("person", NOW);
	await click("person", NOW + 9);
	assert.deepEqual(await count(), [["2027-01-10", 1, 6, 1]]);
	// Right after it was sent: NOW is noon in New York.
	await add(db, "issues", { time: "12:00" }, issue);
	await click("quick", NOW + 30);
	await click("slow", NOW + 130);
	assert.deepEqual(await count(), [["2027-01-10", 2, 7, 1]]);
});

test("a filter that opens every sponsor's link in an issue is a burst, and one after another isn't", () => {
	const visit = (id: number, mention_id: number, at: number): Visit => ({
		id,
		mention_id,
		issue_id: 7,
		day: "2027-01-10",
		at,
		sender: "s",
		browser: "b",
		sign: "",
	});
	assert.deepEqual(
		[...judge([visit(1, 1, 0), visit(2, 2, 1), visit(3, 3, 2), visit(4, 1, 60)], new Map()).values()],
		["automatic", "automatic", "automatic", "click"],
	);
	assert.deepEqual([...judge([visit(1, 1, 0), visit(2, 2, 8), visit(3, 3, 16)], new Map()).values()], ["click", "click", "click"]);
});

test("a clock's time is found on a day, also when the clocks change", () => {
	assert.equal(momentIn("2027-01-10", "12:00", "America/New_York"), NOW);
	assert.equal(momentIn("2027-03-14", "08:00", "America/New_York"), Date.parse("2027-03-14T12:00:00Z") / 1000);
	assert.equal(momentIn("2027-01-10", "", "UTC"), undefined);
});

test("the ad for a newsletter is plain HTML, escaped, with a link no reader sees", () => {
	const ad = {
		...{ format: "image", sponsored: "A & B", title: "<b>Hi</b>", desc: "Good.", ctatext: "Go", url: "https://a.example/" },
		...{ img: `${"A".repeat(26)}.png`, img_width: 1200, img_height: 628, alt: 'A "cat"', icon: "" },
	};
	const html = mailHtml(ad, "acme", "Sponsored", SERVER);
	assert.ok(html.includes('width="600" height="314" alt="A &#34;cat&#34;"') && html.includes("&#60;b&#62;Hi") && html.includes("A &#38; B"));
	assert.equal(html.match(/href="https:\/\/ads\.example\/go\/acme"/g)?.length, 2);
	assert.match(html, /href="https:\/\/ads\.example\/go\/acme\/more"[^>]*display:none[^>]*><\/a>/);
	assert.doesNotMatch(html, /a\.example|<style|class=|<div|<script/);
	const banner = mailHtml({ ...ad, format: "banner", img_width: 600, img_height: 500 }, "acme", "Sponsored", SERVER);
	assert.ok(banner.includes('width="300" height="250"') && !banner.includes("Good."));
	assert.match(mailText(ad, "acme", "Sponsored", SERVER), /^Sponsored\n<b>Hi<\/b>\nA & B: Good\.\nGo: https:\/\/ads\.example\/go\/acme$/);
	assert.equal(mailProblems({ ...ad, img: `${"A".repeat(26)}.webp` }).length, 1);
	assert.deepEqual(mailProblems(ad), []);
});

test("an order can have a sponsored post and an episode, each with its own link", async () => {
	const { db, site, order, creative, orderValues, click, sponsor } = await sent();
	const only = await add(db, "orders", { ...orderValues, sponsor_id: String(sponsor) });
	const post = { order_id: String(only), kind: "post", site_id: String(site), name: "How we host", day: "2027-01-10" };
	const id = await add(db, "mentions", { ...post, link: "https://northwind.example/post", url: "https://shop.example/how" });
	await add(db, "mentions", { ...post, kind: "episode", name: "Episode 12", day: "2027-01-12", creative_id: String(creative), key: "Northwind" });
	const all = await everything(db);
	const [episode, made] = all.mentions;
	assert.match(made.key, /^[a-f0-9]{12}$/);
	assert.equal(siteOf(all.orders.find((one) => one.id === only)!, all)?.key, "shop");
	assert.match((await click("a", NOW, { key: made.key })) as string, /^https:\/\/northwind\.example\/post\?.*utm_content=how-we-host-2027-01-10$/);
	assert.match((await click("a", NOW, { key: "northwind" })) as string, /utm_content=episode-12-2027-01-12$/);
	for (const [values, wrong] of [
		[{ key: "acme" }, /already ends/],
		[{ key: "sponsor" }, /small letters/],
		[{ key: "a b" }, /small letters/],
		[{ link: "javascript:alert(1)" }, /in full/],
		[{ name: "" }, /title/],
		[{ day: "" }, /day/],
	] as const)
		await assert.rejects(add(db, "mentions", { ...post, ...values }), wrong);
	await add(db, "mentions", { reach: 900 }, id);
	assert.equal((await everything(db)).mentions.find((one) => one.id === id)?.key, made.key, "saving keeps its link");

	const { id: next } = await renew(db, only, { starts: "2027-02-01" }, ACTOR, NOW);
	const again = (await everything(db)).mentions.filter((one) => one.order_id === next);
	assert.deepEqual(again.map((one) => [one.kind, one.day, one.url, one.reach]).sort(), [
		["episode", "2027-02-12", "", 0],
		["post", "2027-02-10", "", 0],
	]);
	assert.ok(again.every((one) => one.key !== "" && one.key !== made.key && one.key !== episode.key));
	assert.ok(order);
});

test("a sponsor sees the website and the newsletter on one page, never added together", async () => {
	const { db, order, issue, click, count, sponsor, flight, sqlite } = await sent();
	await click("a");
	await click("trap", NOW, { trap: true });
	await click("trap", NOW);
	await count();
	await add(db, "issues", { sends: 12000, opens: 5000 }, issue);
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-10', 1, ${flight}, 1, 1, 100, 50, 7)`,
	);
	const page = async (id = order) => {
		const key = (await linksOf(db, id)).results as string;
		return (await orderPage(new Request(`${SERVER}/results/${key}`), db, "results", key, async () => false, NOW)).text();
	};
	const both = await page();
	for (const words of [
		"On the website",
		"In the newsletter",
		"12,000",
		"5,000",
		"Clicks (estimate)",
		"are an estimate",
		"January 10, 2027</th><td>12,000</td><td>5,000</td><td>1</td><td>1</td>",
	])
		assert.ok(both.includes(words), words);
	assert.equal(/<td>8<\/td>/.test(both), false);

	const shown = await report(db, { sponsor, from: "2027-01-01", to: "2027-01-31" });
	assert.equal(shown.links.length, 1);
	assert.match(csv("Northwind", shown), /Total,,,,100,50,50%,7,7%\r\n\r\nNewsletters, posts|Total,,,,100,50,50%,7,7%\r\n\r\n"Newsletters, posts and episodes"/);
	assert.match(csv("Northwind", shown), /2027-01-10,A spot in a newsletter issue,The Letter,,12000,5000,1,1/);
	assert.deepEqual(await tracked(db, { sponsor: 99 }, "", "2027-12-31"), []);
	const drawn = JSON.stringify(screen({ view: "reports" }, await everything(db), { changes: [], days: [], images: [], report: shown }, SERVER, NOW));
	assert.ok(drawn.includes("counted their own way"));

	await add(db, "orders", { status: "cancelled" }, order);
	assert.equal((await report(db, { sponsor, from: "2027-01-01", to: "2027-01-31" })).links.length, 0);
});

test("results by email tell of a newsletter too, and the last ones wait a week", async () => {
	const order = { reports: "end", starts: "2027-01-01", ends: "2027-01-10" } as Order;
	assert.equal(reportDays(order, "2027-01-11", 7), null);
	assert.deepEqual(reportDays(order, "2027-01-18", 7), { starts: "2027-01-01", ends: "2027-01-10" });

	const { db, sqlite, sponsor, issue, creative, orderValues, click, count } = await sent();
	await add(db, "sponsors", { contact: "ada@northwind.example Ada" }, sponsor);
	const only = await add(db, "orders", { ...orderValues, ends: "2027-01-10", reports: "end" });
	await add(db, "mentions", { order_id: String(only), issue_id: String(issue), creative_id: String(creative), key: "only" });
	await click("a", NOW, { key: "only" });
	await count();
	sqlite.exec(`INSERT INTO meta (key, value) VALUES ('server', '${SERVER}')`);
	await correspond(db, NOW + 8 * DAY);
	const { text } = sqlite.prepare("SELECT text FROM letters WHERE order_id = ?").get(only) as { text: string };
	assert.ok(text.includes("The Letter, January 10, 2027: about 1 click") && !text.includes("Served"), text);
});

test("the screens and the tools give the link, the ad to paste and the clicks", async () => {
	const { db, mention, order, issue, click, count } = await sent();
	await click("a");
	await count();
	const all = await everything(db);
	const clicks = await clickDays(db, mention);
	const draw = (view: "mentions" | "orders" | "issues", id: number | "new", given = {}) =>
		JSON.stringify(
			screen({ view, id, given }, all, { changes: [], days: [], images: [], clicks, clicked: new Map([[mention, { clicks: 1, automatic: 0 }]]) }, SERVER, NOW),
		);
	const its = draw("mentions", mention);
	assert.ok(its.includes(`${SERVER}/go/acme`) && its.includes("paste into your newsletter") && its.includes("display:none"));
	assert.ok(draw("orders", order).includes("Add one, with a tracked link"));
	assert.ok(draw("issues", issue).includes("Sent to, as your own tool says"));
	assert.ok(draw("mentions", "new").includes('"condition":{"field":"kind","neq":"issue"}'));

	const desk = { db, library: storage().library, bucket: storage().bucket, server: SERVER, actor: ACTOR, now: NOW };
	const got = (await run("get", desk, { kind: "mentions", id: mention })) as {
		tracked_link: string;
		html: string;
		clicks: { clicks: number }[];
		record: { opens: string };
	};
	assert.deepEqual([got.tracked_link, got.html.includes("/go/acme"), got.clicks[0].clicks], [`${SERVER}/go/acme`, true, 1]);
	assert.match(got.record.opens, /^https:\/\/northwind/);
	const told = (await run("report", desk, { from: "2027-01-01", to: "2027-01-31" })) as { newsletters_posts_and_episodes: { rows: unknown[] } };
	assert.equal(told.newsletters_posts_and_episodes.rows.length, 1);
});

test("a mention from before tracked links gets one when this version first runs", async () => {
	const { db, sqlite, mention } = await sent();
	sqlite.exec("UPDATE mentions SET key = ''");
	await noteVersion(db, NOW, "0.21.0", false);
	assert.match((await everything(db)).mentions.find((one) => one.id === mention)!.key, /^[a-f0-9]{12}$/);
});
