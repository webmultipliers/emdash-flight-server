/**
 * The people who aren't administrators: the job each has, and on which sites.
 * EmDash signs them in and Flight decides what they see and change. Someone
 * without a job sees nothing. What isn't named here takes an administrator.
 */

import { allowed, isBoard } from "./board.ts";
import type { ActionElement, Block, BlockInteraction } from "@emdash-cms/blocks/server";

import { ADMINISTRATOR } from "./alerts.ts";
import { type Listed, load, naming } from "./load.ts";
import { withoutLinks } from "./links.ts";
import { ready } from "./schema.ts";
import { beyond, isShared } from "./scope.ts";
import type { View } from "./screens.ts";
import { said } from "./screens/shared.ts";
import { sellers } from "./sites.ts";
import { type Actor, Problem, type Values } from "./store.ts";

/** Each job includes the ones before it. */
export const JOBS = { read: "Read only", sell: "Sell and book", manage: "Sell, book and manage placements" } as const;
export type Job = keyof typeof JOBS;
const isJob = (value: unknown): value is Job => typeof value === "string" && Object.hasOwn(JOBS, value);

/** Who is asking. Without a job, an administrator. Without sites, all of them. */
export interface Person {
	job?: Job;
	sites?: number[];
}

/** Someone who can sign in, on the Team screen. */
export interface Someone extends Person {
	id: string;
	name: string;
	email: string;
	administrator: boolean;
}

const RANK: Job[] = ["read", "sell", "manage"];
/** The least that each press or form takes. */
const TAKES: Record<string, Job> = {
	...{ go: "read", report: "read", finances: "read", test: "read", trial: "read", find: "read", activity: "read", "view-save": "read", "view-drop": "read" },
	...{ book: "sell", renew: "sell", payment: "sell", "payment-off": "sell", credit: "sell", "credit-use": "sell", split: "sell", prices: "sell" },
	...{ invoice: "sell", "invoice-note": "sell", "invoice-new": "sell", "invoice-off": "sell" },
	...{
		"credit-back": "sell",
		"credit-end": "sell",
		pause: "sell",
		resume: "sell",
		"link-new": "sell",
		"link-off": "sell",
		"teller-new": "sell",
		"teller-off": "sell",
		figure: "sell",
		"figure-off": "sell",
		"show-ask": "sell",
		"show-off": "sell",
	},
	...{
		answer: "sell",
		offered: "sell",
		unlist: "sell",
		agree: "sell",
		notice: "sell",
		touch: "sell",
		enlist: "sell",
		stage: "sell",
		"agree-stop": "sell",
		propose: "sell",
		"proposal-new": "sell",
		"proposal-off": "sell",
		"proposal-drop": "sell",
		letter: "sell",
		"letter-skip": "sell",
		ads: "sell",
		preview: "sell",
		"preview-off": "sell",
		"link-again": "sell",
		"link-works": "sell",
		change: "sell",
		amend: "sell",
		"change-use": "sell",
		choose: "sell",
		talk: "sell",
		redeemed: "sell",
		take: "sell",
	},
	...{ archive: "sell", "bring-back": "sell", save: "sell", delete: "sell", move: "sell" },
	...{ "take-out": "manage", "are-readers": "manage", pick: "manage", "pick-use": "manage", "pick-drop": "manage" },
	advertise: "sell",
	...{ note: "sell", "note-done": "read", "note-drop": "sell" },
	...{ many: "sell", "many-do": "sell" },
	...{ "template-keep": "sell", template: "sell", "template-drop": "sell" },
};
/** The least that a change to each kind of record takes. A site is an administrator's. */
const CHANGES: Partial<Record<Listed, Job>> = {
	...{ sponsors: "sell", creatives: "sell", orders: "sell", flights: "sell", mentions: "sell", requests: "sell", letters: "sell" },
	...{ placements: "manage", packages: "manage", codes: "manage", prospects: "sell" },
};
/** The screens everyone with a job opens. Any other is about the server itself, and takes an administrator. */
const OPEN: View[] = [
	...(["overview", "requests", "deals", "letters", "templates", "availability", "test", "trial", "reports", "finances", "activity"] as const),
	...(["orders", "flights", "creatives", "sponsors", "mentions", "placements", "packages", "codes", "prospects", "sites", "emails"] as const),
];

/** Whether a job is enough for a change to one kind of record. */
export const changes = (job: Job, table: Listed): boolean => enough(job, CHANGES[table]);

const enough = (job: Job, least: Job | undefined): boolean => least !== undefined && RANK.indexOf(job) >= RANK.indexOf(least);
/** Templates have no site, and hold what one asks and writes. So they are for whoever works on all of them. */
const apart = (sites: number[] | undefined, what: unknown): boolean => sites !== undefined && String(what).startsWith("template");
export const canSee = ({ job, sites }: Person, view: View): boolean => job === undefined || (OPEN.includes(view) && !apart(sites, view));

/** A press or a form: what it does, and the record it is about, if there is one. */
interface Asked {
	verb: string;
	table?: Listed;
	id?: number;
	/** Whether it needs no record: a new one, or the several that a form ticks. */
	added?: boolean;
	/** Whether it only makes something of the record, and changes nothing in it. */
	uses?: boolean;
}

/** What a button or a form does. A form names its record in its action, and a button in its value. */
function read(action: string, value?: unknown): Asked {
	const [verb, table, which] = action.split(":");
	const about = (value ?? {}) as { view?: Listed; id?: unknown };
	const id = (some: unknown) => (Number.isInteger(Number(some)) && Number(some) > 0 ? Number(some) : undefined);
	switch (verb) {
		case "save":
			return { verb, table: table as Listed, id: id(which), added: which === "new" };
		// What each of these changes doesn't depend on what the action says it does.
		case "talk":
		case "redeemed":
			return { verb, table: "creatives", id: id(which) };
		case "ads":
			return { verb, table: "flights", id: id(which) };
		case "take":
			return { verb, table: "sponsors", id: id(which) };
		case "credit":
			return { verb, table: table === "sponsors" ? "sponsors" : "orders", id: id(which) };
		case "credit-end":
			return { verb, table: "sponsors", id: id(about.id) };
		case "payment":
		case "credit-use":
		case "amend":
		case "split":
		case "prices":
		case "invoice":
		case "invoice-note":
		case "figure":
		case "notice":
		case "renew":
			return { verb, table: "orders", id: id(which) };
		case "agree":
			return { verb, table: "orders", id: id(which) };
		case "touch":
			return { verb, table: "prospects", id: id(which) };
		case "enlist":
			return { verb, table: "prospects", id: id(value) };
		case "agree-stop":
			return { verb, table: "orders", id: id(value) };
		// A proposal says what a package is, so whoever sells can write one without changing packages.
		case "propose":
			return { verb, table: table === "packages" ? "packages" : "orders", id: id(which), uses: true };
		case "proposal-new":
		case "proposal-off":
		case "proposal-drop":
			return { verb, table: about.view === "packages" ? "packages" : "orders", id: id(about.id), uses: true };
		case "answer":
			return { verb, table: "requests", id: id(which), added: table === "several" };
		case "letter":
			return { verb, table: "letters", id: id(which) };
		case "preview":
			return { verb, table: "creatives", id: id(table) };
		case "pick":
			return { verb, table: "placements", id: id(table) };
		case "archive":
		case "bring-back":
		case "delete":
		case "stage":
			return { verb, table: about.view, id: id(about.id) };
		case "pause":
		case "resume":
			return { verb, table: "orders", id: id(value) };
		case "link-new":
		case "link-off":
		case "teller-new":
		case "teller-off":
		case "figure-off":
		case "show-ask":
		case "show-off":
		case "payment-off":
		case "credit-back":
		case "invoice-new":
		case "invoice-off":
			return { verb, table: "orders", id: id(about.id) };
		case "letter-skip":
			return { verb, table: "letters", id: id(value) };
		case "preview-off":
		case "link-again":
		case "link-works":
			return { verb, table: "creatives", id: id(value) };
		case "pick-use":
			return { verb, table: "placements", id: id(about.id) };
		case "take-out":
		case "are-readers":
			return { verb, table: "placements", id: id((value as { placement?: unknown } | undefined)?.placement) };
		// It books an ad in the placement, and changes nothing about it.
		case "advertise":
			return { verb, table: "placements", id: id(about.id), uses: true };
		case "move":
			return { verb, table: "flights", id: id(about.id) };
		// A note changes nothing in its record. Whose it is to close is asked in notes.ts.
		case "note":
			return { verb, table: table as Listed, id: id(which), uses: true };
		// Which records those are, and whether each is theirs to change, is looked at where it is worked out (many.ts).
		case "many":
			return { verb, table: table as Listed, added: true };
		case "many-do":
			return { verb, table: about.view, added: true };
		case "pick-drop":
			return { verb, table: "placements", id: id(value) };
		default:
			return { verb };
	}
}

/** Whether a job takes this, whatever the record. */
export function may({ job, sites }: Person, action: string, value?: unknown): boolean {
	if (job === undefined) return true;
	const { verb, table, uses } = read(action, value);
	if (apart(sites, verb) || apart(sites, (value as { view?: unknown } | undefined)?.view)) return false;
	if (!enough(job, TAKES[verb])) return false;
	if (verb === "go") {
		const { view, id } = (value ?? {}) as { view?: View; id?: unknown };
		return OPEN.includes(view as View) && ((id !== "new" && id !== "many") || enough(job, CHANGES[view as Listed]));
	}
	return table === undefined || uses || enough(job, CHANGES[table]);
}

/** Whether someone changes anything here, or only reads. */
export const works = ({ job }: Person): boolean => job !== "read";

/** Who is asking, or a refusal when nobody gave them a job. */
export async function whoIs(db: D1Database, user: { id: string; role: number } | undefined): Promise<Person | null> {
	if (!user) return null;
	if (user.role >= ADMINISTRATOR) return {};
	await ready(db);
	const found = await db.prepare("SELECT job, sites FROM staff WHERE person = ?").bind(user.id).first<{ job: string; sites: string }>();
	if (!found || !isJob(found.job)) return null;
	if (found.sites === "") return { job: found.job };
	return { job: found.job, sites: await limitedTo(db, found.sites.split(",").map(Number)) };
}

/** The sites someone is limited to, with the emails that are sold with them. Where there is no other one, everything is theirs, also what isn't used yet. */
export async function limitedTo(db: D1Database, sites: number[]): Promise<number[] | undefined> {
	const { results } = await db.prepare("SELECT id, sold_with FROM sites").all<{ id: number; sold_with: number }>();
	const theirs = results.filter((one) => sites.includes(one.id) || sites.includes(one.sold_with));
	return theirs.length < results.length ? [...sites, ...theirs.map((one) => one.id).filter((id) => !sites.includes(id))] : undefined;
}

const NOT_YOURS = "Your job here doesn’t include that. Ask an administrator.";

/** Whether a record is also used on a site this person doesn't work on. */
export async function reaches(db: D1Database, { sites }: Person, table: string | undefined, id: number): Promise<boolean> {
	if (!sites || !table) return false;
	// An email or a request opens its order's private page, so it is as shared as that order is.
	if (table === "letters" || table === "requests") {
		const its = await db
			.prepare(`SELECT order_id FROM ${table === "letters" ? "letters" : "sponsor_requests"} WHERE id = ?`)
			.bind(id)
			.first<{ order_id: number | null }>();
		return its?.order_id ? reaches(db, { sites }, "orders", its.order_id) : false;
	}
	if (!isShared(table)) return false;
	return (
		(await db
			.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND id IN (${beyond(table, sites)})`)
			.bind(id)
			.first()) !== null
	);
}

/** Which ad a sponsor's change is about. */
export async function adOfChange(db: D1Database, id: unknown): Promise<number> {
	const change = await db.prepare("SELECT creative_id FROM ad_answers WHERE id = ?").bind(id).first<{ creative_id: number }>();
	if (!change) throw new Problem("That change is gone.");
	return change.creative_id;
}

/** Refuse what someone's job or sites don't include, before anything is done. What a form names is checked where it is saved. */
export async function permit(db: D1Database, person: Person, interaction: BlockInteraction, now: number): Promise<void> {
	if (person.job === undefined || interaction.type === "page_load") return;
	const { action_id: action } = interaction;
	const value = interaction.type === "block_action" ? interaction.value : undefined;
	if (!may(person, action, value)) throw new Problem(NOT_YOURS);
	if (
		!person.sites ||
		["go", "find", "report", "finances", "test", "trial", "activity", "note-done", "note-drop", "view-save", "view-drop"].includes(action.split(":")[0])
	)
		return;

	const asked = read(action, value);
	const about: [Listed, number][] = asked.table && asked.id ? [[asked.table, asked.id]] : [];
	if (asked.table && !asked.id && !asked.added) throw new Problem("That is gone.");
	if (asked.verb === "answer" && asked.added && interaction.type === "form_submit")
		for (const id of Array.isArray(interaction.values.requests) ? interaction.values.requests : []) about.push(["requests", Number(id)]);
	if (["change", "choose", "change-use"].includes(asked.verb)) {
		const id = asked.verb !== "change-use" ? Number(action.split(":")[2]) : Number((value as { change?: unknown } | undefined)?.change);
		about.push(["creatives", await adOfChange(db, id)]);
	}
	// Another picture goes in the ad itself, wherever that shows.
	if (asked.verb === "amend" && action.split(":")[1] === "use") {
		const change = await db
			.prepare("SELECT creative_id FROM order_changes WHERE id = ? AND order_id = ? AND kind = 'picture'")
			.bind(Number(action.split(":")[3]), asked.id ?? 0)
			.first<{ creative_id: number }>();
		if (change) about.push(["creatives", change.creative_id]);
	}
	const named = interaction.type === "form_submit" ? naming(interaction.values) : {};
	// Turns and later ads are read from the flight's own form, which names its new ad elsewhere.
	if (asked.verb === "ads" && interaction.type === "form_submit" && Number(interaction.values.add) > 0) named.creatives = [Number(interaction.values.add)];
	await inReach(db, person.sites, about, named, now);
}

/** Refuse a change to records that aren't theirs alone, or that names one of a site they don't work on. */
export async function inReach(
	db: D1Database,
	sites: number[],
	about: [Listed, number][],
	named: Partial<Record<Listed, number[]>>,
	now: number,
): Promise<void> {
	const all = await load(db, {
		now,
		sites,
		ids: Object.fromEntries(about.map(([table]) => [table, about.filter((one) => one[0] === table).map((one) => one[1])])),
	});
	for (const [table, id] of about) {
		if (!(all[table] as { id: number }[]).some((one) => one.id === id)) throw new Problem("That is gone, or belongs to a site you don’t work on.");
		if (await reaches(db, { sites }, table, id)) throw new Problem("It is also used on a site you don’t work on. Ask an administrator to change it.");
	}
	const seen = await load(db, { now, sites, ids: named });
	for (const [table, ids] of Object.entries(named) as [Listed, number[]][])
		if (ids.some((id) => !(seen[table] as { id: number }[]).some((one) => one.id === id)))
			throw new Problem("Something in this form is gone, or belongs to a site you don’t work on.");
}

/**
 * A screen without what this person can't do. A record's own form becomes its
 * words. What is left out here is refused by permit() as well.
 *
 * @param closed Whether the record is also used where they don't work.
 */
export function fitting(blocks: Block[], person: Person, closed: boolean): Block[] {
	const reads = closed || !works(person);
	const fits = (one: ActionElement): boolean =>
		!("action_id" in one) ||
		(may(person, one.action_id as string, "value" in one ? one.value : undefined) && !(closed && !(one.action_id as string).startsWith("go:")));
	const some = (list: Block[]): Block[] =>
		list.flatMap((block): Block[] => {
			switch (block.type) {
				case "form": {
					const { action_id: action } = block.submit;
					const looks = ["report", "finances", "test", "trial", "activity"].includes(action.split(":")[0]);
					if (looks || (may(person, action) && !closed)) return [block];
					return /^save:\w+:\d+$/.test(action) ? [said(block)] : [];
				}
				case "actions": {
					const elements = block.elements.filter(fits);
					return elements.length > 0 ? [{ ...block, elements }] : [];
				}
				// Text to copy can hold a link that lets whoever has it act as the sponsor.
				case "code":
					return [reads ? { ...block, code: withoutLinks(block.code) } : block];
				case "section":
					return [block.accessory && !fits(block.accessory) ? { ...block, accessory: undefined } : block];
				case "empty":
					return [{ ...block, ...(block.actions && { actions: block.actions.filter(fits) }) }];
				case "accordion": {
					const inside = some(block.blocks);
					return inside.some((one) => one.type !== "context") ? [{ ...block, blocks: inside }] : [];
				}
				case "columns":
					return [{ ...block, columns: block.columns.map(some) }];
				case "tab": {
					const panels = block.panels.map((panel) => ({ ...panel, blocks: some(panel.blocks) })).filter((panel) => panel.blocks.length > 0);
					const first = panels.findIndex((one) => one.label === block.panels[block.default_tab ?? 0]?.label);
					return panels.length > 0 ? [{ ...block, panels, default_tab: Math.max(first, 0) }] : [];
				}
				// Named one by one, so that a new kind of block is looked at here before anyone without the job for it gets it.
				case "banner":
				case "chart":
				case "context":
				case "divider":
				case "fields":
				case "header":
				case "image":
				case "meter":
				case "stats":
				case "table":
					return [block];
				default:
					if (isBoard(block)) return [allowed(block, (one) => works(person) && fits(one)) as unknown as Block];
					// The calendar is Flight's own kind of block, and only shows.
					return (block as { type: string }).type === "calendar" ? [block] : [];
			}
		});
	return some(blocks);
}

/** Everyone who can sign in, administrators first. */
export async function people(db: D1Database, users: D1Database): Promise<Someone[]> {
	await ready(db);
	const [{ results: all }, { results: staff }] = await Promise.all([
		users
			.prepare("SELECT id, name, email, role FROM users WHERE disabled = 0 ORDER BY role DESC, email LIMIT 200")
			.all<{ id: string; name: string | null; email: string; role: number }>(),
		db.prepare("SELECT person, job, sites FROM staff").all<{ person: string; job: string; sites: string }>(),
	]);
	return all.map(({ id, name, email, role }) => {
		const has = staff.find((one) => one.person === id);
		return {
			...{ id, name: name ?? "", email, administrator: role >= ADMINISTRATOR },
			...(has && isJob(has.job) && { job: has.job, ...(has.sites !== "" && { sites: has.sites.split(",").map(Number) }) }),
		};
	});
}

/** Give someone a job, or take it away. The log keeps who did. */
export async function setJob(db: D1Database, users: D1Database, id: string, values: Values, actor: Actor, now: number): Promise<string> {
	const someone = (await people(db, users)).find((one) => one.id === id);
	if (!someone) throw new Problem("That person is gone.");
	if (someone.administrator) throw new Problem("An administrator can do everything. Change their role under Users first.");
	const sites = sellers((await load(db, { now })).sites);
	const asked = (Array.isArray(values.sites) ? values.sites : []).map(Number);
	// With a single site the form doesn't ask.
	const chosen = sites.length === 1 ? sites : sites.filter((one) => asked.includes(one.id));
	const { job } = values;
	if (job !== "" && !isJob(job)) throw new Problem("Choose what they can do.");
	// With none ticked they would see every site, so that has to be said.
	const every = values.all === true;
	if (job !== "" && !every && chosen.length === 0) throw new Problem(sites.length === 0 ? "Add a site first." : "Choose their sites, or turn on every site.");
	const where = every ? "every site" : chosen.map((one) => one.name).join(", ");
	await db.batch([
		// The views someone saved for themselves are of no use to anyone else.
		...(job === "" ? [db.prepare("DELETE FROM views WHERE person = ?").bind(id)] : []),
		job === ""
			? db.prepare("DELETE FROM staff WHERE person = ?").bind(id)
			: db
					.prepare("INSERT INTO staff (person, job, sites) VALUES (?1, ?2, ?3) ON CONFLICT (person) DO UPDATE SET job = excluded.job, sites = excluded.sites")
					.bind(id, job, every ? "" : chosen.map((one) => one.id).join(",")),
		db
			.prepare("INSERT INTO changes (at, actor, via, record, record_id, what) VALUES (?, ?, ?, 'staff', 0, ?)")
			.bind(now, actor.name, actor.via, job === "" ? `${someone.email} has no access any more` : `${someone.email}: ${JOBS[job as Job]}, ${where}`),
	]);
	return job === "" ? "They no longer see anything here." : "Saved. It works from their next click.";
}

/** The latest changes to who can do what. */
export async function jobLog(db: D1Database): Promise<{ at: number; actor: string; what: string }[]> {
	return (
		await db.prepare("SELECT at, actor, what FROM changes WHERE record = 'staff' ORDER BY id DESC LIMIT 10").all<{ at: number; actor: string; what: string }>()
	).results;
}
