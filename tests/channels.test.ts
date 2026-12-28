/** Web and email are counted apart everywhere: in reports, rates, files, the media kit, a sponsor's results and the alerts. */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import "./platform.ts";
import { type Mailer, sendAlerts } from "../src/flight/alerts.ts";
import { rivals } from "../src/flight/availability.ts";
import { byChannel, CHANNEL_KEYS, channelOf, channels, usedOf } from "../src/flight/channels.ts";
import { hushed } from "../src/flight/hush.ts";
import { type AdDid, adsDid, csv, eachDid, rates, report } from "../src/flight/report.ts";
import { overview } from "../src/flight/screens/overview.ts";
import { reports } from "../src/flight/screens/reports.ts";
import { chart, counts, didStats, table, total } from "../src/flight/screens/shared.ts";
import { showOrder } from "../src/flight/sponsor.ts";
import { type Flight, lately, type Order, type Placement } from "../src/flight/store.ts";
import { addDays } from "../src/flight/time.ts";
import { watch } from "../src/flight/watch.ts";
import { add, always, d1, everything, NOW, setUp, emailOf } from "./helpers.ts";

const { mediaKit } = await import("../src/flight/kit.ts");

const DAY = "2027-01-10";
const DATES = { sponsor: 0, from: "2027-01-01", to: DAY };
const NOTHING = { served: 0, seen: 0, clicks: 0 };

/** A site with a page's placement and an email's, one order in both, and what each counted. */
async function both() {
	const made = await setUp();
	const { db, sqlite, site, sponsor, order, flight, placement, creative } = made;
	const mail = await add(db, "placements", { site_id: String(await emailOf(db, site)), name: "Weekly email", key: "weekly", sizes: ["600x100"] });
	const banner = await add(db, "creatives", {
		sponsor_id: String(sponsor),
		format: "banner",
		img: `${"A".repeat(26)}.png`,
		img_width: 1200,
		img_height: 200,
		alt: "An ad",
		url: "https://northwind.example/",
	});
	const mailed = await add(db, "flights", {
		order_id: String(order),
		creative_id: String(banner),
		placement_id: String(mail),
		tier: "paid",
		voice: 50,
		starts: "2027-01-01",
	});
	const asked = (where: number, day: string, many: number) =>
		sqlite
			.prepare("INSERT INTO requests (placement_id, day, requests, filled) VALUES (?1, ?2, ?3, ?3) ON CONFLICT DO UPDATE SET requests = requests + ?3")
			.run(where, day, many);
	const did = (where: "page" | "email", day: string, served: number, seen: number, clicks: number) => {
		const [spot, its, ad] = where === "page" ? [placement, flight, creative] : [mail, mailed, banner];
		sqlite
			.prepare("INSERT INTO totals (day, site_id, placement_id, flight_id, creative_id, served, seen, clicks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
			.run(day, site, spot, its, ad, served, seen, clicks);
		asked(spot, day, served);
		if (where === "email")
			sqlite
				.prepare("INSERT INTO email_totals (day, placement_id, flight_id, creative_id, loads, ahead, clicks, automatic) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
				.run(day, spot, its, ad, served, 300, clicks, 7);
	};
	return { ...made, mail, banner, mailed, asked, did };
}

test("a placement's position says its channel, and counts of two channels never become one", () => {
	assert.deepEqual(CHANNEL_KEYS, ["web", "email"]);
	assert.deepEqual([channelOf({ position: "email" }), channelOf({ position: "inline" }), channelOf({ position: "" })], ["email", "web", "web"]);
	const on = channels([
		{ id: 1, position: "inline" },
		{ id: 2, position: "email" },
	]);
	assert.equal(on({ placement_id: 9 }), "web", "one that is gone was a page's");
	const sums = byChannel(
		[
			{ placement_id: 1, served: 10, seen: 5, clicks: 1 },
			{ placement_id: 2, served: 90, seen: 0, clicks: 2 },
			{ placement_id: 1, served: 1, seen: 1, clicks: 1 },
		],
		on,
	);
	assert.deepEqual(sums, { web: { served: 11, seen: 6, clicks: 2 }, email: { served: 90, seen: 0, clicks: 2 } });
	assert.deepEqual(usedOf(sums), ["web", "email"]);
	assert.deepEqual(usedOf({ web: NOTHING, email: { ...NOTHING, clicks: 1 } }), ["email"]);
	assert.deepEqual(usedOf({ web: NOTHING, email: NOTHING }), ["web"]);
});

test("a list has a column for loads where an email is in it, and no rate across channels", () => {
	const page = { served: 100, seen: 50, clicks: 2 };
	const email = { ...NOTHING, loads: 200, mail_clicks: 4 };
	assert.deepEqual(counts(page), { served: 100, seen: 50, seen_rate: "50%", clicks: 2, click_rate: "2%" });
	assert.deepEqual(counts(email), { served: "", seen: "", loads: 200, seen_rate: "", clicks: 4, click_rate: "2%" });
	assert.deepEqual(counts({ ...page, ...email, ...page }), { served: 100, seen: 50, loads: 200, seen_rate: "50%", clicks: 6, click_rate: "" });
	const columns = [
		{ key: "served", label: "Served" },
		{ key: "seen", label: "Seen" },
	];
	const labels = (rows: Record<string, unknown>[]) => (table(columns, rows, "") as unknown as { columns: { label: string }[] }).columns.map((one) => one.label);
	assert.deepEqual(labels([counts(page)]), ["Served", "Seen"]);
	assert.deepEqual(labels([counts(page), counts(email)]), ["Served", "Loads", "Seen"]);
	assert.deepEqual(
		didStats(email).map((one) => one.label),
		["Loads in emails", "Clicks"],
	);
	assert.deepEqual(
		didStats({ ...page, loads: 200, mail_clicks: 4 }).map((one) => [one.label, one.value]),
		[
			["Served", 100],
			["Seen", 50],
			["Loads in emails", 200],
			["Clicks", 6],
		],
	);
});

test("a chart of an email says loads, and goes to nothing between two of them", () => {
	const [words, drawn] = chart(
		[
			{ day: "2027-01-08", served: 9, seen: 0, clicks: 2 },
			{ day: "2027-01-05", served: 5, seen: 0, clicks: 1 },
		],
		"email",
	) as unknown as [{ text: string }, { config: { series: { name: string; data: [number, number][] }[] } }];
	assert.match(words.text, /^Loads and clicks/);
	assert.deepEqual(
		drawn.config.series.map(({ name, data }) => [name, data.map(([, value]) => value)]),
		[
			["Loads", [5, 0, 0, 9]],
			["Clicks", [1, 0, 0, 2]],
		],
	);
});

test("a report has one total for websites and one for emails, and its file a table for each", async () => {
	const { db, did, sponsor, mail, mailed } = await both();
	did("page", "2027-01-09", 1000, 600, 10);
	did("email", "2027-01-08", 9000, 0, 90);
	const its = await report(db, { ...DATES, sponsor });
	assert.deepEqual([its.total.served, its.total.seen, its.total.clicks], [1000, 600, 10]);
	assert.deepEqual({ ...its.mail }, { loads: 9000, ahead: 300, unnamed: 0, clicks: 90, automatic: 7 });
	assert.deepEqual(
		its.path.map((one) => one.channel),
		["web", "email"],
	);
	assert.equal((await report(db, { ...DATES, placement: mail })).total.served, 0);
	assert.equal((await report(db, { ...DATES, to: "2027-01-07" })).mail.loads, 0, "only of its days");
	const [pages, emails] = csv("Northwind", its).split("In emails");
	assert.match(pages, /Total,,,,1000,600,60%,10,1%/);
	assert.doesNotMatch(pages, /9000/);
	assert.match(emails, /Day,From,Placement,Message,Loads,Clicks,Click rate/);
	assert.match(emails, /Total,,,,9000,90,1%/);
	const alone = csv("Northwind", await report(db, { ...DATES, sponsor, placement: mail }));
	assert.doesNotMatch(alone, /Served|Seen/, "a file of emails alone says nothing of pages");
	assert.doesNotMatch(csv("Northwind", await report(db, { ...DATES, from: DAY })), /In emails/);
	const ads = (await adsDid(db, "order", 1).all<AdDid>()).results;
	assert.deepEqual(
		ads.map((one) => [one.served, one.loads, one.clicks, one.mail_clicks]),
		[
			[1000, 0, 10, 0],
			[0, 9000, 0, 90],
		],
	);
	assert.equal((await adsDid(db, "flight", mailed).all<AdDid>()).results[0].loads, 9000);
	assert.deepEqual(
		[
			...(
				await eachDid(
					db,
					ads.map((one) => one.creative_id),
				)
			).values(),
		].map((one) => [one.served, one.loads]),
		[
			[1000, 0],
			[0, 9000],
		],
	);
});

test("the Reports screen and the Overview show each channel under its name, and only those in use", async () => {
	const { db, did } = await both();
	did("page", "2027-01-08", 1000, 600, 10);
	did("page", "2027-01-09", 1000, 600, 10);
	const all = await everything(db);
	const drawn = async () => JSON.stringify(reports(all, await report(db, DATES), undefined, "https://ads.example"));
	const seen = async () => JSON.stringify(overview(all, [], always(DAY), NOW, "https://ads.example", {} as never, {}, await lately(db, DAY)));
	assert.doesNotMatch(await drawn(), /"report-channel"|Loaded ahead/);
	assert.doesNotMatch(await seen(), /Loads/);
	did("email", "2027-01-08", 9000, 0, 90);
	did("email", "2027-01-09", 9000, 0, 90);
	const screen = await drawn();
	assert.match(screen, /"block_id":"report-channel","panels":\[\{"label":"Web"/);
	assert.match(screen, /"label":"Loads","value":"?18,?000"?[,}]/);
	assert.match(screen, /"label":"Loaded ahead","value":"?600"?[,}]/);
	assert.match(screen, /"label":"Clicks by software","value":"?14"?[,}]/);
	assert.match(screen, /"label":"Served","value":"?2,?000"?[,}]/);
	const home = await seen();
	assert.match(home, /"label":"Served, last 30 days","value":"?2,?000"?[,}]/);
	assert.match(home, /"label":"Loads in emails","value":"?18,?000"?[,}]/);
	assert.match(home, /Loads and clicks in emails on each day/);
});

test("a rate is of one channel, and an order on both has none until its flights have prices", () => {
	const order = { id: 1, amount: 31000, currency: "USD", kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-01-31" } as Order;
	const placements = [
		{ id: 1, position: "inline" },
		{ id: 2, position: "email" },
	] as Placement[];
	const flight = (id: number, price: number | null, served: number, seen: number, clicks: number) =>
		({ id, order_id: 1, placement_id: id, price, pays: "", starts: "", ends: "", served, seen, clicks }) as Flight;
	const read = (...flights: Flight[]) => rates(order, "2027-01-31", { flights, mentions: [], placements });
	const page = flight(1, null, 1000, 500, 10);
	const email = flight(2, null, 10000, 0, 100);
	assert.deepEqual(read(page)?.on, { web: { served: 31000, seen: 62000, click: 3100 } });
	assert.deepEqual(read(email)?.on, { email: { served: 3100, seen: null, click: 310 } });
	const mixed = read(page, email);
	assert.deepEqual([mixed?.on, mixed?.mixed, mixed?.earned], [{}, true, 31000], "nobody can say which part of it is for which");
	const apart = read({ ...page, price: 21000 }, { ...email, price: 10000 });
	assert.equal(apart?.mixed, false);
	assert.deepEqual([apart?.on.web?.served, apart?.on.email?.served], [21000, 1000]);
	assert.deepEqual(total([page, email], { placements }), { served: 1000, seen: 500, clicks: 10, loads: 10000, mail_clicks: 100 });
});

test("a sponsor sees what their ad did on the website and in emails, each on its own", async () => {
	const { db, did, order } = await both();
	did("page", "2027-01-08", 1000, 600, 10);
	did("email", "2027-01-08", 9000, 0, 90);
	const page = async () => (await showOrder(new Request("https://ads.example/results/x"), db, "results", order, NOW, async () => new Response())).text();
	const [web, mail] = (await page()).split("<h3>In emails</h3>");
	assert.match(web, /<h3>On the website<\/h3><p>Seen 60% of the times it was served, and clicked 1%/);
	assert.doesNotMatch(web, /9,000/);
	assert.match(mail, /its picture was loaded 9,000 times/);
	assert.match(mail, /<th scope="col">Loads<\/th><th scope="col">Clicks<\/th>/);
	assert.doesNotMatch(mail.split("How this is counted")[0], /<th scope="col">Seen/);
});

test("the media kit says what emails did in words of their own", async () => {
	const { db, did, site, mail, placement } = await both();
	await add(db, "sites", { selling: true }, site);
	const offer = { days: 7, amount: "300", currency: "usd", history: true, pictures: true };
	await add(db, "packages", { name: "Email", placements: [String(mail)], ...offer });
	did("email", "2027-01-08", 9000, 0, 90);
	const kit = async () => (await mediaKit(db, "shop", NOW, "https://ads.example")).text();
	const alone = await kit();
	assert.match(alone, /Times an ad’s picture was loaded<\/dt><dd>9,000/);
	assert.doesNotMatch(alone, /Times a page asked|Ads seen<\/dt>|<h3>In emails/);
	await add(db, "packages", { name: "Page", placements: [String(placement)], ...offer, pictures: false });
	did("page", "2027-01-08", 1000, 600, 10);
	const two = await kit();
	assert.match(two, /<h3>On the website<\/h3>[\s\S]*Ads served<\/dt><dd>1,000[\s\S]*<h3>In emails<\/h3>[\s\S]*9,000/);
});

test("an ad on a page and one in an email are never beside each other", async () => {
	const { db, sponsor, flight, placement, mail } = await both();
	await add(db, "sponsors", { categories: "hosting" }, sponsor);
	await add(db, "flights", { voice: 50 }, flight);
	const other = await add(db, "sponsors", { name: "Contoso", website: "https://contoso.example/", categories: "hosting" });
	const theirs = await add(db, "orders", { sponsor_id: String(other), kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-01-31" });
	const ad = await add(db, "creatives", { sponsor_id: String(other), sponsored: "Contoso", desc: "Hosting", ctatext: "Go", url: "https://contoso.example/" });
	const picture = await add(db, "creatives", {
		...{
			sponsor_id: String(other),
			format: "banner",
			img: `${"B".repeat(26)}.png`,
			img_width: 1200,
			img_height: 200,
			alt: "Ad",
			url: "https://contoso.example/",
		},
	});
	const book = (creative: number, spot: number) =>
		add(db, "flights", {
			...{ order_id: String(theirs), creative_id: String(creative), placement_id: String(spot), tier: "paid", voice: 50, starts: "2027-01-01" },
		});
	const inMail = await book(picture, mail);
	assert.deepEqual(rivals(flight, await everything(db), DAY), []);
	assert.deepEqual(rivals(inMail, await everything(db), DAY), []);
	const { site_id: site } = (await everything(db)).placements.find((one) => one.id === placement) as Placement;
	const second = await add(db, "placements", { site_id: String(site), name: "Footer", key: "footer" });
	await book(ad, second);
	assert.equal(rivals(flight, await everything(db), DAY).length, 1, "two on one page still are");
});

test("an email is quiet only after twice its longest pause, and only once it has a rhythm", () => {
	/** An email on each of these days, and fewer and fewer who open it on the days after. */
	const sent = (...days: string[]) =>
		days
			.flatMap((day) => [100, 40, 10, 0, 1].flatMap((loads, at) => (loads > 0 ? [{ day: addDays(day, at), loads }] : [])))
			.sort((a, b) => b.day.localeCompare(a.day));
	assert.equal(hushed([], DAY), null);
	assert.equal(hushed(sent("2026-06-01"), DAY), null, "one email says nothing of the next");
	assert.equal(hushed(sent("2026-06-01", "2026-06-08"), DAY), null, "one pause is no rhythm");
	const weekly = sent("2026-12-01", "2026-12-08", "2026-12-15");
	assert.equal(hushed(weekly, "2027-01-01"), null);
	assert.deepEqual(hushed(weekly, "2027-01-02"), { last: "2026-12-19", longest: 7 });
	const monthly = sent("2026-10-01", "2026-11-01", "2026-12-01");
	assert.equal(hushed(monthly, "2027-01-20"), null, "a month without one is usual there");
	assert.equal(hushed(monthly, "2027-02-05")?.longest, 31);
});

/** The subjects of what administrators are sent, at one time after another. */
async function told(db: D1Database, at: number): Promise<string[]> {
	const people = new DatabaseSync(":memory:");
	people.exec(
		"CREATE TABLE users (id TEXT, email TEXT, role INTEGER, disabled INTEGER, created_at TEXT); INSERT INTO users VALUES ('ada', 'ada@example.com', 50, 0, '1')",
	);
	const sent: string[] = [];
	const mailer: Mailer = { isAvailable: () => true, send: async ({ subject, text }) => void sent.push(`${subject}\n${text}`) };
	await watch(db, at);
	await sendAlerts(db, d1(people), mailer, at);
	return sent;
}
const later = (days: number) => NOW + days * 86400;

test("days between two emails raise no alarm, and an email that stopped does, once", async () => {
	const { db, asked, mail, placement } = await both();
	const about = (some: string[]) => some.filter((one) => one.includes("Weekly email"));
	for (const day of ["2026-12-20", "2026-12-27", "2027-01-03", "2027-01-10"]) asked(mail, day, 100);
	asked(placement, DAY, 100);
	assert.deepEqual(about(await told(db, later(5))), [], "five days after a weekly email");
	assert.deepEqual(about(await told(db, later(13))), []);
	const [quiet, ...more] = about(await told(db, later(14)));
	assert.match(quiet, /^No email loads the ad in Weekly email of Weekly any more\n[\s\S]*more than 7 days/);
	assert.deepEqual(more, []);
	assert.deepEqual(about(await told(db, later(15))), []);
	asked(mail, "2027-01-26", 100);
	const [fixed] = about(await told(db, later(16)));
	assert.match(fixed, /^Fixed: No email loads[\s\S]*loaded in emails again/);
});

test("a send is no rush, and a booking that ends without one email is told", async () => {
	const { db, asked, mail, mailed, flight } = await both();
	await add(db, "flights", { enabled: false }, flight);
	await add(db, "flights", { ends: "2027-01-14" }, mailed);
	assert.deepEqual(await told(db, later(1)), [], "days are left for an email to go out");
	const [never, ...more] = await told(db, later(3));
	assert.match(never, /^Northwind’s ad wasn’t in any email yet\n[\s\S]*Weekly email on Weekly/);
	assert.deepEqual(more, []);
	asked(mail, "2027-01-13", 90000);
	const [fixed, ...rest] = await told(db, later(3) + 3600);
	assert.match(fixed, /^Fixed: Northwind’s ad wasn’t in any email yet\n[\s\S]*loaded in an email/);
	assert.deepEqual(rest, [], "ninety thousand in an hour are a send");
	assert.deepEqual(await told(db, later(4)), []);
});
