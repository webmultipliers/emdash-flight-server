/** HTML ads: what is taken from a zip or pasted, what its frame gets, and what it can never reach. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";

import { JSDOM } from "jsdom";

import { ADMINISTRATOR } from "../src/flight/alerts.ts";
import { backup, restore } from "../src/flight/backup.ts";
import { served, type Ad } from "../src/flight/creative.ts";
import { decide } from "../src/flight/decide.ts";
import { codeNotes, coded, codeOf, framed, readBundle, serveHtml, sizeIn, tidyCode, upload } from "../src/flight/html.ts";
import { screen } from "../src/flight/screens.ts";
import { ACTOR, add, d1, everything, NOW, setUp, storage } from "./helpers.ts";
import { env } from "./platform.ts";

const { onRequest } = await import("../src/middleware.ts");

const FRAME = readFileSync(new URL("../src/flight/client/frame.js", import.meta.url), "utf8");
const bytes = (text: string) => new TextEncoder().encode(text);
const read = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());

/** A zip as other programs make them: packed, which ours never are. */
function packed(files: Record<string, string>): Uint8Array {
	const parts: Buffer[] = [];
	const list: Buffer[] = [];
	let at = 0;
	for (const [name, text] of Object.entries(files)) {
		const data = deflateRawSync(text);
		const about = Buffer.alloc(26);
		about.writeUInt16LE(20, 0);
		about.writeUInt16LE(8, 4);
		about.writeUInt32LE(crc32(text), 10);
		about.writeUInt32LE(data.length, 14);
		about.writeUInt32LE(Buffer.byteLength(text), 18);
		about.writeUInt16LE(Buffer.byteLength(name), 22);
		const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), about, Buffer.from(name), data]);
		const rest = Buffer.alloc(14);
		rest.writeUInt32LE(at, 10);
		list.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), about, rest, Buffer.from(name)]));
		parts.push(local);
		at += local.length;
	}
	const index = Buffer.concat(list);
	const end = Buffer.alloc(18);
	end.writeUInt16LE(list.length, 4);
	end.writeUInt16LE(list.length, 6);
	end.writeUInt32LE(index.length, 8);
	end.writeUInt32LE(at, 12);
	return new Uint8Array(Buffer.concat([...parts, index, Buffer.from("PK\x05\x06", "latin1"), end]));
}

const PAGE =
	'<!DOCTYPE html><html><head><meta name="ad.size" content="width=300,height=250"><script src="js/ad.js"></script></head><body><p>Ad</p></body></html>';
const SCRIPT = "document.body.onclick = () => window.open(clickTag);";

test("an ad's zip gives its page, its files and what can't be used", () => {
	const found = readBundle(
		packed({ "ad/index.html": PAGE, "ad/js/ad.js": SCRIPT, "ad/source.psd": "x", "outside.js": "x", "__MACOSX/ad/._index.html": "x", "ad/.DS_Store": "x" }),
	);
	assert.equal(found.html, PAGE);
	assert.deepEqual([...found.files.keys()], ["js/ad.js"]);
	assert.deepEqual(found.left.sort(), ["ad/source.psd", "outside.js"]);
	assert.equal(readBundle(bytes(PAGE)).html, PAGE);
	assert.throws(() => readBundle(packed({ "a.html": PAGE, "b.html": PAGE })), /several HTML pages/);
	assert.throws(() => readBundle(packed({ "a.js": SCRIPT })), /no HTML page/);
	assert.throws(() => readBundle(bytes("PK no")), /can’t be read/);
	assert.throws(() => readBundle(bytes("hello")), /isn’t a zip/);
	assert.deepEqual([...readBundle(packed({ "index.html": PAGE, "../../up.js": "x" })).files.keys()], []);
	assert.equal(sizeIn(PAGE), "300x250");
	assert.equal(sizeIn("<p>"), "");
});

test("other ad servers' macros lead to the sponsor's link", () => {
	const page = (html: string, opens = 0) => framed({ html, opens }, "RUN __FLIGHT_EVERYWHERE__").replace(/^.*?<script>/s, "");
	const place = "https://flight-click.invalid/";
	assert.match(page('<a href="%%CLICK_URL_UNESC%%https://own.example/">'), /href="https:\/\/own\.example\/"/);
	assert.match(page('<a href="%%CLICK_URL_UNESC%%%%DEST_URL%%">'), new RegExp(`href="${place}"`));
	assert.match(page('<a href="{clickurl}">'), new RegExp(`href="${place}"`));
	assert.match(page('<a href="{{ url }}">'), new RegExp(`href="${place}"`));
	// Only an ad that has no way to open a link becomes one.
	assert.match(page("<p>Ad"), /^RUN true/);
	assert.match(page("<p>Ad", 1), /^RUN false/);
	assert.match(page("<script>var clickTag = ''</script>"), /^RUN false/);
	assert.match(page('<script>const clickTag = "x"</script>'), /const clickTag = window\.clickTag/);
	assert.ok(framed({ html: PAGE, opens: 0 }, "").startsWith('<!DOCTYPE html><meta charset="utf-8">'), "a page keeps its doctype first");
});

test("a page that starts with comments is ready at once, with a doctype or without", () => {
	const notes = "<!-- made with a tool -->\n".repeat(2000);
	const open = (html: string) => framed({ html, opens: 1 }, "");
	const began = performance.now();
	assert.ok(open(`${notes}<!DOCTYPE html><p>Ad`).startsWith(`${notes}<!DOCTYPE html><meta charset="utf-8">`));
	assert.ok(open(`${notes}<p>Ad`).startsWith('<!doctype html><meta charset="utf-8">'));
	assert.ok(open(`${notes}<!-- never closed <p>Ad`).startsWith('<!doctype html><meta charset="utf-8">'));
	assert.ok(open(`<!--${"x".repeat(1_000_000)}--><!doctype html><p>Ad`).includes('--><!doctype html><meta charset="utf-8">'));
	assert.ok(performance.now() - began < 2000);
});

test("a third-party tag keeps its own link, and gets a new number each time", async () => {
	const tag = `<ins class="dcmads" data-dcm-click-tracker='%%CLICK_URL_ESC%%'></ins><script src="https://tags.example/a.js?click=%%CLICK_URL_UNESC%%;ord=%%CACHEBUSTER%%&r=[timestamp]"></script><script>const a = list[timestamp], {random} = Math</script>`;
	const page = framed({ html: tag, opens: 0 }, "RUN __FLIGHT_EVERYWHERE__");
	assert.match(page, /RUN false/);
	assert.match(page, /data-dcm-click-tracker=''/);
	assert.match(page, /a\.js\?click=;ord=\d+&r=\d+"/);
	assert.match(page, /list\[timestamp\], \{random\} = Math/);
	const { db } = await setUp();
	const kept = async (html: string) => {
		const { code } = await coded(db, null, { html }, NOW);
		return (await serveHtml(db, storage().bucket, code as string, "https://ads.example", FRAME)).headers.get("Cache-Control");
	};
	assert.deepEqual([await kept(tag), await kept(tag), await kept("<p>Ad")], ["no-store", "no-store", "public, max-age=86400"]);
});

test("the ad gets the link, and the page hears about clicks", async () => {
	const { window } = new JSDOM('<iframe src="about:blank"></iframe>', { runScripts: "dangerously", url: "https://shop.example/" });
	const told: string[] = [];
	window.addEventListener("message", ({ data }: MessageEvent) => told.push(data.step));
	const inner = (window.document.querySelector("iframe") as HTMLIFrameElement).contentWindow as unknown as Window & { eval: (code: string) => unknown };
	inner.location.hash = `#?clickTag=${encodeURIComponent("https://northwind.example/?a=1&b=2")}`;
	const opened: string[] = [];
	inner.open = ((to: string) => void opened.push(to)) as unknown as typeof inner.open;
	inner.eval(FRAME.replace("__FLIGHT_EVERYWHERE__", "false").replace("__FLIGHT_PAGE__", "null"));
	inner.eval(
		'var clickTag = "https://stand-in.example/"; window.open(clickTag); window.open(); window.open("javascript:alert(1)"); window.open("https://flight-click.invalid/");',
	);
	assert.deepEqual(opened, Array(3).fill("https://northwind.example/?a=1&b=2"));
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.deepEqual(told, ["click", "click", "click"]);
	window.close();
});

test("a tag gets the reader's choice where it asks for it, and nothing that is no choice", () => {
	// biome-ignore lint/suspicious/noTemplateCurlyInString: the IAB writes them like this
	const tag = '<p>Ad</p><script src="https://ads.example/t.js?g=${GDPR}&c=${GDPR_CONSENT_755}&p=${GPP_STRING}&s=${GPP_SID}"></script>';
	const page = framed({ html: tag, opens: 0 }, FRAME);
	assert.ok(!page.includes("<p>Ad</p>"), "the page is written in the frame, where the choice is known");
	const draw = (hash: string) => {
		const inner = new JSDOM(page, {
			url: `https://ads.example/v1/html/x#?${hash}`,
			runScripts: "dangerously",
			beforeParse: (window) =>
				Object.assign(window, {
					ResizeObserver: class {
						observe() {}
					},
				}),
		});
		const [src] = [...inner.window.document.querySelectorAll("script[src]")].map((one) => one.getAttribute("src"));
		const said = inner.window.document.querySelector("p")?.textContent;
		inner.window.close();
		return { src, said };
	};
	assert.deepEqual(draw("clickTag=x&gdpr=1&gdpr_consent=CPx_a-b.YAA&gpp=DBAB~CPx&gpp_sid=2,6"), {
		src: "https://ads.example/t.js?g=1&c=CPx_a-b.YAA&p=DBAB~CPx&s=2,6",
		said: "Ad",
	});
	assert.equal(draw("clickTag=x").src, "https://ads.example/t.js?g=&c=&p=&s=");
	assert.equal(draw(`gdpr_consent=${encodeURIComponent('"><script>alert(1)</script>')}`).src, "https://ads.example/t.js?g=&c=scriptalert1script&p=&s=");
	// Any other page follows the script as it is.
	assert.ok(framed({ html: "<p>Ad</p>", opens: 0 }, FRAME).endsWith("<p>Ad</p>"));
});

test("an ad's page can't be the server's own page, whatever it loads", async () => {
	const { db, creative } = await setUp();
	const { bucket } = storage();
	const { values, left } = await upload(db, bucket, packed({ "index.html": PAGE, "js/ad.js": SCRIPT, "pic.svg": "<svg/>" }), NOW);
	assert.deepEqual([values.size, left], ["300x250", []]);
	const code = values.code as string;
	const [bundle] = code.split("/");
	const get = (path: string) => serveHtml(db, bucket, path, "https://ads.example", FRAME);

	const page = await get(code);
	const policy = page.headers.get("Content-Security-Policy") ?? "";
	assert.match(policy, /default-src 'none'/);
	assert.match(policy, /sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation$/);
	assert.doesNotMatch(policy, /allow-same-origin|allow-top-navigation(?!-by-user-activation)|\*/);
	assert.match(policy, new RegExp(`script-src 'unsafe-inline' 'unsafe-eval' https: blob: https://ads\\.example/v1/html/${bundle}/;`));
	assert.match(await page.text(), /clickTag/);

	const script = await get(`${bundle}/js/ad.js`);
	assert.deepEqual([script.status, script.headers.get("Content-Type")], [200, "text/javascript; charset=utf-8"]);
	assert.match((await get(`${bundle}/pic.svg`)).headers.get("Content-Security-Policy") ?? "", /sandbox$/);
	for (const path of [`${bundle}/none.js`, `${bundle}/${"0".repeat(32)}`, "../requests/a.png", `${bundle}/%2e%2e/${bundle}/js/ad.js`, "%", ""]) {
		assert.equal((await get(path)).status, 404, path);
	}

	// Its scripts open the link, so it isn't made one.
	assert.equal((await codeOf(db, code))?.opens, 1);
	await add(db, "creatives", { format: "html", alt: "Hosting", ...values }, creative);
	const [one] = (await everything(db)).creatives;
	assert.deepEqual(served(one as Ad), { sponsored: "Northwind", url: "https://northwind.example/", code, size: "300x250", alt: "Hosting", img: "" });
});

test("an HTML ad shows where its placement takes one and has room", async () => {
	const { db, placement, creative, shows, state } = await setUp();
	await add(db, "creatives", await coded(db, creative, { format: "html", alt: "Hosting", html: "<p>Hi</p>" }, NOW), creative);
	assert.notEqual((await state()).state, "Live", "the placement takes no HTML ads yet");
	await add(db, "placements", { formats: ["html"], sizes: [] }, placement);
	assert.equal((await state()).state, "Live");
	const shown = (await shows())?.fields as unknown as Record<string, string>;
	assert.deepEqual([shown.size, /^0\/[a-f0-9]{32}$/.test(shown.code)], ["", true]);

	await add(db, "creatives", { size: "300x250" }, creative);
	const ask = async (sizes: string[]) =>
		(await decide(db, { v: 1, site: "shop", placements: [{ id: "top", sizes }] }, "https://shop.example", NOW))?.placements[0] as { format?: string };
	await add(db, "placements", { sizes: ["300x250"] }, placement);
	assert.deepEqual([(await ask([])).format, (await ask(["300x250"])).format], [undefined, "html"]);
});

test("pasted HTML is kept beside its creative, and a name for code is never taken", async () => {
	const { db, creative } = await setUp();
	const first = await coded(db, creative, { html: `${PAGE}\r\n`, code: `0/${"f".repeat(32)}` }, NOW);
	assert.equal(first.size, "300x250");
	assert.equal(first.html, undefined);
	assert.notEqual(first.code, `0/${"f".repeat(32)}`);
	await add(db, "creatives", { format: "html", alt: "Hosting", ...first }, creative);
	assert.equal((await coded(db, creative, { html: PAGE }, NOW)).code, undefined, "the same code is no change");
	assert.equal((await coded(db, creative, { code: `0/${"f".repeat(32)}` }, NOW)).code, undefined);
	assert.equal((await coded(db, creative, { html: "" }, NOW)).code, "");
	assert.equal((await coded(db, creative, { html: PAGE.replace("Ad", "New"), size: "728x90" }, NOW)).size, "728x90", "a chosen size stays");
	await assert.rejects(coded(db, creative, { html: "x".repeat(500_001) }, NOW), /over 500,000/);
	assert.match(codeNotes('<img src="https://pixel.example/a.gif"><a href="https://own.example/">')[0], /pixel\.example, so/);
	assert.deepEqual(codeNotes('<a href="https://own.example/">'), []);
	const words = JSON.stringify(
		screen(
			{ view: "creatives", id: creative },
			await everything(db),
			{ images: [], changes: [], days: [], code: (await codeOf(db, first.code as string)) ?? undefined },
			"https://ads.example",
			NOW,
		),
	);
	assert.match(words, /flight-html\?creative=/);
	assert.match(words, /ad\.size/);
});

test("code nothing uses is deleted after two days, with its files", async () => {
	const { db, creative } = await setUp();
	const { bucket, files } = storage();
	const old = await upload(db, bucket, packed({ "index.html": PAGE, "ad.js": SCRIPT }), NOW);
	await add(db, "creatives", { format: "html", ...old.values }, creative);
	const other = await upload(db, bucket, packed({ "index.html": PAGE, "ad.js": `${SCRIPT}//`, "b.js": "x" }), NOW);
	await tidyCode(db, bucket, NOW + 86400);
	assert.equal(files.size, 3);
	await tidyCode(db, bucket, NOW + 3 * 86400);
	assert.equal(await codeOf(db, other.values.code as string), null);
	assert.ok(await codeOf(db, old.values.code as string));
	assert.deepEqual([...files.keys()], [`ads/${(old.values.code as string).split("/")[0]}/ad.js`]);
});

test("a backup brings an HTML ad and its files", async () => {
	const { db, creative } = await setUp();
	const shelf = storage();
	const { values } = await upload(db, shelf.bucket, packed({ "index.html": PAGE, "js/ad.js": SCRIPT }), NOW);
	await add(db, "creatives", { format: "html", ...values }, creative);
	const file = await read(await backup(db, shelf.library, shelf.bucket, "0.27.0", NOW));
	const [next, empty] = [d1(new DatabaseSync(":memory:")), storage()];
	await restore(next, empty.library, empty.bucket, file, NOW);
	assert.equal((await codeOf(next, values.code as string))?.html, PAGE);
	assert.deepEqual([...empty.files.keys()], [...shelf.files.keys()]);
});

test("only who can change an ad uploads its files", async () => {
	const { db, site, creative } = await setUp();
	const { bucket } = storage();
	Object.assign(env, { FLIGHT_DB: db, MEDIA: bucket });
	await add(db, "creatives", { format: "html", alt: "Hosting" }, creative);
	const send = (role: number, body?: Uint8Array, headers: Record<string, string> = { "X-EmDash-Request": "1", Origin: "https://ads.example" }) => {
		const url = new URL(`https://ads.example/_emdash/admin/flight-html?creative=${creative}`);
		const request = new Request(
			url,
			body ? { method: "POST", body: body as Uint8Array<ArrayBuffer>, headers: { ...headers, "Content-Length": String(body.length) } } : {},
		);
		const user = { id: "one", role, email: ACTOR.name, data: { adminLayout: {} } };
		return (onRequest as unknown as (context: object, next: () => Promise<Response>) => Promise<Response>)(
			{ request, url, locals: { emdash: { db: {} }, user } },
			async () => new Response("EmDash"),
		);
	};
	const body = packed({ "index.html": PAGE, "a.js": SCRIPT });
	assert.equal((await send(ADMINISTRATOR, body, {})).status, 403, "another website can't send one");
	assert.equal((await send(ADMINISTRATOR - 1, body)).status, 403);
	const job = (name: string, sites: string) =>
		db.prepare("INSERT INTO staff (person, job, sites) VALUES ('one', ?1, ?2) ON CONFLICT DO UPDATE SET job = ?1, sites = ?2").bind(name, sites).run();
	await job("read", String(site));
	assert.ok((await send(ADMINISTRATOR - 1, body)).status >= 403);
	const other = await add(db, "sites", { name: "Other", key: "other", domains: "other.example", time_zone: "UTC" });
	await job("manage", String(other));
	assert.ok((await send(ADMINISTRATOR - 1, body)).status >= 403);
	assert.equal((await everything(db)).creatives[0].code, "");

	assert.equal((await send(ADMINISTRATOR, body)).status, 200);
	assert.match((await everything(db)).creatives[0].code ?? "", /^[a-f0-9]{32}\//);
	const page = await (await send(ADMINISTRATOR)).text();
	assert.match(
		page,
		/<iframe title="Hosting" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"/,
	);
	assert.match(await (await send(ADMINISTRATOR, bytes("no"))).text(), /isn’t a zip/);
});

test("a file nobody knows is deleted once it is old, and never while it can still be on its way", async () => {
	const { db } = await setUp();
	const { bucket, files } = storage();
	await bucket.put(`ads/${"a".repeat(32)}/ad.js`, bytes("x"));
	await tidyCode(db, bucket, NOW + 3600);
	assert.equal(files.size, 1);
	await tidyCode(db, bucket, NOW + 3 * 86400);
	assert.equal(files.size, 0);
});
