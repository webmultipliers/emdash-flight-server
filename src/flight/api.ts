/**
 * The API: what other programs read and change here, with a key.
 *
 * A call is one of the MCP tools (tools.ts), over HTTP. So a program gets the
 * same records, checks and log as an AI app and the screens, and nothing here
 * reads or writes a record in a way of its own. What is here is who may ask:
 * a key says what its program may do, on which sites, whether it gets contact
 * details, and how often a day it can call.
 *
 * Only a key's hash is kept. It is read with every call, so one that is
 * replaced, turned off or deleted stops at once.
 */

import { failed } from "./failed.ts";
import { z } from "zod";

import { FORMATS } from "./creative.ts";
import { type Listed, naming } from "./load.ts";
import { ready } from "./schema.ts";
import { adOfChange, changes, inReach, type Job, limitedTo } from "./staff.ts";
import { type Actor, ONE, Problem, type Values } from "./store.ts";
import { hex } from "./tokens.ts";
import { run, TOOLS } from "./tools.ts";
import { type Desk, FIELDS } from "./tools/shared.ts";
import { VERSION } from "./updates.ts";

/** What a key lets its program do. Each includes the ones before it. */
export const MAY = {
	read: "Read only",
	draft: "Read, and book drafts",
	sell: "Read, sell and book",
	manage: "Read, sell, book and manage placements",
} as const;
export type May = keyof typeof MAY;
const RANK = Object.keys(MAY) as May[];
const isMay = (value: unknown): value is May => typeof value === "string" && Object.hasOwn(MAY, value);

export interface ApiKey {
	id: number;
	name: string;
	may: May;
	/** The IDs of its sites with commas between, or empty for every site. */
	sites: string;
	/** Whether it gets contact details, private links and what sponsors wrote. */
	people: number;
	/** The most calls in a day, and how many there were on the last one. Days are UTC's. */
	most: number;
	day: string;
	calls: number;
	enabled: number;
	/** When it was last used, in seconds, or 0. */
	used: number;
}
const COLUMNS = "id, name, may, sites, people, most, day, calls, enabled, used";

/** What every key starts with, so that one is known when it turns up somewhere it shouldn't. */
const PREFIX = "flight_";
/** The most keys. */
const MOST_KEYS = 20;
/** How many calls a day a key has unless someone says otherwise, and the most it can have. */
export const CALLS = { usual: 2000, most: 100_000 };
/** The longest body, in bytes: an HTML ad's code fits. */
export const MOST_SENT = 1_000_000;

const hashOf = async (key: string): Promise<string> => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
const newKey = (): string => PREFIX + hex(crypto.getRandomValues(new Uint8Array(24)).buffer);
const sitesOf = (one: Pick<ApiKey, "sites">): number[] => (one.sites === "" ? [] : one.sites.split(",").map(Number));
const utcDay = (now: number): string => new Date(now * 1000).toISOString().slice(0, 10);

/** Every key, the oldest first, without the key itself: nobody has that any more. */
export async function keysOf(db: D1Database): Promise<ApiKey[]> {
	await ready(db);
	return (await db.prepare(`SELECT ${COLUMNS} FROM api_keys ORDER BY id`).all<ApiKey>()).results;
}

async function find(db: D1Database, id: number): Promise<ApiKey> {
	const one = (await keysOf(db)).find((each) => each.id === id);
	if (!one) throw new Problem("That key is gone.");
	return one;
}

const logged = (db: D1Database, what: string, actor: Actor, now: number): D1PreparedStatement =>
	db.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'server', 0, ?)").bind(now, actor.name, actor.via, what);

/** Add a key, or change what one may do. A new one is in the answer, this once. */
export async function saveKey(db: D1Database, id: number | null, values: Values, actor: Actor, now: number): Promise<{ done: string; key?: string }> {
	await ready(db);
	const name = String(values.name ?? "").trim();
	if (name === "" || name.length > 60) throw new Problem("Give it a name of up to 60 characters, such as Booking form.");
	const others = await keysOf(db);
	// The log names a program by it.
	if (others.some((one) => one.id !== id && one.name.toLowerCase() === name.toLowerCase())) throw new Problem("Another key has that name.");
	const { may } = values;
	if (!isMay(may)) throw new Problem("Choose what it may do.");
	const most = Number(values.most ?? CALLS.usual);
	if (!Number.isInteger(most) || most < 1 || most > CALLS.most)
		throw new Problem(`The calls a day are a whole number from 1 to ${CALLS.most.toLocaleString("en-US")}.`);
	const { results: all } = await db.prepare("SELECT id, name FROM sites ORDER BY id").all<{ id: number; name: string }>();
	const ticked = (Array.isArray(values.sites) ? values.sites : []).map(Number);
	const chosen = all.filter((one) => ticked.includes(one.id));
	// With a single site the form doesn't ask. With none ticked it would be every site, so that has to be said.
	const every = all.length < 2 || values.all === true;
	if (!every && chosen.length === 0) throw new Problem("Choose its sites, or turn on every site.");
	const sites = every ? "" : chosen.map((one) => one.id).join(",");
	const people = values.people === true ? 1 : 0;
	const said = `${MAY[may]}, ${every ? "every site" : chosen.map((one) => one.name).join(", ")}, ${people ? "with" : "without"} contact details`;
	if (id !== null) {
		if (!others.some((one) => one.id === id)) throw new Problem("That key is gone.");
		await db.batch([
			db.prepare("UPDATE api_keys SET name = ?, may = ?, sites = ?, people = ?, most = ? WHERE id = ?").bind(name, may, sites, people, most, id),
			logged(db, `API key “${name}” changed: ${said}`, actor, now),
		]);
		return { done: "Saved. It works from its next call." };
	}
	if (others.length >= MOST_KEYS) throw new Problem(`There can be ${MOST_KEYS} keys. Delete one first.`);
	const key = newKey();
	await db.batch([
		db.prepare("INSERT INTO api_keys (name, hash, may, sites, people, most) VALUES (?, ?, ?, ?, ?, ?)").bind(name, await hashOf(key), may, sites, people, most),
		logged(db, `API key “${name}” added: ${said}`, actor, now),
	]);
	return { done: "The key is ready to copy.", key };
}

/** Give a program a new key. The one it had stops at once. */
export async function renewKey(db: D1Database, id: number, actor: Actor, now: number): Promise<{ done: string; key: string }> {
	const { name } = await find(db, id);
	const key = newKey();
	await db.batch([db.prepare("UPDATE api_keys SET hash = ? WHERE id = ?").bind(await hashOf(key), id), logged(db, `API key “${name}” replaced`, actor, now)]);
	return { done: "The new key is ready to copy. The old one no longer works.", key };
}

export async function setKey(db: D1Database, id: number, on: boolean, actor: Actor, now: number): Promise<string> {
	const { name } = await find(db, id);
	await db.batch([
		db.prepare("UPDATE api_keys SET enabled = ? WHERE id = ?").bind(Number(on), id),
		logged(db, `API key “${name}” turned ${on ? "on" : "off"}`, actor, now),
	]);
	return on ? "The key works again." : "The key no longer works.";
}

export async function dropKey(db: D1Database, id: number, actor: Actor, now: number): Promise<string> {
	const { name } = await find(db, id);
	await db.batch([db.prepare("DELETE FROM api_keys WHERE id = ?").bind(id), logged(db, `API key “${name}” deleted`, actor, now)]);
	return "Deleted. The key no longer works.";
}

/** The key a program sent, and one more call of its day. One statement does both, so two calls at once can't share the last one. */
async function open(db: D1Database, sent: string, now: number): Promise<ApiKey | "unknown" | "full"> {
	await ready(db);
	const hash = await hashOf(sent);
	const today = utcDay(now);
	const found = await db
		.prepare(
			`UPDATE api_keys SET calls = CASE WHEN day = ?2 THEN calls + 1 ELSE 1 END, day = ?2, used = ?3
			WHERE hash = ?1 AND enabled = 1 AND (day <> ?2 OR calls < most) RETURNING ${COLUMNS}`,
		)
		.bind(hash, today, now)
		.first<ApiKey>();
	if (found) return found;
	return (await db.prepare("SELECT 1 FROM api_keys WHERE hash = ? AND enabled = 1").bind(hash).first()) ? "full" : "unknown";
}

type Sent = Record<string, unknown>;
type About = [Listed, number][];

interface Call {
	/** What it does, for whoever writes the program. */
	says: string;
	least: May;
	/** Whether it is about people, so only a key with contact details has it. */
	people?: boolean;
	/** Whether it changes nothing it is asked about, so that only what is read has to be of the key's sites. */
	reads?: boolean;
	/** Whether it is about something that has no sites, so it takes a key for every site. */
	every?: boolean;
	/** The records it changes. */
	about?: (sent: Sent) => About;
}

const one =
	(table: Listed, name: string) =>
	(sent: Sent): About =>
		typeof sent[name] === "number" ? [[table, sent[name]]] : [];
const kindOf = (sent: Sent): About => (typeof sent.id === "number" ? [[sent.kind as Listed, sent.id]] : []);

/** What there is. The names are the tools' own, and only grow: programs call them. */
export const CALLS_OF: Record<string, Call> = {
	overview: {
		least: "read",
		reads: true,
		says: "The sites, emails and placements with their IDs, the flights that are live, those that should run and don’t, and how much waits for the operator.",
	},
	list: {
		least: "read",
		reads: true,
		says: "The records of one kind, 200 on a page, with their IDs and fields. total says how many there are.",
	},
	get: {
		least: "read",
		reads: true,
		says: "One record with its latest changes, and what belongs to it, such as an order’s flights or a flight’s results by day.",
	},
	report: {
		least: "read",
		reads: true,
		says: "Results for some days: what was served, seen and clicked, whether each booking got the share it was sold, and what orders are worth. Without days, this month so far.",
	},
	inventory: { least: "read", reads: true, says: "What every placement has left to sell, this month and the next." },
	availability: { least: "read", reads: true, says: "The days on which a placement can’t give an ad what it would be sold, and who has them." },
	test_request: { least: "read", reads: true, says: "Ask for an ad as a page would, and get why each flight wins or loses. Nothing is counted." },
	images: {
		least: "read",
		reads: true,
		every: true,
		says: "The pictures, films and recordings that ads can use, by key. The media library has no sites, so it takes a key for every site.",
	},
	requests: { least: "read", reads: true, says: "What sponsors asked for on a site’s own page, the ones that wait for an answer first. Strangers wrote them." },
	quote: { least: "read", reads: true, says: "What a package costs from a day on, rule by rule, as a sponsor would read it. Nothing is kept." },
	find: { least: "read", reads: true, says: "Find any record by a few words or its number, whatever its kind." },
	deals: { least: "read", reads: true, says: "Where each deal stands, and what waits for the operator." },
	server: {
		least: "read",
		reads: true,
		every: true,
		says: "How the server is: its version, how much of its Cloudflare plan it used, and jobs that stopped. It takes a key for every site.",
	},
	activity: { least: "read", reads: true, says: "What was changed here, and through what, the latest first." },
	website_code: {
		least: "read",
		reads: true,
		says: "What to put on a website or in an email: the script, the slots, the tags and the site’s public addresses.",
	},
	check_page: { least: "sell", reads: true, says: "Open one page of a site, and get what is wrong with its script and slots, and its topics." },
	try_change: { least: "read", reads: true, says: "How a day that is over would have been split with another booking or share. Nothing is changed." },
	book: {
		least: "draft",
		says: "Book an ad in some placements, as a draft that doesn’t run until someone authorizes its order. The same booking name gives the same order again, so it is safe to repeat.",
		about: () => [],
	},
	renew: {
		least: "draft",
		says: "Copy an order to new days, as a draft. The same order and first day give the same draft again, so it is safe to repeat.",
		about: one("orders", "order_id"),
	},
	save: { least: "sell", says: "Add a record, or change some fields of one. It can put an ad live, or stop it.", about: kindOf },
	pause: {
		least: "sell",
		says: "Pause an order, or every order of a sponsor, everywhere and at once. With resume, let them run again.",
		about: (sent) => [...one("orders", "order_id")(sent), ...one("sponsors", "sponsor_id")(sent)],
	},
	record_payment: {
		least: "sell",
		says: "Record that money came in for an order, or went back. No money moves. The same payment again within a few minutes is refused.",
		about: one("orders", "order_id"),
	},
	credit: {
		least: "sell",
		says: "A sponsor’s credit: look at it, give some, use it on an order, put it back or end it. It is never money.",
		about: (sent) => [...one("orders", "order_id")(sent), ...one("sponsors", "sponsor_id")(sent)],
	},
	invoice: {
		least: "sell",
		says: "An order’s invoices and credit notes: look at them, write the next one, or correct one. None can be changed or deleted.",
		about: one("orders", "order_id"),
	},
	answer_request: {
		least: "sell",
		says: "Book a sponsor’s request as a draft, decline it, or delete it. The sponsor sees the answer on their page.",
		about: (sent) => [
			...one("requests", "request_id")(sent),
			...one("sponsors", "sponsor_id")(sent),
			...[...((sent.decline_offers ?? []) as number[]), ...((sent.also ?? []) as number[])].map((id): About[number] => ["requests", id]),
		],
	},
	answer_change: { least: "sell", says: "Use a change to an ad that its sponsor asked for, or leave the ad as it is. The sponsor reads the reply." },
	answer_order_change: {
		least: "sell",
		says: "Make a change to a running order that its sponsor asked for, or leave the order as it is. The sponsor reads the reply.",
		about: one("orders", "order_id"),
	},
	preview_link: {
		least: "sell",
		says: "Make a link that shows an ad in place on a page of the website, for two weeks.",
		about: one("creatives", "creative_id"),
	},
	archive: { least: "sell", says: "Put away an order, a sponsor or a creative that is over, or bring one back.", about: kindOf },
	delete: { least: "sell", says: "Delete a record for good. One that is in use or was counted is kept, and the answer says so.", about: kindOf },
	emails: { least: "read", reads: true, people: true, says: "Emails to sponsors, the ones that wait for the operator first." },
	answer_email: {
		least: "sell",
		people: true,
		says: "Send an email that waits for the operator, or leave it out. It goes to a real person.",
		about: one("letters", "email_id"),
	},
	order_link: {
		least: "sell",
		people: true,
		says: "Replace one of an order’s two private links or its address for sales, or turn it off.",
		about: one("orders", "order_id"),
	},
	proposal: {
		least: "sell",
		people: true,
		says: "Write a proposal for one sponsor from a package or a draft order, or change its link. The answer has the link to send.",
		about: (sent) => [...one("orders", "order_id")(sent), ...one("packages", "package_id")(sent)],
	},
	agreement: {
		least: "sell",
		people: true,
		says: "Ask an order’s sponsor to accept its insertion order on their page, or stop asking.",
		about: one("orders", "order_id"),
	},
	public_results: {
		least: "sell",
		says: "Ask the sponsor of an order that is over to agree to a public page of its results, or take that page down.",
		about: one("orders", "order_id"),
	},
	prospect: {
		least: "sell",
		people: true,
		says: "Note that you were in touch with a prospect, or make them a sponsor.",
		about: one("prospects", "prospect_id"),
	},
	waiting_list: { least: "read", reads: true, people: true, says: "Who waits for days that are taken, and whose days are free now." },
	answer_waiting: {
		least: "sell",
		people: true,
		says: "Note that someone on the waiting list was offered their days, or take some off the list.",
	},
	templates: { least: "sell", reads: true, every: true, says: "The templates, what one fills in, or a file of them. It takes a key for every site." },
	change_templates: { least: "sell", every: true, says: "Keep a record as a template, change one or delete one. It takes a key for every site." },
	write_to_sponsor: {
		least: "sell",
		people: true,
		says: "Write under an ad, for its sponsor to read on their page. It can’t be taken back.",
		about: one("creatives", "creative_id"),
	},
	coupon_redeemed: {
		least: "sell",
		says: "Note how often a coupon was redeemed so far, in place of the number before.",
		about: one("creatives", "creative_id"),
	},
	take_pictures: {
		least: "sell",
		people: true,
		says: "Copy pictures a sponsor keeps on their page to the media library, so that ads can use them.",
		about: one("sponsors", "sponsor_id"),
	},
	html_ad: { least: "sell", says: "Give an HTML ad its page and the files it loads, as text or base64.", about: one("creatives", "creative_id") },
	check_links: { least: "sell", says: "Whether an ad’s links open, or note that one works.", about: one("creatives", "creative_id") },
	own_ad: { least: "sell", says: "Put an “Advertise here” ad in a placement, wherever nobody bought it.", about: one("placements", "placement_id") },
	pick_spot: {
		least: "manage",
		says: "Make a link to choose a placement’s spot by clicking on the website, and get what was clicked. A person approves it.",
		about: one("placements", "placement_id"),
	},
	move_booking: { least: "sell", says: "Give a flight other days, and its order with it where it has to.", about: one("flights", "flight_id") },
	change_many: {
		least: "sell",
		says: "One change to up to 100 records, first to see what each becomes, and then for real.",
		about: (sent) => ((sent.ids ?? []) as number[]).map((id): About[number] => [sent.kind as Listed, id]),
	},
	order_prices: { least: "sell", says: "Split an order’s price into parts to pay, or say what each of its lines costs.", about: one("orders", "order_id") },
	remove_payment: { least: "sell", says: "Take away a payment that was typed by mistake. One from Stripe can’t be.", about: one("orders", "order_id") },
	set_aside: {
		least: "manage",
		says: "Views that were flagged because they don’t look like readers: look at them, take some out of the counts, or say that they were readers.",
	},
	own_numbers: { least: "sell", says: "Numbers of your own on an order’s results: look at them, add, change or remove one.", about: one("orders", "order_id") },
	notes: {
		least: "sell",
		people: true,
		says: "Notes on a record for whoever works here: read them, write one, or say that one is dealt with.",
		about: kindOf,
	},
	guide: { least: "read", reads: true, says: "The server’s own guides, page by page, as text." },
};

/** The tools that no key gets, and why. Each is an administrator's, and a key is less than that. */
export const NO_CALL: Record<string, string> = {
	drop_tags: "It changes the placements of every site at once.",
	add_topics: "It changes a site.",
	archive_old: "It changes orders of every site at once.",
	accounting: "It is about the money of every site.",
	settings: "It is about the server itself.",
	traffic_quality: "It decides what counts on every website.",
	connections: "It decides who else gets the records.",
	import_bookings: "It adds records of every kind at once.",
	leave_for_revive: "It holds every record.",
};

/** The kinds of record a key reads, or changes. A site or an email is an administrator’s, so no key changes one. A prospect never asked to be here, so all of it is a contact detail. */
const KINDS = Object.keys(FIELDS) as (keyof typeof FIELDS)[];
function kindsFor(name: string, { may, people }: Pick<ApiKey, "may" | "people">): string[] | null {
	const its = KINDS.filter((table) => people === 1 || table !== "prospects");
	if (name === "list" || name === "get") return its;
	if (name === "save" || name === "delete") return its.filter((table) => changes(may as Job, table));
	return null;
}

/** What a call takes from a key. A name it doesn’t have is refused, so that a typing mistake is no silent difference. */
function inputOf(name: string, key: Pick<ApiKey, "may" | "people">): z.ZodObject {
	const { input } = TOOLS[name];
	const kinds = kindsFor(name, key);
	return (kinds ? input.extend({ kind: z.enum(kinds as [string, ...string[]]) }) : input).strict();
}

const has = (key: ApiKey, name: string): boolean =>
	Object.hasOwn(CALLS_OF, name) &&
	RANK.indexOf(key.may) >= RANK.indexOf(CALLS_OF[name].least) &&
	(key.people === 1 || !CALLS_OF[name].people) &&
	!(CALLS_OF[name].every && key.sites !== "");

/** What is about people in each kind of record: whom to write to, and what the operator noted about them. */
const PERSONAL: Record<string, string[]> = {
	sponsors: ["contact", "billing", "notes", "facts"],
	orders: ["facts"],
	creatives: ["facts"],
	codes: ["note"],
	sites: ["reply_to", "business", "pay_to"],
	emails: ["reply_to", "business", "pay_to"],
};

/** What is changed that names people, or repeats what is left out of its record. */
const IN_PEOPLE = ["staff", "account", "waiting", "prospect", "site", "email", "code", "server"];

/** An answer without contact details, private links, what sponsors wrote and who works here. */
export function impersonal(name: string, answer: Sent): Sent {
	const without = (some: unknown, names: string[]) => Object.fromEntries(Object.entries(some as Sent).filter(([each]) => !names.includes(each)));
	const NEVER = ["private_link", "signed_by", "receipt"];
	const walk = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(walk);
		if (typeof value !== "object" || value === null) return value;
		const { kind, fields } = value as { kind?: unknown; fields?: unknown };
		const its = typeof kind === "string" && typeof fields === "object" ? { ...value, fields: without(fields, PERSONAL[kind] ?? []) } : value;
		return Object.fromEntries(
			Object.entries(its)
				.filter(([each]) => !NEVER.includes(each))
				.map(([each, inside]) => [each, walk(inside)]),
		);
	};
	const said = walk(answer) as Sent;
	const kind = (said.record as { kind?: string } | undefined)?.kind ?? "";
	// The log of these repeats what is left out of them.
	const repeats = ["sites", "emails", "codes"].includes(kind);
	if (Array.isArray(said.changes)) said.changes = said.changes.map((each) => without(each, ["actor", ...(repeats ? ["what"] : [])]));
	if (repeats && "changed" in said) said.changed = "Saved.";
	if (name === "get") delete said.links;
	if (said.sponsor_said) {
		const { changes_waiting: waits, ...rest } = said.sponsor_said as { changes_waiting: Sent[] };
		said.sponsor_said = { ...without(rest, ["talk"]), changes_waiting: waits.map((each) => without(each, ["note"])) };
	}
	if (Array.isArray(said.documents)) said.documents = said.documents.map((each) => without(each, ["link"]));
	const OF_REQUEST = ["email", "note", "brief", "reply", "agreed"];
	for (const list of ["requests", "other_offers"])
		if (Array.isArray(said[list])) said[list] = (said[list] as unknown[]).map((each) => without(each, OF_REQUEST));
	if (said.request) said.request = without(said.request, OF_REQUEST);
	if (said.agreement) said.agreement = without(said.agreement, ["asked", "accepted"]);
	// A prospect never asked to be here.
	if (name === "deals") said.deals = (said.deals as Sent[]).filter((each) => !("prospect_id" in each));
	if (name === "find") said.found = (said.found as Sent[]).filter((each) => each.kind !== "prospects");
	if (name === "activity")
		said.changes = (said.changes as Sent[]).filter((each) => !IN_PEOPLE.includes(each.about as string)).map((each) => without(each, ["who"]));
	return said;
}

/** Refuse what a key’s sites and contact details don’t include, before anything is done. */
async function permit(db: D1Database, key: ApiKey, sites: number[] | undefined, name: string, sent: Sent, now: number): Promise<void> {
	const fields = (name === "save" ? sent.fields : sent) as Sent;
	if (name === "save" && key.people === 0) {
		const odd = Object.keys(fields).find((each) => PERSONAL[sent.kind as string]?.includes(each));
		if (odd) throw new Problem(`This key has no contact details, so it can’t change “${odd}”.`);
	}
	const call = CALLS_OF[name];
	if (!sites || call.reads) return;
	const about = call.about?.(sent) ?? [];
	if (name === "answer_change") {
		for (const id of [sent.change_id, ...(sent.also as number[])]) {
			about.push(["creatives", await adOfChange(db, id)]);
		}
	}
	// Another picture goes in the ad itself, wherever that shows.
	if (name === "answer_order_change") {
		const change = await db
			.prepare("SELECT creative_id FROM order_changes WHERE id = ? AND order_id = ? AND kind = 'picture'")
			.bind(sent.change_id, sent.order_id)
			.first<{ creative_id: number }>();
		if (change) about.push(["creatives", change.creative_id]);
	}
	await inReach(db, sites, about, naming(fields), now);
}

/** What this key can call, and what it is. */
const greeting = (key: ApiKey, server: string) => ({
	server,
	version: VERSION,
	key: {
		...{ name: key.name, may: key.may, sites: key.sites === "" ? "every site" : sitesOf(key), contact_details: key.people === 1 },
		...{ calls_today: key.calls, calls_a_day: key.most },
	},
	calls: Object.entries(CALLS_OF)
		.filter(([name]) => has(key, name))
		.map(([name, { says }]) => ({ call: `POST ${server}/api/v1/${name}`, says })),
	description: `${server}/api/v1/openapi.json`,
});

/** The fields of each kind of record, in words. */
const fieldsOf = (kinds: string[]): string =>
	kinds
		.map((table) => {
			const each = Object.entries(FIELDS[table as keyof typeof FIELDS]).map(([name, about]) => (about ? `- \`${name}\`: ${about}` : `- \`${name}\``));
			return `**${table}** (a ${ONE[table as keyof typeof ONE]})\n${each.join("\n")}`;
		})
		.join("\n\n");

/** This very server’s API as an OpenAPI document: only what this key can call, with its own sites and placements. */
async function described(db: D1Database, key: ApiKey, sites: number[] | undefined, server: string) {
	const { results } = await db
		.prepare(
			`SELECT s.id AS site_id, s.name AS site, s.channel, p.id, p.name, p.formats FROM sites s LEFT JOIN placements p ON p.site_id = s.id
			WHERE ?1 IS NULL OR s.id IN (SELECT value FROM json_each(?1)) ORDER BY s.id, p.id LIMIT 200`,
		)
		.bind(sites ? JSON.stringify(sites) : null)
		.all<{ site_id: number; site: string; channel: string; id: number | null; name: string; formats: string }>();
	const here = [...new Set(results.map((each) => each.site_id))].map((id) => {
		const its = results.filter((each) => each.site_id === id);
		const spots = its
			.filter((each) => each.id !== null)
			.map(
				(each) =>
					`  - placement ${each.id}: ${each.name} (${each.formats
						.split(/[\s,]+/)
						.map((one) => FORMATS[one as keyof typeof FORMATS] ?? one)
						.join(", ")})`,
			);
		return [`- ${its[0].channel === "email" ? "email" : "site"} ${id}: ${its[0].site}`, ...spots].join("\n");
	});
	const refusal = (description: string) => ({ description, content: { "application/json": { schema: { $ref: "#/components/schemas/Refusal" } } } });
	return {
		openapi: "3.1.0",
		info: {
			title: `The ad server at ${new URL(server).hostname}`,
			version: VERSION,
			description: `What the key “${key.name}” can call. Its sites and placements:\n\n${here.join("\n") || "None yet."}`,
		},
		servers: [{ url: `${server}/api/v1` }],
		security: [{ key: [] }],
		paths: Object.fromEntries(
			Object.entries(CALLS_OF)
				.filter(([name]) => has(key, name))
				.map(([name, { says }]) => [
					`/${name}`,
					{
						post: {
							operationId: name,
							summary: says.split(/[.:]/)[0],
							description: name === "save" ? `${says}\n\nThe fields of each kind:\n\n${fieldsOf(kindsFor(name, key) ?? [])}` : says,
							requestBody: {
								required: TOOLS[name].input.safeParse({}).success === false,
								content: { "application/json": { schema: { ...z.toJSONSchema(inputOf(name, key), { io: "input" }), $schema: undefined } } },
							},
							responses: {
								200: { description: "What was read or done", content: { "application/json": { schema: { type: "object" } } } },
								401: refusal("The key is wrong, or was turned off or replaced"),
								403: refusal("The key doesn’t include this"),
								422: refusal("Something in what was sent has to be put right. Nothing was changed"),
								429: refusal("Too many calls. Retry-After says when to go on, in seconds"),
								503: refusal("Something went wrong here"),
							},
						},
					},
				]),
		),
		components: {
			securitySchemes: { key: { type: "http", scheme: "bearer" } },
			schemas: { Refusal: { type: "object", properties: { error: { type: "string" } }, required: ["error"] } },
		},
	};
}

export interface Asking {
	db: D1Database;
	library: D1Database;
	bucket: R2Bucket;
	server: () => Promise<string>;
	now: number;
	/** Whether whoever sends this, or this key, asks too often. */
	sender: () => Promise<boolean>;
	flooded: (key: number) => Promise<boolean>;
	/** The body as it was sent, or null when it is too long. */
	body: () => Promise<Uint8Array | null>;
}

/** Answer a program. */
export async function api(request: Request, path: string, { db, library, bucket, server, now, sender, flooded, body }: Asking): Promise<Response> {
	// No header lets a web page read this: a key in a page would be everyone's.
	const say = (status: number, answer: object, more: Record<string, string> = {}) =>
		Response.json(answer, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...more } });
	const refuse = (status: number, error: string, more?: Record<string, string>) => say(status, { error }, more);
	try {
		if (await sender()) return refuse(429, "Too many calls. Try again in a minute.", { "Retry-After": "60" });
		const [, sent = ""] = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "") ?? [];
		const wrong = () =>
			refuse(401, "Send a key that works in the Authorization header, as Bearer and the key. An administrator makes one under Integrations.", {
				"WWW-Authenticate": "Bearer",
			});
		if (!sent.startsWith(PREFIX) || sent.length > 100) return wrong();
		const key = await open(db, sent, now);
		if (key === "unknown") return wrong();
		if (key === "full")
			return refuse(429, "This key has used all its calls for today. The day ends at midnight UTC.", { "Retry-After": String(86400 - (now % 86400)) });
		if (await flooded(key.id)) return refuse(429, "Too many calls. Try again in a minute.", { "Retry-After": "60" });

		const sites = key.sites === "" ? undefined : await limitedTo(db, sitesOf(key));
		const reading = path === "" || path === "openapi.json";
		if (!reading && !Object.hasOwn(CALLS_OF, path))
			return refuse(404, `There is no call “${path.slice(0, 40)}”. ${await server()}/api/v1/ has the ones there are.`);
		if (request.method !== (reading ? "GET" : "POST")) return refuse(405, `Use ${reading ? "GET" : "POST"}.`, { Allow: reading ? "GET" : "POST" });
		if (path === "") return say(200, greeting(key, await server()));
		if (path === "openapi.json") return say(200, await described(db, key, sites, await server()));
		if (!has(key, path)) return refuse(403, "This key doesn’t include that. An administrator can change what it may do under Integrations.");

		const bytes = await body();
		if (!bytes) return refuse(413, `Send at most ${MOST_SENT.toLocaleString("en-US")} bytes.`);
		let typed: unknown = {};
		try {
			const text = new TextDecoder().decode(bytes).trim();
			if (text !== "") typed = JSON.parse(text);
		} catch {
			return refuse(400, "Send JSON.");
		}
		const read = inputOf(path, key).safeParse(typed);
		if (!read.success) return refuse(422, read.error.issues.map((each) => [each.path.join("."), each.message].filter(Boolean).join(": ")).join(" "));
		const desk: Desk = { db, library, bucket, server: await server(), actor: { name: key.name, via: "api", sites }, now };
		try {
			await permit(db, key, sites, path, read.data as Sent, now);
		} catch (error) {
			if (error instanceof Problem) return refuse(422, error.message);
			throw error;
		}
		const answer = (await run(path, desk, read.data)) as Sent;
		if (typeof answer.error === "string") return refuse(422, answer.error);
		return say(200, key.people === 1 ? answer : impersonal(path, answer));
	} catch (error) {
		failed(error);
		return refuse(503, "Something went wrong. Try again in a few minutes.", { "Retry-After": "300" });
	}
}
