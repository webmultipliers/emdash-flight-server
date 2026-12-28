/**
 * How often the public addresses ask the database, at their worst: every
 * question a stranger can send has an end, however it is made. None needs 50:
 * the ads wait for the same database.
 */

import "./platform.ts";

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { MOST_HIDDEN, MOST_PLACEMENTS } from "../src/flight/decide.ts";
import { openPick } from "../src/flight/pick.ts";
import { previewToken } from "../src/flight/preview.ts";
import { linksOf } from "../src/flight/links.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { add, d1, NOW, r2, setUp, emailOf } from "./helpers.ts";

const { handleFlight } = await import("../src/flight/router.ts");

const PAGE = "https://shop.example";
/** The most statements each may need. To raise one is a choice: say in the pull request what it is for. */
const MOST: Record<string, number> = {
	"/v1/decide": 7,
	"/v1/decide, with an ad in every place": 7,
	"/v1/decide, with made-up tokens": 8,
	"/v1/count": 7,
	"/v1/count, made up": 3,
	"/v1/answer": 8,
	"/v1/reached": 3,
	"/v1/report": 6,
	"/v1/preview": 4,
	"/v1/pick": 4,
	"/shop/flight.js": 5,
	"/nobody/flight.js": 5,
	"/shop/sponsor": 8,
	"/shop/sponsors": 4,
	"/order/key": 40,
	"/results/key": 20,
	"/order/nobody": 2,
	"/invoice/nobody": 2,
	"/proposal/nobody": 2,
	"/account": 2,
	"/go/nothing": 2,
	"/v1/e/shop/news/img?e=one&r=two": 6,
	"/v1/e/shop/news/go?e=one&r=two": 6,
	"/api/v1/list": 2,
	"/data/nobody/orders.csv": 2,
};
/** A token that looks like one and was signed by nobody. */
const madeUp = (at: number) => `1.1.1.1.${NOW}.${String(at).padStart(32, "0")}.${"b".repeat(64)}`;
const fill = <T>(many: number, one: (at: number) => T): T[] => Array.from({ length: many }, (_, at) => one(at));

test("no public address asks the database more than it says here, however full the question is", async () => {
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const world = await setUp();
	await add(world.db, "sites", { selling: true, listing: true, why: true, timing: true }, world.site);
	for (let at = 1; at < MOST_PLACEMENTS; at++) {
		const placement = await add(world.db, "placements", { site_id: String(world.site), name: `Place ${at}`, key: `place-${at}`, selector: "" });
		await add(world.db, "flights", { ...world.flightValues, placement_id: String(placement) });
	}
	await add(world.db, "placements", { site_id: String(await emailOf(world.db, world.site)), name: "Newsletter", key: "news", sizes: ["600x100"] });
	const links = await linksOf(world.db, world.order);

	const house = await add(world.db, "orders", { ...world.orderValues, kind: "house", amount: "" });
	const own = await add(world.db, "flights", { ...world.flightValues, order_id: String(house), tier: "house" });
	const previewed = await previewToken(world.db, world.creative, NOW + 86400);
	world.sqlite.prepare("UPDATE creatives SET preview_ends = ?").run(NOW + 86400);
	const picked = await openPick(world.db, world.placement, NOW);

	let asked = 0;
	const db = d1(world.sqlite, () => void asked++);
	const open = { limit: async () => ({ success: true }) };
	const env = { FLIGHT_DB: db, FLIGHT_LIMIT: open, FLIGHT_CROWD: open, SETUP_LIMIT: open, MEDIA: r2().bucket } as unknown as FlightEnv;
	/** How many statements an address needs, once the Worker has started. */
	const ask = async (path: string, body?: unknown): Promise<[number, Response]> => {
		asked = 0;
		const sent = body === undefined ? undefined : { method: "POST", headers: { Origin: PAGE }, body: JSON.stringify(body) };
		const answer = (await handleFlight(new Request(`https://ads.example${path}`, sent), env)) as Response;
		return [asked, answer];
	};
	const places = ["top", ...fill(MOST_PLACEMENTS - 1, (at) => `place-${at + 1}`)];
	const full = (token?: (at: number) => string) => ({
		v: 1,
		site: "shop",
		placements: places.map((id, at) => ({ id, token: token?.(at) })),
		shown: token ? fill(MOST_PLACEMENTS, (at) => token(at + 100)) : [],
		hidden: fill(MOST_HIDDEN, (at) => String(at).padStart(16, "0")),
		keys: fill(20, (at) => `topic:t${at}`),
	});
	await ask("/v1/decide", full());

	const [decided, answer] = await ask("/v1/decide", full());
	const { placements } = (await answer.json()) as { placements: { token?: string }[] };
	assert.equal(placements.filter((one) => one?.token).length, MOST_PLACEMENTS, "every place got an ad");
	const real = placements.map((one) => String(one.token));
	mock.timers.setTime((NOW + 5) * 1000);

	const made: Record<string, number> = {
		"/v1/decide": decided,
		"/v1/decide, with an ad in every place": (
			await ask(
				"/v1/decide",
				full((at) => real[at % real.length]),
			)
		)[0],
		"/v1/decide, with made-up tokens": (await ask("/v1/decide", full(madeUp)))[0],
		"/v1/count": (await ask("/v1/count", { v: 1, token: real[0], events: ["served", "seen", "click"] }))[0],
		"/v1/count, made up": (await ask("/v1/count", { v: 1, token: madeUp(1), events: ["served", "seen", "click"] }))[0],
		"/v1/answer": (await ask("/v1/answer", { v: 1, token: real[1], events: ["seen"], act: "answer:1" }))[0],
		"/v1/reached": (await ask("/v1/reached", { v: 1, site: "shop", from: `${own}-${world.creative}`, goal: "signup" }))[0],
		"/v1/report": (await ask("/v1/report", { v: 1, token: real[2], reason: "broken" }))[0],
		"/v1/preview": (await ask("/v1/preview", { v: 1, site: "shop", token: previewed }))[0],
		"/v1/pick": (await ask("/v1/pick", { v: 1, site: "shop", token: picked, selector: "main > p", position: "afterend", page: "/" }))[0],
	};
	for (const path of [
		"/shop/flight.js",
		"/nobody/flight.js",
		"/shop/sponsor",
		"/shop/sponsors",
		`/order/${links.order}`,
		`/results/${links.results}`,
		`/order/${"0".repeat(32)}`,
		`/invoice/${"0".repeat(32)}`,
		`/proposal/${"0".repeat(32)}`,
		"/account",
		"/go/nothing",
		"/v1/e/shop/news/img?e=one&r=two",
		"/v1/e/shop/news/go?e=one&r=two",
		"/api/v1/list",
		`/data/${"0".repeat(32)}/orders.csv`,
	])
		made[path.replace(/[0-9a-f]{32}/, (key) => (key === "0".repeat(32) ? "nobody" : "key"))] = (await ask(path))[0];
	mock.timers.reset();
	assert.deepEqual(Object.keys(made).sort(), Object.keys(MOST).sort());
	assert.deepEqual(
		Object.entries(made).filter(([path, times]) => times > MOST[path]),
		[],
		"it asks more often than it may",
	);
});
