/** Emails to the administrators: when one is sent, and what happens when it can't be. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { alertError, alerting, due, type Mailer, sendAlerts } from "../src/flight/alerts.ts";
import { ask } from "../src/flight/requests.ts";
import { renew } from "../src/flight/billing.ts";
import { watch } from "../src/flight/watch.ts";
import { everything, add, d1, NOW, setUp } from "./helpers.ts";

async function office() {
	const records = await setUp();
	const { db, sqlite } = records;
	const people = new DatabaseSync(":memory:");
	people.exec(`CREATE TABLE users (id TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT);
		INSERT INTO users VALUES ('ada', 'ada@example.com', 50, 0, '1'), ('ben', 'ben@example.com', 50, 0, '2'), ('gone', 'gone@example.com', 50, 1, '0'), ('editor', 'editor@example.com', 40, 0, '0')`);
	const sent: Parameters<Mailer["send"]>[0][] = [];
	let [on, broken] = [true, false];
	const mailer: Mailer = {
		isAvailable: () => on,
		send: async (message) => {
			if (broken) throw new Error("Domain not onboarded");
			sent.push(message);
		},
	};
	const alert = (subject: string, now = NOW) =>
		db.batch([db.prepare("INSERT INTO meta (key, value) VALUES (?, '')").bind(`${subject}${now}`), alerting(db, { subject, text: `About ${subject}` }, now)]);
	const waiting = () => sqlite.prepare("SELECT COUNT(*) AS n FROM alerts").get()?.n;
	return {
		...records,
		sent,
		alert,
		waiting,
		send: (now: number) => sendAlerts(db, d1(people), mailer, now),
		turn: (is: boolean) => (on = is),
		fail: (is: boolean) => (broken = is),
	};
}

test("a kept request emails every administrator once, with nothing its sender could make a link of", async () => {
	const { db, placement, sent, send } = await office();
	await add(db, "packages", { name: "Top for a week", placements: [String(placement)], days: 7 });
	const { sites, packages } = await everything(db);
	const answers = {
		package: "1",
		page: "",
		agree: "",
		starts: "2027-01-12",
		sponsored: "Contoso",
		website: "https://bad.example/",
		email: "x@bad.example",
		desc: "Go to bad.example",
		ctatext: "Go",
		url: "https://bad.example/",
		note: "bad.example",
	};
	const form = "a".repeat(32);
	await ask(db, sites[0], packages[0], answers, form, "one", "https://ads.example", NOW);
	await ask(db, sites[0], packages[0], answers, form, "one", "https://ads.example", NOW);
	assert.equal(await due(db, NOW), true);
	await Promise.all([send(NOW), send(NOW)]);
	await send(NOW + 9999);
	assert.equal(sent.length, 1);
	assert.deepEqual([sent[0].to, sent[0].cc, sent[0].subject], ["ada@example.com", ["ben@example.com"], "Contoso wants to sponsor Shop"]);
	assert.ok(sent[0].text.includes("https://ads.example/_emdash/admin/plugins/flight/requests"));
	assert.equal(sent[0].text.includes("bad.example"), false);
	assert.equal(await due(db, NOW + 9999), false);
});

test("a name that is an address stays out of the email", async () => {
	const { sqlite, db, placement } = await office();
	await add(db, "packages", { name: "Top", placements: [String(placement)], days: 7 });
	const { sites, packages } = await everything(db);
	const answers = { package: "1", page: "", agree: "", starts: "2027-01-12", website: "", email: "", desc: "Hi", ctatext: "Go", url: "", note: "" };
	for (const sponsored of ["evil.example/verify", "a@evil", "https://evil", "evil\u3002example", "St. Ives & Co."])
		await ask(db, sites[0], packages[0], { ...answers, sponsored }, "", "one", "https://ads.example", NOW);
	const said = sqlite.prepare("SELECT subject, text FROM alerts ORDER BY id").all() as { subject: string; text: string }[];
	assert.deepEqual(
		said.map((one) => one.subject.replace(" wants to sponsor Shop", "")),
		["A sponsor", "A sponsor", "A sponsor", "A sponsor", "St. Ives & Co."],
	);
	assert.equal(JSON.stringify(said).includes("evil"), false);
});

test("a request that isn't kept sends nothing", async () => {
	const { db, placement, waiting } = await office();
	await add(db, "packages", { name: "Top", placements: [String(placement)], days: 7 });
	const { sites, packages } = await everything(db);
	const answers = {
		package: "1",
		page: "",
		agree: "",
		starts: "2027-01-12",
		sponsored: "Contoso",
		website: "",
		email: "",
		desc: "",
		ctatext: "",
		url: "",
		note: "",
	};
	for (let n = 0; n < 12; n++) await ask(db, sites[0], packages[0], answers, n.toString(16).padStart(32, "a"), "one", "https://ads.example", NOW);
	assert.equal(waiting(), 10);
});

test("several at once are one email", async () => {
	const { sent, alert, send } = await office();
	for (const subject of ["One", "Two", "Three"]) await alert(subject);
	await send(NOW);
	assert.equal(sent.length, 1);
	assert.match(sent[0].subject, /^3 things/);
	assert.ok(["One", "Two", "Three"].every((one) => sent[0].text.includes(`About ${one}`)));
});

test("what can't be sent says why, is tried again less and less often, and goes after two days", async () => {
	const { db, sent, alert, send, fail, waiting } = await office();
	fail(true);
	await alert("One");
	await send(NOW);
	assert.equal(await alertError(db), "Domain not onboarded");
	assert.deepEqual([await due(db, NOW + 299), await due(db, NOW + 300)], [false, true]);
	await send(NOW + 300);
	assert.deepEqual([await due(db, NOW + 899), await due(db, NOW + 900)], [false, true]);
	fail(false);
	await send(NOW + 900);
	assert.deepEqual([sent.length, waiting(), await alertError(db)], [1, 0, ""]);

	fail(true);
	await alert("Two");
	await send(NOW);
	await send(NOW + 2 * 86400 + 1);
	assert.equal(waiting(), 0);
});

test("without a mail service alerts wait, and old ones aren't sent when there is one", async () => {
	const { sent, alert, send, turn, waiting } = await office();
	turn(false);
	await alert("Old");
	await alert("New", NOW + 86400 * 2);
	await send(NOW + 60);
	assert.equal(waiting(), 2);
	turn(true);
	await send(NOW + 86400 * 2 + 60);
	assert.deepEqual(
		sent.map((one) => one.subject),
		["New"],
	);
});

test("an ad that stops is one email, and one more when it runs again", async () => {
	const { db, sqlite, creative, site, order, placement, flight, sent, send } = await office();
	const asked = (day: string) => sqlite.prepare("INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, 5, 5)").run(placement, day);
	asked("2027-01-10");
	const check = async (now = NOW) => {
		await watch(db, now);
		await watch(db, now);
		await send(now);
		return sent.splice(0).map((one) => [one.subject, one.text]);
	};
	assert.deepEqual(await check(), []);
	const causes: [() => Promise<unknown>, () => Promise<unknown>, RegExp][] = [
		[
			() => add(db, "creatives", { url: "nowhere" }, creative),
			() => add(db, "creatives", { url: "https://northwind.example/" }, creative),
			/link isn’t a full/,
		],
		[() => add(db, "sites", { enabled: false }, site), () => add(db, "sites", { enabled: true }, site), /site is turned off/],
		[() => add(db, "placements", { enabled: false }, placement), () => add(db, "placements", { enabled: true }, placement), /placement is turned off/],
	];
	for (const [stop, fix, why] of causes) {
		await stop();
		const [told, ...more] = await check();
		assert.equal(told[0], "Northwind’s ad isn’t running");
		assert.match(told[1], why);
		assert.equal(more.length, 0);
		await fix();
		assert.deepEqual(
			(await check()).map(([subject]) => subject),
			["Fixed: Northwind’s ad isn’t running"],
		);
	}
	// Turned off on purpose, or paused, it isn't one that should run.
	await add(db, "sites", { enabled: false }, site);
	await check();
	await add(db, "orders", { status: "paused" }, order);
	assert.deepEqual(await check(), []);
	await add(db, "orders", { status: "authorized" }, order);
	await add(db, "sites", { enabled: true }, site);
	await add(db, "flights", { enabled: false }, flight);
	assert.deepEqual(await check(), []);
});

test("a website that stops asking is told, and so is an order that ends soon, once", async () => {
	const { db, sqlite, order, placement, sent, send } = await office();
	const asked = (day: string) => sqlite.prepare("INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, 5, 5)").run(placement, day);
	const check = async (days: number) => {
		await watch(db, NOW + days * 86400);
		await send(NOW + days * 86400);
		return sent.splice(0).map((one) => one.subject);
	};
	asked("2027-01-10");
	assert.deepEqual(await check(1), [], "yesterday counts");
	assert.deepEqual(await check(2), ["No page asks for ads in Top on Shop"]);
	assert.deepEqual(await check(3), []);
	asked("2027-01-14");
	assert.deepEqual(await check(4), ["Fixed: No page asks for ads in Top on Shop"]);
	for (const day of ["2027-01-17", "2027-01-18"]) asked(day);
	assert.deepEqual(await check(7), ["Northwind’s order ends on 2027-01-31"]);
	assert.deepEqual(await check(8), []);
	await add(db, "orders", { ends: "2027-02-01" }, order);
	assert.deepEqual(await check(8), ["Northwind’s order ends on 2027-02-01"], "a new last day is news");
	await renew(db, order, { starts: "2027-02-02" }, { name: "x", via: "screen" }, NOW);
	await add(db, "orders", { ends: "2027-01-31" }, order);
	assert.deepEqual(await check(8), [], "it is renewed already");
});

test("a placement asked for more than is counted in a day isn't said to have gone quiet", async () => {
	const { db, sqlite, site, placement, sent, send } = await office();
	await add(db, "sites", { ceiling: "1000" }, site);
	const asks = sqlite.prepare(
		"INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE SET requests = min(5000, requests + excluded.requests)",
	);
	const start = Math.floor(NOW / 86400) * 86400;
	const told: string[] = [];
	for (let hour = 1; hour < 24 * 9; hour++) {
		const now = start + hour * 3600;
		// Full by the fifth hour of each day, though readers come all day.
		asks.run(placement, new Date(now * 1000 - 1000).toISOString().slice(0, 10), 1000);
		await watch(db, now);
		await send(now);
		told.push(...sent.splice(0).map((one) => one.subject));
	}
	assert.deepEqual(
		told.filter((one) => /asks|asking/.test(one)),
		[],
	);
});

test("a script that is removed is told the same day, and a quiet night or a small site is not", async () => {
	const { db, sqlite, site, placement, sent, send } = await office();
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", selector: "" });
	const asks = sqlite.prepare(
		"INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE SET requests = requests + excluded.requests",
	);
	const start = Math.floor(NOW / 86400) * 86400;
	asks.run(placement, "2027-01-09", 5);
	/** Go through some hours, and say what was emailed and at which one. */
	const pass = async (from: number, to: number, many: (hour: number) => [number, number]) => {
		const told: [number, string][] = [];
		for (let hour = from; hour < to; hour++) {
			const now = start + hour * 3600;
			const day = new Date(now * 1000 - 1000).toISOString().slice(0, 10);
			many(hour % 24).forEach((count, at) => count > 0 && asks.run([placement, side][at], day, count));
			await watch(db, now);
			await send(now);
			told.push(...sent.splice(0).map((one): [number, string] => [hour, one.subject]));
		}
		return told.filter(([, subject]) => !subject.includes("order ends"));
	};
	// Readers come by day. Hardly any come at night, and one placement has few.
	const usual = (hour: number): [number, number] => [hour >= 8 && hour < 22 ? 30 : 0, hour === 12 ? 3 : 0];
	assert.deepEqual(await pass(1, 24 * 8 + 9, usual), [], "a week with quiet nights");
	const gone = await pass(24 * 8 + 9, 24 * 9 + 9, () => [0, 0]);
	assert.deepEqual(gone, [[24 * 8 + 10, "Shop stopped asking for ads"]], "two hours later, once");
	assert.deepEqual(await pass(24 * 9 + 9, 24 * 18, () => [0, 0]), [], "it stays so, also when last week was quiet too");
	assert.deepEqual(await pass(24 * 18 + 10, 24 * 18 + 12, usual), [[24 * 18 + 10, "Fixed: Shop stopped asking for ads"]]);
	await pass(24 * 18 + 12, 24 * 27 + 9, (hour) => [30, usual(hour)[0]]);
	assert.deepEqual(await pass(24 * 27 + 9, 24 * 28 + 9, () => [30, 0]), [[24 * 27 + 10, "No page asks for ads in Side on Shop"]], "one placement of two");
	await add(db, "placements", { enabled: false }, side);
	assert.deepEqual(await pass(24 * 28 + 9, 24 * 28 + 12, () => [30, 0]), [], "turned off, it isn’t put right");
});

test("a rush is told once with both numbers, and a busy day, a new placement or a missed hour is not", async () => {
	const { db, sqlite, placement, sent, send } = await office();
	const asks = sqlite.prepare(
		"INSERT INTO requests (placement_id, day, requests, filled) VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE SET requests = requests + excluded.requests",
	);
	const start = Math.floor(NOW / 86400) * 86400;
	asks.run(placement, "2027-01-09", 5);
	const pass = async (from: number, to: number, many: (hour: number) => number, looks = (_hour: number) => true) => {
		const told: [number, string, string][] = [];
		for (let hour = from; hour < to; hour++) {
			const now = start + hour * 3600;
			asks.run(placement, new Date(now * 1000 - 1000).toISOString().slice(0, 10), many(hour % 24));
			if (!looks(hour)) continue;
			await watch(db, now);
			await send(now);
			told.push(...sent.splice(0).map((one): [number, string, string] => [hour, one.subject, one.text]));
		}
		return told.filter(([, subject]) => !subject.includes("order ends"));
	};
	const usual = (hour: number) => (hour >= 8 && hour < 22 ? 200 : 10);
	const day = 24;
	assert.deepEqual(await pass(1, day * 3, (hour) => (hour === 12 ? 9000 : usual(hour))), [], "too new to say what is usual");
	assert.deepEqual(await pass(day * 3, day * 11, usual), []);
	assert.deepEqual(await pass(day * 11, day * 12, (hour) => usual(hour) * 4), [], "a very good day");
	await pass(day * 12, day * 20, usual);
	assert.deepEqual(await pass(day * 20, day * 20 + 4, (hour) => usual(hour) * 40), [], "many times a few is still few");
	const [first, ...more] = await pass(day * 20 + 4, day * 20 + 20, () => 4812);
	assert.equal(more.length, 0, "it goes on, and is told once");
	assert.deepEqual(first.slice(0, 2), [day * 20 + 4, "Far more requests than usual for Top on Shop"]);
	assert.match(first[2], /4,812 times between 10:00 PM and 11:00 PM/);
	assert.match(first[2], /popular article/);
	assert.deepEqual(await pass(day * 20 + 20, day * 21 + 10, usual), [], "it ends without an email");
	await pass(day * 21 + 10, day * 30, usual);
	assert.deepEqual(await pass(day * 30, day * 30 + 14, usual, (hour) => hour === day * 30 + 13), [], "hours without a look aren’t one busy hour");
	await pass(day * 30 + 14, day * 38 + 12, usual);
	assert.equal((await pass(day * 38 + 12, day * 38 + 13, () => 5000)).length, 1, "another one is news again");
});
