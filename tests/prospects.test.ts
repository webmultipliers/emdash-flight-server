/** Prospects: who is to be pitched what, when to write to them, becoming a sponsor, and leaving nothing behind. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { purge } from "../src/flight/count.ts";
import { deals } from "../src/flight/deals.ts";
import { load, wantOf } from "../src/flight/load.ts";
import { enlist, keptUntil, touch } from "../src/flight/prospects.ts";
import { propose } from "../src/flight/proposals.ts";
import { repair, repairsDue } from "../src/flight/repairs.ts";
import { sameName } from "../src/flight/requests.ts";
import { screen } from "../src/flight/screens.ts";
import { forget, history, type Values } from "../src/flight/store.ts";
import { summary } from "../src/flight/summary.ts";
import { addDays, dayIn } from "../src/flight/time.ts";
import { ACTOR, add, always, everything, NOW, setUp } from "./helpers.ts";

const TODAY = dayIn(NOW, "UTC");

async function list() {
	const records = await setUp();
	const { db, site, placement } = records;
	const pack = await add(db, "packages", { name: "Header for a week", placements: [String(placement)], days: 7, amount: "500", currency: "usd" });
	const make = (name: string, more: Values = {}) => add(db, "prospects", { site_id: String(site), name, ...more });
	const draw = async (view: "prospects" | "deals" | "overview", id?: number, given = {}) =>
		JSON.stringify(
			screen(
				{ view, id, given },
				await load(db, view === "prospects" ? wantOf({ view, id, given }, NOW) : { now: NOW, current: true }),
				{ changes: [], days: [] } as never,
				"https://ads.example",
				NOW,
			),
		);
	return { ...records, pack, make, draw };
}

test("a sponsor is found by their name however it is typed, also one from before names were kept that way", async () => {
	const { db, sqlite, sponsor } = await setUp();
	const key = () => sqlite.prepare("SELECT name_key AS key FROM sponsors WHERE id = ?").get(sponsor)?.key;
	assert.equal(await sameName(db, " NORTH\u200bwind "), sponsor);
	await add(db, "sponsors", { name: "Ｃontoso  Ltd" }, sponsor);
	assert.deepEqual([await sameName(db, "northwind"), await sameName(db, "contoso ltd")], [null, sponsor]);

	// An older version writes no key, and one that renames leaves the old one.
	sqlite.exec("INSERT INTO sponsors (name) VALUES ('Fabrikam')");
	sqlite.exec("UPDATE sponsors SET name = 'Tailspin' WHERE name_key <> ''");
	assert.ok(await sameName(db, "fabrikam"));
	await repairsDue(db).run();
	await repair(db);
	assert.deepEqual([key(), await sameName(db, "tailspin"), await sameName(db, "contoso ltd")], ["tailspin", sponsor, null]);
	assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sponsors WHERE name_key = ''").get()?.n, 0);
	const plan = sqlite.prepare("EXPLAIN QUERY PLAN SELECT id, name FROM sponsors WHERE name_key IN (?, '') ORDER BY id").all("x");
	assert.match(JSON.stringify(plan), /sponsors_by_key/);
});

test("who was I going to pitch the March slot to", async () => {
	const { db, make, pack, draw } = await list();
	await make("Contoso", { starts: "2027-03-08", package_id: String(pack), contact: "ada@contoso.example Ada" });
	await make("Fabrikam", { pitch: "The March podcast" });
	await make("Tailspin", { starts: "2027-04-05", notes: "Met them in Oslo" });
	const found = async (search: string) => (await load(db, wantOf({ view: "prospects", given: { search } }, NOW))).part?.ids;
	assert.deepEqual(await found("march"), [2, 1]);
	assert.deepEqual(await found("April 2027"), [3]);
	assert.deepEqual(await found("oslo"), [3]);
	assert.match(await draw("prospects", undefined, { search: "march" }), /Contoso.*Header for a week|Header for a week.*Contoso/);
});

test("one that is due waits on Deals and the Overview, and is in the Monday email", async () => {
	const { db, make, draw } = await list();
	const due = await make("Contoso", { next: TODAY, pitch: "The March slot", contact: "ada@contoso.example" });
	await make("Fabrikam", { next: addDays(TODAY, 5) });
	await make("Tailspin", { next: addDays(TODAY, 9) });
	await make("Litware");
	const all = await load(db, { now: NOW, current: true });
	const found = deals(all, always(TODAY)).filter((one) => one.prospect);
	assert.deepEqual(
		found.map(({ prospect, stage, waits }) => [prospect?.name, stage, waits]),
		[
			["Contoso", "Prospect", "Follow up."],
			["Fabrikam", "Prospect", ""],
			["Tailspin", "Prospect", ""],
			["Litware", "Prospect", ""],
		],
	);
	assert.match(await draw("deals"), /Litware/);
	assert.match(await draw("overview"), /It is time to follow up with a prospect/);
	const mail = summary(all, always(TODAY), NOW)?.text ?? "";
	assert.match(mail, /People to follow up with\n- Contoso, .*: The March slot\n- Fabrikam/);
	assert.doesNotMatch(mail, /Tailspin|ada@/);

	await touch(db, due, { said: "Asked for numbers", next: addDays(TODAY, 14) }, ACTOR, NOW);
	await touch(db, due, { said: "", next: "" }, ACTOR, NOW);
	const [one] = (await everything(db)).prospects.filter(({ id }) => id === due);
	assert.deepEqual([one.touched, one.next, one.notes], [TODAY, "", `${TODAY}: Asked for numbers`]);
	await assert.rejects(touch(db, due, { next: TODAY }, ACTOR, NOW), /after today/);
});

test("one becomes a sponsor with a first order that is filled in, and leaves the list", async () => {
	const { db, make, pack } = await list();
	const id = await make("Contoso", {
		...{ contact: "ada@contoso.example Ada", website: "https://contoso.example/", source: "A podcast", notes: "Likes numbers" },
		...{ package_id: String(pack), starts: "2027-03-08", pitch: "The March slot" },
	});
	const given = await enlist(db, id, ACTOR, NOW);
	const { prospects, sponsors } = await everything(db);
	const made = sponsors.find((one) => one.name === "Contoso");
	assert.deepEqual(prospects, []);
	assert.equal(made?.contact, "ada@contoso.example Ada");
	assert.equal(made?.notes, "Came from: A podcast\nPitched: The March slot\nLikes numbers");
	assert.deepEqual(given, { sponsor_id: String(made?.id), starts: "2027-03-08", ends: "2027-03-14", amount: "500.00", currency: "USD" });

	// A price that depends on the days is not guessed.
	await add(db, "packages", { early_days: 30, early_percent: 5 }, pack);
	const early = await enlist(db, await make("Litware", { package_id: String(pack), starts: "2027-03-08" }), ACTOR, NOW);
	assert.deepEqual([early.ends, early.amount], ["2027-03-14", undefined]);

	// One who is there already gets what is new, once.
	const again = await make(" contoso ", { contact: "ada@contoso.example Ada\nbo@contoso.example Bo", website: "https://other.example/" });
	assert.equal((await enlist(db, again, ACTOR, NOW)).sponsor_id, String(made?.id));
	const now = (await everything(db)).sponsors.find((one) => one.id === made?.id);
	assert.equal(now?.contact, "ada@contoso.example Ada\nbo@contoso.example Bo");
	assert.equal(now?.website, "https://contoso.example/");
});

test("the log names nobody, and one is deleted a year after they were last thought of", async () => {
	const { db, make } = await list();
	const id = await make("Contoso", { contact: "ada@contoso.example" });
	await add(db, "prospects", { contact: "bo@contoso.example", name: "Fabrikam", next: addDays(TODAY, 30), source: "Oslo" }, id);
	const log = JSON.stringify(await history(db, "prospects", id));
	assert.match(log, /The name, the contacts, the source, the next follow-up/);
	assert.doesNotMatch(log, /contoso|Fabrikam|Oslo/i);

	const other = await make("Litware");
	const all = await everything(db);
	assert.equal(keptUntil(all.prospects.find((one) => one.id === id) as never), addDays(TODAY, 395));
	assert.equal(keptUntil(all.prospects.find((one) => one.id === other) as never), addDays(TODAY, 365));
	const left = async () => (await everything(db)).prospects.map((one) => one.id);
	await purge(db, NOW + 365 * 86400);
	assert.equal((await left()).length, 2);
	await purge(db, NOW + 366 * 86400);
	assert.deepEqual(await left(), [id]);
	await purge(db, NOW + 396 * 86400);
	assert.deepEqual(await left(), []);
});

test("removing a sponsor's personal details removes them as a prospect too", async () => {
	const { db, make, sponsor } = await list();
	await add(db, "sponsors", { contact: "Ada@northwind.example Ada" }, sponsor);
	await make("Another business", { contact: "ada@northwind.example" });
	await make("northwind");
	await make("Contoso", { contact: "bo@contoso.example" });
	await forget(db, sponsor, ACTOR, NOW);
	assert.deepEqual(
		(await everything(db)).prospects.map((one) => one.name),
		["Contoso"],
	);
});

test("what can't be kept is refused, and a package they are to be offered stays", async () => {
	const { db, site, make, pack } = await list();
	await assert.rejects(make(""), /needs a name/);
	await assert.rejects(make("Contoso", { website: "contoso" }), /full web address/);
	await assert.rejects(make("Contoso", { next: "soon" }), /2027-03-01/);
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	await assert.rejects(add(db, "prospects", { site_id: String(other), name: "Contoso", package_id: String(pack) }), /same site/);
	assert.ok(site);
});

test("how far someone is moves on by itself, and whoever said no is left alone", async () => {
	const { db, sqlite, make, pack, draw } = await list();
	const stands = async (id: number) => {
		const all = await load(db, { now: NOW, current: true });
		const one = deals(all, always(TODAY)).find((each) => each.prospect?.id === id);
		return [one?.stage, one?.open, one?.waits, one?.prospect?.next];
	};
	const id = await make("Contoso", { package_id: String(pack) });
	assert.deepEqual(await stands(id), ["Prospect", true, "", ""]);
	await touch(db, id, { said: "Wrote to them", next: addDays(TODAY, 3) }, ACTOR, NOW);
	assert.deepEqual(await stands(id), ["Contacted", true, "", addDays(TODAY, 3)]);

	// A proposal with their name on it moves them, and nobody else.
	const other = await make("Fabrikam", { touched: TODAY });
	await propose(db, "packages", pack, { sponsor: " contoso ", starts: addDays(TODAY, 5), ends: addDays(TODAY, 9) }, ACTOR, NOW);
	assert.deepEqual([(await stands(id))[0], (await stands(other))[0]], ["Proposed", "Contacted"]);
	assert.match((await history(db, "prospects", id))[0].what, /stage/);

	await add(db, "prospects", { step: "lost" }, id);
	assert.deepEqual(await stands(id), ["Lost", false, "", ""], "and is followed up with no more");
	assert.match(await draw("prospects", undefined, { show: "lost" }), /Contoso/);
	assert.doesNotMatch(await draw("prospects", undefined, { show: "none" }), /Contoso/);
	await touch(db, id, { said: "They wrote back", next: addDays(TODAY, 7) }, ACTOR, NOW);
	assert.equal((await stands(id))[0], "Contacted");

	// It can go back, and one from before this was kept says it by its last touch.
	await add(db, "prospects", { step: "new" }, id);
	assert.equal((await stands(id))[0], "Prospect");
	sqlite.exec("UPDATE prospects SET step = ''");
	assert.deepEqual([(await stands(id))[0], (await stands(await make("Litware")))[0]], ["Contacted", "Prospect"]);
	await assert.rejects(add(db, "prospects", { step: "won" }, id), /stage is one of/);
});
