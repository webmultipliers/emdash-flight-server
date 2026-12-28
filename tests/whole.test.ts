/** What changes several records is done whole or not at all, whichever of its writes the database refuses. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { answerAmendment } from "../src/flight/amend.ts";
import { answerChange } from "../src/flight/approvals.ts";
import { enlist } from "../src/flight/prospects.ts";
import { load } from "../src/flight/load.ts";
import { nextId, Outdated, saveAll } from "../src/flight/store.ts";
import { ACTOR, add, d1, everything, neverHalf, NOW, r2, setUp, storage } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

test("using several versions of an ad", async () => {
	const { sqlite, creative, order, flight } = await setUp();
	const ad = (desc: string) => JSON.stringify({ sponsored: "Northwind", desc, ctatext: "Try it", url: "https://northwind.example/" });
	const send = sqlite.prepare("INSERT INTO ad_answers (creative_id, order_id, status, ad, at, version) VALUES (?, ?, 'new', ?, ?, ?) RETURNING id");
	const ids = [1, 2].map((version) => (send.get(creative, order, ad(`Version ${version}`), NOW, version) as { id: number }).id);
	assert.ok((await neverHalf(sqlite, (db) => answerChange(db, ids[0], { use: ids, keep: false }, "", ACTOR, NOW))) >= 8);
	const all = await everything(d1(sqlite));
	assert.deepEqual(all.creatives.map((one) => one.desc).sort(), ["Version 1", "Version 2"]);
	assert.equal(all.flights.find((one) => one.id === flight)?.more, `${creative + 1}:1`);
});

test("a prospect who becomes a sponsor", async () => {
	const { sqlite, db, site } = await setUp();
	for (const name of ["Contoso", "Northwind"]) {
		const id = await add(db, "prospects", { site_id: String(site), name, contact: "ada@contoso.example" });
		await neverHalf(sqlite, (its) => enlist(its, id, ACTOR, NOW));
	}
	const { sponsors, prospects } = await everything(db);
	assert.deepEqual([sponsors.map((one) => one.name).sort(), prospects.length], [["Contoso", "Northwind"], 0]);
});

test("a sponsor's new picture", async () => {
	const { sqlite, creative, order } = await setUp();
	const { bucket, library, files } = storage();
	const private_ = `sponsors/${"a".repeat(32)}-${"b".repeat(32)}.png`;
	await bucket.put(private_, new Uint8Array(200));
	const { id } = sqlite
		.prepare(
			"INSERT INTO order_changes (order_id, creative_id, kind, status, img, img_width, img_height, at) VALUES (?, ?, 'picture', 'new', ?, 1200, 628, ?) RETURNING id",
		)
		.get(order, creative, private_, NOW) as { id: number };
	const others = () => [...files.keys()].filter((key) => key !== private_).length;
	await neverHalf(sqlite, async (db) => {
		assert.equal(others(), 0, "a picture that isn't used isn't left in the library");
		await answerAmendment(db, order, id, { use: true, reply: "" }, ACTOR, NOW, { bucket, library });
	});
	assert.equal(others(), 1);
});

test("a booking that is moved on the calendar, with its order", async () => {
	const { sqlite, db, order, flight } = await setUp();
	await add(db, "orders", { status: "draft" }, order);
	Object.assign(env, { FLIGHT_DB: db, DB: db, MEDIA: r2().bucket });
	const { version } = await load(db, { now: NOW });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<{ toast?: { type: string; message: string } }> };
	const press = (action_id: string, value: unknown) =>
		route.handler({
			input: { type: "block_action", action_id, value },
			user: { id: "ada", role: 50, email: "ada@example.com" },
			request: new Request("https://ads.example/_emdash/api"),
		});
	await press("go:orders", { view: "orders" });
	await neverHalf(sqlite, async (its) => {
		Object.assign(env, { FLIGHT_DB: its });
		const { toast } = await press("move", { id: flight, starts: "2027-03-01", ends: "2027-03-31", seen: version });
		if (toast?.type === "error") throw new Error(toast.message);
	});
	const all = await everything(db);
	assert.deepEqual(
		[all.orders[0], all.flights[0]].map((one) => [one.starts, one.ends]),
		Array(2).fill(["2027-03-01", "2027-03-31"]),
	);
});

test("two who save together at the same moment don't mix, and a newer change stays", async () => {
	const { db, order } = await setUp();
	const all = await load(db, { now: NOW, whole: { orders: [order] } });
	const id = await nextId(db, "sponsors");
	await add(db, "sponsors", { name: "Someone else" });
	const both = (as: number) =>
		saveAll(
			db,
			[
				{ table: "orders", id: order, values: { name: "Mine" } },
				{ table: "sponsors", id: null, as, values: { name: "Contoso" } },
			],
			{ ...all, sponsors: [...all.sponsors] },
			ACTOR,
			NOW,
			"Someone was first.",
		);
	await assert.rejects(both(id), /at the same moment/);
	assert.equal((await everything(db)).orders[0].name, "");
	await add(db, "orders", { name: "Theirs" }, order);
	await assert.rejects(both(id + 1), (error) => error instanceof Outdated && /Someone was first/.test(error.message));
	const now = await everything(db);
	assert.deepEqual([now.orders[0].name, now.sponsors.length], ["Theirs", 2]);
});
