/** Pictures that sponsors send with a request: what is taken, who can see one, and when it goes. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { adsOf } from "../src/flight/ads.ts";
import { linksOf } from "../src/flight/links.ts";
import { needsOf } from "../src/flight/needs.ts";
import { bare } from "../src/flight/bare.ts";
import { backup, restore } from "../src/flight/backup.ts";
import { ASKED_KEY, MOST_PICTURE, readPicture, samePicture, tidyPictures } from "../src/flight/pictures.ts";
import { picturesOf } from "../src/flight/shelf.ts";
import { orderPage } from "../src/flight/sponsor.ts";
import { bookRequest, declineRequest, deleteRequest, kindsOf, WAITING } from "../src/flight/requests.ts";
import { ready } from "../src/flight/schema.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { forget, type Values } from "../src/flight/store.ts";
import { run } from "../src/flight/tools.ts";
import { everything, ACTOR, add, d1, NOW, setUp, storage } from "./helpers.ts";
import { DatabaseSync } from "node:sqlite";

const SERVER = "https://ads.example";
const WIDTH = 1200;
const HEIGHT = 628;

/** The start of a PNG, which is what says its size, and some more of it. */
function png(width = WIDTH, height = HEIGHT, more = 100): Uint8Array<ArrayBuffer> {
	const data = new Uint8Array(24 + more).fill(7);
	data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(data.buffer).setUint32(16, width);
	new DataView(data.buffer).setUint32(20, height);
	return data;
}

async function selling(formats = ["text", "image", "banner"], more: Values = {}) {
	const records = await setUp();
	const { db, site, placement } = records;
	await add(db, "sites", { selling: true }, site);
	await add(db, "placements", { formats, sizes: ["300x250"] }, placement);
	const pack = await add(db, "packages", { name: "Week", placements: [String(placement)], days: 7, pictures: true, ...more });
	const kept = storage();
	const answers: Record<string, string> = {
		...{ package: String(pack), starts: "2027-01-12", sponsored: "Contoso", website: "https://contoso.example/", email: "ada@contoso.example" },
		...{ format: "image", title: "Hosting for cooks", desc: "Fast.", ctatext: "See it", url: "https://contoso.example/start", alt: "A pan", note: "" },
	};
	const open = (path: string, init: RequestInit = {}, from = "one") => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(
			new Request(SERVER + path, init),
			db,
			key,
			link,
			async () => from,
			async () => false,
			NOW,
			kept.bucket,
		);
	};
	const send = (values: Values = {}, picture: Uint8Array<ArrayBuffer> | null = png(), from = "one") => {
		const body = new FormData();
		for (const [name, value] of Object.entries({ ...answers, ...values })) body.set(name, String(value));
		body.set("picture", new Blob(picture ? [picture] : [], { type: "text/html" }), picture ? "../a.html" : "");
		return open("/shop/sponsor", { method: "POST", headers: { Origin: SERVER }, body }, from);
	};
	const link = async (...sent: Parameters<typeof send>) => {
		const answer = await send(...sent);
		assert.equal(answer.status, 303, await answer.text());
		return answer.headers.get("Location") as string;
	};
	return { ...records, ...kept, shelved: kept.sqlite, sqlite: records.sqlite, pack, open, send, link };
}

const wrong = async (answer: Response) => {
	assert.equal(answer.status, 422);
	return (await answer.text()).match(/<p class="problem" id="[a-z]+-problem">(.*?)<\/p>/g)?.join(" ") ?? "";
};

test("a file is what its own bytes say", () => {
	const bytes = (...some: (number | string)[]) =>
		new Uint8Array(some.flatMap((one) => (typeof one === "string" ? [...one].map((each) => each.charCodeAt(0)) : [one])));
	const pad = Array<number>(20).fill(0);
	const is = (data: Uint8Array) => {
		const found = readPicture(data);
		return found && [found.type, found.width, found.height];
	};
	assert.deepEqual(is(png()), ["png", 1200, 628]);
	assert.deepEqual(is(bytes("GIF89a", 0x2c, 1, 250, 0, ...pad)), ["gif", 300, 250]);
	assert.deepEqual(is(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xff, 0xc2, 0, 17, 8, 0, 250, 1, 0x2c, ...pad)), ["jpg", 300, 250]);
	assert.deepEqual(is(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8X", 10, 0, 0, 0, 0, 0, 0, 0, 0x2b, 1, 0, 249, 0, 0, ...pad)), ["webp", 300, 250]);
	assert.deepEqual(is(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 ", 9, 0, 0, 0, 0, 0, 0, 0x9d, 1, 0x2a, 0x2c, 1, 250, 0, ...pad)), ["webp", 300, 250]);
	const lossless = 299 | (249 << 14);
	assert.deepEqual(
		is(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8L", 9, 0, 0, 0, 0x2f, lossless & 255, (lossless >> 8) & 255, (lossless >> 16) & 255, lossless >>> 24, ...pad)),
		["webp", 300, 250],
	);
	const not = [bytes(), bytes("<svg xmlns='http://www.w3.org/2000/svg'></svg>"), bytes("<!doctype html><script>"), png().slice(0, 20), png(0, 10)];
	for (const one of [...not, bytes(0xff, 0xd8, 0xff), bytes(0xff, 0xd8, ...Array<number>(50).fill(0xff)), bytes("GIF89a")])
		assert.equal(readPicture(one), null);
});

test("what a camera wrote in a picture is taken out, and the picture stays as it was", () => {
	const text = (words: string) => [...words].map((one) => one.charCodeAt(0));
	/** A part of a JPEG, with its length. */
	const part = (marker: number, ...some: number[]) => [0xff, marker, (some.length + 2) >> 8, (some.length + 2) & 255, ...some];
	const secret = text("51.5 N, SECRET");
	const exif = (way: number) =>
		part(
			0xe1,
			...text("Exif\0\0II*\0"),
			8,
			0,
			0,
			0,
			2,
			0,
			...[0x0f, 1, 2, 0, 14, 0, 0, 0, 38, 0, 0, 0],
			...[0x12, 1, 3, 0, 1, 0, 0, 0, way, 0, 0, 0],
			...secret,
		);
	const colors = [...part(0xe2, ...text("ICC_PROFILE\0"), 1, 1, 9), ...part(0xee, ...text("Adobe"), 0)];
	const drawn = [...part(0xc0, 8, 0, 250, 1, 0x2c), ...part(0xda, 1), 5, 0xff, 0, 6, 0xff, 0xd0, 7, ...part(0xda, 2), 8, 0xff, 0xd9];
	const jpg = (...before: number[]) => Uint8Array.from([0xff, 0xd8, ...before, ...drawn]);
	const seen = bare(Uint8Array.from([...jpg(...exif(6), ...part(0xe2, ...text("MPF\0"), ...secret), ...colors, ...part(0xfe, ...secret)), ...secret]), "jpg");
	assert.equal(new TextDecoder("latin1").decode(seen).includes("SECRET"), false);
	const way = seen.length - jpg(...colors).length;
	assert.deepEqual([way, seen[2 + way - 7]], [36, 6], "only which way up it is stays");
	assert.deepEqual(seen.slice(2 + way), jpg(...colors).slice(2));
	assert.deepEqual(bare(jpg(...exif(1)), "jpg"), jpg());

	const chunk = (kind: string, ...some: number[]) => [0, 0, 0, some.length, ...text(kind), ...some, 1, 2, 3, 4];
	const image = (...some: number[]) => Uint8Array.from([...png().slice(0, 8), ...chunk("IHDR", 1, 2), ...some, ...chunk("IDAT", 9), ...chunk("IEND")]);
	assert.deepEqual(
		bare(Uint8Array.from([...image(...chunk("eXIf", ...secret), ...chunk("tEXt", ...secret), ...chunk("iCCP", 5)), ...secret]), "png"),
		image(...chunk("iCCP", 5)),
	);

	const piece = (kind: string, ...some: number[]) => [...text(kind), some.length, 0, 0, 0, ...some, ...(some.length % 2 ? [0] : [])];
	const webp = (...some: number[]) => Uint8Array.from([...text("RIFF"), some.length + 4, 0, 0, 0, ...text("WEBP"), ...some]);
	const start = (flags: number) => piece("VP8X", flags, 0, 0, 0, 0x2b, 1, 0, 249, 0, 0);
	const picture = piece("VP8 ", 1, 2, 3);
	assert.deepEqual(
		bare(webp(...start(0x2c), ...picture, ...piece("EXIF", ...secret, 1), ...piece("XMP ", ...secret)), "webp"),
		webp(...start(0x20), ...picture),
	);

	// One that is cut short or odd is still a file, and nothing breaks.
	for (const type of ["jpg", "png", "webp", "gif"] as const)
		for (const size of [13, 20, 30, 45]) assert.ok(bare(jpg(...exif(6)).slice(0, size), type) instanceof Uint8Array);
});

test("a sponsor sends the kinds of ad that all of a package's placements take", async () => {
	const { db, site, placement, pack, open, send } = await selling();
	const all = await everything(db);
	assert.deepEqual(kindsOf(all.packages[0], all.placements), {
		formats: ["text", "image", "banner"],
		sizes: ["300x250"],
		wants: [{ name: "Top", sizes: ["300x250"] }],
	});
	const page = await (await open("/shop/sponsor")).text();
	assert.ok(page.includes("multipart/form-data") && page.includes("Takes text ads, image ads and banners of 300 × 250"));

	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", formats: ["text", "banner"], sizes: ["728x90"] });
	const both = await add(db, "packages", { name: "Both", placements: [String(placement), String(side)], days: 7, pictures: true });
	assert.match(await wrong(await send({ package: both })), /Both takes text ads and banners of 728 × 90, 300 × 250\. Choose one of those/);
	await add(db, "packages", { enabled: false }, both);
	await add(db, "packages", { placements: [String(placement), String(side)] }, pack);
	assert.deepEqual(kindsOf((await everything(db)).packages[0], (await everything(db)).placements).formats, ["text", "banner"], "a banner for each");
	await add(db, "placements", { formats: ["text"], sizes: [] }, side);
	assert.deepEqual(kindsOf((await everything(db)).packages[0], (await everything(db)).placements).formats, ["text"]);
	assert.equal((await (await open("/shop/sponsor")).text()).includes('type="file"'), false);
	assert.equal((await send()).status, 400, "a page opened before that has to be reloaded");

	await add(db, "packages", { placements: [String(placement)], pictures: false }, pack);
	assert.equal((await (await open("/shop/sponsor")).text()).includes('type="file"'), false);
	await add(db, "placements", { formats: ["image"] }, placement);
	assert.ok((await (await open("/shop/sponsor")).text()).includes("Nothing is on offer"));
	const shown = JSON.stringify(screen({ view: "packages", id: pack }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.ok(shown.includes("Let sponsors send a picture”, or"));
});

test("a picture that doesn't fit is refused with what would", async () => {
	const { send, link, files } = await selling();
	assert.match(await wrong(await send({}, null)), /Choose a picture/);
	assert.match(await wrong(await send({}, new TextEncoder().encode("<script>alert(1)</script>"))), /isn’t a PNG, JPEG, GIF or WebP/);
	assert.match(await wrong(await send({}, png(300, 250))), /300 × 250. It needs to be at least 600 × 314/);
	assert.match(await wrong(await send({}, png(9000, 5000))), /5000 pixels is the most/);
	assert.match(await wrong(await send({}, png(1200, 628, MOST_PICTURE))), /over 2 MB/);
	assert.match(await wrong(await send({ format: "banner" }, png(728, 90))), /728 × 90. It needs to be 300 × 250/);
	const many = await wrong(await send({ title: "", alt: "" }));
	assert.ok(many.includes("Write your headline") && many.includes("Describe the picture"));
	assert.equal((await send({}, png(1200, 628, 6_000_000))).status, 413);
	assert.equal(files.size, 0, "nothing of theirs was kept");
	await link({ format: "banner", title: "", desc: "", ctatext: "" }, png(600, 500));
	await link({ format: "text" }, png());
	assert.equal(files.size, 1, "a text ad's isn't kept");
});

test("a picture is private until it is booked, and then it is the library's", async () => {
	const { db, files, shelved, bucket, library, open, link } = await selling();
	const path = await link();
	const [key] = files.keys();
	assert.match(key, ASKED_KEY);
	const page = await (await open(path)).text();
	assert.ok(page.includes(`src="${path}?picture"`) && page.includes("Hosting for cooks"));
	const words = async () => [
		page,
		await (await open(`${path}?summary`)).text(),
		JSON.stringify(screen({ view: "requests", id: 1 }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW)),
		JSON.stringify(await run("requests", { db, library, bucket, server: SERVER, actor: { name: "c", via: "mcp" }, now: NOW }, {})),
	];
	for (const one of await words()) assert.equal(one.includes(key.slice(9, 41)), false, "nobody is told its name");
	assert.ok((await words())[1].includes("1200 × 628") && (await words())[2].includes(`${path}?picture`));
	const shown = await open(`${path}?picture`);
	assert.deepEqual([shown.status, shown.headers.get("Content-Type"), shown.headers.get("Cache-Control")], [200, "image/png", "private, no-store"]);
	assert.equal((await open(`/shop/sponsor/${"0".repeat(32)}?picture`)).status, 404);

	const order = await bookRequest(db, 1, null, "", ACTOR, NOW, "", { library, bucket });
	const all = await everything(db);
	const ad = all.creatives.find((one) => one.sponsored === "Contoso")!;
	assert.deepEqual([ad.format, ad.title, ad.alt, ad.img_width, ad.img_height], ["image", "Hosting for cooks", "A pan", 1200, 628]);
	assert.match(ad.img, /^[0-9A-Z]{26}\.png$/);
	assert.deepEqual(files.get(ad.img)?.data, files.get(key)?.data);
	assert.deepEqual(
		{ ...shelved.prepare("SELECT filename, mime_type, width, alt, storage_key, status FROM media").get() },
		{
			...{ filename: "request-1.png", mime_type: "image/png", width: 1200, alt: "A pan", storage_key: ad.img, status: "ready" },
		},
	);
	assert.ok(all.flights.some((one) => one.order_id === order && one.creative_id === ad.id));
	assert.ok((await (await open(path)).text()).includes(`/v1/image/${ad.img}`));
	assert.equal((await open(`${path}?picture`)).status, 404);
	await tidyPictures(db, bucket, NOW + 3601);
	const [own] = await picturesOf(db, all.orders.find((one) => one.id === order)?.sponsor_id as number);
	assert.deepEqual([...files.keys()].sort(), [ad.img, own.img].sort(), "what is left is the ad's, and the sponsor's own");
	assert.equal(samePicture(own.img, key), true);
});

test("a booking that fails leaves nothing in the library, and a picture that is gone says so", async () => {
	const { db, sqlite, files, shelved, bucket, library, link } = await selling();
	await link({ sponsored: "Fabrikam" });
	sqlite.exec("CREATE TRIGGER no BEFORE INSERT ON orders BEGIN SELECT RAISE(ABORT, 'no'); END");
	await assert.rejects(bookRequest(db, 1, null, "", ACTOR, NOW, "", { library, bucket }));
	assert.deepEqual([files.size, shelved.prepare("SELECT COUNT(*) AS n FROM media").get()?.n], [1, 0]);
	sqlite.exec("DROP TRIGGER no");
	files.clear();
	await assert.rejects(bookRequest(db, 1, null, "", ACTOR, NOW, "", { library, bucket }), /Its picture is gone/);
	assert.equal((await everything(db)).requests[0].status, "new");
});

test("a picture goes with its request, and one sent twice is kept once", async () => {
	const { db, files, bucket, link } = await selling();
	const form = "ab".repeat(16);
	const [one, two] = await Promise.all([link({ form }), link({ form })]);
	assert.equal(one, two);
	assert.equal(await link({ form }), one);
	assert.equal(files.size, 1);
	assert.notEqual(await link({ form }, png(1300, 680)), one, "another picture is another request");
	for (const n of [1, 2, 3]) await link({ form: String(n).repeat(32) });
	await declineRequest(db, 1, "", ACTOR, NOW);
	await deleteRequest(db, 2, ACTOR, NOW);
	await deleteRequest(db, 5, ACTOR, NOW);
	await bucket.put("requests/other", png());
	await tidyPictures(db, bucket, NOW + 60);
	assert.equal(files.size, 6, "a request may still be on its way");
	await tidyPictures(db, bucket, NOW + 3601);
	assert.deepEqual([...files.keys()].sort(), (await everything(db)).requests.map((each) => each.img).sort());
	assert.equal(samePicture("", ""), true);
	assert.equal(samePicture("", [...files.keys()][0]), false);
});

test("a flood is turned away before its pictures are kept, and others still get in", async () => {
	const { db, sqlite, files, send, link } = await selling();
	const answers = await Promise.all(Array.from({ length: 30 }, (_, n) => send({ desc: `Ad ${n}` }, png(), "flood")));
	assert.deepEqual([answers.filter((one) => one.status === 303).length, files.size], [10, 10]);
	const more = sqlite.prepare(
		"INSERT INTO sponsor_requests (key, site_id, at, package, placements, starts, ends, currency, sponsored, website, email, desc, ctatext, url) SELECT hex(randomblob(16)), site_id, at, package, placements, starts, ends, currency, sponsored, website, email, desc, ctatext, url FROM sponsor_requests WHERE id = 1",
	);
	for (let n = 10; n < WAITING; n++) more.run();
	await link({ desc: "A real one" }, png(), "someone");
	assert.equal((await send({ desc: "Again" }, png(), "someone")).status, 429);
	assert.equal(files.size, 11);
	assert.ok((await everything(db)).requests.some((one) => one.desc === "A real one"));
});

test("a backup has the pictures that wait, for the same private page", async () => {
	const { db, bucket, library, files, link } = await selling();
	await link();
	const [key] = files.keys();
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "0.18.0", NOW)).arrayBuffer());
	const [next, other] = [d1(new DatabaseSync(":memory:")), storage()];
	await ready(next);
	const made = await restore(next, other.library, other.bucket, file, NOW);
	assert.deepEqual([made.pictures, made.missing], [1, 0]);
	assert.deepEqual(other.files.get(key)?.data, files.get(key)?.data);
});

/** A package with two places: one takes a banner of either of two sizes, the other of one. */
async function sizes() {
	const its = await selling(["text", "banner"]);
	const { db, site, placement, pack, bucket } = its;
	await add(db, "placements", { sizes: ["728x90", "320x50"] }, placement);
	const side = await add(db, "placements", { site_id: String(site), name: "Side", key: "side", formats: ["banner"], sizes: ["300x250"] });
	await add(db, "packages", { placements: [String(placement), String(side)] }, pack);
	const post = (values: Values, files: Record<string, Uint8Array<ArrayBuffer>[]>) => {
		const body = new FormData();
		const said = { package: pack, starts: "2027-01-12", sponsored: "Contoso", website: "https://contoso.example/", email: "ada@contoso.example" };
		for (const [name, value] of Object.entries({ ...said, format: "banner", url: "https://contoso.example/start", alt: "A pan", note: "", ...values }))
			body.append(name, String(value));
		for (const [name, some] of Object.entries(files)) for (const one of some) body.append(name, new Blob([one]), "x");
		return its.open("/shop/sponsor", { method: "POST", headers: { Origin: SERVER }, body });
	};
	const order = (key: string, query = "", init: RequestInit = {}, at = NOW) =>
		orderPage(new Request(`${SERVER}/order/${key}${query}`, init), db, "order", key, async () => false, at, fetch, bucket);
	return { ...its, side, post, order };
}

test("one picture comes in every size its package needs, and each place gets the ones that fit", async () => {
	const { db, files, shelved, bucket, library, open, post, placement, side } = await sizes();
	const page = await (await open("/shop/sponsor")).text();
	assert.ok(page.includes("[&#34;728x90&#34;,&#34;Top&#34;]") && page.includes("[&#34;300x250&#34;,&#34;Side&#34;]"), "the page knows what to cut");
	assert.match(await wrong(await post({}, { picture: [png(728, 90)] })), /There is no banner for Side yet\. It takes 300 × 250/);
	assert.match(await wrong(await post({}, { picture: [png(728, 90), png(301, 250)] })), /One of the pictures can’t be used. That picture is 301 × 250/);
	assert.equal(files.size, 0);

	const cut = [png(1456, 180), png(320, 50), png(600, 500), png(300, 250)];
	const answer = await post({ focus: "20 80" }, { picture: cut, original: [png(2400, 1600)] });
	assert.equal(answer.status, 303);
	const path = String(answer.headers.get("Location"));
	assert.equal(files.size, 4, "three sizes, one of each, and the whole picture");
	for (const at of [0, 1, 2]) assert.equal((await open(`${path}?picture=${at}`)).status, 200);
	assert.equal((await open(`${path}?picture=3`)).status, 404, "the whole picture is no part of the ad");
	const again = await post({ focus: "20 80" }, { picture: cut, original: [png(2400, 1600)] });
	assert.notEqual(again.headers.get("Location"), path, "another form is another request");
	await tidyPictures(db, bucket, NOW + 3601);
	assert.equal(files.size, 8, "a size that a request names stays");

	const id = await bookRequest(db, 1, null, "", ACTOR, NOW, "", { library, bucket });
	const all = await everything(db);
	const its = (at: number) => {
		const flight = all.flights.find((one) => one.order_id === id && one.placement_id === at)!;
		return adsOf(flight).map((one) => {
			const ad = all.creatives.find((each) => each.id === one.creative)!;
			return `${ad.img_width}x${ad.img_height}`;
		});
	};
	assert.deepEqual([its(placement), its(side)], [["1456x180", "320x50"], ["300x250"]]);
	assert.equal(shelved.prepare("SELECT COUNT(*) AS n FROM media").get()?.n, 3);
	const order = all.orders.find((one) => one.id === id)!;
	assert.deepEqual(
		(await picturesOf(db, order.sponsor_id)).map((one) => [one.img_width, one.img_height]),
		[[2400, 1600]],
		"they keep the whole picture, not its sizes",
	);
	assert.ok(needsOf(order, all, [], "2027-01-02").find((one) => one.what === "approved")?.done, "every size is as they sent it");
});

test("a sponsor uses their pictures and words again, and nobody else reaches them", async () => {
	const { db, sqlite, files, bucket, library, post, open, order, site } = await sizes();
	await post({}, { picture: [png(728, 90), png(300, 250)] });
	const id = await bookRequest(db, 1, null, "", ACTOR, NOW, "", { library, bucket });
	sqlite.exec(`UPDATE orders SET status = 'authorized' WHERE id = ${id}`);
	const key = String((await linksOf(db, id)).order);
	const theirs = async () => (await everything(db)).orders.find((one) => one.id === id)?.sponsor_id as number;
	assert.equal((await picturesOf(db, await theirs())).length, 2, "finished banners are kept as they are");

	const page = await (await order(key)).text();
	assert.ok(page.includes(`/shop/sponsor?with=${key}"`) && page.includes("“A pan”"));
	for (const { img } of await picturesOf(db, await theirs())) assert.equal(page.includes(img.slice(9, 41)), false, "nobody is told its name");
	const form = await (await open(`/shop/sponsor?with=${key}`)).text();
	assert.ok(form.includes('value="Contoso"') && form.includes(`/order/${key}?own=2`));
	assert.equal(form.includes("ada@contoso.example"), false);
	const stranger = await (await open(`/shop/sponsor?with=${"0".repeat(32)}`)).text();
	assert.equal(stranger.includes("Contoso") || stranger.includes("own="), false);

	const other = await add(db, "sponsors", { name: "Fabrikam" });
	const theirsToo = await add(db, "orders", { sponsor_id: String(other), kind: "paid", status: "authorized", starts: "2027-01-01", ends: "2027-02-01" });
	const otherKey = String((await linksOf(db, theirsToo)).order);
	assert.deepEqual([(await order(key, "?own=1")).status, (await order(otherKey, "?own=1")).status], [200, 404]);

	// Sent with the link, it says whose it is, and one of their own cut again isn't kept twice.
	assert.equal((await post({ with: key, mine: 1, focus: "50 50" }, { picture: [png(728, 90, 9), png(300, 250, 9)] })).status, 303);
	const [asked] = (await everything(db)).requests.filter((one) => one.status === "new");
	assert.equal(asked.sent_by, await theirs());
	await bookRequest(db, asked.id, asked.sent_by, "", ACTOR, NOW, "", { library, bucket });
	assert.equal((await picturesOf(db, await theirs())).length, 2);

	const send = (fields: Record<string, string>, picture?: Uint8Array<ArrayBuffer>) => {
		const body = new FormData();
		for (const [name, value] of Object.entries(fields)) body.set(name, value);
		if (picture) body.set("picture", new Blob([picture]), "x");
		return order(key, "", { method: "POST", headers: { Origin: SERVER }, body });
	};
	const kept = await send({ do: "keep", name: "Our logo" }, png(500, 500));
	assert.equal(kept.status, 303);
	// That part of the page is closed until it is wanted, and open for whoever just added something.
	const back = new URL(kept.headers.get("Location") as string, SERVER);
	assert.equal(back.hash, "#again");
	assert.match(await (await order(key, back.search)).text(), /id="again" open>/);
	assert.match(await (await order(key)).text(), /id="again">/);
	assert.equal((await send({ do: "keep" }, png(500, 500))).status, 303);
	assert.deepEqual(
		[(await picturesOf(db, await theirs())).length, (await picturesOf(db, await theirs()))[0].name],
		[3, "Our logo"],
		"the same one is kept once",
	);
	assert.equal((await send({ do: "keep" }, new TextEncoder().encode("<svg>"))).status, 422);

	// They travel with a backup, and go when they are removed.
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "1.0.0", NOW)).arrayBuffer());
	const [fresh, store] = [d1(new DatabaseSync(":memory:")), storage()];
	await ready(fresh);
	assert.equal((await restore(fresh, store.library, store.bucket, file, NOW)).missing, 0);
	assert.equal([...store.files.keys()].filter((one) => one.startsWith("sponsors/")).length, 3);

	const before = files.size;
	assert.equal((await send({ do: "drop", picture: "3" })).status, 303);
	assert.equal(files.size, before - 1);
	await order(otherKey, "", { method: "POST", headers: { Origin: SERVER }, body: new URLSearchParams({ do: "drop", picture: "1" }) });
	assert.equal((await picturesOf(db, await theirs())).length, 2, "nobody removes another sponsor's");
	await forget(db, await theirs(), ACTOR, NOW);
	await tidyPictures(db, bucket, NOW + 3601);
	assert.equal(
		[...files.keys()].some((one) => one.startsWith("sponsors/")),
		false,
	);
	assert.ok(site);
});
