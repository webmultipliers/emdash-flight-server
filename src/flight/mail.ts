/**
 * Ads in emails. An email runs no script, so a placement "in an email" is a
 * picture this server answers when the email is opened, inside a link this
 * server sends on:
 *
 *     <a href=".../v1/e/<site>/<placement>/go?e=<email>&r=<reader>">
 *       <img src=".../v1/e/<site>/<placement>/img?e=<email>&r=<reader>" width height>
 *     </a>
 *
 * The picture and the link ask by themselves, sometimes days apart, and have
 * to come to the same ad. Nobody can be asked which one they saw, so the ad is
 * drawn from the two codes with a key (settle() in engine.ts, deal() in letter.ts): the same reader
 * of the same email always gets the same one, and each ad its part of the
 * readers, as explain() splits them.
 *
 * An email with several placements is worked out together where it has to be:
 * two competitors never show to one reader of it, and a placement knows what
 * the ones before it gave them, because it draws those again.
 *
 * What is kept: one row for an email in a placement, with the split when it was first opened,
 * and a mark for a reader only where they got another ad than that split gave
 * them, because the bookings changed after the email went out. The mark is a
 * scrambled name that says which ad they saw last, so the link goes there. An
 * email that nothing changed for writes no row for any reader.
 *
 * A code that isn't one, such as a newsletter service's blank that was never
 * filled in, is nobody's: every such reader of an email gets the same ad, and
 * nothing is kept. An email address is never a code.
 *
 * Every load of the picture is counted, as a load and not as a person: mail
 * services load pictures ahead of their readers and more than once.
 */

import { failed, isLost } from "./failed.ts";
import { campaignOf, tagged } from "./utm.ts";
import { served } from "./creative.ts";
import { ON_EMAIL } from "./channels.ts";
import { type Mailable, mailable } from "./decide.ts";
import { type Part, spentBy, stepsOf } from "./engine.ts";
import { arrange, type Aside, deal, type Dealt, needed, type Split } from "./letter.ts";
import { traced } from "./goals.ts";
import { lastingKey } from "./key.ts";
import { IMAGE_KEY, IMAGE_TYPES } from "./limits.ts";
import { parts, type Visit } from "./pages.ts";
import { dayIn, leftToday, weekHourIn } from "./time.ts";
import { type Running, together } from "./together.ts";
import { sign } from "./tokens.ts";

/** The most emails a placement starts on one day. A stranger can make codes up, and each new one is a row. */
export const MOST_NEW = 10;
/** How long a started Worker goes by what it read of a placement, in seconds, so that a send to many readers asks the database a few times and not for each. */
export const KEPT = 5;
/** The same for an email's row, which never changes but for one mark. */
const EMAIL_KEPT = 30;
/** How long counts wait in memory, in milliseconds, so that a burst is one statement for each ad. */
export const WAIT = 1500;
/** The most statements one trip to write them has, and how many trips a write makes at most, so that no request goes on for long. */
const MOST_STATEMENTS = 20;
const MOST_TRIPS = 2;
/** The most readers one statement marks. */
const MARKS_EACH = 500;
/** The most marks that wait. Past it the oldest are dropped, and those readers' links go by the first split. */
const MOST_WAITING = 5000;
/** How long a reader's mark is kept after their email was first opened, in days, and the email's own row. */
export const MARKS_DAYS = 30;
export const EMAILS_DAYS = 400;
/** The width of the picture that is sent when the size isn't known, in pixels. One of 1 by 1 would be stretched into a square. */
const USUAL_WIDTH = 600;
/** The most bytes of pictures a started Worker keeps, so that a send reads each from storage once. */
const MOST_BYTES = 8_000_000;

/** What a code can be: what newsletter services put in for an email or a reader. Anything else isn't one. */
const CODE = /^[A-Za-z0-9._-]{1,64}$/;
/** The blanks of the tag as it is copied, when nobody filled them in. */
const BLANKS = ["EMAIL", "READER"];

/**
 * A code as it came, or empty when it isn't one: left out, a blank that the
 * newsletter service never filled in (`{{subscriber_id}}`, `*|UNIQID|*`,
 * `%%{uuid}%%`), or an email address, which is never kept or scrambled. Pure.
 */
export const readCode = (sent: string | null): string => (sent !== null && CODE.test(sent) && !BLANKS.includes(sent) ? sent : "");

const CRC = Array.from({ length: 256 }, (_, at) => {
	let value = at;
	for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
	return value >>> 0;
});
const crc = (bytes: Uint8Array): number => (bytes.reduce((value, byte) => CRC[(value ^ byte) & 0xff] ^ (value >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
const long = (value: number): number[] => [value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (name: string, data: number[]): number[] => {
	const body = [...name].map((letter) => letter.charCodeAt(0)).concat(data);
	return [...long(data.length), ...body, ...long(crc(Uint8Array.from(body)))];
};

/**
 * A picture with nothing in it, as wide as the ad and one pixel high: what an
 * email shows where nothing is sold and the site has no ad of its own. The
 * room closes to a hairline, and the email around it stays as it is. Pure.
 */
export function nothing(width: number): Uint8Array {
	const wide = Math.min(4000, Math.max(1, Math.round(width)));
	// One row: its filter, and four bytes of nothing for each pixel.
	const row = 1 + wide * 4;
	// Adler-32 of zeros: 1 in the low half, and their number in the high one.
	const stored = [0x78, 0x01, 0x01, row & 0xff, row >>> 8, ~row & 0xff, (~row >>> 8) & 0xff, ...Array(row).fill(0), ...long(((row % 65521) << 16) | 1)];
	return Uint8Array.from([
		...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
		...chunk("IHDR", [...long(wide), ...long(1), 8, 6, 0, 0, 0]),
		...chunk("IDAT", stored),
		...chunk("IEND", []),
	]);
}

/** An email never keeps a picture: the next time it is opened, the ad can be another. */
const FRESH = { "Cache-Control": "no-store, max-age=0", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const blank = (width: number): Response => {
	const bytes = nothing(width);
	return new Response(bytes.buffer as ArrayBuffer, { headers: { ...FRESH, "Content-Type": "image/png", "Content-Length": String(bytes.length) } });
};

/** What is asked: whose placement, and the two codes as they came. */
export interface Asked {
	site: string;
	placement: string;
	email: string | null;
	reader: string | null;
}

/** What is known about whoever asks. None of it is kept but as totals. */
export interface Sender {
	/** Says itself that it is a program. */
	bot: boolean;
	/** Looks like Apple Mail loading pictures ahead of its reader. */
	ahead: boolean;
	/** Comes from a hosting company's network. */
	hosted: boolean;
	/** Asks more than a limit allows, so it is answered and not counted. */
	flood: boolean;
	/** Asks without wanting the answer (HEAD). */
	only: boolean;
}

type Work = (work: Promise<unknown>) => void;
/** An ad in a flight. */
type AnAd = Pick<Part, "flight" | "creative">;

interface State extends Mailable {
	/** How the readers of each placement of the email are split at this moment. */
	splits: Map<number, Split>;
	/** The same for the one that is asked for. */
	now: Part[];
	width: number;
	/** How often each flight's ad was loaded since this was read. */
	loaded: Map<number, number>;
}

/**
 * What a started Worker keeps for the next readers is what was read, never the
 * reading, which ends when its reader leaves. Those who come at once share one
 * (together.ts).
 */
interface Kept<Value> {
	at: number;
	value: Value;
}
const isKept = (one: Kept<unknown>, now: number, seconds: number): boolean => now - one.at < seconds && now >= one.at;

const states = new WeakMap<D1Database, Map<string, Kept<State | null>>>();
const reading = new WeakMap<object, Running<unknown>>();
/** The reads of a database or of storage that run now. */
const runningOf = <Value>(of: object): Running<Value> => {
	const its = reading.get(of) ?? new Map<string, Promise<unknown>>();
	reading.set(of, its);
	return its as Running<Value>;
};

/** What is known of whoever opens an email: the hour, and the size there is room for. */
export const visitOf = ({ site }: Pick<Mailable, "site">, placement: { sizes: string }, now: number): Visit => ({
	keys: [],
	device: "",
	sizes: parts(placement.sizes),
	hour: weekHourIn(now, site.time_zone),
});

/** How the readers of an email are split in each of its placements, in the order those choose. */
export function splitsOf(found: Mailable, now: number): Map<number, Split> {
	const spots = found.letter.map((one) => ({
		id: one.placement.id,
		flights: one.flights,
		visit: visitOf(found, one.placement, now),
		steps: stepsOf(one.placement),
	}));
	const short = ({ split, aside }: Split): Split => ({
		split: split.map(rounded),
		aside: aside && { by: aside.by, splits: aside.splits.map(([out, one]) => [out, one.map(rounded)]) },
	});
	return new Map([...arrange(spots, found.today)].map(([id, one]) => [id, short(one)]));
}

/** A placement as a started Worker read it a few seconds ago at most. */
async function stateOf(db: D1Database, { site, placement }: Asked, now: number): Promise<State | null> {
	const kept = states.get(db) ?? new Map<string, Kept<State | null>>();
	states.set(db, kept);
	const which = `${site} ${placement}`;
	const before = kept.get(which);
	if (before && isKept(before, now, KEPT)) return before.value;
	return together(runningOf<State | null>(db), which, async () => {
		const found = await mailable(db, site, placement, now, unwritten(db));
		const make = (found: Mailable): State => {
			const splits = splitsOf(found, now);
			const sizes = parts(found.placement.sizes);
			return {
				...found,
				splits,
				now: splits.get(found.placement.id)?.split ?? [],
				loaded: new Map(),
				width: Number(sizes[0]?.split("x")[0]) || USUAL_WIDTH,
			};
		};
		return keepFirst(kept, which, { at: now, value: found && make(found) }, KEPT, 200);
	});
}

/** The loads of each flight that a started Worker counted and the database doesn't know yet. */
function unwritten(db: D1Database): Map<number, number> {
	const its = waitingOf(db);
	const loads = new Map<number, number>();
	for (const { ads } of [its, ...its.going]) for (const one of ads.values()) loads.set(one.flight, (loads.get(one.flight) ?? 0) + one.loads);
	return loads;
}

/** One more load for a flight with a goal. As soon as that is enough, the placement is read again for the next reader. */
function towards(db: D1Database, state: State, { site, placement }: Asked, id: number): void {
	const flight = state.flights.find((one) => one.id === id);
	if (!flight || flight.goal === 0) return;
	const loads = (state.loaded.get(id) ?? 0) + 1;
	state.loaded.set(id, loads);
	if (spentBy({ ...flight, drawn: (flight.drawn ?? 0) + loads }, flight.ends, state.today, flight.weekdays)) states.get(db)?.delete(`${site} ${placement}`);
}

/** Keep something that was read, unless another reader's was done first and found something. */
function keepFirst<Value>(kept: Map<string, Kept<Value>>, which: string, one: Kept<Value>, seconds: number, most: number): Value {
	const first = kept.get(which);
	if (first && first.value !== null && Math.abs(one.at - first.at) < seconds) return first.value;
	if (kept.size > most) kept.clear();
	kept.set(which, one);
	return one.value;
}

const rounded = (one: Part): Part => ({ ...one, part: Math.round(one.part * 1e6) / 1e6 });
const written = (split: Part[]): string => JSON.stringify(split.map((one) => [one.flight, one.creative, one.part]));
type Written = [flight: number, creative: number, part: number][];
const toParts = (some: Written): Part[] => some.map(([flight, creative, part]) => ({ flight, creative, part }));
/** Who steps aside, as it is stored: empty for nobody, which is most emails. */
const writtenAside = (aside: Aside | null): string =>
	aside === null ? "" : JSON.stringify({ ...aside, splits: aside.splits.map(([out, split]) => [out, JSON.parse(written(split))]) });
function readRow(split: string, aside: string): Split {
	const its = aside === "" ? null : (JSON.parse(aside) as { by: Aside["by"]; splits: [string, Written][] });
	return { split: toParts(JSON.parse(split) as Written), aside: its && { by: its.by, splits: its.splits.map(([out, some]) => [out, toParts(some)]) } };
}
const sameSplit = (one: Split, other: Split): boolean => written(one.split) === written(other.split) && writtenAside(one.aside) === writtenAside(other.aside);
const same = (one: AnAd | null, other: AnAd | null): boolean => one?.flight === other?.flight && one?.creative === other?.creative;

/** An email that was opened before: how its readers were split then, and whether any of them has a mark. */
interface Sent {
	id: number;
	start: Split;
	moved: boolean;
}
const sents = new WeakMap<D1Database, Map<string, Kept<Sent | null>>>();

/**
 * An email's row for one of its placements, made at its first opening while the
 * placement may start another one today. Past that, or without a code, there is
 * none: its readers get the split of the moment, and nothing is written.
 */
async function sentOf(db: D1Database, state: State, placement: number, email: string, now: number, make: boolean): Promise<Sent | null> {
	if (email === "") return null;
	const its = state.splits.get(placement);
	const code = await nameOf(db, placement, email);
	const kept = sents.get(db) ?? new Map<string, Kept<Sent | null>>();
	sents.set(db, kept);
	const which = `${placement} ${code}`;
	const before = kept.get(which);
	if (before && isKept(before, now, EMAIL_KEPT)) return before.value;
	const find = db.prepare("SELECT id, split, aside, moved FROM emails WHERE placement_id = ? AND code = ?").bind(placement, code);
	const read = (row: unknown): Sent | null => {
		const found = row as { id: number; split: string; aside: string; moved: number } | undefined;
		return found ? { id: found.id, start: readRow(found.split, found.aside), moved: found.moved === 1 } : null;
	};
	const look = async (): Promise<Sent | null> => {
		const found = read((await find.all()).results[0]);
		// Nothing to split is no beginning: the email starts when an ad does.
		if (found || !make || !its || its.split.length === 0) return found;
		const [, again] = await db.batch([
			db
				.prepare(
					`INSERT INTO emails (placement_id, code, day, split, aside, at) SELECT ?1, ?2, ?3, ?4, ?6, ?5
					WHERE (SELECT COUNT(*) FROM emails WHERE placement_id = ?1 AND day = ?3) < ${MOST_NEW} ON CONFLICT DO NOTHING`,
				)
				.bind(placement, code, state.today, written(its.split), now, writtenAside(its.aside)),
			find,
		]);
		return read(again.results[0]);
	};
	return keepFirst(kept, which, { at: now, value: await together(runningOf<Sent | null>(db), `${which} ${make}`, look) }, EMAIL_KEPT, 500);
}

/**
 * The name an email is kept under: its code, scrambled with the key that is
 * never replaced, so that the code itself is stored nowhere. No code has a "~".
 */
const nameOf = async (db: D1Database, placement: number, email: string): Promise<string> =>
	`~${(await sign(`email.${placement}.${email}`, await lastingKey(db))).slice(0, 32)}`;

/**
 * Scrambles the codes that a version before 0.99.1 kept as they came, or that
 * one wrote after going back to it. An email that has both keeps the scrambled one.
 */
export async function hideCodes(db: D1Database): Promise<void> {
	for (let turn = 0; turn < 20; turn++) {
		const { results } = await db
			.prepare("SELECT id, placement_id, code FROM emails WHERE substr(code, 1, 1) <> '~' LIMIT 500")
			.all<{ id: number; placement_id: number; code: string }>();
		if (results.length === 0) return;
		const named = JSON.stringify(await Promise.all(results.map(async (one) => [one.id, await nameOf(db, one.placement_id, one.code)])));
		const THESE = "(SELECT value ->> 0 FROM json_each(?1))";
		await db.batch([
			db.prepare(`UPDATE OR IGNORE emails SET code = (SELECT value ->> 1 FROM json_each(?1) WHERE value ->> 0 = emails.id) WHERE id IN ${THESE}`).bind(named),
			db.prepare(`DELETE FROM email_marks WHERE email_id IN (SELECT id FROM emails WHERE id IN ${THESE} AND substr(code, 1, 1) <> '~')`).bind(named),
			db.prepare(`DELETE FROM emails WHERE id IN ${THESE} AND substr(code, 1, 1) <> '~'`).bind(named),
		]);
	}
}

/** A reader's draw and their scrambled name, from the codes and a key that is never replaced. The codes themselves go no further. */
async function drawOf(db: D1Database, placement: number, email: string, reader: string): Promise<{ seed: number; mark: string }> {
	const made = await sign(`mail.${placement}.${email}.${reader}`, await lastingKey(db));
	return { seed: Number.parseInt(made.slice(0, 8), 16), mark: made.slice(8, 20) };
}

/** What waits to be written: the counts of each ad, the questions of each placement, and readers' marks. */
interface Waiting extends Batch {
	/** What is being written right now. */
	going: Set<Batch>;
	/** How often in a row the database refused it. */
	refused: number;
	/** When someone last took on to write it, in milliseconds. 0 is nobody. */
	writing: number;
}
/** A part of it, that one trip to the database writes. */
interface Batch {
	ads: Map<string, { day: string; site: number; placement: number; flight: number; creative: number } & Counts>;
	asked: Map<string, { day: string; placement: number; requests: number; filled: number }>;
	marks: Map<string, { email: number; mark: string; ad: AnAd | null }>;
	moved: Set<number>;
}
const nothingYet = (): Batch => ({ ads: new Map(), asked: new Map(), marks: new Map(), moved: new Set() });
interface Counts {
	loads: number;
	ahead: number;
	unnamed: number;
	hosted: number;
	clicks: number;
	automatic: number;
}
const waiting = new WeakMap<D1Database, Waiting>();
const waitingOf = (db: D1Database): Waiting => {
	let its = waiting.get(db);
	if (!its) {
		its = { ...nothingYet(), going: new Set(), refused: 0, writing: 0 };
		waiting.set(db, its);
	}
	return its;
};

/** How long after its wait a write is taken for one that was stopped, in milliseconds. */
const GIVEN_UP = 10_000;

/** Add to what waits, and write it all a moment later: the readers of one send come together. */
function note(db: D1Database, later: Work, wait: number, add: (its: Waiting) => void): void {
	const its = waitingOf(db);
	add(its);
	// A request can be stopped before it wrote, so after a while the next one does it.
	const at = Date.now();
	if (its.writing > at - wait - GIVEN_UP) return;
	its.writing = at;
	later(
		new Promise((done) => setTimeout(done, wait)).then(async () => {
			try {
				// What was refused is still there, and gets one more try before the next reader comes.
				await write(db).catch(async (error) => {
					failed(error, "ads", "An email's counts");
					await new Promise((done) => setTimeout(done, wait));
					await write(db, 1);
				});
			} finally {
				if (its.writing === at) its.writing = 0;
			}
		}),
	);
}

/** How often in a row a batch may be refused before it is given up: something in it is wrong then, and it would hold up all the others. */
const MOST_REFUSED = 5;

/** Take out what one trip can write, the oldest first. */
function takeSome(its: Waiting): Batch {
	const some = nothingYet();
	/** Move as many as there is room for, and say how many. */
	const move = <Value>(from: Map<string, Value>, to: Map<string, Value>, room: number): number => {
		const taken = [...from].slice(0, Math.max(0, room));
		for (const [key, one] of taken) {
			from.delete(key);
			to.set(key, one);
		}
		return taken.length;
	};
	let room = MOST_STATEMENTS;
	room -= move(its.asked, some.asked, room);
	room -= 3 * move(its.ads, some.ads, Math.floor(room / 3));
	// Two statements are kept for the readers who have their first ad again, and for the emails that have a mark now.
	move(its.marks, some.marks, (room - 2) * MARKS_EACH);
	some.moved = new Set(its.moved);
	its.moved.clear();
	return some;
}

/** Put back what the database refused. What came in the meantime is added to it, and a newer mark wins. */
function putBack(its: Waiting, some: Batch): void {
	for (const [key, one] of some.asked) {
		const newer = its.asked.get(key);
		its.asked.set(key, newer ? { ...one, requests: one.requests + newer.requests, filled: one.filled + newer.filled } : one);
	}
	for (const [key, one] of some.ads) {
		const newer = its.ads.get(key);
		if (newer) for (const name of Object.keys(counts()) as (keyof Counts)[]) newer[name] += one[name];
		else its.ads.set(key, one);
	}
	for (const [key, one] of some.marks) if (!its.marks.has(key) && its.marks.size < MOST_WAITING) its.marks.set(key, one);
	for (const email of some.moved) its.moved.add(email);
}

/** Write what waits, in a few trips. What is too much for one request waits for the next. */
export async function write(db: D1Database, trips = MOST_TRIPS): Promise<void> {
	const its = waitingOf(db);
	for (let trip = 0; trip < trips && its.asked.size + its.ads.size + its.marks.size + its.moved.size > 0; trip++) {
		const some = takeSome(its);
		its.going.add(some);
		try {
			await db.batch(writing(db, some));
			its.refused = 0;
		} catch (error) {
			if (!isLost(error) && ++its.refused < MOST_REFUSED) putBack(its, some);
			else its.refused = 0;
			throw error;
		} finally {
			its.going.delete(some);
		}
	}
}

/** The statements that write a batch. */
function writing(db: D1Database, its: Batch): D1PreparedStatement[] {
	const statements: D1PreparedStatement[] = [];
	for (const one of its.asked.values()) {
		statements.push(
			db
				.prepare(
					`INSERT INTO requests (day, placement_id, requests, filled) VALUES (?1, ?2, ?3, ?4)
					ON CONFLICT DO UPDATE SET requests = requests + excluded.requests, filled = filled + excluded.filled`,
				)
				.bind(one.day, one.placement, one.requests, one.filled),
		);
	}
	for (const one of its.ads.values()) {
		const counted = one.loads + one.clicks > 0;
		// As a website's counts are kept (count.ts): the day's row names the first ad its flight counted, and another one is also counted apart.
		if (counted)
			statements.push(
				db
					.prepare(
						`INSERT INTO ad_totals (day, placement_id, flight_id, creative_id, served, clicks)
						SELECT ?1, ?2, ?3, ?4, ?5, ?6 FROM totals t
						WHERE t.day = ?1 AND t.placement_id = ?2 AND t.flight_id = ?3 AND t.creative_id <> ?4
						ON CONFLICT DO UPDATE SET served = served + excluded.served, clicks = clicks + excluded.clicks`,
					)
					.bind(one.day, one.placement, one.flight, one.creative, one.loads, one.clicks),
				db
					.prepare(
						`INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, clicks, hosted)
						VALUES (?1, ?2, ?3, ?7, ?4, ?5, ?6, ?8)
						ON CONFLICT DO UPDATE SET served = served + excluded.served, clicks = clicks + excluded.clicks, hosted = hosted + excluded.hosted`,
					)
					.bind(one.day, one.placement, one.flight, one.creative, one.loads, one.clicks, one.site, one.hosted),
			);
		statements.push(
			db
				.prepare(
					`INSERT INTO email_totals (day, placement_id, flight_id, creative_id, loads, ahead, unnamed, clicks, automatic) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
					ON CONFLICT DO UPDATE SET loads = loads + excluded.loads, ahead = ahead + excluded.ahead, unnamed = unnamed + excluded.unnamed,
						clicks = clicks + excluded.clicks, automatic = automatic + excluded.automatic`,
				)
				.bind(one.day, one.placement, one.flight, one.creative, one.loads, one.ahead, one.unnamed, one.clicks, one.automatic),
		);
	}
	const marked = [...its.marks.values()];
	const put = marked.flatMap((one) => (one.ad ? [[one.email, one.mark, one.ad.flight, one.ad.creative]] : []));
	for (let at = 0; at < put.length; at += MARKS_EACH) {
		const some = put.slice(at, at + MARKS_EACH);
		statements.push(
			db
				.prepare(
					`INSERT INTO email_marks (email_id, mark, flight_id, creative_id)
					SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?) WHERE true
					ON CONFLICT DO UPDATE SET flight_id = excluded.flight_id, creative_id = excluded.creative_id
					WHERE flight_id <> excluded.flight_id OR creative_id <> excluded.creative_id`,
				)
				.bind(JSON.stringify(some)),
		);
	}
	// A reader who has the ad of the first split again needs no mark.
	const back = marked.filter((one) => !one.ad).map((one) => [one.email, one.mark]);
	if (back.length > 0)
		statements.push(
			db.prepare("DELETE FROM email_marks WHERE (email_id, mark) IN (SELECT value ->> 0, value ->> 1 FROM json_each(?))").bind(JSON.stringify(back)),
		);
	if (its.moved.size > 0)
		statements.push(db.prepare("UPDATE emails SET moved = 1 WHERE id IN (SELECT value FROM json_each(?)) AND moved = 0").bind(JSON.stringify([...its.moved])));
	return statements;
}

const counts = (): Counts => ({ loads: 0, ahead: 0, unnamed: 0, hosted: 0, clicks: 0, automatic: 0 });

/** Count something an ad did, or that a placement was asked and had nothing. */
function tally(its: Waiting, state: State, ad: AnAd | null, what: Partial<Counts>, asked: boolean): void {
	const { today: day, placement, site } = state;
	if (asked) {
		const key = `${day} ${placement.id}`;
		const one = its.asked.get(key) ?? { day, placement: placement.id, requests: 0, filled: 0 };
		its.asked.set(key, { ...one, requests: one.requests + 1, filled: one.filled + (ad ? 1 : 0) });
	}
	if (!ad) return;
	const key = `${day} ${placement.id} ${ad.flight} ${ad.creative}`;
	const one = its.ads.get(key) ?? { day, site: site.id, placement: placement.id, flight: ad.flight, creative: ad.creative, ...counts() };
	for (const [name, many] of Object.entries(what)) one[name as keyof Counts] += many;
	its.ads.set(key, one);
}

/** Remember which ad a reader saw last, or that it is the first split's again. The newest wins. */
function mark(its: Waiting, sent: Sent, reader: string, ad: AnAd | null): void {
	const key = `${sent.id} ${reader}`;
	its.marks.delete(key);
	if (its.marks.size >= MOST_WAITING) its.marks.delete(its.marks.keys().next().value as string);
	its.marks.set(key, { email: sent.id, mark: reader, ad });
	if (ad && !sent.moved) {
		sent.moved = true;
		its.moved.add(sent.id);
	}
}

const pictures = new WeakMap<R2Bucket, Map<string, { bytes: ArrayBuffer; type: string }>>();
const held = new WeakMap<R2Bucket, { bytes: number }>();

/** A picture's bytes, from storage once and then from memory, so a send to many doesn't read it for each. */
async function pictureOf(bucket: R2Bucket, key: string): Promise<{ bytes: ArrayBuffer; type: string } | null> {
	const type = IMAGE_TYPES[IMAGE_KEY.exec(key)?.[1].toLowerCase() ?? ""];
	if (!type) return null;
	const kept = pictures.get(bucket) ?? new Map<string, { bytes: ArrayBuffer; type: string }>();
	pictures.set(bucket, kept);
	const size = held.get(bucket) ?? { bytes: 0 };
	held.set(bucket, size);
	const before = kept.get(key);
	if (before) return before;
	return together(runningOf<{ bytes: ArrayBuffer; type: string } | null>(bucket), key, async () => {
		// One that isn't there may be there later, so only one that is there is kept.
		const file = await bucket.get(key);
		if (!file) return null;
		const read = { bytes: await file.arrayBuffer(), type };
		const first = kept.get(key);
		if (first) return first;
		if (size.bytes + read.bytes.byteLength > MOST_BYTES) {
			kept.clear();
			size.bytes = 0;
		}
		size.bytes += read.bytes.byteLength;
		kept.set(key, read);
		return read;
	});
}

/** The flight and the ad of it that a part names, as the placement has them now. */
function adOf(state: Mailable, part: AnAd) {
	const flight = state.flights.find((one) => one.id === part.flight);
	const ad = flight?.ads.find((one) => one.creative === part.creative);
	return flight && ad ? { flight, ad } : null;
}

/** What both addresses work out first: the placement, the email and the reader's draw. */
async function asking(db: D1Database, asked: Asked, now: number, make: boolean) {
	const state = await stateOf(db, asked, now);
	if (!state) return null;
	const email = readCode(asked.email);
	const reader = readCode(asked.reader);
	const id = state.placement.id;
	const [sent, drawn] = await Promise.all([sentOf(db, state, id, email, now, make), drawOf(db, id, email, reader)]);
	/** What a placement has nothing of now, because it was turned off since. */
	const none: Split = { split: [], aside: null };
	const dealt = new Map<number, Dealt>();
	const put = (placement: number, its: Sent | null, seed: number) => {
		const split = state.splits.get(placement) ?? none;
		dealt.set(placement, { start: its?.start ?? split, now: split, seed });
	};
	put(id, sent, drawn.seed);
	// What this reader got in the placements that choose before it, where a competitor of theirs is in this one.
	for (let more = [id]; more.length > 0; ) {
		more = needed(id, (one) => [dealt.get(one)?.start.aside, dealt.get(one)?.now.aside]).filter((one) => !dealt.has(one));
		await Promise.all(more.map(async (one) => put(one, await sentOf(db, state, one, email, now, make), (await drawOf(db, one, email, reader)).seed)));
	}
	return {
		state,
		sent,
		reader,
		...drawn,
		/** Whether the email was split otherwise when it was first opened, as far as this ad goes. */
		changed: sent !== null && [...dealt.values()].some((one) => !sameSplit(one.start, one.now)),
		/** The ad the first split gave this reader, and the one they get now. */
		...deal(id, dealt),
	};
}

/**
 * The picture: the ad's, or one with nothing in it. It always answers with a
 * picture, because anything else is a broken image in someone's inbox.
 *
 * @param wait How long a count waits for others, in milliseconds.
 */
export async function picture(db: D1Database, bucket: R2Bucket, asked: Asked, now: number, sender: Sender, later: Work, wait = WAIT): Promise<Response> {
	let width = USUAL_WIDTH;
	try {
		// A program that says what it is starts no email, and neither does a flood.
		const quiet = sender.bot || sender.flood || sender.only;
		const found = await asking(db, asked, now, !quiet);
		if (!found) return blank(width);
		const { state, sent, reader, ad, first } = found;
		width = state.width;
		const shown = ad && adOf(state, ad);
		const file = shown ? await pictureOf(bucket, shown.ad.row.img) : null;
		const showing = file ? ad : null;
		if (!quiet && showing) towards(db, state, asked, showing.flight);
		if (!quiet)
			note(db, later, wait, (its) => {
				tally(its, state, showing, { loads: 1, ahead: sender.ahead ? 1 : 0, unnamed: reader === "" ? 1 : 0, hosted: sender.hosted ? 1 : 0 }, true);
				// Only a reader with a name of their own, in an email that has a row, can have a mark: and only one who got another ad than the first split's.
				if (!sent || reader === "" || !showing) return;
				if (!same(showing, first)) mark(its, sent, found.mark, showing);
				else if (sent.moved) mark(its, sent, found.mark, null);
			});
		if (!file) return blank(width);
		return new Response(sender.only ? null : file.bytes, {
			headers: { ...FRESH, "Content-Type": file.type, "Content-Length": String(file.bytes.byteLength), "Cross-Origin-Resource-Policy": "cross-origin" },
		});
	} catch (error) {
		failed(error, "ads", "An email's picture");
		return blank(width);
	}
}

/** A click's address, with what tells the sponsor and the site where it came from. */
function tag({ site, placement }: Mailable, url: string, tags: number, about: { id: number; campaign: string }, tier: string, part: AnAd): string {
	const to = tagged(url, tags ? site.utm : "", { site: site.key, placement: placement.key, order: campaignOf(about) });
	return tier === "house" ? traced(to, site, part.flight, part.creative) : to;
}

/** Where a click on an ad that can show now goes, or null when something is wrong with it. */
export function leadsTo(found: Mailable, part: AnAd, now: number): string | null {
	const its = adOf(found, part);
	if (!its || its.flight.problems.length + its.ad.problems.length > 0) return null;
	const { url } = served(its.ad.row, its.ad.size, { day: found.today, left: leftToday(now, found.site.time_zone) });
	return url ? tag(found, url, its.ad.row.tags, { id: its.flight.order, campaign: its.flight.campaign }, its.flight.tier, part) : null;
}

/** An ad that is over but was never taken away: its link still leads where it led. */
const OVER = `SELECT c.url, c.tags, o.id AS "order", o.campaign, f.tier FROM flights f
	JOIN orders o ON o.id = f.order_id AND o.status = 'authorized'
	JOIN creatives c ON c.id = ?2 AND c.sponsor_id = o.sponsor_id
	WHERE f.id = ?1 AND f.placement_id = ?3 AND f.enabled = 1 AND (f.creative_id = ?2 OR ',' || f.more LIKE '%,' || ?2 || ':%')`;

/**
 * Where a reader's click goes, and the ad it counts for.
 *
 * It is the ad they saw: the one their mark names, or else the one the first
 * split gave them. An ad that is only over, because its days or its share ran
 * out, still gets its clicks. One that was taken away (its flight turned off,
 * its order paused, its link dead, something wrong with it) gets none: the
 * click goes to the ad the reader would see now, or to the website.
 */
async function target(db: D1Database, found: NonNullable<Awaited<ReturnType<typeof asking>>>, now: number) {
	const { state, sent, reader, first, ad, changed } = found;
	const { site, placement } = state;
	const marked =
		sent && reader !== "" && (sent.moved || changed)
			? await db
					.prepare("SELECT flight_id AS flight, creative_id AS creative FROM email_marks WHERE email_id = ? AND mark = ?")
					.bind(sent.id, found.mark)
					.first<Part>()
			: null;
	// Without a name of their own, a reader has what everyone without one has now.
	const saw = marked ?? (reader === "" ? ad : first);
	const live = (part: AnAd) => leadsTo(state, part, now);
	if (saw) {
		const to = live(saw);
		if (to) return { to, ad: saw };
		// A flight that ended days ago isn't read with the placement any more.
		if (!adOf(state, saw)) {
			const over = await db
				.prepare(OVER)
				.bind(saw.flight, saw.creative, placement.id)
				.first<{ url: string; tags: number; order: number; campaign: string; tier: string }>();
			if (over?.url) return { to: tag(state, over.url, over.tags, { id: over.order, campaign: over.campaign }, over.tier, saw), ad: saw };
		}
	}
	const instead = ad && !same(ad, saw) ? live(ad) : null;
	if (instead && ad) return { to: instead, ad };
	return { to: site.domains[0] ? `https://${site.domains[0]}/` : null, ad: null };
}

/** The link: send the reader on, and count the click for the ad they are sent to. */
export async function pressed(db: D1Database, asked: Asked, now: number, sender: Sender, later: Work, wait = WAIT): Promise<Response> {
	const gone = () =>
		new Response("There is nothing here.\n", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" } });
	const found = await asking(db, asked, now, !(sender.bot || sender.flood || sender.only));
	if (!found) return gone();
	const { to, ad } = await target(db, found, now);
	if (!to) return gone();
	// What checks links for a mail service isn't a reader: it is counted beside the clicks, never among them.
	const automatic = sender.bot || sender.only || sender.hosted;
	if (ad && !sender.flood) note(db, later, wait, (its) => tally(its, found.state, ad, automatic ? { automatic: 1 } : { clicks: 1 }, false));
	return new Response(null, {
		status: 302,
		headers: { Location: to, "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
	});
}

/** Whether a placement's tag works in a real email: when its picture was first loaded, and whether the codes in it are filled in. */
export interface Arrived {
	placement: number;
	/** The first day its picture was asked for, or empty. */
	first: string;
	/** In the last days: loads of an ad, how many of them had no reader's code, and whether one had an email's. */
	loads: number;
	unnamed: number;
	coded: boolean;
}

/** How many days back the codes are looked at, so that a tag that was put right isn't blamed for what it was. */
export const ARRIVED_DAYS = 7;

/** What came of the tags of an email's placements, or of one placement's. */
export async function arrived(db: D1Database, { email, placement }: { email?: number; placement?: number }, now: number): Promise<Arrived[]> {
	const { results } = await db
		.prepare(
			`SELECT p.id AS placement,
				COALESCE((SELECT MIN(day) FROM requests WHERE placement_id = p.id AND requests > 0), '') AS first,
				COALESCE((SELECT SUM(loads) FROM email_totals WHERE placement_id = p.id AND day >= ?2), 0) AS loads,
				COALESCE((SELECT SUM(unnamed) FROM email_totals WHERE placement_id = p.id AND day >= ?2), 0) AS unnamed,
				EXISTS (SELECT 1 FROM emails WHERE placement_id = p.id AND day >= ?2) AS coded
			FROM placements p WHERE ${email === undefined ? "p.id" : "p.site_id"} = ?1 AND ${ON_EMAIL("p")} ORDER BY p.id`,
		)
		.bind(email ?? placement ?? 0, dayIn(now - ARRIVED_DAYS * 86400, "UTC"))
		.all<Omit<Arrived, "coded"> & { coded: number }>();
	return results.map((one) => ({ ...one, coded: one.coded === 1 }));
}

/** What is wrong with the codes in a tag that is loaded already. */
export function uncoded({ loads, unnamed, coded }: Arrived): string {
	if (loads === 0) return "";
	const reader = unnamed === loads;
	if (!reader && coded) return "";
	const which = reader && !coded ? "The codes for the email and the reader aren’t" : reader ? "The reader’s code isn’t" : "The email’s code isn’t";
	const so = reader
		? "every reader of an email gets the same ad"
		: "nothing is remembered of an email, and a click after a booking changed can open another ad than the reader saw";
	return `${which} filled in, so ${so}. Paste the code for the service you send with. Some services fill it in only when they really send, so send the test to a list with only you on it.`;
}

/** Delete readers' marks once their email was first opened long ago, and then the email's own row. */
export async function forgetMail(db: D1Database, now: number): Promise<void> {
	await db.batch([
		db.prepare("DELETE FROM email_marks WHERE email_id IN (SELECT id FROM emails WHERE at < ?)").bind(now - MARKS_DAYS * 86400),
		db.prepare("DELETE FROM emails WHERE at < ?").bind(now - EMAILS_DAYS * 86400),
	]);
}

/** The address of a placement's picture or link, with the codes a newsletter service fills in. Pure. */
export function addressOf(server: string, site: string, placement: string, what: "img" | "go", email = "EMAIL", reader = "READER"): string {
	return `${server}/v1/e/${site}/${placement}/${what}?e=${email}&r=${reader}`;
}

/** What goes in the email: the picture in its link, in the one size the placement takes. Pure. */
export function tagOf(server: string, site: string, placement: { key: string; sizes: string }, email?: string, reader?: string): string {
	const [width, height] = (parts(placement.sizes)[0] ?? `${USUAL_WIDTH}x100`).split("x");
	const at = (what: "img" | "go") => addressOf(server, site, placement.key, what, email, reader);
	return `<a href="${at("go")}" target="_blank" rel="sponsored noopener"><img src="${at("img")}" width="${width}" height="${height}" alt="Advertisement" style="display:block;border:0;width:100%;max-width:${width}px;height:auto"></a>`;
}

/**
 * What each newsletter service writes for the two codes, as its own guide says, and what to know about it.
 * None of them was tried in a real send from here yet (docs/email-ads.md).
 */
export const SERVICES: { name: string; email: string; reader: string; says: string }[] = [
	{
		name: "Mailchimp",
		email: "*|CAMPAIGN_UID|*",
		reader: "*|UNIQID|*",
		says: "Paste it in a Code block.",
	},
	{
		name: "Buttondown",
		email: "{{ email.secondary_id }}",
		reader: "{{ subscriber.id }}",
		says: "On the web archive there is no subscriber, so every visitor there gets the same ad.",
	},
	{
		name: "beehiiv",
		email: "{{current_date_ymd_dashed}}",
		reader: "{{subscriber_id}}",
		says: "Paste it in an HTML Snippet, which needs a paid plan or a trial, and show the snippet in the email only. The code for the email is its day, so two emails sent on one day (UTC) count as one.",
	},
	{
		name: "Ghost 6.17 or newer",
		email: "TYPE-A-CODE-FOR-THIS-POST",
		reader: "%%{uuid}%%",
		says: "Paste it in an HTML card, shown in the email only, and type a code of your own for each post in both addresses, such as its day. Use %%{uuid}%% and never %%{key}%%, or Ghost stops counting its own clicks.",
	},
	{
		name: "Another service",
		email: "EMAIL",
		reader: "READER",
		says: "Put what your service writes for the email in place of EMAIL and for the subscriber in place of READER: an ID, never the email address. Left as they are, every reader gets the same ad.",
	},
];
/** Services this doesn't work with, and why. */
export const NOT_YET = "Kit offers only the subscriber’s email address, which this server refuses as a code. Substack takes no HTML of your own.";

/** Forget what a started Worker keeps, for a test. */
export function forgetKept(db: D1Database, bucket?: R2Bucket): void {
	states.delete(db);
	sents.delete(db);
	if (bucket) pictures.delete(bucket);
}
