/**
 * How often a screen waits for the database, one time after another. What
 * doesn't depend on each other is asked at once (at-once.ts), or a screen gets
 * slower with each thing it says.
 */

import "./platform.ts";

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { atOnce } from "../src/flight/at-once.ts";
import { linksOf } from "../src/flight/links.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { d1, NOW, setUp, storage } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const { handleFlight } = await import("../src/flight/router.ts");

/** How many waits each may have. To raise one is a choice: a new part of a screen goes beside the others, in its atOnce(). */
const MOST: Record<string, number> = {
	overview: 7,
	reports: 11,
	finances: 11,
	"an order": 10,
	"a flight": 11,
	"an ad": 8,
	"a sponsor": 5,
	"an order’s page": 8,
};

/** A database whose answers come together, once nobody asks anything more, and how often that was. */
function turns(real: D1Database) {
	const so = { turns: 0 };
	let waiting: (() => void)[] = [];
	const turn = () =>
		new Promise<void>((done) => {
			if (waiting.length === 0)
				setTimeout(() => {
					so.turns++;
					const all = waiting;
					waiting = [];
					for (const one of all) one();
				}, 10);
			waiting.push(done);
		});
	const later = async <T>(ask: () => T): Promise<Awaited<T>> => {
		await turn();
		return await ask();
	};
	const slow = (statement: D1PreparedStatement): D1PreparedStatement =>
		new Proxy(statement, {
			get(its, name) {
				const value = Reflect.get(its, name);
				if (name === "bind") return (...values: unknown[]) => slow(its.bind(...values));
				return ["all", "run", "first"].includes(String(name)) ? () => later(value as () => unknown) : value;
			},
		});
	const db = { prepare: (text: string) => slow(real.prepare(text)), batch: (all: D1PreparedStatement[]) => later(() => real.batch(all)) };
	return { so, db: db as unknown as D1Database };
}

test("a screen doesn't wait for one answer before it asks the next question", async () => {
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const world = await setUp();
	const { so, db } = turns(d1(world.sqlite));
	const links = await linksOf(world.db, world.order);
	const { library, bucket } = await storage();
	Object.assign(env, { FLIGHT_DB: db, DB: library, MEDIA: bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ blocks: { type: string }[] }> };
	const visit = (view: string, id?: number) => () =>
		route.handler({
			input: { type: "block_action", action_id: `go:${view}`, value: { view, id } },
			user: { id: "ada", email: "ada@example.com", role: ADMINISTRATOR },
			request: new Request("https://ads.example/"),
		});
	const open = { limit: async () => ({ success: true }) };
	const its = { FLIGHT_DB: db, FLIGHT_LIMIT: open, FLIGHT_CROWD: open, SETUP_LIMIT: open, MEDIA: bucket } as unknown as FlightEnv;
	const all: Record<string, () => Promise<unknown>> = {
		overview: visit("overview"),
		reports: visit("reports"),
		finances: visit("finances"),
		"an order": visit("orders", world.order),
		"a flight": visit("flights", world.flight),
		"an ad": visit("creatives", world.creative),
		"a sponsor": visit("sponsors", world.sponsor),
		"an order’s page": async () => assert.equal((await handleFlight(new Request(`https://ads.example/order/${links.order}`), its))?.status, 200),
	};
	const made: Record<string, number> = {};
	for (const [name, go] of Object.entries(all)) {
		await go();
		so.turns = 0;
		await go();
		made[name] = so.turns;
	}
	for (const [name, many] of Object.entries(made)) assert.ok(many <= MOST[name], `${name} waits ${many} times: ${JSON.stringify(made)}`);
});

test("parts asked at once keep their names, and one that fails is heard", async () => {
	assert.deepEqual(await atOnce({ one: Promise.resolve(1), two: "two", none: undefined }), { one: 1, two: "two", none: undefined });
	await assert.rejects(atOnce({ one: Promise.reject(new Error("no")), two: 2 }), /no/);
});
