/**
 * One change to several records at once. Each is looked at by itself, before
 * anything is written: what it is now, what it would be, or why it can't. Then
 * all of them are written in one go, with a line for each in the change log,
 * but for those that someone else changed meanwhile.
 */

import { addLabel, dropLabel, factsOf, labelsOf, readFacts, readLabels, setFact } from "./labels.ts";
import { load, type Want } from "./load.ts";
import { movedIn, PRICES_MOVED } from "./moved.ts";
import { shared, STATUSES } from "./orders.ts";
import { ready } from "./schema.ts";
import { beyond } from "./scope.ts";
import { clash, when } from "./screens/shared.ts";
import { type Actor, changed, type Flight, ONE, type Order, Problem, type Records, type Row, type Values } from "./store.ts";
import { addDays, brief, isDay } from "./time.ts";
import { todayIn } from "./today.ts";

/** How many records one change can be for. */
export const MOST = 100;

/** What several can be changed in. */
const CHANGES = {
	move: "Move by some days",
	until: "Set the last day",
	pause: "Pause",
	resume: "Resume",
	on: "Turn on",
	off: "Turn off",
	tag: "Add a tag",
	untag: "Take a tag away",
	fact: "Fill in a field of your own",
	archive: "Archive",
} as const;
export type Changing = keyof typeof CHANGES;
export type Changeable = "orders" | "flights" | "creatives" | "sponsors";

const FOR: Record<Changeable, Changing[]> = {
	orders: ["move", "until", "pause", "resume", "tag", "untag", "fact", "archive"],
	flights: ["move", "until", "off", "on"],
	creatives: ["tag", "untag", "fact"],
	sponsors: ["tag", "untag", "fact"],
};
export const isChangeable = (table: unknown): table is Changeable => typeof table === "string" && Object.hasOwn(FOR, table);
/** What these records can be changed in, by its name. */
export const changesFor = (table: Changeable): { value: Changing; label: string }[] => FOR[table].map((value) => ({ value, label: CHANGES[value] }));

/** What was asked, as a form or a button says it. */
export interface Asked {
	do: Changing;
	days: number;
	ends: string;
	label: string;
	name: string;
	value: string;
}

/** Reads what was asked, or says what is missing. */
export function readChange(table: Changeable, given: Record<string, unknown>): Asked | string {
	const said = (name: string) => String(given[name] ?? "").trim();
	const what = said("do") as Changing;
	const asked: Asked = { do: what, days: Number(said("days") || 0), ends: said("ends"), label: said("label"), name: said("name"), value: said("value") };
	if (!FOR[table].includes(what)) return "Choose what to change.";
	if (what === "move" && (!Number.isInteger(asked.days) || asked.days === 0 || Math.abs(asked.days) > 366))
		return "Write how many days to move them by, up to 366. A number below zero moves them earlier.";
	if (what === "until" && !isDay(asked.ends)) return "Choose the last day.";
	if (what === "tag" || what === "untag") {
		const read = readLabels(asked.label);
		if (typeof read === "string") return read;
		if (labelsOf(read.labels).length !== 1) return "Write one tag, without a comma.";
		asked.label = read.labels;
	}
	if (what === "fact") {
		const read = readFacts(`${asked.name}: ${asked.value || "x"}`);
		if (typeof read === "string") return read;
		if (asked.name.includes(":")) return "A field’s name can’t have a colon.";
	}
	return asked;
}

/** One record of those: how it is, how it would be, or why it stays as it is. */
export interface Planned {
	id: number;
	was: string;
	will: string;
	/** Why it can't be changed, or has nothing to change. */
	why?: string;
	/** What to know before it is. */
	note?: string;
	/** The flights that can be in another booking's way after it. */
	about?: number[];
	/** What is written: the record, and what goes along with it. */
	writes: { table: Changeable; id: number; set: Row; what: string }[];
	/** Lines for the log of others. */
	logs: { record: string; id: number; what: string }[];
}

type Days = { starts: string; ends: string };
const later = (day: string, by: number): string => (day === "" ? "" : addDays(day, by));
const said = ({ starts, ends }: Days): string => when(starts, ends).replaceAll("\u00a0", " ");
/** The same, in the middle of a sentence. */
const inside = (days: Days): string => said(days).replace(/^From/, "from");
const isWithin = (one: Days, all: Days): boolean => all.starts <= one.starts && (all.ends === "" || (one.ends !== "" && one.ends <= all.ends));
/** The days of both, and those between. */
const reach = (a: Days, b: Days): Days => ({
	starts: a.starts < b.starts ? a.starts : b.starts,
	ends: a.ends === "" || b.ends === "" ? "" : a.ends > b.ends ? a.ends : b.ends,
});

/** What the change does to each record. Pure: `closed` is what is also used on sites that whoever asks doesn't work on. */
export function plan(all: Records, table: Changeable, ids: number[], asked: Asked, now: number, closed: { [T in Changeable]?: Set<number> } = {}): Planned[] {
	const today = todayIn(all, now);
	const records = all[table] as { id: number; archived?: number }[];
	const flightsOf = (order: number) => all.flights.filter((one) => one.order_id === order);
	const orders = new Map(all.orders.map((one) => [one.id, one]));
	const isOver = (one: Order) => ["cancelled", "completed"].includes(one.status) || (one.ends !== "" && one.ends < today.order(one.id));

	/** What some new values come to, or why they can't be saved. */
	const write = (its: Changeable, id: number, values: Values, words = ""): Pick<Planned, "writes" | "logs"> => {
		const old = (all[its] as { id: number }[]).find((one) => one.id === id) as Records[Changeable][number];
		const found = changed(its, old, values, all);
		if (!found) return { writes: [], logs: [] };
		const { price, order_id: order } = old as Partial<Flight>;
		// What an order earned is worked out again from its own log (earned.ts).
		const priced = its === "flights" && price !== null && ("starts" in found.set || "ends" in found.set);
		return {
			writes: [{ table: its, id, set: found.set, what: words || found.what }],
			logs: priced ? [{ record: "order", id: order as number, what: `Line prices changed with flight #${id}` }] : [],
		};
	};
	const joined = (...some: Pick<Planned, "writes" | "logs">[]) => ({ writes: some.flatMap((one) => one.writes), logs: some.flatMap((one) => one.logs) });

	/** What stops on the way there. */
	const pausing = (was: Days, to: Days, today: string): string =>
		was.starts <= today && (was.ends === "" || was.ends >= today) && to.starts > today ? `It runs now, and stops until ${brief(to.starts)}.` : "";
	const noted = (...some: string[]) => some.filter(Boolean).join(" ") || undefined;

	/** An order's own days, and those of its flights that have some. */
	const moveOrder = (one: Order): Omit<Planned, "id"> => {
		const was = { starts: one.starts, ends: one.ends };
		const none = { was: said(was), will: said(was), writes: [], logs: [] };
		if (isOver(one)) return { ...none, why: "It is over." };
		const to = asked.do === "move" ? { starts: later(one.starts, asked.days), ends: later(one.ends, asked.days) } : { ...was, ends: asked.ends };
		if (to.ends !== "" && to.ends < to.starts) return { ...none, why: "That is before its first day." };
		const flights = flightsOf(one.id).map((flight) =>
			write(
				"flights",
				flight.id,
				asked.do === "move"
					? { starts: later(flight.starts, asked.days), ends: later(flight.ends, asked.days) }
					: // One that ended with its order still does.
						flight.ends !== "" && flight.ends === one.ends
						? { ends: to.ends }
						: {},
			),
		);
		const posts = asked.do === "move" ? all.mentions.filter((each) => each.order_id === one.id && each.day !== "").length : 0;
		return {
			...joined(write("orders", one.id, to), ...flights),
			...{ was: said(was), will: said(to), about: flightsOf(one.id).map((flight) => flight.id) },
			note: noted(
				pausing(was, to, today.order(one.id)),
				posts === 0 ? "" : posts === 1 ? "Its post or episode stays on its day." : "Its posts and episodes stay on their days.",
			),
		};
	};

	/** The flights of one order that were chosen. They show only on its days, so those can have to go along. */
	const moveFlights = (order: Order | undefined, flights: Flight[]): Planned[] => {
		const each = flights.map((flight) => {
			const was = order ? shared(flight, order) : { starts: flight.starts, ends: flight.ends };
			const to = asked.do === "move" ? { starts: later(was.starts, asked.days), ends: later(was.ends, asked.days) } : { starts: was.starts, ends: asked.ends };
			return { flight, was: { starts: was.starts, ends: was.ends }, to };
		});
		const stays = (why: string, some = each) => some.map(({ flight, was }) => ({ id: flight.id, was: said(was), will: said(was), why, writes: [], logs: [] }));
		if (!order) return stays("Its order is gone.");
		if (order.archived) return stays("Its order is archived.");
		if (isOver(order)) return stays("Its order is over.");
		const over = each.filter(({ flight, was }) => was.ends !== "" && was.ends < today.placement(flight.placement_id));
		const back = each.filter((one) => !over.includes(one) && one.to.ends !== "" && one.to.ends < one.to.starts);
		const good = each.filter((one) => !over.includes(one) && !back.includes(one));
		const left = [...stays("It is over.", over), ...stays("That is before its first day.", back)];
		const own = { starts: order.starts, ends: order.ends };
		const others = flightsOf(order.id).length > flights.length;
		const shuts = others
			? `Its order runs ${inside(own)} and has other flights. Tick those too, or move the order.`
			: closed.orders?.has(order.id)
				? "Its order is also used on a site you don’t work on."
				: "";
		const moved = good.filter(({ to }) => !shuts || isWithin(to, own));
		if (moved.length === 0) return [...stays(shuts, good), ...left];
		// The order goes along with a flight that ran on all of its days. For any other it only grows.
		const whole = left.length === 0 && !shuts ? moved.find(({ was }) => was.starts === own.starts && was.ends === own.ends) : undefined;
		const days = moved.reduce((so, { to }) => reach(so, to), whole?.to ?? own);
		const along = write("orders", order.id, days);
		return [
			...moved.map(({ flight, was, to }, at) => ({
				...{ id: flight.id, was: said(was), will: said(to), about: [flight.id] },
				...joined(...(at === 0 ? [along] : []), write("flights", flight.id, to)),
				note: noted(pausing(was, to, today.placement(flight.placement_id)), along.writes.length > 0 ? `Its order then runs ${inside(days)}.` : ""),
			})),
			...stays(
				shuts,
				good.filter((one) => !moved.includes(one)),
			),
			...left,
		];
	};

	/** The changes that are the same for each record by itself. */
	const alone = (id: number): Omit<Planned, "id"> => {
		const one = records.find((each) => each.id === id) as Records[Changeable][number];
		const stays = (is: string, why: string) => ({ was: is, will: is, why, writes: [], logs: [] });
		switch (asked.do) {
			case "pause":
			case "resume": {
				const [from, to] = asked.do === "pause" ? ["authorized", "paused"] : ["paused", "authorized"];
				const { status } = one as Order;
				if (status !== from) return stays(STATUSES[status] ?? status, asked.do === "pause" ? "Only one that is authorized can be paused." : "It isn’t paused.");
				return { was: STATUSES[from], will: STATUSES[to], ...write("orders", id, { status: to }, asked.do === "pause" ? "Paused" : "Resumed") };
			}
			case "on":
			case "off": {
				const { enabled } = one as Flight;
				const on = asked.do === "on";
				if (Boolean(enabled) === on) return stays(on ? "On" : "Off", `It is ${on ? "on" : "off"} already.`);
				return { was: on ? "Off" : "On", will: on ? "On" : "Off", about: on ? [id] : [], ...write("flights", id, { enabled: on }) };
			}
			case "tag":
			case "untag": {
				const { labels } = one as Order;
				const read = readLabels(asked.do === "tag" ? addLabel(labels, asked.label) : dropLabel(labels, asked.label));
				const is = labelsOf(labels).join(", ") || "None";
				if (typeof read === "string") return stays(is, read);
				if (read.labels === labels) return stays(is, asked.do === "tag" ? "It has that tag already." : "It doesn’t have that tag.");
				return { was: is, will: labelsOf(read.labels).join(", ") || "None", ...write(table, id, { labels: read.labels }) };
			}
			case "fact": {
				const { facts } = one as Order;
				const read = readFacts(setFact(facts, asked.name, asked.value));
				const is = factsOf(facts).find(([name]) => name.toLowerCase() === asked.name.toLowerCase())?.[1] || "Empty";
				if (typeof read === "string") return stays(is, read);
				if (read.facts === facts) return stays(is, "It says that already.");
				return { was: is, will: asked.value || "Empty", ...write(table, id, { facts: read.facts }) };
			}
			default: {
				const order = one as Order;
				// The day before, so that it is over in every time zone.
				if (!(["cancelled", "completed"].includes(order.status) || (order.ends !== "" && order.ends < addDays(today.order(order.id), -1))))
					return stays("In the lists", "It isn’t over. Cancel or complete it first.");
				return { was: "In the lists", will: "Archived", writes: [{ table: "orders", id, set: { archived: 1 }, what: "Archived" }], logs: [] };
			}
		}
	};

	/** The same, where something that can't be saved is a reason and not an end. */
	const tried = (ids: number[], of: () => Planned[]): Planned[] => {
		try {
			return of();
		} catch (error) {
			if (!(error instanceof Problem)) throw error;
			return ids.map((id) => ({ id, was: "", will: "", why: error.message, writes: [], logs: [] }));
		}
	};
	const refused = (id: number): string => {
		const one = records.find((each) => each.id === id);
		if (!one) return "It is gone.";
		if (one.archived) return "It is archived. Bring it back first.";
		if (closed[table]?.has(id)) return "It is also used on a site you don’t work on.";
		return "";
	};
	const known = ids.filter((id) => refused(id) === "");
	const moves = asked.do === "move" || asked.do === "until";
	let planned: Planned[];
	if (moves && table === "flights") {
		const some = known.map((id) => all.flights.find((one) => one.id === id) as Flight);
		planned = [...new Set(some.map((one) => one.order_id))].flatMap((order) => {
			const its = some.filter((one) => one.order_id === order);
			return tried(
				its.map((one) => one.id),
				() => moveFlights(orders.get(order), its),
			);
		});
	} else planned = known.flatMap((id) => tried([id], () => [{ id, ...(moves ? moveOrder(orders.get(id) as Order) : alone(id)) }]));
	const found = new Map(planned.map((one) => [one.id, one]));
	return ids
		.map((id): Planned => found.get(id) ?? { id, was: "", will: "", why: refused(id), writes: [], logs: [] })
		.map((one) => (one.why || one.writes.length > 0 ? one : { ...one, why: "Nothing changes." }));
}

/** What else is in the way of the new days, as a flight's own screen says it, on the records that would change. */
export function warned(planned: Planned[], all: Records, now: number): Planned[] {
	const sets = new Map(planned.flatMap((one) => one.writes.map((each) => [`${each.table} ${each.id}`, each.set] as const)));
	const after = {
		...all,
		orders: all.orders.map((one) => ({ ...one, ...sets.get(`orders ${one.id}`) })),
		flights: all.flights.map((one) => ({ ...one, ...sets.get(`flights ${one.id}`) })),
	} as Records;
	const before = new Map(all.flights.map((one) => [one.id, one]));
	return planned.map((one) => {
		const said = after.flights
			.filter((flight) => one.about?.includes(flight.id))
			.map((flight) => {
				const words = clash(flight, after, now);
				return words === clash(before.get(flight.id) as Flight, all, now) ? "" : words;
			});
		const note = [...new Set([one.note, ...said])].filter(Boolean).join(" ");
		return note ? { ...one, note } : one;
	});
}

/** What a change to several needs: them, what goes along with them, and everything booked that they can be in the way of. */
export async function wantMany(db: D1Database, table: Changeable, ids: number[], now: number): Promise<Want> {
	await ready(db);
	if (table !== "flights") return { now, whole: { [table]: ids }, current: true };
	// Whether an order goes along depends on its other flights too.
	const { results } = await db
		.prepare("SELECT DISTINCT order_id AS id FROM flights WHERE id IN (SELECT value FROM json_each(?))")
		.bind(JSON.stringify(ids))
		.all<{ id: number }>();
	return { now, whole: { flights: ids, orders: results.map((one) => one.id) }, current: true };
}

/** The records of some that are also used on a site someone doesn't work on. */
export async function closedTo(db: D1Database, sites: number[] | undefined, all: Records): Promise<{ [T in Changeable]?: Set<number> }> {
	if (!sites) return {};
	const tables = ["orders", "creatives", "sponsors"] as const;
	const found = await db.batch<{ id: number }>(
		tables.map((table) =>
			db
				.prepare(`SELECT id FROM ${table} WHERE id IN (SELECT value FROM json_each(?)) AND id IN (${beyond(table, sites)})`)
				.bind(JSON.stringify(all[table].map((one) => one.id))),
		),
	);
	return Object.fromEntries(tables.map((table, at) => [table, new Set(found[at].results.map((one) => one.id))]));
}

/** The columns a change can write. Everything it is asked for goes in as one value, so that a change to a hundred costs as few trips as one. */
const COLUMNS: Record<Changeable, string[]> = {
	orders: ["starts", "ends", "status", "labels", "facts", "archived"],
	flights: ["starts", "ends", "enabled"],
	creatives: ["labels", "facts"],
	sponsors: ["labels", "facts"],
};

/**
 * Do it, and say which ones stayed as they were. What was changed after `seen`
 * is left alone, with whatever goes along with it.
 */
export async function changeMany(
	db: D1Database,
	table: Changeable,
	ids: number[],
	asked: Asked,
	actor: Actor,
	now: number,
	seen: number,
): Promise<{ done: number[]; left: { id: number; why: string }[] }> {
	await ready(db);
	if (ids.length > MOST) throw new Problem(`Change ${MOST} records at a time.`);
	const all = await load(db, { ...(await wantMany(db, table, ids, now)), sites: actor.sites });
	const planned = plan(all, table, ids, asked, now, await closedTo(db, actor.sites, all));
	const can = planned.filter((one) => !one.why);
	const at = Math.min(seen, all.version);
	// A record is written with whatever goes along with it, or not at all. So flights that take their order along go together.
	const orderOf = new Map(all.flights.map((one) => [one.id, one.order_id]));
	const takes = new Set(table === "flights" ? can.flatMap((one) => one.writes.flatMap((write) => (write.table === "orders" ? [write.id] : []))) : []);
	const bound = (one: Planned): Planned[] => {
		const order = orderOf.get(one.id) ?? 0;
		return takes.has(order) ? can.filter((each) => orderOf.get(each.id) === order) : [one];
	};
	const movedBy = ({ table: its, id, set }: Planned["writes"][number]) => movedIn(ONE[its], all[its].find((one) => one.id === id) ?? {}, set);
	const lines = can.flatMap((one) => {
		const group = bound(one).flatMap((each) => each.writes.map((write) => [ONE[write.table], write.id]));
		return [
			...one.writes.map((write) => ({ record: ONE[write.table], id: write.id, what: write.what, moved: movedBy(write), group })),
			...one.logs.map((log) => ({ ...log, moved: PRICES_MOVED, group })),
		];
	});
	if (lines.length === 0) return { done: [], left: planned.map(({ id, why = "" }) => ({ id, why })) };
	const [logged] = await db.batch<{ record: string; record_id: number }>([
		db
			.prepare(
				`INSERT INTO changes (at, actor, via, record, record_id, what, moved)
				SELECT ?1, ?2, ?3, value->>'record', value->>'id', value->>'what', value->>'moved' FROM json_each(?4) line
				WHERE NOT EXISTS (SELECT 1 FROM json_each(line.value, '$.group') its JOIN changes c ON c.record = its.value->>0 AND c.record_id = its.value->>1 WHERE c.id > ?5)
				ORDER BY line.key RETURNING record, record_id`,
			)
			.bind(now, actor.name, actor.via, JSON.stringify(lines), at),
		// Only where its own line went in just now.
		...(Object.keys(COLUMNS) as Changeable[]).flatMap((its) => {
			const some = can.flatMap((one) => one.writes.filter((write) => write.table === its));
			const columns = COLUMNS[its].filter((name) => some.some((write) => name in write.set));
			if (some.length === 0) return [];
			return [
				db
					.prepare(
						`UPDATE ${its} SET ${columns.map((name) => `${name} = CASE WHEN json_type(line.value, '$.set.${name}') IS NULL THEN ${its}.${name} ELSE line.value->>'$.set.${name}' END`).join(", ")}
						FROM json_each(?1) line WHERE ${its}.id = line.value->>'id'
						AND EXISTS (SELECT 1 FROM changes c WHERE c.record = ?2 AND c.record_id = ${its}.id AND c.id > ?3 AND c.at = ?4 AND c.actor = ?5 AND c.what = line.value->>'what')`,
					)
					.bind(JSON.stringify(some), ONE[its], at, now, actor.name),
			];
		}),
	]);
	const wrote = new Set(logged.results.map((one) => `${one.record} ${one.record_id}`));
	const isDone = (one: Planned) => one.writes.every((write) => wrote.has(`${ONE[write.table]} ${write.id}`));
	return {
		done: can.filter(isDone).map((one) => one.id),
		left: planned.flatMap((one) => (one.why ? [{ id: one.id, why: one.why }] : isDone(one) ? [] : [{ id: one.id, why: "Someone changed it meanwhile." }])),
	};
}
