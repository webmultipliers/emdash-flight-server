/**
 * Once an hour, a look at what was counted an hour before: whether it came
 * from a placement's own readers (crowd.ts). What didn't is flagged and stays
 * counted. The operator says what it was: taken out of the counts, or readers,
 * who are some of the placement's usual ones from then on.
 *
 * It costs an ad nothing. Each counted showing is remembered for a day anyway,
 * so that it counts once, and the same row says which network it came from and
 * how soon it was counted. Only an hour's totals of a network stay after that.
 */

import { alerting } from "./alerts.ts";
import { type Finding, type Hour, isOdd, judge, LEARNS, lesson, noSums, overLimits, type Sums, tally, WAYS, wayOf, without } from "./crowd.ts";
import { isHost } from "./networks.ts";
import { readRules, RULES_OF, SURE } from "./rules.ts";
import { ready } from "./schema.ts";
import { listOf } from "./scope.ts";
import { type Actor, Problem } from "./store.ts";
import { addDays, dayIn } from "./time.ts";
import { OPEN, type Showing } from "./tokens.ts";

/** How long after an hour is over it is looked at, in hours: by then a page has said what became of its ads. */
const SETTLES = 1;
/** The hours a placement is compared with: two weeks, so that each hour of the week is there twice. */
const REMEMBERS = 2 * LEARNS;
/** The most hours one run looks at, where some were missed. */
const AT_ONCE = 3;
/** The rows of remembered showings that are read in one go. */
const ROWS = 2000;

/** In a token's row: when it was decided, counted from when the row began, and where, which ad, from which network and how soon it was counted. */
export const aboutIt = (row: string, mark: string, { issued, placement, flight, creative }: Showing, network: number, after: number): string =>
	`${mark}@${[issued - parseInt(row.slice(0, 8), 16), placement, flight, creative, network, after].map((one) => one.toString(36)).join(".")};`;

interface One {
	row: string;
	mark: string;
	issued: number;
	placement: number;
	flight: number;
	creative: number;
	network: number;
	way: number;
}

/** What one row remembers. Pure. */
export function readRow(name: string, tokens: string): One[] {
	const pieces = tokens.split(";");
	const done = new Set(pieces);
	return pieces.flatMap((piece) => {
		const [mark, its] = piece.split("@");
		if (its === undefined) return [];
		const [since, placement, flight, creative, network, after] = its.split(".").map((one) => parseInt(one, 36));
		const way = wayOf(after, done.has(`${mark}s`), done.has(`${mark}c`));
		return [{ row: name, mark, issued: parseInt(name.slice(0, 8), 16) + since, placement, flight, creative, network, way }];
	});
}

/** Every showing decided in an hour, by its placement. */
async function shownIn(db: D1Database, hour: number): Promise<Map<number, One[]>> {
	const name = (at: number) => at.toString(16).padStart(8, "0");
	const until = name((hour + 1) * 3600);
	const found = new Map<number, One[]>();
	for (let from = name(hour * 3600 - OPEN); ; ) {
		const { results } = await db
			.prepare("SELECT name, tokens FROM used_together WHERE name > ? AND name < ? ORDER BY name LIMIT ?")
			.bind(from, until, ROWS)
			.all<{ name: string; tokens: string }>();
		for (const { name: row, tokens } of results)
			for (const one of readRow(row, tokens))
				if (Math.floor(one.issued / 3600) === hour) {
					const its = found.get(one.placement);
					if (its) its.push(one);
					else found.set(one.placement, [one]);
				}
		if (results.length < ROWS) return found;
		from = results[results.length - 1].name;
	}
}

const crowdOf = (all: One[]): Hour => {
	const crowd: Hour = new Map();
	for (const { network, way } of all) {
		const its = crowd.get(network) ?? new Array(WAYS).fill(0);
		its[way]++;
		crowd.set(network, its);
	}
	return crowd;
};

const cameIn = (crowd: Hour): number => [...crowd.values()].reduce((so, ways) => ways.reduce((all, one) => all + one, so), 0);

/** An hour as it is kept: each network with the ways that were taken and how often. */
type Kept = [network: number, ...counts: number[]][];
const inPairs = (ways: number[]): number[] => ways.flatMap((many, way) => (many > 0 ? [way, many] : []));
function fromPairs(counts: number[]): number[] {
	const ways = new Array(WAYS).fill(0);
	for (let at = 0; at < counts.length; at += 2) ways[counts[at]] = counts[at + 1];
	return ways;
}
const pack = (crowd: Hour): string => JSON.stringify([...crowd].map(([network, ways]) => [network, ...inPairs(ways)]).filter((one) => one.length > 1));
const unpack = (text: string): Hour => new Map((JSON.parse(text) as Kept).map(([network, ...counts]) => [network, fromPairs(counts)]));

/** The sums of a placement's last two weeks as they are kept, up to an hour. They only repeat what `crowds` says. */
const packSums = ({ of, ...rest }: Sums): string =>
	JSON.stringify({ ...rest, of: [...of].map(([network, { ways, squared, beside }]) => [network, squared, beside, ...inPairs(ways)]) });
function unpackSums(text: string): Sums {
	const { of, ...rest } = JSON.parse(text) as Omit<Sums, "of"> & { of: number[][] };
	return { ...rest, of: new Map(of.map(([network, squared, beside, ...counts]) => [network, { ways: fromPairs(counts), squared, beside }])) };
}

/** What was flagged of one day's row of an ad. */
interface Taken {
	day: string;
	flight: number;
	creative: number;
	served: number;
	seen: number;
	clicks: number;
	hosted: number;
}

/** Which showings those are: as many as were found of each network and way, spread evenly over all that went so. Pure. */
export function choose(all: One[], { aside }: Finding): One[] {
	return [...Map.groupBy(all, (one) => `${one.network} ${one.way}`).values()].flatMap((alike) => {
		const many = aside.get(alike[0].network)?.[alike[0].way] ?? 0;
		return alike.filter((_, at) => Math.floor(((at + 1) * many) / alike.length) > Math.floor((at * many) / alike.length));
	});
}

const addUp = (all: One[], zone: string): Taken[] =>
	[...Map.groupBy(all, (one) => `${dayIn(one.issued, zone)} ${one.flight} ${one.creative}`).values()].map((alike) => ({
		day: dayIn(alike[0].issued, zone),
		flight: alike[0].flight,
		creative: alike[0].creative,
		served: alike.length,
		seen: alike.filter((one) => one.way % 3 > 0).length,
		clicks: alike.filter((one) => one.way % 3 === 2).length,
		hosted: alike.filter((one) => isHost(one.network)).length,
	}));

/** Take some out of the counts, or put them back in. How long they were in view goes by their part of what was seen. */
function moving(db: D1Database, placement: number, taken: Taken[], sign: 1 | -1, reason: "unlike" | "over-hour"): D1PreparedStatement[] {
	const its = JSON.stringify(taken);
	const from = `(SELECT value ->> 'day' AS day, value ->> 'flight' AS flight, value ->> 'creative' AS creative, ${["served", "seen", "clicks", "hosted"].map((name) => `(value ->> '${name}') * ${sign} AS ${name}`).join(", ")} FROM json_each(?2))`;
	const part = (table: string) =>
		`seconds = MAX(0, seconds + CASE WHEN ${table}.seen > 0 THEN seconds * its.seen / ${table}.seen ELSE 0 END), timed = MAX(0, timed + CASE WHEN ${table}.seen > 0 THEN timed * its.seen / ${table}.seen ELSE 0 END)`;
	const counts = (table: string) => ["served", "seen", "clicks"].map((name) => `${name} = MAX(0, ${table}.${name} + its.${name})`).join(", ");
	const summed = `(SELECT flight, day, SUM(served) AS served, SUM(seen) AS seen, SUM(clicks) AS clicks, SUM(hosted) AS hosted FROM ${from} GROUP BY flight, day)`;
	return [
		db
			.prepare(
				`UPDATE ad_totals SET ${counts("ad_totals")}, ${part("ad_totals")} FROM ${from} AS its WHERE ad_totals.day = its.day AND ad_totals.placement_id = ?1 AND ad_totals.flight_id = its.flight AND ad_totals.creative_id = its.creative`,
			)
			.bind(placement, its),
		db
			.prepare(
				`UPDATE totals SET ${counts("totals")}, ${part("totals")}, hosted = MAX(0, totals.hosted + its.hosted) FROM ${summed} AS its WHERE totals.day = its.day AND totals.placement_id = ?1 AND totals.flight_id = its.flight`,
			)
			.bind(placement, its),
		db
			.prepare(
				`INSERT INTO refused (day, site_id, flight_id, reason, refused) SELECT its.day, p.site_id, its.flight, ?3, ABS(its.served) FROM ${summed} AS its JOIN placements p ON p.id = ?1 WHERE true
				ON CONFLICT DO UPDATE SET refused = MAX(0, refused.refused - ${sign} * excluded.refused)`,
			)
			.bind(placement, its, reason),
	];
}

/** A look at every hour that has settled since the last one. */
export async function judgeCrowds(db: D1Database, now: number): Promise<void> {
	await ready(db);
	const last = Math.floor(now / 3600) - 1 - SETTLES;
	const before = await db.prepare("SELECT value FROM meta WHERE key = 'judged'").first<{ value: string }>();
	// What is older than a day isn't remembered any more.
	const first = Math.max(Number(before?.value ?? last - 1) + 1, last - 22);
	for (let hour = first; hour <= Math.min(last, first + AT_ONCE - 1); hour++) await judgeHour(db, hour, now);
	// What a run that stopped before its end left is taken out by the next one.
	const { results } = await db.prepare("SELECT id FROM set_aside WHERE auto = 1 AND out = 0 AND back = 0 ORDER BY id LIMIT 100").all<{ id: number }>();
	for (const { id } of results) await say(db, id, "out", FLIGHT, now);
}

/** Who took it out, where the operator chose that it goes right away. */
const FLIGHT: Actor = { name: "Flight", via: "screen" };

async function judgeHour(db: D1Database, hour: number, now: number): Promise<void> {
	const [shown, { results: spots }] = await Promise.all([
		shownIn(db, hour),
		db
			.prepare(`SELECT p.id, p.name, s.name AS site, s.time_zone, ${RULES_OF} FROM placements p JOIN sites s ON s.id = p.site_id`)
			.all<{ id: number; name: string; site: string; time_zone: string; rules: string | null }>(),
	]);
	for (const [placement, all] of shown) {
		const spot = spots.find((one) => one.id === placement);
		if (!spot) continue;
		const rules = readRules(spot.rules);
		const { years } = SURE[rules.sure];
		const hours = async (from: number, until: number, of = placement) =>
			(
				await db.prepare("SELECT crowd FROM crowds WHERE placement_id = ? AND hour >= ? AND hour < ?").bind(of, from, until).all<{ crowd: string }>()
			).results.map((one) => unpack(one.crowd));
		const [first, there, kept] = await db.batch<Record<string, unknown>>([
			db.prepare("SELECT MIN(hour) AS hour, MAX(came) AS most FROM crowds WHERE placement_id = ?").bind(placement),
			db.prepare("SELECT 1 AS yes FROM crowds WHERE placement_id = ? AND hour = ?").bind(placement, hour),
			db.prepare("SELECT hour, sums FROM crowd_sums WHERE placement_id = ?").bind(placement),
		]);
		// An hour that is there was looked at, by a run that stopped before its end.
		if (there.results.length > 0) continue;
		const last = kept.results[0] as { hour: number; sums: string } | undefined;
		// Hours stay a day longer than they are compared with. After a longer silence, or when something was put back, the sums begin anew.
		const sums =
			last && last.hour >= hour - 24 && last.hour < hour
				? (await hours(last.hour - REMEMBERS, hour - REMEMBERS)).reduce((so, one) => tally(so, one, -1), unpackSums(last.sums))
				: (await hours(hour - REMEMBERS, hour)).reduce((so, one) => tally(so, one), noSums());
		const crowd = crowdOf(all);
		const since = first.results[0]?.hour as number | null;
		const knows = since !== null && since <= hour - LEARNS;
		let findings: Finding[] = [];
		// Off, it still learns, so that it can be turned on again.
		if (rules.judging && knows) {
			if (isOdd(crowd, sums, isHost, shown.size, years)) findings = judge(crowd, await hours(hour - REMEMBERS, hour), isHost, shown.size, years);
		} else if (rules.judging) {
			// A placement that is new is compared with the one of its website that most readers see.
			const other = await db
				.prepare(
					`SELECT o.placement_id AS id, o.sums FROM crowd_sums o JOIN placements p ON p.id = o.placement_id
					WHERE p.site_id = (SELECT site_id FROM placements WHERE id = ?1) AND o.placement_id <> ?1 AND o.hour BETWEEN ?2 - 24 AND ?2
						AND EXISTS (SELECT 1 FROM crowds c WHERE c.placement_id = o.placement_id AND c.hour <= ?2 - ?3)
					ORDER BY o.sums ->> 'many' DESC LIMIT 1`,
				)
				.bind(placement, hour, LEARNS)
				.first<{ id: number; sums: string }>();
			if (other && isOdd(crowd, unpackSums(other.sums), isHost, shown.size, years))
				findings = judge(crowd, await hours(hour - REMEMBERS, hour, other.id), isHost, shown.size, years);
		}
		const steps: D1PreparedStatement[] = [];
		const flagged = new Set<One>();
		const alert = async (finding: Finding, taken: Taken[]): Promise<D1PreparedStatement[]> => {
			if (!rules.emails || steps.length > 0) return [];
			const lately = await db
				.prepare("SELECT 1 FROM set_aside WHERE placement_id = ? AND hour >= ?")
				.bind(placement, hour - 24)
				.first();
			return lately ? [] : [alerting(db, telling(spot, finding, taken, rules.flagged === "out"), now)];
		};
		const flag = async (finding: Finding) => {
			const chosen = choose(
				all.filter((one) => !flagged.has(one)),
				finding,
			);
			for (const one of chosen) flagged.add(one);
			const taken = addUp(chosen, spot.time_zone);
			const its = crowdOf(chosen);
			for (const [network, ways] of its)
				crowd.set(
					network,
					(crowd.get(network) ?? []).map((many, way) => many - ways[way]),
				);
			const told = await alert(finding, taken);
			steps.push(
				db
					.prepare(
						"INSERT INTO set_aside (placement_id, hour, networks, came, usual, served, seen, clicks, crowd, taken, why, auto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
					)
					.bind(
						placement,
						hour,
						JSON.stringify(finding.networks),
						finding.came,
						finding.usual,
						...(["served", "seen", "clicks"] as const).map((name) => taken.reduce((so, one) => so + one[name], 0)),
						pack(its),
						JSON.stringify(taken),
						finding.limit ? "limit" : "",
						Number(rules.flagged === "out"),
					),
				...told,
			);
		};
		for (const finding of without(findings, rules.trusted)) await flag(finding);
		// What is flagged already isn't over a limit too.
		for (const finding of overLimits(crowd, { network: rules.network_hour, placement: rules.placement_hour }, rules.trusted)) await flag(finding);
		// With a day behind it, an hour teaches no more than a part of what it had, however much came.
		const taught = since !== null && since <= hour - 24 ? lesson(crowd, Number(first.results[0]?.most ?? 0)) : crowd;
		await db.batch([
			db.prepare("INSERT INTO crowds (placement_id, hour, came, crowd) VALUES (?, ?, ?, ?)").bind(placement, hour, cameIn(taught), pack(taught)),
			db
				.prepare("INSERT INTO crowd_sums (placement_id, hour, sums) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET hour = excluded.hour, sums = excluded.sums")
				.bind(placement, hour, packSums(tally(sums, taught))),
			...steps,
		]);
	}
	await db
		.prepare(
			"INSERT INTO meta (key, value) VALUES ('judged', ?) ON CONFLICT (key) DO UPDATE SET value = MAX(CAST(value AS INTEGER), CAST(excluded.value AS INTEGER))",
		)
		.bind(String(hour))
		.run();
}

const many = (count: number) => count.toLocaleString("en-US");

/** Where they came from, in words. */
export function fromWhere(networks: number[]): string {
	if (networks.length === 0) return "Everywhere at once";
	const [one] = networks;
	if (networks.length > 1) return networks.every(isHost) ? "Networks of hosting companies" : `${networks.length} networks`;
	return `${isHost(one) ? "A hosting company’s network" : "One network"}${one > 0 ? ` (AS${one})` : ""}`;
}

const telling = (spot: { name: string; site: string }, { networks, came, usual, limit }: Finding, taken: Taken[], out: boolean) => ({
	subject: limit ? `More views than your limit in ${spot.name} on ${spot.site}` : `Views that don’t look like your readers in ${spot.name} on ${spot.site}`,
	text: `${
		limit
			? `${networks.length === 0 ? "This placement" : fromWhere(networks)} brought ${many(came)} views in an hour, and you set a limit of ${many(usual)}`
			: `${unusual(networks, came, usual)}: how soon they were counted, and whether the ad was seen and clicked`
	}.

So ${many(taken.reduce((so, one) => so + one.served, 0))} of them ${out ? "were taken out of the counts, as you chose. The ads weren’t paused" : "are flagged. They still count, and nothing was paused"}. Reports lists each hour this happens, under Flagged views. There you can ${out ? "put them back" : "take them out of the counts"}, or say that they were readers${limit ? "" : ", so that such readers aren’t flagged again"}. Traffic quality, in the Server folder, has the choices about all of this.

You get no other email about this placement while it goes on.`,
});

const unusual = (networks: number[], came: number, usual: number): string =>
	networks.length === 0
		? `${many(came)} views came in an hour from networks everywhere, and about ${many(usual)} of them went as your readers’ do. The rest all did the same thing, as programs do and a crowd of readers doesn’t`
		: `${fromWhere(networks)} brought ${many(came)} views in an hour, where ${usual > 0 ? `about ${many(usual)}` : "next to none"} would be usual while your other readers came as they did. They also went another way than your readers’ do`;

/** One time that something was flagged, for a screen or a tool. */
export interface Aside {
	id: number;
	placement_id: number;
	site: string;
	placement: string;
	/** When the hour began, in seconds, and the day and hour it was on the website. */
	at: number;
	time_zone: string;
	networks: number[];
	came: number;
	/** What is usual, or the limit it is over. */
	usual: number;
	/** "limit" where it is over a limit that the operator set, whatever it looks like. */
	why: "" | "limit";
	served: number;
	seen: number;
	clicks: number;
	/** When the operator took it out of the counts, or 0. */
	out: number;
	/** When the operator said that they were readers, or 0. */
	back: number;
}

/** What was flagged in some days, the newest first. */
export async function asides(db: D1Database, from: string, to: string, sites?: number[]): Promise<Aside[]> {
	await ready(db);
	const start = (day: string) => Date.parse(`${day}T00:00:00Z`) / 3_600_000;
	const { results } = await db
		.prepare(
			`SELECT a.id, a.placement_id, s.name AS site, p.name AS placement, a.hour, s.time_zone, a.networks, a.came, a.usual, a.served, a.seen, a.clicks, a.why, a.out, a.back
			FROM set_aside a JOIN placements p ON p.id = a.placement_id JOIN sites s ON s.id = p.site_id
			WHERE a.hour BETWEEN ?1 AND ?2 AND ${sites ? `s.id IN ${listOf(sites)}` : "1 = 1"} ORDER BY a.hour DESC, a.id DESC LIMIT 1000`,
		)
		.bind(start(from) - 14, start(addDays(to, 1)) + 12)
		.all<Omit<Aside, "at" | "networks"> & { hour: number; networks: string }>();
	return results
		.map(({ hour, networks, ...one }) => ({ ...one, at: hour * 3600, networks: JSON.parse(networks) as number[] }))
		.filter((one) => dayIn(one.at, one.time_zone) >= from && dayIn(one.at, one.time_zone) <= to);
}

/**
 * What the operator says of something flagged. Taken out, it leaves the counts.
 * As readers it counts, again where it was out, and the placement knows such
 * readers from now on, so that is said once.
 */
export async function say(db: D1Database, id: number, what: "out" | "readers", actor: Actor, now: number, sites?: number[]): Promise<void> {
	await ready(db);
	const one = await db
		.prepare(
			`SELECT a.placement_id, a.hour, a.crowd, a.taken, a.served, a.why, a.out, a.back FROM set_aside a JOIN placements p ON p.id = a.placement_id WHERE a.id = ? AND ${sites ? `p.site_id IN ${listOf(sites)}` : "1 = 1"}`,
		)
		.bind(id)
		.first<{ placement_id: number; hour: number; crowd: string; taken: string; served: number; why: string; out: number; back: number }>();
	if (!one) throw new Problem("That isn’t there any more. Open Reports again.");
	if (one.back > 0) throw new Problem("Those count as readers already.");
	if (what === "out" && one.out > 0) throw new Problem("Those were taken out already.");
	const sign = what === "out" ? -1 : 1;
	const moves =
		what === "out" || one.out > 0
			? [
					...moving(db, one.placement_id, JSON.parse(one.taken) as Taken[], sign, one.why === "limit" ? "over-hour" : "unlike"),
					// The days that were added up already have them too (sums.ts).
					db
						.prepare(
							`UPDATE sums SET served = MAX(0, sums.served + ${sign} * its.served), seen = MAX(0, sums.seen + ${sign} * its.seen), clicks = MAX(0, sums.clicks + ${sign} * its.clicks)
							FROM (SELECT value ->> 'flight' AS flight, value ->> 'creative' AS creative, SUM(value ->> 'served') AS served, SUM(value ->> 'seen') AS seen, SUM(value ->> 'clicks') AS clicks
								FROM json_each(?) WHERE value ->> 'day' <= (SELECT COALESCE(MAX(value), '') FROM meta WHERE key = 'summed') GROUP BY 1, 2) AS its
							WHERE sums.flight_id = its.flight AND sums.creative_id = its.creative AND sums.site_id = (SELECT site_id FROM placements WHERE id = ?)`,
						)
						.bind(one.taken, one.placement_id),
				]
			: [];
	const learned: D1PreparedStatement[] = [];
	if (what === "readers") {
		const kept = await db.prepare("SELECT crowd FROM crowds WHERE placement_id = ? AND hour = ?").bind(one.placement_id, one.hour).first<{ crowd: string }>();
		const crowd = unpack(kept?.crowd ?? "[]");
		for (const [network, ways] of unpack(one.crowd))
			crowd.set(
				network,
				ways.map((some, way) => some + (crowd.get(network)?.[way] ?? 0)),
			);
		learned.push(
			db.prepare("UPDATE crowds SET crowd = ?, came = ? WHERE placement_id = ? AND hour = ?").bind(pack(crowd), cameIn(crowd), one.placement_id, one.hour),
			db.prepare("DELETE FROM crowd_sums WHERE placement_id = ?").bind(one.placement_id),
		);
	}
	const column = what === "out" ? "out" : "back";
	await db.batch([
		// Pressed twice at once, or both at once, the second changes nothing: a value that can't be stored ends the whole batch.
		db.prepare(`UPDATE set_aside SET ${column} = CASE WHEN back = 0 AND out = ? THEN ? ELSE NULL END WHERE id = ?`).bind(one.out, now, id),
		...moves,
		...learned,
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'placement', ?, ?)")
			.bind(
				now,
				actor.name,
				actor.via,
				one.placement_id,
				what === "out"
					? `Took ${many(one.served)} flagged views out of the counts`
					: `Said that ${many(one.served)} flagged views were readers${one.out > 0 ? ", and put them back" : ""}`,
			),
	]);
}

/** Forget the hours nothing is compared with any more. */
export const forgetCrowds = (db: D1Database, now: number): Promise<unknown> =>
	db
		.prepare("DELETE FROM crowds WHERE hour < ?")
		.bind(Math.floor(now / 3600) - REMEMBERS - 24)
		.run();
