/** Newsletters: planning issues, and selling and holding the spots in them. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { renew } from "../src/flight/billing.ts";
import { deals } from "../src/flight/deals.ts";
import { filled, issueProblems, plannedDays, planIssues, takers } from "../src/flight/newsletters.ts";
import { bookRequest } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { remove, save, siteOf, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { everything, ACTOR, add, NOW, setUp, storage } from "./helpers.ts";

const TODAY = "2027-01-10";
const SERVER = "https://ads.example";

/** A site with a newsletter that goes out on four Tuesdays, with some spots in each. */
async function mailing(spots = 1) {
	const records = await setUp();
	const { db, site } = records;
	const newsletter = await add(db, "newsletters", { site_id: String(site), name: "The Letter", spots });
	assert.equal(await planIssues(db, newsletter, { starts: "2027-01-12", every: "week", many: 4 }, ACTOR, NOW), 4);
	const issues = async () => (await everything(db)).issues.toReversed();
	const [first, second] = await issues();
	/** Each issue, as sold, on hold and open. */
	const left = async (today = TODAY) => {
		const all = await everything(db);
		return all.issues.toReversed().map((one) => {
			const { sold, held, open } = filled(one, takers(all), today);
			return `${sold}/${held}/${open}`;
		});
	};
	return { ...records, newsletter, issues, first, second, left };
}

/** The same with the page for sponsors on, and a package. */
async function selling(pack: Values, spots = 1) {
	const its = await mailing(spots);
	const { db, site, newsletter } = its;
	await add(db, "sites", { selling: true }, site);
	const id = await add(db, "packages", { name: "Pack", days: 7, amount: "300", currency: "usd", newsletter_id: String(newsletter), issues: 2, ...pack });
	const ask = (path: string, init?: RequestInit) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => "one",
			async () => false,
			NOW,
			storage().bucket,
		);
	};
	const send = (starts: string, more: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				...{ form: crypto.randomUUID().replaceAll("-", ""), package: String(id), starts, sponsored: "Contoso", website: "https://contoso.example/" },
				...{ email: "ada@contoso.example", desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start", note: "", ...more },
			}).toString(),
		});
	const read = async (path: string) => (await ask(path)).text();
	return { ...its, pack: id, send, read };
}

test("issues are planned in a row, and a day never gets two", async () => {
	assert.deepEqual(plannedDays("2027-01-31", "month", 3), ["2027-01-31", "2027-02-28", "2027-03-31"]);
	assert.deepEqual(plannedDays("2027-01-08", "weekday", 3), ["2027-01-08", "2027-01-11", "2027-01-12"]);
	assert.deepEqual(plannedDays("2027-12-28", "fortnight", 2), ["2027-12-28", "2028-01-11"]);
	const { db, newsletter, issues } = await mailing(3);
	assert.deepEqual(
		(await issues()).map((one) => [one.day, one.spots]),
		["2027-01-12", "2027-01-19", "2027-01-26", "2027-02-02"].map((day) => [day, 3]),
	);
	assert.equal(await planIssues(db, newsletter, { starts: "2027-01-26", every: "week", many: 3 }, ACTOR, NOW), 1);
	assert.equal((await issues()).length, 5);
	await assert.rejects(planIssues(db, newsletter, { starts: "2027-01-26", every: "week", many: 61 }, ACTOR, NOW), /1 to 60/);
	await assert.rejects(planIssues(db, 99, { starts: "2027-01-26", every: "week", many: 1 }, ACTOR, NOW), /gone/);
});

test("a spot is held by a draft, sold by an order, and free again when either is over", async () => {
	const { db, first, order, creative, orderValues, left } = await mailing(2);
	const mention = await add(db, "mentions", { order_id: String(order), issue_id: String(first.id), creative_id: String(creative) });
	const other = await add(db, "orders", { ...orderValues, status: "draft", held_until: "2027-01-11" });
	await add(db, "mentions", { order_id: String(other), issue_id: String(first.id), creative_id: "" });
	assert.equal((await left())[0], "1/1/0");
	assert.equal((await left("2027-01-12"))[0], "1/0/1", "its hold is over");
	await add(db, "orders", { status: "authorized" }, other);
	assert.equal((await left())[0], "2/0/0");
	await add(db, "orders", { status: "cancelled" }, other);
	assert.equal((await left())[0], "1/0/1");

	const rival = await add(db, "sponsors", { name: "Fabrikam" });
	await assert.rejects(
		add(db, "mentions", {
			order_id: String(await add(db, "orders", { ...orderValues, sponsor_id: String(rival) })),
			issue_id: String(first.id),
			creative_id: String(creative),
		}),
		/different sponsors/,
	);
	for (const [table, id] of [
		["issues", first.id],
		["newsletters", 1],
		["sites", 1],
		["orders", order],
		["creatives", creative],
	] as const)
		await assert.rejects(remove(db, table, id, ACTOR, NOW), /in use/, table);
	await assert.rejects(save(db, "orders", other, { sponsor_id: String(rival) }, ACTOR, NOW), /flights or mentions/);
	await remove(db, "mentions", mention, ACTOR, NOW);
	assert.equal((await left())[0], "0/0/2");
});

test("an issue with too many sponsors, or two that compete, is saved and named as a problem", async () => {
	const { db, first, order, sponsor, orderValues } = await mailing();
	const rival = await add(db, "sponsors", { name: "Fabrikam", categories: "hosting" });
	await add(db, "sponsors", { categories: "Hosting" }, sponsor);
	const theirs = await add(db, "orders", { ...orderValues, sponsor_id: String(rival) });
	for (const one of [order, theirs]) await add(db, "mentions", { order_id: String(one), issue_id: String(first.id) });
	const all = await everything(db);
	const said = issueProblems(all.issues.find((one) => one.id === first.id)!, all, TODAY);
	assert.equal(said[0], "It has one sponsor more than spots.");
	assert.match(said[1], /^(Fabrikam and Northwind|Northwind and Fabrikam) compete\.$/);
	const drawn = JSON.stringify(screen({ view: "issues", id: first.id }, all, { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.ok(drawn.includes("Look at this issue again") && drawn.includes("Fabrikam"));
});

test("a sponsor asks for issues alone, and booking holds the ones they saw", async () => {
	const { db, left, send, read, order, issues } = await selling({ placements: [] });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("A spot in 2 issues of The Letter") && page.includes("Next with a free spot: January 12, 2027; January 19, 2027"), page);
	assert.equal(page.includes("7 days"), false);

	// The next ones from their day on, past one that is sold.
	await add(db, "mentions", { order_id: String(order), issue_id: String((await issues())[1].id) });
	const sent = await send("2027-01-11");
	assert.equal(sent.status, 303, await sent.text());
	const path = sent.headers.get("Location") as string;
	const [request] = (await everything(db)).requests;
	assert.deepEqual([request.starts, request.ends, request.placed_until], ["2027-01-12", "2027-01-26", ""]);
	assert.ok((await read(path)).includes("The Letter: January 12, 2027; January 26, 2027"));
	const summary = await read(`${path}?summary`);
	assert.ok(summary.includes("The Letter: January 12, 2027") && !summary.includes("Share") && !summary.includes("Every page"));
	assert.deepEqual(await left(), ["0/0/1", "1/0/0", "0/0/1", "0/0/1"], "a request holds nothing");

	const booked = await bookRequest(db, request.id, null, "", ACTOR, NOW);
	assert.deepEqual(await left(), ["0/1/0", "1/0/0", "0/1/0", "0/0/1"]);
	let all = await everything(db);
	assert.equal(
		all.flights.some((one) => one.order_id === booked),
		false,
	);
	const mentions = all.mentions.filter((one) => one.order_id === booked);
	assert.ok(mentions.length === 2 && mentions.every((one) => one.creative_id > 0));
	assert.equal(siteOf(all.orders.find((one) => one.id === booked)!, all)?.key, "shop");
	assert.ok((await read(path)).includes("Fast hosting."));

	await add(db, "orders", { status: "authorized" }, booked);
	all = await everything(db);
	assert.equal(deals(all, TODAY).find((one) => one.order?.id === booked)?.waits, "");
	const standing = await read(path);
	assert.ok(standing.includes("<h1>Booked</h1>") && standing.includes("in the issue of January 12, 2027, and in later ones"));

	// One is left, and this sells two.
	assert.ok((await read("/shop/sponsor")).includes("No issues with a free spot right now"));
	const late = await send("2027-01-11");
	assert.ok(late.status === 422 && (await late.text()).includes("It can’t start then"));
});

test("a package can be for the website and the newsletter together", async () => {
	const { db, placement, send, read } = await selling({ placements: ["1"], issues: 3 });
	const page = await read("/shop/sponsor");
	assert.ok(page.includes("7 days in Top, taking turns with other sponsors, and a spot in 3 issues of The Letter"), page);
	assert.ok(page.includes("Can start from"));
	assert.equal((await send("2027-01-20")).status, 422, "only two issues are left from then on");
	assert.equal((await send("2027-01-14")).status, 303);
	const [request] = (await everything(db)).requests;
	assert.deepEqual([request.starts, request.ends, request.placed_until], ["2027-01-14", "2027-02-02", "2027-01-20"]);
	const order = await bookRequest(db, request.id, null, "", ACTOR, NOW);
	const all = await everything(db);
	const flight = all.flights.find((one) => one.order_id === order)!;
	assert.deepEqual([flight.placement_id, flight.starts, flight.ends], [placement, "2027-01-14", "2027-01-20"]);
	assert.equal(all.orders.find((one) => one.id === order)?.ends, "2027-02-02");
	assert.equal(all.mentions.filter((one) => one.order_id === order).length, 3);
	await assert.rejects(add(db, "packages", { name: "None", placements: [], days: 7, currency: "usd" }), /at least one placement, a newsletter, or a post/);
	const elsewhere = await add(db, "sites", { name: "Other", domains: "other.example", time_zone: "UTC" });
	const theirs = await add(db, "newsletters", { site_id: String(elsewhere), name: "Other", spots: 1 });
	await assert.rejects(
		add(db, "packages", { name: "Two", placements: ["1"], newsletter_id: String(theirs), issues: 1, days: 7, currency: "usd" }),
		/of one site/,
	);
});

test("a renewal gets as many of the next issues, or says that too few are planned", async () => {
	const { db, first, second, order, creative, flight } = await mailing();
	for (const one of [first, second]) await add(db, "mentions", { order_id: String(order), issue_id: String(one.id), creative_id: String(creative) });
	await add(db, "flights", { enabled: false }, flight);
	await assert.rejects(renew(db, order, { starts: "2027-01-27" }, ACTOR, NOW), /too few issues/);
	const { id } = await renew(db, order, { starts: "2027-01-20" }, ACTOR, NOW);
	const all = await everything(db);
	const days = all.mentions.filter((one) => one.order_id === id).map((one) => all.issues.find((each) => each.id === one.issue_id)?.day);
	assert.deepEqual(days.sort(), ["2027-01-26", "2027-02-02"]);
	assert.equal(all.mentions.find((one) => one.order_id === id)?.creative_id, creative);
});

test("the screens and the tools show an issue's spots, and the tools book them", async () => {
	const { db, newsletter, first, creative } = await mailing(2);
	const desk = { db, library: storage().library, bucket: storage().bucket, server: SERVER, actor: ACTOR, now: NOW };
	const { order } = (await run("book", desk, { booking: "letter", creative_id: creative, issues: [first.id], kind: "paid", starts: "2027-01-10" })) as {
		order: { id: number };
	};
	const got = (await run("get", desk, { kind: "orders", id: order.id })) as {
		mentions: { day: string; newsletter: string }[];
		record: { fields: { ends: string } };
	};
	assert.deepEqual(
		[got.mentions.length, got.mentions[0].day, got.mentions[0].newsletter, got.record.fields.ends],
		[1, "2027-01-12", "The Letter", "2027-01-12"],
	);
	const { newsletters } = (await run("inventory", desk, {})) as { newsletters: { issues: { sold: number; held: number; open: number }[] }[] };
	assert.deepEqual([newsletters[0].issues[0].sold, newsletters[0].issues[0].held, newsletters[0].issues[0].open], [0, 1, 1]);
	assert.deepEqual(((await run("get", desk, { kind: "issues", id: first.id })) as { record: { held: number } }).record.held, 1);
	const none = await run("book", desk, { booking: "none", creative_id: creative, kind: "paid", starts: "2027-01-10" });
	assert.match(JSON.stringify(none), /at least one placement/);

	const all = await everything(db);
	const draw = (view: "availability" | "newsletters" | "orders" | "mentions" | "packages", id?: number | "new") =>
		JSON.stringify(screen({ view, id }, all, { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.ok(draw("availability").includes("The Letter, Jan 12, 2027"));
	assert.ok(draw("newsletters", newsletter).includes("Plan them"));
	assert.ok(draw("newsletters").includes('"free":7'));
	assert.ok(draw("orders", order.id).includes("In newsletters"));
	assert.ok(draw("mentions", "new").includes("Jan 12, 2027 (1 open)"));
	assert.ok(draw("mentions", all.mentions[0].id).includes("Open its issue"));
	assert.ok(draw("packages", "new").includes("Newsletter it has a spot in"));
});
