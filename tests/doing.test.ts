/** What an AI app does with ads, bookings and money. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { add, NOW, setUp, storage } from "./helpers.ts";
import { run } from "../src/flight/tools.ts";

async function served() {
	const records = await setUp();
	const { library, bucket, files, sqlite: shelf } = storage();
	const call = async (name: string, input: object = {}, via: "mcp" | "api" = "mcp"): Promise<any> =>
		JSON.parse(
			JSON.stringify(
				await run(name, { db: records.db, library, bucket, server: "https://ads.example", actor: { name: "assistant@example.com", via }, now: NOW }, input),
			),
		);
	return { ...records, call, shelf, files };
}
const packaged = (placement: number) => ({ name: "Sidebar", placements: [String(placement)], days: 7, voice: 25, amount: "100", currency: "USD" });

test("a package is booked at the price of its days, with what it says", async () => {
	const { db, call, site, creative, placement } = await served();
	const id = await add(db, "packages", { ...packaged(placement), post: "post", post_price: "40", early: "20:-10" });
	const booked = await call("book", { booking: "a", kind: "paid", package_id: id, creative_id: creative, starts: "2027-03-01" });
	assert.equal(booked.error, undefined);
	const { fields } = booked.order;
	assert.equal(fields.ends, "2027-03-07");
	const quoted = await call("quote", { package_id: id, starts: "2027-03-01" });
	assert.equal(booked.price[0], quoted.price);
	assert.equal(Number(booked.flights[0].fields.voice), 25);
	assert.equal(booked.mentions.length, 1, "its post comes along");
	assert.equal(Number(booked.flights[0].fields.price) + Number(booked.mentions[0].fields.price), Number(fields.amount));
	assert.equal((await call("book", { booking: "a", kind: "paid", package_id: id, creative_id: creative, starts: "2027-03-01" })).order.id, booked.order.id);
	const other = await call("book", {
		booking: "b",
		kind: "paid",
		package_id: id,
		creative_id: creative,
		starts: "2027-04-01",
		amount: "75",
		held_until: "2027-02-01",
	});
	assert.equal(other.order.fields.amount, "75.00");
	assert.match((await call("book", { booking: "c", kind: "paid", package_id: 99, creative_id: creative, starts: "2027-03-01" })).error, /no package 99/);
	await add(db, "sites", { pages: "/blog/* The blog" }, site);
	const one = await add(db, "packages", { ...packaged(placement), name: "One page", pages: ["/blog/*"], choose: true });
	const asked = { booking: "d", kind: "paid", package_id: one, creative_id: creative, starts: "2027-05-01" };
	assert.match((await call("book", asked)).error, /Give it in page: \/blog\/\*/);
	assert.match(JSON.stringify((await call("book", { ...asked, page: "/blog/*" })).flights[0].fields.pages), /blog/);
});

test("a booking can bring a new image ad and a post", async () => {
	const { call, placement, site, shelf } = await served();
	const img = `${"A".repeat(26)}.png`;
	shelf.exec(`INSERT INTO media (id, filename, mime_type, width, height, storage_key) VALUES ('1', 'a.png', 'image/png', 600, 300, '${img}')`);
	const ad = { format: "image", title: "Hosting", desc: "Fast", ctatext: "Go", url: "https://fabrikam.example/", img, alt: "A server" };
	const post = { kind: "episode", site_id: site, day: "2027-02-03" };
	const booked = await call("book", {
		booking: "a",
		kind: "paid",
		sponsor: "Fabrikam",
		...ad,
		placements: [placement],
		starts: "2027-02-01",
		ends: "2027-02-09",
		post,
	});
	assert.equal(booked.error, undefined);
	const made = await call("get", { kind: "creatives", id: booked.flights[0].fields.creative_id * 1 });
	assert.equal(made.record.fields.format, "image");
	assert.equal(booked.mentions[0].fields.kind, "episode");
	assert.match((await call("book", { booking: "b", kind: "paid", sponsor: "x", starts: "2027-02-01", post: { ...post, site_id: 9 } })).error, /no site 9/);
});

test("an AI app writes to a sponsor under an ad, and notes how a coupon did", async () => {
	const { db, call, creative, sponsor } = await served();
	const said = await call("write_to_sponsor", { creative_id: creative, words: "Could you send a larger logo?" });
	assert.match(JSON.stringify(said.sponsor_said), /larger logo/);
	assert.match((await call("coupon_redeemed", { creative_id: creative, times: 3 })).error, /isn’t a coupon/);
	const coupon = await add(db, "creatives", {
		...{
			sponsor_id: String(sponsor),
			format: "coupon",
			sponsored: "Northwind",
			title: "Ten off",
			desc: "x",
			ctatext: "Go",
			url: "https://northwind.example/",
			coupon: "TEN",
		},
	});
	assert.equal((await call("coupon_redeemed", { creative_id: coupon, times: 3 })).result, "Kept: 3.");
	assert.match(JSON.stringify((await call("get", { kind: "creatives", id: coupon })).acts), /3/);
	assert.match((await call("write_to_sponsor", { creative_id: 99, words: "x" })).error, /./);
});

test("a sponsor's own pictures are copied for ads", async () => {
	const { call, sqlite, sponsor, files } = await served();
	const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (one) =>
		one.charCodeAt(0),
	);
	const key = `sponsors/${"0a".repeat(16)}-${"0b".repeat(16)}.png`;
	files.set(key, { data: png, at: NOW });
	sqlite.exec(`INSERT INTO sponsor_pictures (sponsor_id, at, name, img, img_width, img_height) VALUES (${sponsor}, 1, 'Logo', '${key}', 1, 1)`);
	const { copied, error } = await call("take_pictures", { sponsor_id: sponsor, pictures: [1] });
	assert.equal(error, undefined);
	assert.equal(copied.length, 1);
	assert.ok(files.has(copied[0].key) && !copied[0].key.startsWith("sponsors/"));
	assert.match((await call("take_pictures", { sponsor_id: sponsor, pictures: [7] })).error, /none of these/);
});

test("an HTML ad gets its files, by the rules of a zip in the admin", async () => {
	const { db, call, creative, sponsor, files } = await served();
	const page = { name: "index.html", text: '<img src="a.gif"><a href="{{click}}">x</a>' };
	assert.match((await call("html_ad", { creative_id: creative, files: [page] })).error, /isn’t an HTML ad/);
	const html = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		format: "html",
		sponsored: "Northwind",
		url: "https://northwind.example/",
		size: "300x250",
	});
	const done = await call("html_ad", { creative_id: html, files: [page, { name: "a.gif", base64: "R0lGODlhAQABAAAAACw=" }] });
	assert.equal(done.error, undefined);
	assert.ok([...files.keys()].some((key) => key.endsWith("a.gif")));
	assert.match((await call("get", { kind: "creatives", id: html })).html, /a\.gif/);
	assert.match((await call("html_ad", { creative_id: html, files: [{ name: "a.gif", base64: "%" }] })).error, /isn’t base64/);
	assert.match((await call("html_ad", { creative_id: html, files: [{ name: "a.gif" }] })).error, /text or as base64/);
	assert.match((await call("html_ad", { creative_id: html, files: [{ name: "a.css", text: "x" }] })).error, /./);
});

test("the site's own ads take one step, and two of them an administrator", async () => {
	const { db, call, placement, site } = await served();
	const offer = await add(db, "packages", packaged(placement));
	const opened = await call("own_ad", { do: "open_page", site_id: site });
	assert.equal(opened.address, "https://ads.example/shop/sponsor", opened.error);
	const shown = await call("own_ad", { do: "advertise", placement_id: placement });
	assert.equal(shown.flights.length, 1, shown.error);
	assert.match((await call("own_ad", { do: "advertise", placement_id: placement })).result, /already/);
	assert.equal((await call("own_ad", { do: "test" })).flights.length, 1);
	for (const what of ["test", "open_page"]) assert.match((await call("own_ad", { do: what, site_id: site }, "api")).error, /Only an administrator/);
	assert.match((await call("own_ad", { do: "advertise" })).error, /Give the placement/);
	assert.match((await call("own_ad", { do: "open_page" })).error, /Give the site/);
	assert.ok(offer);
});

test("other companies' tags come out of every placement at once", async () => {
	const { db, call, placement } = await served();
	await add(db, "placements", { fill_1: "network" }, placement);
	assert.equal((await call("drop_tags")).result, "Taken out of placements: 1.");
	assert.equal((await call("drop_tags")).result, "Taken out of placements: 0.");
});

test("a spot is chosen on the website, and only proposed here", async () => {
	const { call, placement, sqlite } = await served();
	assert.match((await call("pick_spot", { do: "link", placement_id: placement, page: "https://elsewhere.example/" })).error, /full address of a page on Shop/);
	assert.match((await call("pick_spot", { do: "link", placement_id: placement, page: "https://shop.example/a#b" })).link, /^https:\/\/shop\.example\/a#[^#]+$/);
	assert.match((await call("pick_spot", { do: "look", placement_id: placement })).result, /Nothing was clicked yet/);
	assert.match((await call("pick_spot", { do: "drop", placement_id: placement })).result, /Nothing was changed/);
	assert.match((await call("pick_spot", { do: "look", placement_id: placement })).result, /no link/);
	assert.match((await call("pick_spot", { do: "look", placement_id: 9 })).error, /no placement 9/);
	sqlite.exec("UPDATE placements SET enabled = 0");
	assert.match((await call("pick_spot", { do: "link", placement_id: placement, page: "https://shop.example/a" })).error, /on first/);
});

test("pages are added to a site's list, and the others stay", async () => {
	const { call, site } = await served();
	assert.equal((await call("add_topics", { site_id: site, pages: ["topic:cooking Cooking", "/blog/* The blog"] })).result, "Added: 2.");
	const { pages, result } = await call("add_topics", { site_id: site, pages: ["topic:cooking Food", "topic:travel"] });
	assert.equal(result, "Added: 1.");
	assert.deepEqual(
		pages.map((one: { name: string }) => one.name),
		["Cooking", "The blog", "topic:travel"],
	);
	assert.match((await call("add_topics", { site_id: site, pages: ["x"], from_page: "https://elsewhere.example/" })).error, /page on this site/);
});

test("a booking moves, and one that was promised only once that was said", async () => {
	const { call, flight, sqlite } = await served();
	assert.match((await call("move_booking", { flight_id: flight, starts: "2027-02-01", ends: "2027-02-10" })).error, /^Nothing was moved/);
	const { result, error } = await call("move_booking", { flight_id: flight, starts: "2027-02-01", ends: "2027-02-10", promised: true });
	assert.match(result ?? error, /^Moved: Feb 1/);
	assert.deepEqual({ ...sqlite.prepare("SELECT starts, ends FROM orders").get() }, { starts: "2027-02-01", ends: "2027-02-10" });
});

test("one change to many is shown first, and undoes nothing newer", async () => {
	const { db, call, order } = await served();
	assert.match((await call("change_many", { kind: "orders", ids: [order], do: "pause", go: true })).error, /first, without go/);
	const { would, seen } = await call("change_many", { kind: "orders", ids: [order, 99], do: "pause" });
	assert.equal(would[0].cannot, undefined);
	await add(db, "orders", { name: "Newer" }, order);
	const late = await call("change_many", { kind: "orders", ids: [order], do: "pause", go: true, seen });
	assert.equal(late.changed.length, 0);
	const again = await call("change_many", { kind: "orders", ids: [order], do: "pause" });
	assert.equal((await call("change_many", { kind: "orders", ids: [order], do: "pause", go: true, seen: again.seen })).changed.length, 1);
	assert.equal((await call("get", { kind: "orders", id: order })).record.fields.status, "paused");
	assert.match((await call("change_many", { kind: "orders", ids: [order], do: "explode" })).error, /./);
	assert.match((await call("archive_old")).result, /Archived: 0/);
});

test("an order's lines have prices, its amount has parts, and a payment typed wrong goes", async () => {
	const { call, order, flight } = await served();
	const lines = await call("order_prices", { do: "lines", order_id: order, lines: [{ flight_id: flight, price: "1250.50" }] });
	assert.equal(lines.flights[0].fields.price, "1250.50", lines.error);
	assert.match((await call("order_prices", { do: "lines", order_id: order, lines: [{ flight_id: 99, price: "1" }] })).error, /isn’t a line/);
	assert.match((await call("order_prices", { do: "lines", order_id: order, lines: [{ price: "1" }] })).error, /not both/);
	const split = await call("order_prices", { do: "split", order_id: order, first: "2027-01-01", many: 2, deposit: 50 });
	assert.match(JSON.stringify(split.order), /2027-02-01/, split.error);
	await call("record_payment", { order_id: order, amount: "10.00", day: "2027-01-05" });
	const { payments } = await call("get", { kind: "orders", id: order });
	assert.equal(payments.length, 1);
	assert.equal((await call("remove_payment", { order_id: order, payment_id: payments[0].payment_id ?? payments[0].id })).result, "Removed.");
	assert.match((await call("remove_payment", { order_id: order, payment_id: 9 })).error, /./);
});

test("the operator's own numbers are added, changed and removed", async () => {
	const { call, order } = await served();
	const one = { name: "Newsletter opens", number: "1200", starts: "2027-01-05", source: "Mailchimp" };
	const { numbers, error } = await call("own_numbers", { do: "add", order_id: order, ...one });
	assert.equal(numbers?.length, 1, error);
	const number_id = numbers[0].number_id;
	const changed = await call("own_numbers", { do: "change", order_id: order, number_id, number: "1300" });
	assert.deepEqual([changed.numbers[0].name, changed.numbers[0].number, changed.numbers[0].starts], ["Newsletter opens", 1300, "2027-01-05"]);
	assert.match((await call("own_numbers", { do: "remove", order_id: order })).error, /from look/);
	assert.equal((await call("own_numbers", { do: "remove", order_id: order, number_id })).numbers.length, 0);
	assert.match((await call("own_numbers", { do: "look", order_id: 9 })).error, /no order 9/);
});

test("a save or a delete says first what it would do", async () => {
	const { call, order, sponsor, creative, sqlite } = await served();
	const kept = () => JSON.stringify(sqlite.prepare("SELECT * FROM orders").all());
	const before = kept();
	assert.match((await call("save", { kind: "orders", id: order, fields: { name: "Spring" }, dry_run: true })).would_change, /Spring/);
	assert.match((await call("save", { kind: "orders", id: order, fields: { status: "authorized" }, dry_run: true })).would_change, /^Nothing/);
	assert.match((await call("save", { kind: "sponsors", fields: { name: "New" }, dry_run: true })).would_change, /new record/);
	assert.match((await call("save", { kind: "orders", id: order, fields: { currency: "dollars", amount: "x" }, dry_run: true })).error, /./);
	assert.match((await call("delete", { kind: "sponsors", id: sponsor, dry_run: true })).result, /in use/);
	assert.equal(kept(), before);
	const { seen } = await call("get", { kind: "creatives", id: creative });
	await call("save", { kind: "creatives", id: creative, fields: { name: "Mine" } });
	assert.match((await call("save", { kind: "creatives", id: creative, seen, fields: { name: "Old" } })).error, /changed since/);
	const some = await call("list", { kind: "orders", only: ["starts"] });
	assert.deepEqual(some.records[0].fields, { starts: "2027-01-01" });
	assert.match((await call("list", { kind: "orders", only: ["nothing"] })).error, /no field “nothing”/);
});

test("links of invoices and previews are replaced and turned off", async () => {
	const { db, call, order, creative, site } = await served();
	await add(db, "sites", { business: "Shop Ltd" }, site);
	const written = await call("invoice", { do: "write", order_id: order, what: "rest" });
	const { id, link } = written.documents?.[0] ?? {};
	assert.ok(link, JSON.stringify(written).slice(0, 300));
	assert.notEqual((await call("invoice", { do: "new_link", order_id: order, invoice_id: id })).documents[0].link, link);
	assert.ok(!(await call("invoice", { do: "turn_off", order_id: order, invoice_id: id })).documents[0].link);
	assert.match((await call("invoice", { do: "turn_off", order_id: order })).error, /Give the document/);
	await call("preview_link", { creative_id: creative, page: "https://shop.example/a" });
	assert.match((await call("preview_link", { creative_id: creative, off: true })).result, /no longer works/);
});

test("the cards of an ad and what it says later are sent as lists", async () => {
	const { call, creative } = await served();
	const stretches = [{ from: "2027-04-01", desc: "Now with a pole." }];
	const saved = await call("save", { kind: "creatives", id: creative, fields: { stretches } });
	assert.match(JSON.stringify(saved.record ?? saved), /Now with a pole/);
	assert.match((await call("save", { kind: "creatives", id: creative, fields: { title: stretches } })).error, /list/);
});
