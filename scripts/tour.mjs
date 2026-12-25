#!/usr/bin/env node
/**
 * Takes the pictures of `docs/tour.md`: one made-up booking on a made-up website, from the media kit to its
 * results, as a new server shows it. Against `pnpm dev` with nothing in it:
 *
 *   rm -rf .cloudflare/state && pnpm dev
 *   node scripts/tour.mjs [http://localhost:4321] [docs/tour]
 *
 * Whatever can be typed is typed through the admin, as a person would. Only the days that are over are written
 * into the database's file, because a server counts nothing for yesterday. It signs in with EmDash's
 * development-only bypass, so it can't run against a deployed server. It needs Playwright, which is not one of
 * this repository's packages.
 */

import assert from "node:assert/strict";
import { mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const SERVER = process.argv[2] ?? "http://localhost:4321";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const folder = process.argv[3] ?? join(ROOT, "docs/tour");
/** The booking is in its tenth day of fourteen. */
const OVER = 9;
const day = (from) => new Date(Date.now() + from * 86400000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

for (let tries = 1; !(await fetch(`${SERVER}/v1/version`, { signal: AbortSignal.timeout(60_000) }).catch(() => null)); tries++) {
	assert.ok(tries < 60, `Nothing answers at ${SERVER}. Start it with pnpm dev.`);
	await new Promise((resolve) => setTimeout(resolve, 1000));
}
const signedIn = await fetch(`${SERVER}/_emdash/api/setup/dev-bypass?content=0`, { method: "POST" });
const cookie = signedIn.headers
	.getSetCookie()
	.map((one) => one.split(";")[0])
	.join("; ");

async function screen(interaction) {
	const response = await fetch(`${SERVER}/_emdash/api/plugins/flight/admin`, {
		method: "POST",
		headers: { Cookie: cookie, "Content-Type": "application/json", "X-EmDash-Request": "1", Origin: SERVER },
		body: JSON.stringify(interaction),
	});
	const { data } = await response.json();
	assert.equal(response.status, 200);
	assert.notEqual(data.toast?.type, "error", `${interaction.action_id}: ${data.toast?.message}`);
	return data.blocks;
}
const submit = (action_id, values) => screen({ type: "form_submit", action_id, values });
const rows = (page) =>
	screen({ type: "page_load", page }).then(
		(blocks) => blocks.flatMap((block) => (block.type === "tab" ? block.panels[0].blocks : [block])).findLast((block) => block.type === "table")?.rows ?? [],
	);
const idOf = async (page, name) => (await rows(page)).find((row) => row.open.label.endsWith(` ${name}`) || row.open.label.includes(` ${name},`)).open.value.id;

assert.equal((await rows("/sites")).length, 0, "This server has records. Start one with nothing in it: rm -rf .cloudflare/state && pnpm dev");

// 1. The website, its two places for an ad, and what it sells.
await submit("save:sites:new", {
	...{ key: "loaf", name: "The Daily Loaf", domains: "https://loaf.example", time_zone: "America/New_York", selling: true, color: "#9a3412" },
	pitch: "Bread, and the people who bake it. 30,000 home bakers read us every week.",
});
const site = await idOf("/sites", "The Daily Loaf");
for (const [key, name] of [
	["top", "Top of the page"],
	["article", "In the article"],
])
	await submit("save:placements:new", { site_id: site, key, name, selector: "", position: "" });
const [top, article] = await Promise.all(["Top of the page", "In the article"].map((name) => idOf("/placements", name)));
await submit("save:packages:new", {
	...{ site_id: site, name: "A quarter of the article", placements: [article], days: 14, amount: "350", currency: "USD", voice: 25 },
	about: "Your ad under the first paragraphs of every article, for one reader in four, for two weeks.",
});

// 2. Who is on it. The mill is the booking this tour follows.
const book = (sponsored, desc, ctatext, where, more) =>
	submit("book", { sponsored, desc, ctatext, url: "https://example.com/", kind: "paid", starts: day(-OVER), ends: day(4), placements: where, ...more });
await book("Rye & Sons", "Stone-milled rye, at your door on Friday.", "Order a bag", [top], { voice: 40 });
await book("Copper Kettle", "Pots that outlive their owners.", "Look at the pots", [article], { voice: 30 });
await book("The Daily Loaf", "One good loaf every Sunday, by email.", "Get the letter", [top, article], { kind: "house", ends: "" });
await book("Millbrook Flour", "Flour from a mill you can visit.", "Plan a visit", [article], { voice: 25, amount: "350", currency: "USD" });
const order = await idOf("/orders", "Millbrook Flour");

// 3. The days that are over, which no server counts afterwards: what each place was asked and what each ad was served.
const state = join(ROOT, ".cloudflare/state/v3/d1/miniflare-D1DatabaseObject");
const file = readdirSync(state)
	.filter((name) => name.endsWith(".sqlite"))
	.map((name) => new DatabaseSync(join(state, name)))
	.find((db) => db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'totals'").get());
assert.ok(file, "The database of pnpm dev isn't where it was.");
const flights = file.prepare("SELECT f.id, f.placement_id, f.creative_id, f.voice, f.order_id FROM flights f").all();
// Everything was booked before the first of those days, as the audit reads it.
file.prepare("UPDATE changes SET at = at - ?").run((OVER + 3) * 86400);
file.prepare("UPDATE orders SET shares = 1 WHERE id = ?").run(order);
const total = file.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
const asked = file.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, ?, ?)");
for (let at = OVER; at >= 1; at--) {
	// A weekend has fewer readers, and no day is exactly its share.
	const weekend = [0, 6].includes(new Date(`${day(-at)}T12:00:00Z`).getUTCDay());
	const readers = Math.round((weekend ? 1700 : 2400) * (1 + Math.sin(at * 2.3) * 0.08));
	for (const placement of [top, article]) {
		const here = flights.filter((one) => one.placement_id === placement);
		let left = readers;
		for (const [index, one] of here.filter((each) => each.voice > 0).entries()) {
			const served = Math.round(readers * (one.voice / 100) * (1 + Math.sin(at * 1.7 + index * 2 + placement) * 0.04));
			left -= served;
			total.run(day(-at), placement, one.id, site, one.creative_id, served, Math.round(served * 0.68), Math.round(served * 0.012));
		}
		const own = here.find((one) => one.voice === 0);
		total.run(day(-at), placement, own.id, site, own.creative_id, left, Math.round(left * 0.68), Math.round(left * 0.004));
		asked.run(day(-at), placement, readers, readers);
	}
}
file.close();

// 4. The pictures, each of a whole screen.
const found = (await rows("/orders")).find((row) => row.open.value.id === order).open;
const opened = JSON.stringify(await screen({ type: "block_action", action_id: found.action_id, value: found.value }));
const results = /[^"]*\/results\/[a-f0-9]+/.exec(opened)?.[0];
assert.ok(results, "The order's screen has no link to its results.");
const admin = (page) => `${SERVER}/_emdash/admin/plugins/flight/${page}`;
const SCREENS = [
	{ name: "tour-media-kit", address: `${SERVER}/media-kit`, out: true },
	{ name: "tour-packages", address: `${SERVER}/loaf/sponsor`, out: true },
	{ name: "tour-overview", address: admin("overview") },
	{ name: "tour-order", address: admin(`orders?id=${order}`) },
	{ name: "tour-test", address: admin(`test?placement=${article}`) },
	{ name: "tour-results", address: results.replace(/^https?:\/\/[^/]+/, SERVER), out: true },
];
/** Twice as sharp, for files four times the size: SHARP=2. */
const sharp = Number(process.env.SHARP ?? 1);
const [width, height] = [1280, 900];
const { chromium } = createRequire(import.meta.url)("playwright");
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
for (const { name, address, out } of SCREENS) {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: "light", deviceScaleFactor: sharp });
	const page = await context.newPage();
	// A visitor and a sponsor aren't signed in.
	if (!out) await context.request.post(`${SERVER}/_emdash/api/setup/dev-bypass?content=0`);
	await page.goto(address);
	if (!out) {
		await page.locator(".flight-screen").first().waitFor({ timeout: 60_000 });
		await page.waitForTimeout(1500);
		const hello = page.getByRole("button", { name: "Get Started" });
		if (await hello.isVisible()) await hello.click();
		// The admin scrolls inside its frame, so the window grows until the whole screen shows.
		const more = await page.evaluate(() => {
			let most = 0;
			for (let part = document.querySelector(".flight-page"); part; part = part.parentElement)
				if (part.scrollHeight > part.clientHeight + 4) most = Math.max(most, part.scrollHeight - part.clientHeight);
			return most;
		});
		await page.setViewportSize({ width, height: Math.min(height + more + 20, 6000) });
	}
	await page.waitForTimeout(500);
	assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${name} scrolls sideways`);
	await page.screenshot({ path: join(folder, `${name}.png`), fullPage: true });
	console.log(join(folder, `${name}.png`));
	await context.close();
}
await browser.close();
