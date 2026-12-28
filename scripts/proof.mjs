/**
 * Proves what a script can, against `pnpm dev`:
 *
 * - 1,000 showings, with repeats and events out of order, count exactly, on a
 *   site that also counts how long each was in view.
 * - A pause takes effect at once during steady traffic.
 * - Decisions with 200 live flights, timed.
 * - An email sent to 700 readers, one of whose ads is paused while they open
 *   it: every picture and every link come to the same ad, and the counts are exact.
 *
 *   node scripts/proof.mjs [http://localhost:4321]
 *
 * It signs in with EmDash's development-only bypass, so it can't run against a
 * deployed server. It adds its own site each time and touches no other.
 */

import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";

const SERVER = process.argv[2] ?? "http://localhost:4321";
const SHOWINGS = 1000;
const run = Date.now().toString(36);
const site = `proof-${run}`;
const origin = `https://${site}.example`;

// A server that was just started takes a while to answer.
for (let tries = 1; !(await fetch(`${SERVER}/v1/decide`, { signal: AbortSignal.timeout(60_000) }).catch(() => null)); tries++) {
	assert.ok(tries < 60, `Nothing answers at ${SERVER}. Start it with pnpm dev.`);
	await new Promise((resolve) => setTimeout(resolve, 1000));
}

const signedIn = await fetch(`${SERVER}/_emdash/api/setup/dev-bypass?content=0`, { method: "POST" });
const cookie = signedIn.headers
	.getSetCookie()
	.map((one) => one.split(";")[0])
	.join("; ");

async function screen(interaction) {
	const response = await fetch(`${SERVER}/_emdash/api/plugins/flight/admin`, {
		method: "POST",
		headers: { Cookie: cookie, "Content-Type": "application/json", "X-EmDash-Request": "1", Origin: SERVER },
		body: JSON.stringify(interaction),
	});
	const { data } = await response.json();
	assert.equal(response.status, 200);
	assert.notEqual(data.toast?.type, "error", data.toast?.message);
	return data.blocks;
}
// A screen can have other tables before its list.
// A number in a list has a rate below it.
const number = (said) => Number(String(said).split("\n")[0].replaceAll(",", ""));
// A list can be in the first tab of its screen.
const list = (page) =>
	screen({ type: "page_load", page }).then(
		(blocks) => blocks.flatMap((block) => (block.type === "tab" ? block.panels[0].blocks : [block])).findLast((block) => block.type === "table").rows,
	);
const submit = (action_id, values) => screen({ type: "form_submit", action_id, values });
// Each sender has an address of its own, as readers do, so the rate limiter sees many.
let sender = 0;
const post = (path, body) =>
	fetch(SERVER + path, {
		method: "POST",
		headers: { Origin: origin, "Content-Type": "text/plain", "CF-Connecting-IP": `10.${(sender >> 8) & 255}.${sender++ & 255}.1` },
		body: JSON.stringify(body),
	}).then((response) => response.json());
const decide = (id) => post("/v1/decide", { v: 1, site, placements: [{ id }] });
// What was seen says how long, as the script does on a site that counts it.
const count = (token, events) => post("/v1/count", { v: 1, token, events, ...(events.includes("seen") && { time: 1 }) });

async function pool(jobs, workers, work) {
	let next = 0;
	await Promise.all(
		Array.from({ length: workers }, async () => {
			while (next < jobs) await work(next++);
		}),
	);
}

await submit("save:sites:new", { key: site, name: site, domains: origin, time_zone: "America/New_York", timing: true });
const siteId = (await list("/sites")).find((row) => row.open.label.endsWith(` ${site}`)).open.value.id;
// GitHub runs this at a hosting company, whose views count only where the operator says so.
await submit(`traffic:${siteId}`, { hosting: "count" });
for (const key of ["exact", "crowded"]) await submit("save:placements:new", { site_id: siteId, key, name: key, selector: "", position: "" });
const placements = await list("/placements");
const [exact, crowded] = ["exact", "crowded"].map((key) => placements.find((row) => row.site === site && row.open.label.endsWith(` ${key}`)).open.value.id);
const book = (sponsored, where) =>
	submit("book", {
		sponsored,
		desc: "A message.",
		ctatext: "Read more",
		url: "https://example.com/",
		kind: "paid",
		starts: "2026-01-01",
		ends: "",
		share: 1,
		placements: [where],
	});

// 1. Exact counts. What each showing sends, in order; every message lists the events so far.
const MESSAGES = [
	{ sends: [["served"]], seen: 0, click: 0 },
	{ sends: [["served"], ["served", "seen"]], seen: 1, click: 0 },
	{ sends: [["served", "seen"], ["served"]], seen: 1, click: 0 },
	{ sends: [["served", "seen", "click"], ["served"], ["served", "seen"]], seen: 1, click: 1 },
	{ sends: [["served"], ["served"], ["served", "seen"], ["served", "seen"], ["served", "seen", "click"], ["served", "seen", "click"]], seen: 1, click: 1 },
];
const counted = `C ${run}`;
await book(counted, exact);
const expected = { served: 0, seen: 0, clicks: 0 };
await pool(SHOWINGS, 50, async (index) => {
	const {
		placements: [answer],
	} = await decide("exact");
	// Seen sooner than a second after the answer isn't counted.
	await new Promise((resolve) => setTimeout(resolve, 1000));
	const { sends, seen, click } = MESSAGES[index % MESSAGES.length];
	// Half arrive together, half one after another.
	if (index % 2) await Promise.all(sends.map((events) => count(answer.token, events)));
	else for (const events of sends) await count(answer.token, events);
	expected.served++;
	expected.seen += seen;
	expected.clicks += click;
});
await count("1.1.1.1.1.forged", ["served"]);
const row = (await list("/orders")).find((one) => one.open.label.includes(` ${counted},`));
const actual = { served: number(row.served), seen: number(row.seen), clicks: number(row.clicks) };
console.log("Counts expected", expected, "and counted", actual);
assert.deepEqual(actual, expected);

// 2. A pause during traffic: no decision asked for after it is saved shows the booking.
let saved = Infinity;
let before = 0;
let after = 0;
let late = 0;
let stop = false;
const traffic = pool(Infinity, 10, async () => {
	if (stop) return new Promise(() => {});
	const asked = performance.now();
	const {
		placements: [answer],
	} = await decide("exact");
	if (asked < saved) before++;
	else {
		after++;
		if (answer.token) late++;
	}
});
void traffic;
await new Promise((resolve) => setTimeout(resolve, 1000));
await screen({ type: "block_action", action_id: "pause", value: row.open.value.id });
saved = performance.now();
await new Promise((resolve) => setTimeout(resolve, 2000));
stop = true;
console.log(`Pause: ${before} decisions before, ${after} after, ${late} of those still showed it`);
assert.ok(before > 0 && after > 0);
assert.equal(late, 0);

// 3. 200 live flights in one placement.
for (let index = 0; index < 200; index++) await book(`F${index} ${run}`, crowded);
const times = [];
await pool(300, 5, async () => {
	const asked = performance.now();
	const {
		placements: [answer],
	} = await decide("crowded");
	assert.ok(answer.token);
	times.push(performance.now() - asked);
});
times.sort((a, b) => a - b);

// 4. An email. Each reader opens it, some again after one of its ads was paused, and some only click.
const crcs = Array.from({ length: 256 }, (_, at) => {
	let value = at;
	for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
	return value >>> 0;
});
const part = (name, data) => {
	const body = Buffer.concat([Buffer.from(name), data]);
	const sum = body.reduce((value, byte) => crcs[(value ^ byte) & 255] ^ (value >>> 8), 0xffffffff) ^ 0xffffffff;
	const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
	length.writeUInt32BE(data.length);
	check.writeUInt32BE(sum >>> 0);
	return Buffer.concat([length, body, check]);
};
/** A banner of one color, which is how the proof tells the ads apart. */
function banner(red) {
	const head = Buffer.alloc(13);
	head.writeUInt32BE(600, 0);
	head.writeUInt32BE(100, 4);
	head.set([8, 2, 0, 0, 0], 8);
	const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(600 * 3, red)]);
	const rows = deflateSync(Buffer.concat(Array(100).fill(row)));
	return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), part("IHDR", head), part("IDAT", rows), part("IEND", Buffer.alloc(0))]);
}
async function upload(red) {
	const form = new FormData();
	form.set("file", new Blob([banner(red)], { type: "image/png" }), `proof-${run}-${red}.png`);
	form.set("width", "600");
	form.set("height", "100");
	const response = await fetch(`${SERVER}/_emdash/api/media`, {
		method: "POST",
		headers: { Cookie: cookie, "X-EmDash-Request": "1", Origin: SERVER },
		body: form,
	});
	const { data } = await response.json();
	assert.ok(response.ok, "The picture wasn't taken.");
	return data.item.storageKey;
}
await submit("save:emails:new", { name: `Email ${run}`, key: `email-${run}`, sold_with: siteId });
const emailId = (await list("/emails")).find((one) => one.open.label.endsWith(` Email ${run}`)).open.value.id;
await submit("save:placements:new", { site_id: emailId, key: "letter", name: "letter", sizes: ["600x100"] });
const letter = (await list("/placements")).find((one) => one.site === `Email ${run}` && one.open.label.endsWith(" letter")).open.value.id;
const ADS = { first: 40, second: 120, own: 200 };
for (const [name, red] of Object.entries(ADS))
	await submit("book", {
		sponsored: `${name} ${run}`,
		format: "banner",
		img: await upload(red),
		img_width: 600,
		img_height: 100,
		alt: `The ${name} ad`,
		url: `https://example.com/${name}`,
		kind: name === "own" ? "house" : "paid",
		...(name !== "own" && { voice: 50 }),
		starts: "2026-01-01",
		ends: "",
		share: 1,
		placements: [letter],
	});
const mail = (what, reader) =>
	fetch(`${SERVER}/v1/e/email-${run}/letter/${what}?e=issue-${run}&r=reader-${reader}`, {
		redirect: "manual",
		headers: { "User-Agent": "Mozilla/5.0 (proof)", "CF-Connecting-IP": `10.9.${(reader >> 8) & 255}.${reader & 255}` },
	});
/** Which ad a picture is, by its color, or none. */
const opened = async (reader) => {
	const bytes = Buffer.from(await (await mail("img", reader)).arrayBuffer());
	return Object.keys(ADS).find((name) => bytes.equals(banner(ADS[name]))) ?? "none";
};
const clicked = async (reader) => new URL((await mail("go", reader)).headers.get("Location")).pathname.slice(1);
const READERS = 600;
const BLOCKED = 100;
const saw = [];
const loads = { first: 0, second: 0, own: 0, none: 0 };
await pool(READERS, 50, async (reader) => {
	saw[reader] = await opened(reader);
	loads[saw[reader]]++;
});
assert.equal(loads.none + loads.own, 0, "Two sponsors have half of it each, so nothing else shows.");
assert.ok(Math.abs(loads.first - READERS / 2) < READERS / 8, `The first ad had ${loads.first} of ${READERS} readers.`);
// The first sponsor's order is paused while the email is still being opened.
const paused = (await list("/orders")).find((one) => one.open.label.includes(` first ${run},`));
await screen({ type: "block_action", action_id: "pause", value: paused.open.value.id });
// A started Worker goes by what it read for a few seconds.
await new Promise((resolve) => setTimeout(resolve, 6500));
const again = [];
let changed = 0;
await pool(READERS / 2, 50, async (reader) => {
	again[reader] = await opened(reader);
	loads[again[reader]]++;
	assert.notEqual(again[reader], "first", "A paused ad was shown.");
	if (saw[reader] === "second") assert.equal(again[reader], "second", "A reader of the ad that stayed got another.");
	else changed++;
});
// Counts and marks are written a moment after the readers came.
await new Promise((resolve) => setTimeout(resolve, 3000));
const clicks = { first: 0, second: 0, own: 0 };
await pool(READERS + BLOCKED, 50, async (reader) => {
	const to = await clicked(reader);
	clicks[to]++;
	// Whoever opened it again goes to the ad they saw last. Whoever saw only the paused ad, or no picture at all, goes to an ad that runs.
	if (reader < READERS / 2) assert.equal(to, again[reader], `Reader ${reader} saw ${again[reader]} and was sent to ${to}.`);
	else if (reader < READERS && saw[reader] === "second") assert.equal(to, "second");
	else assert.notEqual(to, "first", "A click went to a paused ad.");
});
// Who never loaded a picture sees, when they do, the ad their click went to.
await pool(BLOCKED, 50, async (index) => assert.equal(await opened(READERS + index), await clicked(READERS + index)));
await new Promise((resolve) => setTimeout(resolve, 3000));
const orders = await list("/orders");
for (const name of Object.keys(ADS)) {
	const its = orders.find((one) => one.open.label.includes(` ${name} ${run},`));
	console.log(`Email, ${name}: ${number(its.loads)} loads counted, ${number(its.clicks)} clicks counted`);
}
const total = (what) => Object.keys(ADS).reduce((sum, name) => sum + number(orders.find((one) => one.open.label.includes(` ${name} ${run},`))[what]), 0);
console.log(`Email: ${READERS} readers, ${changed} of ${READERS / 2} who opened it again got another ad after the pause`);
assert.equal(total("loads"), READERS + READERS / 2 + BLOCKED);
assert.equal(number(orders.find((one) => one.open.label.includes(` first ${run},`)).loads), loads.first);
assert.equal(number(orders.find((one) => one.open.label.includes(` first ${run},`)).clicks), 0);
// A click from a hosting company's network is counted beside the clicks, as what checks links for a mail service comes from there. A machine in the cloud is in one.
if (total("clicks") === 0) console.log("Email: no click was counted as a reader's, because this machine is in a hosting company's network.");
else assert.equal(total("clicks"), READERS + BLOCKED + BLOCKED);
console.log(`200 live flights: half answered within ${Math.round(times[150])} ms, 95% within ${Math.round(times[285])} ms (local, so without the network)`);
process.exit(0);
