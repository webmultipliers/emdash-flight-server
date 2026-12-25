/** The daily look at ads that run: a picture or a file that is gone. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { goneFrom } from "../src/flight/found.ts";
import { coded, upload } from "../src/flight/html.ts";
import { lookAtAds } from "../src/flight/look.ts";
import { needsAttention, type Values } from "../src/flight/store.ts";
import { watch } from "../src/flight/watch.ts";
import { zip } from "../src/flight/zip.ts";
import { add, everything, NOW, r2, setUp } from "./helpers.ts";

const DAY = 86400;
const PICTURE = "01MAFP86KMF87WG1TJZ8BNNQZP.png";
const OTHER = "01MAFP86KMF87WG1TJZ8BNNQZQ.png";
const file = new Uint8Array([1, 2, 3]);

/** The records, with a storage for their files, and what was emailed since the last question. */
async function office() {
	const records = await setUp();
	const { bucket, files } = r2();
	let told = 0;
	/** The hourly runs of some days, and the subjects of what was emailed in them. */
	const pass = async (from: number, days: number) => {
		for (let at = from; at < from + days * DAY; at += 3600) {
			await lookAtAds(records.db, bucket, at);
			await watch(records.db, at);
		}
		const { results } = await records.db
			.prepare("SELECT id, subject, text FROM alerts WHERE id > ? ORDER BY id")
			.bind(told)
			.all<{ id: number; subject: string; text: string }>();
		told = results.at(-1)?.id ?? told;
		return results.filter((one) => /gone|dead|page that/.test(one.subject));
	};
	const change = (values: Values) => add(records.db, "creatives", values, records.creative);
	const ad = async () => (await everything(records.db)).creatives.find((one) => one.id === records.creative)!;
	return { ...records, bucket, files, pass, change, ad };
}

test("a picture that is deleted behind the server’s back is told once within a day, and once more when there is another", async () => {
	const { bucket, files, change, pass, state, shows, ad } = await office();
	await bucket.put(PICTURE, file);
	await bucket.put(OTHER, file);
	await change({ format: "image", img: PICTURE, img_width: 1200, img_height: 628, alt: "A server", title: "Hosting", icon: OTHER });
	assert.deepEqual(await pass(NOW, 2), []);
	files.delete(PICTURE);
	const emails = await pass(NOW + 2 * DAY, 1);
	assert.deepEqual(
		emails.map((one) => one.subject),
		["Something of Northwind’s ad is gone"],
	);
	assert.match(emails[0].text, /Its picture is gone from this server/);
	const now = await state();
	assert.equal(now.state, "Live");
	assert.equal(needsAttention(now), true);
	assert.match(now.notes.join(), /Its picture is gone/);
	// It goes on, and no website is told.
	assert.equal(JSON.stringify(await shows()).includes("found"), false);
	assert.deepEqual(await pass(NOW + 3 * DAY, 3), []);
	await change({ img: OTHER, img_width: 1200, img_height: 628 });
	assert.deepEqual((await state()).notes, []);
	assert.deepEqual(
		(await pass(NOW + 6 * DAY, 1)).map((one) => one.subject),
		["Fixed: Something of Northwind’s ad is gone"],
	);
	assert.equal((await ad()).found, "");
});

test("each ad is looked at once a day, however many there are, and only the ones that run", async () => {
	const { db, sponsor, order, flightValues, bucket } = await office();
	const looked: string[] = [];
	const head = async (key: string) => {
		looked.push(key);
		return null;
	};
	const counted = { ...bucket, head } as unknown as R2Bucket;
	const key = (at: number) => `01MAFP86KMF87WG1TJZ8BN${String(at).padStart(4, "0")}.png`;
	for (let at = 0; at < 80; at++) {
		const creative = await add(db, "creatives", {
			...{ sponsor_id: String(sponsor), format: "image", sponsored: "Northwind", title: "Hosting", desc: "Managed.", ctatext: "Try it" },
			...{ url: "https://northwind.example/", alt: "A server", img: key(at), img_width: 1200, img_height: 628 },
		});
		// The last ten run nowhere.
		if (at < 70) await add(db, "flights", { ...flightValues, order_id: String(order), creative_id: String(creative) });
	}
	for (let hour = 0; hour < 24; hour++) {
		const before = looked.length;
		await lookAtAds(db, counted, NOW + hour * 3600);
		assert.ok(looked.length - before <= 30);
	}
	assert.equal(new Set(looked).size, 70);
	assert.ok(looked.length <= 70 + 30);
});

test("a file that an HTML ad came with is named when it is gone, and so is its code", async () => {
	const { db, bucket, files, change, ad } = await office();
	const entries = [
		{ name: "index.html", data: new TextEncoder().encode('<a href="#"><img src="logo.png"></a>') },
		{ name: "logo.png", data: file },
		{ name: "back.png", data: file },
		{ name: "font.woff2", data: file },
	];
	const packed = new Uint8Array(
		await new Response(
			zip(
				(async function* () {
					yield* entries;
				})(),
			),
		).arrayBuffer(),
	);
	const { values } = await upload(db, bucket, packed, NOW);
	await change({ format: "html", ...values });
	await lookAtAds(db, bucket, NOW);
	assert.deepEqual(goneFrom(await ad()), []);
	for (const key of files.keys()) if (key.endsWith("logo.png")) files.delete(key);
	await lookAtAds(db, bucket, NOW + DAY);
	assert.deepEqual(goneFrom(await ad()), ["file logo.png"]);
	await db.prepare("DELETE FROM ad_code").run();
	await lookAtAds(db, bucket, NOW + 2 * DAY);
	assert.deepEqual(goneFrom(await ad()), ["HTML"]);
	await change(await coded(db, null, { html: "<p>New</p>" }, NOW));
	assert.deepEqual(goneFrom(await ad()), []);
});

test("a storage that doesn’t answer says nothing about an ad", async () => {
	const { db, bucket, change, ad } = await office();
	await change({ format: "image", img: PICTURE, img_width: 1200, img_height: 628, alt: "A server", title: "Hosting" });
	const down = { ...bucket, head: async () => Promise.reject(new Error("503")) } as unknown as R2Bucket;
	await assert.rejects(lookAtAds(db, down, NOW));
	assert.equal((await ad()).found, "");
});
