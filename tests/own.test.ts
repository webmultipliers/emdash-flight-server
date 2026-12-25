/** Two sites on one server, each at an address of its own: every page for sponsors is opened at the other's too. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { homeFor } from "../src/flight/store.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { mainOf, rememberServer } from "../src/flight/address.ts";
import { ask, declineRequest } from "../src/flight/requests.ts";
import { readHost } from "../src/flight/sites.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");
const { answers, atOwn, isPlaced } = await import("../src/flight/own.ts");
const MAIN = "https://flight.someone.workers.dev";
const ONE = "https://sponsors.shop.example.com";
const TWO = "https://partners.bakery.example.com";
const NO_LIMIT = { limit: async () => ({ success: true }) };

async function server() {
	const records = await setUp();
	const { db, site, placement } = records;
	Object.assign(env, { FLIGHT_DB: db, DB: db, MEDIA: r2().bucket, FLIGHT_LIMIT: NO_LIMIT, FLIGHT_CROWD: NO_LIMIT, SETUP_LIMIT: NO_LIMIT });
	await rememberServer(db, MAIN);
	const other = await add(db, "sites", { name: "Bakery", key: "bakery", domains: "bakery.example.com", time_zone: "UTC", selling: true, listing: true });
	const counter = await add(db, "placements", { site_id: String(other), name: "Counter", key: "counter" });
	await add(db, "packages", { site_id: String(site), name: "Month in the shop", days: "30", amount: "100", placements: String(placement) });
	await add(db, "packages", { site_id: String(other), name: "Month of bread", days: "30", amount: "100", placements: String(counter) });
	const own = { reply_to: "ads@shop.example", letters: "check", selling: true, listing: true };
	await add(db, "sites", { ...own, address: `${ONE}/` }, site);
	await add(db, "sites", { ...own, address: "Partners.Bakery.example.com" }, other);
	/** As the Worker answers (worker.ts). Null is what EmDash answers. */
	const open = async (address: string): Promise<Response | null> => {
		const request = new Request(address);
		const bindings = env as unknown as Parameters<typeof handleFlight>[1];
		return (isPlaced(request) ? await atOwn(request, db, async () => false, NOW) : null) ?? (await handleFlight(request, bindings));
	};
	return { ...records, other, counter, open };
}

test("each address has its own site's pages, and none of the other's", async () => {
	const { db, open } = await server();
	for (const [at, mine, its, key, name] of [
		[ONE, "shop", "Month in the shop", "bakery", /Bakery|bread|partners/i],
		[TWO, "bakery", "Month of bread", "shop", /in the shop|sponsors\.shop/i],
	] as const) {
		/** Without the word a script gets for each answer. */
		const read = async (address: string) => (await ((await open(address)) as Response).text()).replace(/nonce="\w+"/g, "");
		const kit = await read(`${at}/`);
		assert.ok(kit.includes(its));
		assert.doesNotMatch(kit, name);
		assert.doesNotMatch(kit, /EmDash|_emdash|Sign in/, "nothing leads to the admin");
		// Asking for the other one by name doesn't help.
		assert.equal(await read(`${at}/?site=${key}`), kit);
		assert.equal(await read(`${at}/media-kit?site=${key}`), kit);
		for (const page of ["sponsor", "sponsors", "sponsor/", "sponsor?with=0", "sponsor?listed"]) {
			assert.equal((await open(`${at}/${mine}/${page}`))?.status, 200, page);
			const wrong = (await open(`${at}/${key}/${page}`)) as Response;
			assert.equal(wrong.status, 404, page);
			assert.doesNotMatch(await wrong.text(), name);
			assert.equal((await open(`${MAIN}/${key}/${page}`))?.status, 200, "the main address has both");
		}
	}
	assert.equal(await open(`${MAIN}/`), null, "EmDash answers there");
	await db.prepare("UPDATE sites SET selling = 0").run();
	const closed = (await open(`${ONE}/`)) as Response;
	assert.equal(closed.status, 404);
	assert.doesNotMatch(await closed.text(), /EmDash/);
});

test("private links and scripts open at every address, and the admin and accounts only at the main one", async () => {
	const { db, order, open } = await server();
	const links = await linksOf(db, order);
	for (const at of [MAIN, ONE, TWO]) {
		assert.equal((await open(`${at}/order/${links.order}`))?.status, 200);
		assert.equal((await open(`${at}/results/${links.results}`))?.status, 200);
		assert.equal((await open(`${at}/shop/flight.js`))?.status, 200);
	}
	for (const page of ["/account", "/account/new/0123", "/_emdash/admin", "/_emdash/admin/plugins/flight/orders?id=1"]) {
		const sent = (await open(ONE + page)) as Response;
		assert.equal(sent.status, 302);
		assert.equal(sent.headers.get("Location"), MAIN + page);
	}
	assert.equal(await open(`${MAIN}/_emdash/admin`), null);
	assert.equal(await mainOf(db, ONE), MAIN, "what is written to the operator from there links to the admin");
	// However it came to be both, the main address keeps its admin.
	await db.prepare("UPDATE meta SET value = ? WHERE key = 'server'").bind(ONE).run();
	assert.equal(await open(`${ONE}/_emdash/admin`), null);
});

test("emails to a sponsor have their site's address, and an order for both sites the main one", async () => {
	const { db, sqlite, order, creative, counter, flightValues } = await server();
	await correspond(db, NOW);
	const { sites, packages } = await everything(db);
	const words = {
		sponsored: "Contoso",
		desc: "Hello there",
		ctatext: "Go",
		url: "https://contoso.example/",
		website: "",
		email: "kim@contoso.example",
		note: "",
	};
	for (const site of sites) {
		const pack = packages.find((one) => one.site_id === site.id) as (typeof packages)[number];
		await ask(db, site, pack, { package: String(pack.id), page: "", agree: "", starts: "2027-01-12", ...words }, "", "one", MAIN, NOW);
	}
	await declineRequest(db, 1, "Not this month.", ACTOR, NOW);
	await declineRequest(db, 2, "Not this month.", ACTOR, NOW);
	await correspond(db, NOW);
	const texts = (sqlite.prepare("SELECT text FROM letters WHERE text LIKE '%Not this month%'").all() as { text: string }[]).map((one) => one.text).sort();
	assert.equal(texts.length, 2);
	assert.equal(texts.filter((one) => one.includes(`${ONE}/shop/sponsor/`)).length, 1);
	assert.equal(texts.filter((one) => one.includes(`${TWO}/bakery/sponsor/`)).length, 1);
	const origins = texts.flatMap((one) => (one.match(/https:\/\/[^\s<>"]+/g) ?? []).map((link) => new URL(link).origin));
	assert.deepEqual([...new Set(origins)].sort(), [TWO, ONE]);

	assert.equal(homeFor({ id: order }, await everything(db), MAIN), ONE);
	await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative), placement_id: String(counter) });
	assert.equal(homeFor({ id: order }, await everything(db), MAIN), MAIN);
});

test("an address that can't be a site's own is refused with the reason", async () => {
	const { db, site, other } = await server();
	const say = (address: string) => add(db, "sites", { address }, site);
	await assert.rejects(say("flight.someone.workers.dev"), /main address, where its admin is/);
	await assert.rejects(say("partners.bakery.example.com"), /address of Bakery already/);
	await assert.rejects(say("www.bakery.example.com"), /the website itself/);
	for (const wrong of ["sponsors", "sponsors.example.com/page", "sponsors.example.com:8080", "10.0.0.1", "a b.example.com", "user@example.com"])
		await assert.rejects(say(wrong), /as a name/, wrong);
	assert.equal(readHost(" HTTPS://Sponsors.Example.com/ "), "sponsors.example.com");
	await say("");
	await add(db, "sites", { address: "sponsors.shop.example.com" }, other);
});

test("an address answers as this server only when it says this server's own name", async () => {
	const { db, open } = await server();
	const real = await ((await open(`${ONE}/v1/here`)) as Response).text();
	const by = (answer: () => Response) => (async () => answer()) as unknown as typeof fetch;
	assert.equal(
		await answers(
			db,
			"sponsors.shop.example.com",
			by(() => new Response(real)),
		),
		"yes",
	);
	assert.equal(
		await answers(
			db,
			"sponsors.shop.example.com",
			by(() => new Response('{"server":"0123456789abcdef"}')),
		),
		"no",
	);
	assert.equal(
		await answers(
			db,
			"sponsors.shop.example.com",
			by(() => new Response("", { status: 404 })),
		),
		"no",
	);
	assert.equal(
		await answers(
			db,
			"sponsors.shop.example.com",
			by(() => new Response("", { status: 522 })),
		),
		"unsure",
	);
	const fails = (async () => {
		throw new TypeError("fetch failed");
	}) as unknown as typeof fetch;
	assert.equal(await answers(db, "sponsors.shop.example.com", fails), "unsure");
	assert.doesNotMatch(real, /secret|hide/);
});
