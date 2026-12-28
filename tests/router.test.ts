/** The public addresses, as a website reaches them. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { AS_FILES } from "../scripts/smaller.mjs";

import { exampleOf } from "../src/flight/formats.ts";
import { linksOf } from "../src/flight/links.ts";
import { write } from "../src/flight/mail.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { saveRules } from "../src/flight/rules.ts";
import type { Values } from "../src/flight/store.ts";
import { metered } from "../src/flight/usage.ts";
import { ACTOR, add, NOW, setUp, emailOf } from "./helpers.ts";
import "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");

const SERVER = "https://ads.example";
const KEY = `${"A".repeat(26)}.png`;

async function server() {
	const records = await setUp();
	/** How many of each key are let through. */
	const most = { reader: Infinity, crowd: Infinity };
	const limiter = (which: keyof typeof most) => {
		const asked = new Map<string, number>();
		return {
			limit: async ({ key }: { key: string }) => {
				asked.set(key, (asked.get(key) ?? 0) + 1);
				return { success: (asked.get(key) as number) <= most[which] };
			},
		};
	};
	const env = {
		FLIGHT_DB: records.db,
		FLIGHT_LIMIT: limiter("reader"),
		FLIGHT_CROWD: limiter("crowd"),
		MEDIA: { get: async (key: string) => (key === KEY ? { body: "picture", size: 7 } : null) },
	} as unknown as FlightEnv;
	const ask = (path: string, init?: RequestInit) => handleFlight(new Request(SERVER + path, init), env);
	const post = (path: string, body: unknown, origin = "https://shop.example") =>
		ask(path, { method: "POST", headers: { Origin: origin }, body: typeof body === "string" ? body : JSON.stringify(body) }) as Promise<Response>;
	const send = (request: Request) => handleFlight(request, env) as Promise<Response>;
	return { ...records, ask, send, post, most, limit: () => (most.reader = 0) };
}

test("other addresses are left to EmDash", async () => {
	const { ask } = await server();
	assert.equal(ask("/_emdash/admin"), null);
	assert.equal(ask("/"), null);
});

test("a site's script holds its placements and nothing about sponsors", async () => {
	const { ask } = await server();
	const answer = (await ask("/shop/flight.js")) as Response;
	const script = await answer.text();
	assert.equal(answer.status, 200);
	assert.ok(script.includes('"site":"shop"') && script.includes('"id":"top"') && !script.includes("__FLIGHT_CONFIG__"));
	assert.equal(script.includes("Northwind"), false);
	assert.equal(((await ask("/nobody/flight.js")) as Response).status, 404);
});

test("an address no site has is looked up once in a while, and not each time", async () => {
	const { ask, db } = await server();
	const real = db.batch.bind(db);
	let looked = 0;
	db.batch = ((all: Parameters<typeof real>[0]) => {
		looked++;
		return real(all);
	}) as typeof db.batch;
	const script = async (key: string) => ((await ask(`/${key}/flight.js`)) as Response).status;
	for (let turn = 0; turn < 10; turn++) assert.equal(await script("nobody"), 404);
	assert.equal(looked, 1);
	// However many there are, a site's own is still found.
	for (let one = 0; one < 600; one++) await script(`nobody-${one}`);
	assert.equal(await script("shop"), 200);
});

test("a site's script names only the companies of ads that can show there", async () => {
	const { ask, db, sqlite, sponsor, orderValues, flightValues } = await server();
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	const spot = await add(db, "placements", { site_id: String(other), name: "Top", key: "top" });
	const running = await add(db, "orders", { ...orderValues, starts: "2020-01-01", ends: "" });
	const draft = await add(db, "orders", { ...orderValues, status: "draft", starts: "2020-01-01", ends: "" });
	const run = async (needs: string, values: object) => {
		const creative_id = await add(db, "creatives", { sponsor_id: String(sponsor), sponsored: "N", desc: "x", ctatext: "x", url: "https://n.example/" });
		sqlite.prepare("UPDATE creatives SET needs = ? WHERE id = ?").run(needs, creative_id);
		if (values) await add(db, "flights", { ...flightValues, order_id: running, creative_id, starts: "2020-01-01", ends: "", ...values });
	};
	await run("11", {});
	await run("22", { placement_id: spot });
	await run("33", { ends: "2020-02-01" });
	await run("44", { order_id: draft });
	const said = async (key: string) => /"consent":(\[[^\]]*\])/.exec(await ((await ask(`/${key}/flight.js`)) as Response).text())?.[1];
	assert.deepEqual([await said("shop"), await said("other")], ["[11]", "[22]"]);
});

test("a question that never ends is read only as far as one may be", async () => {
	const { ask } = await server();
	let sent = 0;
	const endless = new ReadableStream<Uint8Array>({
		pull: (controller) => {
			sent += 1000;
			controller.enqueue(new Uint8Array(1000).fill(32));
		},
	});
	const init = { method: "POST", headers: { Origin: "https://shop.example" }, body: endless, duplex: "half" } as RequestInit;
	const answer = (await ask("/v1/decide", init)) as Response;
	assert.deepEqual(await answer.json(), { ok: false });
	assert.ok(sent < 30000, `${sent} bytes were read`);
});

test("only a site's own pages are answered, and nothing is cached", async () => {
	const { post } = await server();
	const question = { v: 1, site: "shop", placements: [{ id: "top" }] };
	// The flight's dates are in 2027, so the answer is empty, but it is an answer.
	const answer = await post("/v1/decide", question);
	assert.deepEqual([answer.headers.get("Cache-Control"), ((await answer.json()) as { ok: boolean }).ok], ["no-store", true]);
	for (const [body, origin] of [[question, "https://other.example"], ["not json"], [{ ...question, padding: "x".repeat(20001) }]] as [unknown, string?][]) {
		assert.deepEqual(await (await post("/v1/decide", body, origin)).json(), { ok: false });
	}
});

test("a sender over the limit gets no ad, and counting says the same whatever happened", async () => {
	const { post, limit } = await server();
	assert.deepEqual(await (await post("/v1/count", { v: 1, token: "made-up", events: ["served"] })).json(), { ok: true });
	limit();
	assert.deepEqual(await (await post("/v1/decide", { v: 1, site: "shop", placements: [{ id: "top" }] })).json(), { ok: false });
	assert.deepEqual(await (await post("/v1/count", {})).json(), { ok: true });
});

test("an office's readers have a limit each, and a larger one together", async () => {
	const { ask, most } = await server();
	const asks = async (browser: string) => {
		const headers = { Origin: "https://shop.example", "User-Agent": browser, "CF-Connecting-IP": "192.0.2.7" };
		const answer = (await ask("/v1/decide", { method: "POST", headers, body: '{"v":1,"site":"shop","placements":[{"id":"top"}]}' })) as Response;
		return ((await answer.json()) as { ok: boolean }).ok;
	};
	Object.assign(most, { reader: 1, crowd: 3 });
	assert.deepEqual([await asks("One"), await asks("One"), await asks("Two"), await asks("Three")], [true, false, true, false]);
});

test("a question for many ads counts as that many, so nobody gets more by asking for a page full at once", async () => {
	const { post, most } = await server();
	most.reader = 5;
	const ask = async (many: number) =>
		(
			(await (await post("/v1/decide", { v: 1, site: "shop", placements: Array.from({ length: many }, (_, at) => ({ id: `spot-${at}` })) })).json()) as {
				ok: boolean;
			}
		).ok;
	assert.deepEqual([await ask(3), await ask(2), await ask(1)], [true, true, false]);
});

test("the scripts that are files are sent as the server itself sends them", async () => {
	const { ask } = await server();
	const [, rule] = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").split("/v1/*.js\n");
	const said = Object.fromEntries(
		rule
			.trim()
			.split("\n")
			.map((line) => [line.split(":")[0].trim().toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]),
	);
	assert.deepEqual(AS_FILES, ["why", "pick", "kinds", "places", "draft"]);
	for (const name of AS_FILES) assert.deepEqual(Object.fromEntries((await ask(`/v1/${name}.js`))?.headers ?? []), said);
});

test("a script made lately is sent again without the database, for as long as browsers may keep it", async () => {
	const { ask, sqlite } = await server();
	const first = await ((await ask("/shop/flight.js")) as Response).text();
	sqlite.exec("ALTER TABLE sites RENAME TO gone");
	const again = (await ask("/shop/flight.js")) as Response;
	assert.equal(await again.text(), first);
	assert.match(again.headers.get("Cache-Control") as string, /^public, max-age=(300|299)$/);
});

test("the addresses take only what they are for", async () => {
	const { ask } = await server();
	assert.equal(((await ask("/v1/decide")) as Response).status, 405);
	const picture = (await ask(`/v1/image/${KEY}`)) as Response;
	assert.deepEqual([picture.status, picture.headers.get("Content-Type"), picture.headers.get("X-Content-Type-Options")], [200, "image/png", "nosniff"]);
	for (const name of ["x", `${"A".repeat(26)}.svg`, `${"B".repeat(26)}.png`]) assert.equal(((await ask(`/v1/image/${name}`)) as Response).status, 404, name);
});

test("a private link is answered by its kind, and a sender over the limit gets none", async () => {
	const { ask, db, order, limit } = await server();
	const links = await linksOf(db, order);
	assert.equal(((await ask(`/results/${links.results}`)) as Response).status, 200);
	assert.equal(((await ask(`/order/${links.order}/`)) as Response).status, 200);
	assert.equal(((await ask(`/results/${"0".repeat(32)}`)) as Response).status, 404);
	assert.equal(ask("/results/"), null);
	limit();
	assert.equal(((await ask(`/results/${links.results}`)) as Response).status, 429);
});

test("a tracked link sends a reader on, also when they aren't counted", async () => {
	const { ask, db, order, creative, site, limit } = await server();
	const post = { order_id: String(order), kind: "post", site_id: String(site), name: "A post", day: "2026-01-01", creative_id: String(creative), key: "acme" };
	await add(db, "mentions", post);
	const go = (path: string, method = "GET") => ask(path, { method }) as Promise<Response>;
	for (const path of ["/go/acme", "/go/ACME/"]) {
		const answer = await go(path);
		assert.deepEqual([answer.status, answer.headers.get("Cache-Control"), answer.headers.get("X-Robots-Tag")], [302, "no-store", "noindex"], path);
		assert.match(answer.headers.get("Location") as string, /^https:\/\/northwind\.example\/\?utm_source=shop/);
	}
	assert.equal((await go("/go/nobody")).status, 404);
	assert.equal((await go("/go/acme", "POST")).status, 405);
	assert.equal(ask("/go/acme/more"), null);
	limit();
	assert.equal((await go("/go/acme")).status, 302);
});

test("the guide's page about sponsors is left to the guide, and no site can take its place", async () => {
	const { ask, db } = await server();
	assert.equal(ask("/guide/sponsors"), null);
	assert.equal(ask("/guide/sponsors/"), null);
	await assert.rejects(add(db, "sites", { name: "Guide", key: "guide", domains: "guide.example", time_zone: "UTC" }), /guide is at \/guide/);
});

test("a site's script asks about a visit only what one of its ads that can run is for", async () => {
	// Each on a server of its own, because a script is kept for a while.
	const visit = async (values: Values) => {
		const { ask, db, flight } = await server();
		await add(db, "flights", values, flight);
		const script = await ((await ask("/shop/flight.js")) as Response).text();
		return Object.keys(JSON.parse(/"visit":(\{.*?\}),"/.exec(script)?.[1] ?? "{}"));
	};
	assert.deepEqual(await visit({}), []);
	assert.deepEqual(await visit({ languages: ["en"] }), ["language"]);
	assert.deepEqual(await visit({ sources: ["search"] }), ["source"]);
	assert.deepEqual(await visit({ data: "less" }), ["less"]);
	assert.deepEqual(await visit({ data: "less", enabled: false }), []);
});

test("a link in an email that is only looked at isn't a click", async () => {
	const { ask, db, sqlite, site, sponsor, order, orderValues, flightValues } = await server();
	const day = (from: number) => new Date(Date.now() + from * 86400000).toISOString().slice(0, 10);
	await add(db, "orders", { ...orderValues, starts: day(-5), ends: day(20) }, order);
	const news = await add(db, "placements", { site_id: String(await emailOf(db, site)), name: "Newsletter", key: "news", sizes: ["600x100"] });
	const banner = { sponsor_id: String(sponsor), format: "banner", img: KEY, img_width: 600, img_height: 100, alt: "An ad", url: "https://northwind.example/a" };
	const creative = await add(db, "creatives", banner);
	await add(db, "flights", { ...flightValues, creative_id: String(creative), placement_id: String(news), starts: day(-5), ends: "" });
	const go = (method: string) =>
		ask("/v1/e/shop/news/go?e=one&r=reader", { method, headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0" } });
	for (const method of ["HEAD", "HEAD", "GET"]) {
		const answer = (await go(method)) as Response;
		assert.deepEqual([answer.status, new URL(answer.headers.get("Location") ?? "").host], [302, "northwind.example"], method);
	}
	assert.equal(((await go("POST")) as Response).status, 405);
	// What waits to be written belongs to the database as the router reads it.
	await write(metered(db, "ads"));
	assert.deepEqual({ ...sqlite.prepare("SELECT SUM(clicks) AS clicks, SUM(automatic) AS automatic FROM email_totals").get() }, { clicks: 1, automatic: 2 });
});

test("what a page tells is counted, by who it came from: a reader, a hosting company, or someone the operator blocked", async (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const { send, db, sqlite, placement, creative } = await server();
	const blocks = { addresses: "192.0.2.7", agents: "ExampleMonitor", countries: "NL", networks: "64500" };
	await saveRules(db, 0, blocks, ACTOR, NOW);
	const READER = { address: "198.51.100.4", agent: "Mozilla/5.0 Firefox/140", country: "US", network: 7922 };
	const from = async (path: string, sender: object, body: object) => {
		const { address, agent, country, network } = { ...READER, ...sender };
		const headers = { Origin: "https://shop.example", "CF-Connecting-IP": address, "User-Agent": agent };
		const request = new Request(SERVER + path, { method: "POST", headers, body: JSON.stringify({ v: 1, ...body }) });
		Object.defineProperty(request, "cf", { value: { asn: network, country } });
		return (await send(request)).json() as Promise<Record<string, never>>;
	};
	const decided = async () => (await from("/v1/decide", {}, { site: "shop", placements: [{ id: "top" }] })).placements[0] as { token: string };
	const counted = () => ({ ...sqlite.prepare("SELECT served, seen, clicks FROM totals").get() });
	const refused = () =>
		Object.fromEntries(
			(sqlite.prepare("SELECT reason, refused FROM refused").all() as { reason: string; refused: number }[]).map((one) => [one.reason, one.refused]),
		);

	const { token } = await decided();
	t.mock.timers.tick(3000);
	const told = { token, events: ["served", "seen"] };
	const others = [{ address: "192.0.2.7" }, { agent: "ExampleMonitor/2" }, { country: "NL" }, { network: 64500 }];
	for (const sender of others) assert.deepEqual(await from("/v1/count", sender, told), { ok: true });
	assert.deepEqual([counted(), refused()], [{}, { blocked: 4 }]);
	await from("/v1/count", { network: 16509 }, told);
	assert.deepEqual([counted(), refused()], [{}, { blocked: 4, hosting: 1 }]);
	await from("/v1/count", {}, told);
	assert.deepEqual(
		[counted(), refused()],
		[
			{ served: 1, seen: 1, clicks: 0 },
			{ blocked: 4, hosting: 1 },
		],
	);

	// An answer to a poll goes by the same rules, and whoever isn't counted still sees how others answered.
	await add(db, "placements", { formats: ["poll"] }, placement);
	await add(db, "creatives", { ...exampleOf("poll"), answers: "Yes\nNo" }, creative);
	const poll = await decided();
	t.mock.timers.tick(3000);
	const answer = { token: poll.token, events: ["served", "seen"], act: "answer:1" };
	for (const sender of [...others, { network: 16509 }]) assert.equal((await from("/v1/answer", sender, answer)).of, 0);
	assert.equal((await from("/v1/answer", {}, answer)).of, 1);
});

test("whoever the operator shows no ads is told that nothing is there", async () => {
	const { post, db } = await server();
	await saveRules(db, 0, { automated: "none" }, ACTOR, NOW);
	const body = { v: 1, site: "shop", placements: [{ id: "top" }, { id: "top" }] };
	const answer = (await (await post("/v1/decide", { ...body, automated: true })).json()) as Record<string, unknown>;
	assert.deepEqual([answer.ok, answer.count, answer.placements], [true, true, [{ keep: false }, { keep: false }]]);
	assert.ok(Number(answer.again) > 0, "it may ask again later");
});
