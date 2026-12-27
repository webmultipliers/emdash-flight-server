/** Ads in emails: the picture and its link come to the same ad, what is kept and what isn't, and what a stranger can't do. */

import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { decide } from "../src/flight/decide.ts";
import {
	type Asked,
	forgetKept,
	forgetMail,
	hideCodes,
	KEPT,
	MOST_NEW,
	nothing,
	picture,
	pressed,
	readCode,
	type Sender,
	tagOf,
	write,
} from "../src/flight/mail.ts";
import { purge } from "../src/flight/count.ts";
import { type MailDid, mailDid, sayMail } from "../src/flight/report.ts";
import { showOrder } from "../src/flight/sponsor.ts";
import { ready } from "../src/flight/schema.ts";
import { standing } from "../src/flight/store.ts";
import { add, everything, NOW, r2, setUp } from "./helpers.ts";

const READER: Sender = { bot: false, ahead: false, hosted: false, flood: false, only: false };
const PNG = (letter: string) => `${letter.repeat(26)}.png`;
const DAY = "2027-01-10";

/** A site with a placement in an email, two sponsors with half of it each, and a house ad for what is left. */
async function sending() {
	const made = await setUp();
	const { db, sqlite, site, sponsor, order } = made;
	const { bucket } = r2();
	const news = await add(db, "placements", { site_id: String(site), name: "Newsletter", key: "news", position: "email", sizes: ["600x100"] });
	const banner = async (owner: number, letter: string, url: string) => {
		await bucket.put(PNG(letter), new TextEncoder().encode(`picture ${letter}`));
		return add(db, "creatives", { sponsor_id: String(owner), format: "banner", img: PNG(letter), img_width: 1200, img_height: 200, alt: "An ad", url });
	};
	const booked = (its: number, creative: number, values: object = {}) =>
		add(db, "flights", {
			order_id: String(its),
			creative_id: String(creative),
			placement_id: String(news),
			tier: "paid",
			voice: 50,
			starts: "2027-01-01",
			...values,
		});
	const first = await banner(sponsor, "A", "https://northwind.example/a");
	const other = await add(db, "sponsors", { name: "Contoso", website: "https://contoso.example/" });
	const second = await banner(other, "B", "https://contoso.example/b?x=1");
	const theirs = await add(db, "orders", {
		sponsor_id: String(other),
		kind: "paid",
		status: "authorized",
		starts: "2027-01-01",
		ends: "2027-01-31",
		amount: "100",
	});
	const own = await banner(sponsor, "H", "https://www.shop.example/subscribe");
	const house = await add(db, "orders", { sponsor_id: String(sponsor), kind: "house", status: "authorized", starts: "2027-01-01", ends: "" });
	const flights = {
		a: await booked(order, first),
		b: await booked(theirs, second),
		house: await booked(house, own, { tier: "house", voice: 0 }),
	};
	const work: Promise<unknown>[] = [];
	const later = (one: Promise<unknown>) => void work.push(one);
	const settled = async () => {
		await Promise.all(work.splice(0));
		await write(db);
	};
	let now = NOW;
	/** Later, and past what a started Worker keeps. */
	const pass = (seconds = KEPT + 1) => {
		now += seconds;
	};
	const asks = (reader: string | null, email: string | null = "issue-1"): Asked => ({ site: "shop", placement: "news", email, reader });
	const opens = async (reader: string | null, email?: string | null, sender = READER) => {
		const answer = await picture(db, bucket, asks(reader, email), now, sender, later, 0);
		return {
			type: answer.headers.get("Content-Type"),
			text: new TextDecoder().decode(await answer.arrayBuffer()),
			cached: answer.headers.get("Cache-Control"),
		};
	};
	const clicks = async (reader: string | null, email?: string | null, sender = READER) =>
		(await pressed(db, asks(reader, email), now, sender, later, 0)).headers.get("Location");
	const rows = (table: string) => (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
	const total = (what: string, table = "totals", where = "1") =>
		(sqlite.prepare(`SELECT COALESCE(SUM(${what}), 0) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n;
	return {
		...made,
		bucket,
		news,
		flights,
		creatives: { first, second, own },
		theirs,
		opens,
		clicks,
		settled,
		pass,
		rows,
		total,
		forget: () => forgetKept(db, bucket),
	};
}

const LINKS: Record<string, RegExp> = {
	"picture A": /^https:\/\/northwind\.example\/a/,
	"picture B": /^https:\/\/contoso\.example\/b/,
	"picture H": /^https:\/\/www\.shop\.example\/subscribe/,
};
const readers = (many: number, from = 0) => Array.from({ length: many }, (_, at) => `reader-${from + at}`);

test("a code is letters, digits and a few signs, and nothing a newsletter service left unfilled", () => {
	for (const good of ["abc123", "8f14e45fceea167a5a36dedd4bea2543", "2027-01-10", "a.b_c-d"]) assert.equal(readCode(good), good);
	for (const bad of [
		null,
		"",
		"{{subscriber_id}}",
		"{{ subscriber.id }}",
		"*|UNIQID|*",
		"%%{uuid}%%",
		"reader@example.com",
		"a b",
		"READER",
		"EMAIL",
		"x".repeat(65),
	])
		assert.equal(readCode(bad), "", String(bad));
});

test("the picture for nothing is a PNG as wide as the ad and one pixel high", () => {
	const bytes = nothing(600);
	assert.deepEqual([...bytes.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const view = new DataView(bytes.buffer);
	assert.deepEqual([view.getUint32(16), view.getUint32(20), bytes[24], bytes[25]], [600, 1, 8, 6]);
	assert.ok(bytes.length < 2600);
});

test("the tag is the picture in its link, with the same codes in both", async () => {
	const tag = tagOf("https://ads.example", "shop", { key: "news", sizes: "600x100" });
	assert.match(tag, /^<a href="https:\/\/ads\.example\/v1\/e\/shop\/news\/go\?e=EMAIL&r=READER"/);
	assert.match(tag, /<img src="https:\/\/ads\.example\/v1\/e\/shop\/news\/img\?e=EMAIL&r=READER" width="600" height="100" alt="Advertisement"/);
});

test("a placement in an email takes banners of one size, and can't become one of a page", async () => {
	const { db, site, placement, news } = await sending();
	const all = await everything(db);
	const made = all.placements.find((one) => one.id === news);
	assert.deepEqual([made?.formats, made?.sizes, made?.selector, made?.position], ["banner", "600x100", "", "email"]);
	await assert.rejects(add(db, "placements", { site_id: String(site), name: "Two", position: "email", sizes: ["600x100", "728x90"] }), /one size/);
	await assert.rejects(add(db, "placements", { site_id: String(site), name: "None", position: "email" }), /at least one size/);
	await assert.rejects(add(db, "placements", { position: "email", sizes: ["600x100"] }, placement), /Add a new one/);
	await assert.rejects(add(db, "placements", { position: "afterend", selector: "main" }, news), /stays one/);
	// What needs a page isn't shown where nothing is sold.
	await add(db, "placements", { fill_1: "thanks", fill_2: "network", fill_3: "house" }, news);
	const again = (await everything(db)).placements.find((one) => one.id === news);
	assert.deepEqual([again?.fill_1, again?.fill_2, again?.fill_3], ["", "", "house"]);
});

test("a page is never given an email's placement", async () => {
	const { db } = await sending();
	const asked = { v: 1, site: "shop", placements: [{ id: "news", sizes: ["600x100"] }] };
	const answer = await decide(db, asked, "https://shop.example", NOW);
	assert.deepEqual(answer?.placements, [{ keep: false }]);
});

test("each reader gets one ad, the same every time, and their click goes to it", async () => {
	const { opens, clicks, settled, rows, total } = await sending();
	const seen = new Map<string, string>();
	for (const reader of readers(300)) {
		const { type, text, cached } = await opens(reader);
		assert.deepEqual([type, cached], ["image/png", "no-store, max-age=0"]);
		seen.set(reader, text);
	}
	const share = (which: string) => [...seen.values()].filter((one) => one === which).length / seen.size;
	assert.ok(Math.abs(share("picture A") - 0.5) < 0.1 && Math.abs(share("picture B") - 0.5) < 0.1, `${share("picture A")} and ${share("picture B")}`);
	for (const reader of readers(300)) {
		assert.equal((await opens(reader)).text, seen.get(reader));
		assert.match((await clicks(reader)) ?? "", LINKS[seen.get(reader) as string]);
	}
	await settled();
	// 600 loads and 300 clicks, one row for the email, and none for any reader.
	assert.deepEqual([total("served"), total("clicks"), total("seen"), rows("emails"), rows("email_marks")], [600, 300, 0, 1, 0]);
	assert.deepEqual([total("requests", "requests"), total("filled", "requests")], [600, 600]);
	assert.deepEqual([total("loads", "email_totals"), total("clicks", "email_totals")], [600, 300]);
	// A link gets the site's tags, and keeps what it had.
	assert.match((await clicks(readers(1)[0])) ?? "", /utm_source=shop&utm_medium=sponsorship&utm_campaign=order-\d+&utm_content=news$/);
});

test("a click finds its ad though no picture was ever loaded", async () => {
	const { opens, clicks } = await sending();
	const links = new Map<string, string>();
	for (const reader of readers(40)) links.set(reader, (await clicks(reader)) ?? "");
	for (const reader of readers(40)) assert.match(links.get(reader) as string, LINKS[(await opens(reader)).text]);
});

test("when an ad ends after the email went out, only its readers get another, and every click still fits", async () => {
	const { db, opens, clicks, settled, pass, rows, flights, forget } = await sending();
	const before = new Map<string, string>();
	for (const reader of readers(200)) before.set(reader, (await opens(reader)).text);
	await settled();
	// The first sponsor's days are over.
	await add(db, "flights", { ends: "2027-01-09" }, flights.a);
	pass();
	const after = new Map<string, string>();
	for (const reader of readers(100)) after.set(reader, (await opens(reader)).text);
	await settled();
	for (const reader of readers(100)) {
		// Nobody who had the ad that stays got another, and nobody has the one that ended.
		if (before.get(reader) === "picture B") assert.equal(after.get(reader), "picture B");
		assert.notEqual(after.get(reader), "picture A");
	}
	const moved = readers(100).filter((reader) => before.get(reader) !== after.get(reader));
	// Only they have a mark.
	assert.equal(rows("email_marks"), moved.length);
	assert.ok(moved.length > 30 && moved.length < 70, String(moved.length));
	forget();
	for (const reader of readers(100)) assert.match((await clicks(reader)) ?? "", LINKS[after.get(reader) as string], reader);
	// Who never opened it again saw the ad that ended, which only ran out: its link still leads there.
	for (const reader of readers(100, 100)) assert.match((await clicks(reader)) ?? "", LINKS[before.get(reader) as string], reader);
});

test("a reader who saw one ad, then another, then a third is sent to the last one they saw", async () => {
	const { db, opens, clicks, settled, pass, flights, forget } = await sending();
	const all = readers(120);
	const first = new Map<string, string>();
	for (const reader of all) first.set(reader, (await opens(reader)).text);
	await add(db, "flights", { enabled: false }, flights.a);
	pass();
	const second = new Map<string, string>();
	// Half of them open it again while only B and the house ad run.
	for (const reader of all.slice(0, 60)) second.set(reader, (await opens(reader)).text);
	await settled();
	await add(db, "flights", { enabled: false }, flights.b);
	pass();
	const third = new Map<string, string>();
	// A third open it once more, when only the house ad is left.
	for (const reader of all.slice(0, 30)) third.set(reader, (await opens(reader)).text);
	await settled();
	forget();
	for (const reader of all.slice(0, 30)) assert.match((await clicks(reader)) ?? "", LINKS["picture H"]);
	for (const [reader, saw] of third) assert.equal(saw, "picture H", reader);
	// The ones in between saw B or the house ad last. B was taken away since, so their click goes to what they would see now.
	for (const reader of all.slice(30, 60)) assert.match((await clicks(reader)) ?? "", LINKS["picture H"]);
	assert.ok([...second.values()].includes("picture B"));
});

test("an ad that was taken away gets no more clicks, and one that only ran out still does", async () => {
	const { db, opens, clicks, pass, flights, theirs, forget } = await sending();
	const saw = new Map<string, string>();
	for (const reader of readers(60)) saw.set(reader, (await opens(reader)).text);
	const ofA = readers(60).filter((reader) => saw.get(reader) === "picture A");
	const ofB = readers(60).filter((reader) => saw.get(reader) === "picture B");
	// B's order is paused: something is wrong. A's flight ended long ago: nothing is.
	await add(db, "orders", { status: "paused" }, theirs);
	await add(db, "flights", { ends: "2027-01-02" }, flights.a);
	pass();
	forget();
	for (const reader of ofA) assert.match((await clicks(reader)) ?? "", LINKS["picture A"]);
	for (const reader of ofB) assert.match((await clicks(reader)) ?? "", LINKS["picture H"]);
	// With nothing left to show, the click goes to the website.
	await add(db, "flights", { enabled: false }, flights.house);
	pass();
	assert.equal(await clicks(ofB[0]), "https://shop.example/");
});

test("readers without a code of their own all get the same ad of an email, and nothing is kept about them", async () => {
	const { db, opens, clicks, settled, rows, total } = await sending();
	// Drawn with the same key each time: with a new one, all eight emails below get one ad in 1 of 128 runs.
	(await ready(db)).values.hide = "4".repeat(64);
	const blanks = [null, "", "{{subscriber_id}}", "*|UNIQID|*", "%%{uuid}%%", "someone@example.com"];
	const shown = new Set<string>();
	for (const blank of blanks) shown.add((await opens(blank)).text);
	assert.equal(shown.size, 1);
	for (const blank of blanks) assert.match((await clicks(blank)) ?? "", LINKS[[...shown][0]]);
	// Another email draws again, so over many emails each ad still gets its part.
	const over = new Set<string>();
	for (let email = 0; email < 8; email++) over.add((await opens(null, `issue-${email + 2}`)).text);
	assert.equal(over.size, 2);
	await settled();
	assert.deepEqual([rows("email_marks"), total("unnamed", "email_totals")], [0, blanks.length + 8]);
});

test("without a code for the email nothing is written, and the picture and the link still agree", async () => {
	const { opens, clicks, settled, rows } = await sending();
	for (const reader of readers(30)) assert.match((await clicks(reader, null)) ?? "", LINKS[(await opens(reader, "{{email.id}}")).text]);
	await settled();
	assert.deepEqual([rows("emails"), rows("email_marks")], [0, 0]);
});

test("a stranger who makes up codes starts only a few emails a day, and none as a program or a flood", async () => {
	const { opens, settled, rows, total } = await sending();
	for (let email = 0; email < MOST_NEW + 15; email++) assert.equal((await opens("someone", `made-up-${email}`)).type, "image/png");
	await settled();
	assert.equal(rows("emails"), MOST_NEW);
	const counted = total("served");
	await opens("someone", "by-a-bot", { ...READER, bot: true });
	await opens("someone", "in-a-flood", { ...READER, flood: true });
	assert.equal((await opens("someone", "only-asking", { ...READER, only: true })).text, "");
	await settled();
	assert.deepEqual([rows("emails"), total("served")], [MOST_NEW, counted]);
});

test("a flood of clicks stops at the day's limit, as loads do, and what is written has an end", async () => {
	const { db, flights, opens, clicks, settled, total, forget, sqlite } = await sending();
	sqlite.exec("UPDATE sites SET ceiling = 2");
	// One ad for everyone: which readers get which is drawn with a key that is new each time.
	for (const one of [flights.b, flights.house]) await add(db, "flights", { enabled: false }, one);
	forget();
	for (let turn = 0; turn < 4; turn++) {
		for (const reader of readers(6)) {
			await opens(reader);
			await clicks(reader);
		}
		await settled();
	}
	const { most } = sqlite.prepare("SELECT MAX(MAX(served, clicks)) AS most FROM totals").get() as { most: number };
	assert.equal(most, 2);
	const kept = total("loads + clicks", "email_totals");
	await opens("one-more");
	await clicks("one-more");
	await settled();
	assert.equal(total("loads + clicks", "email_totals"), kept);
});

test("a goal holds while the first loads wait to be written", async () => {
	const { db, flights, opens, settled, total } = await sending();
	for (const one of [flights.b, flights.house]) await add(db, "flights", { enabled: false }, one);
	await add(db, "flights", { goal: 5, voice: 0, ends: "2027-01-10" }, flights.a);
	const got: string[] = [];
	for (const reader of readers(25)) got.push((await opens(reader)).text);
	assert.equal(got.filter((one) => one === "picture A").length, 5);
	await settled();
	assert.equal(total("served"), 5);
});

test("counts that the database refuses are written with the next ones, and one that is always refused has an end", async () => {
	const { db, opens, settled, total } = await sending();
	const real = db.batch.bind(db);
	/** How many of the next writes fail, and with what. */
	let failing = 0;
	let says = "D1_ERROR: D1 DB is overloaded. Too many requests queued.";
	db.batch = (async (all: Parameters<typeof real>[0]) => {
		if (failing > 0 && all.some((one) => String((one as unknown as { text: string }).text).includes("email_totals"))) {
			failing--;
			throw new Error(says);
		}
		return real(all);
	}) as typeof db.batch;
	const errors = mock.method(console, "error", () => {});
	const refusedOnce = async () => {
		await settled().catch(() => {});
	};
	failing = 1;
	for (const reader of readers(10)) await opens(reader);
	await refusedOnce();
	await settled();
	assert.equal(total("loads", "email_totals"), 10);
	assert.equal(total("served"), 10);
	assert.equal(total("requests", "requests"), 10);

	// What may be written already isn't written twice.
	failing = 1;
	says = "D1_ERROR: Network connection lost.";
	await opens("reader-0");
	await refusedOnce();
	await settled();
	assert.equal(total("loads", "email_totals"), 10);

	failing = 100;
	says = "D1_ERROR: something is wrong with it";
	await opens("reader-1");
	for (let turn = 0; turn < 5; turn++) await refusedOnce();
	failing = 0;
	await opens("reader-2");
	await settled();
	assert.equal(total("loads", "email_totals"), 11);
	errors.mock.restore();
});

test("where nothing runs, the picture has nothing in it, and where a picture is gone too", async () => {
	const { db, bucket, opens, clicks, settled, pass, total, flights, forget } = await sending();
	const empty = new TextDecoder().decode(nothing(600));
	assert.equal(
		(await picture(db, bucket, { site: "shop", placement: "nowhere", email: null, reader: null }, NOW, READER, () => {}, 0)).headers.get("Content-Type"),
		"image/png",
	);
	assert.equal((await pressed(db, { site: "nobody", placement: "news", email: null, reader: null }, NOW, READER, () => {}, 0)).status, 404);
	for (const one of Object.values(flights)) await add(db, "flights", { enabled: false }, one);
	pass();
	assert.equal((await opens("reader-1")).text, empty);
	assert.equal(await clicks("reader-1"), "https://shop.example/");
	await settled();
	assert.deepEqual([total("requests", "requests"), total("filled", "requests"), total("served")], [1, 0, 0]);
	await add(db, "flights", { enabled: true }, flights.house);
	await bucket.delete("H".repeat(26) + ".png");
	pass();
	forget();
	assert.equal((await opens("reader-1")).text, empty);
});

test("what loads pictures ahead and what checks links is counted beside the rest", async () => {
	const { opens, clicks, settled, total } = await sending();
	await opens("reader-1", "issue-1", { ...READER, ahead: true });
	await opens("reader-2");
	await clicks("reader-1", "issue-1", { ...READER, hosted: true });
	await clicks("reader-2", "issue-1", { ...READER, only: true });
	await clicks("reader-2");
	await settled();
	assert.deepEqual(
		[total("loads", "email_totals"), total("ahead", "email_totals"), total("clicks", "email_totals"), total("automatic", "email_totals"), total("clicks")],
		[2, 1, 1, 2, 1],
	);
});

test("results say loads for what they are: never seen, with what was loaded ahead and which clicks looked automatic", async () => {
	const { db, order, theirs, opens, clicks, settled } = await sending();
	for (const reader of readers(40)) await opens(reader, "issue-1", { ...READER, ahead: reader.endsWith("3") });
	for (const reader of readers(10)) await clicks(reader, "issue-1", { ...READER, only: reader === "reader-0" });
	await settled();
	const did = [await mailDid(db, "order", order).first<MailDid>(), await mailDid(db, "order", theirs).first<MailDid>()] as MailDid[];
	assert.equal(did[0].loads + did[1].loads, 40, "every load belongs to one of the two orders");
	assert.equal(did[0].ahead + did[1].ahead, 4);
	assert.equal(did[0].clicks + did[1].clicks + did[0].automatic + did[1].automatic, 10);
	assert.match(sayMail(did[0]), /never as seen/);
	assert.equal(sayMail({ loads: 0, ahead: 0, unnamed: 0, clicks: 0, automatic: 0 }), "");
	const page = await (await showOrder(new Request("https://ads.example/results/x"), db, "results", order, NOW + 60, async () => new Response())).text();
	assert.match(page, new RegExp(`In emails, its picture was loaded ${did[0].loads} times\\. A load is not a reader`));
	assert.match(page, /Clicked [\d.]+% of the times its picture was loaded/);
	assert.doesNotMatch(page, /Seen [\d.]*%? ?of the times it was served/, "nothing in an email is said to be seen");
});

test("a political ad doesn't run in an email, and its flight says so", async () => {
	const { db, flights, opens, pass, order } = await sending();
	await add(db, "orders", { political: true }, order);
	pass();
	const again = await everything(db);
	const said = standing(again.flights.find((one) => one.id === flights.a) as (typeof again.flights)[number], again, NOW).problems;
	assert.ok(
		said.some((one) => /political ad doesn’t run in an email/.test(one)),
		said.join(" "),
	);
	for (const reader of readers(30)) assert.notEqual((await opens(reader)).text, "picture A");
});

test("marks go 30 days after their email was first opened, and the email's row long after", async () => {
	const { db, sqlite, opens, settled, pass, flights, rows } = await sending();
	for (const reader of readers(40)) await opens(reader);
	await add(db, "flights", { enabled: false }, flights.a);
	pass();
	for (const reader of readers(40)) await opens(reader);
	await settled();
	assert.ok(rows("email_marks") > 5);
	await forgetMail(db, NOW + 29 * 86400);
	assert.ok(rows("email_marks") > 5);
	await purge(db, NOW + 31 * 86400);
	assert.deepEqual([rows("email_marks"), rows("emails")], [0, 1]);
	await forgetMail(db, NOW + 401 * 86400);
	assert.equal(rows("emails"), 0);
	assert.equal((sqlite.prepare("SELECT day FROM email_totals LIMIT 1").get() as { day: string }).day, DAY);
});

test("an email's code is kept scrambled, and one an older version kept as it came is scrambled too", async () => {
	const { db, sqlite, opens, settled, rows } = await sending();
	await opens("r1");
	await settled();
	const code = () => (sqlite.prepare("SELECT code FROM emails").get() as { code: string }).code;
	const name = code();
	assert.match(name, /^~[0-9a-f]{32}$/);
	assert.equal(everythingIn(sqlite).includes("issue-1"), false);
	// As a version before 0.99.1 wrote it.
	sqlite.prepare("UPDATE emails SET code = 'issue-1'").run();
	await hideCodes(db);
	assert.deepEqual([code(), rows("emails")], [name, 1]);
	// After going back and forward an email can have both: the scrambled one stays.
	sqlite.prepare("INSERT INTO emails (placement_id, code, day, split, at) SELECT placement_id, 'issue-1', day, split, at FROM emails").run();
	await hideCodes(db);
	assert.deepEqual([code(), rows("emails")], [name, 1]);
});

/** Every value of the tables about emails, as one text. */
function everythingIn(sqlite: { prepare: (sql: string) => { all: () => unknown[] } }): string {
	return JSON.stringify(["emails", "email_marks", "email_totals"].map((table) => sqlite.prepare(`SELECT * FROM ${table}`).all()));
}
