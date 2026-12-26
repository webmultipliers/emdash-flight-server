#!/usr/bin/env node
/**
 * Draws the charts and drawings of README.md and the guides into `docs/graphics`, each for a light page and a
 * dark one:
 *
 *   node scripts/graphics.mjs [name]
 *
 * A number in a chart is never typed here. The day and the week come from the server's own rules, as on the
 * project's website (website/day.ts), the answers to a question from its tools (website/ai/talk.ts), and the costs and the speed from the tables of docs/costs.md. So run it
 * again when one of those changes, and look at what it made: the words in a drawing are typed.
 *
 * `kinds` takes pictures of the ads in the built playground, so run `pnpm playground` first. It needs
 * Playwright, which is not one of this repository's packages.
 */

import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { PLANS } from "../src/flight/usage.ts";
import { DAY, ORDER, result, rows } from "../website/day.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
/** Astro's own, which makes the files a third of the size. */
const sharp = createRequire(createRequire(import.meta.url).resolve("astro/package.json"))("sharp");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDER = join(ROOT, "docs/graphics");
/** As wide as a phone's screen can still show with words that can be read. */
const WIDE = 720;
/** The project's colors, as in website/style.css. */
const COLORS = {
	light: { paper: "#fff", quiet: "#f3f2f0", line: "#d9d6d2", ink: "#111", soft: "#56524e", tones: ["#ff4a1c", "#2337ff", "#ffc21a", "#00a58e", "#c9c5c0"] },
	dark: {
		paper: "#121212",
		quiet: "#1d1c1b",
		line: "#3a3836",
		ink: "#f4f2ef",
		soft: "#b3aea8",
		tones: ["#ff5c33", "#5c6dff", "#ffc83d", "#17b8a0", "#55514d"],
	},
};
const FONT = readFileSync(join(ROOT, "website/type/schibsted-grotesk.woff2")).toString("base64");

const STYLE = `
* { box-sizing: border-box; margin: 0; }
body { width: ${WIDE}px; color: var(--ink); font: 19px/1.35 Grotesk, sans-serif; }
main { padding: 30px; background: var(--paper); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
h1 { font-size: 27px; line-height: 1.15; font-weight: 750; letter-spacing: -0.02em; text-wrap: balance; }
h1 + p { margin-top: 6px; }
p, small { color: var(--soft); }
small { display: block; font-size: 17px; }
b, strong { font-weight: 700; }
svg { display: block; overflow: visible; }
svg text { font: 17px Grotesk, sans-serif; fill: var(--soft); }
svg text.strong { fill: var(--ink); font-weight: 700; font-size: 19px; }
.body { margin-top: 24px; }
.foot { margin-top: 20px; font-size: 17px; }
.box { padding: 14px 16px; border-radius: 10px; background: var(--quiet); }
.box > b { display: block; }
.box small { margin-top: 2px; }
.main { background: var(--ink); color: var(--paper); }
.main small { color: inherit; opacity: 0.8; }
.row { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 14px; }
.swatch { display: inline-block; width: 15px; height: 15px; border-radius: 3px; vertical-align: -1px; }
table { width: 100%; border-collapse: collapse; font-size: 18px; }
td, th { padding: 9px 0; border-top: 1px solid var(--line); text-align: start; font-weight: 400; vertical-align: top; }
tr:first-child > * { border-top: 0; }
th { color: var(--soft); font-size: 17px; }
td:last-child, th:last-child { text-align: end; }
.legend { display: flex; gap: 24px; font-size: 17px; color: var(--soft); }
.arrow { display: flex; align-items: center; gap: 10px; font-size: 17px; color: var(--soft); }
`;
const tone = (id) => `var(--tone-${id})`;
const titled = (title, says, body, foot = "") =>
	`<h1>${title}</h1>${says && `<p>${says}</p>`}<div class="body">${body}</div>${foot && `<p class="foot">${foot}</p>`}`;
/** An arrow with words beside it, down or up. */
const arrow = (words, up = false) =>
	`<div class="arrow"><svg width="16" height="38" fill="none" stroke="var(--soft)" stroke-width="2"${up ? ' style="rotate:180deg"' : ""}><path d="M8 0V35M2 29l6 7 6-7"/></svg><span>${words}</span></div>`;
const box = (name, says = "", kind = "") => `<div class="box ${kind}"><b>${name}</b>${says && `<small>${says}</small>`}</div>`;

const costs = readFileSync(join(ROOT, "docs/costs.md"), "utf8");
const number = (words) => Number(words.replace(/[^\d.]/g, ""));
/** A row of a table in docs/costs.md, by how it begins. */
function row(start) {
	const line = costs.split("\n").find((one) => one.startsWith(`| ${start}`));
	assert.ok(line, `docs/costs.md has no row "${start}" any more.`);
	return line
		.split("|")
		.slice(1, -1)
		.map((cell) => cell.trim());
}

/** The question of `ask`, from the made-up server of the tour. Its pages import files as Vite does, so Vite reads them. */
async function talk() {
	const vite = await (await import("vite")).createServer({
		root: ROOT,
		configFile: false,
		server: { middlewareMode: true },
		appType: "custom",
		logLevel: "error",
	});
	try {
		const { tell } = await vite.ssrLoadModule("/website/tour/story.ts");
		return (await tell()).talk.find(({ key }) => key === "delivered");
	} finally {
		await vite.close();
	}
}
const asked = await talk();

const GRAPHICS = {
	/** Each reader of a day as a square, by whose ad they got. */
	readers() {
		const [across, size] = [50, 13.2];
		const sorted = ORDER.flatMap((id) => DAY.readers.filter(([winner]) => winner === id));
		const down = Math.ceil(sorted.length / across);
		const squares = sorted
			.map(
				([winner], at) =>
					`<rect x="${(at % across) * size}" y="${Math.floor(at / across) * size}" width="${size - 2}" height="${size - 2}" rx="1.5" fill="${tone(winner)}"/>`,
			)
			.join("");
		const said = rows.map(
			({ id, name, bought, got }) =>
				`<tr><td><i class="swatch" style="background:${tone(id)}"></i>&ensp;<b>${name}</b></td><td>${bought}</td><td><b>${got}</b></td></tr>`,
		);
		return titled(
			`${sorted.length.toLocaleString("en")} readers, and whose ad each one got`,
			"One place for an ad, on one day. Every square is a reader.",
			`<svg width="${across * size - 2}" height="${down * size - 2}">${squares}</svg>
			<table style="margin-top:18px"><tr><th>Sponsor</th><th>Bought</th><th>Got</th></tr>${said.join("")}</table>`,
			"The website and its sponsors are made up. The choices are the server’s own.",
		);
	},

	/** One question to an AI app, as on the website's page about it (website/ai/talk.ts). */
	ask() {
		const { you, calls, says, table } = asked;
		return titled(
			"Ask, and it looks it up",
			"",
			`<div class="box main" style="width:fit-content;margin-left:auto"><small>You</small><b>${you}</b></div>
			<p style="margin:16px 0;padding-left:14px;border-left:5px solid ${tone(4)}">Asked your server: ${calls.map(({ name }) => `<b>${name}</b>`).join(", ")}</p>
			<div class="box"><small>Your AI</small>${says}
				<table style="margin-top:14px"><tr>${table.head.map((one) => `<th>${one}</th>`).join("")}</tr>${table.rows.map(([first, ...rest]) => `<tr><td><b>${first}</b></td>${rest.map((one) => `<td>${one}</td>`).join("")}</tr>`).join("")}</table>
			</div>`,
			"The website is made up and the sentences are an example. The table is what the server’s tools answered.",
		);
	},

	/** Who talks to whom, and where it all is. */
	how() {
		const inside = (name, says) =>
			`<div style="padding:12px;border:1px solid color-mix(in srgb, var(--paper) 35%, transparent);border-radius:8px"><b>${name}</b><small>${says}</small></div>`;
		return titled(
			"One server, in your own Cloudflare account",
			"",
			`${box("A page of your website", "One script. It sets no cookie, and works with any CMS or none.")}
			<div class="row" style="padding:6px 16px">${arrow("What shows here?")}${arrow("One ad, nothing else", true)}${arrow("Served, seen, clicked")}</div>
			<div class="box main" style="padding:18px">
				<b>Your server</b><small>One Cloudflare Worker. The code is yours to read and change.</small>
				<div class="row" style="margin-top:14px">
					${inside("Chooses", "by the share that was sold")}${inside("Counts", "each showing once")}${inside("Sells", "packages, orders, invoices")}
				</div>
				<div class="row" style="margin-top:14px">${inside("Database", "bookings, and totals of each day")}${inside("Storage", "pictures, films and files")}</div>
			</div>
			<div class="row" style="padding:6px 16px">${arrow("Private pages", true)}${arrow("The admin", true)}${arrow("MCP, API, messages", true)}</div>
			<div class="row">${box("Your sponsor", "books, approves the ad, sees the results")}${box("You", "price, book, and check what was sold")}${box("Your tools", "a CRM, a spreadsheet, an AI app")}</div>
			<div class="row" style="padding:6px 16px">${arrow("Pays")}<span></span><span></span></div>
			${box("Your own Stripe account", "The money goes there directly. The server only asks whether it arrived.")}`,
		);
	},

	/** A booking from the request to the renewal, by who does what. */
	booking() {
		const LANES = ["Your sponsor", "You", "The server"];
		const STEPS = [
			[0, "Asks", "for a package, from a first day, with an ad"],
			[1, "Answer", "with a draft booking, or decline"],
			[2, "Holds the days", "so that nobody else gets them"],
			[0, "Approves, pays", "or sends another version first"],
			[1, "Authorize", "or let it happen once it is paid"],
			[2, "Shows the ad", "on its days, for the share that was sold"],
			[2, "Compares", "what was sold with what they got"],
			[0, "Reads the results", "on a page to pass on"],
			[1, "Renew", "with credit for what fell short"],
		];
		const [wide, high, gap] = [208, 104, 17];
		let top = 0;
		const cards = STEPS.map(([lane, name, says], at) => {
			if (at > 0) top += STEPS[at - 1][0] === lane ? high + 10 : 62;
			return `<div class="box" style="position:absolute;left:${lane * (wide + gap)}px;top:${top}px;width:${wide}px;height:${high}px;padding:11px 13px"><b>${at + 1}. ${name}</b><small>${says}</small></div>`;
		});
		const heads = LANES.map((name, lane) => `<div style="padding:0 0 10px;border-bottom:3px solid ${tone([1, 2, 4][lane])}"><b>${name}</b></div>`);
		return titled(
			"A booking, from the request to the renewal",
			"",
			`<div class="row" style="gap:${gap}px;margin-bottom:14px">${heads.join("")}</div><div style="position:relative;height:${top + high}px">${cards.join("")}</div>`,
		);
	},

	/** What one sponsor got on each day of a week, beside what they bought. */
	week() {
		const sold = Number.parseFloat(result.sold);
		const each = number(result.asked) / result.days.length;
		const [width, height, most, left] = [658, 250, 30, 46];
		const y = (part) => height - (part / most) * height;
		const step = (width - left) / result.days.length;
		const bars = result.days.map(({ day, served }, at) => {
			const part = (served / each) * 100;
			const x = left + at * step + step / 2;
			return `<path d="M${x - 29} ${height}V${y(part) + 4}q0-4 4-4h50q4 0 4 4V${height}z" fill="${tone(1)}"/>
				<text class="strong" x="${x}" y="${y(part) + 40}" text-anchor="middle" style="fill:#111;font-size:17px">${part.toFixed(1)}%</text><text x="${x}" y="${height + 26}" text-anchor="middle">${day}</text>`;
		});
		const lines = [0, 10, 20].map(
			(part) => `<path d="M${left} ${y(part)}H${width}" stroke="var(--line)"/><text x="${left - 10}" y="${y(part) + 6}" text-anchor="end">${part}%</text>`,
		);
		return titled(
			`Sold ${result.sold} of the views. Got ${result.got}.`,
			`Acme Tools’ part of ${each.toLocaleString("en")} readers on each day`,
			`<svg width="${width}" height="${height + 34}">${lines.join("")}${bars.join("")}
				<path d="M${left} ${y(sold)}H${width}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5"/></svg>
			<div class="legend" style="margin-top:14px"><span><svg width="26" height="10" style="display:inline-block"><path d="M0 6H26" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 5"/></svg>&ensp;What was sold: ${result.sold}</span></div>`,
			"A made-up week, decided and checked by the server’s own rules. Every view is drawn, so no day is exact.",
		);
	},

	/** Cloudflare's bill by the ads of a month. */
	cost() {
		const [requests, written] = [number(row("Requests")[1]), number(row("Database rows written")[1])];
		const { has } = PLANS.paid;
		const price = (what) => number(new RegExp(`another million ${what} cost (\\$\\d[\\d.]*)`).exec(costs)[1]);
		const [perRequest, perRow] = [price("requests"), price("rows written")];
		const bill = (ads) => 5 + Math.max(0, ads * requests - has.requests / 1e6) * perRequest + Math.max(0, ads * written - has.written / 1e6) * perRow;
		const [width, height, left, ads, most] = [658, 270, 46, 20, 40];
		const x = (million) => left + (million / ads) * (width - left - 40);
		const y = (dollars) => height - (dollars / most) * height;
		const turns = [0, has.requests / 1e6 / requests, has.written / 1e6 / written, ads];
		const grid = [0, 10, 20, 30, 40].map(
			(one) => `<path d="M${left} ${y(one)}H${width}" stroke="var(--line)"/><text x="${left - 10}" y="${y(one) + 6}" text-anchor="end">$${one}</text>`,
		);
		const months = [0, 5, 10, 15, 20].map((one) => `<text x="${x(one)}" y="${height + 28}" text-anchor="middle">${one === 0 ? 0 : `${one}M`}</text>`);
		const marks = [
			[turns[1], `$5, up to ${turns[1].toFixed(1)}M ads`, -4, 28, "start"],
			[turns[2], `$${bill(turns[2]).toFixed(0)} at ${turns[2].toFixed(0)}M`, -14, -14, "end"],
			[ads, `$${bill(ads).toFixed(0)} at ${ads}M`, -16, -2, "end"],
		].map(
			([at, says, across, up, anchor]) =>
				`<circle cx="${x(at)}" cy="${y(bill(at))}" r="6" fill="${tone(2)}" stroke="var(--paper)" stroke-width="2"/><text class="strong" x="${x(at) + across}" y="${y(bill(at)) + up}" text-anchor="${anchor}">${says}</text>`,
		);
		return titled(
			"What Cloudflare bills for a month",
			"On its $5 plan, by the text ads that were shown and seen",
			`<svg width="${width}" height="${height + 36}">${grid.join("")}${months.join("")}
				<path d="M${turns.map((one) => `${x(one)} ${y(bill(one))}`).join("L")}" fill="none" stroke="${tone(2)}" stroke-width="3" stroke-linejoin="round"/>${marks.join("")}</svg>`,
			`Worked out from ${requests} requests and ${written} rows written an ad, at Cloudflare’s prices of December 2026. Computing time and storage aren’t in it.`,
		);
	},

	/** How long readers wait for an ad, by how many come at once. */
	speed() {
		const wait = (words) => number(words) * (words.includes("second") ? 1000 : 1);
		const STEPS = [25, 50, 100].map((readers) => {
			const [, half, most] = row(`${readers} |`);
			return { readers, waits: [half, most] };
		});
		const [width, left, most] = [658, 0, 1300];
		const scale = (ms) => (ms / most) * (width - 110);
		let top = 0;
		const groups = STEPS.map(({ readers, waits }) => {
			const said = `<text class="strong" x="${left}" y="${top + 16}">${readers} new readers a second</text>`;
			const bars = waits.map((words, at) => {
				const [from, long] = [top + 28 + at * 26, Math.max(4, scale(wait(words)))];
				return `<path d="M0 ${from}h${long - 4}q4 0 4 4v16q0 4-4 4H0z" fill="${tone([2, 5][at])}"/><text x="${long + 10}" y="${from + 18}">${words}</text>`;
			});
			top += 108;
			return said + bars.join("");
		});
		return titled(
			"How long a reader waits for the ad",
			"Measured with pnpm load, on one ordinary computer",
			`<div class="legend" style="margin-bottom:20px"><span><i class="swatch" style="background:${tone(2)}"></i> Half got it within</span><span><i class="swatch" style="background:${tone(5)}"></i> 95% got it within</span></div>
			<svg width="${width}" height="${top - 24}">${groups.join("")}</svg>`,
			"All of them were counted. A server on Cloudflare hasn’t been measured this way.",
		);
	},

	/** The rules of engine.ts, in their order. */
	choosing() {
		const RULES = [
			["Does it run today?", "Its days, its goal, and nothing missing in it"],
			["Is it for this visit?", "The page, topic, device, place, language, hour and size"],
			["Can it be beside the others?", "Not with a competitor, or with a sponsor who has the whole page"],
			["Did the reader let its companies in?", "Only for an ad with another company’s code"],
			["Is today’s part of its goal still open?", "So that a goal lasts for all of its days"],
			["Did the reader hide this sponsor?", "Where your website lets them"],
		];
		const [split] = DAY.splits;
		const parts = ORDER.map((id) => ({ id, name: DAY.names[id - 1], part: Number.parseFloat(split[id - 1].part) })).filter(({ part }) => part > 0);
		const rules = RULES.map(
			([asks, says], at) =>
				`<div style="display:grid;grid-template-columns:44px 1fr;padding:11px 0;border-top:${at ? 1 : 0}px solid var(--line)"><b style="color:var(--soft)">${at + 1}</b><div><b>${asks}</b><small>${says}</small></div></div>`,
		);
		const bar = parts.map(
			({ id, name, part }) =>
				`<div style="flex:${part}"><i style="display:block;height:34px;border-radius:4px;background:${tone(id)}"></i><b style="display:block;margin-top:8px">${part}%</b><small>${name}</small></div>`,
		);
		return titled(
			"How one ad is chosen",
			"Every ad that is booked in the place is asked the same, each time",
			`${rules.join("")}
			<div class="box" style="margin-top:12px;padding:18px"><b>Then one draw, among those that are left</b><small>Who bought a share has that chance. Who takes what is left shares the rest.</small>
			<div style="display:flex;gap:3px;margin-top:16px">${bar.join("")}</div></div>`,
			"One moment of a made-up day. Nobody had bought the rest just then, so the website’s own ad could have it.",
		);
	},

	/** What a page sends, what it gets, and what is still there afterwards. */
	kept() {
		const ROWS = [
			["The script", "Which website it is", "Nothing"],
			["The question", "The place, the room there is, and which of your listed pages and topics fit", "One more in the day’s total"],
			["The count", "A random code, and “served”, “seen” or “click”", "One more in the day’s total. The code for about two days"],
		];
		const said = ROWS.map(
			([name, sends, keeps], at) =>
				`<tr><td style="width:27%;padding-right:14px"><b>${at + 1}. ${name}</b></td><td style="padding-right:18px">${sends}</td><td style="width:31%;text-align:start">${keeps}</td></tr>`,
		);
		const NEVER = ["A cookie", "The page’s address", "The reader’s IP address", "A profile"];
		return titled(
			"What one ad tells the server",
			"Three requests, for an ad that a reader sees",
			`<table><tr><th>Request</th><th>What the page sends</th><th style="text-align:start">What is kept</th></tr>${said.join("")}</table>
			<div class="box" style="margin-top:18px"><b>Never kept</b><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;margin-top:8px">${NEVER.map((one) => `<span style="font-size:18px"><b style="color:${tone(1)}">✕</b>&ensp;${one}</span>`).join("")}</div></div>`,
			"The place a reader is in and their kind of device help to choose, and are forgotten with the answer.",
		);
	},

	/** A release on its way to a server that installs updates by itself. */
	update() {
		const DAYS = [
			["Day 0", "A version is released", "The checks have passed. A bad one can still be withdrawn."],
			["Day 3", "Your copy proposes it", "As a pull request, merged with your own changes. Your checks run."],
			["Day 4", "It is merged and deployed", "Only if the checks passed. You get an email."],
			["Any day", "You go back", "To an earlier version, from the same screen."],
		];
		const said = DAYS.map(
			([day, name, says], at) => `<div style="display:grid;grid-template-columns:92px 34px 1fr;min-height:92px"><b>${day}</b>
				<div style="position:relative"><i style="position:absolute;top:5px;width:16px;height:16px;border-radius:50%;background:${at < 3 ? tone(4) : "var(--paper)"};border:3px solid ${at < 3 ? tone(4) : "var(--soft)"}"></i>
				${at < 3 ? `<i style="position:absolute;top:26px;bottom:0;left:7px;border-left:2px ${at < 2 ? "solid" : "dashed"} var(--line)"></i>` : ""}</div><div style="padding-bottom:18px"><b>${name}</b><small>${says}</small></div></div>`,
		);
		return titled(
			"How an update installs by itself",
			"Off until you turn it on. Without it, you press the button.",
			`${said.join("")}<div class="box"><b>It waits for you when</b><small>you and the new version changed the same lines, something has to be done by hand, or a check failed.</small></div>`,
		);
	},

	/** Whose hands the money goes through. */
	money() {
		return titled(
			"Where the money goes",
			"",
			`<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 40px">
				<div>${box("Your sponsor", "presses Pay on their private page")}<div style="padding:6px 16px">${arrow("The whole amount")}</div>
				${box("Stripe’s own page", "takes the card or the bank payment")}<div style="padding:6px 16px">${arrow("Less Stripe’s fee")}</div>
				${box("Your Stripe account", "pays out to your bank, as you set it up", "main")}</div>
				<div style="display:flex;flex-direction:column;justify-content:center;gap:16px;padding-left:28px;border-left:2px dashed var(--line)">
					<div><b>Your server</b><small>is beside it, never in between.</small></div>
					<div><b>It does</b><small>open Stripe’s page, ask whether the money arrived, and mark the order as paid.</small></div>
					<div><b>It never</b><small>sees a card number, takes a part or sends money anywhere.</small></div>
				</div></div>`,
		);
	},

	/** The part nobody bought, and the steps that fill it. */
	filling() {
		const SOLD = [
			[2, "Rye & Sons", 40],
			[1, "Acme Tools", 25],
		];
		const rest = 100 - SOLD.reduce((sum, [, , part]) => sum + part, 0);
		const STEPS = [
			["House ads", "Your own, such as “Advertise here”"],
			["A thank-you to sponsors", "One line with their names"],
			["Nothing", "The slot closes, and the page moves up"],
		];
		const bar = [...SOLD, [5, "Nobody bought", rest]].map(
			([id, name, part]) =>
				`<div style="flex:${part}"><i style="display:block;height:40px;border-radius:4px;background:${tone(id)}"></i><b style="display:block;margin-top:8px">${part}%</b><small>${name}</small></div>`,
		);
		const steps = STEPS.map(
			([name, says], at) =>
				`<div style="display:grid;grid-template-columns:120px 1fr;padding:11px 0;border-top:${at ? 1 : 0}px solid var(--line)"><span style="color:var(--soft)">${["First", "If none fits", "At the end"][at]}</span><div><b>${name}</b><small>${says}</small></div></div>`,
		);
		return titled(
			"What fills what nobody bought",
			"Sponsors get their part first, always",
			`<div style="display:flex;gap:3px">${bar.join("")}</div><div style="display:flex;justify-content:flex-end;padding:4px 90px 4px 0">${arrow("")}</div>
			<div class="box" style="padding:8px 18px">${steps.join("")}</div>`,
			"One order of steps, as an example. An affiliate’s ad and another company’s tag can be steps too, and each place has its own.",
		);
	},

	/** The records, and which one names which. */
	records() {
		const [wide, high, across, down] = [112, 64, 136.5, 104];
		const BOXES = {
			prospect: [0, 0, "Prospect"],
			proposal: [1, 0, "Proposal"],
			request: [2, 0, "Request"],
			package: [3, 0, "Package"],
			code: [4, 0, "Discount code"],
			sponsor: [0, 1, "Sponsor"],
			order: [2, 1, "Order"],
			money: [3, 1, "Payments, credit"],
			paper: [4, 1, "Invoices"],
			creative: [1, 2, "Creative"],
			flight: [2, 2, "Flight"],
			placement: [3, 2, "Placement"],
			site: [4, 2, "Site"],
			files: [1, 3, "Reports, files"],
			counts: [2, 3, "Counts of a day"],
			audit: [3, 3, "Sold and got"],
			results: [4, 3, "Sponsor’s results"],
		};
		const LINES =
			"prospect proposal,proposal request,package request,code package,prospect sponsor,request order,sponsor order,order money,money paper,order flight,creative flight,flight placement,placement site,flight counts,counts files,counts audit,audit results".split(
				",",
			);
		const [x, y] = [(column) => column * across, (line) => line * down];
		const lines = LINES.map((line) => {
			const [[fromX, fromY], [toX, toY]] = line.split(" ").map((name) => BOXES[name]);
			if (fromX === toX) return `<path d="M${x(fromX) + wide / 2} ${y(fromY) + high}V${y(toY) - 3}"/>`;
			const isRight = toX > fromX;
			return `<path d="M${x(fromX) + (isRight ? wide : 0)} ${y(fromY) + high / 2}H${x(toX) + (isRight ? -3 : wide + 3)}"/>`;
		});
		// A creative belongs to its sponsor, a row further up and a column to the left.
		lines.push(`<path d="M${wide / 2} ${y(1) + high}V${y(2) + high / 2}H${x(1) - 3}"/>`);
		const MAIN = ["order", "flight", "counts"];
		const boxes = Object.entries(BOXES).map(
			([key, [column, line, name]]) =>
				`<div class="box ${MAIN.includes(key) ? "main" : ""}" style="position:absolute;display:grid;place-items:center;text-align:center;padding:4px;left:${x(column)}px;top:${y(line)}px;width:${wide}px;height:${high}px;font-size:16.5px;line-height:1.15;font-weight:600">${name}</div>`,
		);
		return titled(
			"How the records hang together",
			"",
			`<div style="position:relative;height:${y(3) + high}px"><svg width="658" height="${y(3) + high}" style="position:absolute" fill="none" stroke="var(--soft)" stroke-width="2">
				<defs><marker id="head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1l7 4-7 4" fill="none" stroke="var(--soft)" stroke-width="2"/></marker></defs>
				<g marker-end="url(#head)">${lines.join("").replaceAll("<path", '<path marker-end="url(#head)"')}</g></svg>${boxes.join("")}</div>`,
			"An order can have posts and episodes too, each with a tracked link.",
		);
	},
};

const only = process.argv[2];
mkdirSync(FOLDER, { recursive: true });
const browser = await chromium.launch();

/** Draws a page in both colors and keeps each as a picture. */
async function draw(name, html) {
	for (const [light, { tones, ...colors }] of Object.entries(COLORS)) {
		const page = await browser.newPage({ viewport: { width: WIDE, height: 400 }, deviceScaleFactor: 2 });
		const values = [...Object.entries(colors), ...tones.map((color, at) => [`tone-${at + 1}`, color])].map(([key, value]) => `--${key}: ${value};`);
		await page.setContent(
			`<!doctype html><style>@font-face { font-family: Grotesk; src: url(data:font/woff2;base64,${FONT}); font-weight: 400 900; } :root { ${values.join(" ")} } ${STYLE}</style><main>${html(light)}</main>`,
		);
		await page.evaluate(() => document.fonts.ready);
		const wider = await page.evaluate(() =>
			[...document.querySelectorAll("main *")]
				.filter((one) => one.getBoundingClientRect().right > document.body.clientWidth - 20)
				.map((one) => one.textContent.slice(0, 40)),
		);
		assert.deepEqual(wider, [], `${name} is wider than its picture.`);
		const path = join(FOLDER, `${name}${light === "dark" ? "-dark" : ""}.png`);
		await sharp(await page.locator("main").screenshot({ omitBackground: true }))
			.png({ palette: true, quality: 95, effort: 10 })
			.toFile(path);
		console.log(path);
		await page.close();
	}
}

for (const [name, make] of Object.entries(GRAPHICS)) if (!only || only === name) await draw(name, make);
if (!only || only === "kinds") await kinds();
await browser.close();

/** Every kind of ad as the website's own script draws it, from the gallery of the built playground. */
async function kinds() {
	const BUILT = join(ROOT, "dist-playground");
	const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
	const server = createServer(({ url }, answer) => {
		try {
			const path = normalize(new URL(url, "http://localhost").pathname);
			const file = readFileSync(join(BUILT, path));
			answer.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" }).end(file);
		} catch {
			answer.writeHead(404).end();
		}
	});
	await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
	const taken = {};
	for (const light of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 390, height: 1000 }, deviceScaleFactor: 2 });
		await page.goto(`http://127.0.0.1:${server.address().port}/gallery.html`);
		await page.locator(`[name=light][value=${light}]`).check();
		await page.waitForTimeout(1500);
		taken[light] = [];
		for (const article of await page.locator("#all article").all()) {
			const ad = article.frameLocator("iframe").locator("flight-message");
			await ad.scrollIntoViewIfNeeded();
			await page.waitForTimeout(400);
			const picture = (await ad.screenshot()).toString("base64");
			taken[light].push([await article.locator("h3").innerText(), picture]);
		}
		await page.close();
	}
	server.close();
	await draw("kinds", (light) =>
		titled(
			"Every kind of ad, on one website",
			"",
			`<div style="columns:2;column-gap:20px">${taken[light].map(([name, picture]) => `<figure style="break-inside:avoid;margin:0 0 22px"><figcaption style="margin-bottom:8px;font-weight:700">${name}</figcaption><img src="data:image/png;base64,${picture}" style="display:block;width:100%"></figure>`).join("")}</div>`,
			"Drawn by the script that websites load. The ads are made up.",
		),
	);
}
