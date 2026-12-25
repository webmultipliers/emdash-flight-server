/** The daily look at ads that run: a picture or a file that is gone. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { rememberServer } from "../src/flight/address.ts";
import type { Ad } from "../src/flight/creative.ts";
import { goneFrom, isStopped, notesOn } from "../src/flight/found.ts";
import { known } from "../src/flight/follow.ts";
import { coded, upload } from "../src/flight/html.ts";
import { lookAtAds, trustLinks } from "../src/flight/look.ts";
import { needsAttention, type Values } from "../src/flight/store.ts";
import { watch } from "../src/flight/watch.ts";
import { zip } from "../src/flight/zip.ts";
import { ACTOR, add, everything, NOW, r2, setUp } from "./helpers.ts";

const DAY = 86400;
const PICTURE = "01MAFP86KMF87WG1TJZ8BNNQZP.png";
const OTHER = "01MAFP86KMF87WG1TJZ8BNNQZQ.png";
const file = new Uint8Array([1, 2, 3]);

/** A web where every page answers the same. */
const answer = (status: number) => (async () => new Response(null, { status })) as typeof fetch;

/** The records, with a storage for their files, and what was emailed since the last question. */
async function office() {
	const records = await setUp();
	const { bucket, files } = r2();
	// The usual one is a name that is on no public web, so it is never opened.
	await add(records.db, "creatives", { url: "https://northwind-hosting.com/" }, records.creative);
	let told = 0;
	/** The hourly runs of some days, and the subjects of what was emailed in them. */
	const pass = async (from: number, days: number, get: typeof fetch = answer(200)) => {
		for (let at = from; at < from + days * DAY; at += 3600) {
			await lookAtAds(records.db, bucket, at, get);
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
		await lookAtAds(db, counted, NOW + hour * 3600, answer(200));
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
	await lookAtAds(db, bucket, NOW, answer(200));
	assert.deepEqual(goneFrom(await ad()), []);
	for (const key of files.keys()) if (key.endsWith("logo.png")) files.delete(key);
	await lookAtAds(db, bucket, NOW + DAY, answer(200));
	assert.deepEqual(goneFrom(await ad()), ["file logo.png"]);
	await db.prepare("DELETE FROM ad_code").run();
	await lookAtAds(db, bucket, NOW + 2 * DAY, answer(200));
	assert.deepEqual(goneFrom(await ad()), ["HTML"]);
	await change(await coded(db, null, { html: "<p>New</p>" }, NOW));
	assert.deepEqual(goneFrom(await ad()), []);
});

test("a storage that doesn’t answer says nothing about an ad", async () => {
	const { db, bucket, change, ad } = await office();
	await change({ format: "image", img: PICTURE, img_width: 1200, img_height: 628, alt: "A server", title: "Hosting" });
	const down = { ...bucket, head: async () => Promise.reject(new Error("503")) } as unknown as R2Bucket;
	await assert.rejects(lookAtAds(db, down, NOW, answer(200)));
	assert.equal((await ad()).found, "");
});

test("a page that is gone is told once within two days, and pauses the ad only where the site says so", async () => {
	const { db, site, order, pass, state, shows, creative, ad } = await office();
	assert.deepEqual(await pass(NOW, 1), []);
	const url = "https://northwind-hosting.com/";
	await db
		.prepare("INSERT INTO followed (url, at, state, says) VALUES (?, ?, 'ok', 'Its link opens.')")
		.bind(url, NOW + DAY)
		.run();
	const emails = await pass(NOW + DAY, 2, answer(404));
	assert.equal((await known(db, [url], NOW + 2 * DAY)).size, 0, "its screen doesn’t say that the link opens");
	assert.deepEqual(
		emails.map((one) => one.subject),
		["Northwind’s ad leads to a dead page"],
	);
	assert.match(emails[0].text, /isn’t there \(404\).*Nothing was paused/s);
	assert.equal((await state()).state, "Live");
	assert.match((await state()).notes.join(), /isn’t there/);
	assert.ok((await shows())?.token);

	await add(db, "sites", { stops: true }, site);
	const paused = await state();
	assert.equal(paused.state, "Not running");
	assert.match(paused.problems.join(), /So it is paused/);
	assert.deepEqual(paused.notes, []);
	assert.equal((await shows())?.token, undefined);
	assert.equal((await everything(db)).orders.find((one) => one.id === order)?.status, "authorized");
	// It was told already, and once is enough.
	assert.deepEqual(await pass(NOW + 3 * DAY, 2, answer(404)), []);

	// One press brings it back, and the link is left alone for a while.
	await trustLinks(db, creative, ACTOR, NOW + 5 * DAY);
	assert.equal((await state()).state, "Live");
	assert.ok((await shows())?.token);
	assert.deepEqual(
		(await pass(NOW + 5 * DAY, 3, answer(404))).map((one) => one.subject),
		["Fixed: Northwind’s ad leads to a dead page"],
	);
	assert.equal((await pass(NOW + 36 * DAY - 12 * 3600, 1, answer(404))).length, 0);
	assert.equal(goneFrom(await ad()).length, 0);
});

test("a page that answers again brings its ad back by itself, and so does another link", async () => {
	const { db, site, pass, state, change } = await office();
	await add(db, "sites", { stops: true }, site);
	await pass(NOW, 2, answer(410));
	assert.equal((await state()).state, "Not running");
	assert.equal((await pass(NOW + 2 * DAY, 1)).length, 1);
	assert.equal((await state()).state, "Live");
	await pass(NOW + 3 * DAY, 2, answer(410));
	assert.equal((await state()).state, "Not running");
	await change({ url: "https://northwind.example/new" });
	assert.equal((await state()).state, "Live");
});

test("a website that turns robots away, is slow or was down for some hours pauses nothing", async () => {
	const { db, site, pass, state } = await office();
	await add(db, "sites", { stops: true }, site);
	const slow = (async () => Promise.reject(new DOMException("x", "TimeoutError"))) as typeof fetch;
	let at = NOW;
	for (const get of [answer(403), answer(429), answer(503), slow]) {
		assert.deepEqual(await pass(at, 3, get), []);
		at += 3 * DAY;
	}
	// Down at every other look, and never three times in a row.
	for (let day = 0; day < 6; day++) {
		await pass(at, 0.5, answer(500));
		await pass(at + DAY / 2, 0.5);
		at += DAY;
	}
	assert.equal((await state()).state, "Live");
	assert.deepEqual((await state()).notes, []);
});

test("one dead ad of a flight leaves its turns to the others, and a dead card pauses nothing", async () => {
	const { db, site, sponsor, flight, pass, state } = await office();
	await add(db, "sites", { stops: true }, site);
	const other = await add(db, "creatives", {
		...{ sponsor_id: String(sponsor), sponsored: "Northwind", desc: "More.", ctatext: "Try it", url: "https://gone.example/" },
	});
	await add(db, "flights", { more: `${other}:1` }, flight);
	const get = (async (url: string) => new Response(null, { status: url.includes("gone") ? 404 : 200 })) as typeof fetch;
	assert.deepEqual(
		(await pass(NOW, 2, get)).map((one) => one.subject),
		[],
		"a name that is on no public web is never opened",
	);
	await add(db, "creatives", { url: "https://gone.northwind-hosting.com/" }, other);
	assert.equal((await pass(NOW + 2 * DAY, 2, get)).length, 1);
	const now = await state();
	assert.deepEqual([now.state, now.some], ["Live", true]);
	assert.match(now.problems.join(), new RegExp(`Ad #${other}: .*paused`));

	const cards = JSON.stringify([{ url: "https://gone.example.com/", title: "Two" }]);
	const ad = { format: "cards", url: "https://a.com/", cards, found: JSON.stringify({ dead: { "https://gone.example.com/": [3, "Gone."] } }) } as Ad;
	assert.deepEqual([isStopped(ad, { stops: true }), notesOn(ad)], [false, ["Link of card 2: Gone. It was so on every try for a day."]]);
});

test("a run stops before it opens too many pages, and never opens this server", async () => {
	const { db, sponsor, creative, flightValues, bucket } = await office();
	const asked: string[] = [];
	const get = (async (url: string) => {
		asked.push(url);
		return url.endsWith("/next") ? new Response(null, { status: 200 }) : new Response(null, { status: 302, headers: { Location: `${url}/next` } });
	}) as typeof fetch;
	await rememberServer(db, "https://server.ads-of-shop.com");
	for (let at = 0; at < 60; at++) {
		const one = await add(db, "creatives", {
			...{ sponsor_id: String(sponsor), sponsored: "Northwind", desc: "More.", ctatext: "Try it" },
			url: at === 0 ? "https://server.ads-of-shop.com/shop/sponsor" : `https://page${at}.northwind-hosting.com/a`,
		});
		await add(db, "flights", { ...flightValues, creative_id: String(one) });
	}
	await db.prepare("DELETE FROM flights WHERE creative_id = ?").bind(creative).run();
	await lookAtAds(db, bucket, NOW, get);
	assert.ok(asked.length > 30 && asked.length <= 45, String(asked.length));
	await lookAtAds(db, bucket, NOW + 3600, get);
	await lookAtAds(db, bucket, NOW + 7200, get);
	assert.equal(asked.length, 59 * 2);
	assert.equal(
		asked.some((one) => one.includes("server.ads")),
		false,
	);
});
