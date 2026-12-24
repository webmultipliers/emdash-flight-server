/**
 * Measures how many readers a server keeps up with, against `pnpm dev`:
 *
 *   node scripts/load.mjs [http://localhost:4321]
 *
 * Each reader is what a page with one text ad does: it asks for the ad, and
 * says later that it was seen. More of them come each second, step by step.
 * It says how long they wait, and checks that every one was counted.
 *
 * It signs in with EmDash's development-only bypass, so it can't run against a
 * deployed server. It adds its own site each time and touches no other.
 */

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const SERVER = process.argv[2] ?? "http://localhost:4321";
const STEPS = [25, 50, 100, 200, 400];
const SECONDS = 5;
const FLIGHTS = 5;
const run = Date.now().toString(36);
const site = `load-${run}`;
const origin = `https://${site}.example`;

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
	assert.notEqual(data.toast?.type, "error", data.toast?.message);
	return data.blocks;
}
// A number in a list has a rate below it.
const number = (said) => Number(String(said).split("\n")[0].replaceAll(",", ""));
// A list can be in the first tab of its screen.
const list = (page) =>
	screen({ type: "page_load", page }).then(
		(blocks) => blocks.flatMap((block) => (block.type === "tab" ? block.panels[0].blocks : [block])).findLast((block) => block.type === "table").rows,
	);
const submit = (action_id, values) => screen({ type: "form_submit", action_id, values });

// Each reader has an address of its own, so the limits see many.
let readers = 0;
async function post(path, body, reader) {
	const response = await fetch(SERVER + path, {
		method: "POST",
		headers: { Origin: origin, "Content-Type": "text/plain", "CF-Connecting-IP": `10.${(reader >> 8) & 255}.${reader & 255}.1` },
		body: JSON.stringify(body),
	});
	return response.json();
}

await submit("save:sites:new", { key: site, name: site, domains: origin, time_zone: "UTC", ceiling: 1_000_000 });
const siteId = (await list("/sites")).find((row) => row.open.label.endsWith(` ${site}`)).open.value.id;
await submit("save:placements:new", { site_id: siteId, key: "top", name: "top", selector: "", position: "" });
const placement = (await list("/placements")).find((row) => row.site === site && row.open.label.endsWith(" top")).open.value.id;
for (let index = 0; index < FLIGHTS; index++) {
	await submit("book", {
		sponsored: `L${index} ${run}`,
		desc: "A message.",
		ctatext: "Read more",
		url: "https://example.com/",
		kind: "paid",
		starts: "2026-01-01",
		ends: "",
		share: 1,
		placements: [placement],
	});
}

const part = (times, share) => Math.round(times.toSorted((a, b) => a - b)[Math.floor(times.length * share)] ?? 0);
let expected = 0;
console.log("Readers a second | Half got an ad within | 95% within | Half were counted within | 95% within | Without an ad");
for (const rate of STEPS) {
	const asked = [];
	const counted = [];
	let without = 0;
	const reader = async (number) => {
		const start = performance.now();
		const answer = await post("/v1/decide", { v: 1, site, placements: [{ id: "top" }] }, number).catch(() => null);
		asked.push(performance.now() - start);
		const token = answer?.placements?.[0].token;
		if (!token) return void without++;
		// Seen sooner than a second after the answer isn't counted.
		await wait(1000);
		const sent = performance.now();
		await post("/v1/count", { v: 1, token, events: ["served", "seen"] }, number);
		counted.push(performance.now() - sent);
		expected++;
	};
	const all = [];
	const begun = performance.now();
	for (let index = 0; index < rate * SECONDS; index++) {
		const due = begun + (index * 1000) / rate - performance.now();
		if (due > 1) await wait(due);
		all.push(reader(readers++));
	}
	await Promise.all(all);
	const row = [rate, `${part(asked, 0.5)} ms`, `${part(asked, 0.95)} ms`, `${part(counted, 0.5)} ms`, `${part(counted, 0.95)} ms`, without];
	console.log(row.join(" | "));
	if (part(asked, 0.95) > 3000) break;
}
const rows = (await list("/orders")).filter((one) => one.open.label.includes(` ${run},`));
const actual = rows.reduce((so, one) => so + number(one.seen), 0);
console.log(`Counted ${actual} of ${expected}`);
assert.equal(actual, expected);
process.exit(0);
