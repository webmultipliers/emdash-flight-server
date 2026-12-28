/** What an AI app and a program can do with emails: a channel beside the websites, with its own setup, test and results. */

import assert from "node:assert/strict";
import { test } from "node:test";

import "./platform.ts";
import { add, emailOf, everything, NOW, setUp, storage } from "./helpers.ts";

const { run } = await import("../src/flight/tools.ts");
const { picture, write } = await import("../src/flight/mail.ts");

const PNG = (letter: string) => `${letter.repeat(26)}.png`;
const READER = { bot: false, ahead: false, hosted: false, flood: false, only: false };

/** A website and an email sold with it, a banner in the media library, and a way to ask a tool. */
async function world() {
	const made = await setUp();
	const { db, site, sponsor } = made;
	const { library, bucket, sqlite: shelf } = storage();
	for (const letter of ["A", "B"]) {
		await bucket.put(PNG(letter), new TextEncoder().encode(letter));
		shelf.exec(
			`INSERT INTO media (id, filename, mime_type, width, height, storage_key) VALUES ('${letter}', '${letter}.png', 'image/png', 1200, 200, '${PNG(letter)}')`,
		);
	}
	const email = await emailOf(db, site);
	const top = await add(db, "placements", { site_id: String(email), name: "Top", key: "top", sizes: ["600x100"] });
	const call = async (name: string, input: object = {}): Promise<any> =>
		JSON.parse(
			JSON.stringify(await run(name, { db, library, bucket, server: "https://ads.example", actor: { name: "ada@example.com", via: "mcp" }, now: NOW }, input)),
		);
	const banner = (letter: string, owner = sponsor, url = `https://northwind.example/${letter}`) =>
		add(db, "creatives", { sponsor_id: String(owner), format: "banner", img: PNG(letter), img_width: 1200, img_height: 200, alt: `Ad ${letter}`, url });
	const opens = async (reader: string, codes = true) => {
		const work: Promise<unknown>[] = [];
		const asked = { site: "shop", placement: "top", email: codes ? "jan-1" : "", reader: codes ? reader : "" };
		await picture(db, bucket, asked, NOW, READER, (one) => void work.push(one), 0);
		await Promise.all(work);
		await write(db);
	};
	return { ...made, email, top, call, banner, opens };
}

test("the overview and the lists have websites and emails apart", async () => {
	const { call, site, email, top, placement } = await world();
	const said = await call("overview");
	assert.deepEqual(
		said.sites.map((one: any) => one.id),
		[site],
	);
	assert.deepEqual(
		said.emails.map(({ id, sold_with }: any) => [id, sold_with]),
		[[email, site]],
	);
	assert.deepEqual(Object.fromEntries(said.placements.map((one: any) => [one.id, one.channel])), { [placement]: "web", [top]: "email" });
	const ids = async (kind: string) => (await call("list", { kind })).records.map((one: any) => one.id);
	assert.deepEqual([await ids("sites"), await ids("emails")], [[site], [email]]);
	const { found } = await call("find", { words: "weekly" });
	assert.ok(
		found.some((one: any) => one.kind === "emails" && one.id === email),
		"it is found by its name",
	);
	assert.match((await call("get", { kind: "sites", id: email })).error, /is an email.*kind emails/);
});

test("an email is added and changed, and has from its website what it doesn't say itself", async () => {
	const { call, db, site, email } = await world();
	const made = await call("save", { kind: "emails", fields: { name: "Launch notes", sold_with: site } });
	assert.equal(made.record.kind, "emails");
	assert.equal(made.record.fields.key, "launch-notes");
	assert.equal(made.record.fields.sold_with, String(site));
	assert.ok(!("invoice_prefix" in made.record.fields) && !("time_zone" in made.record.fields), "its website says those");
	const id = made.record.id;
	const own = await call("save", { kind: "emails", id, fields: { sold_with: 0, time_zone: "Europe/Amsterdam", invoice_prefix: "mail-", selling: true } });
	assert.deepEqual([own.record.fields.time_zone, own.record.fields.invoice_prefix, own.record.fields.selling], ["Europe/Amsterdam", "MAIL-", true]);
	const off = await call("save", { kind: "emails", id: email, fields: { enabled: false } });
	assert.equal(off.record.fields.enabled, false);
	assert.equal((await everything(db)).sites.find((one) => one.id === email)?.channel, "email");
	assert.match((await call("save", { kind: "emails", id: email, fields: { pages: "/blog/*" } })).error, /no field “pages”/);
	assert.match((await call("save", { kind: "emails", id: site, fields: { name: "Mine" } })).error, /./, "a website isn't one");
	assert.match((await call("delete", { kind: "emails", id })).result ?? "", /./);
	assert.ok(!(await everything(db)).emails.some((one) => one.id === id));
});

test("its code comes with whether it works", async () => {
	const { call, db, email, site, order, top, banner, opens } = await world();
	const before = await call("website_code", { site_id: email });
	assert.equal(before.script, undefined, "an email runs no script");
	const [spot] = before.placements;
	assert.equal(spot.placement_id, top);
	assert.match(spot.first_loaded, /Not yet/);
	const tags = JSON.stringify(spot.email_tags);
	assert.match(tags, /\/v1\/e\/weekly\d+\/top\/img/, "under the email's own key");
	await add(db, "flights", { order_id: String(order), creative_id: String(await banner("A")), placement_id: String(top), tier: "paid", starts: "2027-01-01" });
	await opens("ada", false);
	const [loaded] = (await call("get", { kind: "emails", id: email })).placements;
	assert.equal(loaded.first_loaded, new Date(NOW * 1000).toISOString().slice(0, 10));
	assert.match(loaded.wrong_with_its_code, /codes for the email and the reader aren’t filled in/);
	const alone = await call("get", { kind: "placements", id: top });
	assert.equal(JSON.stringify(alone.to_paste.email_tags), tags, "a placement's own answer has the same code");
	assert.ok((await call("website_code", { site_id: site })).script);
	assert.match((await call("check_page", { site_id: email, page: "https://shop.example/" })).error, /has no page/);
	assert.match((await call("add_topics", { site_id: email, pages: ["/x X"] })).error, /has no pages/);
});

test("a test says what part of the readers gets each ad, and where a click leads", async () => {
	const { call, db, email, order, sponsor, top, banner } = await world();
	const creative = await banner("A");
	const flight = await add(db, "flights", {
		...{ order_id: String(order), creative_id: String(creative), placement_id: String(top), tier: "paid", voice: 25, starts: "2027-01-01" },
	});
	const said = await call("test_request", { placement_id: top });
	assert.equal(said.channel, "email");
	assert.equal(said.readers_who_get_nothing, "0%");
	assert.equal(said.flights[0].flight.id, flight);
	assert.equal(said.flights[0].readers, "100%");
	assert.equal(said.flights[0].ads[0].creative_id, creative);
	assert.match(said.flights[0].ads[0].click_opens, /^https:\/\/northwind\.example\/A/);
	// A competitor below it gets only the readers that it leaves.
	const rival = await add(db, "sponsors", { name: "Contoso", categories: "tents" });
	await add(db, "sponsors", { categories: "tents" }, sponsor);
	const theirs = await add(db, "orders", { sponsor_id: String(rival), kind: "paid", status: "authorized", starts: "2027-01-01", amount: "100" });
	const below = await add(db, "placements", { site_id: String(email), name: "Below", key: "below", sizes: ["600x100"] });
	await add(db, "flights", {
		...{ order_id: String(theirs), creative_id: String(await banner("B", rival)), placement_id: String(below), tier: "paid", voice: 10, starts: "2027-01-01" },
	});
	const kept = await call("test_request", { placement_id: below });
	assert.deepEqual([kept.readers_who_get_nothing, kept.flights[0].readers], ["100%", "0%"]);
	assert.match(kept.flights[0].note, /competitor's ad in another placement of this email/);
	const { record } = await call("get", { kind: "flights", id: kept.flights[0].flight.id });
	assert.deepEqual(
		record.never_beside.map((one: any) => [one.placement, one.why]),
		[["Top", "they compete"]],
	);
	await add(db, "emails", { enabled: false }, email);
	const shut = await call("test_request", { placement_id: top });
	assert.equal(shut.shows_nothing_because, "email-off");
	assert.equal(shut.readers_who_get_nothing, "100%");
	assert.match(shut.reasons, /rival: a competitor's ad is there/);
});

test("one booking has an ad for each channel, new or there already", async () => {
	const { call, db, placement, top, creative, sponsor, banner } = await world();
	const pack = await add(db, "packages", {
		...{ name: "Everywhere", placements: [String(placement), String(top)], days: 7, amount: "300", email_price: "100", currency: "USD" },
	});
	assert.equal((await call("get", { kind: "packages", id: pack })).record.fields.email_price, "100.00");
	const base = { package_id: pack, kind: "paid", starts: "2027-03-01" };
	const its = (answer: any) => Object.fromEntries(answer.flights.map((one: any) => [one.fields.placement_id, one]));
	const fresh = await call("book", {
		...{ ...base, booking: "new", sponsor: "Contoso", desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/" },
		...{ email_img: PNG("B"), email_alt: "A rocket" },
	});
	assert.equal(fresh.error, undefined);
	const { creatives } = await everything(db);
	const of = (flight: any) => creatives.find((one) => String(one.id) === flight.fields.creative_id);
	assert.deepEqual([of(its(fresh)[placement])?.format, of(its(fresh)[top])?.format, of(its(fresh)[top])?.alt], ["text", "banner", "A rocket"]);
	assert.deepEqual([its(fresh)[placement].fields.price, its(fresh)[top].fields.price], ["200.00", "100.00"], "each part has its price");
	assert.deepEqual([...its(fresh)[top].problems], [], "nothing is wrong with it");

	const mail = await banner("A");
	const twin = await add(db, "creatives", { sponsor_id: String(sponsor), format: "text", desc: "Another", ctatext: "See", url: "https://northwind.example/" });
	const there = await call("book", { ...base, booking: "there", creative_id: creative, email_creative_id: mail, turns: 3, more: `${twin}:2` });
	assert.deepEqual([its(there)[placement].fields.creative_id, its(there)[top].fields.creative_id], [String(creative), String(mail)]);
	assert.deepEqual([its(there)[placement].fields.turns, its(there)[top].fields.turns], ["3", "1"]);
	assert.deepEqual([its(there)[placement].fields.more, its(there)[top].fields.more], [`${twin}:2`, ""], "the ones that take turns are the website's");

	const orders = (await everything(db)).orders.length;
	const other = await add(db, "sponsors", { name: "Fabrikam" });
	const refused = [
		[{ creative_id: creative, email_creative_id: await banner("B", other) }, /same sponsor/],
		[{ creative_id: creative, email_img: PNG("A") }, /give email_creative_id/],
		[{ sponsor: "Contoso", desc: "x", email_creative_id: mail }, /give email_img/],
		[{ sponsor: "Contoso", desc: "x", email_img: PNG("Z") }, /isn’t in the media library/],
	] as const;
	for (const [at, [more, why]] of refused.entries()) assert.match((await call("book", { ...base, booking: `no-${at}`, ...more })).error, why);
	assert.equal((await everything(db)).orders.length, orders);
});
