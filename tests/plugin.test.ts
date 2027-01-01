/** Flight's screens as the admin uses them: a press or a form goes in, and the next screen comes out. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { save } from "../src/flight/store.ts";
import { TOOLS } from "../src/flight/tools.ts";
import { VERSION } from "../src/flight/updates.ts";
import { add, everything, r2, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

interface Answer {
	blocks: { type: string; text?: string; block_id?: string; fields?: { action_id: string; initial_value?: unknown }[] }[];
	toast?: { type: string; message: string };
}

async function admin() {
	const records = await setUp();
	records.sqlite.exec(
		"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT)",
	);
	Object.assign(env, { FLIGHT_DB: records.db, DB: records.db, MEDIA: r2().bucket });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<Answer> };
	const send = (input: object) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request("https://ads.example/_emdash/api") });
	const visit = (page: string) => send({ type: "page_load", page });
	const press = (action_id: string, value?: unknown) => send({ type: "block_action", action_id, value });
	const submit = (action_id: string, values: object, block_id?: string) => send({ type: "form_submit", action_id, values, block_id });
	return { ...records, visit, press, submit };
}
const heading = ({ blocks }: Answer) => blocks[0].text;
/** What is on a screen, behind each of its tabs too. */
const flat = ({ blocks }: Answer): Answer["blocks"] =>
	blocks.flatMap((one) => (one as { panels?: Answer[] }).panels?.flatMap((panel) => panel.blocks) ?? [one]);
/** A record's own form on its screen. */
const form = (answer: Answer, view: string) => flat(answer).find((one) => one.type === "form" && one.block_id?.startsWith(`${view}-`));

test("every page of the menu opens, and an unknown one is the Overview", async () => {
	const { visit, press } = await admin();
	const { pages } = createPlugin().admin;
	assert.equal(pages?.length, 29);
	// Where one word needs its folder to be clear, the title says both.
	const titles: Record<string, string> = { "/test": "Test ads", "/trial": "Test bookings", "/ai": "AI apps", "/asked": "AI activity" };
	for (const { path, label } of pages ?? []) assert.equal(heading(await visit(path)), titles[path] ?? label);
	assert.equal(heading(await visit("/constructor")), "Overview");
	assert.equal(heading(await press("go:orders", { view: "nowhere" })), "Overview");
});

test("the plugin has the server's version, and a route for every tool", () => {
	const { version, routes } = createPlugin();
	assert.equal(version, VERSION);
	assert.deepEqual(Object.keys(routes ?? {}).sort(), ["admin", ...Object.keys(TOOLS).map((name) => `tools/${name}`)].sort());
});

test("a list of ads says what each did itself, not what its flights did", async () => {
	const { db, sqlite, press, sponsor, creative, flight, placement, ids } = await admin();
	const second = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Northwind",
		desc: "Boots.",
		ctatext: "See",
		url: "https://northwind.example/",
	});
	await add(db, "flights", { more: `${second}:1` }, flight);
	sqlite.exec(`
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES
			('2027-01-11', ${placement}, ${flight}, ${ids.site}, ${creative}, 100, 60, 6), ('2027-01-12', ${placement}, ${flight}, ${ids.site}, ${second}, 50, 30, 3);
		INSERT INTO ad_totals (day, placement_id, flight_id, creative_id, served, seen, clicks) VALUES
			('2027-01-11', ${placement}, ${flight}, ${second}, 40, 20, 2);
	`);
	const listed = (answer: Answer) =>
		(flat(answer) as { block_id?: string; rows?: { open: { label: string }; served: number; seen: number; clicks: number }[] }[])
			.flatMap((one) => (one.rows?.[0]?.open && "served" in one.rows[0] && one.rows.some((row) => /Boots/.test(JSON.stringify(row.open))) ? [one.rows] : []))[0]
			?.map((row) => [/Boots/.test(JSON.stringify(row.open)) ? second : creative, row.served, row.seen, row.clicks].map(Number))
			.sort((a, b) => a[0] - b[0]);
	const apart = [
		[creative, 60, 40, 4],
		[second, 90, 50, 5],
	];
	assert.deepEqual(listed(await press("go:creatives", { view: "creatives" })), apart);
	assert.deepEqual(listed(await press("go:sponsors", { view: "sponsors", id: sponsor })), apart);
	// Found alone, it still has its own, though the ad its flight names first isn't read.
	assert.deepEqual(listed(await press("go:creatives", { view: "creatives", given: { search: "boots" } })), [apart[1]]);
});

test("every record opens on its own screen", async () => {
	const { press, ids } = await admin();
	const names = { site: "Shop", placement: "Shop: Top", sponsor: "Northwind", creative: "Managed hosting.", flight: "Northwind in Shop: Top" };
	for (const [one, name] of Object.entries(names)) {
		const view = `${one}s`;
		const shown = await press(`go:${view}`, { view, id: ids[one as keyof typeof ids] });
		assert.equal(heading(shown), name);
		assert.ok(form(shown, view), view);
	}
});

test("a form saves, and one opened before a pause can't undo it", async () => {
	const { db, order, orderValues, press, submit } = await admin();
	const before = form(await press("go:orders", { view: "orders", id: order }), "orders")?.block_id;
	const paused = await press("pause", order);
	assert.equal(paused.toast?.message, "Paused everywhere it runs.");

	const late = await submit(`save:orders:${order}`, { ...orderValues, name: "Late" }, before);
	assert.equal(late.toast?.type, "error");
	const kept = (await everything(db)).orders[0];
	assert.deepEqual([kept.status, kept.name], ["paused", ""]);
	// It shows the record as it is, not what was typed over the change it missed.
	assert.equal(form(late, "orders")?.fields?.find((one) => one.action_id === "status")?.initial_value, "paused");

	const saved = await submit(`save:orders:${order}`, { ...orderValues, status: "paused", name: "In time" }, form(late, "orders")?.block_id);
	assert.deepEqual([saved.toast?.message, (await everything(db)).orders[0].name], ["Saved.", "In time"]);
	assert.equal((await press("resume", order)).toast?.message, "Running again.");
	assert.equal((await everything(db)).orders[0].status, "authorized");
});

test("a form that can't be saved stays filled in", async () => {
	const { submit, db } = await admin();
	const refused = await submit("save:sponsors:new", { name: "", website: "https://contoso.example/" });
	assert.equal(refused.toast?.type, "error");
	assert.equal(form(refused, "sponsors")?.fields?.find((one) => one.action_id === "website")?.initial_value, "https://contoso.example/");
	assert.equal((await everything(db)).sponsors.length, 1);
	const added = await submit("save:sponsors:new", { name: "Contoso", website: "https://contoso.example/" });
	assert.deepEqual([added.toast?.message, heading(added)], ["Added.", "Contoso"]);
});

test("a payment, a renewal or an answer that can't be kept stays on its record, filled in", async () => {
	const { submit, press, db, sqlite, order, creative } = await admin();
	/** A form's fields, wherever on the screen it is, and whether what it is folded into is open. */
	const inside = (answer: Answer, action: string) => {
		type Any = {
			type: string;
			default_open?: boolean;
			blocks?: Any[];
			submit?: { action_id: string };
			fields?: { action_id: string; initial_value?: unknown }[];
		};
		for (const box of flat(answer) as Any[]) {
			const found = box.blocks?.find((one) => one.submit?.action_id === action);
			if (found) return { open: box.default_open, ...Object.fromEntries((found.fields ?? []).map((one) => [one.action_id, one.initial_value])) };
		}
		assert.fail(`No form for ${action}`);
	};
	const name = heading(await press("go:orders", { view: "orders", id: order }));

	const payment = `payment:orders:${order}`;
	const typed = { amount: "a lot", day: "2027-01-09", reference: "r-7", back: true };
	const unpaid = await submit(payment, typed);
	assert.deepEqual([unpaid.toast?.type, heading(unpaid), inside(unpaid, payment)], ["error", name, { open: true, ...typed }]);
	// The order's own form has a reference too, and keeps its own.
	assert.equal(form(unpaid, "orders")?.fields?.find((one) => one.action_id === "reference")?.initial_value, "");
	assert.equal((await submit(payment, { ...typed, amount: "5", back: false })).toast?.message, "Recorded.");

	const renewal = `renew:orders:${order}`;
	const dates = { starts: "soon", held_until: "2027-02-01", free: true };
	const kept = await submit(renewal, dates);
	assert.deepEqual([kept.toast?.type, heading(kept), inside(kept, renewal)], ["error", name, { open: true, ...dates }]);
	assert.equal((await everything(db)).orders.length, 1);

	sqlite.exec(`INSERT INTO ad_answers (order_id, creative_id, at, ad, status) VALUES (${order}, ${creative}, 1, '{"desc":"Other words"}', 'new')`);
	const change = `change:leave:1:${creative}`;
	const reply = "x".repeat(5000);
	const long = await submit(change, { reply });
	assert.deepEqual([long.toast?.type, heading(long), inside(long, change)], ["error", "Managed hosting.", { open: true, reply }]);
});

test("what can't be done leaves you on the record it was about", async () => {
	const { press, order } = await admin();
	const name = heading(await press("go:orders", { view: "orders", id: order }));
	const running = await press("archive", { view: "orders", id: order });
	assert.deepEqual([running.toast?.type, heading(running)], ["error", name]);
	const gone = await press("payment-off", { id: order, payment: 99 });
	assert.equal(heading(gone), name);
});

test("a form that names no kind of record saves nothing", async () => {
	const { submit } = await admin();
	for (const action of ["save:constructor:new", "save:changes:1", "other"]) {
		const { toast } = await submit(action, { name: "x" });
		assert.equal(toast, undefined, action);
	}
});

test("what is in use can't be deleted, and what isn't can", async () => {
	const { press, submit, db, sponsor } = await admin();
	const kept = await press("delete", { view: "sponsors", id: sponsor });
	assert.deepEqual([kept.toast?.type, heading(kept)], ["error", "Northwind"]);
	await submit("save:sponsors:new", { name: "Contoso" });
	const { id } = (await everything(db)).sponsors.find((one) => one.name === "Contoso")!;
	assert.equal((await press("delete", { view: "sponsors", id })).toast?.message, "Deleted.");
	assert.deepEqual(
		(await everything(db)).sponsors.map((one) => one.name),
		["Northwind"],
	);
});

test("a preview link is made only for a page on one of the sites, and can be turned off", async () => {
	const { submit, press, db, creative } = await admin();
	assert.equal((await submit(`preview:${creative}`, { page: "https://elsewhere.example/" })).toast?.type, "error");
	const made = await submit(`preview:${creative}`, { page: "https://shop.example/about" });
	assert.match(JSON.stringify(made.blocks), /https:\/\/shop\.example\/about#flight-preview=/);
	await press("preview-off", creative);
	assert.equal((await everything(db)).creatives[0].preview_ends, 0);
});

test("a preview starts from the website the ad is booked on", async () => {
	const { db, press, sponsor, placement, flight, flightValues } = await admin();
	const site = await add(db, "sites", { name: "Weblog", domains: "blog.example", time_zone: "UTC" });
	const there = await add(db, "placements", { site_id: String(site), name: "Side" });
	const ad = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		sponsored: "Northwind",
		desc: "Boots.",
		ctatext: "Go",
		url: "https://northwind.example/",
	});
	const page = async () =>
		flat(await press("go:creatives", { view: "creatives", id: ad }))
			.flatMap((one) => (one as { blocks?: Answer["blocks"] }).blocks ?? [one])
			.flatMap((one) => one.fields ?? [])
			.find((one) => one.action_id === "page")?.initial_value;
	assert.equal(await page(), "https://shop.example/");
	await add(db, "flights", { ...flightValues, creative_id: String(ad), placement_id: String(there) }, flight);
	assert.equal(await page(), "https://blog.example/");
	assert.notEqual(there, placement);
});

test("an emptied number is gone, and what isn't sent stays", async () => {
	const { db, submit, flight, flightValues } = await admin();
	await add(db, "flights", { ...flightValues, goal: 5000, voice: 30 }, flight);
	const its = async () => (await everything(db)).flights[0];
	assert.equal((await submit(`save:flights:${flight}`, { goal: "", voice: "" })).toast?.message, "Saved.");
	assert.deepEqual([(await its()).goal, (await its()).voice], [0, 0]);
	await submit(`save:flights:${flight}`, { goal: 700 });
	await submit(`save:flights:${flight}`, { voice: 10 });
	assert.equal((await its()).goal, 700);
});

test("the Overview says when emails to the administrators are off or don't arrive", async () => {
	const { visit, sqlite } = await admin();
	const says = async () => JSON.stringify((await visit("/overview")).blocks);
	assert.match(await says(), /Emails are off, so only this screen says when an ad stops/);
	assert.doesNotMatch(await says(), /don’t arrive/);
	sqlite.exec("INSERT INTO alerts (at, next, subject, text, error) VALUES (1, 1, 'An ad stopped', '', 'Sender not allowed')");
	assert.match(await says(), /Emails to you don’t arrive.*Sender not allowed/);
	sqlite.exec("DELETE FROM flights");
	assert.doesNotMatch(await says(), /Emails are off/, "nothing is booked, so nothing can stop");
});

test("each row's button names its record", async () => {
	const { visit, db, creative } = await admin();
	await save(db, "creatives", creative, { name: "A very long name for a leaderboard" }, { name: "ada", via: "screen" }, 1);
	const buttons = async (page: string) =>
		(await visit(page)).blocks.flatMap((one) => (one as { rows?: { open: { label: string } }[] }).rows ?? []).map((row) => row.open.label);
	assert.deepEqual(await buttons("/creatives"), ["#1 A very long name for a leaderboard"]);
	assert.deepEqual(await buttons("/orders"), ["#1 Northwind, Paid"]);
	assert.deepEqual(await buttons("/flights"), ["#1 Northwind"]);
});

test("a slot to copy keeps its placement's height, and an address ad blockers stop is named", async () => {
	const { press, db, placement, site } = await admin();
	const shown = async () => JSON.stringify((await press("go:sites", { view: "sites", id: site })).blocks);
	assert.match(await shown(), /data-flight=\\"top\\"><\/div>/);
	await save(db, "placements", placement, { height: 120 }, { name: "ada", via: "screen" }, 1);
	assert.match(await shown(), /style=\\"min-height: 120px\\"/);
	// These tests' server is at ads.example.
	assert.match(await shown(), /stop addresses that start with “ads\.”/);
});

test("an order's screen has its links, to replace and turn off", async () => {
	const { press, ids } = await admin();
	const shown = async (one: Promise<Answer>) => JSON.stringify((await one).blocks);
	const key = (page: string) => /ads\.example\/results\/([a-f0-9]{32})/.exec(page)?.[1];
	const first = key(await shown(press("go:orders", { view: "orders", id: ids.order })));
	const second = key(await shown(press("link-new", { id: ids.order, kind: "results" })));
	assert.ok(first && second && first !== second);
	const off = await shown(press("link-off", { id: ids.order, kind: "results" }));
	assert.ok(key(off) === undefined && off.includes("Turn the results link on") && off.includes("ads.example/order/"));
	assert.equal((await press("link-off", { id: ids.order, kind: "results" })).toast?.type, "error");
});

test("a flight's screen adds an ad, sets its turns and takes the first one out", async () => {
	const { db, press, submit, creative, flight, sponsor } = await admin();
	const second = await save(
		db,
		"creatives",
		null,
		{ sponsor_id: sponsor, sponsored: "Northwind", desc: "Two.", ctatext: "Go", url: "https://northwind.example/2" },
		{ name: "a", via: "screen" },
		1,
	);
	const turns = async () => {
		const { creative_id: one, turns: often, more } = (await everything(db)).flights[0];
		return [one, often, more];
	};
	assert.ok(JSON.stringify(await press("go:flights", { view: "flights", id: flight })).includes("Add another ad"));
	const added = await submit(`ads:flights:${flight}`, { add: String(second), add_turns: 1 });
	assert.equal(added.toast?.message, "Saved.");
	assert.deepEqual(await turns(), [creative, 1, `${second}:1`]);
	await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 3, [`ad_${second}`]: 2 });
	assert.deepEqual(await turns(), [creative, 3, `${second}:2`]);
	const none = await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 0, [`ad_${second}`]: 0 });
	assert.deepEqual([none.toast?.type, heading(none)], ["error", "Northwind in Shop: Top"]);
	// An emptied field is no 0.
	const emptied = await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: "", [`ad_${second}`]: 2 });
	assert.match(emptied.toast?.message ?? "", /0 takes it out/);
	assert.deepEqual(await turns(), [creative, 3, `${second}:2`]);
	await submit(`ads:flights:${flight}`, { [`ad_${creative}`]: 0, [`ad_${second}`]: 2 });
	assert.deepEqual(await turns(), [second, 1, ""]);
});

test("a change a sponsor asks for is on the overview, the deals and its order, and is answered there", async () => {
	const { db, press, submit, sqlite, order, flight } = await admin();
	sqlite.exec(`UPDATE flights SET voice = 40 WHERE id = ${flight}; UPDATE orders SET ends = '' WHERE id = ${order};
		INSERT INTO order_changes (order_id, at, kind, voice, was, price, currency, status) VALUES (${order}, 1, 'share', 60, 40, 10000, 'USD', 'new')`);
	assert.match(JSON.stringify(await press("go:overview", { view: "overview" })), /A sponsor asks to change their booking/);
	assert.match(JSON.stringify(await press("go:deals", { view: "deals" })), /asked to change the booking/);
	const shown = JSON.stringify(await press("go:orders", { view: "orders", id: order }));
	assert.match(shown, /60% of the views instead of 40%/);
	assert.match(shown, /"initial_value":"100\.00"/);
	const use = `amend:use:${order}:1`;
	const wrong = await submit(use, { price: "lots", reply: "Fine by us" });
	assert.deepEqual([wrong.toast?.type, /"initial_value":"lots"/.test(JSON.stringify(wrong))], ["error", true]);
	assert.match(JSON.stringify(wrong), /Fine by us/);
	const done = await submit(use, { price: "-80", reply: "Fine by us" });
	assert.equal(done.toast?.type, "success");
	const all = await everything(db);
	assert.deepEqual([all.flights[0].voice, all.orders[0].amount, all.orders[0].credited], [60, 125050, 8000]);
	assert.ok(!JSON.stringify(done).includes("asks for a change"));
});

test("a record with a lot to it is in tabs, its form under Settings, and a button can open one", async () => {
	const { press, ids } = await admin();
	type Tabs = { type: string; default_tab?: number; panels: { label: string; blocks: Answer["blocks"] }[] };
	const tabs = async (view: string, id: number, tab?: string) =>
		(await press(`go:${view}`, { view, id, tab })).blocks.find((one) => one.type === "tab") as unknown as Tabs;
	for (const [view, id] of [
		["orders", ids.order],
		["sites", ids.site],
		["placements", ids.placement],
		["sponsors", ids.sponsor],
		["flights", ids.flight],
		["creatives", ids.creative],
	] as [string, number][]) {
		const { panels, default_tab } = await tabs(view, id);
		const names = panels.map((one) => one.label);
		assert.equal(new Set(names).size, names.length, view);
		assert.ok(!default_tab, `${view} opens on its first tab`);
		const its = panels.filter((one) => JSON.stringify(one.blocks).includes(`"${view}-${id}-`));
		assert.deepEqual(
			its.map((one) => one.label),
			["Settings"],
			view,
		);
		assert.equal(names.at(-1), "Notes and changes");
		assert.match(JSON.stringify(panels.at(-1)), /"delete"/);
		assert.ok(
			panels.every((one) => one.blocks.length > 0),
			"no tab is empty",
		);
	}
	const { panels, default_tab } = await tabs("sites", ids.site, "Settings");
	assert.equal(panels[default_tab ?? 0].label, "Settings");
	assert.ok(!(await tabs("sites", ids.site, "Nowhere")).default_tab);
});

test("the Deals screen opens on the board, then on what waits, where not everything does", async () => {
	const { db, press, sqlite } = await admin();
	const labels = async () => {
		const tab = (await press("go:deals", { view: "deals" })).blocks.find((one) => one.type === "tab") as unknown as { panels: { label: string }[] } | undefined;
		return tab?.panels.map((one) => one.label) ?? [];
	};
	const [order] = (await everything(db)).orders;
	assert.ok(!(await labels()).some((one) => one.startsWith("Waits")), "one list says it all");
	sqlite.exec(
		`INSERT INTO orders (sponsor_id, name, kind, status, starts, ends) VALUES (${order.sponsor_id}, 'Held', 'paid', 'draft', '2026-01-01', '2099-01-01')`,
	);
	assert.deepEqual((await labels()).slice(0, 3), ["Board", "Waits for you: 1", "Open: 2"]);
});

test("a payment that is sent twice at once is recorded once, and what was typed stays", async () => {
	const { db, order, press, submit, orderValues } = await admin();
	await save(db, "orders", order, { ...orderValues, status: "draft", prepaid: true, amount: "100" }, { name: "Ada", via: "screen" }, 1);
	const all = (answer: Answer): Answer["blocks"] => flat(answer).flatMap((one) => [one, ...all({ blocks: (one as Partial<Answer>).blocks ?? [] })]);
	const box = (answer: Answer) => all(answer).find((one) => one.type === "form" && one.block_id?.startsWith("payment-"));
	const drawn = box(await press("go:orders", { view: "orders", id: order }))?.block_id;
	const values = { amount: "50", day: "2027-01-10", reference: "" };
	const answers = await Promise.all([1, 2].map(() => submit(`payment:orders:${order}`, values, drawn)));
	const now = async () => (await everything(db)).orders[0];
	assert.deepEqual([(await now()).received, (await now()).status], [5000, "draft"]);
	assert.deepEqual(answers.map((one) => one.toast?.type).sort(), ["error", "success"]);
	const late = answers.find((one) => one.toast?.type === "error") as Answer;
	assert.match(late.toast?.message ?? "", /changed since you opened it.*Look under Payments/);
	assert.equal(box(late)?.fields?.find((one) => one.action_id === "amount")?.initial_value, "50");
	// Another one like it, from the form as it is now, is a second payment.
	assert.equal((await submit(`payment:orders:${order}`, values, box(late)?.block_id)).toast?.message, "Recorded.");
	assert.deepEqual([(await now()).received, (await now()).status], [10000, "authorized"]);
});

test("topics that were ticked join a site's list, and keep what is on it", async () => {
	const { db, submit, ids } = await admin();
	await add(db, "sites", { pages: "/blog/* Blog\ntopic:bread Bread" }, ids.site);
	const { toast } = await submit(`topics:sites:${ids.site}`, { topics: ["topic:rye-bread Rye bread", "topic:cake Cake"] });
	assert.equal(toast?.type, "success");
	assert.deepEqual(
		(await everything(db)).sites[0].pages.map((one) => [one.key, one.name]),
		[
			["/blog/*", "Blog"],
			["topic:bread", "Bread"],
			["topic:rye-bread", "Rye bread"],
			["topic:cake", "Cake"],
		],
	);
	assert.equal((await submit(`topics:sites:${ids.site}`, { topics: [] })).toast?.type, "error");
	const refused = await submit(`tags:sites:${ids.site}`, { page: "https://elsewhere.example/" });
	assert.match(JSON.stringify(refused.blocks), /The page couldn’t be read/);
});

test("a website's own rules are saved on its page, where a mistake keeps what was typed", async () => {
	const { submit, press, site, db, sqlite } = await admin();
	await add(db, "sites", { name: "Blog", key: "blog", domains: "blog.example", time_zone: "UTC" });
	const kept = () =>
		sqlite
			.prepare("SELECT site_id FROM traffic_rules ORDER BY site_id")
			.all()
			.map((one) => one.site_id);
	assert.equal(heading(await submit("traffic:0", { hosting: "count" })), "Traffic");
	assert.equal(heading(await submit(`traffic:${site}`, { hosting: "none" })), "Traffic on Shop");
	assert.deepEqual(kept(), [0, site]);
	const wrong = await submit(`traffic:${site}`, { addresses: "nowhere" });
	assert.deepEqual([heading(wrong), wrong.toast?.type], ["Traffic on Shop", "error"]);
	assert.match(JSON.stringify(wrong), /"initial_value":"nowhere"/);
	const all = await submit("traffic:0", { addresses: "nowhere" });
	assert.deepEqual([heading(all), all.toast?.type], ["Traffic", "error"]);
	await press("traffic-drop", site);
	assert.deepEqual(kept(), [0]);
	// One that can't be done says why, on the page it was pressed on.
	const again = await press("traffic-drop", "gone");
	assert.deepEqual([heading(again), again.toast?.type], ["Traffic", "error"]);
	for (const action of ["take-out", "are-readers"]) {
		const gone = await press(action, { id: 999, placement: 1 });
		assert.deepEqual([heading(gone), gone.toast?.type], ["Reports", "error"], action);
	}
});
