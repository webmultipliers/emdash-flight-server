/**
 * Whether a server can really go back: fills a database with this version,
 * starts the oldest version a server can go back to (`BACK_TO` in
 * src/flight/updates.ts) on a copy of it, and compares what both show, count
 * and choose. Then this version reads what the old one wrote.
 *
 *     pnpm back            # to BACK_TO
 *     pnpm back 0.95.0     # to another version
 *
 * It needs the versions' tags. A difference isn't always a fault: a fix since
 * then can be meant to change a number. So it says each one, for someone to judge.
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const SELF = fileURLToPath(import.meta.url);
/** The tests' own day, so that the same records are live each time. */
const NOW = Date.parse("2027-01-10T17:00:00Z") / 1000;
const DAY = 86400;

/** One of a version's files. Its own tests know how to open a database. */
const from = (root) => (path) => import(pathToFileURL(join(root, path)).href);

async function open(root, file) {
	const get = from(root);
	const { env } = await get("tests/platform.ts");
	const { d1, storage } = await get("tests/helpers.ts");
	const sqlite = new DatabaseSync(file);
	const db = d1(sqlite);
	const { library, bucket } = storage();
	const limit = { limit: async () => ({ success: true }) };
	Object.assign(env, { FLIGHT_DB: db, DB: library, MEDIA: bucket, FLIGHT_LIMIT: limit, FLIGHT_CROWD: limit, SETUP_LIMIT: limit });
	return { get, db, sqlite, env };
}

/** The same numbers in the same order for both versions. */
function numbers() {
	let so = 7;
	return () => {
		so = (so * 48271) % 2147483647;
		return so / 2147483647;
	};
}

/** Readers of the first site, for some of the things a flight can be for. */
const READERS = [
	{},
	{ device: "phone", country: "US" },
	{ device: "desktop", country: "DE", keys: ["/blog/*"] },
	{ country: "FR", visit: { language: "fr" } },
	{ keys: ["topic:bread"], visit: { source: "search" }, country: "US" },
];
const ORIGIN = "https://shop.example";

async function visits(decide, db, times, now, use) {
	const random = numbers();
	for (let one = 0; one < times; one++) {
		const { country = "", ...reader } = READERS[one % READERS.length];
		const question = { v: 1, site: "shop", placements: [{ id: "top" }, { id: "side" }, { id: "last" }], ...reader };
		await use(await decide(db, question, ORIGIN, now, undefined, random, false, country), one);
	}
}

/** One of everything that is sold, counted or owed, made as a person makes it. */
async function fill({ get, db, sqlite }) {
	const { save } = await get("src/flight/store.ts");
	const { KINDS_OF_AD, exampleOf } = await get("src/flight/formats.ts");
	const { recordPayment, splitOrder } = await get("src/flight/billing.ts");
	const { giveCredit, useCredit } = await get("src/flight/credits.ts");
	const { decide } = await get("src/flight/decide.ts");
	const { count } = await get("src/flight/count.ts");
	const { closeMonths } = await get("src/flight/earned.ts");
	const { sumUp } = await get("src/flight/sums.ts");
	const { writeNotice } = await get("src/flight/political.ts");
	const actor = { name: "ada@example.com", via: "screen" };
	const add = (table, values, now = NOW - 40 * DAY) => save(db, table, null, values, actor, now);
	const formats = Object.keys(KINDS_OF_AD).join(",");
	const site = await add("sites", {
		name: "Shop",
		key: "shop",
		domains: "shop.example",
		time_zone: "America/New_York",
		pages: "/blog/* = Blog\ntopic:bread = Bread",
		why: true,
		timing: true,
		selling: true,
		listing: true,
		share_image: "01ARZ3NDEKTSV4RRFFQ69G5FAV.png",
	});
	const other = await add("sites", { name: "Tienda", key: "tienda", domains: "tienda.example", time_zone: "Europe/Madrid", language: "es" });
	const letter = await add("emails", { name: "Letter", key: "letter", sold_with: String(site), time_zone: "America/New_York" });
	const spot = (name, more = {}, at = site) => add("placements", { site_id: at, name, key: name.toLowerCase(), formats, sizes: "300x250", ...more });
	const [top, side, last, mail] = [
		await spot("Top"),
		await spot("Side", { fill_1: "house" }),
		await spot("Last", { fill_1: "affiliate", fill_2: "house", fill_3: "thanks" }),
		await spot("Mail", { position: "email", formats: "image", sizes: "600x200" }, letter),
	];
	const far = await spot("Arriba", {}, other);
	const days = { starts: "2026-12-01", ends: "2027-02-28" };
	const sold = async (name, order, flights, ad = exampleOf("text")) => {
		const sponsor = await add("sponsors", { name, website: `https://${name.toLowerCase()}.example/`, contact: `${name}@example.com`, listed: true });
		const creative = await add("creatives", { ...ad, sponsor_id: sponsor, sponsored: name });
		const id = await add("orders", { sponsor_id: sponsor, name, kind: "paid", status: "authorized", currency: "USD", ...days, ...order });
		const made = [];
		for (const one of flights) made.push(await add("flights", { order_id: id, creative_id: creative, placement_id: top, tier: "paid", ...days, ...one }));
		return { sponsor, creative, id, flights: made };
	};
	const half = await sold("Half", { amount: "900" }, [{ tier: "exclusive", voice: "50" }]);
	const extra = await add("creatives", { ...exampleOf("image"), sponsor_id: half.sponsor });
	await save(db, "flights", half.flights[0], { more: `${extra}:2` }, actor, NOW - 39 * DAY);
	await sold("Goal", { amount: "300" }, [{ share: 2, goal: "5000" }]);
	await sold("Aimed", { amount: "300" }, [
		{ share: 3, countries: "US" },
		{ placement_id: side, pages: "/blog/*" },
		{ placement_id: side, languages: "fr" },
		{ placement_id: last, devices: "phone" },
		{ placement_id: last, sources: ["search"] },
	]);
	await sold("Hours", { amount: "120" }, [{ placement_id: side, weekdays: "mon,sun", hours: "9-17" }]);
	await sold("Whole", { amount: "400", whole: true }, [{ tier: "exclusive", voice: "10" }]);
	await sold("Owners", { kind: "house" }, [
		{ tier: "house", placement_id: side },
		{ tier: "house", placement_id: last },
	]);
	const notice = writeNotice({
		...{ sponsor: "Trees", email: "office@trees.example", address: "1 Main Street", money: "private", origin: "inside" },
		...{ method: "A fixed price", about: "City council election", report: "ads@shop.example" },
	});
	await sold("Trees", { amount: "300", political: true, notice }, [{ placement_id: last }]);
	await sold("Lejos", { amount: "200", currency: "EUR" }, [{ placement_id: far, tier: "exclusive", voice: "100" }]);
	for (const [at, format] of Object.keys(KINDS_OF_AD).entries())
		await sold(`Kind${at}`, { kind: "comp" }, [{ placement_id: last }], exampleOf(format)).catch((error) => console.error(`  ${format}: ${error.message}`));
	const parts = await sold("Parts", { amount: "600" }, [{ placement_id: side }]);
	await splitOrder(db, parts.id, { first: "2026-12-01", many: "3" }, actor, NOW - 38 * DAY).catch((error) => console.error("  parts:", error.message));
	await recordPayment(db, parts.id, { amount: "200", day: "2026-12-01" }, actor, NOW - 37 * DAY);
	await recordPayment(db, half.id, { amount: "500", day: "2026-12-02" }, actor, NOW - 37 * DAY);
	await recordPayment(db, half.id, { amount: "50", day: "2026-12-03", back: true }, actor, NOW - 37 * DAY);
	await giveCredit(db, { sponsor: half.sponsor }, { amount: "100", currency: "USD", why: "Sorry", ends: "2027-06-30" }, actor, NOW - 36 * DAY);
	await useCredit(db, half.id, "60", actor, NOW - 36 * DAY);
	const gone = await sold("Gone", { amount: "300" }, [{ placement_id: side }]);
	await recordPayment(db, gone.id, { amount: "100", day: "2026-12-05" }, actor, NOW - 35 * DAY);
	await save(db, "orders", gone.id, { status: "cancelled" }, actor, NOW - 20 * DAY);
	await add("mentions", { order_id: half.id, kind: "post", site_id: site, name: "A post", day: "2026-12-20", link: "https://half.example/post" });
	const week = await add("packages", {
		site_id: site,
		name: "A week",
		placements: String(top),
		days: "7",
		voice: "25",
		amount: "150",
		currency: "USD",
		enabled: true,
	});
	// Sold on both websites, and on the entire network.
	const priced = { days: "7", voice: "10", amount: "150", currency: "USD", enabled: true };
	await add("packages", { name: "Both", placements: [String(side), String(far)], ...priced });
	await add("packages", { name: "Everywhere", network: "text", ...priced });
	const wide = await sold("Everywhere", { amount: "500", network: true }, [{ placement_id: side }, { placement_id: far }]);
	const joined = await add("flights", { order_id: wide.id, creative_id: wide.creative, placement_id: last, tier: "paid", pays: "free", ...days });
	sqlite.prepare("UPDATE flights SET joined = 1 WHERE id = ?").run(joined);
	await add("codes", { site_id: site, code: "BREAD", percent: "10" }).catch(() => {});
	await add("prospects", { site_id: site, name: "Maybe" });
	await add("prospects", { site_id: site, name: "No", step: "lost", touched: "2027-01-05" });
	// A proposal that was accepted, and visits of the pages for sponsors.
	const { propose } = await get("src/flight/proposals.ts");
	const { addVisit } = await get("src/flight/visits.ts");
	await propose(db, "packages", week, { sponsor: "Yes", starts: "2027-02-01", ends: "2027-02-10" }, actor, NOW);
	sqlite.prepare("UPDATE proposals SET accepted = ?").run(NOW);
	await addVisit(db, "shop", "offer", "opened", NOW);

	sqlite.exec(`INSERT INTO traffic_rules (site_id, rules) VALUES (0, '{"hosting":"count"}')`);
	for (const back of [12, 5, 1, 0]) {
		const now = NOW - back * DAY;
		await visits(decide, db, 150, now, async (answer, one) => {
			for (const shown of answer.placements)
				if (shown.token)
					await count(db, { v: 1, token: shown.token, events: one % 7 ? ["served", "seen"] : ["served", "seen", "click"], time: 4 }, ORIGIN, now + 5);
		});
	}
	// Two weeks of readers in one placement, and then a program there, which is taken out of the counts.
	const hour = Math.floor(NOW / 3600) - 3;
	const { judgeCrowds, say } = await get("src/flight/judged.ts");
	const usual = sqlite.prepare("INSERT INTO crowds (placement_id, hour, came, crowd) VALUES (?, ?, ?, ?)");
	for (let ago = 1; ago <= 336; ago++)
		usual.run(
			top,
			hour - ago,
			27 + 3 * ((ago % 4) + (ago % 3)),
			JSON.stringify([701, 702, 703].map((network) => [network, 4, 5 + (ago % 4), 3, 4 + (ago % 3)])),
		);
	await visits(decide, db, 100, hour * 3600 + 60, async (answer) => {
		const { token } = answer.placements[0];
		if (token) await count(db, { v: 1, token, events: ["served", "seen", "click"] }, ORIGIN, hour * 3600 + 65, false, 16509);
	});
	await judgeCrowds(db, (hour + 2) * 3600);
	if (sqlite.prepare("SELECT COUNT(*) AS n FROM set_aside").get().n !== 1)
		throw new Error("Nothing was flagged, so nothing says what an older version makes of it.");
	await say(db, sqlite.prepare("SELECT id FROM set_aside").get().id, "out", actor, NOW);
	await closeMonths(db, NOW);
	await sumUp(db, NOW);
	return { mail, orders: sqlite.prepare("SELECT COUNT(*) AS n FROM orders").get().n };
}

/** What a version shows, counts and chooses with what is in the database. */
async function look({ get, db, sqlite, env }, name) {
	const { everything } = await get("tests/helpers.ts");
	const { standing } = await get("src/flight/store.ts");
	const { report } = await get("src/flight/report.ts");
	const { earned } = await get("src/flight/earned.ts");
	const { owing } = await get("src/flight/orders.ts");
	const { decide } = await get("src/flight/decide.ts");
	const { count } = await get("src/flight/count.ts");
	const { createPlugin } = await get("src/flight/plugin.ts");
	const { PAGES } = await get("src/flight/places.ts");
	const { handleFlight } = await get("src/flight/router.ts");
	const { linksOf } = await get("src/flight/links.ts");
	const { save } = await get("src/flight/store.ts");
	const { recordPayment } = await get("src/flight/billing.ts");
	const { trigger } = await get("src/flight/trigger.ts");
	const said = {};
	const all = await everything(db);
	for (const one of all.flights) {
		const { state, problems } = standing(one, all, NOW);
		said[`flight ${one.id}`] = [state, ...problems];
	}
	for (const one of all.orders) {
		const { state, paid, owed, now, due } = owing(one, "2027-01-10");
		said[`owed on order ${one.id}`] = [state, paid, owed, now, due];
	}
	const { rows } = await report(db, { sponsor: 0, from: "2026-12-01", to: "2027-01-31" });
	for (const one of rows) said[`report ${one.day} ${one.placement} ad ${one.creative_id}`] = [one.served, one.seen, one.clicks];
	const { months, corrections } = await earned(db, { sponsor: 0, to: "2027-01-10" }, NOW);
	for (const one of months) said[`earned ${one.month} ${one.currency}`] = [one.own, one.changed];
	said.corrections = corrections.length;

	// Who wins, and that a showing counts once.
	const won = {};
	const sums = () => sqlite.prepare("SELECT SUM(served) AS served, SUM(seen) AS seen FROM totals").get();
	const before = sums();
	let counted = 0;
	await visits(decide, db, 400, NOW + 60, async (answer) => {
		for (const [at, { token = "" }] of (answer?.placements ?? []).entries()) {
			// A token names its flight and ad after its site and placement (tokens.ts).
			const which = `placement ${at + 1}, ${token ? `flight and ad ${token.split(".").slice(2, 4).join(" and ")}` : "nothing"}`;
			won[which] = (won[which] ?? 0) + 1;
			if (!token || counted >= 50) continue;
			counted++;
			const message = { v: 1, token, events: ["served", "seen"] };
			await count(db, message, ORIGIN, NOW + 65);
			await count(db, message, ORIGIN, NOW + 66);
		}
	});
	for (const [which, times] of Object.entries(won)) said[`chosen: ${which}`] = times;
	said.counted = [sums().served - before.served, sums().seen - before.seen];

	// Every screen and every public page opens.
	const route = createPlugin().routes.admin;
	const send = (input) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	const opened = async (view, id) => {
		try {
			const { blocks } = await send({ type: "block_action", action_id: `go:${view}`, value: { view, id } });
			return blocks.length > 0 ? "opens" : "is empty";
		} catch (error) {
			return String(error);
		}
	};
	for (const { view } of PAGES) said[`screen ${view}`] = await opened(view);
	for (const view of ["sponsors", "creatives", "orders", "flights", "placements", "sites"])
		for (const { id } of sqlite.prepare(`SELECT id FROM ${view}`).all()) said[`screen ${view} ${id}`] = await opened(view, id);
	const page = async (path) => (await handleFlight(new Request(`https://ads.example${path}`), env)).status;
	for (const path of ["/shop/flight.js", "/tienda/flight.js", "/shop/sponsor", "/shop/sponsors"]) said[`page ${path}`] = await page(path);
	for (const { id } of all.orders)
		for (const [kind, key] of Object.entries(await linksOf(db, id).catch(() => ({}))))
			if (/^[a-f0-9]{32}$/.test(String(key))) said[`page ${kind} of order ${id}`] = await page(`/${kind}/${key}`);

	// It writes too, and its jobs run.
	const actor = { name: `${name}@example.com`, via: "screen" };
	await save(db, "sponsors", null, { name: `Made by ${name}` }, actor, NOW);
	await recordPayment(db, all.orders[0].id, { amount: "25", day: "2027-01-10", reference: name }, actor, NOW);
	for (let minute = 0; minute < 60; minute++) await Promise.all(trigger(db, env.MEDIA, Math.floor(NOW / 3600) * 3600 + minute * 60, async () => {}));
	said.jobs = sqlite
		.prepare("SELECT name, error FROM jobs WHERE error <> '' ORDER BY name")
		.all()
		.map((one) => `${one.name}: ${one.error}`);
	return said;
}

/** One version, in a process of its own: both have modules of the same names, and what they keep between requests. */
async function child(root, file, what, answer) {
	mock.timers.enable({ apis: ["Date"], now: NOW * 1000 });
	const at = await open(root, file);
	const said = what === "fill" ? await fill(at) : await look(at, what);
	writeFileSync(answer, JSON.stringify(said));
}

function compare(here, there) {
	const wrong = [];
	for (const key of [...new Set([...Object.keys(here), ...Object.keys(there)])]) {
		const [now, then] = [here, there].map((one) => JSON.stringify(one[key]) ?? "nothing");
		if (now === then) continue;
		console.log(`DIFFERS  ${key}: ${now} here, ${then} there`);
		wrong.push(key);
	}
	return wrong;
}

function main() {
	const version = process.argv[2] ?? /export const BACK_TO = "([\d.]+)"/.exec(readFileSync(join(HERE, "src/flight/updates.ts"), "utf8"))[1];
	const dir = mkdtempSync(join(tmpdir(), "flight-back-"));
	try {
		const old = join(dir, "old");
		mkdirSync(old);
		execFileSync("tar", ["x", "-C", old], { input: execFileSync("git", ["archive", `v${version}`], { cwd: HERE, maxBuffer: 1e9 }) });
		symlinkSync(join(HERE, "node_modules"), join(old, "node_modules"));
		const run = (root, file, what) => {
			const answer = join(dir, `${what}.json`);
			execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", SELF, "--child", root, file, what, answer], { stdio: "inherit", cwd: root });
			return JSON.parse(readFileSync(answer, "utf8"));
		};
		const [full, here, there] = ["full", "here", "there"].map((one) => join(dir, `${one}.sqlite`));
		console.log(`${run(HERE, full, "fill").orders} orders made with this version.`);
		copyFileSync(full, here);
		copyFileSync(full, there);
		const wrong = compare(run(HERE, here, "this"), run(old, there, `v${version}`));
		// And forward again, with what the old one wrote since.
		const again = run(HERE, there, "again");
		const failed = Object.entries(again).filter(
			([key, said]) => (/^screen/.test(key) && said !== "opens") || (/^page/.test(key) && said !== 200) || (key === "jobs" && said.length > 0),
		);
		for (const [key, said] of failed) console.log(`AFTERWARDS  ${key}: ${JSON.stringify(said)}`);
		console.log(wrong.length + failed.length === 0 ? `${version} shows, counts and chooses the same.` : `${wrong.length + failed.length} differences.`);
		process.exitCode = wrong.length + failed.length === 0 ? 0 : 1;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

if (process.argv[2] === "--child") await child(...process.argv.slice(3));
else main();
