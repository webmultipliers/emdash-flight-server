/**
 * Measures how many readers a server keeps up with, and whether it still counts, pauses and chooses as it should.
 *
 *   pnpm load                                             against pnpm dev, on a site it makes there
 *   FLIGHT_KEY=flight_… pnpm load https://… --site=load-test   against a disposable server at Cloudflare
 *
 * docs/scaling.md has the runs to make, and how to set such a server up. Everything it books is counted and billed as
 * any ad is, so it refuses a deployed server that has a website anyone could visit: each has to end in .example.
 *
 * What is booked:
 *   --placements=1  --flights=5     ads on a page, and flights in each placement
 *   --with=aimed,rivals,whole       some flights for some pages and devices, sponsors in one trade, an order with the whole page
 *   --with=house                    nothing sold, and ads of the website's own
 *   --goal=100                      every flight has a goal
 *
 * Who comes:
 *   --rates=25,50,100 --seconds=5   new readers a second, one step after the other
 *   --burst=200                     then so many in one moment
 *   --email=500                     instead of a page: so many open one email in one moment, and again as the first of them leave
 *
 * What happens meanwhile:
 *   --beside=report                 a report of everything, again and again
 *   --pause                         an order is paused in the middle of the last step
 *   --twice                         one message in ten is sent again
 *
 * With --unlimited it goes on past what one network may ask, for a server whose limits scripts/disposable.mjs raised.
 *
 * With CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, --worker and --database it also prints what Cloudflare measured.
 */

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";

/** What everyone on one network may ask in a minute (FLIGHT_CROWD in cloudflare.config.ts), with some room left. A deployed server sees all of these readers on one. */
const MOST_FROM_HERE = 2700;
/** What the site of a run has to count in a day. */
const LEAST_CEILING = 1_000_000;
const PAGES = { "/a/*": "A pages", "topic:b": "B" };
const RULES = [{ pages: ["/a/*"] }, { pages: ["topic:b"] }, { devices: ["phone"] }, {}];
const TRADES = ["hosting", "email"];
/** Longer than a started Worker goes by what it read of an email's placement (KEPT in src/flight/mail.ts). */
const PAST_KEPT = 7000;
/** A white picture of 600 by 100. */
const PICTURE =
	"iVBORw0KGgoAAAANSUhEUgAAAlgAAABkAQAAAAByOnOOAAAANUlEQVR42u3MMQEAAAwCIPuX1go7dkIA0j9xuVwul8vlcrlcLpfL5XK5XC6Xy+VyuVwu19kAwKowaKvjX/IAAAAASUVORK5CYII=";

const { values: given, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		site: { type: "string" },
		placements: { type: "string", default: "1" },
		flights: { type: "string", default: "5" },
		with: { type: "string", default: "" },
		goal: { type: "string" },
		rates: { type: "string", default: "25,50,100" },
		seconds: { type: "string", default: "5" },
		burst: { type: "string" },
		email: { type: "string" },
		beside: { type: "string" },
		pause: { type: "boolean", default: false },
		twice: { type: "boolean", default: false },
		unlimited: { type: "boolean", default: false },
		worker: { type: "string" },
		database: { type: "string" },
	},
});
const stop = (why) => {
	console.error(why);
	process.exit(1);
};
const SERVER = new URL(positionals[0] ?? "http://localhost:4321").origin;
const isHere = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(SERVER).hostname);
const whole = (name) => {
	if (given[name] === undefined) return 0;
	if (!/^[1-9]\d{0,5}$/.test(given[name])) stop(`--${name} takes a whole number`);
	return Number(given[name]);
};
const [PLACEMENTS, FLIGHTS, GOAL, SECONDS, BURST, EMAIL] = ["placements", "flights", "goal", "seconds", "burst", "email"].map(whole);
const RATES = given.rates.split(",").map(Number);
if (!RATES.every((one) => Number.isInteger(one) && one > 0)) stop("--rates takes whole numbers with commas between");
const WITH = given.with.split(",").filter(Boolean);
if (!WITH.every((one) => ["aimed", "rivals", "whole", "house"].includes(one))) stop("--with takes aimed, rivals, whole and house");
if (PLACEMENTS > 20) stop("One page asks for 20 ads at most.");
if (given.beside && given.beside !== "report") stop("--beside takes report");
if (!isHere && !(given.site && process.env.FLIGHT_KEY)) stop("A deployed server needs FLIGHT_KEY and --site. docs/scaling.md says how to set one up.");
const run = Date.now().toString(36);

/** Make a site and a key at `pnpm dev`, which has a way to sign in that no deployed server has. */
async function making() {
	const site = `load-${run}`;
	const signedIn = await fetch(`${SERVER}/_emdash/api/setup/dev-bypass?content=0`, { method: "POST" });
	const headers = {
		Cookie: signedIn.headers
			.getSetCookie()
			.map((one) => one.split(";")[0])
			.join("; "),
		"X-EmDash-Request": "1",
		Origin: SERVER,
	};
	const screen = async (interaction) => {
		const response = await fetch(`${SERVER}/_emdash/api/plugins/flight/admin`, {
			method: "POST",
			headers: { ...headers, "Content-Type": "application/json" },
			body: JSON.stringify(interaction),
		});
		const { data } = await response.json();
		assert.notEqual(data.toast?.type, "error", data.toast?.message);
		return JSON.stringify(data.blocks);
	};
	const submit = (action_id, values) => screen({ type: "form_submit", action_id, values });
	const pages = Object.entries(PAGES)
		.map((one) => one.join(" "))
		.join("\n");
	await submit("save:sites:new", { key: site, name: site, domains: `${site}.example`, time_zone: "UTC", ceiling: 10_000_000, pages });
	const keys = await submit("api:new", { name: site, may: "manage", all: true, most: 100_000 });
	const [key] = /flight_[a-f0-9]{48}/.exec(keys) ?? [];
	assert.ok(key, "No key was made.");
	if (EMAIL) {
		const form = new FormData();
		form.set("file", new Blob([Buffer.from(PICTURE, "base64")], { type: "image/png" }), `${site}.png`);
		form.set("width", "600");
		form.set("height", "100");
		assert.ok((await fetch(`${SERVER}/_emdash/api/media`, { method: "POST", headers, body: form })).ok, "The picture wasn't taken.");
	}
	const [, id] = new RegExp(`"${site}"[^]*?"api-delete"[^{}]*"value":"?(\\d+)`).exec(keys) ?? [];
	return { key, site, done: () => (id ? screen({ type: "block_action", action_id: "api-delete", value: id }) : undefined) };
}

const { key, site, done } = isHere && !given.site ? await making() : { key: process.env.FLIGHT_KEY, site: given.site };

/** One call to the API. A server that wants a pause gets it, as an operator's own program would. */
async function call(name, sent = {}) {
	for (;;) {
		const response = await fetch(`${SERVER}/api/v1/${name}`, {
			method: "POST",
			headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
			body: JSON.stringify(sent),
		});
		const told = await response.json();
		if (response.ok) return told;
		const after = Number(response.headers.get("Retry-After"));
		if (response.status !== 429 || after > 60) throw new Error(`${name}: ${response.status}, ${told.error}`);
		await wait(after * 1000);
	}
}

/** What nobody may measure by accident: a server that has real websites, or a site that would stop counting half way. */
async function checked() {
	const { sites } = await call("overview");
	const real = sites.flatMap((one) => one.domains).filter((one) => !/\.example$/.test(one));
	if (!isHere && real.length > 0) stop(`This server is for ${real.join(", ")}. Measure on one of its own, where every website ends in .example.`);
	const its = sites.find((one) => one.name === site);
	if (!its) stop(`There is no site named ${site}, or the key isn't for it.`);
	// The key says so when it is for some sites only, and could then not see a real website.
	await call("server").catch(() => stop("The key has to be for every site, so that this can see which websites the server has."));
	const { fields } = (await call("get", { kind: "sites", id: its.id })).record;
	if (Number(fields.ceiling) < LEAST_CEILING)
		stop(`An ad counts ${fields.ceiling} times a day on ${site}. Raise that to 10000000 first, or it stops counting half way.`);
	const missing = Object.keys(PAGES).filter((page) => !fields.pages.includes(page));
	if (WITH.includes("aimed") && missing.length > 0) stop(`Add these to the pages of ${site} first: ${missing.join(", ")}`);
	return { id: its.id, siteKey: fields.key, origin: `https://${its.domains[0]}` };
}
const { id: siteId, siteKey, origin } = await checked();

/** Do some jobs, a few at a time. */
async function pool(jobs, workers, work) {
	let next = 0;
	await Promise.all(
		Array.from({ length: workers }, async () => {
			while (next < jobs) await work(next++);
		}),
	);
}

/** Every flight that was booked, by its ID: its order, and what its sponsor sells. */
const booked = new Map();
/** Book the ads of this run, in placements of its own. */
async function booking() {
	const house = WITH.includes("house");
	const places = [];
	for (let at = 1; at <= (EMAIL ? 1 : PLACEMENTS); at++) {
		const its = EMAIL ? { position: "email", sizes: ["600x100"], formats: ["banner"] } : {};
		const fields = { site_id: siteId, key: `${run}-${at}`, name: `${run} ${at}`, selector: "", network: false, ...(house && { fill_1: "house" }), ...its };
		places.push({ key: fields.key, id: (await call("save", { kind: "placements", fields })).record.id });
	}
	const img = EMAIL ? (await call("images")).images[0]?.key : undefined;
	if (EMAIL && !img) stop("Upload a picture of 600 by 100 pixels to the media library first.");
	await pool(EMAIL ? Math.min(FLIGHTS, 5) : FLIGHTS, 4, async (at) => {
		const trade = WITH.includes("rivals") ? TRADES[at % (TRADES.length + 1)] : undefined;
		const all = WITH.includes("whole") && at === 0;
		const { order, flights } = await call("book", {
			booking: `${run}-${at}`,
			sponsor: `L${at} ${run}`,
			...(img ? { format: "banner", img, alt: "An ad" } : { desc: "A message.", ctatext: "Read more" }),
			url: "https://example.com/",
			kind: house ? "house" : "paid",
			placements: places.map((one) => one.id),
			starts: "2026-01-01",
			...(all && { whole: true, voice: 30 }),
			...(GOAL && { goal: GOAL }),
			...(WITH.includes("aimed") && !all && RULES[at % RULES.length]),
		});
		if (trade) await call("save", { kind: "sponsors", id: Number(order.fields.sponsor_id), fields: { categories: trade } });
		await call("save", { kind: "orders", id: order.id, fields: { status: "authorized" } });
		for (const one of flights) booked.set(one.id, { order: order.id, trade, whole: all });
	});
	return places.map((one) => one.key);
}

const part = (times, share) =>
	times.length === 0 ? "–" : `${Math.round(times.toSorted((a, b) => a - b)[Math.min(times.length - 1, Math.floor(times.length * share))])}`;
const spread = (times) => [0.5, 0.95, 0.99].map((share) => part(times, share)).join(" / ");
const flightOf = (token) => Number(token.split(".")[2]);

const did = { ads: 0, asks: 0, counts: 0, served: 0, unsure: 0, broken: 0 };
/** Each reader has a browser of their own, and on this computer an address too, so the limits see many. Cloudflare says the address itself. */
const as = (reader) => ({
	"User-Agent": `Mozilla/5.0 (Flight load, reader ${run} ${reader})`,
	...(isHere && { "CF-Connecting-IP": `10.${(reader >> 16) & 255}.${(reader >> 8) & 255}.${reader & 255}` }),
});
async function post(path, body, reader) {
	const begun = performance.now();
	try {
		const response = await fetch(SERVER + path, {
			method: "POST",
			headers: { Origin: origin, "Content-Type": "text/plain", ...as(reader) },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(30_000),
		});
		const answer = await response.json();
		return { answer, ok: response.ok && answer.ok === true, took: performance.now() - begun };
	} catch {
		return { answer: null, ok: false, took: performance.now() - begun };
	}
}

/** The order that is paused, from when on it may not show any more, and what did. */
let pausing;
const seen = [];

/** Whether what one page shows may stand together. One sponsor can have several places on it, and isn't its own competitor. */
function together(tokens) {
	const its = [...new Map(tokens.map((token) => booked.get(flightOf(token))).map((one) => [one?.order, one])).values()];
	const trades = its.map((one) => one?.trade).filter(Boolean);
	return new Set(trades).size === trades.length && (its.length === 1 || !its.some((one) => one?.whole));
}

let readers = 0;
/** One page: it asks for its ads in one question, and says of each that it was seen. */
async function page(places, took) {
	const reader = readers++;
	const asked = performance.now();
	did.asks++;
	const visit = WITH.includes("aimed") ? { keys: [["/a/*"], ["topic:b"], []][reader % 3], device: reader % 2 ? "phone" : "desktop" } : {};
	const { answer, ok, took: waited } = await post("/v1/decide", { v: 1, site: siteKey, ...visit, placements: places.map((id) => ({ id })) }, reader);
	const got = performance.now();
	took.asked.push(waited);
	if (!ok) return void took.failed++;
	const tokens = answer.placements.flatMap((one) => one.token ?? []);
	took.without += places.length - tokens.length;
	if (tokens.length > 1 && !together(tokens)) did.broken++;
	for (const token of tokens) seen.push({ order: booked.get(flightOf(token))?.order, asked, got });
	// Seen sooner than a second after the answer isn't counted. At Cloudflare, another computer with another clock can answer.
	await wait(isHere ? 1100 : 2100);
	await Promise.all(
		tokens.map(async (token, at) => {
			const tell = () => post("/v1/count", { v: 1, token, events: ["served", "seen"] }, reader);
			const all = await Promise.all(given.twice && (reader + at) % 10 === 0 ? [tell(), tell()] : [tell()]);
			did.counts += all.length;
			for (const one of all) took.counted.push(one.took);
			if (all.some((one) => one.ok)) did.ads++;
			else did.unsure++;
			took.failed += all.filter((one) => !one.ok).length;
		}),
	);
}

/** Some readers, evenly over some seconds, or all in one moment. */
async function step(name, many, seconds, places) {
	const took = { asked: [], counted: [], without: 0, failed: 0 };
	const begun = performance.now();
	const all = [];
	for (let at = 0; at < many; at++) {
		const due = begun + (at * seconds * 1000) / many - performance.now();
		if (due > 1) await wait(due);
		all.push(page(places, took));
	}
	await Promise.all(all);
	const requests = took.asked.length + took.counted.length;
	console.log([name, spread(took.asked), spread(took.counted), `${took.failed} of ${requests}`, took.without].join(" | "));
}

async function pages(places) {
	console.log("New readers a second | Got their ads within, ms: half / 95% / 99% | Were counted within | Failed | Slots without an ad");
	let asks = 0;
	for (const [at, rate] of RATES.entries()) {
		asks += rate * SECONDS * places.length;
		if (!isHere && !given.unlimited && asks > MOST_FROM_HERE) {
			console.log(`Stopped before ${rate} a second: this network may ask for no more in a minute. scripts/disposable.mjs raises that on a server of its own.`);
			return;
		}
		if (given.pause && at === RATES.length - 1)
			void wait((SECONDS * 1000) / 2).then(async () => {
				const order = seen.at(-1)?.order;
				const from = performance.now();
				await call("pause", { order_id: order });
				pausing = { order, from, saved: performance.now() };
			});
		await step(rate, rate * SECONDS, SECONDS, places);
	}
	if (BURST) {
		await wait(5000);
		await step(`${BURST} at once`, BURST, 0, places);
	}
}

/**
 * One email, opened by many in the same moment, so that they wait for each other's reads (together.ts). Between the
 * times, what a started Worker kept gets too old, so all of it is read again. The last time the first readers leave
 * before they are answered, and what the others wait for may never come.
 */
async function emails([place]) {
	console.log("Opened at once | Answered within, ms: half / 95% / 99% | Failed | Empty pictures | Left before the answer");
	for (const [name, many, leaving] of [
		["1", 1, 0],
		[`${EMAIL}`, EMAIL, 0],
		[`${EMAIL}, and the first ones leave`, EMAIL, Math.ceil(EMAIL / 20)],
	]) {
		await wait(PAST_KEPT);
		const took = [];
		const bad = { failed: 0, empty: 0, left: 0 };
		await Promise.all(
			Array.from({ length: many }, async (_, at) => {
				const reader = readers++;
				const leaves = at < leaving;
				const begun = performance.now();
				try {
					const response = await fetch(`${SERVER}/v1/e/${siteKey}/${place}/img?e=${run}&r=r${at}`, {
						headers: as(reader),
						signal: AbortSignal.timeout(leaves ? 15 : 30_000),
					});
					const picture = Buffer.from(await response.arrayBuffer());
					took.push(performance.now() - begun);
					if (!response.ok) bad.failed++;
					// Anything that goes wrong is answered with an empty picture, which is one pixel high.
					else if (picture.readUInt32BE(20) === 1) bad.empty++;
					else did.served++;
				} catch {
					if (leaves) bad.left++;
					else bad.failed++;
				}
				did.asks++;
			}),
		);
		did.unsure += bad.left;
		console.log([name, spread(took), bad.failed, bad.empty, bad.left].join(" | "));
	}
}

/** What this server says it did for its plan until now, by its own estimate. */
const usage = async () => Object.fromEntries((await call("server")).plan.limits.map((one) => [one.what, one.used]));
const total = async () => (await call("report", { site_id: siteId, totals_only: true })).total;

/** What Cloudflare measured of the Worker and its database in that time. It is a few minutes behind. */
async function measured(from, to) {
	const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_GRAPHQL: address } = process.env;
	if (!(token && account && given.worker && given.database)) return null;
	const time = { datetime_geq: from, datetime_leq: to };
	const ask = async (set, filter, fields) => {
		const which = Object.entries({ ...filter, ...time }).map(([name, value]) => `${name}: ${JSON.stringify(value)}`);
		const query = `query ($account: string) { viewer { accounts(filter: { accountTag: $account }) { ${set}(limit: 1, filter: { ${which.join(", ")} }) { ${fields} } } } }`;
		const response = await fetch(address ?? "https://api.cloudflare.com/client/v4/graphql", {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
			body: JSON.stringify({ query, variables: { account } }),
		});
		const told = await response.json();
		if (!told.data?.viewer) throw new Error(told.errors?.map((one) => one.message).join("; ") ?? `Cloudflare answered ${response.status}`);
		return told.data.viewer.accounts[0]?.[set]?.[0];
	};
	for (let tries = 0; tries < 12; tries++) {
		console.log("Waiting for what Cloudflare measured…");
		await wait(address ? 10 : 30_000);
		const worker = await ask("workersInvocationsAdaptive", { scriptName: given.worker }, "sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 }");
		if ((worker?.sum.requests ?? 0) < did.asks + did.counts) continue;
		const database = await ask(
			"d1AnalyticsAdaptiveGroups",
			{ databaseId: given.database },
			"sum { readQueries writeQueries rowsRead rowsWritten } quantiles { queryBatchTimeMsP90 }",
		);
		if (database) return { worker, database };
	}
	return null;
}

console.log(
	`${SERVER}, run ${run}: ${EMAIL ? "an email" : `${PLACEMENTS} ads on a page, ${FLIGHTS} flights in each placement`}${given.with && `, ${given.with}`}`,
);
const places = await booking();
const [counted, used, since] = [await total(), await usage(), new Date()];
let busy = given.beside === "report";
const reports = [];
const beside = (async () => {
	while (busy) {
		const begun = performance.now();
		await call("report", { from: "2026-01-01", to: new Date().toISOString().slice(0, 10) });
		reports.push(performance.now() - begun);
		await wait(250);
	}
})();
await (EMAIL ? emails(places) : pages(places));
busy = false;
await beside;
// An email's counts wait a moment in memory.
await wait(4000);
const until = new Date();
const after = await usage();
const now = await total();

if (reports.length > 0) console.log(`Beside them ${reports.length} reports, made within, ms: ${spread(reports)}`);
let wrong = 0;
const check = (good, says) => {
	console.log(`${good ? "✓" : "✗"} ${says}`);
	if (!good) wrong++;
};
const maybe = did.unsure > 0 ? ` (${did.unsure} more were cut off, and may count)` : "";
const between = (what, told) => {
	const is = now[what] - counted[what];
	check(is >= told && is <= told + did.unsure, `${what === "served" ? "Served" : "Seen"}: counted ${is} of ${told}${maybe}`);
};
between("served", EMAIL ? did.served : did.ads);
if (!EMAIL) between("seen", did.ads);
if (PLACEMENTS > 1 && !EMAIL) check(did.broken === 0, `${did.broken} pages had two competitors, or someone beside an order with the whole page`);
if (given.pause) {
	assert.ok(pausing, "The pause was never answered.");
	const its = seen.filter((one) => one.order === pausing.order);
	const late = its.filter((one) => one.asked > pausing.saved).length;
	const last = Math.max(0, ...its.filter((one) => one.got > pausing.from).map((one) => one.got - pausing.from));
	check(
		late === 0,
		`Paused within ${Math.round(pausing.saved - pausing.from)} ms. ${late} readers who asked after that got its ad, and the last answer with it came ${Math.round(last)} ms after the pause was asked for`,
	);
}
if (GOAL) {
	const past = [];
	await pool(booked.size, 4, async (at) => {
		const { record } = await call("get", { kind: "flights", id: [...booked.keys()][at] });
		past.push(record.served - GOAL);
	});
	const most = Math.max(...past);
	console.log(
		`Goals: ${past.filter((one) => one >= 0).length} of ${past.length} flights reached ${GOAL}, and the one furthest past it was served ${Math.max(0, most)} more`,
	);
}
if (EMAIL) {
	const { failed_in_the_last_day: failed } = await call("server");
	console.log(`Answers that failed in the last day, by the server: ${failed}`);
}

const ads = EMAIL ? did.served + did.unsure : did.ads;
/** What a million of these ads cost once what the $5 plan includes is used up. The script is a request for each page too. */
const price = (rows) => (did.asks * (EMAIL ? 1 : 2) + did.counts) * 0.3 + rows.wrote + rows.read * 0.001;
const say = (who, rows) =>
	console.log(
		`${who}: ${(rows.read / ads).toFixed(1)} rows read and ${(rows.wrote / ads).toFixed(2)} written for each ad. A million cost about $${(price(rows) / ads).toFixed(2)}`,
	);
const more = (what) => after[what] - used[what];
const estimate = { read: more("Database rows read"), wrote: more("Database rows written") };
// It compares with its last hourly job, which a new server hasn't had, and pnpm dev never has.
if (estimate.wrote >= ads) say("The server's own estimate, for all it did", estimate);
else if (!isHere) console.log("The server has no estimate of its own yet: that starts within an hour of its first ad.");
try {
	const its = await measured(since.toISOString(), until.toISOString());
	if (its) {
		const { worker, database } = its;
		console.log(
			`Cloudflare, the Worker: ${worker.sum.requests} requests, ${worker.sum.errors} errors, CPU ${(worker.quantiles.cpuTimeP50 / 1000).toFixed(1)} ms for half and ${(worker.quantiles.cpuTimeP99 / 1000).toFixed(1)} ms for 99%`,
		);
		console.log(
			`Cloudflare, the database: ${database.sum.readQueries} reads and ${database.sum.writeQueries} writes, 90% within ${database.quantiles.queryBatchTimeMsP90.toFixed(1)} ms`,
		);
		say("Cloudflare", { read: database.sum.rowsRead, wrote: database.sum.rowsWritten });
	} else if (!isHere) console.log(`For Cloudflare's own numbers, look at the Worker and its database from ${since.toISOString()} to ${until.toISOString()}.`);
} catch (error) {
	console.log(`Cloudflare didn't say what it measured: ${error.message}. Look there from ${since.toISOString()} to ${until.toISOString()}.`);
}
await done?.();
process.exit(wrong > 0 ? 1 : 0);
