/** Templates: what is kept of a record, what they fill in, and a file from one server on another. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { coded } from "../src/flight/html.ts";
import { sendLetter } from "../src/flight/letters.ts";
import { fill, keepTemplate, readTemplates, saveTemplate, STARTS, takeTemplate, templateFile, templatesOf, tidyTemplates } from "../src/flight/templates.ts";
import { save } from "../src/flight/store.ts";
import { ACTOR, add, everything, NOW, setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");
const bytes = (text: string) => new TextEncoder().encode(text);
const USERS = "CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT)";
const MEDIA =
	"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT)";

/** The admin of a server, with one administrator. */
async function server() {
	const records = await setUp();
	records.sqlite.exec(`${USERS}; ${MEDIA}`);
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: object[]; toast?: { type: string; message: string } }>;
	};
	const send = async (input: object) => {
		Object.assign(env, { FLIGHT_DB: records.db, DB: records.db });
		const answer = await route.handler({
			input,
			user: { id: "ada", role: 50, email: "ada@example.com" },
			request: new Request("https://ads.example/_emdash/api"),
		});
		return { said: JSON.stringify(answer.blocks), toast: answer.toast, blocks: answer.blocks };
	};
	return {
		...records,
		visit: (view: string, id?: number | "new", given?: object) => send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } }),
		press: (action_id: string, value?: unknown) => send({ type: "block_action", action_id, value }),
		submit: (action_id: string, values: object) => send({ type: "form_submit", action_id, values }),
	};
}

/** What a form on a screen would send as it is. */
function formOf(blocks: object[], action: string): Record<string, unknown> {
	const forms: { fields: { action_id: string; initial_value?: unknown }[]; submit: { action_id: string } }[] = [];
	JSON.parse(JSON.stringify(blocks), (_, value) => {
		if (value?.type === "form") forms.push(value);
		return value;
	});
	const form = forms.find((one) => one.submit.action_id === action);
	assert.ok(form, action);
	return Object.fromEntries(form.fields.map((one) => [one.action_id, one.initial_value]));
}

test("templates of one server start a package and an ad on another, and nothing goes live by itself", async () => {
	const [here, there] = [await server(), await server()];
	const spot = (await everything(here.db)).placements[0];
	const packaged = await add(here.db, "packages", {
		...{ name: "A month up top", about: "Every page.", placements: [String(spot.id)], voice: 40, days: 28, amount: "750.00", currency: "EUR" },
		...{ seasons: "December +25%", prepaid: true, offers_until: "2027-03-01", enabled: true },
	});
	const html = '<a href="{{click}}"><img src="https://cdn.example/a.png"></a>';
	const ad = await add(
		here.db,
		"creatives",
		await coded(
			here.db,
			null,
			{
				sponsor_id: String(here.sponsor),
				format: "html",
				name: "Coded",
				sponsored: "Northwind",
				alt: "Boots",
				url: "https://northwind.example/",
				size: "300x250",
				html,
				labels: "secret tag",
			},
			NOW,
		),
	);
	const kept = await here.press("template-keep", { view: "packages", id: packaged });
	assert.match(kept.said, /A month up top/);
	assert.equal(kept.toast?.type, "success");
	await here.press("template-keep", { view: "creatives", id: ad });

	const { text } = await templateFile(here.db, 0);
	assert.doesNotMatch(text, /secret tag|offers_until|sponsor_id|site_id/);
	const before = await everything(there.db);
	assert.equal(await readTemplates(there.db, bytes(text), ACTOR, NOW), 2);
	const [mine, other] = await templatesOf(there.db);
	assert.deepEqual([mine.waits, other.waits, mine.kind], [1, 1, "creatives"]);

	// It is read first: where it leads, what it loads and its code. Until then nothing starts from it.
	const shown = await there.visit("templates", mine.id);
	for (const has of [/"value":"https:\/\/northwind\.example\/"/, /loads from cdn\.example/, /\{\{click\}\}/, /Keep it/]) assert.match(shown.said, has);
	assert.doesNotMatch((await there.visit("creatives", "new", { template: String(mine.id) })).said, /northwind\.example/);
	for (const one of [mine, other]) assert.match((await there.press("template-take", one.id)).toast?.message ?? "", /start from it/);

	const filled = await there.visit("packages", "new", { template: String(other.id) });
	assert.match(filled.said, /“A month up top” is in the form\. Nothing is saved yet/);
	const values = formOf(filled.blocks, "save:packages:new");
	assert.deepEqual(
		[values.name, values.amount, values.currency, values.voice, values.days, values.prepaid, values.offers_until],
		["A month up top", "750.00", "EUR", 40, 28, true, ""],
	);
	assert.deepEqual(values.placements, [String(before.placements[0].id)], "the placement with the same key");
	const after = await everything(there.db);
	assert.deepEqual([after.packages, after.creatives, after.flights], [before.packages, before.creatives, before.flights]);
	assert.equal((await there.submit("save:packages:new", values)).toast?.message, "Added.");

	const form = formOf((await there.visit("creatives", "new", { template: String(mine.id) })).blocks, "save:creatives:new");
	assert.deepEqual([form.html, form.size], [html, "300x250"]);
	assert.equal((await there.submit("save:creatives:new", form)).toast?.message, "Added.");
	const made = (await everything(there.db)).creatives.find((one) => one.format === "html");
	assert.match(made?.code ?? "", /[a-f0-9]{32}$/);
});

test("a file is checked like a form, and a bad one keeps nothing", async () => {
	const { db } = await setUp();
	const file = (...templates: object[]) => bytes(JSON.stringify({ "flight-templates": 1, templates }));
	const refused = (said: RegExp, some: Uint8Array) => assert.rejects(() => readTemplates(db, some, ACTOR, NOW), said);
	await refused(/no templates in it/, bytes("not a file"));
	await refused(/no templates in it/, bytes("null"));
	await refused(/no templates in it/, bytes('{"templates":[{}]}'));
	await refused(/no templates in it/, file());
	await refused(/kind this server doesn’t know/, file({ kind: "orders", name: "One", values: {} }));
	await refused(/kind this server doesn’t know/, file(null as unknown as object));
	await refused(
		/Template 2 in the file can’t be used\. The days must be/,
		file({ kind: "terms", name: "T", values: { terms: "Pay first." } }, { kind: "packages", name: "P", values: { days: 900 } }),
	);
	await refused(/needs a name/, file({ kind: "terms", name: " ", values: { terms: "Pay first." } }));
	await refused(/over 20,000/, file({ kind: "terms", name: "T", values: { terms: "x".repeat(20_001) } }));
	await refused(/HTML is over/, file({ kind: "creatives", name: "T", values: { format: "html", html: "x".repeat(500_001) } }));
	await refused(/doesn’t write/, file({ kind: "email", name: "T", values: { for: "pay", subject: "Pay", text: "Now" } }));
	assert.equal((await templatesOf(db)).length, 0);
	// What it has beside its form's fields is dropped, and a picture's key too: that is of another library.
	const key = `${"A".repeat(26)}.png`;
	await readTemplates(
		db,
		file({
			kind: "creatives",
			name: "T",
			values: { format: "image", img: key, card_2_img: key, code: "a".repeat(32), sponsor_id: 1, needs: "x", found: "y", title: "Hi", desc: { a: 1 } },
		}),
		ACTOR,
		NOW,
	);
	const [{ id }] = await templatesOf(db);
	assert.deepEqual((await templatesOf(db, id))[0].values, { format: "image", title: "Hi" });
	await tidyTemplates(db, NOW + 6 * 86400);
	assert.equal((await templatesOf(db)).length, 1);
	await tidyTemplates(db, NOW + 8 * 86400);
	assert.equal((await templatesOf(db)).length, 0);
});

test("the words of an email never take one sponsor's link to another", async () => {
	const { db, sqlite, order, site, visit, submit, press, sponsor } = await server();
	const link = (key: string) => `https://ads.example/order/${key}`;
	const letter = (id: number, kind: string, text: string) =>
		sqlite
			.prepare(
				"INSERT INTO letters (id, key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES (?, ?, ?, ?, ?, unixepoch(), 'a@example.com', 'Your ad on Shop is live', ?, 'failed', 0)",
			)
			.run(id, `k${id}`, kind, order, site, text);
	letter(1, "live", `Hi Northwind,\n\nWe love having you. Your page:\n${link("aaa")}.\n\nShop`);
	letter(2, "live", `Hello,\n\nYour page:\n${link("bbb")}`);
	letter(3, "live", "Hello, without a link.");
	letter(4, "pay", "$750 is due.");
	const all = await everything(db);
	const [name, shop] = [all.sponsors.find((one) => one.id === sponsor)?.name, all.sites[0].name];
	assert.deepEqual([name, shop], ["Northwind", "Shop"]);
	assert.match((await press("template-keep", { view: "letters", id: 4 })).toast?.message ?? "", /numbers of its own/);
	assert.doesNotMatch((await visit("letters", 4)).said, /as a template/);
	const kept = await press("template-keep", { view: "letters", id: 1 });
	assert.match(kept.said, /Hi \{sponsor\}.*\{link\}\.\\n\\n\{website\}/);
	assert.doesNotMatch(kept.said, /aaa|Northwind/);
	const [{ id }] = await templatesOf(db);
	assert.equal(
		(await submit(`template:${id}`, { name: "Warm welcome", subject: "{website}: you are live", text: "Hi {sponsor}, look: {link}" })).toast?.message,
		"Saved.",
	);

	const other = await visit("letters", 2, { template: String(id) });
	const words = formOf(other.blocks, "letter:send:2");
	assert.deepEqual([words.subject, words.text], ["Shop: you are live", `Hi Northwind, look: ${link("bbb")}`]);
	const bare = formOf((await visit("letters", 3, { template: String(id) })).blocks, "letter:send:3");
	assert.match(String(bare.text), /\{link\}/);
	await assert.rejects(() => sendLetter(db, 3, bare as { address: string; subject: string; text: string }, NOW), /“\{link\}” still stands/);
	assert.doesNotMatch((await visit("letters", 4, { template: String(id) })).said, /Warm welcome/, "it is for another email");
});

test("terms fill in another site's form, and starting points leave the price to the operator", async () => {
	const { db, site, visit, press } = await server();
	assert.match((await press("template-keep", { view: "sites", id: site })).toast?.message ?? "", /no terms yet/);
	await save(db, "sites", site, { terms: "Pay within 14 days." }, ACTOR, NOW);
	await press("template-keep", { view: "sites", id: site });
	const second = await add(db, "sites", { name: "Second", key: "second", domains: "second.example", time_zone: "UTC" });
	const [{ id }] = await templatesOf(db);
	const values = formOf((await visit("sites", second, { template: String(id) })).blocks, `save:sites:${second}`);
	assert.deepEqual([values.terms, values.name], ["Pay within 14 days.", "Second"]);
	assert.equal((await everything(db)).sites.find((one) => one.id === second)?.terms, "");

	assert.match((await visit("packages", "new")).said, /The whole page for a week/);
	const all = await everything(db);
	for (const which of Object.keys(STARTS)) {
		const its = fill(which, "packages", undefined, [], all);
		assert.equal(its?.given.amount, undefined, which);
	}
	assert.equal(fill("constructor", "packages", undefined, [], all), null);
	const whole = formOf((await visit("packages", "new", { template: "page" })).blocks, "save:packages:new");
	assert.deepEqual([whole.voice, whole.days, whole.whole, whole.amount], [100, 7, true, ""]);
	await keepTemplate(
		db,
		"packages",
		await add(db, "packages", { name: "Mine", placements: [String(all.placements[0].id)], days: 7 }),
		await everything(db),
		ACTOR,
		NOW,
	);
	assert.doesNotMatch((await visit("packages", "new")).said, /The whole page for a week/, "their own come in place of these");
	await assert.rejects(() => saveTemplate(db, 999, { name: "x" }, ACTOR, NOW), /gone/);
	await assert.rejects(() => takeTemplate(db, 999, ACTOR, NOW), /gone/);
});

test("every field of a package and an ad is either in a template or left out on purpose", async () => {
	const { db } = await setUp();
	const { readFile } = await import("node:fs/promises");
	const source = await readFile(new URL("../src/flight/templates.ts", import.meta.url), "utf8");
	for (const table of ["packages", "creatives"]) {
		const { results } = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
		// Those about newsletters are left from before 0.84.0 and `channels` from 0.94.0, and nothing reads them.
		const missing = results
			.map((one) => one.name)
			.filter((name) => !["newsletter_id", "issues", "issues_price", "channels"].includes(name))
			.filter((name) => !source.includes(`"${name}"`));
		assert.deepEqual(missing, [], `${table}: add them to HOLDS or LEFT`);
	}
});
