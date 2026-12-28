import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { count, purge } from "../src/flight/count.ts";
import { decide } from "../src/flight/decide.ts";
import { shapeNote } from "../src/flight/creative.ts";
import { inspect } from "../src/flight/inspect.ts";
import { keeps } from "../src/flight/library.ts";
import { fromUnits, toUnits } from "../src/flight/orders.ts";
import { preview, previewToken } from "../src/flight/preview.ts";
import { csv, money, MOST_ROWS, readAsked, report } from "../src/flight/report.ts";
import { MIGRATIONS } from "../src/flight/schema.ts";
import { PAGES, screen } from "../src/flight/screens.ts";
import { book, days, history, Outdated, remove, save, setPaused, setPreview, standing, type Table, type Values } from "../src/flight/store.ts";
import { everything, ACTOR, add, d1, NOW, setUp } from "./helpers.ts";

test("money is stored in its smallest unit", () => {
	assert.equal(toUnits("1,250.50", "USD"), 125050);
	assert.equal(toUnits("1250", "JPY"), 1250);
	assert.equal(toUnits("1.005", "USD"), null);
	assert.equal(toUnits("free", "USD"), null);
	const read = (currency: string, ...typed: string[]) => typed.map((one) => toUnits(one, currency));
	assert.deepEqual(
		read("EUR", "12,50", "350,5", "1.250,50", "1 250,50", "1.250.000", "1,250", "1,250,000", "1,25,000.50"),
		[1250, 35050, 125050, 125050, 125000000, 125000, 125000000, 12500050],
	);
	assert.deepEqual(read("EUR", "1.250", "1,2,5", "12,5,0", "1,250,50", "12,", ",50", "1.250.50", "12,505", "0,505", "-5"), [
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		1250500,
		null,
		null,
	]);
	assert.deepEqual(read("JPY", "12,50", "1,250", "1.250", "1250"), [null, 1250, null, 1250]);
	assert.deepEqual(read("KWD", "1.250", "1,25", "0,250", "1,250", "12,345.678", "12.345,678"), [1250, 1250, 250, null, 12345678, 12345678]);
	assert.equal(fromUnits(125050, "USD"), "1250.50");
	assert.equal(fromUnits(5, "USD"), "0.05");
});

test("a flight's state on screen agrees with what a site is told", async () => {
	const { db, site, placement, sponsor, creative, order, orderValues, flight, flightValues, shows, state } = await setUp();
	const cases: [Table, number, Values, Values, string][] = [
		["orders", order, orderValues, { status: "draft" }, "Order draft"],
		["orders", order, orderValues, { status: "paused" }, "Paused"],
		["orders", order, orderValues, { ends: "2027-01-09" }, "Ended"],
		["orders", order, orderValues, { starts: "2027-01-11" }, "Scheduled"],
		["orders", order, orderValues, { kind: "house" }, "Not running"],
		["flights", flight, flightValues, { enabled: false }, "Off"],
		["flights", flight, flightValues, { starts: "2027-02-01" }, "Not running"],
		["flights", flight, flightValues, { tier: "house" }, "Not running"],
		["placements", placement, { name: "Top" }, { enabled: false }, "Placement off"],
		["sites", site, { name: "Shop", domains: "shop.example", time_zone: "America/New_York" }, { enabled: false }, "Site off"],
		[
			"creatives",
			creative,
			{ sponsor_id: String(sponsor), sponsored: "Northwind", desc: "Managed hosting.", ctatext: "Try it", url: "https://northwind.example/" },
			{ url: "http" },
			"Not running",
		],
	];
	for (const [table, id, good, change, expected] of cases) {
		await add(db, table, { ...good, ...change }, id);
		assert.equal((await state()).state, expected);
		assert.equal((await shows())?.token, undefined, expected);
		await add(db, table, { ...good, ...("enabled" in change && { enabled: true }) }, id);
		assert.equal((await state()).state, "Live", `after ${expected}`);
		assert.ok((await shows())?.token, `after ${expected}`);
	}
	// A token ends in random text and a signature, which can hold any digits by chance.
	const answer = JSON.stringify(await shows()).replace(/[a-f0-9]{32}\.[a-f0-9]{64}/, "");
	for (const secret of ["1250", "USD", "paid", "2027"]) assert.equal(answer.includes(secret), false, secret);
});

test("a flight shows only on its pages and devices, and splits them with one for every page", async () => {
	const { db, flight, order, sponsor, flightValues, site } = await setUp();
	await add(db, "sites", { pages: "category:hosting Hosting\ncategory:email Email" }, site);
	assert.equal((await everything(db)).sites.find((one) => one.id === site)?.domains.length, 2, "what isn’t sent stays");
	const shows = async (keys: string[], device = "phone", own?: string[]) =>
		Boolean(
			(
				(await decide(db, { v: 1, site: "shop", keys, device, placements: [{ id: "top", ...(own && { keys: own }) }] }, "https://shop.example", NOW))
					?.placements[0] as { token?: string }
			).token,
		);

	await add(db, "flights", { pages: ["category:hosting"], devices: ["phone"] }, flight);
	assert.deepEqual(
		[await shows(["category:hosting"]), await shows(["category:email"]), await shows([]), await shows(["category:hosting"], "desktop")],
		[true, false, false, false],
	);
	// A list filtered to another category than its page.
	assert.deepEqual([await shows(["category:email"], "phone", ["category:hosting"]), await shows(["category:hosting"], "phone", [])], [true, false]);
	assert.equal((await history(db, "flights", flight))[0].what, "Pages from empty to “category:hosting”, devices from empty to “phone”");
	await assert.rejects(add(db, "flights", { except_pages: ["category:hosting"] }, flight), /both chosen and left out/);
	await assert.rejects(add(db, "flights", { devices: ["watch"] }, flight), /can be chosen/);

	// One left open when its reader moves to another category is replaced.
	const ask = (keys: string[], token = "") =>
		decide(db, { v: 1, site: "shop", keys, device: "phone", placements: [{ id: "top", token }] }, "https://shop.example", NOW);
	const { token } = (await ask(["category:hosting"]))?.placements[0] as { token: string };
	assert.deepEqual(
		[(await ask(["category:hosting"], token))?.placements[0], (await ask(["category:email"], token))?.placements[0]],
		[{ keep: true }, { keep: false }],
	);

	const second = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Anywhere",
		desc: "Every page.",
		ctatext: "Go",
		url: "https://northwind.example/",
	});
	await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(second) });
	const name = async (keys: string[]) => ((await ask(keys))?.placements[0] as { fields: { sponsored: string } }).fields.sponsored;
	const seen = { hosting: new Set<string>(), email: new Set<string>() };
	for (let turn = 0; turn < 40; turn++) for (const at of ["hosting", "email"] as const) seen[at].add(await name([`category:${at}`]));
	assert.deepEqual([[...seen.hosting].sort(), [...seen.email]], [["Anywhere", "Northwind"], ["Anywhere"]]);
	await add(db, "flights", { voice: 100 }, flight);
	for (let turn = 0; turn < 20; turn++) assert.deepEqual([await name(["category:hosting"]), await name(["category:email"])], ["Northwind", "Anywhere"]);
	for (const voice of ["-1", "101", "2.5"]) await assert.rejects(add(db, "flights", { voice }, flight), /share of voice/);
});

test("an image ad shows its picture, only where a placement takes one", async () => {
	const { db, placement, creative, shows, state } = await setUp();
	const key = "01MAFP86KMF87WG1TJZ8BNNQZP.01MAFP86PC3S99SQ517MQDWD4Z.png";
	await assert.rejects(add(db, "creatives", { format: "image", img: "https://evil.example/a.png" }, creative), /media library/);
	await add(db, "creatives", { format: "image", desc: "" }, creative);
	assert.deepEqual([(await state()).problems, await shows()], [["It has no headline.", "It has no image."], { keep: false }]);
	await add(db, "creatives", { title: "Hosting that stays up", img: key, img_width: 800, img_height: 800, alt: "A server room" }, creative);
	const answer = (await shows()) as unknown as { format: string; fields: Record<string, string> };
	assert.deepEqual(
		[answer.format, answer.fields.img, answer.fields.alt, Object.keys(answer.fields).some((name) => /width|sponsor_id|name$/.test(name))],
		["image", key, "A server room", false],
	);
	assert.match(shapeNote((await everything(db)).creatives.find((one) => one.id === creative)!) ?? "", /800 by 800/);

	const draw = (images: { key: string; name: string }[]) =>
		JSON.stringify(screen({ view: "creatives", id: creative }, all, { changes: [], days: [], images }, "https://flight.example", NOW));
	const all = await everything(db);
	assert.match(draw([]), /No longer in the media library/);
	assert.doesNotMatch(draw([{ key, name: "server.png" }]), /No longer in the media library/);

	await add(db, "placements", { formats: ["text"] }, placement);
	assert.deepEqual([(await state()).problems, await shows()], [["Its placement doesn’t take image ads."], { keep: false }]);
	await assert.rejects(add(db, "placements", { formats: [] }, placement), /at least one/);
	await add(db, "creatives", { format: "text", desc: "Words only." }, creative);
	assert.deepEqual([(await state()).state, Object.keys(((await shows()) as { fields: object }).fields)], ["Live", ["sponsored", "desc", "ctatext", "url"]]);
});

test("records that would break each other are refused, and nothing is saved", async () => {
	const { db, sponsor, creative, order, orderValues, flightValues } = await setUp();
	const other = await add(db, "sponsors", { name: "Contoso" });
	const before = await everything(db);
	const refused: [Table, Values, number | null, RegExp][] = [
		["orders", { ...orderValues, sponsor_id: String(other) }, order, /has flights or mentions/],
		["orders", { ...orderValues, reference: "https://pay.example/1" }, null, /not a link/],
		["orders", { ...orderValues, amount: "lots" }, null, /as a number/],
		["orders", { ...orderValues, ends: "2026-12-31" }, null, /before the first/],
		["creatives", { sponsor_id: String(other) }, creative, /used by a flight/],
		["flights", { ...flightValues, share: 0 }, null, /share/],
		["flights", { ...flightValues, creative_id: "99" }, null, /Choose a creative/],
		["sponsors", { name: "Northwind" }, null, /already has that name/],
		["sites", { name: "Shop 2", key: "shop", domains: "a.example", time_zone: "UTC" }, null, /already has that key/],
		["sponsors", { name: "Gone" }, 99, /is gone/],
	];
	for (const [table, values, id, reason] of refused) await assert.rejects(add(db, table, values, id), reason);

	const theirs = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso" });
	await assert.rejects(add(db, "flights", { ...flightValues, creative_id: String(theirs) }), /different sponsors/);
	const after = await everything(db);
	assert.deepEqual([after.orders, after.flights, after.sponsors], [before.orders, before.flights, before.sponsors]);
	assert.equal(sponsor, before.orders[0].sponsor_id);
});

test("every change is logged with what it was, and saving nothing logs nothing", async () => {
	const { db, order, orderValues } = await setUp();
	await add(db, "orders", { ...orderValues, status: "completed", payment: "paid", amount: "900" }, order);
	await add(db, "orders", { ...orderValues, status: "completed", payment: "paid", amount: "900" }, order);
	const log = await history(db, "orders", order);
	assert.deepEqual(
		log.map((one) => one.what),
		["Status from “authorized” to “completed”, amount from “1250.50” to “900.00”, payment from empty to “paid”", "Added"],
	);
	assert.equal(log[0].actor, ACTOR.name);
});

test("a form opened before a change can't undo it", async () => {
	const { db, order, orderValues, shows } = await setUp();
	const { version } = await everything(db);
	const form = (seen: number) => save(db, "orders", order, { ...orderValues, name: "Spring" }, ACTOR, NOW, seen);
	await setPaused(db, order, true, ACTOR, NOW);
	await assert.rejects(form(version), Outdated);
	const all = await everything(db);
	assert.deepEqual([all.orders[0].status, all.orders[0].name, (await shows())?.token], ["paused", "", undefined]);
	assert.equal((await history(db, "orders", order))[0].what, "Paused", "a save that was refused isn’t logged");

	// Another record's change doesn't get in the way, and a form opened since can save.
	await add(db, "sponsors", { name: "Contoso" });
	await form(all.version);
	assert.ok((await shows())?.token);
});

test("only a record nothing uses and nothing was counted for can be deleted", async () => {
	const { sqlite, db, site, placement, sponsor, creative, order, flight } = await setUp();
	for (const [table, id] of [
		["sites", site],
		["placements", placement],
		["sponsors", sponsor],
		["creatives", creative],
		["orders", order],
	] as [Table, number][]) {
		await assert.rejects(remove(db, table, id, ACTOR, NOW), /in use/);
	}
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('2027-01-10', ${placement}, ${flight}, ${site}, ${creative}, 1)`,
	);
	await assert.rejects(remove(db, "flights", flight, ACTOR, NOW), /has counts/);
	assert.deepEqual(
		(await days(db, flight)).map((one) => ({ ...one })),
		[{ day: "2027-01-10", served: 1, seen: 0, clicks: 0 }],
	);
	sqlite.exec("DELETE FROM totals");
	await remove(db, "flights", flight, ACTOR, NOW);
	await remove(db, "orders", order, ACTOR, NOW);
	const all = await everything(db);
	assert.equal(all.flights.some((one) => one.id === flight) || all.orders.some((one) => one.id === order), false);
	assert.equal((await history(db, "orders", order))[0].what, "Deleted");
});

test("a site with a sponsored post can't be deleted, and one whose post is gone can", async () => {
	const { db, order } = await setUp();
	const blog = await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	const post = await add(db, "mentions", {
		order_id: String(order),
		kind: "post",
		site_id: String(blog),
		name: "How we moved",
		day: "2027-01-20",
		link: "https://northwind.example/",
	});
	await assert.rejects(remove(db, "sites", blog, ACTOR, NOW), /in use/);
	await remove(db, "mentions", post, ACTOR, NOW);
	await remove(db, "sites", blog, ACTOR, NOW);
	assert.equal((await everything(db)).sites.length, 1);
});

test("a booking makes every record at once, and pausing its order stops it", async () => {
	const { db, placement, flight, shows } = await setUp();
	await remove(db, "flights", flight, ACTOR, NOW);
	const { id } = await book(
		db,
		{
			sponsored: "northwind",
			desc: "Again.",
			ctatext: "Go",
			url: "https://northwind.example/",
			kind: "comp",
			starts: "2027-01-01",
			ends: "",
			share: 1,
			placements: [String(placement)],
		},
		ACTOR,
		NOW,
	);
	const all = await everything(db);
	const order = all.orders.find((one) => one.id === id)!;
	assert.equal(all.sponsors.filter((one) => one.name.toLowerCase() === "northwind").length, 1);
	assert.deepEqual([order.kind, all.flights.find((one) => one.order_id === id)?.tier], ["comp", "paid"]);
	assert.ok((await shows())?.token);
	await setPaused(db, id, true, ACTOR, NOW);
	assert.equal((await shows())?.token, undefined);
	await assert.rejects(setPaused(db, id, true, ACTOR, NOW), /isn’t running/);
	await setPaused(db, id, false, ACTOR, NOW);
	assert.ok((await shows())?.token);
});

test("a goal isn't passed by those who ask before the first ones were counted", async () => {
	const { sqlite, db, flight, shows } = await setUp();
	await add(db, "flights", { goal: 10 }, flight);
	await add(db, "orders", { ends: "" }, 1);
	const ask = async (now: number) => ((await shows(now)) as { token?: string }).token;
	const tokens: string[] = [];
	for (let turn = 0; turn < 50; turn++) {
		const token = await ask(NOW + Math.floor(turn / 10));
		if (token) tokens.push(token);
	}
	assert.equal(tokens.length, 10);
	// Four of them are served, twice said each. The other six left before.
	for (const token of [...tokens.slice(0, 4), ...tokens.slice(0, 4)])
		await count(db, { v: 1, token, events: ["served", "seen"] }, "https://shop.example", NOW + 10);
	assert.equal(await ask(NOW + 20), undefined, "the six may still be served");
	const after: string[] = [];
	for (let turn = 0; turn < 20; turn++) {
		const token = await ask(NOW + 400 + Math.floor(turn / 10));
		if (token) after.push(token);
	}
	assert.equal(after.length, 6, "and when they can't be, their places are free again");
	for (const token of after) await count(db, { v: 1, token, events: ["served"] }, "https://shop.example", NOW + 410);
	assert.equal((sqlite.prepare("SELECT SUM(served) AS n FROM totals").get() as { n: number }).n, 10);
	assert.equal(await ask(NOW + 1000), undefined);
	await purge(db, NOW + 1000);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM drawn").get() as { n: number }).n, 0);
});

test("a goal is spread over the days a flight has left, and stops it once served", async () => {
	const { sqlite, db, order, flight, shows, state } = await setUp();
	await add(db, "orders", { ends: "2027-01-19" }, order);
	await add(db, "flights", { goal: 100 }, flight);
	const served = (day: string, count: number) =>
		// Nothing that was decided before is still on its way.
		sqlite.exec(
			`DELETE FROM drawn; INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) SELECT '${day}', placement_id, id, 1, creative_id, ${count} FROM flights WHERE id = ${flight} ON CONFLICT DO UPDATE SET served = ${count}`,
		);
	const token = ((await shows()) as { token: string }).token;
	const kept = async () => (await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }] }, "https://shop.example", NOW))?.placements[0].keep;
	const now = async () => [(await state()).state, Boolean(((await shows()) as { token?: string }).token), await kept()];

	// Ten days are left, today included, and 100 to serve: ten a day.
	served("2027-01-10", 9);
	assert.deepEqual(await now(), ["Live", true, true]);
	served("2027-01-10", 10);
	assert.deepEqual(await now(), ["Done for today", false, true]);
	// What was missed before raises today's part: 100 - 50 over ten days is five.
	served("2027-01-09", 50);
	served("2027-01-10", 4);
	assert.deepEqual(await now(), ["Live", true, true]);
	served("2027-01-10", 5);
	assert.deepEqual(await now(), ["Done for today", false, true]);
	served("2027-01-10", 50);
	assert.deepEqual(await now(), ["Goal reached", false, false]);
	await assert.rejects(add(db, "flights", { goal: "1.5" }, flight), /whole number/);
	await add(db, "flights", { goal: 0 }, flight);
	assert.deepEqual(await now(), ["Live", true, true]);
});

test("a sponsor's file holds their results and nothing else", async () => {
	const { sqlite, db, sponsor, placement, creative, order, orderValues, flight, flightValues, site } = await setUp();
	const other = await add(db, "sponsors", { name: "Contoso" });
	const theirs = await add(db, "creatives", {
		sponsor_id: String(other),
		sponsored: "Contoso",
		desc: "Not yours",
		ctatext: "Go",
		url: "https://contoso.example/",
	});
	const theirOrder = await add(db, "orders", { ...orderValues, sponsor_id: String(other), kind: "comp", amount: "50" });
	const theirFlight = await add(db, "flights", { ...flightValues, order_id: String(theirOrder), creative_id: String(theirs) });
	await add(db, "creatives", { name: "INTERNAL", desc: '=SUM(A1), "quoted"' }, creative);
	for (const [day, one, ad] of [
		["2027-01-09", flight, creative],
		["2027-01-10", flight, creative],
		["2026-12-31", flight, creative],
		["2027-01-10", theirFlight, theirs],
	]) {
		sqlite.exec(
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('${day}', ${placement}, ${one}, ${site}, ${ad}, 8, 4, 1)`,
		);
	}
	const asked = readAsked({ sponsor: String(sponsor) }, "2027-01-10");
	assert.deepEqual(asked, { sponsor, from: "2027-01-01", to: "2027-01-10" });
	const file = csv("Northwind", await report(db, asked));
	const lines = file.trim().split("\r\n");
	assert.equal(lines.at(-1), "Total,,,,16,8,50%,2,12.5%");
	// Its words were changed on the 10th, so the day before keeps the ones it had.
	assert.equal(lines.at(-3), "2027-01-09,Shop,Top,Managed hosting.,8,4,50%,1,12.5%");
	assert.equal(lines.at(-2), `2027-01-10,Shop,Top,"'=SUM(A1), ""quoted""",8,4,50%,1,12.5%`);
	for (const secret of ["Contoso", "Not yours", "INTERNAL", "1250", "USD", "paid"]) assert.equal(file.includes(secret), false, secret);
	assert.equal((await report(db, { ...asked, sponsor: 0 })).rows.length, 3);

	await add(db, "orders", { payment: "paid" }, order);
	const all = await everything(db);
	assert.deepEqual(
		money(all, { ...asked, sponsor: 0 })
			.map((one) => [one.what, one.amount, one.paid])
			.sort(),
		[
			["Cash", "1250.50 USD", "1250.50 USD"],
			["Given free", "50.00 USD", ""],
		],
	);
	assert.deepEqual(money(all, { sponsor: 0, from: "2027-03-01", to: "2027-03-31" }), []);
});

test("a report's total counts the rows it has no room for", async () => {
	const { sqlite, db, site, placement, sponsor, creative, flight } = await setUp();
	sqlite.exec(
		`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks)
		WITH RECURSIVE days(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM days WHERE n < 5009) SELECT date('2010-01-01', n || ' days'), ${placement}, ${flight}, ${site}, ${creative}, 10, 5, 1 FROM days`,
	);
	const shown = await report(db, { sponsor, from: "2010-01-01", to: "2026-12-31" });
	assert.deepEqual(
		[shown.rows.length, shown.more, shown.total],
		[MOST_ROWS, true, { served: 50100, seen: 25050, clicks: 5010, seconds: 0, timed: 0, loads: 0 }],
	);
	assert.match(csv("Northwind", shown), /\r\nTotal,,,,50100,25050,50%,5010,10%\r\n$/);
	assert.deepEqual((await report(db, { sponsor, from: "2009-01-01", to: "2009-01-02" })).total, {
		served: 0,
		seen: 0,
		clicks: 0,
		seconds: 0,
		timed: 0,
		loads: 0,
	});
});

test("a preview link shows its creative on our own sites until it ends or is turned off", async () => {
	const { db, creative } = await setUp();
	const ends = NOW + 100;
	const show = async (token: string, origin = "https://shop.example", now = NOW) => preview(db, { v: 1, site: "shop", token }, origin, now);
	const token = await previewToken(db, creative, ends);
	assert.equal(await show(token), null, "not made yet");
	await setPreview(db, creative, ends, ACTOR, NOW);
	assert.deepEqual([(await show(token))?.fields.sponsored, (await show(token))?.format], ["Northwind", "text"]);
	const other = await previewToken(db, creative, ends + 1);
	for (const refused of [
		await show(token, "https://evil.example"),
		await show(token, undefined, ends),
		await show(other),
		await show(token.replace(/^\d+/, "2")),
		await show(token.slice(0, -1) + (token.endsWith("0") ? "1" : "0")),
	])
		assert.equal(refused, null);
	await setPreview(db, creative, 0, ACTOR, NOW);
	assert.equal(await show(token), null);
});

test("every list, form and record can be drawn", async () => {
	const { db } = await setUp();
	const all = await everything(db);
	const shown = await report(db, readAsked({}, "2027-01-10"));
	const nothing = { ...all, sites: [], placements: [], packages: [], sponsors: [], creatives: [], orders: [], flights: [] };
	const tested = await inspect(db, all, {}, NOW);
	for (const { view } of PAGES) {
		const only =
			view === "overview" ||
			view === "deals" ||
			view === "letters" ||
			view === "templates" ||
			view === "availability" ||
			view === "backup" ||
			view === "requests" ||
			view === "reports" ||
			view === "finances" ||
			view === "activity" ||
			view === "test" ||
			view === "trial" ||
			view === "ai" ||
			view === "asked" ||
			view === "connections" ||
			view === "traffic" ||
			view === "staff" ||
			view === "accounts" ||
			view === "version";
		const records = only ? [] : all[view].map((one) => one.id);
		for (const id of [undefined, "new" as const, ...records]) {
			const blocks = screen({ view, id }, all, { changes: [], days: [], images: [], report: shown, tested }, "https://flight.example", NOW);
			assert.equal(blocks[0].type, "header");
			assert.equal(
				blocks.some((block) => block.type === "form" || (block.block_id?.startsWith("tabs-") && JSON.stringify(block).includes(`"save:${view}:${id}"`))),
				// The Overview has the guide's own form until an ad was served. Traffic quality has its forms in tabs (tests/rules.test.ts).
				view === "overview" ||
					view === "reports" ||
					view === "finances" ||
					view === "activity" ||
					view === "asked" ||
					view === "test" ||
					((!only || view === "accounts") && id !== undefined),
				`${view} ${id}`,
			);
		}
		assert.ok(screen({ view }, nothing, { changes: [], days: [], images: [], report: shown }, "https://flight.example", NOW).length > 1);
	}
});

test("a new database holds no records, and one from an earlier version keeps its own", async () => {
	const empty = await everything(d1(new DatabaseSync(":memory:")));
	for (const table of ["sites", "placements", "packages", "sponsors", "creatives", "orders", "flights"] as Table[]) assert.equal(empty[table].length, 0, table);

	const sqlite = new DatabaseSync(":memory:");
	for (const statement of MIGRATIONS[0]) sqlite.exec(statement);
	sqlite.exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
		INSERT INTO meta (key, value) VALUES ('version', '2'), ('secret', 'kept');
		INSERT INTO sites (key, name, domains, time_zone) VALUES ('shop', 'Shop', '["shop.example"]', 'UTC');
		INSERT INTO placements (site_id, key, name) VALUES (1, 'top', 'Top');
		INSERT INTO sponsors (name) VALUES ('Northwind');
		INSERT INTO creatives (sponsor_id, format, sponsored, desc, ctatext, url) VALUES (1, 'text', 'Northwind', 'Hosting.', 'Try it', 'https://northwind.example/');
		INSERT INTO orders (sponsor_id, kind, status, starts, ends) VALUES (1, 'house', 'authorized', '2027-01-01', '');
		INSERT INTO flights (order_id, creative_id, placement_id, tier, starts, ends) VALUES (1, 1, 1, 'house', '2027-01-01', '');`);
	// Two Workers start at the same moment, and both find the old version.
	const [all, same] = await Promise.all([everything(d1(sqlite)), everything(d1(sqlite))]);
	assert.deepEqual(same, all);
	assert.deepEqual(
		[standing(all.flights[0], all, NOW).state, all.orders[0].amount, all.orders[0].currency, all.placements[0].formats],
		["Live", null, "USD", "text,image"],
	);
	assert.equal(sqlite.prepare("SELECT value FROM meta WHERE key = 'secret'").get()?.value, "kept");
});

test("a banner shows where there is room for it, with its picture and no words", async () => {
	const { db, placement, creative, state } = await setUp();
	const shows = async (sizes: string[]) =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", sizes }] }, "https://www.shop.example", NOW))?.placements[0] as {
			format?: string;
			fields?: object;
		};
	const img = "01MAFP86KMF87WG1TJZ8BNNQZP.png";
	await add(db, "creatives", { format: "banner", img, img_width: 1456, img_height: 180, alt: "Spring sale", ctatext: "", desc: "" }, creative);
	assert.deepEqual([(await state()).problems, await shows(["728x90"])], [["Its placement doesn’t take banners."], { keep: false }]);
	await assert.rejects(add(db, "placements", { formats: ["text", "banner"] }, placement), /at least one size/);
	await assert.rejects(add(db, "placements", { formats: ["banner"], other_sizes: "wide" }, placement), /can be chosen/);
	await add(db, "placements", { formats: ["text", "banner"], sizes: ["320x50"], other_sizes: "600x120, 320x50" }, placement);
	assert.equal((await everything(db)).placements[0].sizes, "320x50,600x120");
	assert.deepEqual((await state()).problems, ["Its placement has no room for a 1456 by 180 banner."]);
	await add(db, "placements", { sizes: ["728x90"], other_sizes: "" }, placement);
	const { format, fields } = await shows(["728x90"]);
	assert.deepEqual(
		[(await state()).state, format, fields],
		[
			"Live",
			"banner",
			{
				sponsored: "Northwind",
				url: "https://northwind.example/?utm_source=shop&utm_medium=sponsorship&utm_campaign=order-1&utm_content=top",
				img,
				alt: "Spring sale",
				size: "728x90",
			},
		],
	);
	assert.deepEqual(await shows([]), { keep: false });
});

test("a record's key comes from its name when none is typed", async () => {
	const { db, site } = await setUp();
	const id = await add(db, "placements", { site_id: String(site), name: "2nd Sidebar, Articles!" });
	assert.equal((await everything(db)).placements.find((one) => one.id === id)?.key, "nd-sidebar-articles");
	// A name without a letter of the alphabet gets a number, and a key someone typed is still checked.
	const keyed = async (name: string) => {
		const one = await add(db, "placements", { site_id: String(site), name });
		return (await everything(db)).placements.find((each) => each.id === one)?.key;
	};
	assert.deepEqual([await keyed("東京"), await keyed("大阪")], ["placement-3", "placement-4"]);
	await assert.rejects(add(db, "placements", { site_id: String(site), name: "東京", key: "東京" }), /must start with a letter/);
});

test("a test of a request says why each flight wins or loses, as a real request does", async () => {
	const { sqlite, db, site, placement, order, flight, flightValues } = await setUp();
	await add(db, "sites", { pages: "/blog/* Blog\ntopic:cooking Cooking\ntopic:travel Travel" }, site);
	await add(db, "flights", { pages: ["/blog/*", "topic:cooking", "topic:travel"] }, flight);
	const paused = await add(db, "flights", { ...flightValues, enabled: false });
	const anywhere = await add(db, "flights", { ...flightValues, share: 3 });
	const all = await everything(db);
	const run = async (values: Values) =>
		Object.fromEntries(
			(await inspect(db, all, { placement: String(placement), ...values }, NOW))!.flights.map((one) => [one.id, [one.chance, one.reason ?? one.state]]),
		);
	// An address and a targeting key both have to fit; either topic will do.
	assert.deepEqual(await run({ page: "/blog/bread", targeting: "topic:travel" }), { [flight]: [0.25, "in"], [anywhere]: [0.75, "in"], [paused]: [0, "Off"] });
	assert.deepEqual(await run({ page: "/blog/bread" }), { [flight]: [0, "page"], [anywhere]: [1, "in"], [paused]: [0, "Off"] });
	assert.deepEqual(await run({ page: "/about", targeting: "topic:cooking" }), { [flight]: [0, "page"], [anywhere]: [1, "in"], [paused]: [0, "Off"] });
	await setPaused(db, order, true, ACTOR, NOW);
	assert.equal(
		(await inspect(db, await everything(db), {}, NOW))!.flights.every((one) => one.chance === 0 && one.reason === null),
		true,
	);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM requests").get()?.n, 0);
});

test("a report follows a placement from request to click", async () => {
	const { db, order } = await setUp();
	const work: Promise<unknown>[] = [];
	const ask = async (token = "") =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", token }, { id: "nowhere" }] }, "https://shop.example", NOW, (one) => work.push(one)))
			?.placements[0] as { token?: string };
	const { token } = await ask();
	await ask(token);
	await setPaused(db, order, true, ACTOR, NOW);
	await ask();
	await Promise.all(work);
	const { path } = await report(db, readAsked({}, "2027-01-10"));
	assert.deepEqual(
		path.map((one) => ({ ...one })),
		[{ site: "Shop", placement: "Top", requests: 2, filled: 1, served: 0, seen: 0, clicks: 0, thanks: 0, did: {} }],
	);
});

test("a tested request says what a real one gets where the site is off, or waits for a yes", async () => {
	const { db, site, placement, flight, shows } = await setUp();
	const tested = async (consent?: string) => {
		const all = await everything(db);
		const its = await inspect(db, all, { consent }, NOW);
		const [one] = its?.flights ?? [];
		return [
			one.id,
			one.chance,
			one.reason,
			/"why":"([^"]*)"/.exec(
				JSON.stringify(screen({ view: "test" }, all, { changes: [], days: [], images: [], tested: its }, "https://ads.example", NOW)),
			)?.[1],
		];
	};
	assert.deepEqual(await tested(), [flight, 1, "in", "Can show"]);
	await add(db, "sites", { waits: true }, site);
	assert.deepEqual((await tested("any")).slice(0, 3), [flight, 1, "in"]);
	for (const said of ["no", "none"]) assert.deepEqual(await tested(said), [flight, 0, "waits", "The website asks for no ad until the reader says yes"]);
	await add(db, "placements", { enabled: false }, placement);
	assert.deepEqual((await tested()).slice(0, 3), [flight, 0, "placement-off"]);
	await add(db, "sites", { enabled: false }, site);
	assert.deepEqual(await tested(), [flight, 0, "site-off", "Its site is turned off, so every page is refused"]);
	assert.equal(await shows(), undefined);
});

test("the overview says when counts were left out", async () => {
	const { db, sqlite, flight } = await setUp();
	const overview = async () =>
		JSON.stringify(screen({ view: "overview" }, await everything(db), { changes: [], days: [], images: [] }, "https://ads.example", NOW));
	assert.doesNotMatch(await overview(), /left out/);
	sqlite.prepare("INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES ('2027-01-09', 1, ?, 'unlike', 1200)").run(flight);
	assert.match(await overview(), /Left out of the counts: 1,200 [^"]*look/);
});

test("a value every object has isn't one of the choices", async () => {
	const { db, creative, order, orderValues, flight, placement } = await setUp();
	const wrong: [Table, number, Values][] = [
		...["kind", "status", "payment"].map((name): [Table, number, Values] => ["orders", order, { ...orderValues, [name]: "constructor" }]),
		["creatives", creative, { format: "constructor" }],
		["placements", placement, { formats: ["constructor"] }],
		["flights", flight, { devices: ["constructor"] }],
	];
	const { version } = await everything(db);
	for (const [table, id, values] of wrong) await assert.rejects(add(db, table, values, id), JSON.stringify(values));
	await assert.rejects(
		book(
			db,
			{ sponsored: "X", desc: "X", ctatext: "X", url: "https://x.example/", kind: "constructor", starts: "2027-01-01", placements: [placement] },
			ACTOR,
			NOW,
		),
		/kind of order/,
	);
	const booking = { sponsored: "X", desc: "X", ctatext: "X", url: "https://x.example/", kind: "paid", starts: "2027-01-01", placements: [placement] };
	// An HTML ad is made and checked on its own screen first.
	for (const format of ["constructor", "html"]) await assert.rejects(book(db, { ...booking, format }, ACTOR, NOW), /Choose a text ad, an image ad or a banner/);
	assert.equal((await everything(db)).version, version);
});

test("a report shows what an ad said on each day, where its site is", async () => {
	const { sqlite, db, creative, flight, placement, site } = await setUp();
	const at = (time: string) => Date.parse(time) / 1000;
	const edit = (values: object, time: string) => save(db, "creatives", creative, { ...values }, ACTOR, at(time));
	for (const day of ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-20"]) {
		sqlite.exec(
			`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('${day}', ${placement}, ${flight}, ${site}, ${creative}, 1)`,
		);
	}
	// Still the 11th in New York.
	await edit({ desc: "Second words." }, "2027-01-12T03:00:00Z");
	// Neither its name in our own lists nor the same words again is a new wording.
	await edit({ name: "Ours", desc: "Second words." }, "2027-01-13T17:00:00Z");
	await edit({ format: "image", title: "A headline", img: `${"A".repeat(26)}.png`, alt: "A room" }, "2027-01-15T17:00:00Z");
	const said = async (from = "2027-01-01") =>
		(await report(db, { sponsor: 0, from, to: "2027-01-31" })).rows.map(({ day, message }) => `${day} ${message}`).reverse();
	const all = ["2027-01-10 Managed hosting.", "2027-01-11 Second words.", "2027-01-12 Second words.", "2027-01-20 A headline"];
	assert.deepEqual(await said(), all);
	assert.deepEqual(await said("2027-01-12"), all.slice(2));
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM creative_words").get() as { n: number }).n, 2);
	// One refused because the ad was changed since keeps nothing either.
	await assert.rejects(save(db, "creatives", creative, { title: "Late" }, ACTOR, at("2027-01-16T17:00:00Z"), 1), Outdated);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS n FROM creative_words").get() as { n: number }).n, 2);
});

test("a picture an ad uses is kept, and the refusal names the ads", async () => {
	const { db, sponsor, creative } = await setUp();
	const [main, icon] = ["A", "B"].map((letter) => `${letter.repeat(26)}.png`);
	assert.equal(await keeps(db, main), null);
	await add(db, "creatives", { format: "image", title: "Hosting that stays up", img: main, icon }, creative);
	assert.match((await keeps(db, main)) ?? "", /an ad uses it: #1 Hosting that stays up \(Northwind\)\./);
	assert.match((await keeps(db, icon)) ?? "", /#1 /);
	for (let one = 0; one < 6; one++) await add(db, "creatives", { sponsor_id: String(sponsor), format: "banner", name: `Banner ${one}`, img: main });
	assert.match((await keeps(db, main)) ?? "", /ads use it: #1 .*#5 Banner 3 \(Northwind\), and 2 more\./);
	await add(db, "creatives", { img: "", icon: "" }, creative);
	assert.equal(await keeps(db, icon), null);
	await add(db, "creatives", { dark: icon }, creative);
	assert.match((await keeps(db, icon)) ?? "", /#1 /);
});

test("a placement's height is a whole number of pixels, and none unless it is given", async () => {
	const { db, placement } = await setUp();
	const height = async () => (await everything(db)).placements[0].height;
	assert.equal(await height(), 0);
	await add(db, "placements", { height: 120 }, placement);
	await add(db, "placements", { name: "Header" }, placement);
	assert.equal(await height(), 120);
	for (const wrong of [-1, 1.5, 5000, "tall"]) await assert.rejects(add(db, "placements", { height: wrong }, placement), /whole number of pixels/);
});
