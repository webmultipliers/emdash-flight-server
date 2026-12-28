/** One package that is on the website and in its emails: what it takes, what it costs, how it is asked for, and what a booking of it makes. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

import { smaller } from "../scripts/smaller.mjs";
import { backup, restore } from "../src/flight/backup.ts";
import { ASKED_KEY, readEmailAd, readSizes, tidyPictures } from "../src/flight/pictures.ts";
import { quote } from "../src/flight/pricing.ts";
import { proposalPage, proposalsFrom, propose } from "../src/flight/proposals.ts";
import { sayPlaces } from "../src/flight/reach.ts";
import { bookRequest, cutsOf, deleteRequest, emailKindsOf, kindsOf, packageProblems } from "../src/flight/requests.ts";
import { ready } from "../src/flight/schema.ts";
import { screen } from "../src/flight/screens.ts";
import { sponsorPage } from "../src/flight/sponsor.ts";
import { forget, type Package, type Values } from "../src/flight/store.ts";
import { fill, keepTemplate, templatesOf } from "../src/flight/templates.ts";
import { ACTOR, add, d1, emailOf, everything, NOW, setUp, storage } from "./helpers.ts";
import "./platform.ts";
import { DatabaseSync } from "node:sqlite";

const { mediaKit } = await import("../src/flight/kit.ts");
const SERVER = "https://ads.example";
const SKY = [600, 100] as const;

function png(width: number, height: number, mark = 7): Uint8Array<ArrayBuffer> {
	const data = new Uint8Array(124).fill(mark);
	data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(data.buffer).setUint32(16, width);
	new DataView(data.buffer).setUint32(20, height);
	return data;
}

/** A website with a page for sponsors and an email, and a package that is in both. */
async function both(more: Values = {}) {
	const world = await setUp();
	const { db, site, placement } = world;
	await add(db, "sites", { selling: true, pages: "/blog/* Blog" }, site);
	await add(db, "placements", { formats: ["text", "banner"], sizes: ["300x250"] }, placement);
	const email = await emailOf(db, site);
	const inside = await add(db, "placements", { site_id: String(email), name: "First story", key: "top", sizes: ["600x100"] });
	const values = { name: "Everywhere", placements: [String(placement), String(inside)], days: 7, pictures: true, amount: "300", currency: "USD" };
	const pack = await add(db, "packages", { ...values, ...more });
	const kept = storage();
	const answers: Record<string, string> = {
		...{ package: String(pack), starts: "2027-02-02", sponsored: "Contoso", website: "https://contoso.example/", email: "ada@contoso.example" },
		...{ format: "text", title: "", desc: "Fast hosting.", ctatext: "See it", url: "https://contoso.example/start", alt: "", mail_alt: "A pan" },
	};
	const open = (path: string, init: RequestInit = {}) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return sponsorPage(new Request(SERVER + path, init), ...([db, key, link, async () => "one", async () => false, NOW, kept.bucket] as const));
	};
	const send = (values: Values = {}, files: Record<string, Uint8Array<ArrayBuffer>[]> = { mail_picture: [png(...SKY)] }) => {
		const body = new FormData();
		for (const [name, value] of Object.entries({ ...answers, ...values })) body.set(name, String(value));
		for (const [name, some] of Object.entries(files)) for (const file of some) body.append(name, new Blob([file]), "a.png");
		return open("/shop/sponsor", { method: "POST", headers: { Origin: SERVER }, body });
	};
	/** The page asks once more where the price isn't the one that was read. */
	const link = async (values: Values = {}, files?: Parameters<typeof send>[1]) => {
		const first = await send(values, files);
		const said = await first.text();
		const answer = first.status === 409 ? await send({ ...values, quoted: said.match(/name="quoted" value="([^"]*)"/)?.[1] ?? "" }, files) : first;
		assert.equal(answer.status, 303, said);
		return answer.headers.get("Location") as string;
	};
	const found = async (): Promise<Package> => (await everything(db)).packages.find((one) => one.id === pack) as Package;
	return { ...world, ...kept, sqlite: world.sqlite, shelved: kept.sqlite, email, inside, values, pack, open, send, link, found };
}
const wrong = async (answer: Response): Promise<string> => {
	assert.equal(answer.status, 422);
	return (await answer.text()).match(/<p class="problem" id="[a-z_]+-problem">(.*?)<\/p>/g)?.join(" ") ?? "";
};

test("a package in both takes an ad for each, and says what is wrong with either", async () => {
	const { db, placement, inside, found, pack, values } = await both();
	const { placements } = await everything(db);
	const one = await found();
	assert.deepEqual([kindsOf(one, placements).formats, kindsOf(one, placements).sizes], [["text", "banner"], ["300x250"]]);
	assert.deepEqual([emailKindsOf(one, placements)?.formats, emailKindsOf(one, placements)?.sizes], [["banner"], ["600x100"]]);
	assert.deepEqual(cutsOf(one, placements).mail, [["600x100", "First story"]]);
	const problems = async (more: Partial<Package> = {}) => {
		const all = await everything(db);
		return packageProblems({ ...one, ...more }, all.placements, "2027-01-05", all.sites).join(" ");
	};
	assert.equal(await problems(), "");
	assert.match(await problems({ pictures: 0 }), /An ad in an email is a picture\. Turn on “Let sponsors send a picture”, or leave its emails out/);
	// In one of them it is one ad, as before.
	assert.equal(emailKindsOf({ ...one, placements: String(placement) }, placements), null);
	assert.equal(emailKindsOf({ ...one, placements: String(inside) }, placements), null);
	assert.deepEqual(kindsOf({ ...one, placements: String(inside) }, placements).formats, ["banner"]);
	assert.equal(sayPlaces(placements), "Top, First story (in emails)");
	assert.equal(sayPlaces(placements.filter((each) => each.id === inside)), "First story", "alone nobody mixes it up");
	await add(db, "packages", { ...values, placements: [String(inside)], pictures: true }, pack);
	assert.equal(await problems(await found()), "");
});

test("its part in emails can have a price, which has to fit in the whole", async () => {
	const { db, pack, values, inside, found } = await both({ email_price: "100" });
	assert.equal((await found()).email_price, 10_000);
	const save = (more: Values) => add(db, "packages", { ...values, email_price: "100", ...more }, pack);
	await assert.rejects(save({ amount: "" }), /Write the price of all of it too/);
	await assert.rejects(save({ email_price: "301" }), /parts cost more than all of it/);
	await assert.rejects(save({ post: "post", post_price: "" }), /what its post or episode costs too/);
	await assert.rejects(save({ post: "post", post_price: "250" }), /parts cost more/);
	await assert.rejects(save({ email_price: "a lot" }), /emails/);
	const priced = async (more: Partial<Package> = {}) => quote({ ...(await found()), ...more }, ["2027-02-02"], "2027-01-05");
	const whole = await priced();
	assert.deepEqual(whole?.shares, { ads: 30_000, post: 0, mail: 10_000 });
	const less = await priced({ bundle: 10 });
	assert.ok(less && whole);
	assert.deepEqual([less.total, less.shares], [27_000, { ads: 27_000, post: 0, mail: 9_000 }], "a rule changes each part alike");
	assert.deepEqual(
		less.parts?.map(([name, amount]) => [name, amount]),
		[
			["Ad space on the website", 20_000],
			["Ad space in emails", 10_000],
		],
	);
	await save({ post: "post", post_price: "50" });
	assert.deepEqual((await priced())?.shares, { ads: 25_000, post: 5000, mail: 10_000 });
	await save({ placements: [String(inside)], post: "", post_price: "" });
	assert.equal((await found()).email_price, null, "what is only in emails has no parts");
});

test("the entire network is on websites, and emails are chosen beside it", async () => {
	const { db, sqlite, site, placement, inside, values, pack, found } = await both();
	const blog = await add(db, "sites", { name: "Blog", domains: "blog.example", time_zone: "UTC" });
	const other = await add(db, "placements", { site_id: String(blog), name: "Side", key: "side", formats: ["text"] });
	const news = await emailOf(db, site, { name: "Daily", key: "daily" });
	await add(db, "placements", { site_id: String(news), name: "End", key: "end", sizes: ["600x100"] });
	await add(db, "packages", { ...values, network: "text", placements: [String(inside)] }, pack);
	const stored = sqlite.prepare("SELECT placements FROM packages WHERE id = ?").get(pack) as { placements: string };
	assert.deepEqual(stored.placements.split(",").map(Number).sort(), [placement, other, inside].sort(), "an email nobody chose isn't in it");
	const one = await found();
	assert.deepEqual(one.placements.split(",").map(Number).sort(), [placement, other, inside].sort());
	const { placements } = await everything(db);
	assert.deepEqual([kindsOf(one, placements).formats.includes("text"), emailKindsOf(one, placements)?.formats], [true, ["banner"]]);
	await add(db, "packages", { ...values, network: "text", placements: [] }, pack);
	assert.equal(emailKindsOf(await found(), placements), null);
	await add(db, "placements", { enabled: false }, placement);
	await add(db, "placements", { enabled: false }, other);
	await assert.rejects(
		add(db, "packages", { ...values, network: "text", placements: [String(inside)] }, pack),
		/No placement of the network takes text ads yet/,
	);
});

test("a sponsor sends an ad for the website and a picture for the emails, and is told what is wrong with that one", async () => {
	const { db, send, open, link, bucket, files } = await both({ email_price: "100" });
	const form = await (await open("/shop/sponsor")).text();
	assert.match(form, /Takes two ads, one for the website \(text ads and banners of 300 × 250\) and one for emails \(banners of 600 × 100\)/);
	assert.match(form, /<fieldset class="for-mail"><legend>Your ad in emails<\/legend>[\s\S]*Exactly 600 × 100[\s\S]*name="mail_picture"[\s\S]*name="mail_alt"/);
	assert.match(form, /data-both/);
	assert.match(form, /Top, First story \(in emails\)/);
	assert.match(await wrong(await send({}, {})), /mail_picture-problem/);
	assert.match(await wrong(await send({ mail_alt: "" })), /mail_alt-problem">Describe the picture/);
	assert.match(await wrong(await send({}, { mail_picture: [png(300, 250)] })), /mail_picture-problem.*600 × 100/);
	assert.match(await wrong(await send({}, { mail_picture: [new Uint8Array(50)] })), /mail_picture-problem/);
	// What is wrong with the ad for the website is said there.
	assert.doesNotMatch(await wrong(await send({ desc: "" })), /mail_/);
	assert.equal(files.size, 0, "nothing is kept of what didn't become a request");

	const page = await link({}, { mail_picture: [png(...SKY)], mail_original: [png(1200, 900)] });
	const [request] = (await everything(db)).requests;
	assert.deepEqual([request.format, request.img, request.email_price, request.amount], ["text", "", 10_000, 30_000]);
	const mail = readEmailAd(request.email_ad);
	assert.deepEqual([mail?.alt, mail?.cuts.length, mail?.cuts[0].img_width], ["A pan", 1, 600]);
	assert.match(mail?.original ?? "", ASKED_KEY);
	const shown = await (await open(page)).text();
	assert.match(shown, /src="[^"]*\?picture=1"/, "the first picture is the ad for the website's, which has none");
	assert.equal((await open(`${page}?picture=1`)).status, 200);
	assert.match(shown, /<dt>Websites<\/dt><dd>Shop<\/dd><dt>Emails<\/dt><dd>Weekly<\/dd>/);
	const summary = await (await open(`${page}?summary`)).text();
	assert.match(summary, /Picture for emails[\s\S]*600 × 100[\s\S]*It shows[\s\S]*A pan/);
	// It isn't tidied away while it waits, and goes with the request.
	await tidyPictures(db, bucket, NOW + 3601);
	assert.equal(files.size, 2);
	await deleteRequest(db, request.id, ACTOR, NOW);
	await tidyPictures(db, bucket, NOW + 3601);
	assert.equal(files.size, 0);
	assert.equal(readEmailAd("not JSON"), null);
});

test("booking it makes an ad for each, in the right places and at the price of each part", async () => {
	const { db, link, placement, inside, bucket, library, shelved } = await both({ email_price: "100", pages: ["/blog/*"] });
	const page = await link({ format: "banner", alt: "A pot", desc: "", ctatext: "" }, { picture: [png(300, 250, 1)], mail_picture: [png(...SKY, 2)] });
	const [request] = (await everything(db)).requests;
	assert.ok(page.includes("/sponsor/"));
	const order = await bookRequest(db, request.id, null, "", ACTOR, NOW, "", { library, bucket });
	const all = await everything(db);
	const flights = all.flights.filter((one) => one.order_id === order);
	const adOf = (id: number) => all.creatives.find((one) => one.id === flights.find((each) => each.placement_id === id)?.creative_id);
	assert.equal(flights.length, 2);
	assert.deepEqual([adOf(placement)?.img_width, adOf(placement)?.alt, adOf(placement)?.format], [300, "A pot", "banner"]);
	assert.deepEqual([adOf(inside)?.img_width, adOf(inside)?.alt, adOf(inside)?.url], [600, "A pan", "https://contoso.example/start"]);
	const flight = (id: number) => flights.find((one) => one.placement_id === id);
	assert.deepEqual([flight(placement)?.price, flight(inside)?.price], [20_000, 10_000]);
	assert.deepEqual([flight(placement)?.pages, flight(inside)?.pages], ["/blog/*", ""], "an email has no pages");
	assert.equal((shelved.prepare("SELECT COUNT(*) AS many FROM media").get() as { many: number }).many, 2);
	const booked = all.requests[0];
	assert.equal(readEmailAd(booked.email_ad)?.original, "");
	assert.doesNotMatch(readEmailAd(booked.email_ad)?.cuts[0].img ?? "", ASKED_KEY);
	assert.deepEqual(readSizes(booked.sizes), []);
});

test("without its picture for emails it can't be booked, and nothing half is made", async () => {
	const { db, link, bucket, library, files } = await both();
	await link();
	files.clear();
	const [request] = (await everything(db)).requests;
	const before = (await everything(db)).orders.length;
	await assert.rejects(bookRequest(db, request.id, null, "", ACTOR, NOW, "", { library, bucket }), /picture for its emails is gone/);
	assert.equal((await everything(db)).orders.length, before);
});

test("the admin sees both ads and the price of the emails before it is booked", async () => {
	const { db, link } = await both({ email_price: "100" });
	await link({}, { mail_picture: [png(...SKY)] });
	const said = JSON.stringify(screen({ view: "requests", id: 1 }, await everything(db), { changes: [], days: [], images: [] }, SERVER, NOW));
	assert.match(said, /Kind of ad in emails[^}]*Banner/);
	assert.match(said, /Picture for emails[^}]*600 × 100/);
	assert.match(said, /It shows[^}]*A pan/);
	assert.match(said, /\?picture=1/);
});

test("a backup has the picture for emails too, and a sponsor who is forgotten leaves no original of it", async () => {
	const { db, link, bucket, library, files, sponsor } = await both();
	await add(db, "sponsors", { contact: "ada@contoso.example" }, sponsor);
	await link({}, { mail_picture: [png(...SKY)], mail_original: [png(1200, 900)] });
	const file = new Uint8Array(await new Response(await backup(db, library, bucket, "0.108.0", NOW)).arrayBuffer());
	const [next, other] = [d1(new DatabaseSync(":memory:")), storage()];
	await ready(next);
	assert.equal((await restore(next, other.library, other.bucket, file, NOW)).missing, 0);
	assert.deepEqual([...other.files.keys()].sort(), [...files.keys()].sort());
	await forget(db, sponsor, ACTOR, NOW);
	const [request] = (await everything(db)).requests;
	assert.equal(readEmailAd(request.email_ad)?.original, "");
	await tidyPictures(db, bucket, NOW + 3601);
	assert.deepEqual([...files.keys()], [readEmailAd(request.email_ad)?.cuts[0].img]);
});

test("a template keeps which of two placements with one key is in the email", async () => {
	const { db, pack, placement, inside, values } = await both();
	const again = async () => {
		const id = await keepTemplate(db, "packages", pack, await everything(db), ACTOR, NOW);
		return fill(String(id), "packages", undefined, await templatesOf(db, id), await everything(db))?.given;
	};
	assert.deepEqual((await again())?.placements.split(","), [String(placement), String(inside)]);
	await add(db, "packages", { ...values, placements: [String(inside)] }, pack);
	assert.equal((await again())?.placements, String(inside));
	await add(db, "packages", { ...values, network: "text", placements: [String(inside)] }, pack);
	const network = await again();
	assert.deepEqual([network?.network, network?.placements], ["text", String(inside)], "the emails beside the network are kept");
});

test("a proposal says the kind of ad for each, and where it runs", async () => {
	const { db, pack } = await both({ email_price: "100" });
	await propose(db, "packages", pack, { sponsor: "Contoso", starts: "2027-02-01", ends: "2027-01-24", note: "", price: "", past: false }, ACTOR, NOW);
	const [{ key }] = await proposalsFrom(db, "packages", pack);
	const text = await (await proposalPage(new Request(`${SERVER}/proposal/${key}`), db, String(key), async () => false, NOW)).text();
	assert.match(text, /Text ads and banners of 300 × 250 on the website, and banners of 600 × 100 in emails/);
	assert.match(text, /First story \(in emails\)/);
});

const pages: { close(): void }[] = [];
afterEach(() => pages.splice(0).forEach((one) => one.close()));

test("the media kit has a heading for each kind of package, and shows an ad in an email as its picture", async () => {
	const { db, values, placement, inside } = await both();
	await add(db, "packages", { ...values, name: "Page", placements: [String(placement)] });
	await add(db, "packages", { ...values, name: "Letter", placements: [String(inside)] });
	const html = await (await mediaKit(db, "shop", NOW, SERVER)).text();
	assert.match(
		html,
		/<h3 class="part-of">On the website<\/h3>[\s\S]*Page[\s\S]*<h3 class="part-of">In emails<\/h3>[\s\S]*Letter[\s\S]*<h3 class="part-of">On the website and in emails<\/h3>[\s\S]*Everywhere/,
	);
	assert.match(html, /<h4>Everywhere<\/h4>/);

	const { window } = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ""), { url: SERVER, runScripts: "outside-only" });
	pages.push(window);
	Object.assign(window.URL, { createObjectURL: (file: File) => `blob:${file.name}`, revokeObjectURL() {} });
	window.eval(smaller(fileURLToPath(new URL("../src/flight/client/kit.js", import.meta.url))));
	const { document } = window;
	const get = <E = HTMLElement>(selector: string) => document.querySelector(selector) as E;
	const stage = get("[data-stage]");
	const choose = (name: string) => {
		const select = get<HTMLSelectElement>("[name=package]");
		select.value = [...select.options].find((one) => one.text.startsWith(name))?.value ?? "";
		select.dispatchEvent(new window.Event("input", { bubbles: true }));
	};
	const size = () => get("[data-part=empty]").textContent;
	choose("Page");
	assert.deepEqual([stage.dataset.in, get("[data-channels]").hidden, get("[data-mailed]").hidden], ["web", true, true]);
	choose("Letter");
	assert.deepEqual([stage.dataset.in, stage.dataset.format, size(), get("[data-channels]").hidden], ["email", "banner", "600 × 100", true]);
	choose("Everywhere");
	assert.deepEqual([stage.dataset.in, get("[data-channels]").hidden, get("[data-mailed]").hidden], ["web", false, false]);
	assert.equal(get("[data-part=where]").textContent, "Top");
	get("[data-channel=email]").click();
	assert.deepEqual([stage.dataset.in, stage.dataset.format, size(), get("[data-part=where]").textContent], ["email", "banner", "600 × 100", "First story"]);
	get("[data-channel=web]").click();
	assert.equal(stage.dataset.in, "web");
	// Whoever chooses a picture for emails sees it in one, and the website keeps its own.
	const input = get<HTMLInputElement>("#try-mail");
	Object.defineProperty(input, "files", { value: [new window.File([], "sky.png")] });
	input.dispatchEvent(new window.Event("change"));
	const image = get<HTMLImageElement>("[data-part=picture] img");
	assert.deepEqual([stage.dataset.in, image.getAttribute("src"), image.hidden], ["email", "blob:sky.png", false]);
	get("[data-channel=web]").click();
	assert.equal(image.hidden, true);
});

test("where only emails are sold, nothing says that a word stands over the ad", async () => {
	const { db, inside, values, pack, open } = await both();
	const said = async () => (await (await mediaKit(db, "shop", NOW, SERVER)).text()) + (await (await open("/shop/sponsor")).text());
	assert.match(await said(), /under the word/);
	await add(db, "packages", { ...values, placements: [String(inside)] }, pack);
	const now = await said();
	assert.doesNotMatch(now, /under the word/);
	assert.match(now, /It loads each time a reader opens an email it is in/);
});

test("with one kind of package the media kit has no headings for them", async () => {
	const { db } = await both();
	const html = await (await mediaKit(db, "shop", NOW, SERVER)).text();
	assert.doesNotMatch(html, /class="part-of"/);
	assert.match(html, /<h3>Everywhere<\/h3>/);
});
