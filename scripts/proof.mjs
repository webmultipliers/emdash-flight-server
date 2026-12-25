/**
 * Proves what a script can, against `pnpm dev`:
 *
 * - 1,000 showings, with repeats and events out of order, count exactly, on a
 *   site that also counts how long each was in view.
 * - A pause takes effect at once during steady traffic.
 * - Decisions with 200 live flights, timed.
 *
 *   node scripts/proof.mjs [http://localhost:4321]
 *
 * It signs in with EmDash's development-only bypass, so it can't run against a
 * deployed server. It adds its own site each time and touches no other.
 */

import assert from "node:assert/strict";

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
console.log(`200 live flights: half answered within ${Math.round(times[150])} ms, 95% within ${Math.round(times[285])} ms (local, so without the network)`);
process.exit(0);
