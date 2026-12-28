/** One email, one set of rules: competitors never show to one reader of it, a whole email is one sponsor's, and everyone still gets their share. */

import assert from "node:assert/strict";
import { test } from "node:test";

import "./platform.ts";
import type { Candidate, Part } from "../src/flight/engine.ts";
import { type Aside, arrange, deal, type Dealt, given, MOST_SPLITS, needed, overall, type Split, type Spot } from "../src/flight/letter.ts";
import { add, emailOf, everything, NOW, r2, setUp } from "./helpers.ts";

const { forgetKept, KEPT, picture, pressed, write } = await import("../src/flight/mail.ts");
const { inspectMail } = await import("../src/flight/inspect.ts");
const { rivals } = await import("../src/flight/availability.ts");
const { screen } = await import("../src/flight/screens.ts");

const TODAY = "2027-01-10";
const PNG = (letter: string) => `${letter.repeat(26)}.png`;
const READER = { bot: false, ahead: false, hosted: false, flood: false, only: false };

/** A flight as the rules see it, whose ad has the number of the flight. */
const flight = (id: number, sponsor: number, voice: number, sells: string[] = [], more: Partial<Candidate> & { whole?: boolean } = {}): Candidate => ({
	id,
	order: id,
	owner: { sponsor, categories: sells, whole: more.whole ?? false },
	creative: id,
	tier: "paid",
	voice,
	share: 1,
	starts: "2027-01-01",
	ends: "",
	rules: { pages: [], except: [], devices: [], size: "" } as unknown as Candidate["rules"],
	spent: null,
	problems: [],
	...more,
});
const spot = (id: number, ...flights: Candidate[]): Spot => ({ id, flights, visit: { keys: [], device: "", sizes: [], hour: 0 }, steps: ["house"] });
const said = (parts: Part[] | undefined) => Object.fromEntries((parts ?? []).map((one) => [one.flight, Math.round(one.part * 1000) / 1000]));
/** Many readers, each with a seed of their own in each placement. */
const seeds = (many: number) => {
	let state = 7;
	const next = () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state;
	};
	return Array.from({ length: many }, () => new Map([1, 2, 3, 4].map((id) => [id, next()])));
};
/** What each of many readers gets in each placement. */
const readers = (start: Map<number, Split>, now: Map<number, Split>, many = 20_000) =>
	seeds(many).map((its) => {
		const none: Split = { split: [], aside: null };
		const all = new Map<number, Dealt>(
			[...start.keys()].map((id) => [id, { start: start.get(id) ?? none, now: now.get(id) ?? none, seed: its.get(id) as number }]),
		);
		return new Map([...start.keys()].map((id) => [id, deal(id, all)]));
	});
const HOSTS = ["hosting"];

test("an email without competitors has nothing to work out together", () => {
	const its = arrange([spot(1, flight(1, 1, 50, HOSTS), flight(2, 2, 50, ["food"])), spot(2, flight(3, 1, 100, HOSTS))], TODAY);
	for (const one of its.values()) assert.equal(one.aside, null);
	assert.deepEqual(
		needed(1, (id) => [its.get(id)?.aside]),
		[],
	);
	assert.deepEqual(said(overall(its).get(1)), { 1: 0.5, 2: 0.5 });
});

test("the placement with the largest share chooses first, and the next one knows who has to step aside", () => {
	// The second placement has the larger share, so it chooses first though it comes later in the email.
	const its = arrange([spot(1, flight(1, 1, 50, HOSTS), flight(2, 3, 0)), spot(2, flight(3, 2, 80, HOSTS), flight(4, 4, 0))], TODAY);
	assert.deepEqual([...its.keys()], [2, 1]);
	assert.equal(its.get(2)?.aside, null);
	assert.deepEqual(its.get(1)?.aside, { by: [[2, [[3, [1]]]]], splits: [["1", [{ flight: 2, creative: 2, part: 1 }]]] });
	const first = its.get(1) as Split;
	assert.deepEqual(said(given(first, () => 3)), { 2: 1 });
	assert.deepEqual(said(given(first, () => 4)), { 1: 0.5, 2: 0.5 });
	assert.deepEqual(said(overall(its).get(1)), { 1: 0.1, 2: 0.9 });
	assert.deepEqual(
		needed(1, (id) => [its.get(id)?.aside]),
		[2],
	);
});

test("no reader gets two competitors, and each ad gets the part it should", () => {
	const its = arrange(
		[
			spot(1, flight(1, 1, 40, HOSTS), flight(2, 2, 40, ["hosting", "email"]), flight(3, 3, 0, ["email"])),
			spot(2, flight(4, 1, 30, HOSTS), flight(5, 3, 30, ["email"]), flight(6, 4, 0)),
			spot(3, flight(7, 2, 25, ["hosting", "email"]), flight(8, 9, 0, [], { tier: "house" })),
		],
		TODAY,
	);
	const sells: Record<number, [number, string[]]> = {
		1: [1, HOSTS],
		2: [2, ["hosting", "email"]],
		3: [3, ["email"]],
		4: [1, HOSTS],
		5: [3, ["email"]],
		6: [4, []],
		7: [2, ["hosting", "email"]],
		8: [9, []],
	};
	const all = readers(its, its);
	const counted = new Map<number, number>();
	for (const one of all) {
		const got = [...one.values()].flatMap(({ ad }) => (ad ? [ad.flight] : []));
		for (const id of got) counted.set(id, (counted.get(id) ?? 0) + 1 / all.length);
		for (const a of got)
			for (const b of got) assert.ok(sells[a][0] === sells[b][0] || !sells[a][1].some((each) => sells[b][1].includes(each)), `${a} and ${b} compete`);
		for (const { first, ad } of one.values()) assert.deepEqual(ad, first, "while nothing changes, nobody's ad does");
	}
	for (const parts of overall(its).values())
		for (const one of parts) assert.ok(Math.abs((counted.get(one.flight) ?? 0) - one.part) < 0.012, `flight ${one.flight}`);
});

test("a whole email is one sponsor's, everywhere or nowhere", () => {
	const whole = { whole: true };
	const its = arrange(
		[
			spot(1, flight(1, 2, 100)),
			spot(2, flight(2, 1, 40, [], whole), flight(3, 2, 0)),
			spot(3, flight(4, 1, 40, [], whole), flight(5, 3, 0)),
			spot(4, flight(6, 3, 0)),
		],
		TODAY,
	);
	assert.equal([...its.keys()][0], 2, "it chooses first, though another placement is sold out");
	const all = readers(its, its);
	let alone = 0;
	for (const one of all) {
		const got = [1, 2, 3, 4].map((id) => one.get(id)?.ad?.flight);
		if (got[1] === 2) {
			alone++;
			assert.deepEqual(got, [undefined, 2, 4, undefined], "all of its placements, and nobody in the others");
		} else assert.deepEqual(got, [1, 3, 5, 6]);
	}
	assert.ok(Math.abs(alone / all.length - 0.4) < 0.012, "it is a share of emails");
	assert.deepEqual(said(overall(its).get(4)), { 6: 0.6 });
});

test("when bookings change after the send, few readers get another ad, and still never a competitor's", () => {
	const top = (voice: number) => spot(1, flight(1, 1, voice, HOSTS), flight(2, 3, 0));
	const low = spot(2, flight(3, 2, 30, HOSTS), flight(4, 4, 0));
	const [start, now] = [arrange([top(40), low], TODAY), arrange([top(60), low], TODAY)];
	const all = readers(start, now);
	const moved = (id: number) => all.filter((one) => one.get(id)?.first?.flight !== one.get(id)?.ad?.flight).length / all.length;
	assert.ok(Math.abs(moved(1) - 0.2) < 0.012, "in the first only those the larger share takes");
	assert.ok(moved(2) < 0.2 * 0.3 + 0.012, "in the next only those among them who had the competitor");
	for (const one of all) assert.ok(!(one.get(1)?.ad?.flight === 1 && one.get(2)?.ad?.flight === 3));
	const has = (id: number, which: number) => all.filter((one) => one.get(id)?.ad?.flight === which).length / all.length;
	assert.ok(Math.abs(has(1, 1) - 0.6) < 0.012);
	assert.ok(Math.abs(has(2, 3) - 0.4 * 0.3) < 0.012);
});

test("more ways to step aside than are worked out still never show a competitor", () => {
	// Each of eight sponsors above keeps another one out below, so there are 256 ways.
	const above = Array.from({ length: 8 }, (_, at) => spot(10 + at, flight(100 + at, 100 + at, 0, [`kind-${at}`]), flight(200 + at, 300, 0)));
	const below = spot(1, ...Array.from({ length: 8 }, (_, at) => flight(at + 1, at + 1, 0, [`kind-${at}`])), flight(9, 50, 0));
	const its = arrange([...above, below], TODAY).get(1) as Split;
	assert.ok((its.aside?.splits.length ?? 0) <= MOST_SPLITS);
	const all = given(its, (placement) => 100 + placement - 10);
	assert.deepEqual(
		all.map((one) => one.flight),
		[9],
	);
});

test("two rows that name each other come to an end", () => {
	const by = (placement: number, had: number, out: number): Aside => ({ by: [[placement, [[had, [out]]]]], splits: [] });
	const split = (one: number): Part[] => [{ flight: one, creative: one, part: 1 }];
	const its = (one: number, aside: Aside): Dealt => ({ start: { split: split(one), aside }, now: { split: split(one), aside }, seed: one });
	const all = new Map([
		[1, its(1, by(2, 2, 1))],
		[2, its(2, by(1, 1, 2))],
	]);
	assert.deepEqual([deal(1, all).ad, deal(2, all).ad], [null, null], "and neither shows beside the other");
	assert.deepEqual(
		needed(1, (id) => [all.get(id)?.start.aside]),
		[2],
	);
});

/** An email with two placements, a competitor in each, and someone else below. */
async function sending(whole = false) {
	const made = await setUp();
	const { db, sqlite, site, sponsor, order } = made;
	const { bucket } = r2();
	const email = await emailOf(db, site);
	const place = (key: string) => add(db, "placements", { site_id: String(email), name: key, key, sizes: ["600x100"], fill_1: "house" });
	const [top, low] = [await place("top"), await place("low")];
	const banner = async (owner: number, letter: string) => {
		await bucket.put(PNG(letter), new TextEncoder().encode(letter));
		return add(db, "creatives", {
			sponsor_id: String(owner),
			format: "banner",
			img: PNG(letter),
			img_width: 1200,
			img_height: 200,
			alt: letter,
			url: `https://${letter.toLowerCase()}.example/`,
		});
	};
	const buyer = async (name: string, letter: string, categories = "", values: object = {}) => {
		const id = await add(db, "sponsors", { name, website: `https://${letter.toLowerCase()}.example/`, categories });
		const its = await add(db, "orders", { sponsor_id: String(id), kind: "paid", status: "authorized", starts: "2027-01-01", amount: "100", ...values });
		return { id, order: its, creative: await banner(id, letter) };
	};
	const book = (its: number, creative: number, placement: number, voice: number) =>
		add(db, "flights", { order_id: String(its), creative_id: String(creative), placement_id: String(placement), tier: "paid", voice, starts: "2027-01-01" });
	await add(db, "sponsors", { categories: "hosting" }, sponsor);
	if (whole) await add(db, "orders", { whole: true }, order);
	const b = await buyer("Contoso", "B", whole ? "" : "hosting");
	const c = await buyer("Fabrikam", "C");
	const flights = {
		a: await book(order, await banner(sponsor, "A"), top, 60),
		b: await book(b.order, b.creative, low, 50),
		c: await book(c.order, c.creative, low, 0),
		d: await book(c.order, c.creative, top, 0),
	};
	let now = NOW;
	const work: Promise<unknown>[] = [];
	const asked = (placement: string, reader: string, sent: string) => ({ site: "shop", placement, email: sent, reader });
	const later = (one: Promise<unknown>) => void work.push(one);
	const opens = async (placement: string, reader: string, sent = "issue-1", sender = READER) =>
		new TextDecoder().decode(await (await picture(db, bucket, asked(placement, reader, sent), now, sender, later, 0)).arrayBuffer()).slice(0, 1);
	const clicks = async (placement: string, reader: string, sent = "issue-1") =>
		/https:\/\/(\w)/.exec((await pressed(db, asked(placement, reader, sent), now, READER, later, 0)).headers.get("Location") ?? "")?.[1].toUpperCase();
	const settled = async () => {
		await Promise.all(work.splice(0));
		await write(db);
	};
	const rows = (table: string) => (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
	return {
		...made,
		email,
		top,
		low,
		flights,
		opens,
		clicks,
		settled,
		rows,
		pass: () => {
			now += KEPT + 1;
		},
		forget: () => forgetKept(db, bucket),
	};
}
const names = Array.from({ length: 300 }, (_, at) => `reader-${at}`);

test("the pictures and links of an email never give a reader two competitors, in whatever order they ask", async () => {
	const { opens, clicks, settled, rows, forget } = await sending();
	const got = { A: 0, B: 0, both: 0 };
	for (const [at, reader] of names.entries()) {
		// Some mail programs load the lower one first, and another Worker can answer.
		const low = at % 2 ? await opens("low", reader) : "";
		const top = await opens("top", reader);
		if (at % 50 === 0) {
			await settled();
			forget();
		}
		const seen = low || (await opens("low", reader));
		assert.equal(await opens("low", reader), seen);
		assert.ok(!(top === "A" && seen === "B"), `${reader} got two competitors`);
		assert.deepEqual([await clicks("top", reader), await clicks("low", reader)], [top, seen], "each link fits its picture");
		got.A += Number(top === "A");
		got.B += Number(seen === "B");
	}
	await settled();
	assert.ok(Math.abs(got.A / names.length - 0.6) < 0.09, "the one that chooses first has its whole share");
	assert.ok(Math.abs(got.B / names.length - 0.2) < 0.08, "the other has its share of the rest");
	assert.deepEqual([rows("emails"), rows("email_marks")], [2, 0], "one row for each placement, and none for a reader");
});

test("a link still fits its picture after a booking above it changed", async () => {
	const { db, flights, top, opens, clicks, settled, pass, forget } = await sending();
	const before = new Map<string, string>();
	for (const reader of names) {
		await opens("top", reader);
		before.set(reader, await opens("low", reader));
	}
	await settled();
	await add(db, "flights", { voice: 0, enabled: false }, flights.a);
	pass();
	forget();
	for (const reader of names) assert.equal(await clicks("low", reader), before.get(reader), "nobody who doesn't open it again is sent to an ad they never saw");
	// Whoever opens it again gets what is due now, and the link follows.
	let changed = 0;
	for (const reader of names) {
		const now = await opens("low", reader);
		changed += Number(now !== before.get(reader));
		await settled();
		assert.equal(await clicks("low", reader), now);
	}
	assert.ok(changed > 0, "with the competitor gone, more readers get the other one");
	// The placement above goes altogether, and what it gave is still known.
	await add(db, "placements", { enabled: false }, top);
	pass();
	forget();
	for (const reader of names.slice(0, 40)) assert.ok(await clicks("low", reader));
});

test("an order with the whole email leaves nothing for others where it shows", async () => {
	const { db, order, opens, draws } = await (async () => {
		const its = await sending(true);
		const draws = async (id: number) =>
			JSON.stringify(screen({ view: "orders", id }, await everything(its.db), { changes: [], days: [], images: [] } as never, "https://ads.example", NOW));
		return { ...its, draws };
	})();
	let alone = 0;
	for (const reader of names) {
		const [top, low] = [await opens("top", reader), await opens("low", reader)];
		if (top === "A") {
			alone++;
			assert.ok(low !== "B" && low !== "C", "the other placement stays empty");
		} else assert.ok(low === "B" || low === "C");
	}
	assert.ok(alone > 100);
	assert.match(await draws(order), /It has the whole email, and no flight in [^"]*low[^"]*stays empty for the readers who get this order/);
	assert.ok(db);
});

test("codes that are missing change nothing about that", async () => {
	const { opens, clicks, rows, settled } = await sending();
	for (const [reader, sent] of [
		["", "issue-1"],
		["{{id}}", "issue-2"],
		["reader-1", ""],
		["", ""],
	]) {
		const [top, low] = [await opens("top", reader, sent), await opens("low", reader, sent)];
		assert.ok(!(top === "A" && low === "B"));
		assert.deepEqual([await clicks("top", reader, sent), await clicks("low", reader, sent)], [top, low]);
	}
	// A program starts no email, and gets the ad all the same.
	assert.match(await opens("low", "reader-1", "issue-9", { ...READER, bot: true }), /B|C/);
	await settled();
	assert.equal(rows("emails"), 4);
});

test("an email that was first opened before an update still has its ads", async () => {
	const { sqlite, opens, clicks, settled, forget } = await sending();
	await opens("low", "reader-1");
	await settled();
	sqlite.exec("UPDATE emails SET aside = ''");
	forget();
	for (const reader of names.slice(0, 60)) {
		const [top, low] = [await opens("top", reader), await opens("low", reader)];
		await settled();
		assert.ok(!(top === "A" && low === "B"));
		assert.deepEqual([await clicks("top", reader), await clicks("low", reader)], [top, low]);
	}
});

test("the test of an email has the parts that are left after someone stepped aside, and says why", async () => {
	const { db, low, top, flights } = await sending();
	const all = await everything(db);
	const its = await inspectMail(db, all, { placement: low }, NOW);
	const chance = (id: number) => Math.round((its?.flights.find((one) => one.id === id)?.chance ?? 0) * 100) / 100;
	assert.deepEqual([chance(flights.b), chance(flights.c)], [0.2, 0.8]);
	assert.deepEqual(
		its?.flights.map((one) => one.aside),
		[false, true],
	);
	const drawn = JSON.stringify(
		screen({ view: "test" }, all, { changes: [], days: [], images: [], tested: null, mailed: its } as never, "https://ads.example", NOW),
	);
	assert.match(drawn, /Shows to 20% of readers[^}]*not to readers who get a competitor’s ad in another placement of this email/);
	assert.equal((await inspectMail(db, all, { placement: top }, NOW))?.flights[0].chance, 0.6);

	// Its competitor above has everyone.
	await add(db, "flights", { voice: 100 }, flights.a);
	const after = await inspectMail(db, await everything(db), { placement: low }, NOW);
	assert.equal(after?.flights.find((one) => one.id === flights.b)?.chance, 0);
	const none = JSON.stringify(
		screen({ view: "test" }, await everything(db), { changes: [], days: [], images: [], tested: null, mailed: after } as never, "https://ads.example", NOW),
	);
	assert.match(none, /All that could get it are readers who get a competitor/);
});

test("competitors in one email are named on their bookings, and one on a page isn't among them", async () => {
	const { db, flights, placement, order, sponsor } = await sending();
	const met = async (id: number) => rivals(id, await everything(db), TODAY).map((one) => one.placement);
	assert.equal((await met(flights.a)).length, 1);
	assert.equal((await met(flights.b)).length, 1);
	assert.deepEqual(await met(flights.c), []);
	const words = await add(db, "creatives", { sponsor_id: String(sponsor), format: "text", title: "Words", desc: "More words", url: "https://a.example/" });
	const paged = await add(db, "flights", {
		order_id: String(order),
		creative_id: String(words),
		placement_id: String(placement),
		tier: "paid",
		voice: 50,
		starts: "2027-01-01",
	});
	assert.deepEqual(await met(paged), [], "a page and an email are never beside each other");
	const said = JSON.stringify(
		screen({ view: "flights", id: flights.a }, await everything(db), { changes: [], days: [], images: [] } as never, "https://ads.example", NOW),
	);
	assert.match(said, /A competitor has the same days[^}]*Where an email has both placements/);
});
