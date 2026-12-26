/** What the server couldn't answer: counted by the hour, also when the database is what fails, and told once. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { failed, failing, hasFailed, isMany, sayFailed, tellFailed, watched, writeFailed } from "../src/flight/failed.ts";
import { purge } from "../src/flight/count.ts";
import { unanswered } from "../src/flight/screens/overview.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { NOW, setUp } from "./helpers.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");

const HOUR = 3600;
const START = Math.floor(NOW / HOUR) * HOUR;
mock.method(console, "error", () => {});

async function server() {
	const { db, sqlite } = await setUp();
	const rows = () => (sqlite.prepare("SELECT hour, ads, pages, told FROM failures ORDER BY hour").all() as object[]).map((one) => ({ ...one }));
	const alerts = () => sqlite.prepare("SELECT subject, text FROM alerts ORDER BY id").all() as { subject: string; text: string }[];
	const fail = async (at: number, ads: number, pages = 0) => {
		for (let one = 0; one < ads; one++) failed(new Error("no"), "ads", "", at);
		for (let one = 0; one < pages; one++) failed(new Error("no"), "pages", "", at);
		await writeFailed(db, at);
	};
	return { db, sqlite, rows, alerts, fail };
}

test("failures wait in memory while the database is what fails, and are one row an hour", async () => {
	const { db, rows, fail } = await server();
	const down = {
		prepare: () => {
			throw new Error("D1_ERROR: overloaded");
		},
	} as unknown as D1Database;
	for (let one = 0; one < 3; one++) failed(new Error("no"), "ads", "", START);
	await writeFailed(down, START);
	assert.ok(hasFailed());
	await writeFailed(db, START + 30);
	assert.deepEqual(rows(), [], "it is tried once a minute at most");
	await fail(START + 60, 1, 2);
	assert.ok(!hasFailed());
	await fail(START + 120, 5);
	await fail(START + HOUR, 1);
	assert.deepEqual(rows(), [
		{ hour: START / HOUR, ads: 9, pages: 2, told: 0 },
		{ hour: START / HOUR + 1, ads: 1, pages: 0, told: 0 },
	]);
	await purge(db, START + 40 * 86400);
	assert.deepEqual(rows(), []);
});

test("a few of very many ads are no reason for an email", () => {
	assert.ok(!isMany({ ads: 19, pages: 0, admin: 0 }, 0));
	assert.ok(isMany({ ads: 20, pages: 0, admin: 0 }, 0));
	assert.ok(!isMany({ ads: 200, pages: 0, admin: 0 }, 100_000));
	assert.ok(isMany({ ads: 2000, pages: 0, admin: 0 }, 100_000), "2% of them are");
	assert.ok(isMany({ ads: 0, pages: 20, admin: 0 }, 100_000), "pages aren't compared with ads");
	assert.ok(isMany({ ads: 0, pages: 0, admin: 20 }, 100_000), "nor are the admin and AI apps");
});

test("many failures are on the Overview and told once, and once more when they are over", async () => {
	const { db, alerts, fail } = await server();
	const shown = async (now: number, many: boolean) => JSON.stringify(unanswered(await failing(db, now), many));
	assert.equal(await shown(START, false), "[]");

	await fail(START, 3);
	await tellFailed(db, START + 1200);
	assert.equal(alerts().length, 0);
	assert.match(await shown(START + 1200, false), /At least 3 answers to your websites failed in the last 24 hours\. So few/);
	assert.equal(await shown(START + 1200, true), "[]");

	await fail(START + HOUR, 40, 1);
	for (const hour of [1, 2]) await tellFailed(db, START + hour * HOUR + 1200);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0].text, /At least 40 answers to your websites and 1 answer on a page .* failed since 20\d\d-/);
	assert.match(await shown(START + 2 * HOUR, true), /couldn’t answer many times.*43 answers/);

	// It goes on, and ends once two hours had few.
	await fail(START + 3 * HOUR, 30);
	await tellFailed(db, START + 4 * HOUR + 1200);
	assert.equal(alerts().length, 1);
	for (const hour of [5, 6, 7]) await tellFailed(db, START + hour * HOUR + 1200);
	assert.equal(alerts().length, 2);
	assert.match(alerts()[1].subject, /^Over/);
	assert.match(alerts()[1].text, /At least 70 answers/);

	await fail(START + 30 * HOUR, 25);
	await tellFailed(db, START + 30 * HOUR + 1200);
	assert.equal(alerts().length, 3, "another time is told again");
});

test("every public address that can't answer is counted, and one that answers asks nothing for it", async () => {
	const { db, rows } = await server();
	let [isDown, asked] = [false, 0];
	const real = new Proxy(db, {
		get(target, name) {
			const its = Reflect.get(target, name) as (...all: unknown[]) => unknown;
			return (...all: unknown[]) => {
				if (isDown) throw new Error("D1_ERROR: down");
				if (String(all[0]).includes("failures")) asked++;
				return its.apply(target, all);
			};
		},
	});
	const limit = { limit: async () => ({ success: true }) };
	const env = { FLIGHT_DB: real, FLIGHT_LIMIT: limit, FLIGHT_CROWD: limit, SETUP_LIMIT: limit, MEDIA: { get: async () => null } } as unknown as FlightEnv;
	const ask = (path: string, body?: string) =>
		handleFlight(new Request(`https://ads.example${path}`, body === undefined ? {} : { method: "POST", body }), env) as Promise<Response>;
	assert.equal((await ask("/shop/flight.js")).status, 200);
	await ask("/v1/count", "{}");
	assert.equal(asked, 0);

	isDown = true;
	const key = "a".repeat(32);
	const pages = [`/order/${key}`, `/results/${key}`, `/stop/${key}`, `/shown/${key}`, `/notice/${key}`, `/invoice/${key}`, `/proposal/${key}`];
	const others = ["/shop/sponsor", "/shop/sponsors", "/go/abc", `/data/${key}/orders.csv`, "/account"];
	for (const path of [...pages, ...others]) assert.equal((await ask(path)).status, 503, path);
	const ads = ["/nobody/flight.js"];
	for (const path of ads) assert.equal((await ask(path)).status, 503, path);
	assert.deepEqual(await (await ask("/v1/decide", JSON.stringify({ v: 1, site: "shop", placements: [{ id: "top" }] }))).json(), { ok: false });
	const message = JSON.stringify({ v: 1, token: `1.1.1.1.${NOW}.${key}.${key}${key}`, events: ["seen"] });
	assert.deepEqual(await (await ask("/v1/count", message)).json(), { ok: true });

	isDown = false;
	await writeFailed(db, Math.floor(Date.now() / 1000) + 3600);
	const all = rows() as { ads: number; pages: number }[];
	assert.deepEqual([all.reduce((so, one) => so + one.ads, 0), all.reduce((so, one) => so + one.pages, 0)], [ads.length + 2, pages.length + others.length]);
});

test("what fails in the admin or for an AI app is counted too, and passed on as it was", async () => {
	const { db, sqlite } = await server();
	const all = () => ({ ...(sqlite.prepare("SELECT SUM(admin) AS admin, SUM(ads + pages) AS others FROM failures").get() as object) });
	const path = "/_emdash/api/mcp";
	const [fine, refused, broken] = [200, 404, 500].map((status) => new Response(null, { status }));
	for (const one of [fine, refused]) assert.equal(await watched(one, path), one);
	assert.ok(!hasFailed());
	assert.equal(await watched(Promise.resolve(broken), path), broken);
	await assert.rejects(watched(Promise.reject(new Error("down")), path), /down/);
	const now = Math.floor(Date.now() / 1000) + 7200;
	await writeFailed(db, now);
	assert.deepEqual(all(), { admin: 2, others: 0 });
	const shown = JSON.stringify(unanswered(await failing(db, now), false));
	assert.match(shown, /At least 2 answers in the admin or to an AI app failed/);
	assert.equal(
		sayFailed({ ads: 2, pages: 1, admin: 1 }),
		"2 answers to your websites, 1 answer on a page for sponsors, a link or to another program, and 1 answer in the admin or to an AI app",
	);
});
