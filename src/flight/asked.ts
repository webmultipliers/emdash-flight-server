/**
 * What AI apps asked this server for: each tool one called, with what was sent,
 * for whom, from which app and what came of it. It is for an audit, so a
 * question that only read something is in it too, and one that never got its
 * answer. EmDash keeps a log of its own, without what was sent and without its
 * own tools. This one is kept as a question arrives (src/middleware.ts), and
 * shows EmDash's for the time before it.
 *
 * What someone typed is kept only under the names in KEPT, which hold no
 * contact details, letters or secrets. Any other word is left out, so that a
 * new field is private until someone says otherwise.
 */

import { ready } from "./schema.ts";

/** Where an AI app sends its questions. EmDash answers there. */
export const ASKED_AT = "/_emdash/api/mcp";
/** How long a question is kept, in days. */
export const KEPT_FOR = 180;
/** After how many seconds one without an answer has none. A Worker can't take that long. */
const LOST = 300;

const PAGE = 50;
/** How far back one look reads, so that a rare one doesn't read the whole log. */
const REACH = 2000;
/** The most of a question that is read, in bytes. A file is longer, and is never kept. */
const MOST_READ = 256_000;
/** From this length on, an answer is only searched for whether it failed. One that did is short. */
const LONG_ANSWER = 20_000;
/** The most that is kept of a value, of a list, and of everything that was sent. */
const [MOST_WORDS, MOST_ITEMS, MOST_SENT] = [200, 50, 8000];
const LEFT_OUT = "(left out)";

const split = (names: string): Set<string> => new Set(names.trim().split(/\s+/));

/** The fields whose words are kept, in any tool. `tests/asked.test.ts` fails for a tool's field that is in neither of the two lists. */
export const KEPT = split(`
	kind do action show sort only tag search from to what link locale collection status slug id
	page pages except_pages targeting country region city clock language consent countries regions cities languages devices weekdays sources hours data
	booking sponsor name day starts ends offers_until held_until uses due reference first month
	amount currency price pays trade trade_value payment parts deposit percent tax tax_label part
	title desc ctatext sponsored alt img dark icon size sizes format formats url website source number label value code categories
	who key domains time_zone enabled selling listing timing logo share_image color address waits goals utm
	selector position height fill_1 fill_2 fill_3 autoplay thanks placements network choose about more voice share tier seasons bundle history
	stops holds tries try_page styled chase chase_tell invoice_first renew_days changing voice_least voice_most pause_most prepaid days post_price
	rate rises early_percent early_days pictures packages wide touched listed tags ad_due shares turns goal reach device how from_page
	site_id package_id sponsor_id order_id creative_id placement_id template_id
	campaign reports whole post coupon coupon_ends stretches counts_to after silent companies film captions
	hosting automated blocked networks agents trusted day_most placement_hour network_hour click_after judging sure flagged emails
	plan program payments dates balances income credits received taxed item covers
`);

/** What is never kept, with everything in it, because it is about a person, is a letter or a contract, is a file, or lets someone in. */
export const PRIVATE = split(`
	addresses contact billing notes facts note reply reply_to text subject words said next why terms business publisher pay_to pay_url
	political notice for_person base64 file html answers spoken cards answer pitch labels styles invoice_prefix letters
	password secret token
`);
/** The same for one tool, where the name is harmless elsewhere. */
const PRIVATE_IN = split("agreement.sponsor connections.url connections.name answer_email.to");

/** Whether a field's words are kept. */
export const isKept = (tool: string, field: string): boolean => KEPT.has(field) && !PRIVATE_IN.has(`${tool}.${field}`);
const isPrivate = (tool: string, field: string): boolean => PRIVATE.has(field) || PRIVATE_IN.has(`${tool}.${field}`);

/** A value that may be kept, without the addresses of people and what a link carries, and not longer than it has to be. */
export function tidy(words: string, most = MOST_WORDS): string {
	const clean = words.replace(/[^\s@<>"“(]+@[^\s@>"”)]+\.[^\s@>"”).,]+/g, "(an email address)").replace(/(https?:\/\/[^\s?#"]+)[?#][^\s"]*/g, "$1?…");
	return clean.length > most ? `${clean.slice(0, most)}… (${clean.length.toLocaleString("en-US")} letters)` : clean;
}

/** What was sent to a tool, as it is kept. */
export function shown(tool: string, sent: unknown): string {
	const name = tool.replace(/^flight__/, "");
	const walk = (value: unknown, field: string, depth: number): unknown => {
		if (value === null || value === undefined || value === "" || typeof value === "boolean") return value;
		if (isPrivate(name, field)) return LEFT_OUT;
		if (typeof value === "number") return value;
		if (typeof value === "string") return isKept(name, field) ? tidy(value) : LEFT_OUT;
		if (depth > 6) return LEFT_OUT;
		if (Array.isArray(value)) {
			const some = value.slice(0, MOST_ITEMS).map((one) => walk(one, field, depth + 1));
			return value.length > MOST_ITEMS ? [...some, `… (${value.length.toLocaleString("en-US")} in all)`] : some;
		}
		return Object.fromEntries(
			Object.entries(value)
				.slice(0, MOST_ITEMS * 2)
				.map(([each, inside]) => [tidy(each, 60), walk(inside, each, depth + 1)]),
		);
	};
	const kept = JSON.stringify(walk(sent ?? {}, "", 0));
	return kept.length > MOST_SENT
		? JSON.stringify({
				fields: Object.keys(sent as object)
					.join(", ")
					.slice(0, MOST_WORDS),
				more: "(too long to keep)",
			})
		: kept;
}

/** One tool that is asked for, in a message of an app. */
export interface Call {
	id: unknown;
	tool: string;
	sent: string;
}

const toolOf = (name: unknown): string => String(name ?? "").slice(0, 100);

/** The tools a message asks for. Most messages of an app ask for none. */
export function callsIn(body: string, whole = true): Call[] {
	if (!body.includes('"tools/call"')) return [];
	// Of a file only the beginning is read, which says which tool it is for.
	if (!whole) return [{ id: null, tool: toolOf(/"name"\s*:\s*"([\w-]+)"/.exec(body)?.[1]), sent: JSON.stringify({ more: "(too long to keep)" }) }];
	try {
		const said: unknown = JSON.parse(body);
		return (Array.isArray(said) ? said : [said])
			.filter((one) => one?.method === "tools/call")
			.map(({ id, params }) => ({ id: id ?? null, tool: toolOf(params?.name), sent: shown(toolOf(params?.name), params?.arguments) }));
	} catch {
		// EmDash refuses it as well.
		return [];
	}
}

/** What came of a question: it was answered, Flight said what has to be put right, EmDash didn't let it, or it went wrong. */
export type Came = "done" | "refused" | "denied" | "failed";
interface End {
	came: Came;
	said: string;
}

const DENIED = ["INSUFFICIENT_SCOPE", "INSUFFICIENT_PERMISSIONS", "FORBIDDEN", "UNAUTHORIZED"];

function endOf(message: any): End {
	const end = (came: Came, said: unknown = ""): End => ({ came, said: tidy(String(said ?? ""), 300) });
	if (message?.error) return end("failed", message.error.message);
	const { isError, content, structuredContent, _meta } = message?.result ?? {};
	const text = Array.isArray(content) ? content.find((one) => typeof one?.text === "string")?.text : "";
	if (isError) return end(DENIED.includes(_meta?.code) ? "denied" : "failed", text);
	return typeof structuredContent?.error === "string" ? end("refused", structuredContent.error) : end("done");
}

/** How each question ended, from the answer to all of them. */
export function endsOf(calls: Call[], status: number, answer: string): End[] {
	if (status >= 400) return calls.map(() => ({ came: "failed", said: `EmDash answered with ${status}.` }));
	if (calls.length === 1 && answer.length > LONG_ANSWER && !answer.includes('"isError":true')) return [{ came: "done", said: "" }];
	const messages: any[] = [];
	// It comes as a stream of events, or as one piece of JSON.
	for (const line of answer.startsWith("{") || answer.startsWith("[") ? [answer] : answer.split("\n").filter((one) => one.startsWith("data:")))
		try {
			messages.push(JSON.parse(line.replace(/^data:/, "")));
		} catch {
			// A piece that isn't an answer.
		}
	const all = messages.flat();
	return calls.map(({ id }) => {
		const its = all.find((one) => one?.id === id && ("result" in one || "error" in one)) ?? (calls.length === 1 ? all.find((one) => one?.error) : undefined);
		return its ? endOf(its) : { came: "failed", said: "No answer came." };
	});
}

/** The beginning of a request, up to what is read of one. */
async function beginning(request: Pick<Request, "body">): Promise<{ body: string; whole: boolean }> {
	const reader = request.body?.getReader();
	const reads = new TextDecoder();
	let [body, size] = ["", 0];
	while (reader) {
		const { done, value } = await reader.read();
		if (done) break;
		body += reads.decode(value, { stream: true });
		size += value.byteLength;
		if (size > MOST_READ) {
			reader.cancel().catch(() => {});
			return { body: body.slice(0, MOST_READ), whole: false };
		}
	}
	return { body, whole: true };
}

/** The app a question came from, as it named itself when it was let in. EmDash keeps that with its token, of which only the hash is stored. */
export async function appOf(library: D1Database, request: Request): Promise<string> {
	const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
	if (!token) return "";
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
	const key = btoa(String.fromCharCode(...hash))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
	const row = await library
		.prepare(
			`SELECT COALESCE(c.name, t.client_id, '') AS name FROM _emdash_oauth_tokens t LEFT JOIN _emdash_oauth_clients c ON c.id = t.client_id WHERE t.token_hash = ?1
			UNION ALL SELECT name FROM _emdash_api_tokens WHERE token_hash = ?1`,
		)
		.bind(key)
		.first<{ name: string }>();
	return (row?.name ?? "").slice(0, 80);
}

/** What keeping a question needs: Flight's database, EmDash's, who asks, and a way to go on after the answer. */
export interface Asking {
	db: D1Database;
	library: D1Database;
	who: string;
	later(work: Promise<unknown>): void;
}

const lost = (error: unknown) => console.error("[flight] What an AI app asked for wasn't kept:", error);

/**
 * Answer a request of an AI app, and keep what it asked for. It is written
 * down before the answer, so that one that breaks the Worker is in it as well,
 * and what came of it after the answer, which waits for neither.
 */
export async function answered(request: Request, { db, library, who, later }: Asking, next: () => Promise<Response>): Promise<Response> {
	const began = Date.now();
	const copy = request.clone();
	const calls = await beginning(copy).then(
		({ body, whole }) => callsIn(body, whole),
		() => [],
	);
	if (calls.length === 0) return next();
	const ip = (request.headers.get("CF-Connecting-IP") ?? "").slice(0, 45);
	const app = appOf(library, request).catch((error) => {
		lost(error);
		return "";
	});
	const kept = ready(db)
		.then(() =>
			db.batch(
				calls.map(({ tool, sent }) =>
					db.prepare("INSERT INTO ai_calls (at, who, ip, tool, sent) VALUES (?, ?, ?, ?, ?)").bind(Math.floor(began / 1000), who, ip, tool, sent),
				),
			),
		)
		.catch((error) => {
			// An audit that can't be written stops nobody from pausing an ad.
			lost(error);
			return [];
		});
	const end = async (status: number, answer: string) => {
		const ends = endsOf(calls, status, answer);
		const took = Date.now() - began;
		const rows = await kept;
		if (rows.length === 0) return;
		const from = await app;
		await db.batch(
			rows.map(({ meta }, at) =>
				db.prepare("UPDATE ai_calls SET app = ?, came = ?, said = ?, took = ? WHERE id = ?").bind(from, ends[at].came, ends[at].said, took, meta.last_row_id),
			),
		);
	};
	let answer: Response;
	try {
		answer = await next();
	} catch (error) {
		later(end(500, "").catch(lost));
		throw error;
	}
	if (!answer.body) {
		later(end(answer.status, "").catch(lost));
		return answer;
	}
	const [theirs, ours] = answer.body.tee();
	later(
		new Response(ours)
			.text()
			.then((text) => end(answer.status, text))
			.catch(lost),
	);
	return new Response(theirs, answer);
}

/** Forget what is older than it is kept for. The oldest come first, so nothing else is read. */
export const forgetAsked = (db: D1Database, now: number): Promise<unknown> =>
	db
		.prepare("DELETE FROM ai_calls WHERE id IN (SELECT id FROM ai_calls ORDER BY id LIMIT 1000) AND at < ?")
		.bind(now - KEPT_FOR * 86400)
		.run();

/** Take the words out of the questions that name a sponsor whose details are removed: the name can be a person's. A very short one is in too many others. */
export const forgetNamed = (db: D1Database, sponsor: number): D1PreparedStatement =>
	db
		.prepare(
			`WITH its AS (SELECT lower(name) AS name, lower(trim(json_quote(name), '"')) AS quoted FROM sponsors WHERE id = ?1 AND length(name) > 2)
			UPDATE ai_calls SET said = '', sent = '{"more":"(removed with a sponsor’s personal details)"}'
			WHERE EXISTS (SELECT 1 FROM its WHERE instr(lower(sent), quoted) > 0 OR instr(lower(said), name) > 0)`,
		)
		.bind(sponsor);

export interface AskedLine {
	/** 0 for one that only EmDash kept, which says less. */
	id: number;
	at: number;
	who: string;
	app: string;
	ip: string;
	tool: string;
	/** As JSON, or empty when it isn't known. */
	sent: string;
	came: Came | "running" | "lost";
	said: string;
	took: number;
}

/** What is looked for, as the screen's form says it. */
export interface AskedFor {
	who: string;
	app: string;
	came: string;
	/** Where the page before ended: a number of this log, or an ID of EmDash's. */
	before: string;
}

export interface AskedPage {
	lines: AskedLine[];
	older: string;
	/** Whoever asked lately, and through which apps. */
	people: string[];
	apps: string[];
	asked: AskedFor;
	/** The one that was opened. */
	one?: AskedLine;
}

export const readAskedFor = (given: Record<string, string>): AskedFor => ({
	who: given.who ?? "",
	app: given.app ?? "",
	came: given.came ?? "",
	before: /^(\d{1,15}|[0-9A-Z]{26})$/.test(given.before ?? "") ? given.before : "",
});

type Row = Omit<AskedLine, "came"> & { came: Came | "" };
const lineOf = (row: Row, now: number): AskedLine => ({ ...row, came: row.came || (now - row.at > LOST ? "lost" : "running") });

/** One page of it, the newest first, or the one that was opened. */
export async function askedPage(db: D1Database, library: D1Database, asked: AskedFor, now: number, open?: number): Promise<AskedPage> {
	await ready(db);
	const { who, app, came, before } = asked;
	const old = before.length === 26;
	const last = old ? 0 : Number(before);
	const near = `(SELECT * FROM ai_calls WHERE ?1 = 0 OR id < ?1 ORDER BY id DESC LIMIT ${REACH})`;
	const [found, names, ends, opened] = (await db.batch([
		db
			.prepare(
				`SELECT * FROM ${near} WHERE (?2 = '' OR who = ?2) AND (?3 = '' OR app = ?3)
				AND (?4 = '' OR came = ?4 OR (?4 = 'lost' AND came = '' AND at < ?5)) ORDER BY id DESC LIMIT ${PAGE + 1}`,
			)
			.bind(last, who, app, came, now - LOST),
		db.prepare(`SELECT DISTINCT who, app FROM ${near}`).bind(0),
		db.prepare(`SELECT COUNT(*) AS many, MIN(id) AS id, (SELECT at FROM ai_calls ORDER BY id LIMIT 1) AS first FROM ${near}`).bind(last),
		db.prepare("SELECT * FROM ai_calls WHERE id = ?").bind(open ?? 0),
	])) as [D1Result<Row>, D1Result<{ who: string; app: string }>, D1Result<{ many: number; id: number; first: number | null }>, D1Result<Row>];
	const [reach] = ends.results;
	const lines = old ? [] : found.results.slice(0, PAGE).map((one) => lineOf(one, now));
	const full = !old && found.results.length > PAGE;
	let older = full ? String(lines.at(-1)?.id) : !old && reach.many === REACH ? String(reach.id) : "";
	const theirs =
		older === "" && app === "" ? await before0101(library, { who, came }, old ? before : "", reach.first ?? now, now, PAGE - lines.length) : undefined;
	if (theirs) {
		lines.push(...theirs.lines);
		older = theirs.older;
	}
	const listed = (some: string[]) => [...new Set(some.filter(Boolean))].sort((one, other) => one.localeCompare(other, "en"));
	return {
		lines,
		older,
		asked,
		people: listed([...names.results.map((one) => one.who), ...(theirs?.lines ?? []).map((one) => one.who), who]),
		apps: listed([...names.results.map((one) => one.app), app]),
		...(opened.results[0] && { one: lineOf(opened.results[0], now) }),
	};
}

/** Behind every ID that EmDash gives. */
const NEWEST = "7".padEnd(26, "Z");
/** How EmDash's log says the same. It has no word for what Flight only refused. */
const THEIRS: Record<string, string> = { done: "success", denied: "denied", failed: "failure" };

/** What EmDash kept from before this log began, as far back as this one goes. It is only read. */
async function before0101(library: D1Database, { who, came }: { who: string; came: string }, before: string, until: number, now: number, room: number) {
	if (came !== "" && !(came in THEIRS)) return undefined;
	// This page is full, so EmDash's begin on the next one.
	if (room < 1) return { lines: [], older: NEWEST };
	const stamp = (time: number) => new Date(time * 1000).toISOString().slice(0, 19).replace("T", " ");
	try {
		const { results } = await library
			.prepare(
				// The plus keeps it on the order of the IDs, which is that of time: sorting would read all of them.
				`SELECT a.id, a.timestamp AS at, COALESCE(u.email, a.actor_id, '') AS who, COALESCE(a.actor_ip, '') AS ip, a.resource_id AS tool, a.status
				FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
				WHERE +a.action = 'plugin_tool_invoke' AND (?1 = '' OR a.id < ?1) AND +a.timestamp < ?2 AND +a.timestamp >= ?3
				AND (?4 = '' OR u.email = ?4) AND (?5 = '' OR a.status = ?5) ORDER BY a.id DESC LIMIT ?6`,
			)
			.bind(before, stamp(until), stamp(now - KEPT_FOR * 86400), who, came && THEIRS[came], room + 1)
			.all<{ id: string; at: string; who: string; ip: string; tool: string; status: string }>();
		const some = results.slice(0, room);
		const word = (status: string) => (Object.keys(THEIRS).find((one) => THEIRS[one] === status) ?? "failed") as Came;
		return {
			lines: some.map(
				({ at, status, id: _, ...one }): AskedLine => ({
					...one,
					id: 0,
					at: Date.parse(`${at.slice(0, 19).replace(" ", "T")}Z`) / 1000,
					...{ app: "", sent: "", came: word(status), said: "", took: 0 },
				}),
			),
			older: results.length > room ? (some.at(-1)?.id ?? "") : "",
		};
	} catch (error) {
		console.error("[flight] EmDash's log of tools couldn't be read:", error);
		return undefined;
	}
}
