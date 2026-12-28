import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import { test } from "node:test";

import { answerChange, answersOn } from "../src/flight/approvals.ts";
import { preview, lookToken } from "../src/flight/preview.ts";
import { story, talkOn, weWrote } from "../src/flight/talk.ts";
import { deals } from "../src/flight/deals.ts";
import { linksOf } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { forget, history, setPreview } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { ACTOR, add, always, everything, NOW, r2, setUp } from "./helpers.ts";

const SERVER = "https://ads.example";

async function booked() {
	const records = await setUp();
	const { db, sqlite, order, creative } = records;
	const { order: key, results } = await linksOf(db, order);
	const ask = (init?: RequestInit, kind: "order" | "results" = "order") =>
		orderPage(
			new Request(`${SERVER}/${kind}/${kind === "order" ? key : results}`, init),
			db,
			kind,
			String(kind === "order" ? key : results),
			async () => false,
			NOW,
		);
	const read = async () => (await ask()).text();
	const send = async (values: Record<string, string>, from = SERVER, mark?: string) => {
		const page = await read();
		const body = { ad: String(creative), mark: mark ?? /name="mark" value="(\w+)"/.exec(page)?.[1] ?? "", ...values };
		return ask({ method: "POST", headers: { Origin: from, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
	};
	const ad = async () => (await everything(db)).creatives[0];
	const words = { sponsored: "Northwind", desc: "Hosting, managed.", ctatext: "Try it", url: "https://northwind.example/new" };
	const alerts = () => (sqlite.prepare("SELECT subject FROM alerts").all() as { subject: string }[]).map((one) => one.subject);
	const latest = async () => (await history(db, "creatives", creative))[0];
	return { ...records, ask, read, send, ad, words, alerts, latest };
}

test("a sponsor approves the ad as it is, once, and a later change asks them again", async () => {
	const { db, creative, read, send, alerts, latest } = await booked();
	assert.match(await read(), /Approve this ad/);
	assert.equal((await send({ do: "approve" })).status, 303);
	assert.equal((await send({ do: "approve" })).status, 303);
	assert.equal((await answersOn(db, creative)).length, 1);
	assert.deepEqual(alerts(), ["A sponsor approved their ad (order #1)"]);
	assert.deepEqual([(await latest()).actor, (await latest()).what], ["The sponsor", "Approved, on the page of order #1"]);
	assert.match(await read(), /You approved this ad<\/strong>, on January 10, 2027/);
	// It is January 11 there already.
	db.prepare("UPDATE sites SET time_zone = 'Pacific/Kiritimati'").run();
	assert.match(await read(), /You approved this ad<\/strong>, on January 11, 2027/);
	await add(db, "creatives", { desc: "Something else." }, creative);
	assert.match(await read(), /Approve this ad/);
});

test("a change waits for the operator while the ad stays as it is", async () => {
	const { db, creative, order, read, send, ad, words, alerts, latest } = await booked();
	const before = await ad();
	assert.equal((await send({ do: "change", ...words })).status, 303);
	assert.deepEqual(await ad(), before, "nothing changes by itself");
	assert.match(await read(), /Your change was sent/);
	assert.deepEqual(alerts(), ["A sponsor asked for a change to their ad (order #1)"]);
	assert.match(deals(await everything(db), always("2027-01-10")).find((one) => one.order?.id === order)?.waits ?? "", /asked for a change/);
	const [change] = await answersOn(db, creative);
	await answerChange(db, change.id, true, "", ACTOR, NOW);
	assert.deepEqual([(await ad()).desc, (await ad()).url], [words.desc, words.url]);
	assert.match(await read(), /This is the ad as you wrote it/);
	assert.equal((await latest()).what, "The sponsor’s change was used");
	await assert.rejects(answerChange(db, change.id, true, "", ACTOR, NOW), /was answered/);

	await send({ do: "change", ...words, desc: "A <b>new</b> message" });
	const said = (await run("get", { db, library: db, bucket: r2().bucket, server: SERVER, actor: ACTOR, now: NOW }, { kind: "creatives", id: creative })) as any;
	assert.equal(said.sponsor_said.changes_waiting[0].wants.desc, "A <b>new</b> message");
	await answerChange(db, said.sponsor_said.changes_waiting[0].id, false, "Not <this> month.", ACTOR, NOW);
	assert.match(await read(), /didn’t use your change\.<\/strong> Not &#60;this&#62; month/);
});

test("what can't be used is said, and nothing comes from elsewhere", async () => {
	const { db, order, sqlite, ask, read, send, ad, words } = await booked();
	const wrong = await send({ do: "change", ...words, desc: "x".repeat(141), url: "javascript:alert(1)" });
	assert.equal(wrong.status, 422);
	assert.match(await wrong.text(), /Message: use 140 characters or fewer.*Address it opens: use a full web address/s);
	const { sponsored, desc, ctatext, url } = await ad();
	assert.match(await (await send({ do: "change", sponsored, desc, ctatext, url } as Record<string, string>)).text(), /Nothing is different/);
	assert.equal((await send({ do: "approve" }, "https://evil.example")).status, 400);
	assert.equal((await send({ do: "approve", ad: "99" })).status, 400);
	assert.equal((await send({ do: "approve" }, SERVER, "old")).status, 409);
	assert.equal((await ask({ method: "POST" }, "results")).status, 405, "the results page can't be answered from");
	for (let many = 0; many < 20; many++) assert.equal((await send({ do: "change", ...words, desc: `Words ${many}` })).status, 303);
	assert.equal((await send({ do: "change", ...words, desc: "More" })).status, 429);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS many FROM ad_answers WHERE status = 'new'").get() as { many: number }).many, 1, "only the last one waits");
	await add(db, "orders", { status: "cancelled" }, order);
	assert.doesNotMatch(await read(), /Approve this ad|Ask for a change/);
});

test("the sponsor's page links to the ad in place while its preview works, and personal notes can be removed", async () => {
	const { db, sponsor, creative, read, send } = await booked();
	assert.doesNotMatch(await read(), /See it in place/);
	await setPreview(db, creative, NOW + 1000, ACTOR, NOW, "https://shop.example/page");
	assert.match(await read(), /href="https:\/\/shop\.example\/page#flight-preview=1\.\d+\.[a-f0-9]{64}"[^>]*>See it in place on Shop/);
	await send({ do: "write", words: "Call Ada" });
	await weWrote(db, creative, "We will, Ada", ACTOR, NOW);
	assert.equal((await talkOn(db, [creative])).notes.length, 2);
	await forget(db, sponsor, ACTOR, NOW);
	assert.deepEqual((await talkOn(db, [creative])).notes, []);
});

const second = (words: Record<string, string>, version: number) =>
	Object.fromEntries(Object.entries(words).map(([name, value]) => [`${name}.${version}`, value]));

test("several versions are sent together, and those that are used take turns", async () => {
	const { db, creative, flight, order, read, send, ad, words, alerts } = await booked();
	const now = await ad();
	const as = { sponsored: now.sponsored, desc: now.desc, ctatext: now.ctatext, url: now.url };
	// The second one is the ad as it is, so it is no version.
	assert.equal((await send({ do: "change", ...words, ...second(as, 2), ...second({ ...words, desc: "Third" }, 3) })).status, 303);
	const waiting = (await answersOn(db, creative)).sort((one, other) => one.id - other.id);
	assert.deepEqual(
		waiting.map((one) => [one.version, JSON.parse(one.ad).desc, one.status]),
		[
			[1, words.desc, "new"],
			[2, "Third", "new"],
		],
	);
	assert.equal(alerts().length, 1);
	assert.match(await read(), /Your 2 versions were sent/);
	assert.deepEqual((await ad()).desc, now.desc, "nothing goes live by itself");

	await answerChange(db, waiting[0].id, { use: waiting.map((one) => one.id), keep: true }, "Both are good.", ACTOR, NOW);
	const all = await everything(db);
	const its = all.flights.find((one) => one.id === flight)!;
	const made = all.creatives.filter((one) => one.id !== creative);
	assert.deepEqual(made.map((one) => one.desc).sort(), ["Hosting, managed.", "Third"]);
	assert.equal(
		(await answersOn(db, creative)).every((one) => one.status === "used" && one.became > 0),
		true,
	);
	assert.equal(all.creatives.find((one) => one.id === creative)?.desc, now.desc);
	assert.deepEqual(its.more, `${waiting.map((_, at) => `${creative + 1 + at}:1`).join(",")}`);
	const page = await read();
	assert.match(page, /This is the ad as you wrote it in version 1/);
	assert.match(page, /This is the ad as you wrote it in version 2/);
	assert.match(page, /Used version 1 and 2, which take turns/);
	assert.match(page, /Both are good\./);
	assert.equal(all.orders.find((one) => one.id === order)?.id, order);
});

test("one version can be used alone, and none of what was already answered", async () => {
	const { db, creative, send, ad, words, read } = await booked();
	await send({ do: "change", ...words, ...second({ ...words, desc: "Second" }, 2) });
	const [two, one] = await answersOn(db, creative);
	await assert.rejects(answerChange(db, one.id, { use: [one.id, 999], keep: false }, "", ACTOR, NOW), /was answered/);
	await answerChange(db, one.id, { use: [two.id], keep: false }, "", ACTOR, NOW);
	assert.equal((await ad()).desc, "Second");
	assert.equal((await everything(db)).creatives.length, 1);
	assert.doesNotMatch(await read(), /didn’t use your change/);
	await assert.rejects(answerChange(db, one.id, true, "", ACTOR, NOW), /was answered/);
	const wrong = await (await send({ do: "change", ...words, ...second({ ...words, desc: "x".repeat(200) }, 2) })).text();
	assert.match(wrong, /Version 2, Message: use 140 characters or fewer/);
	assert.match(wrong, /name="desc\.2" rows="3">x{200}</, "what was typed is still there");
});

test("a flight that is full takes no more versions, and the change still waits", async () => {
	const { db, sponsor, creative, flight, flightValues, send, words } = await booked();
	const more: number[] = [];
	for (let at = 0; at < 5; at++) more.push(await add(db, "creatives", { ...words, sponsor_id: sponsor, format: "text", desc: `Ad ${at}` }));
	await add(db, "flights", { more: more.map((id) => `${id}:1`).join(",") }, flight);
	await send({ do: "change", ...words, ...second({ ...words, desc: "Second" }, 2) });
	const waiting = (await answersOn(db, creative)).map((one) => one.id);
	const refused = () => assert.rejects(answerChange(db, waiting[0], { use: waiting, keep: false }, "", ACTOR, NOW), /at most 6 ads/);
	await refused();
	// One that has room for them doesn't make up for one that hasn't.
	const roomy = await add(db, "flights", { ...flightValues, creative_id: String(creative) });
	await refused();
	assert.equal((await everything(db)).flights.find((one) => one.id === roomy)?.more, "");
	assert.equal(
		(await answersOn(db, creative)).every((one) => one.status === "new"),
		true,
	);
});

test("both sides write under the ad, and read one story", async () => {
	const { db, creative, sqlite, read, send, alerts, words, ad } = await booked();
	assert.equal((await send({ do: "write", words: "" })).status, 422);
	assert.equal((await send({ do: "write", words: "Could it say <b>flour</b>? https://evil.example/" })).status, 303);
	assert.equal((await send({ do: "write", words: "Could it say <b>flour</b>? https://evil.example/" })).status, 303, "pressed twice");
	assert.deepEqual(alerts(), ["A sponsor wrote about their ad (order #1)"]);
	assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM alerts").all()), /flour|evil/, "an email never says what they wrote");
	await weWrote(db, creative, "Yes. Send a change.", ACTOR, NOW + 5);
	const page = await read();
	assert.match(page, /Could it say &#60;b&#62;flour/);
	assert.match(page, /Yes\. Send a change\./);
	assert.equal(page.includes(ACTOR.name), false, "who of us wrote it stays here");
	await send({ do: "change", ...words });
	await answerChange(db, (await answersOn(db, creative))[0].id, true, "", ACTOR, NOW + 20);
	await add(db, "creatives", { desc: "Fixed a typo." }, creative);
	const lines = story(await ad(), await answersOn(db, creative), await talkOn(db, [creative]));
	assert.deepEqual(
		lines.map((one) => [one.side, one.what]).filter(([, what]) => what),
		[
			["sponsor", "Asked for a change"],
			// The helper saves at an earlier second than the change was used.
			["us", "Changed the ad"],
			["us", "Used the change"],
		],
	);
	for (let many = 0; many < 19; many++) await send({ do: "write", words: `More ${many}` });
	assert.equal((await send({ do: "write", words: "Too much" })).status, 429);
});

test("a link of the people here shows a version in place while it waits", async () => {
	const { db, creative, send, words } = await booked();
	await send({ do: "change", ...words });
	const [{ id }] = await answersOn(db, creative);
	const site = (await everything(db)).sites[0];
	const see = async (token: string, now = NOW) =>
		(await preview(db, { v: 1, site: site.key, token }, `https://${site.domains[0]}`, now))?.fields as Record<string, string> | undefined;
	const token = await lookToken(db, "a", id, NOW + 1000);
	assert.equal((await see(token))?.desc, words.desc);
	assert.notEqual((await see(await lookToken(db, "c", creative, NOW + 1000)))?.desc, words.desc);
	assert.equal(await see(token, NOW + 1001), undefined, "it ends");
	assert.equal(await see(token.replace(/^a/, "c")), undefined, "it is for that alone");
	assert.equal(await see(token.replace(/^a/, "")), undefined);
	await answerChange(db, id, false, "", ACTOR, NOW);
	assert.equal(await see(token), undefined, "once it is answered, it shows nothing");
});

test("the operator is told what a sponsor's answer means, and that a draft waits for them", async () => {
	const texts = (sqlite: DatabaseSync) => (sqlite.prepare("SELECT text FROM alerts ORDER BY id").all() as { text: string }[]).map((one) => one.text);
	const { db, sqlite, order, creative, send, words } = await booked();
	await send({ do: "change", ...words });
	assert.match(texts(sqlite)[0], /^The ad stays as it is until you use the change/);
	await answerChange(db, (await answersOn(db, creative))[0].id, false, "", ACTOR, NOW);
	await add(db, "orders", { status: "draft" }, order);
	await send({ do: "approve" });
	assert.match(texts(sqlite)[1], /as it is now\. The order is still a draft/);
});

test("an ad that two orders use is answered for one of them, and the other's change goes on waiting", async () => {
	const { db, creative, orderValues, latest } = await booked();
	const second = await add(db, "orders", orderValues);
	const insert = (order: number, desc: string) =>
		db
			.prepare("INSERT INTO ad_answers (creative_id, order_id, at, status, ad, note, reply) VALUES (?, ?, 1, 'new', ?, '', '') RETURNING id")
			.bind(creative, order, JSON.stringify({ desc }))
			.first<{ id: number }>();
	const first = await insert(1, "First");
	const other = await insert(second, "Second");
	await answerChange(db, first?.id as number, false, "", ACTOR, NOW);
	assert.equal((await latest()).what, "The sponsor’s change wasn’t used");
	assert.deepEqual(
		(await answersOn(db, creative)).filter((one) => one.status === "new").map((one) => one.id),
		[other?.id],
	);
});

test("versions take turns in the order that was answered for, and in no other that has the ad", async () => {
	const { db, creative, order, flight, orderValues, flightValues } = await booked();
	const second = await add(db, "orders", orderValues);
	const theirs = await add(db, "flights", { ...flightValues, order_id: String(second) });
	const put = db.prepare(
		"INSERT INTO ad_answers (creative_id, order_id, at, status, ad, note, reply, version) VALUES (?, ?, 1, 'new', ?, '', '', ?) RETURNING id",
	);
	const ids: number[] = [];
	for (const version of [1, 2])
		ids.push((await put.bind(creative, order, JSON.stringify({ desc: `Words ${version}` }), version).first<{ id: number }>())?.id as number);
	await answerChange(db, ids[0], { use: ids, keep: false }, "", ACTOR, NOW);
	const { flights } = await everything(db);
	const more = (id: number) => flights.find((one) => one.id === id)?.more;
	assert.match(more(flight) ?? "", /^\d+:1$/);
	assert.equal(more(theirs), "");
});
