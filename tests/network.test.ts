/** What is sold on several websites, or on the entire network: one package and one order, right on every site it is on, also as the network grows. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { pricesTold, writeWords } from "../src/flight/agreements.ts";
import { renew } from "../src/flight/billing.ts";
import { decide } from "../src/flight/decide.ts";
import { tell } from "../src/flight/feeds.ts";
import { type Invoice, invoicePage, invoicesOf, writeInvoice } from "../src/flight/invoices.ts";
import { linksOf } from "../src/flight/links.ts";
import { load } from "../src/flight/load.ts";
import { joining, spread } from "../src/flight/network.ts";
import { proposalPage, proposalsFrom, propose } from "../src/flight/proposals.ts";
import { isWide, networkOf, PACKAGES, soldOn, SOLD_ON, sayNames, toPackages } from "../src/flight/reach.ts";
import { bookRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { orderPage, sponsorPage } from "../src/flight/sponsor.ts";
import { type Person, reaches } from "../src/flight/staff.ts";
import { type Actor, book, history, remove, save, type Values, wouldSave } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, d1, everything, NOW, r2, setUp, emailOf } from "./helpers.ts";

import "./platform.ts";
const { mediaKit } = await import("../src/flight/kit.ts");

const SERVER = "https://ads.example";
const HOUR = 3600;
const FORM = "0123456789abcdef0123456789abcdef";

/** Two more websites beside the shop. One placement each, and in the shop one more that is no part of the network. */
async function network() {
	const records = await setUp();
	const { db, sqlite, site, placement, flight } = records;
	await remove(db, "flights", flight, ACTOR, NOW);
	await add(db, "sites", { selling: true }, site);
	const grow = async (name: string, more: Values = {}) => {
		const key = name.toLowerCase();
		const id = await add(db, "sites", { name, key, domains: `${key}.example`, time_zone: "UTC", selling: true });
		return { site: id, placement: await add(db, "placements", { site_id: String(id), name: `${name} top`, key: "top", ...more }) };
	};
	const [news, blog] = [await grow("News"), await grow("Blog")];
	const kept = await add(db, "placements", { site_id: String(site), name: "Own", key: "own", network: false });
	const sell = (values: Values = {}, id: number | null = null) =>
		add(db, "packages", { name: "Everywhere", days: 7, voice: 50, amount: "300", currency: "usd", ...values }, id);
	const ask = (key: string, body?: Record<string, string>, link?: string) =>
		sponsorPage(
			new Request(`${SERVER}/${key}/sponsor${link ? `/${link}` : ""}`, {
				...(body && {
					method: "POST",
					headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams(body).toString(),
				}),
			}),
			db,
			key,
			link,
			async () => "one",
			async () => false,
			NOW,
			r2().bucket,
		);
	const read = async (key: string, link?: string) => (await (await ask(key, undefined, link)).text()).replace(/^.*?<main>/s, "");
	/** Ask for a package on one of the websites, and give the request's key. */
	const request = async (key: string, pack: number, more: Record<string, string> = {}) => {
		const sent = await ask(key, {
			...{ form: FORM, package: String(pack), starts: "2027-01-12", sponsored: "Contoso", website: "https://contoso.example/", email: "ada@contoso.example" },
			...{ desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start", note: "", ...more },
		});
		assert.equal(sent.status, 303, String((await sent.text()).match(/class="problem"[^>]*>[^<]+/g)));
		return String(sent.headers.get("Location")?.split("/").at(-1));
	};
	/** An order for the entire network that runs, with half of each place. */
	const booked = async (more: Values = {}) => {
		const { id } = await book(
			db,
			{
				...{ booking: "b", sponsored: "Contoso", desc: "Hi.", ctatext: "See", url: "https://contoso.example/", kind: "paid", network: true, voice: 50 },
				...{ starts: "2027-01-01", ends: "2027-01-31", amount: "300", currency: "usd", name: "Everywhere", ...more },
			},
			ACTOR,
			NOW,
		);
		return id;
	};
	const flightsOf = async (order: number) => (await everything(db)).flights.filter((one) => one.order_id === order).sort((a, b) => a.id - b.id);
	const orderOf = async (id: number) => (await everything(db)).orders.find((one) => one.id === id)!;
	const alerts = () => (sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[]).map((one) => ({ ...one }));
	return { ...records, placement, news, blog, kept, grow, sell, ask, read, request, booked, flightsOf, orderOf, alerts };
}
const only = (sites: number[]): Actor & Person => ({ ...ACTOR, job: "sell", sites });

test("the network is every placement that is a part of it, and SQL and code agree on which", async () => {
	const { db, sqlite, site, placement, news, blog, kept, grow, sell } = await network();
	const off = await grow("Off", { enabled: false });
	const pictures = await grow("Pictures", { formats: ["image"] });
	const mail = await add(db, "placements", { site_id: String(await emailOf(db, site)), name: "Letter", formats: ["banner"], sizes: ["300x250"] });
	const leaving = await add(db, "placements", { site_id: String(site), name: "Leaving", position: "leaving" });
	const closed = await grow("Closed");
	await add(db, "sites", { enabled: false }, closed.site);
	for (const kind of ["text", "image", "banner"])
		sqlite.exec(`INSERT INTO packages (site_id, name, days, placements, network) VALUES (${site}, '${kind}', 7, '', '${kind}')`);
	const chosen = await sell({ placements: [String(placement), String(news.placement)] });
	const own = await sell({ name: "Own", placements: [String(kept)] });

	const all = await everything(db);
	const its = (kind: string) => networkOf(kind, all.placements, all.sites).map((one) => one.id);
	assert.deepEqual(its("text"), [placement, news.placement, blog.placement]);
	for (const out of [kept, off.placement, mail, leaving, closed.placement]) assert.ok(!its("text").includes(out) && !its("banner").includes(out));
	assert.ok(its("image").includes(pictures.placement));
	const rows = toPackages((await db.prepare(PACKAGES).all()).results);
	for (const kind of ["text", "image", "banner"])
		assert.deepEqual((rows.find((one) => one.name === kind)?.placements ?? "").split(",").filter(Boolean).map(Number).sort(), its(kind).sort(), kind);
	// Which packages a site sells is asked in both too.
	for (const { id } of all.sites) {
		const read = toPackages((await db.prepare(SOLD_ON).bind(id).all()).results).map((one) => one.id);
		assert.deepEqual(
			read,
			soldOn(all, id).map((one) => one.id),
			`site ${id}`,
		);
	}
	const sold = (id: number) => soldOn(all, id).map((one) => one.id);
	assert.ok(sold(news.site).includes(chosen) && !sold(news.site).includes(own) && !sold(blog.site).includes(chosen));
	const wide = (id: number) => isWide(all.packages.find((one) => one.id === id)!, all.placements);
	assert.deepEqual([wide(chosen), wide(own)], [true, false]);
	assert.equal(sayNames(["A", "B", "C", "D", "E", "F"]), "A, B, C and 3 other websites");
});

test("a package for several websites is on the page of each, with the same price, and on no other", async () => {
	const { db, placement, news, sell, read } = await network();
	const pack = await sell({ name: "Two of three", placements: [String(news.placement), String(placement)] });
	const [shop, other, blog] = [await read("shop"), await read("news"), await read("blog")];
	for (const page of [shop, other]) assert.ok(page.includes("Two of three") && page.includes("$300.00"));
	// Each says its own name first.
	assert.match(shop, /7 days on Shop and News/);
	assert.match(other, /7 days on News and Shop/);
	assert.ok(!blog.includes("Two of three"));
	const kit = async (key: string) => (await mediaKit(db, key, NOW, SERVER)).text();
	assert.ok((await kit("news")).includes("Two of three") && (await kit("shop")).includes("on Shop and News") && !(await kit("blog")).includes("Two of three"));
	// It has a website of its own, which its codes and its terms are from: one of its placements'.
	const its = async () => (await everything(db)).packages.find((one) => one.id === pack)!;
	assert.equal((await its()).site_id, 1);
	await sell({ site_id: String(news.site) }, pack);
	assert.equal((await its()).site_id, news.site);
	await assert.rejects(sell({ pages: ["/blog/*"] }, pack), /page/);
	await assert.rejects(sell({ choose: true }, pack), /page/);
	assert.match((await history(db, "packages", pack))[0].what, /website|site/i);
});

test("days are free only where every website has room", async () => {
	const { db, order, creative, placement, news, sell, read, flightValues } = await network();
	const pack = await sell({ placements: [String(placement), String(news.placement)] });
	await add(db, "flights", {
		...{ ...flightValues, order_id: String(order), creative_id: String(creative), placement_id: String(news.placement) },
		...{ voice: 60, starts: "2027-01-10", ends: "2027-01-20" },
	});
	// 60 of 100 are sold on one of the two, so nobody can start there before the 21st, whichever page they are on.
	for (const key of ["shop", "news"]) assert.match(await read(key), /January 21/, key);
	const call = (input: object) =>
		run("availability", { db, library: db, bucket: r2().bucket, server: SERVER, actor: { name: "a", via: "mcp" }, now: NOW }, input) as Promise<any>;
	const said = await call({ package_id: pack });
	assert.equal(said.can_start[0].from, "2027-01-21");
	assert.equal(said.where, "Shop and News");
});

test("what is asked for on one website is booked on all of them, and is kept with the one it was asked on", async () => {
	const { db, site, placement, news, blog, sell, read, request, flightsOf, orderOf } = await network();
	const pack = await sell({ placements: [String(placement), String(news.placement), String(blog.placement)], post: "post", post_price: "90" });
	assert.match(await read("news"), /sponsored post that Shop makes with you/);
	const key = await request("news", pack, { brief: "Boots." });
	const [one] = (await everything(db)).requests;
	assert.equal(one.site_id, news.site);
	assert.match(JSON.parse(one.agreed).where, /News: News top; Shop: Top; Blog: Blog top/);
	assert.match(JSON.parse(one.agreed).post, /, on Shop$/);
	const order = await bookRequest(db, one.id, null, "", ACTOR, NOW);
	const flights = await flightsOf(order);
	assert.equal(flights[0].placement_id, news.placement, "the site they asked comes first");
	assert.deepEqual(flights.map((each) => each.placement_id).sort(), [placement, news.placement, blog.placement].sort());
	// Nobody splits a cent: the lines add up to the price.
	const all = await everything(db);
	const mention = all.mentions.find((each) => each.order_id === order)!;
	assert.equal(mention.site_id, site, "a post is on the package’s own website");
	assert.equal(flights.reduce((so, each) => so + (each.price ?? 0), 0) + (mention.price ?? 0), 30000);
	assert.equal((await orderOf(order)).network, 0);
	const page = await read("news", key);
	assert.ok(page.includes("Your ad on News, Shop and Blog") || page.includes("Your ad on News, Blog and Shop"));
});

test("someone who works on some of the websites can't sell, book or change what reaches the others", async () => {
	const { db, site, placement, news, sell, request, booked, orderOf } = await network();
	const both = await sell({ placements: [String(placement), String(news.placement)] });
	const mine = only([site]);
	const values = { name: "Mine", days: 7 };
	await assert.rejects(save(db, "packages", null, { ...values, placements: [String(placement), String(news.placement)] }, mine, NOW), /can be chosen/);
	await assert.rejects(save(db, "packages", null, { ...values, network: "text" }, mine, NOW), /sites you don’t work on/);
	const own = await sell({ name: "Own", placements: [String(placement)] });
	assert.deepEqual([await reaches(db, mine, "packages", both), await reaches(db, mine, "packages", own)], [true, false]);
	// They see it, because it is sold on a website of theirs.
	const theirs = await load(db, { now: NOW, sites: [site] });
	assert.deepEqual(
		theirs.packages.map((one) => one.id),
		[both, own],
	);
	assert.ok(theirs.placements.every((one) => one.site_id === site));
	await request("shop", both);
	await assert.rejects(bookRequest(db, 1, null, "", mine, NOW), /don’t work on/);
	const order = await booked();
	assert.equal(await reaches(db, mine, "orders", order), true);
	await assert.rejects(
		book(
			db,
			{ booking: "c", sponsored: "New", desc: "x", ctatext: "y", url: "https://x.example/", kind: "paid", network: true, starts: "2027-03-01" },
			mine,
			NOW,
		),
		/don’t work on/,
	);
	assert.equal((await orderOf(order)).name, "Everywhere");
});

test("a package for the entire network sells the websites it has on the day", async () => {
	const { db, news, grow, sell, read, request, flightsOf, orderOf } = await network();
	const pack = await sell({ network: "text" });
	assert.match(await read("blog"), /7 days on the entire network of 3 websites: Blog, Shop and News/);
	const later = await grow("Later");
	assert.match(await read("later"), /the entire network of 4 websites/);
	await request("blog", pack);
	const [one] = (await everything(db)).requests;
	assert.equal(one.network, 1);
	assert.match(JSON.parse(one.agreed).where, /^The entire network, with the websites that are added while your ad runs/);
	// A placement that goes before it is booked is left out, and doesn't stop the booking.
	await remove(db, "placements", news.placement, ACTOR, NOW);
	const order = await bookRequest(db, one.id, null, "", ACTOR, NOW);
	assert.equal((await flightsOf(order)).length, 3);
	assert.deepEqual([(await orderOf(order)).network, (await orderOf(order)).placed.split(",").length], [1, 3]);
	assert.ok((await flightsOf(order)).some((each) => each.placement_id === later.placement));
	await assert.rejects(sell({ network: "html" }), /kind of ad/);
	await assert.rejects(sell({ network: "banner" }), /takes banner/);
	const all = await everything(db);
	const drawn = JSON.stringify(screen({ view: "packages", id: pack }, all, { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.match(drawn, /entire network/i);
});

test("an order for the network goes on what joins it, for its days that are left and at no cost", async () => {
	const { db, news, grow, booked, flightsOf, orderOf, alerts } = await network();
	const order = await booked();
	const before = await flightsOf(order);
	assert.equal(before.length, 3);
	await spread(db, NOW);
	assert.deepEqual([(await flightsOf(order)).length, alerts().length], [3, 0], "nothing joined");

	const later = await grow("Later");
	const kept = await grow("Kept", { network: false });
	const image = await grow("Pictures", { formats: ["image"] });
	await spread(db, NOW + HOUR);
	const flights = await flightsOf(order);
	assert.equal(flights.length, 4);
	const joined = flights.at(-1)!;
	assert.deepEqual(
		[joined.placement_id, joined.joined, joined.price, joined.pays, joined.voice, joined.starts, joined.creative_id],
		[later.placement, 1, null, "free", 50, "2027-01-10", before[0].creative_id],
	);
	assert.ok(!flights.some((one) => [kept.placement, image.placement].includes(one.placement_id)));
	const shown = await decide(db, { v: 1, site: "later", placements: [{ id: "top" }] }, "https://later.example", NOW + 2 * HOUR);
	assert.ok(shown);
	assert.equal(alerts().length, 1);
	assert.match(alerts()[0].text, /Later top on Later: order #/);
	assert.match((await history(db, "orders", order))[0].what, /Later top on Later/);

	// Once is enough, and what someone deleted stays away.
	await spread(db, NOW + 2 * HOUR);
	assert.equal((await flightsOf(order)).length, 4);
	await remove(db, "flights", joined.id, ACTOR, NOW + 2 * HOUR);
	await spread(db, NOW + 3 * HOUR);
	assert.equal((await flightsOf(order)).length, 3);
	assert.equal((await orderOf(order)).amount, 30000);
	// One that stops being a part of it keeps what it has.
	await add(db, "placements", { network: false }, news.placement);
	await spread(db, NOW + 4 * HOUR);
	assert.equal((await flightsOf(order)).length, 3);
});

test("nothing that was sold there gives way to it, and it goes there once the days are free", async () => {
	const { db, order: other, creative, grow, booked, flightsOf, flightValues } = await network();
	const order = await booked();
	const later = await grow("Later");
	const taken = await add(db, "flights", {
		...{ ...flightValues, order_id: String(other), creative_id: String(creative), placement_id: String(later.placement), voice: 80 },
	});
	await spread(db, NOW);
	assert.equal((await flightsOf(order)).length, 3);
	const all = await everything(db);
	const [one] = joining(all.orders.find((each) => each.id === order)!, all, NOW);
	assert.match(one.why, /Its days aren’t free there: others have/);
	await remove(db, "flights", taken, ACTOR, NOW);
	await spread(db, NOW);
	assert.equal((await flightsOf(order)).length, 4);
});

test("only an order that goes on, and says so, spreads", async () => {
	const { db, grow, booked, flightsOf, orderOf } = await network();
	const over = await booked({ booking: "over", ends: "2027-01-09" });
	const some = await booked({ booking: "some", network: false, placements: [1], voice: 10 });
	const ended = await booked({ booking: "cancelled", voice: 10 });
	await add(db, "orders", { status: "cancelled" }, ended);
	const kept = await grow("Later");
	await spread(db, NOW);
	assert.deepEqual([(await flightsOf(over)).length, (await flightsOf(some)).length, (await flightsOf(ended)).length], [3, 1, 3]);
	// Turned on later, it takes what joins from then on, and not what was there before and nobody agreed to.
	await add(db, "orders", { network: true }, some);
	await spread(db, NOW);
	assert.equal((await flightsOf(some)).length, 1);
	assert.ok((await orderOf(some)).placed.split(",").includes(String(kept.placement)));
	const next = await grow("Next");
	await spread(db, NOW);
	assert.deepEqual(
		(await flightsOf(some)).map((one) => one.placement_id),
		[1, next.placement],
	);
});

test("a write that is refused leaves the whole order as it was", async () => {
	const { db, sqlite, grow, booked, flightsOf, orderOf } = await network();
	const order = await booked();
	await grow("Later");
	const kept = async () => [await flightsOf(order), (await orderOf(order)).placed, await history(db, "orders", order)];
	const before = await kept();
	for (const last of [/INSERT INTO flights/, /INSERT INTO changes .* 'order'/]) {
		const refusing = d1(sqlite, (text) => {
			if (last.test(text)) throw new Error("D1_ERROR: refused by the test");
		});
		await assert.rejects(spread(refusing, NOW), /refused by the test/);
		assert.deepEqual(await kept(), before);
	}
	await spread(db, NOW);
	assert.equal((await flightsOf(order)).length, 4);
});

test("what joined is on the papers as the network, never as a price, and a renewal takes it along", async () => {
	const { db, site, grow, booked, flightsOf, orderOf } = await network();
	await add(db, "sites", { business: "Loaf Ltd", terms: "Pay." }, site);
	const order = await booked();
	const lines = async () => {
		const all = await load(db, { now: NOW, whole: { orders: [order] } });
		const its = all.orders.find((one) => one.id === order)!;
		return { prices: pricesTold(its, all), words: writeWords(its, all, all.sites[0], { publisher: "", sponsor: "" } as never, 0) };
	};
	const before = await lines();
	await grow("Later");
	await spread(db, NOW);
	const after = await lines();
	assert.deepEqual(after.prices, before.prices);
	assert.deepEqual(after.words.lines, before.words.lines);
	assert.match(JSON.stringify(after.words.lines), /Also on websites that are added while it runs, at no extra cost/);

	assert.ok(await writeInvoice(db, order, {}, ACTOR, NOW));
	const [bill] = await invoicesOf(db, order);
	assert.equal(bill.amount, 30000);
	const paper = await (await invoicePage(new Request(`${SERVER}/invoice/x`), db, (bill as Invoice).key as string, async () => false)).text();
	for (const name of ["Shop", "News", "Blog"]) assert.ok(paper.includes(name), name);

	const next = await renew(db, order, { starts: "2027-02-01" }, ACTOR, NOW);
	const flights = await flightsOf(next.id);
	assert.deepEqual([flights.length, flights.some((one) => one.joined)], [4, false], "it is a place like the others now");
	assert.equal((await orderOf(next.id)).network, 1);
	await add(db, "orders", { status: "authorized" }, next.id);
	await spread(db, NOW);
	assert.equal((await flightsOf(next.id)).length, 4);
});

test("a proposal, a feed and the tools say every website", async () => {
	const { db, sell, booked, blog } = await network();
	const pack = await sell({ network: "text" });
	await propose(db, "packages", pack, { sponsor: "Contoso", starts: "2027-02-01", ends: "2027-01-24", note: "", price: "" }, ACTOR, NOW);
	const [one] = await proposalsFrom(db, "packages", pack);
	const said = await (await proposalPage(new Request(`${SERVER}/proposal/x`), db, String(one.key), async () => false, NOW)).text();
	for (const name of ["Shop", "News", "Blog", "Websites that are added while your ad runs are included"]) assert.ok(said.includes(name), name);

	const call = (name: string, input: object) =>
		run(name, { db, library: db, bucket: r2().bucket, server: SERVER, actor: { name: "a", via: "mcp" }, now: NOW }, input) as Promise<any>;
	const ad = { sponsor: "Contoso", desc: "Hi.", ctatext: "See", url: "https://contoso.example/" };
	const made = await call("book", { booking: "x", ...ad, kind: "paid", starts: "2027-02-01", package_id: pack });
	assert.equal(made.flights.length, 3);
	assert.equal(made.order.fields.network, true);
	assert.match((await call("quote", { package_id: pack, starts: "2027-02-01" })).where, /entire network of 3 websites/);
	const some = await call("book", { booking: "y", ...ad, kind: "comp", starts: "2027-05-01", placements: [1, blog.placement] });
	assert.deepEqual([some.flights.length, some.order.fields.network], [2, false]);
	const order = await booked({ booking: "z", voice: 10 });
	const told = (await tell(db, "order", order, false, NOW))!;
	assert.deepEqual([told.sites, told.entire_network], ["Blog; News; Shop", "yes"]);
});

test("a sponsor's results are summed up by website, and each email names them all", async () => {
	const { db, sqlite, booked, flightsOf } = await network();
	const order = await booked();
	for (const [at, one] of (await flightsOf(order)).entries())
		sqlite.exec(`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks)
			SELECT '2027-01-09', ${one.placement_id}, ${one.id}, site_id, ${one.creative_id}, ${(at + 1) * 1000}, 10, 1 FROM placements WHERE id = ${one.placement_id}`);
	const key = (await linksOf(db, order)).results as string;
	const text = (await (await orderPage(new Request(`${SERVER}/results/${key}`), db, "results", key, async () => false, NOW)).text()).replace(
		/<style>.*?<\/style>/s,
		"",
	);
	assert.match(text, /Results: Contoso on Shop, News and Blog/);
	assert.match(text, /<th scope="col">Website<\/th>.*?Shop<\/th><td>1,000.*?News<\/th><td>2,000.*?Blog<\/th><td>3,000/s);
	assert.match(text, /News: News top/);
	const drawn = JSON.stringify(screen({ view: "orders", id: order }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.match(drawn, /By website/);
});

test("a form that is only tried says the same as one that is saved", async () => {
	const { db, news, placement } = await network();
	const values = { name: "X", days: 7, placements: [String(placement), String(news.placement)], voice: 0, amount: "", currency: "" };
	assert.ok(await wouldSave(db, "packages", null, values, ACTOR, NOW));
});

test("a proposal for several websites says what the placements of all of them did", async () => {
	const { db, sqlite, sell, placement, news, blog, kept } = await network();
	const put = sqlite.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES (?, ?, 1, ?, 1, ?, ?, 0)");
	const asked = sqlite.prepare("INSERT INTO requests (day, placement_id, requests) VALUES (?, ?, ?)");
	for (let one = 20; one <= 31; one++)
		for (const [spot, site, served] of [
			[placement, 1, 1000],
			[news.placement, news.site, 200],
			[blog.placement, blog.site, 30],
			[kept, 1, 400000],
		]) {
			put.run(`2026-12-${one}`, spot, site, served, served / 2);
			asked.run(`2026-12-${one}`, spot, served);
		}
	const pack = await sell({ network: "text" });
	const offer = { sponsor: "Contoso", starts: "2027-02-01", ends: "2027-01-24", note: "", price: "", past: true };
	const said = async (pack: number) => {
		await propose(db, "packages", pack, offer, ACTOR, NOW);
		const [one] = await proposalsFrom(db, "packages", pack);
		return (await proposalPage(new Request(`${SERVER}/proposal/x`), db, String(one.key), async () => false, NOW)).text();
	};
	// 12 days of 1,230 views. What is no part of the network isn't in it.
	assert.match(await said(pack), /asked for an ad 14,760, served 14,760, seen 7,380/);
	const one = await sell({ site_id: String(news.site), name: "News only", placements: [String(news.placement)] });
	assert.match(await said(one), /asked for an ad 2,400, served 2,400, seen 1,200/);
});
