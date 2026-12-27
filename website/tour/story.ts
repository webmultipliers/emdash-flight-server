/**
 * The tour's made-up server: the playground's website and week, as records in a database that lives only while
 * the website is built. Every record is made the way a server makes it, by the functions its screens and its
 * pages for sponsors call, and every page of the tour is what those functions answer for these records.
 */

import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { onMonday, onThursday, type Turn } from "../ai/talk.ts";
import { decided, FIRST, PACKAGES, PLACEMENT, readersOf, SITE, storyOf, TODAY } from "../../playground/story.ts";
import { mediaKit } from "../../src/flight/kit.ts";
import { askFor } from "../../src/flight/agreements.ts";
import { invoicePage, writeInvoice } from "../../src/flight/invoices.ts";
import { inspect } from "../../src/flight/inspect.ts";
import { screen } from "../../src/flight/screens.ts";
import { dayIn } from "../../src/flight/time.ts";
import { linksOf } from "../../src/flight/links.ts";
import { load } from "../../src/flight/load.ts";
import { proposalPage, propose } from "../../src/flight/proposals.ts";
import { bookRequest } from "../../src/flight/requests.ts";
import { connectPay, type Send } from "../../src/flight/pay.ts";
import { orderPage, sponsorPage } from "../../src/flight/sponsor.ts";
import { priceIn } from "../../src/flight/orders.ts";
import { type Actor, book, lately, save, type Table, type Values } from "../../src/flight/store.ts";

/** The address the made-up server would have. Nothing answers there. */
export const SERVER = "https://ads.loaf.example";
export const KEY = "loaf";
const at = (day: string, hour = 15): number => Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`) / 1000;
/** When each part of the story happens. */
export const WHEN = { asks: at(TODAY), agrees: at("2027-03-02"), runs: at("2027-03-11"), over: at("2027-03-15", 9) };
/** A key that looks like one of Stripe's and never was one. It is made here, so that nobody takes it for a leak. */
const STRIPE_KEY = `rk_live_${"a".repeat(24)}`;
const OWNER: Actor = { name: "owner@loaf.example", via: "screen" };

/** Two screens of the admin on a day of the week, as the blocks the server answers with: what is live, and a test of one request. */
async function admin(db: D1Database, now: number) {
	const all = await load(db, { now, current: true, refused: true });
	const bare = { changes: [], days: [], images: [], lately: await lately(db, dayIn(now, all.sites[0]?.time_zone ?? "UTC")) };
	const given = { targeting: "topic:recipes", device: "phone" };
	const tested = await inspect(db, all, given, now);
	return {
		overview: screen({ view: "overview" }, all, bare, SERVER, now),
		test: screen({ view: "test", given }, all, { ...bare, tested }, SERVER, now),
		chances: (tested?.flights ?? []).map(({ id, chance }) => ({ flight: id, chance })),
	};
}

/** The part of D1 that Flight uses, over a SQLite database in memory. */
function d1(sqlite: DatabaseSync): D1Database {
	const prepare = (text: string, values: SQLInputValue[] = []) => {
		const run = () => {
			const before = sqlite.prepare("SELECT total_changes() AS n").get() as { n: number };
			const results = sqlite.prepare(text).all(...values);
			const after = sqlite.prepare("SELECT total_changes() AS n, last_insert_rowid() AS id").get() as { n: number; id: number };
			return { results, meta: { changes: after.n - before.n, last_row_id: after.id } };
		};
		return {
			bind: (...bound: SQLInputValue[]) => prepare(text, bound),
			now: run,
			run: async () => run(),
			all: async () => run(),
			first: async () => run().results[0] ?? null,
		};
	};
	return {
		prepare,
		batch: async (statements: { now: () => unknown }[]) => {
			sqlite.exec("BEGIN");
			try {
				const results = statements.map((one) => one.now());
				sqlite.exec("COMMIT");
				return results;
			} catch (error) {
				sqlite.exec("ROLLBACK");
				throw error;
			}
		},
	} as unknown as D1Database;
}

/** A bucket nothing is in: the story's ads are words. */
const bucket = {
	get: async () => null,
	put: async () => null,
	delete: async () => undefined,
	head: async () => null,
	list: async () => ({ objects: [], truncated: false }),
} as unknown as R2Bucket;
const nobody = async () => false;
const never: typeof fetch = async () => {
	throw new Error("The tour asks no address for anything.");
};

/** Stripe, as far as this story needs it: a page to pay on, which was paid by the time anyone looks at it again. */
function stripe(): Send {
	let made: Record<string, unknown> | undefined;
	return async (url, init) => {
		const [, name] = new URL(url).pathname.slice("/v1/checkout/".length).split("/");
		const body = new URLSearchParams(String(init.body ?? ""));
		if (!url.includes("/checkout/sessions")) return Response.json({ data: [], has_more: false });
		if (!name) {
			made = {
				...{ id: "cs_live_made_up", status: "open", payment_status: "unpaid", url: "https://stripe.example/pay" },
				...{ client_reference_id: body.get("client_reference_id"), amount_total: Number(body.get("line_items[0][price_data][unit_amount]")) },
				currency: body.get("line_items[0][price_data][currency]"),
			};
			return Response.json(made);
		}
		if (name !== made?.id) return Response.json({ error: { code: "resource_missing" } }, { status: 404 });
		return Response.json({ ...made, status: "complete", payment_status: "paid", payment_intent: "pi_made_up" });
	};
}

export interface Told {
	/** The page, as the server answered it. */
	html: string;
	/** Its address on the made-up server. */
	path: string;
}

export async function tell() {
	const sqlite = new DatabaseSync(":memory:");
	const db = d1(sqlite);
	const add = (table: Table, values: Values, now = WHEN.asks) => save(db, table, null, values, OWNER, now);
	const story = storyOf(FIRST);
	const [first, last] = [story.days[0], story.days[story.days.length - 1]];

	// The website, its place for an ad and what it sells: what the playground's first step offers.
	const site = await add("sites", {
		...{ key: KEY, name: SITE, domains: "https://loaf.example", time_zone: "UTC", selling: true, color: "#9a3412" },
		pitch: "Bread, and the people who bake it. Home bakers read us every morning.",
		pages: "topic:recipes\ntopic:news",
	});
	const placement = await add("placements", { site_id: site, key: "article", name: PLACEMENT, selector: "", position: "" });
	const packs: number[] = [];
	for (const { name, voice, price } of PACKAGES)
		packs.push(
			await add("packages", {
				...{ site_id: site, name, placements: [placement], days: price.days, amount: String((price.amount ?? 0) / 100), currency: price.currency, voice },
				...{ early_days: price.early_days, early_percent: price.early_percent },
				about: `Your ad under the first paragraphs of every article, for ${voice === 25 ? "one reader in four" : `${voice}% of the readers`}, for a week.`,
			}),
		);

	// Who else is on it that week, as the playground has them.
	const others = new Map<number, number>();
	for (const { id, name, ads } of story.sponsors.slice(1)) {
		const flight = story.flights.find((one) => one.id === id) as (typeof story.flights)[number];
		const { id: order } = await book(
			db,
			{
				...{ sponsored: name, desc: ads[0].words.desc, ctatext: ads[0].words.ctatext, url: "https://example.com/", placements: [placement] },
				...{ kind: flight.tier === "house" ? "house" : "paid", starts: first, ends: flight.tier === "house" ? "" : last, voice: flight.voice },
				...{ pages: flight.pages ? [flight.pages] : [], hours: flight.hours ?? "" },
			},
			OWNER,
			WHEN.asks - 3600,
		);
		others.set(id, order);
	}

	const send = stripe();
	const ask = (path: string, now: number, init?: RequestInit) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(new Request(SERVER + path, init), db, key, link, async () => "reader", nobody, now, bucket, send);
	};
	const told = async (path: string, answer: Promise<Response>): Promise<Told> => {
		const response = await answer;
		if (response.status !== 200) throw new Error(`The tour's ${path} answers ${response.status}: ${(await response.text()).slice(0, 300)}`);
		return { path, html: await response.text() };
	};

	// 1. Offer.
	const kit = await told("/", mediaKit(db, KEY, WHEN.asks));
	const shop = await told(`/${KEY}/sponsor`, ask(`/${KEY}/sponsor`, WHEN.asks));

	// 2. Ask: Acme Tools sends its request, as the page's own form does.
	const { words } = FIRST;
	const sent = await ask(`/${KEY}/sponsor`, WHEN.asks, {
		method: "POST",
		headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			...{ form: "a".repeat(32), package: String(packs[FIRST.pack]), starts: first, quoted: "", format: "text" },
			...{ sponsored: words.sponsored, desc: words.desc, ctatext: words.ctatext, url: "https://acme.example/knives", website: "https://acme.example/" },
			...{ email: "dana@acme.example", note: "" },
		}).toString(),
	});
	if (sent.status !== 303) throw new Error(`The tour's request wasn't taken: ${(await sent.text()).slice(0, 400)}`);
	const waiting = new URL(sent.headers.get("Location") as string, SERVER).pathname;
	const asked = await told(waiting, ask(waiting, WHEN.asks));

	// 3. Agree: the website books it as a draft, proposes it, asks for an acceptance, and Acme accepts.
	const request = (sqlite.prepare("SELECT id FROM sponsor_requests").get() as { id: number }).id;
	const order = await bookRequest(db, request, null, "Glad to have you. The draft is yours until Friday.", OWNER, WHEN.agrees, "2027-03-05");
	await save(db, "sites", site, { business: "The Daily Loaf Ltd\n1 Mill Lane, Breadford" }, OWNER, WHEN.agrees);
	await save(db, "orders", order, { renew_days: 7, shares: true, reference: "ACME-0327" }, OWNER, WHEN.agrees);
	const whole = (now: number) => load(db, { now, whole: { orders: [order] } });
	await propose(
		db,
		"orders",
		order,
		{ sponsor: words.sponsored, note: "As we said on the phone: the article, for a week.", ends: "2027-03-05" },
		OWNER,
		WHEN.agrees,
	);
	const offered = (sqlite.prepare("SELECT key FROM proposals").get() as { key: string }).key;
	const proposed = await told(`/proposal/${offered}`, proposalPage(new Request(`${SERVER}/proposal/${offered}`), db, offered, nobody, WHEN.agrees));
	{
		const all = await whole(WHEN.agrees);
		await askFor(
			db,
			all.orders.find((one) => one.id === order),
			all,
			{ publisher: "The Daily Loaf Ltd\n1 Mill Lane, Breadford", sponsor: "Acme Tools Inc\n9 Whetstone Road, Edgeville" },
			OWNER,
			WHEN.agrees,
		);
	}
	const reading = await told(`${waiting}?agreement`, ask(`${waiting}?agreement`, WHEN.agrees + 3600));
	const mark = /name="mark" value="([a-f0-9]+)"/.exec(reading.html)?.[1];
	if (!mark) throw new Error("The tour's insertion order has nothing to accept.");
	const accepted = await ask(waiting, WHEN.agrees + 3600, {
		method: "POST",
		headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ do: "accept", mark, name: "Dana Whetstone" }).toString(),
	});
	if (accepted.status !== 303) throw new Error(`The tour's insertion order wasn't accepted: ${(await accepted.text()).slice(0, 400)}`);
	const paper = new URL(accepted.headers.get("Location") as string, SERVER);
	const agreed = await told(paper.pathname + paper.search, ask(paper.pathname + paper.search, WHEN.agrees + 3600));

	// Then they pay, on a page of the website's own Stripe account, and the website lets the ad run.
	await connectPay(db, { key: STRIPE_KEY }, OWNER, WHEN.agrees, send);
	const pay = await told(waiting, ask(waiting, WHEN.agrees + 4000));
	const owed = /name="owed" value="([^"]+)"/.exec(pay.html)?.[1];
	if (!owed) throw new Error("The tour's booking has nothing to pay.");
	const opened = await ask(waiting, WHEN.agrees + 4000, {
		method: "POST",
		headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ do: "pay", owed }).toString(),
	});
	if (!(await opened.text()).includes("stripe.example")) throw new Error(`The tour's sponsor wasn't sent on to pay (${opened.status}).`);
	await ask(`${waiting}?paid=cs_live_made_up`, WHEN.agrees + 4300);
	const received = sqlite.prepare("SELECT SUM(amount) AS n FROM payments WHERE order_id = ?").get(order) as { n: number };
	if (!received.n) throw new Error("The tour's sponsor paid, and the order doesn't say so.");
	await save(db, "orders", order, { status: "authorized" }, OWNER, WHEN.agrees + 7200);

	/** The same server, as an AI app works on it for its owner (ai/talk.ts). */
	const desk = (now: number) => ({ ...{ db, library: db, bucket, server: SERVER, now }, actor: { ...OWNER, via: "mcp" as const } });
	const talk: Turn[] = [];
	let screens: Awaited<ReturnType<typeof admin>> | undefined;
	// What the week counted: every reader of the playground's days, decided by the server's own code.
	const flights = sqlite.prepare("SELECT id, order_id, creative_id FROM flights").all() as { id: number; order_id: number; creative_id: number }[];
	const flightOf = (sponsor: number) => flights.find((one) => one.order_id === (sponsor === 1 ? order : others.get(sponsor))) as (typeof flights)[number];
	const total = sqlite.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
	const counted: { day: string; served: number; seen: number; clicks: number; readers: number }[] = [];
	for (const day of story.days) {
		const did = new Map<number, [number, number, number]>();
		const readers = readersOf(day);
		for (const reader of readers) {
			const sums = did.get(decided(story, reader, day).winner) ?? [0, 0, 0];
			did.set(decided(story, reader, day).winner, [sums[0] + 1, sums[1] + Number(reader.sees), sums[2] + Number(reader.sees && reader.presses)]);
		}
		for (const [sponsor, [served, seen, clicks]] of did)
			total.run(day, placement, flightOf(sponsor).id, site, flightOf(sponsor).creative_id, served, seen, clicks);
		sqlite.prepare("INSERT INTO requests (day, placement_id, requests, filled) VALUES (?, ?, ?, ?)").run(day, placement, readers.length, readers.length);
		const [served, seen, clicks] = did.get(1) ?? [0, 0, 0];
		counted.push({ day, served, seen, clicks, readers: readers.length });
		// 4. Run: the fourth day, at three in the afternoon. What the admin shows whoever is signed in then.
		if (dayIn(WHEN.runs, "UTC") === story.days[counted.length]) {
			screens = await admin(db, WHEN.runs);
			talk.push(...(await onThursday(desk(WHEN.runs), placement)));
		}
	}
	if (!screens) throw new Error("The tour's week has no day on which its admin is looked at.");

	// 6 and 7. Prove, settle and renew: the week is over.
	const links = await linksOf(db, order);
	const results = await told(
		`/results/${links.results}`,
		orderPage(new Request(`${SERVER}/results/${links.results}`), db, "results", links.results as string, nobody, WHEN.over, never, bucket),
	);
	const booking = await told(waiting, ask(waiting, WHEN.over));
	await writeInvoice(db, order, {}, OWNER, WHEN.over);
	const bill = sqlite.prepare("SELECT key, code FROM invoices").get() as { key: string; code: string };
	const invoice = await told(`/invoice/${bill.key}`, invoicePage(new Request(`${SERVER}/invoice/${bill.key}`), db, bill.key, nobody));
	const sold = sqlite.prepare("SELECT amount, currency FROM orders WHERE id = ?").get(order) as { amount: number; currency: string };
	const sum = (of: "served" | "seen" | "clicks" | "readers") => counted.reduce((all, one) => all + one[of], 0);
	/** What the notes beside the pages say, so that none of them is typed. */
	const facts = {
		...{ site: SITE, sponsor: words.sponsored, pack: PACKAGES[FIRST.pack].name, share: PACKAGES[FIRST.pack].voice, where: PLACEMENT },
		...{ price: priceIn(sold.amount, sold.currency), first, last, invoice: bill.code },
		...{ readers: sum("readers"), served: sum("served"), seen: sum("seen"), clicks: sum("clicks") },
		got: `${((sum("served") / sum("readers")) * 100).toFixed(1)}%`,
		/** Everything the website sells, as its page says it. */
		packs: PACKAGES.map(({ name, voice, price }) => ({ name, share: voice, price: priceIn(price.amount ?? 0, price.currency) })),
		/** What each booking gets of a request from a recipe page, on a phone, as the test on the fourth day says it. */
		chances: screens.chances
			.map(({ flight, chance }) => ({ name: story.sponsors.find(({ id }) => flightOf(id).id === flight)?.name ?? "", chance }))
			.sort((a, b) => b.chance - a.chance),
		words,
		/** The website's own ad, which a reader gets who hid the sponsor. */
		house: story.sponsors[story.sponsors.length - 1].ads[0].words,
	};
	// Last, because it books: nothing of it is on a page of the tour.
	talk.push(...(await onMonday(desk(WHEN.over), placement, order, [first, last])));
	return { facts, screens, talk, pages: { kit, shop, asked, proposed, agreed, pay, results, booking, invoice } };
}
