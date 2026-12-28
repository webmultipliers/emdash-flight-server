/**
 * Measures how many readers a server keeps up with.
 *
 * Against `pnpm dev`, it makes a site of its own each time and touches no other:
 *
 *   pnpm load [http://localhost:4321] [--placements=1] [--flights=5] [--rates=25,50,100,200,400] [--seconds=5]
 *
 * Against a server at Cloudflare, or a site that is there already, it makes and changes no record. It asks for the
 * ads of a site you made for this, because all of it is counted, and billed as any reader's:
 *
 *   FLIGHT_KEY=flight_… pnpm load https://ads.example.com --site=load-test --place=top --origin=https://load.example [--rates=5,10,25,50]
 *
 * `--place` takes several with commas between them. `--origin` is one of the site's domains, which needn't exist. The
 * key is one for the API that can only read, and only that site. With it, this checks that every ad was counted.
 * docs/scaling.md says what to measure there.
 *
 * Each reader is what a page does: it asks for its ads in one question, and says of each a moment later that it was
 * seen. More of them come each second, step by step.
 *
 * To make its site it signs in with EmDash's development-only bypass, which a deployed server doesn't have.
 */

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";

/** What everyone on one network may ask in a minute (FLIGHT_CROWD in cloudflare.config.ts), with some room left. A deployed server sees all of these readers on one. */
const MOST_FROM_HERE = 2700;

/** The most orders on one page of their list, which says what was counted. */
const MOST_FLIGHTS = 25;

const { values: given, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		site: { type: "string" },
		place: { type: "string" },
		origin: { type: "string" },
		placements: { type: "string", default: "1" },
		flights: { type: "string", default: "5" },
		rates: { type: "string" },
		seconds: { type: "string", default: "5" },
	},
});
const SERVER = new URL(positionals[0] ?? "http://localhost:4321").origin;
const isHere = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(SERVER).hostname);
const whole = (text, what) => {
	assert.match(text, /^[1-9]\d{0,3}$/, `--${what} takes whole numbers`);
	return Number(text);
};
if (!isHere && !given.site) {
	console.error(
		"Say which site to ask for ads: --site=load-test --place=top --origin=https://load.example. Everything is counted there, so make one for this.",
	);
	process.exit(1);
}
if (given.site && !(given.place && given.origin)) {
	console.error("With --site, say its placements and one of its domains too: --place=top --origin=https://load.example");
	process.exit(1);
}
const STEPS = (given.rates ?? (isHere ? "25,50,100,200,400" : "5,10,25,50")).split(",").map((one) => whole(one, "rates"));
const SECONDS = whole(given.seconds, "seconds");
const run = Date.now().toString(36);

/** Make a site with some flights in each of its placements, and say how to ask for its ads and how many were seen. */
async function making() {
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

	await submit("save:sites:new", { key: site, name: site, domains: origin, time_zone: "UTC", ceiling: 1_000_000 });
	const siteId = (await list("/sites")).find((row) => row.open.label.endsWith(` ${site}`)).open.value.id;
	const places = Array.from({ length: whole(given.placements, "placements") }, (_, at) => `place-${at + 1}`);
	const placements = [];
	for (const key of places) {
		await submit("save:placements:new", { site_id: siteId, key, name: key, selector: "", position: "" });
		placements.push((await list("/placements")).find((row) => row.site === site && row.open.label.endsWith(` ${key}`)).open.value.id);
	}
	const flights = whole(given.flights, "flights");
	assert.ok(flights <= MOST_FLIGHTS, `--flights takes ${MOST_FLIGHTS} at most`);
	for (let index = 0; index < flights; index++) {
		await submit("book", {
			sponsored: `L${index} ${run}`,
			desc: "A message.",
			ctatext: "Read more",
			url: "https://example.com/",
			kind: "paid",
			starts: "2026-01-01",
			ends: "",
			share: 1,
			placements,
		});
	}
	return {
		site,
		origin,
		places,
		what: `${flights} flights in each of ${places.length} placements`,
		seen: async () => (await list("/orders")).filter((one) => one.open.label.includes(` ${run},`)).reduce((so, one) => so + number(one.seen), 0),
	};
}

/** A site that is there already. Only the API can say how many were seen there, so without a key nothing is checked. */
function finding() {
	const key = process.env.FLIGHT_KEY;
	const call = async (name, sent) => {
		const response = await fetch(`${SERVER}/api/v1/${name}`, {
			method: "POST",
			headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
			body: JSON.stringify(sent),
		});
		const told = await response.json();
		assert.ok(response.ok, `The API answered ${response.status}: ${told.error}`);
		return told;
	};
	const seen = async () => {
		const its = (await call("overview", {})).sites.find((one) => one.domains.includes(new URL(given.origin).hostname));
		assert.ok(its, `The key can’t read a site on ${given.origin}`);
		return (await call("report", { site_id: its.id, totals_only: true })).total.seen;
	};
	return { site: given.site, origin: given.origin, places: given.place.split(","), what: "what is booked there", seen: key ? seen : null };
}

const { site, origin, places, what, seen } = given.site ? finding() : await making();

// Each reader has a browser of their own, and on this computer an address too, so the limits see many. Cloudflare says the address itself.
let readers = 0;
async function post(path, body, reader) {
	const response = await fetch(SERVER + path, {
		method: "POST",
		headers: {
			Origin: origin,
			"Content-Type": "text/plain",
			"User-Agent": `Flight load, reader ${reader}`,
			...(isHere && { "CF-Connecting-IP": `10.${(reader >> 8) & 255}.${reader & 255}.1` }),
		},
		body: JSON.stringify(body),
	});
	return response.json();
}

const part = (times, share) => Math.round(times.toSorted((a, b) => a - b)[Math.floor(times.length * share)] ?? 0);
let expected = 0;
let asks = 0;
const before = seen && (await seen());
console.log(`${SERVER}, ${what}, ${places.length} ads for each reader, ${SECONDS} seconds for each step`);
console.log("Readers a second | Half got an ad within | 95% within | Half were counted within | 95% within | Without an ad");
for (const rate of STEPS) {
	asks += rate * SECONDS * places.length;
	if (!isHere && asks > MOST_FROM_HERE) {
		console.log(`Stopped before ${rate} a second: from one network, the server answers no more in a minute.`);
		break;
	}
	const asked = [];
	const counted = [];
	let without = 0;
	const reader = async (number) => {
		const start = performance.now();
		const answer = await post("/v1/decide", { v: 1, site, placements: places.map((id) => ({ id })) }, number).catch(() => null);
		asked.push(performance.now() - start);
		const tokens = places.flatMap((_, at) => answer?.placements?.[at]?.token ?? []);
		without += places.length - tokens.length;
		if (tokens.length === 0) return;
		// Seen sooner than a second after the answer isn't counted. At Cloudflare, another computer with another clock can answer.
		await wait(isHere ? 1000 : 2000);
		await Promise.all(
			tokens.map(async (token) => {
				const sent = performance.now();
				await post("/v1/count", { v: 1, token, events: ["served", "seen"] }, number).catch(() => null);
				counted.push(performance.now() - sent);
				expected++;
			}),
		);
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
if (!seen) {
	console.log(`${expected} were told as seen. Compare that with Reports, or give FLIGHT_KEY to have it checked.`);
	process.exit(0);
}
const actual = (await seen()) - before;
console.log(`Counted ${actual} of ${expected}`);
assert.equal(actual, expected);
process.exit(0);
