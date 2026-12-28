/** Sponsors' accounts: signing in with a passkey, and that an account opens what it is linked to and nothing else. */

import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign as signWith } from "node:crypto";
import { test } from "node:test";

import {
	accountsOf,
	addAccount,
	dropAccount,
	INVITED,
	invite,
	linkSponsor,
	renameAccount,
	setAccount,
	shownTo,
	tidyAccounts,
	unlinkSponsor,
} from "../src/flight/accounts.ts";
import { linksOf, setLink } from "../src/flight/links.ts";
import type { FlightEnv } from "../src/flight/router.ts";
import { passFor, theirsBy } from "../src/flight/shelf.ts";
import { sessionOf } from "../src/flight/signin.ts";
import { forget, remove, type Values } from "../src/flight/store.ts";
import { ACTOR, add, r2, setUp, emailOf } from "./helpers.ts";
import { env as bindings } from "./platform.ts";

const { handleFlight } = await import("../src/flight/router.ts");
const { createPlugin } = await import("../src/flight/plugin.ts");

const SERVER = "https://ads.example";
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const day = (from: number) => new Date((now() + from * DAY) * 1000).toISOString().slice(0, 10);

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const sha = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest();

/** A device that keeps one passkey, and does what it is told, also what no real one would. */
class Device {
	id = randomBytes(16);
	counter = 0;
	keys: { publicKey: KeyObject; privateKey: KeyObject } = generateKeyPairSync("ec", { namedCurve: "P-256" });
	/** What it says instead of the truth. */
	lies: { origin?: string; host?: string; flags?: number; type?: string } = {};

	private client(type: string, challenge: string) {
		return Buffer.from(JSON.stringify({ type: this.lies.type ?? type, challenge, origin: this.lies.origin ?? SERVER, crossOrigin: false }));
	}
	private data(flags: number) {
		const counter = Buffer.alloc(4);
		counter.writeUInt32BE(this.counter);
		// Present and verified, unless it says otherwise.
		return Buffer.concat([sha(this.lies.host ?? new URL(SERVER).hostname), Buffer.from([(this.lies.flags ?? 5) | flags]), counter]);
	}
	make({ challenge }: { challenge: string }) {
		const { x, y } = this.keys.publicKey.export({ format: "jwk" });
		const at = (label: number) => Buffer.from([label, 0x58, 32]);
		const key = Buffer.concat([
			Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1]),
			at(0x21),
			Buffer.from(x as string, "base64url"),
			at(0x22),
			Buffer.from(y as string, "base64url"),
		]);
		const data = Buffer.concat([this.data(0x40), Buffer.alloc(16), Buffer.from([0, this.id.length]), this.id, key]);
		const word = (text: string) => Buffer.concat([Buffer.from([0x60 + text.length]), Buffer.from(text)]);
		const attestation = Buffer.concat([
			Buffer.from([0xa3]),
			word("fmt"),
			word("none"),
			word("attStmt"),
			Buffer.from([0xa0]),
			word("authData"),
			Buffer.from([0x58, data.length]),
			data,
		]);
		const response = { clientDataJSON: b64(this.client("webauthn.create", challenge)), attestationObject: b64(attestation) };
		return { id: b64(this.id), rawId: b64(this.id), type: "public-key", response };
	}
	get({ challenge }: { challenge: string }) {
		this.counter++;
		const [client, data] = [this.client("webauthn.get", challenge), this.data(0)];
		const signature = signWith("sha256", Buffer.concat([data, sha(client)]), this.keys.privateKey);
		const response = { clientDataJSON: b64(client), authenticatorData: b64(data), signature: b64(signature) };
		return { id: b64(this.id), rawId: b64(this.id), type: "public-key", response };
	}
}

/** Ask an order's sponsor to accept an insertion order. */
const asking = (sqlite: { exec: (sql: string) => void }, order: number) =>
	sqlite.exec(`INSERT INTO agreement_asks (order_id, site_id, publisher, sponsor, at) VALUES (${order}, 1, 'Shop Ltd', 'SECRET Ltd', 1)`);

async function server() {
	const records = await setUp();
	const { db, sqlite } = records;
	const bucket = r2();
	let most = Infinity;
	let asked = 0;
	const env = {
		FLIGHT_DB: db,
		FLIGHT_LIMIT: { limit: async () => ({ success: ++asked <= most }) },
		FLIGHT_CROWD: { limit: async () => ({ success: true }) },
		MEDIA: bucket,
	} as unknown as FlightEnv;
	/** A browser, with its cookie. */
	const browser = (cookie = "") => {
		const ask = async (path: string, init: RequestInit = {}) => {
			const answer = (await handleFlight(
				new Request(SERVER + path, { ...init, headers: { ...(cookie && { Cookie: cookie }), ...(init.headers as object) } }),
				env,
			)) as Response;
			const set = answer.headers.get("Set-Cookie");
			if (set) cookie = set.includes("Max-Age=0") ? "" : set.split(";")[0];
			return answer;
		};
		const see = async (path: string) => {
			const answer = await ask(path);
			return { status: answer.status, text: await answer.text() };
		};
		const send = (path: string, values: Record<string, string>, origin = SERVER) =>
			ask(path, { method: "POST", headers: { Origin: origin }, body: new URLSearchParams(values) });
		const key = async (body: object, headers: Record<string, string> = {}) => {
			const answer = await ask("/account/key", {
				method: "POST",
				headers: { Origin: SERVER, "Content-Type": "application/json", ...headers },
				body: JSON.stringify(body),
			});
			return { status: answer.status, set: answer.headers.get("Set-Cookie") ?? "", ...((await answer.json()) as Record<string, never>) } as {
				status: number;
				set: string;
				challenge: string;
				problem?: string;
				done?: boolean;
			};
		};
		const make = async (link: string, device = new Device()) => key({ what: "new", link, answer: device.make(await key({ what: "new", link })) });
		const enter = async (device: Device) => key({ what: "in", answer: device.get(await key({ what: "in" })) });
		return { ask, see, send, key, make, enter, cookie: () => cookie };
	};
	/** An account with a passkey that is signed in. */
	const member = async (sponsor: number, role = "order", name = "Ana") => {
		const id = await addAccount(db, { name, sponsor, role }, ACTOR, now());
		const device = new Device();
		const its = browser();
		assert.equal((await its.make(await invite(db, id, ACTOR, now()), device)).done, true);
		return { id, device, ...its };
	};
	/** A sponsor with a booking that runs, and everything on it named after them. */
	const sponsored = async (name: string) => {
		const sponsor = await add(db, "sponsors", { name, contact: `${name}@example.com` });
		const creative = await add(db, "creatives", { sponsor_id: sponsor, sponsored: name, desc: `${name} words`, ctatext: "Go", url: "https://example.com/" });
		const order = await add(db, "orders", {
			...records.orderValues,
			sponsor_id: sponsor,
			name: `${name} internal`,
			starts: day(-5),
			ends: day(20),
			status: "authorized",
		});
		const flight = await add(db, "flights", { ...records.flightValues, order_id: order, creative_id: creative });
		return { name, sponsor, creative, order, flight };
	};
	return { ...records, sqlite, bucket, browser, member, sponsored, limit: () => (most = asked) };
}

test("an agency that runs five sponsors has one sign-in, and sees the bookings of each", async () => {
	const { db, member, sponsored, sponsor } = await server();
	const theirs = [];
	for (const name of ["Aster", "Birch", "Cedar", "Dahlia", "Elder"]) theirs.push(await sponsored(name));
	const other = await sponsored("Foxglove");
	const { id, see } = await member(theirs[0].sponsor);
	for (const one of theirs.slice(1)) await linkSponsor(db, id, { sponsor: one.sponsor, role: "order" }, ACTOR, now());
	const { status, text } = await see("/account");
	assert.equal(status, 200);
	for (const one of theirs) {
		assert.match(text, new RegExp(`<h2>${one.name}</h2>`));
		assert.match(text, new RegExp(`/account/orders/${one.order}"`));
		assert.equal((await see(`/account/orders/${one.order}`)).status, 200);
		assert.equal((await see(`/account/results/${one.order}`)).status, 200);
	}
	assert.doesNotMatch(text, /Foxglove|Northwind|internal/);
	assert.equal((await see(`/account/orders/${other.order}`)).status, 404);
	assert.ok(sponsor > 0);
});

test("an account says what an ad did in emails apart, and never that nobody saw it there", async () => {
	const { db, sqlite, member, sponsored } = await server();
	const { sponsor, order } = await sponsored("Aster");
	const { see } = await member(sponsor);
	const news = await add(db, "placements", { site_id: String(await emailOf(db, 1)), name: "Newsletter", key: "news", sizes: ["600x100"] });
	sqlite.exec(`UPDATE flights SET placement_id = ${news} WHERE order_id = ${order}`);
	sqlite.exec(`INSERT INTO totals (day, site_id, placement_id, creative_id, flight_id, served, seen, clicks)
		SELECT starts, 1, placement_id, creative_id, id, 40, 0, 2 FROM flights WHERE order_id = ${order}`);
	const { text } = await see("/account");
	assert.match(text, /In emails, its picture was loaded 40 times and clicked 2 times/);
	assert.doesNotMatch(text, /Seen 0/);
});

test("an account opens nothing it isn't linked to, on any page and with any form", async () => {
	const { db, sqlite, sponsored, member, browser } = await server();
	const [mine, secret] = [await sponsored("Aster"), await sponsored("SECRET")];
	await setLink(db, secret.order, "order", true, ACTOR, now());
	asking(sqlite, secret.order);
	const unlinked = await member(mine.sponsor);
	const only = await member(secret.sponsor, "results", "Only results");
	const off = await member(secret.sponsor, "order", "Turned off");
	await setAccount(db, off.id, false, ACTOR, now());
	const taken = await member(secret.sponsor, "order", "Unlinked");
	await unlinkSponsor(db, taken.id, secret.sponsor, ACTOR, now());
	const gone = await member(secret.sponsor, "order", "Deleted");
	await dropAccount(db, gone.id, ACTOR, now());
	const nobody = browser();

	const stored = () =>
		JSON.stringify(
			["orders", "creatives", "ad_answers", "ad_notes", "agreements", "order_changes", "checkouts", "sponsor_pictures", "changes", "account_sponsors"].map(
				(table) => sqlite.prepare(`SELECT * FROM ${table}`).all(),
			),
		);
	const before = stored();
	const forms = ["accept", "pay", "write", "approve", "change", "keep", "drop", "amend", "take", "versions", ""];
	for (const [who, one, page] of [
		["unlinked", unlinked, 404],
		["unlinked later", taken, 404],
		["results only", only, 404],
		["turned off", off, 401],
		["deleted", gone, 401],
		["signed out", nobody, 401],
	] as const) {
		for (const path of ["", "?summary", "?own=1", "?picture", "?paid", "?change", `?ad=${secret.creative}`]) {
			const seen = await one.see(`/account/orders/${secret.order}${path}`);
			assert.equal(seen.status, page, `${who} ${path}`);
			assert.doesNotMatch(seen.text, /SECRET/, `${who} ${path}`);
		}
		for (const what of forms) {
			const sent = await one.send(`/account/orders/${secret.order}`, {
				do: what,
				ad: String(secret.creative),
				words: "Hello",
				name: "Mallory",
				mark: "x",
				owed: "1 USD",
				agree: "1",
				picture: "1",
				title: "Mine",
				desc: "Mine",
			});
			assert.equal(sent.status, page, `${who} ${what}`);
			assert.doesNotMatch(await sent.text(), /SECRET/);
		}
		const results = await one.see(`/account/results/${secret.order}`);
		assert.equal(results.status, who === "results only" ? 200 : page, who);
		if (who !== "results only") assert.doesNotMatch(results.text, /SECRET/, who);
		assert.equal((await one.send(`/account/results/${secret.order}`, { do: "approve" })).status, page === 401 ? 401 : 405);
	}
	assert.doesNotMatch((await unlinked.see("/account")).text, /SECRET/);
	assert.doesNotMatch((await taken.see("/account")).text, /SECRET/);
	const list = (await only.see("/account")).text;
	assert.match(list, new RegExp(`/account/results/${secret.order}"`));
	assert.doesNotMatch(list, /\/account\/orders\//);
	// Nor is there a word about an order that isn't there at all.
	assert.deepEqual(await unlinked.see(`/account/orders/${secret.order}`), await unlinked.see("/account/orders/99999"));
	assert.equal(stored(), before);
});

test("the key of an order's private link is on no page of an account, and links go on working without one", async () => {
	const { db, sponsored, member, browser } = await server();
	const mine = await sponsored("Aster");
	for (const kind of ["order", "results"] as const) await setLink(db, mine.order, kind, true, ACTOR, now());
	const links = await linksOf(db, mine.order);
	const one = await member(mine.sponsor);
	for (const path of ["/account", `/account/orders/${mine.order}`, `/account/results/${mine.order}`]) {
		const { status, text } = await one.see(path);
		assert.equal(status, 200, path);
		assert.equal(text.includes(links.order as string), false, path);
		// The link to pass results on is there to be passed on, and only on the booking's own page.
		assert.equal(text.includes(links.results as string), path === `/account/orders/${mine.order}`, path);
	}
	assert.equal((await browser().see(`/order/${links.order}`)).status, 200);
	assert.equal((await browser().see(`/results/${links.results}`)).status, 200);
});

test("what a sponsor does signed in is what they do on the private page", async () => {
	const { sqlite, sponsored, member } = await server();
	const mine = await sponsored("Aster");
	const one = await member(mine.sponsor);
	const wrote = await one.send(`/account/orders/${mine.order}`, { ad: String(mine.creative), do: "write", words: "Can it say spring?" });
	assert.equal(wrote.status, 303);
	assert.match(wrote.headers.get("Location") ?? "", new RegExp(`^/account/orders/${mine.order}`));
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS many FROM ad_notes").get() as { many: number }).many, 1);
	// Another website can't send it for them.
	const forged = await one.send(`/account/orders/${mine.order}`, { ad: String(mine.creative), do: "write", words: "Forged" }, "https://evil.example");
	assert.equal(forged.status, 400);
	for (const what of ["out", "others", "drop"]) assert.equal((await one.send("/account", { do: what }, "https://evil.example")).status, 400);
	assert.equal((sqlite.prepare("SELECT COUNT(*) AS many FROM ad_notes").get() as { many: number }).many, 1);
	assert.equal((await one.see("/account")).status, 200);
});

test("a draft the operator still works on isn't there, and one the sponsor has to do something with is", async () => {
	const { db, sqlite, sponsored, member, orderValues } = await server();
	const mine = await sponsored("Aster");
	const one = await member(mine.sponsor);
	const draft = await add(db, "orders", { ...orderValues, sponsor_id: mine.sponsor, name: "Idea", starts: day(30), ends: day(40), status: "draft" });
	const house = await add(db, "orders", {
		...orderValues,
		sponsor_id: mine.sponsor,
		name: "Ours",
		kind: "house",
		starts: day(-1),
		ends: day(4),
		status: "authorized",
	});
	for (const order of [draft, house]) {
		assert.equal((await one.see(`/account/orders/${order}`)).status, 404);
		assert.equal((await one.see("/account")).text.includes(`/${order}"`), false);
	}
	asking(sqlite, draft);
	const only = await member(mine.sponsor, "results", "Only results");
	assert.equal((await only.see(`/account/results/${draft}`)).status, 404);
	assert.equal((await only.see("/account")).text.includes(`/${draft}"`), false);
	assert.equal((await one.see(`/account/orders/${draft}`)).status, 200);
});

test("a link makes one passkey, once, and for three days", async () => {
	const { db, sqlite, browser, sponsor } = await server();
	const id = await addAccount(db, { name: "Ana", sponsor, role: "order" }, ACTOR, now());
	const first = await invite(db, id, ACTOR, now());
	const link = await invite(db, id, ACTOR, now());
	assert.equal((await browser().see(`/account/new/${first}`)).status, 404, "a newer link takes its place");
	assert.equal(JSON.stringify(sqlite.prepare("SELECT * FROM account_invites").all()).includes(link), false, "it isn't kept as it is");

	const ana = browser();
	assert.equal((await ana.see(`/account/new/${link}`)).status, 200);
	assert.equal((await ana.see(`/account/new/${link}`)).status, 200, "looking at it uses nothing up");
	const [asked, again] = [await ana.key({ what: "new", link }), await browser().key({ what: "new", link })];
	const made = await ana.key({ what: "new", link, answer: new Device().make(asked) });
	assert.match(made.set, /^__Host-flight_account=[a-f0-9]{64}; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure$/);
	assert.equal((await ana.see("/account")).status, 200);
	const late = await browser().key({ what: "new", link, answer: new Device().make(again) });
	assert.equal(late.status, 403);
	assert.equal(late.set, "");
	assert.equal((await browser().see(`/account/new/${link}`)).status, 404);
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 1);
	assert.match(JSON.stringify(sqlite.prepare("SELECT * FROM alerts").all()), /Ana can sign in now/);

	const old = await invite(db, id, ACTOR, now() - INVITED - 1);
	assert.equal((await browser().see(`/account/new/${old}`)).status, 404);
	assert.equal((await browser().key({ what: "new", link: old })).status, 403);
});

test("a new link takes the place of a lost passkey, and signs out whoever has it", async () => {
	const { db, member, browser, sponsor } = await server();
	const thief = await member(sponsor);
	const link = await invite(db, thief.id, ACTOR, now());
	assert.equal((await thief.see("/account")).status, 200, "until the link is used, the old one works");
	const ana = browser();
	assert.equal((await ana.make(link)).done, true);
	assert.equal((await ana.see("/account")).status, 200);
	assert.equal((await thief.see("/account")).status, 401);
	assert.equal((await thief.enter(thief.device)).status, 403);
});

test("turning an account off locks out whoever got in, also once it is on again for its owner", async () => {
	const { db, sqlite, member, browser, sponsor } = await server();
	// Someone else used the link, so the only passkey is theirs.
	const thief = await member(sponsor);
	await setAccount(db, thief.id, false, ACTOR, now());
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 0);
	await setAccount(db, thief.id, true, ACTOR, now());
	assert.equal((await thief.see("/account")).status, 401);
	const link = await invite(db, thief.id, ACTOR, now());
	assert.equal((await thief.enter(thief.device)).status, 403, "while the owner's link waits, too");
	assert.equal((await browser().make(link)).done, true);
	assert.equal((await thief.enter(thief.device)).status, 403);
});

test("signing in takes the passkey itself, its owner, this address and a fresh question", async () => {
	const { member, browser, sponsor, sqlite } = await server();
	const { device } = await member(sponsor);
	const refused = async (change: (device: Device) => void, why: string) => {
		const copy = Object.assign(new Device(), device, { lies: {} });
		change(copy);
		const answer = await browser().enter(copy);
		assert.equal(answer.status, 403, why);
		assert.equal(answer.set, "", why);
	};
	await refused((one) => (one.keys = generateKeyPairSync("ec", { namedCurve: "P-256" })), "another key");
	await refused((one) => (one.id = randomBytes(16)), "a passkey nobody has");
	await refused((one) => (one.lies = { origin: "https://evil.example" }), "another website");
	await refused((one) => (one.lies = { host: "evil.example" }), "a passkey of another address");
	await refused((one) => (one.lies = { flags: 1 }), "nobody proved who they are to the device");
	await refused((one) => (one.lies = { type: "webauthn.create" }), "an answer to something else");

	const ana = browser();
	const asked = await ana.key({ what: "in" });
	const answer = device.get(asked);
	assert.equal((await ana.key({ what: "in", answer })).done, true);
	assert.equal((await browser().key({ what: "in", answer })).status, 403, "an answer counts once");
	const forged = { challenge: b64(Buffer.from(`${now() + 100}.${"a".repeat(32)}.${"b".repeat(64)}`)) };
	assert.equal((await browser().key({ what: "in", answer: device.get(forged) })).status, 403, "a question we never asked");
	// A question for signing in doesn't make a passkey, nor the other way round.
	const other = await ana.key({ what: "add" });
	assert.equal((await browser().key({ what: "in", answer: device.get(other) })).status, 403);
	assert.equal((await ana.key({ what: "add", answer: new Device().make(await ana.key({ what: "in" })) })).status, 403);
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 1);
	for (const broken of [
		null,
		5,
		"x",
		{},
		{ id: "x", response: {} },
		{ ...answer, id: "../x" },
		{ ...answer, response: { ...answer.response, signature: "%%%" } },
	])
		assert.equal((await browser().key({ what: "in", answer: broken })).status, 403);
});

test("the address for passkeys takes only this server's own pages", async () => {
	const { member, sponsor, ...rest } = await server();
	const one = await member(sponsor);
	assert.equal((await one.key({ what: "in" }, { Origin: "https://evil.example" })).status, 400);
	assert.equal((await one.key({ what: "in" }, { "Content-Type": "text/plain" })).status, 400);
	assert.equal((await one.key({ what: "x" })).status, 400);
	assert.equal((await one.ask("/account/key")).status, 405);
	const long = await one.key({ what: "in", answer: "x".repeat(30_000) });
	assert.equal(long.status, 400);
	rest.limit();
	assert.equal((await one.ask("/account")).status, 429);
});

test("one more passkey needs someone who just signed in, and an account keeps the one it is signed in with", async () => {
	const { sqlite, member, browser, sponsor } = await server();
	const ana = await member(sponsor);
	const phone = new Device();
	assert.equal((await ana.key({ what: "add", answer: phone.make(await ana.key({ what: "add" })) })).done, true);
	assert.match(JSON.stringify(sqlite.prepare("SELECT * FROM alerts").all()), /Another passkey for Ana/);
	const second = browser();
	assert.equal((await second.enter(phone)).done, true);
	assert.equal((await ana.send("/account", { do: "drop", passkey: b64(ana.device.id) })).status, 409);
	assert.equal((await ana.send("/account", { do: "drop", passkey: b64(phone.id) })).status, 303);
	assert.equal((await second.see("/account")).status, 401, "whoever came in with it is out");
	// An hour later, the same session changes nothing about how to get in.
	const asked = await ana.key({ what: "add" });
	sqlite.exec("UPDATE account_sessions SET at = at - 3600");
	assert.equal((await ana.key({ what: "add" })).status, 403);
	assert.equal((await ana.key({ what: "add", answer: new Device().make(asked) })).status, 403);
	assert.equal((await ana.send("/account", { do: "drop", passkey: b64(phone.id) })).status, 409);
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 1);
	assert.equal((await browser().key({ what: "add" })).status, 401);
});

test("nobody removes a passkey of another account", async () => {
	const { sqlite, member, sponsored } = await server();
	const [ana, ben] = [await member((await sponsored("Aster")).sponsor), await member((await sponsored("Birch")).sponsor, "order", "Ben")];
	await ana.send("/account", { do: "drop", passkey: b64(ben.device.id) });
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 2);
	assert.equal((await ben.see("/account")).status, 200);
	// Nor takes one over by making one with its name.
	const copy = Object.assign(new Device(), { id: ben.device.id });
	assert.equal((await ana.key({ what: "add", answer: copy.make(await ana.key({ what: "add" })) })).status, 403);
	assert.equal((await ben.enter(ben.device)).done, true);
});

test("a passkey whose key has a half that starts with a zero signs in too", async () => {
	const { db, browser, sponsor } = await server();
	for (const half of ["x", "y"] as const) {
		const device = new Device();
		while (Buffer.from(device.keys.publicKey.export({ format: "jwk" })[half] as string, "base64url")[0] !== 0)
			device.keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
		const id = await addAccount(db, { name: half, sponsor, role: "order" }, ACTOR, now());
		assert.equal((await browser().make(await invite(db, id, ACTOR, now()), device)).done, true);
		assert.equal((await browser().enter(device)).done, true, half);
	}
});

test("signing out works here, everywhere else, and after 30 days by itself", async () => {
	const { sqlite, member, browser, sponsor } = await server();
	const ana = await member(sponsor);
	const other = browser();
	await other.enter(ana.device);
	assert.equal((await ana.send("/account", { do: "others" })).status, 303);
	assert.equal((await other.see("/account")).status, 401);
	const copy = browser(ana.cookie());
	assert.equal((await ana.send("/account", { do: "out" })).status, 303);
	assert.equal(ana.cookie(), "");
	assert.equal((await copy.see("/account")).status, 401, "the session is over, not only its cookie");
	await other.enter(ana.device);
	assert.equal((await other.see("/account")).status, 200);
	sqlite.exec(`UPDATE account_sessions SET ends = ${now()}`);
	assert.equal((await other.see("/account")).status, 401);
});

test("without accounts there is no page to sign in on, and no passkey, link or session is kept as it is", async () => {
	const { sqlite, browser, member, sponsor } = await server();
	for (const path of ["/account", "/account/orders/1", `/account/new/${"a".repeat(64)}`]) assert.equal((await browser().see(path)).status, 404);
	const ana = await member(sponsor);
	const kept = JSON.stringify(
		["account_sessions", "account_invites", "account_passkeys", "account_answers"].map((name) => sqlite.prepare(`SELECT * FROM ${name}`).all()),
	);
	assert.equal(kept.includes(ana.cookie().split("=")[1]), false);
	const { text } = await browser().see("/account/orders/1");
	assert.match(text, /Sign in with a passkey/);
	const page = await browser().ask("/account");
	assert.match(page.headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
	assert.match(page.headers.get("Cache-Control") ?? "", /no-store/);
});

test("a pass to use a sponsor's pictures again ends with the account's link", async () => {
	const { db, sponsored, member } = await server();
	const [mine, other] = [await sponsored("Aster"), await sponsored("Birch")];
	const ana = await member(mine.sponsor);
	const { id } = ana;
	const session = await sessionOf(new Request(`${SERVER}/account`, { headers: { Cookie: ana.cookie() } }), db, now());
	assert.ok(session);
	const pass = await passFor(db, session, mine.order, now());
	assert.equal((await theirsBy(db, pass, now()))?.sponsor.name, "Aster");
	assert.equal(await theirsBy(db, pass.replace(`.${mine.order}.`, `.${other.order}.`), now()), null);
	assert.equal(await theirsBy(db, await passFor(db, session, other.order, now()), now()), null);
	assert.equal(await theirsBy(db, pass, now() + 3 * 3600), null);
	await linkSponsor(db, id, { sponsor: mine.sponsor, role: "results" }, ACTOR, now());
	assert.equal(await theirsBy(db, pass, now()), null);
	await linkSponsor(db, id, { sponsor: mine.sponsor, role: "order" }, ACTOR, now());
	assert.ok(await theirsBy(db, pass, now()));
	await ana.send("/account", { do: "out" });
	assert.equal(await theirsBy(db, pass, now()), null, "it ends with the session too");
});

test("an account goes with its sponsor's personal details, and one that also has others stays", async () => {
	const { db, sqlite, sponsored, member } = await server();
	const [one, two] = [await sponsored("Aster"), await sponsored("Birch")];
	const alone = await member(one.sponsor, "order", "Ana Alone");
	const agency = await member(one.sponsor, "order", "Agency");
	await linkSponsor(db, agency.id, { sponsor: two.sponsor, role: "order" }, ACTOR, now());
	await renameAccount(db, alone.id, { name: "Ana Again" }, ACTOR, now());
	await forget(db, one.sponsor, ACTOR, now());
	assert.equal((await alone.see("/account")).status, 401);
	assert.equal(sqlite.prepare("SELECT * FROM account_passkeys").all().length, 1);
	assert.doesNotMatch(JSON.stringify(sqlite.prepare("SELECT * FROM accounts").all()) + JSON.stringify(sqlite.prepare("SELECT * FROM changes").all()), /Ana/);
	const { text } = await agency.see("/account");
	assert.match(text, /Birch/);
	assert.doesNotMatch(text, /Aster/);

	const empty = await add(db, "sponsors", { name: "Clover" });
	await linkSponsor(db, agency.id, { sponsor: empty, role: "order" }, ACTOR, now());
	await remove(db, "sponsors", empty, ACTOR, now());
	assert.deepEqual(
		(await accountsOf(db, now()))[0].linked.map((each) => each.name),
		["Birch"],
	);
	assert.equal(sqlite.prepare("SELECT * FROM account_sponsors").all().length, 1);
});

test("an account nobody signed in to for a year is deleted", async () => {
	const { db, sqlite, member, sponsor } = await server();
	const { id } = await member(sponsor);
	await addAccount(db, { name: "Ben", sponsor, role: "order" }, ACTOR, now() - 364 * DAY);
	await tidyAccounts(db, now());
	assert.equal((await accountsOf(db, now())).length, 2);
	sqlite.exec(`UPDATE accounts SET used = ${now() - 366 * DAY}, at = ${now() - 400 * DAY} WHERE id = ${id}`);
	await tidyAccounts(db, now());
	assert.deepEqual(
		(await accountsOf(db, now())).map((one) => one.name),
		["Ben"],
	);
	for (const table of ["account_passkeys", "account_sessions"]) assert.equal(sqlite.prepare(`SELECT * FROM ${table}`).all().length, 0);
});

test("the admin makes an account, its link once, and says when a passkey is for another address", async () => {
	const { db, sqlite, sponsored, browser } = await server();
	const [one, two] = [await sponsored("Aster"), await sponsored("Birch")];
	sqlite.exec(
		"CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT); CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);",
	);
	Object.assign(bindings, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as {
		handler: (ctx: object) => Promise<{ blocks: { type: string; text?: string; code?: string }[]; toast?: { type: string; message: string } }>;
	};
	const send = (input: object, at = SERVER) =>
		route.handler({ input, user: { id: "ada", role: 50, email: "ada@example.com" }, request: new Request(`${at}/_emdash/api`) });
	const press = (action_id: string, value?: unknown, at?: string) => send({ type: "block_action", action_id, value }, at);
	const submit = (action_id: string, values: object) => send({ type: "form_submit", action_id, values });

	assert.match(JSON.stringify(await press("go:accounts", { view: "accounts" })), /Nobody has an account yet/);
	const wrong = await submit("account:new", { name: "", sponsor: String(one.sponsor), role: "results" });
	assert.equal(wrong.toast?.type, "error");
	assert.equal(wrong.blocks[0].text, "New account");
	assert.match(JSON.stringify(wrong.blocks), new RegExp(`"initial_value":"${one.sponsor}"`), "what was chosen stays");
	const added = await submit("account:new", { name: "Bright Media", sponsor: String(one.sponsor), role: "order" });
	assert.equal(added.toast?.type, "success");
	assert.equal(added.blocks[0].text, "Bright Media");
	assert.match(JSON.stringify(added.blocks), /Needs a link/);
	const { id } = (await accountsOf(db, now()))[0];
	await submit(`account-link:${id}`, { sponsor: String(two.sponsor), role: "results" });
	const shown = await press("account-invite", id);
	const link = shown.blocks.find((block) => block.type === "code")?.code ?? "";
	assert.match(link, /^https:\/\/ads\.example\/account\/new\/[a-f0-9]{64}$/);
	const later = JSON.stringify(await press("go:accounts", { view: "accounts", id }));
	assert.equal(later.includes(link), false, "it is shown once");
	assert.match(later, /Invited/);
	// Nor can an address of the admin make it say another one.
	assert.doesNotMatch(
		JSON.stringify(await press("go:accounts", { view: "accounts", id, given: { link: `${SERVER}/account/new/${"a".repeat(64)}` } })),
		/aaaaaaaa/,
	);
	const ana = browser();
	assert.equal((await ana.make(link.slice(-64))).done, true);
	assert.match(JSON.stringify(await press("go:accounts", { view: "accounts", id })), /Can sign in/);
	assert.match(JSON.stringify(await press("go:accounts", { view: "accounts", id }, "https://new.example")), /Passkeys made at ads\.example don’t work here/);
	assert.match(JSON.stringify(await press("go:sponsors", { view: "sponsors", id: one.sponsor })), /Bright Media/);

	await press("account-unlink", { id, sponsor: one.sponsor });
	assert.equal((await ana.see(`/account/orders/${one.order}`)).status, 404);
	await press("account-off", id);
	assert.equal((await ana.see("/account")).status, 404, "nobody has an account that is on");
	assert.equal((await press("account-invite", id)).toast?.type, "error");
	await press("account-on", id);
	assert.equal((await ana.see("/account")).status, 401, "turned on again, they sign in again");
	await press("account-delete", id);
	assert.deepEqual(await accountsOf(db, now()), []);
	assert.equal((await press("account-off", id)).toast?.type, "error");
});

test("an account's bookings come in pages, and it says whether there are earlier ones", async () => {
	const { db, member, sponsored } = await server();
	const { sponsor, order } = await sponsored("Contoso");
	const { id } = await member(sponsor);
	const values = (await db.prepare("SELECT starts, ends FROM orders WHERE id = ?").bind(order).first<{ starts: string; ends: string }>()) as object;
	const all = [order];
	for (let at = 0; at < 2; at++) all.unshift(await add(db, "orders", { sponsor_id: sponsor, kind: "paid", status: "authorized", ...values }));
	assert.deepEqual(await shownTo(db, id, 0, 2), { orders: all.slice(0, 2), more: true });
	assert.deepEqual(await shownTo(db, id, all[1], 2), { orders: all.slice(2), more: false });
	assert.deepEqual(await shownTo(db, id, 0, 3), { orders: all, more: false });
});

test("an account needs a name, and nothing is written about one that is gone", async () => {
	const { db, sqlite, sponsor } = await server();
	await assert.rejects(addAccount(db, { name: 7, sponsor, role: "order" }, ACTOR, now()), /Give it a name/);
	const logged = () => sqlite.prepare("SELECT COUNT(*) AS n FROM changes").get()?.n;
	const before = logged();
	await assert.rejects(unlinkSponsor(db, 99, sponsor, ACTOR, now()), /gone/);
	assert.equal(logged(), before);
});

test("a device that has a passkey says so when one more is made, and not when a link replaces it", async () => {
	const { db, member, sponsor } = await server();
	const { id, key, device } = await member(sponsor);
	const listed = (some: object) => ((some as { excludeCredentials?: { id: string }[] }).excludeCredentials ?? []).map((one) => one.id);
	assert.deepEqual(listed(await key({ what: "new", link: await invite(db, id, ACTOR, now()) })), []);
	assert.deepEqual(listed(await key({ what: "add" })), [device.id.toString("base64url")]);
});

test("an account needs a name, a sponsor who is there and something they may do", async () => {
	const { db, sponsor } = await server();
	const make = (values: Values) => addAccount(db, { name: "Ana", sponsor, role: "order", ...values }, ACTOR, now());
	await assert.rejects(make({ name: " " }), /Give it a name/);
	await assert.rejects(make({ sponsor: "" }), /Choose a sponsor/);
	await assert.rejects(make({ role: "owner" }), /Choose what they can do/);
	await assert.rejects(make({ sponsor: 999 }), /That sponsor is gone/);
	assert.equal((await accountsOf(db, now())).length, 0);
});
