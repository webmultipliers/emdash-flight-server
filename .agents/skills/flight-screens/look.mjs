#!/usr/bin/env node
/**
 * Takes a picture of admin screens, whole, on a computer in light and on a phone in the dark,
 * and says where one scrolls sideways. Against a running `pnpm dev`.
 *
 *   node .agents/skills/flight-screens/look.mjs [pages] [folder]
 *   node .agents/skills/flight-screens/look.mjs "orders,orders?id=1,availability" /tmp/look
 *
 * It needs Playwright, which is not one of this repository's packages.
 */

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const SERVER = process.env.SERVER ?? "http://localhost:4321";
const pages = (process.argv[2] ?? "overview,requests,deals,prospects,packages,codes,orders,flights,creatives,availability,reports").split(",");
const folder = process.argv[3] ?? "/tmp/flight-look";
/** Twice as sharp for a picture a person will see: SHARP=2. */
const sharp = Number(process.env.SHARP ?? 1);
const SIZES = [
	{ name: "computer", width: 1280, height: 900, dark: false },
	{ name: "phone", width: 390, height: 844, dark: true },
];

mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
let wide = 0;
for (const { name, width, height, dark } of SIZES) {
	const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? "dark" : "light", deviceScaleFactor: sharp });
	const page = await context.newPage();
	if (dark) await page.addInitScript(() => localStorage.setItem("emdash-theme", "dark"));
	// Development has a way in without a passkey.
	await context.request.post(`${SERVER}/_emdash/api/setup/dev-bypass?content=0`);
	for (const one of pages) {
		try {
			await page.goto(`${SERVER}/_emdash/admin/plugins/flight/${one}`);
			await page.locator(".flight-screen").first().waitFor({ timeout: 60_000 });
			await page.waitForTimeout(1500);
			const hello = page.getByRole("button", { name: "Get Started" });
			if (await hello.isVisible()) await hello.click();
			const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
			// The admin scrolls inside its frame, so the window grows until the whole screen shows.
			const more = await page.evaluate(() => {
				let most = 0;
				for (let part = document.querySelector(".flight-page"); part; part = part.parentElement)
					if (part.scrollHeight > part.clientHeight + 4) most = Math.max(most, part.scrollHeight - part.clientHeight);
				return most;
			});
			await page.setViewportSize({ width, height: Math.min(height + more + 20, 12_000) });
			await page.waitForTimeout(500);
			const file = `${folder}/${name}-${one.replace(/[?=&]/g, "_")}.png`;
			await page.screenshot({ path: file, fullPage: true });
			console.log(over > 0 ? `SCROLLS SIDEWAYS by ${over}px` : "ok", file);
			if (over > 0) wide++;
			await page.setViewportSize({ width, height });
		} catch (problem) {
			console.log("FAILED", name, one, String(problem).slice(0, 160));
			wide++;
		}
	}
	await context.close();
}
await browser.close();
process.exitCode = wide > 0 ? 1 : 0;
