#!/usr/bin/env node
/**
 * Takes the pictures of `docs/tour.md`: one made-up sponsor of a made-up website, from the day the website
 * first wrote to them to the day they renew, as a new server shows it. Against `pnpm dev` with nothing in it:
 *
 *   rm -rf .cloudflare/state && pnpm dev
 *   node scripts/tour.mjs [http://localhost:4321] [docs/tour]
 *
 * Whatever can be typed is typed through the admin, as a person would. Only the days that are over are written
 * into the database's file, because a server counts nothing for yesterday and pauses nothing last week. The
 * keys of two private links are read there too, because a screen shows them once. It signs in with EmDash's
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
/** So many days ago it was paused by mistake, for that day. */
const PAUSED = 4;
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

/** Twice as sharp, for files four times the size: SHARP=2. */
const sharp = Number(process.env.SHARP ?? 1);
const [width, height] = [1280, 900];
const { chromium } = createRequire(import.meta.url)("playwright");
mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
const admin = (page) => `${SERVER}/_emdash/admin/plugins/flight/${page}`;
const here = (address) => address.replace(/^https?:\/\/[^/]+/, SERVER);

/** A picture of a whole screen. `out` is one a visitor or a sponsor opens, who isn't signed in. */
async function picture(name, address, out = false) {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: "light", deviceScaleFactor: sharp });
	const page = await context.newPage();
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

/** The database of `pnpm dev`, as a file. */
function database() {
	const state = join(ROOT, ".cloudflare/state/v3/d1/miniflare-D1DatabaseObject");
	const found = readdirSync(state)
		.filter((name) => name.endsWith(".sqlite"))
		.map((name) => new DatabaseSync(join(state, name)))
		.find((db) => db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'totals'").get());
	assert.ok(found, "The database of pnpm dev isn't where it was.");
	return found;
}
const open = (page, id) => screen({ type: "block_action", action_id: `go:${page}`, value: { view: page, id } });

assert.equal((await rows("/sites")).length, 0, "This server has records. Start one with nothing in it: rm -rf .cloudflare/state && pnpm dev");

// 1. The website, its two places for an ad, and what it sells.
await submit("save:sites:new", {
	...{ key: "loaf", name: "The Daily Loaf", domains: "https://loaf.example", time_zone: "America/New_York", selling: true, color: "#9a3412" },
	pitch: "Bread, and the people who bake it. 30,000 home bakers read us every week.",
	business: "The Daily Loaf Ltd.\n4 Mill Lane, Millbrook",
	pay_to: "Bank of Millbrook, account 00 1234 5678",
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
const offer = await idOf("/packages", "A quarter of the article");

// 2. Whom the website wants to win. The mill is the sponsor this tour follows.
const pitch = (name, source, what, touched, next, more) =>
	submit("save:prospects:new", {
		site_id: site,
		name,
		website: "https://example.com/",
		contact: "",
		source,
		pitch: what,
		touched: day(touched),
		next: day(next),
		notes: "",
		...more,
	});
await pitch("Saltmarsh Butter", "They wrote after the croissant issue", "The top of the page in spring", -6, 8);
await pitch("Hearthstone Ovens", "Their stall at the spring market", "The article, for the month their new oven comes out", -2, 12);
await pitch("Millbrook Flour", "A reader who works there", "A quarter of the article, for the two weeks before their open day", -1, 3, {
	package_id: offer,
	starts: day(1),
	notes: "Asked for something to show their owner.",
});
const prospect = await idOf("/prospects", "Millbrook Flour");
await picture("tour-prospect", admin(`prospects?id=${prospect}`));

// 3. What they are offered, as a page of their own.
await submit(`propose:packages:${offer}`, {
	...{ sponsor: "Millbrook Flour", starts: day(1), price: "", ends: day(14), past: false },
	note: "As we said on the phone: your ad under the first paragraphs, in the two weeks before your open day.",
});
const file = database();
await picture("tour-proposal", `${SERVER}/proposal/${file.prepare("SELECT key FROM proposals").get().key}`, true);
await picture("tour-media-kit", `${SERVER}/media-kit`, true);
await picture("tour-packages", `${SERVER}/loaf/sponsor`, true);

// 4. They say yes, and are a sponsor from then on. Two others have bookings, and the website an ad of its own.
await screen({ type: "block_action", action_id: "enlist", value: prospect });
const mill = await idOf("/sponsors", "Millbrook Flour");
const book = (sponsored, desc, ctatext, where, more) =>
	submit("book", { sponsored, desc, ctatext, url: "https://example.com/", kind: "paid", starts: day(-OVER), ends: day(4), placements: where, ...more });
await book("Rye & Sons", "Stone-milled rye, at your door on Friday.", "Order a bag", [top], { voice: 40 });
await book("Copper Kettle", "Pots that outlive their owners.", "Look at the pots", [article], { voice: 30 });
await book("The Daily Loaf", "One good loaf every Sunday, by email.", "Get the letter", [top, article], { kind: "house", ends: "" });
await book("Millbrook Flour", "Flour from a mill you can visit.", "Plan a visit", [article], { sponsor_id: mill, voice: 25, amount: "350", currency: "USD" });
const order = file.prepare("SELECT MAX(id) AS id FROM orders").get().id;

// 5. The days that are over, which no server lives through afterwards. Everything was booked before the first
// of them, as the audit reads it, and on one of them the order was paused by mistake.
file.prepare("UPDATE changes SET at = at - ?").run((OVER + 3) * 86400);
file.prepare("UPDATE orders SET shares = 1 WHERE id = ?").run(order);
await screen({ type: "block_action", action_id: "pause", value: order });
await screen({ type: "block_action", action_id: "resume", value: order });
const moved = file.prepare("UPDATE changes SET at = ? WHERE record = 'order' AND record_id = ? AND what = ?");
const clock = (from, hour) => Math.floor(new Date(`${day(from)}T${hour}:10:00Z`).getTime() / 1000);
// Ten past midnight in New York, in winter, and ten to midnight of the same day.
moved.run(clock(-PAUSED, "05"), order, "Paused");
moved.run(clock(1 - PAUSED, "04"), order, "Resumed");
const flights = file.prepare("SELECT id, placement_id, creative_id, voice, order_id FROM flights").all();
const total = file.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
const asked = file.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, ?, ?)");
for (let at = OVER; at >= 1; at--) {
	// A weekend has fewer readers, and no day is exactly its share.
	const weekend = [0, 6].includes(new Date(`${day(-at)}T12:00:00Z`).getUTCDay());
	const readers = Math.round((weekend ? 1700 : 2400) * (1 + Math.sin(at * 2.3) * 0.08));
	for (const placement of [top, article]) {
		const there = flights.filter((one) => one.placement_id === placement);
		let left = readers;
		for (const [index, one] of there.filter((each) => each.voice > 0).entries()) {
			// What a paused order doesn't show goes to the website's own ad.
			if (one.order_id === order && at === PAUSED) continue;
			const served = Math.round(readers * (one.voice / 100) * (1 + Math.sin(at * 1.7 + index * 2 + placement) * 0.04));
			left -= served;
			total.run(day(-at), placement, one.id, site, one.creative_id, served, Math.round(served * 0.68), Math.round(served * 0.012));
		}
		const own = there.find((one) => one.voice === 0);
		total.run(day(-at), placement, own.id, site, own.creative_id, left, Math.round(left * 0.68), Math.round(left * 0.004));
		asked.run(day(-at), placement, readers, readers);
	}
}

// 6. Today: the invoice, the money, credit for the day that was lost, and the two weeks after these.
await submit(`invoice:orders:${order}`, { due: day(7), tax: "", tax_label: "", note: "" });
await submit(`payment:orders:${order}`, { amount: "350", day: day(0), reference: "Bank transfer 2291", back: false });
await submit(`credit:orders:${order}`, { amount: "26.32", why: "Your ad was paused by mistake for a day", ends: "" });
await submit(`renew:orders:${order}`, { starts: day(5), held_until: "", free: false });
const next = file.prepare("SELECT MAX(id) AS id FROM orders").get().id;
assert.notEqual(next, order, "The order wasn't renewed.");
await submit(`credit-use:orders:${next}`, { amount: "26.32" });

// 7. The other pictures.
const links = JSON.stringify(await open("orders", order));
const [results, booking] = ["results", "order"].map((kind) => new RegExp(`[^"]*/${kind}/[a-f0-9]+`).exec(links)?.[0]);
assert.ok(results && booking, "The order's screen has no private links.");
await picture("tour-overview", admin("overview"));
await picture("tour-order", admin(`orders?id=${order}`));
await picture("tour-booking", here(booking), true);
await picture("tour-test", admin(`test?placement=${article}`));
await picture("tour-results", here(results), true);
await picture("tour-renewal", admin(`orders?id=${next}`));
await picture("tour-reports", admin("reports"));
file.close();
await map();
await browser.close();

/** The last picture is drawn, not taken: the records of this tour and what each one names. */
async function map() {
	const [wide, high, gap, drop] = [176, 46, 222, 112];
	const BOXES = {
		prospect: [0, 0, "Prospect"],
		proposal: [1, 0, "Proposal"],
		request: [2, 0, "Request"],
		package: [3, 0, "Package"],
		code: [4, 0, "Discount code"],
		sponsor: [0, 1, "Sponsor"],
		order: [2, 1, "Order"],
		money: [3, 1, "Payments and credit"],
		paper: [4, 1, "Invoices"],
		creative: [1, 2, "Creative"],
		mention: [0, 2, "Post or episode"],
		flight: [2, 2, "Flight"],
		placement: [3, 2, "Placement"],
		site: [4, 2, "Site"],
		files: [1, 3, "Reports and files"],
		counts: [2, 3, "Counts of each day"],
		audit: [3, 3, "Sold and got"],
		results: [4, 3, "Sponsor’s results"],
	};
	const LINES = [
		...["prospect proposal", "proposal request", "package request", "code package", "prospect sponsor", "request order", "sponsor order"],
		...["order money", "money paper", "sponsor creative", "order mention", "order flight", "creative flight", "flight placement", "placement site"],
		...["flight counts", "counts files", "counts audit", "audit results"],
	];
	const middle = ([column, row]) => [30 + column * gap + wide / 2, 30 + row * drop + high / 2];
	const lines = LINES.map((line) => {
		const [from, to] = line.split(" ").map((name) => middle(BOXES[name]));
		const [across, down] = [to[0] - from[0], to[1] - from[1]];
		// It ends at the edge of its box, where the arrow's head shows.
		const part = 1 - Math.min(across ? (wide / 2 + 3) / Math.abs(across) : 9, down ? (high / 2 + 3) / Math.abs(down) : 9);
		return `<line x1="${from[0]}" y1="${from[1]}" x2="${from[0] + across * part}" y2="${from[1] + down * part}" marker-end="url(#head)"/>`;
	});
	const boxes = Object.values(BOXES).map(([column, row, name]) => {
		const [x, y] = [30 + column * gap, 30 + row * drop];
		return `<rect x="${x}" y="${y}" width="${wide}" height="${high}" rx="8"/><text x="${x + wide / 2}" y="${y + high / 2 + 5}">${name}</text>`;
	});
	const [width, height] = [60 + 4 * gap + wide, 60 + 3 * drop + high];
	const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: sharp });
	await page.setContent(`<body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
		font-family="system-ui, sans-serif" font-size="15" text-anchor="middle">
		<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#78716c"/></marker></defs>
		<g stroke="#78716c" stroke-width="1.5">${lines.join("")}</g>
		<g fill="#fff7ed" stroke="#9a3412" stroke-width="1.5">${boxes.join("").replaceAll("<text", '<text fill="#1c1917" stroke="none"')}</g></svg></body>`);
	await page.screenshot({ path: join(folder, "tour-map.png") });
	console.log(join(folder, "tour-map.png"));
	await page.close();
}
