import assert from "node:assert/strict";
import { test } from "node:test";

import { answerChange, answersOn } from "../src/flight/approvals.ts";
import { deals } from "../src/flight/deals.ts";
import { linksOf } from "../src/flight/links.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { forget, history, setPreview } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { everything, ACTOR, add, NOW, setUp, r2 } from "./helpers.ts";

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
	const words = { sponsored: "Northwind", desc: "Hosting, managed.", ctatext: "Try it", url: "https://northwind.example/new", note: "" };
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
	assert.match(await read(), /You approved this ad/);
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
	assert.match(deals(await everything(db), "2027-01-10").find((one) => one.order?.id === order)?.waits ?? "", /asked for a change/);
	const [change] = await answersOn(db, creative);
	await answerChange(db, change.id, true, "", ACTOR, NOW);
	assert.deepEqual([(await ad()).desc, (await ad()).url], [words.desc, words.url]);
	assert.match(await read(), /This is the ad as you wrote it/);
	assert.equal((await latest()).what, "The sponsor’s change was used");
	await assert.rejects(answerChange(db, change.id, true, "", ACTOR, NOW), /was answered/);

	await send({ do: "change", ...words, note: "A <b>new</b> picture please" });
	const said = (await run("get", { db, library: db, bucket: r2().bucket, server: SERVER, actor: ACTOR, now: NOW }, { kind: "creatives", id: creative })) as any;
	assert.equal(said.sponsor_said.changes_waiting[0].note, "A <b>new</b> picture please");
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
	for (let many = 0; many < 20; many++) assert.equal((await send({ do: "change", ...words, note: `${many}` })).status, 303);
	assert.equal((await send({ do: "change", ...words, note: "more" })).status, 429);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS many FROM ad_answers WHERE status = 'new'").get() as { many: number }).many, 1, "only the last one waits");
	await add(db, "orders", { status: "cancelled" }, order);
	assert.doesNotMatch(await read(), /Approve this ad|Ask for a change/);
});

test("the sponsor's page links to the ad in place while its preview works, and personal notes can be removed", async () => {
	const { db, sponsor, creative, read, send, words } = await booked();
	assert.doesNotMatch(await read(), /See it in place/);
	await setPreview(db, creative, NOW + 1000, ACTOR, NOW, "https://shop.example/page");
	assert.match(await read(), /href="https:\/\/shop\.example\/page#flight-preview=1\.\d+\.[a-f0-9]{64}"[^>]*>See it in place on Shop/);
	await send({ do: "change", ...words, note: "Call Ada" });
	await forget(db, sponsor, ACTOR, NOW);
	assert.equal((await answersOn(db, creative))[0].note, "");
});
