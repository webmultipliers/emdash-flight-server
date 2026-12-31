/** What came of a site's pages for sponsors, and that only the site's own pages may show one inside them. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import type { FlightEnv } from "../src/flight/router.ts";
import { ask as askFor } from "../src/flight/requests.ts";
import { remove } from "../src/flight/store.ts";
import { forgetVisits, visitsOf } from "../src/flight/visits.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { handleFlight, kitOpened } = await import("../src/flight/router.ts");
const { GET: front } = await import("../src/pages/index.ts");

const HOME = "https://ads.example";
const DAY = 86400;
const open = { limit: async () => ({ success: true }) };

async function shop() {
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const world = await setUp();
	Object.assign(env, { FLIGHT_DB: world.db, DB: world.db, MEDIA: r2().bucket, FLIGHT_LIMIT: open, FLIGHT_CROWD: open, SETUP_LIMIT: open });
	await add(world.db, "sites", { selling: true, terms: "Be kind." }, world.site);
	await add(world.db, "packages", { site_id: String(world.site), name: "A week", days: "7", amount: "150", placements: String(world.placement) });
	const go = async (path: string, init?: RequestInit) => {
		const answer = (await handleFlight(new Request(`${HOME}${path}`, init), env as unknown as FlightEnv)) as Response;
		const text = await answer.text();
		// A visit is counted after the answer.
		await new Promise((done) => setImmediate(done));
		return { status: answer.status, text, policy: answer.headers.get("Content-Security-Policy") ?? "" };
	};
	return { ...world, go, came: (now = NOW) => visitsOf(world.db, world.site, now).then((one) => ({ ...one })) };
}

test("opening the pages and beginning the form are counted, and nothing else is", async () => {
	const { db, sqlite, site, go, came } = await shop();
	const agent = (name: string) => ({ headers: { "User-Agent": name } });
	assert.match((await go("/shop/sponsor", agent("Mozilla/5.0"))).text, /\?begun/);
	await go("/shop/sponsor");
	// None of these is somebody who opens the page.
	await go("/shop/sponsor", agent("Googlebot/2.1"));
	await go("/shop/sponsor", { headers: { "Sec-Purpose": "prefetch" } });
	await go("/shop/sponsor", { method: "HEAD" });
	await go("/shop/sponsor?price=1&starts=2027-02-01");
	await go("/shop/sponsor?listed");
	assert.deepEqual(await came(), { offer: 2, kit: 0, begun: 0, sent: 0 });

	const begin = (origin: string, more = {}) => go("/shop/sponsor?begun", { method: "POST", headers: { Origin: origin, ...more } });
	assert.equal((await begin(HOME)).status, 204);
	assert.equal((await begin("https://elsewhere.example")).status, 204, "it hears nothing either way");
	await begin(HOME, { "User-Agent": "curl/8" });
	assert.equal((await came()).begun, 1);

	const locals = {};
	await front({ request: new Request(`${HOME}/`), url: new URL(`${HOME}/`), locals } as never);
	await front({ request: new Request(`${HOME}/`, agent("curl/8")), url: new URL(`${HOME}/`), locals } as never);
	await new Promise((done) => setImmediate(done));

	const { sites, packages } = await everything(db);
	const ad = { desc: "Hello there", ctatext: "Go", url: "https://contoso.example/" };
	const answers = { package: "1", page: "", agree: "", starts: "2027-02-01", sponsored: "Contoso", website: "", email: "kim@contoso.example", note: "", ...ad };
	await askFor(db, sites[0], packages[0], answers, "", "one", HOME, NOW);
	assert.deepEqual(await came(), { offer: 2, kit: 1, begun: 1, sent: 1 });

	// Totals of a day, and no more than that.
	assert.deepEqual(
		sqlite
			.prepare("SELECT * FROM page_visits ORDER BY page")
			.all()
			.map((one) => ({ ...one })),
		[
			{ site_id: site, page: "kit", day: "2027-01-10", opened: 1, begun: 0 },
			{ site_id: site, page: "offer", day: "2027-01-10", opened: 2, begun: 1 },
		],
	);
	assert.equal((await came(NOW + 31 * DAY)).offer, 0, "only the last days are said");
	await forgetVisits(db, NOW + 390 * DAY);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM page_visits").get()?.n, 2);
	await forgetVisits(db, NOW + 402 * DAY);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM page_visits").get()?.n, 0);
	mock.timers.reset();
});

test("a site whose page is off has no visits, and a deleted one leaves none", async () => {
	const { db, sqlite, go } = await shop();
	const other = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	assert.equal((await go("/blog/sponsor")).status, 404);
	await go("/blog/sponsor?begun", { method: "POST", headers: { Origin: HOME } });
	kitOpened(new Request(HOME), db)("blog");
	await new Promise((done) => setImmediate(done));
	const rows = () => sqlite.prepare("SELECT COUNT(*) AS n FROM page_visits WHERE site_id = ?").get(other)?.n;
	assert.equal(rows(), 0);
	await add(db, "sites", { selling: true }, other);
	await go("/blog/sponsor");
	assert.equal(rows(), 1);
	await remove(db, "sites", other, ACTOR, NOW);
	assert.equal(rows(), 0);
	mock.timers.reset();
});

test("only the site's own domains may show its page inside theirs, and never a private one", async () => {
	const { db, sqlite, site, go } = await shop();
	const [domain] = JSON.parse((sqlite.prepare("SELECT domains FROM sites WHERE id = ?").get(site) as { domains: string }).domains) as string[];
	const page = await go("/shop/sponsor");
	assert.ok(page.policy.includes(`frame-ancestors ${domain} www.${domain};`), page.policy);
	assert.match(page.text, /<base target="_top">/, "what it leads to can't be shown in a page");
	const alone = /frame-ancestors 'none'/;
	// The address of this one holds a sponsor's own key.
	assert.match((await go(`/shop/sponsor?with=${"0".repeat(32)}`)).policy, alone);
	assert.match((await go("/shop/sponsor?listed")).policy, alone);
	assert.match((await go(`/order/${"0".repeat(32)}`)).policy, alone);
	// A backup can bring any domains.
	await db
		.prepare("UPDATE sites SET domains = ? WHERE id = ?")
		.bind(JSON.stringify(["*; script-src *", "good.example"]), site)
		.run();
	assert.match((await go("/shop/sponsor")).policy, /frame-ancestors good\.example www\.good\.example; base-uri/);
	mock.timers.reset();
});
