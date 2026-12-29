/** Emails as places for ads of their own: with a website or on their own, what they share with it, and how the ones from before get there. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { load } from "../src/flight/load.ts";
import { isWide, sayWhere, soldOn } from "../src/flight/reach.ts";
import { repair, repairsDue } from "../src/flight/repairs.ts";
import { homed, sellerOf, sellers, websOf } from "../src/flight/sites.ts";
import { limitedTo } from "../src/flight/staff.ts";
import { homeFor, remove, save, siteOf, spotIn } from "../src/flight/store.ts";
import { ACTOR, add, emailOf, everything, NOW, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { mailable } = await import("../src/flight/decide.ts");
const { mediaKit } = await import("../src/flight/kit.ts");
const { createPlugin } = await import("../src/flight/plugin.ts");

const PNG = `${"A".repeat(26)}.png`;
const BANNER = { format: "banner", img: PNG, img_width: 1200, img_height: 200, alt: "An ad", url: "https://northwind.example/" };
type World = Awaited<ReturnType<typeof setUp>>;

const emailIn = async ({ db }: Pick<World, "db">, id: number) => {
	const found = (await everything(db)).emails.find((one) => one.id === id);
	assert.ok(found);
	return found;
};
/** A placement in an email, with a banner booked in it. */
async function booked({ db, sponsor, order }: World, email: number, key = "top") {
	const placement = await add(db, "placements", { site_id: String(email), name: "First story", key, sizes: ["600x100"] });
	const creative = await add(db, "creatives", { sponsor_id: String(sponsor), ...BANNER });
	const flight = await add(db, "flights", {
		...{ order_id: String(order), creative_id: String(creative), placement_id: String(placement) },
		...{ tier: "paid", voice: 100, starts: "2027-01-01" },
	});
	return { placement, creative, flight };
}

test("an email needs a name and a time zone, and no website", async () => {
	const { db } = await setUp();
	const id = await add(db, "emails", { name: "Launch notes", time_zone: "UTC" });
	const one = await emailIn({ db }, id);
	assert.deepEqual([one.channel, one.sold_with, one.key, one.domains], ["email", 0, "launch-notes", []]);
	const all = await everything(db);
	assert.deepEqual([websOf(all.sites).map((each) => each.name), sellers(all.sites).length], [["Shop"], 2]);
	await assert.rejects(add(db, "emails", { name: "" }), /needs a name/);
	await assert.rejects(add(db, "emails", { name: "Other", key: "shop", time_zone: "UTC" }), /key/i, "an address names one website or one email");
	await assert.rejects(add(db, "sites", { name: "No domain", key: "none", time_zone: "UTC" }), /domain/i, "a website still needs one");
});

test("an email that is sold with a website goes by that website's day, language and terms", async () => {
	const { db, site } = await setUp();
	await add(db, "sites", { language: "es", terms: "Pay in 30 days." }, site);
	const id = await emailOf(db, site, { time_zone: "Asia/Tokyo", terms: "Mine", selling: true });
	const before = await emailIn({ db }, id);
	assert.deepEqual([before.time_zone, before.language, before.terms, Boolean(before.selling)], ["America/New_York", "es", "", false]);
	await add(db, "sites", { time_zone: "Europe/Madrid", language: "ar" }, site);
	const after = await emailIn({ db }, id);
	assert.deepEqual([after.time_zone, after.language], ["Europe/Madrid", "ar"], "a change of the website reaches its emails");
	assert.equal(sellerOf(after, (await everything(db)).sites)?.id, site);
	const numbered = await add(db, "emails", { name: "By number", key: "by-number", sold_with: site });
	assert.equal((await emailIn({ db }, numbered)).sold_with, site, "a program says which website by its number");
	// On its own again it keeps the day it had, and can have what a website has for its sponsors.
	await add(db, "emails", { sold_with: "", terms: "Mine" }, id);
	const alone = await emailIn({ db }, id);
	assert.deepEqual([alone.sold_with, alone.time_zone, alone.terms], [0, "Europe/Madrid", "Mine"]);
	await assert.rejects(emailOf(db, id, { key: "nested" }), /sold with a website/);
	await assert.rejects(add(db, "sites", { name: "Not a website" }, id), /gone/, "an email isn't changed as a website");
});

test("a placement is on a page or in an email, and never changes that", async () => {
	const world = await setUp();
	const { db, site } = world;
	const email = await emailOf(db, site);
	const { placement } = await booked(world, email);
	const made = (await everything(db)).placements.find((one) => one.id === placement);
	assert.deepEqual([made?.position, made?.formats, made?.sizes, made?.home], ["email", "banner", "600x100", site]);
	await assert.rejects(
		add(db, "placements", { site_id: String(email), name: "Side", position: "afterend", selector: "main", sizes: ["600x100"] }),
		/stays one/,
	);
	await assert.rejects(add(db, "placements", { site_id: String(site), name: "Mail", position: "email", sizes: ["600x100"] }), /Add the email first/);
});

test("the ad is found by the email's own address, and by the website's from before", async () => {
	const world = await setUp();
	const { db, site } = world;
	const with_ = await emailOf(db, site);
	const alone = await emailOf(db, "", { key: "alone" });
	const own = await booked(world, with_);
	await booked(world, alone);
	const at = (key: string, placement = "top") => mailable(db, key, placement, NOW, new Map());
	assert.deepEqual([(await at("weekly1"))?.placement.id, (await at("alone"))?.site.id], [own.placement, alone]);
	assert.equal((await at("shop"))?.placement.id, own.placement, "“top” is on the page too, and that one isn't it");
	assert.deepEqual([(await at("shop"))?.site.key, (await at("shop"))?.site.domains[0]], ["weekly1", "shop.example"]);
	assert.deepEqual((await at("alone"))?.site.domains, []);
	assert.equal(await at("shop", "other"), null);
	await add(db, "emails", { enabled: false }, with_);
	assert.equal(await at("shop"), null, "off is off at both addresses");
});

test("what is in an email counts as the website's that sells it, and as the email's own where it is alone", async () => {
	const world = await setUp();
	const { db, site, placement: page } = world;
	const email = await emailOf(db, site);
	const { placement } = await booked(world, email);
	const alone = await emailOf(db, "", { name: "Alone", key: "alone" });
	const there = await add(db, "placements", { site_id: String(alone), name: "Top", sizes: ["600x100"] });
	const offer = { days: 7, amount: "300", currency: "usd", pictures: true };
	const id = await add(db, "packages", { name: "In the email", placements: [String(placement)], ...offer });
	const other = await add(db, "packages", { name: "On its own", placements: [String(there)], ...offer });
	const all = await everything(db);
	const find = (which: number) => all.packages.find((one) => one.id === which) as (typeof all.packages)[number];
	assert.deepEqual([find(id).site_id, find(other).site_id], [site, alone]);
	assert.deepEqual([isWide(find(id), all.placements), soldOn(all, site).length, soldOn(all, alone).length], [false, 1, 1]);
	const both = { placements: `${page},${placement}`, network: "" };
	assert.equal(isWide(both, all.placements), false, "a website and its email are one seller");
	assert.equal(isWide({ placements: `${page},${there}`, network: "" }, all.placements), true);
	assert.equal(sayWhere([String(page), String(placement)], all.placements, all.sites, site), "Top, First story (in emails)");
	const shown = async () => (await mediaKit(db, "shop", NOW, "https://ads.example")).text();
	await add(db, "sites", { selling: true }, site);
	assert.match(await shown(), /In the email[\s\S]*in First story/);
	assert.deepEqual(homed([{ site_id: 9 }], all.sites), [{ site_id: 9 }]);
});

test("an order in an email belongs to the website that sold it", async () => {
	const world = await setUp();
	const { db, sqlite, site, order } = world;
	await add(db, "sites", { address: "sponsors.shop.example" }, site);
	const email = await emailOf(db, site);
	const { placement } = await booked(world, email);
	sqlite.exec(`DELETE FROM flights WHERE placement_id <> ${placement}`);
	const all = await everything(db);
	const its = all.orders.find((one) => one.id === order) as (typeof all.orders)[number];
	assert.equal(siteOf(its, all)?.id, site);
	assert.equal(homeFor(its, all, "https://ads.example"), "https://sponsors.shop.example");
	assert.equal(spotIn(placement, { ...all, placements: all.placements.filter((one) => one.id === placement) }), "First story");
	assert.equal(spotIn(placement, all), "Weekly: First story", "with its email in front, where the order is in more than one");
});

test("the lists keep websites and emails apart", async () => {
	const world = await setUp();
	const { db, site } = world;
	const email = await emailOf(db, site);
	const { placement } = await booked(world, email);
	const ids = async (table: "sites" | "emails" | "placements", show?: string) => (await load(db, { list: { table, show }, now: NOW })).part;
	assert.deepEqual([(await ids("sites"))?.ids, (await ids("emails"))?.ids], [[site], [email]]);
	const spots = await ids("placements", "email");
	assert.deepEqual([spots?.ids, spots?.shows.web, spots?.shows.email], [[placement], 1, 1]);
});

test("a website goes only after its emails, and an email only while nothing is in it", async () => {
	const world = await setUp();
	const { db } = world;
	const web = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	const email = await emailOf(db, web);
	await assert.rejects(remove(db, "sites", web, ACTOR, NOW));
	const spot = await add(db, "placements", { site_id: String(email), name: "Top", sizes: ["600x100"] });
	await assert.rejects(remove(db, "emails", email, ACTOR, NOW));
	await remove(db, "placements", spot, ACTOR, NOW);
	await remove(db, "emails", email, ACTOR, NOW);
	await remove(db, "sites", web, ACTOR, NOW);
	assert.equal((await everything(db)).sites.length, 1);
});

test("someone who works on a website works on its emails, and on no other", async () => {
	const { db, site } = await setUp();
	const email = await emailOf(db, site);
	const alone = await emailOf(db, "", { key: "alone" });
	assert.deepEqual(await limitedTo(db, [site]), [site, email]);
	assert.deepEqual(await limitedTo(db, [alone]), [alone]);
	const theirs = await load(db, { now: NOW, sites: await limitedTo(db, [site]) });
	assert.deepEqual(
		theirs.emails.map((one) => one.id),
		[email],
	);
	const actor = { ...ACTOR, job: "sell" as const, sites: [site, email] };
	await assert.rejects(save(db, "placements", null, { site_id: String(alone), name: "Top", sizes: ["600x100"] }, actor, NOW));
});

test("placements in emails from before get an email of their own, once, with all they did", async () => {
	const world = await setUp();
	const { db, sqlite, site, sponsor, order, placement: page, flight, creative } = world;
	// As 0.106.0 kept it: the placement in an email is one of the website's.
	const old = Number(
		sqlite
			.prepare(
				"INSERT INTO placements (site_id, key, name, selector, position, formats, sizes, enabled) VALUES (?, 'news', 'News', '', 'email', 'banner', '600x100', 1)",
			)
			.run(site).lastInsertRowid,
	);
	const banner = await add(db, "creatives", { sponsor_id: String(sponsor), ...BANNER });
	const theirs = await add(db, "flights", {
		...{ order_id: String(order), creative_id: String(banner), placement_id: String(old) },
		...{ tier: "paid", voice: 100, starts: "2027-01-01" },
	});
	await emailOf(db, "", { name: "Taken", key: "shop-email" });
	const did = sqlite.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, clicks) VALUES (?, ?, ?, ?, ?, ?, ?)");
	did.run("2027-01-02", old, theirs, site, banner, 500, 5);
	did.run("2027-01-09", old, theirs, site, banner, 40, 1);
	did.run("2027-01-02", page, flight, site, creative, 70, 7);
	sqlite.exec(`INSERT INTO sums (flight_id, creative_id, site_id, served, clicks) VALUES (${theirs}, ${banner}, ${site}, 500, 5), (${flight}, ${creative}, ${site}, 70, 7);
		INSERT INTO meta (key, value) VALUES ('summed', '2027-01-05') ON CONFLICT DO UPDATE SET value = excluded.value`);
	const served = async () => Object.fromEntries((await everything(db)).flights.map((one) => [one.id, one.served]));
	const before = await served();
	assert.equal((await mailable(db, "shop", "news", NOW, new Map()))?.placement.id, old, "it works also before it is moved");
	const move = async () => {
		await repairsDue(db).run();
		await repair(db);
	};
	await move();
	const all = await everything(db);
	const [email] = all.emails.filter((one) => one.sold_with === site);
	assert.deepEqual([email.name, email.key, email.time_zone, email.sold_with], ["Shop email", "shop-email-2", "America/New_York", site]);
	assert.deepEqual(
		all.placements.map((one) => [one.id, one.site_id, one.key]).sort(([a], [b]) => Number(a) - Number(b)),
		[
			[page, site, "top"],
			[old, email.id, "news"],
		],
	);
	assert.deepEqual(await served(), before);
	assert.deepEqual(
		sqlite
			.prepare("SELECT site_id, SUM(served) AS served FROM totals GROUP BY site_id ORDER BY site_id")
			.all()
			.map((one) => ({ ...one })),
		[
			{ site_id: site, served: 70 },
			{ site_id: email.id, served: 540 },
		],
	);
	assert.deepEqual(
		sqlite
			.prepare("SELECT flight_id, site_id, served, clicks FROM sums ORDER BY flight_id")
			.all()
			.map((one) => ({ ...one })),
		[
			{ flight_id: flight, site_id: site, served: 70, clicks: 7 },
			{ flight_id: theirs, site_id: email.id, served: 500, clicks: 5 },
		],
	);
	for (const key of ["shop", "shop-email-2"]) assert.equal((await mailable(db, key, "news", NOW, new Map()))?.placement.id, old, key);
	await move();
	assert.equal((await everything(db)).emails.length, 2, "a second time makes no second email");
});

mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });

interface Answer {
	blocks: object[];
	toast?: { type: string; message: string };
	at?: { view: string; id?: number };
}
async function admin(world?: World) {
	const its = world ?? (await setUp());
	its.sqlite.exec(
		"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT)",
	);
	Object.assign(env, { FLIGHT_DB: its.db, DB: its.db, MEDIA: r2().bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<Answer> };
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	return {
		...its,
		open: async (view: string, id?: number | "new", given?: object) =>
			JSON.stringify((await send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } })).blocks),
		submit: (action_id: string, values: object) => send({ type: "form_submit", action_id, values }),
	};
}

test("the admin takes an email from its first field to its code, on a server without a website", async () => {
	const world = await setUp();
	for (const table of ["flights", "orders", "creatives", "sponsors", "placements", "sites"]) world.sqlite.exec(`DELETE FROM ${table}`);
	const { open, submit } = await admin(world);
	assert.match(await open("overview"), /Add an email/);
	assert.match(await open("emails"), /Add an email/);
	assert.match(await open("emails"), /"type":"header","text":"Email"/);
	assert.match(await open("sites"), /"type":"header","text":"Web"/);
	const form = await open("emails", "new");
	assert.match(form, /"action_id":"sold_with"/);
	assert.match(form, /"field":"sold_with","eq":""/, "the terms are asked only where it is sold on its own");
	const made = await submit("save:emails:new", { name: "Weekly digest", sold_with: "", time_zone: "UTC" });
	assert.equal(made.toast?.type, "success", made.toast?.message);
	const id = Number(made.at?.id);
	assert.deepEqual([made.at?.view, id > 0], ["emails", true]);
	assert.match(await open("overview"), /choose a place for an ad in Weekly digest/);
	// Wherever “Add a placement” is pressed, it is one in the email.
	const spot = await open("placements", "new");
	assert.match(spot, /Under the first story/);
	assert.doesNotMatch(spot, /"action_id":"(selector|position|formats|network)"/);
	const placed = await submit("save:placements:new", { site_id: String(id), name: "Top", sizes: "600x100", fill_1: "house" });
	assert.equal(placed.toast?.type, "success", placed.toast?.message);
	assert.match(await open("placements", Number(placed.at?.id)), /\/v1\/e\/weekly-digest\/top\/img/);
	const screen = await open("emails", id);
	for (const tab of ["Placements", "Setup", "Results", "For sponsors", "Settings"]) assert.match(screen, new RegExp(`"label":"${tab}"`));
	assert.match(screen, /Not loaded yet/);
	assert.match(await open("overview"), /Get the code/);
	// Without a website, Test ads is about the email alone, whichever placement it is asked for.
	for (const given of [{}, { placement: String(placed.at?.id) }]) {
		const test = await open("test", undefined, given);
		assert.match(test, /No reader gets an ad/);
		assert.doesNotMatch(test, /Add a placement first|"type":"tab"/);
	}
});

test("an email that is sold with a website has no tab for sponsors, and both kinds of placement can be added", async () => {
	const world = await admin();
	const email = await emailOf(world.db, world.site);
	const { placement } = await booked(world, email);
	const screen = await world.open("emails", email);
	assert.doesNotMatch(screen, /"label":"For sponsors"/);
	assert.match(screen, /Shop/);
	const both = await world.open("test", undefined, { placement: String(placement) });
	assert.match(both, /"default_tab":1/, "pressing Test its ads on an email's placement opens the test for emails");
	assert.doesNotMatch(await world.open("test"), /"default_tab"/);
	const list = await world.open("placements");
	assert.match(list, /Add one on a website/);
	assert.match(list, /Add one in an email/);
	assert.match(list, /"key":"email","label":"Email"/);
	assert.doesNotMatch(await world.open("sites"), /Weekly/);
	const page = await world.open("placements", "new");
	assert.match(page, /"action_id":"selector"/);
	assert.doesNotMatch(page, /"label":"Weekly"/, "a website's placement can't be put in an email");
	assert.match(await world.open("placements", "new", { channel: "email" }), /"label":"Weekly"/);
});
