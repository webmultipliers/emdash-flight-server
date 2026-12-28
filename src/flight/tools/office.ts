/** What an AI app does around the ads: notes, files in and out, accounting, other tools, the server's choices and its guides. */

import { z } from "zod";
import { setSteps } from "../advertise.ts";
import { booksFile, booksOf, bookish, DATES, NAMES, PROGRAMS, saveBooks } from "../books.ts";
import { ABOUT, connectionsOf, dropConnection, saveConnection, sendTest, setConnected } from "../connections.ts";
import { FILES } from "../feeds.ts";
import { chooseFor, exampleFile, fetchPictures, importing, importNow, MOST_IMPORT, originOf, putAway, readImport, undoImport } from "../import.ts";
import { MADE } from "../imports/plan.ts";
import { fileOf, leaving } from "../leave.ts";
import { addNote, closeNote, isNoted, notesOf, readersOf } from "../notes.ts";
import { waiting } from "../screens/import.ts";
import { dropRules, FATES, keptOut, rulesOf, saveRules, SURE } from "../rules.ts";
import { LOOKS_BACK } from "../screens/traffic.ts";
import { Problem } from "../store.ts";
import { addDays } from "../time.ts";
import { PLANS, setPlan } from "../usage.ts";
import { type Desk, id, load, some, type Tool, tool, UNTRUSTED } from "./shared.ts";

const FATE = Object.keys(FATES) as [keyof typeof FATES, ...(keyof typeof FATES)[]];
const at = (seconds: number): string | undefined => (seconds > 0 ? new Date(seconds * 1000).toISOString() : undefined);

const SIGNS: Record<string, string> = { lt: "<", gt: ">", quot: '"', "#39": "'", amp: "&" };
const BREAKS = ["p", "tr", "pre", "table"];
const SILENT = ["script", "style", "picture"];

/** A page of the guide as words, with its headings, lists and links kept. It is read piece by piece, and is text for a language model, never HTML again. */
export function wordsOf(html: string): string {
	let words = "";
	let silent = "";
	let link = "";
	for (const [piece, close, tag, rest] of html.matchAll(/<![^>]*>|<(\/?)([a-z]\w*)([^>]*)>|[^<]+|</gi)) {
		const name = tag?.toLowerCase();
		if (silent) {
			if (close && name === silent) silent = "";
		} else if (piece.startsWith("<!")) continue;
		else if (name === undefined) words += piece.replace(/&(lt|gt|quot|#39|amp);/g, (_, sign: string) => SIGNS[sign]);
		else if (!close && SILENT.includes(name)) silent = name;
		else if (/^h\d$/.test(name)) words += close ? "\n" : `\n\n${"#".repeat(Number(name[1]))} `;
		else if (name === "li" && !close) words += "\n- ";
		else if ((name === "td" || name === "th") && close) words += " | ";
		else if (BREAKS.includes(name) && !close) words += "\n";
		else if (name === "a") {
			if (close && link) words += ` (${link})`;
			link = close ? "" : (/ href="(https?:[^"]*)"/.exec(rest)?.[1] ?? "");
		}
	}
	return words
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** The file that waits, what it would become, and what is still asked about it: what the Backup and import screen shows. */
async function theImport({ db, now }: Desk) {
	const all = await importing(db, now);
	const { waiting: one, finished } = all;
	const form = waiting(all).find((block) => block.type === "form");
	const fields = (form && "fields" in form ? form.fields : []) as unknown as {
		action_id: string;
		label: string;
		initial_value?: string;
		options?: { label: string; value: string }[];
	}[];
	return {
		note: UNTRUSTED,
		waiting: one && {
			...{ import_id: one.id, from: originOf(one.origin) },
			would_make: Object.fromEntries(MADE.map((table) => [table, one.plan.rows[table].length])),
			first_of_each: Object.fromEntries(MADE.map((table) => [table, one.plan.rows[table].slice(0, 5)])),
			wont_come: some(one.plan.left.slice(0, 100)),
			there_already: some(one.plan.used.slice(0, 100)),
			questions: fields.map(({ action_id: name, label, initial_value: is, options }) => ({ name, question: label, answer: is ?? "", options })),
		},
		finished: finished.map((each) => ({
			...{ import_id: each.id, from: originOf(each.origin), done: at(each.done), undone: at(each.undone) },
			made: Object.fromEntries(MADE.map((table) => [table, each.made[table].length])),
			pictures_to_fetch: each.made.pictures.length,
			left_out: some(each.made.left.slice(0, 100)),
		})),
	};
}

export const office: Record<string, Tool> = {
	notes: tool({
		description:
			"Notes on a record for whoever works here; its sponsor never sees them. look reads them and says who can be left one, add writes one, done says that it is dealt with, and delete takes it away. A note for someone emails them that it is there, never what it says.",
		input: z.object({
			do: z.enum(["look", "add", "done", "delete"]),
			kind: z.string().describe("The record's kind, such as orders, sponsors or requests"),
			id,
			text: z.string().default("").describe("For add"),
			for_person: z.string().default("").describe("For add: whom it is for, by their address from look. Empty is nobody in particular"),
			note_id: id.optional().describe("For done and delete"),
		}),
		destructive: true,
		async run(desk, { do: what, kind: table, id: which, text, for_person: address, note_id: one }) {
			const { db, library, actor, server, now } = desk;
			if (!isNoted(table)) throw new Problem("There are no notes on that kind of record.");
			const all = await load(desk, { now, ids: { [table]: [which] } });
			if (!(all[table] as { id: number }[]).some((each) => each.id === which)) throw new Problem("That is gone.");
			const readers = await readersOf(db, library, table, which);
			let result: string | undefined;
			if (what === "add") {
				const person = address === "" ? "" : readers.find((each) => each.email.toLowerCase() === address.toLowerCase())?.id;
				if (person === undefined) throw new Problem("Nobody with that address can open this record.");
				result = await addNote(db, library, { table, id: which, text, person }, { ...actor, id: "" }, now, server);
			}
			if (what === "done" || what === "delete") {
				if (!one || !(await notesOf(db, table, which)).some((each) => each.id === one)) throw new Problem("That note isn’t on this record.");
				await closeNote(db, one, { id: "", name: actor.name, administrator: actor.via === "mcp" }, now, what === "delete");
				result = what === "delete" ? "Deleted." : "Done.";
			}
			return {
				note: UNTRUSTED,
				result,
				notes: (await notesOf(db, table, which)).map((each) => ({
					...{ note_id: each.id, at: at(each.at), by: each.actor, text: each.text },
					...{ for_person: each.address || undefined, done: at(each.done) },
				})),
				can_be_left_one: readers.map((each) => each.email),
			};
		},
	}),
	guide: tool({
		description:
			"This server's own guides: how to sell, book, take payments, put ads on a website and everything else, for the version it runs. Without a page it lists them. Read one before explaining how something works here.",
		input: z.object({
			page: z.string().default("").describe("Its name, from the list"),
			part: z.string().default("").describe("Only the part under this heading, from the page's list of headings"),
		}),
		destructive: false,
		async run({ docs: given }, { page, part }) {
			// Astro makes these pages as the server is built, so nothing but a built server has them.
			const docs = await (given ?? (await import("../../docs.ts")).docs)();
			const one = Object.hasOwn(docs, page) ? docs[page] : undefined;
			if (page !== "" && !one) throw new Problem(`There is no page “${page}”. There are ${Object.keys(docs).join(", ")}.`);
			if (!one) return { pages: Object.entries(docs).map(([name, { title, headings }]) => ({ page: name, title, parts: headings.map((each) => each.text) })) };
			const parts = wordsOf(one.html).split(/\n(?=## )/);
			const its = part === "" ? parts : parts.filter((each) => each.split("\n")[0].replace(/^## /, "").trim() === part);
			if (its.length === 0) throw new Problem(`That page has the parts ${one.headings.map((each) => each.text).join(", ")}.`);
			return { page, title: one.title, text: its.join("\n") };
		},
	}),
	accounting: tool({
		description:
			"Files for QuickBooks Online or Xero, for a month that is over: its journal, or its invoices. look says what each account is called and which months have invoices, accounts names them as the operator's program does, and file gives the file's text. The operator imports it there.",
		input: z.object({
			do: z.enum(["look", "accounts", "file"]),
			month: z.string().default("").describe("For file, as YYYY-MM"),
			currency: z.string().default("USD").describe("For file"),
			file: z.enum(["journal", "invoices"]).default("journal"),
			site_id: id.optional().describe("For file: only this site"),
			accounts: z
				.object({
					program: z.enum(Object.keys(PROGRAMS) as [string, ...string[]]),
					payments: z.enum(["journal", "invoices"]).describe("Whether payments are in the journal, or kept in the program on imported invoices"),
					...Object.fromEntries(Object.entries(NAMES).map(([name, about]) => [name, z.string().describe(`The account for: ${about}`)])),
					tax: z.string().describe("Xero's tax rate for lines without tax"),
					taxed: z.string().describe("Xero's tax rate for invoices with some"),
					item: z.string().describe("QuickBooks' product or service on invoices"),
					dates: z.enum(Object.keys(DATES) as [string, ...string[]]).describe("How QuickBooks reads days"),
				})
				.partial()
				.optional()
				.describe("For accounts: what to change. The rest stays"),
		}),
		destructive: false,
		async run(desk, { do: what, month, currency, file, site_id: which, accounts }) {
			const { db, now } = desk;
			if (what === "accounts") await saveBooks(db, { ...(await booksOf(db)), ...accounts });
			if (what !== "file") {
				const { books, papers } = await bookish(db, now);
				return { note: UNTRUSTED, accounts: books ?? "Not named yet, so there are no files.", months_with_invoices: papers };
			}
			const site = which === undefined ? undefined : (await load(desk, { now })).sites.find((one) => one.id === which);
			if (which !== undefined && !site) throw new Problem(`There is no site ${which}.`);
			const made = await booksFile(db, new URLSearchParams({ month, currency: currency.toUpperCase(), file, site: site?.key ?? "" }), now);
			if (typeof made === "string") throw new Problem(made);
			return { note: UNTRUSTED, ...made };
		},
	}),
	settings: tool({
		description:
			"Two choices about the server itself: the Cloudflare plan it is on, so that it warns before that plan's limits, and whether the Overview shows the first steps to a sale.",
		input: z.object({
			plan: z.enum(Object.keys(PLANS) as [keyof typeof PLANS, ...(keyof typeof PLANS)[]]).optional(),
			first_steps: z.boolean().optional(),
		}),
		destructive: false,
		async run({ db }, { plan, first_steps: steps }) {
			if (plan === undefined && steps === undefined) throw new Problem("Say what to change.");
			if (plan !== undefined) await setPlan(db, plan);
			if (steps !== undefined) await setSteps(db, steps);
			return { result: "Saved." };
		},
	}),
	traffic_quality: tool({
		description:
			"What counts as a view: whether views from hosting companies' networks and from browsers that a program runs count, who is blocked (addresses, networks, countries, browsers), which networks always count, the limits there are, and what becomes of flagged views. look says the rules for every website and of each website that has its own, and what was left out in the last 30 days. save changes only what is given, for every website or, with site_id, for one alone, which has its own rules from then on. use_common deletes a website's own. It changes what sponsors' results count from then on, and never what was counted, so ask the operator first and never suggest a limit without a reason from their own numbers.",
		input: z.object({
			do: z.enum(["look", "save", "use_common"]),
			site_id: id.optional().describe("One website alone. Leave out for the rules of every website"),
			hosting: z.enum(FATE).optional().describe("Views from hosting companies: out shows ads and doesn't count them, none shows no ads, count counts them"),
			automated: z.enum(FATE).optional().describe("The same for browsers that say a program runs them"),
			blocked: z.enum(["out", "none"]).optional().describe("What the blocked ones get: ads that don't count, or none"),
			addresses: z.array(z.string()).optional().describe("Blocked addresses and ranges, such as 203.0.113.0/24. The whole list"),
			networks: z.array(z.string()).optional().describe("Blocked networks by number, such as AS64500. The whole list"),
			countries: z.array(z.string()).optional().describe("Blocked countries by two letters. The whole list"),
			agents: z.array(z.string()).optional().describe("Parts of the names of blocked browsers. The whole list"),
			trusted: z.array(z.string()).optional().describe("Networks that always count. The whole list"),
			day_most: z.number().int().min(0).optional().describe("Most views of one flight in its placement a day. 0 is no limit"),
			placement_hour: z.number().int().min(0).optional().describe("Most views in a placement an hour. What is over it is flagged. 0 is no limit"),
			network_hour: z.number().int().min(0).optional().describe("The same for one network in a placement"),
			click_after: z.number().int().min(0).optional().describe("Seconds before a click counts. 0 is one second"),
			judging: z.boolean().optional().describe("Whether the server looks for views that aren't readers"),
			sure: z
				.enum(Object.keys(SURE) as [keyof typeof SURE, ...(keyof typeof SURE)[]])
				.optional()
				.describe("How sure it is before it flags: very flags the least"),
			flagged: z.enum(["wait", "out"]).optional().describe("Flagged views count until the operator decides, or are taken out right away"),
			emails: z.boolean().optional().describe("Whether the operator gets an email about flagged views"),
		}),
		destructive: true,
		async run({ db, actor, now }, { do: what, site_id: site = 0, ...values }) {
			let result: string | undefined;
			if (what === "save") {
				if (Object.keys(values).length === 0) throw new Problem("Say what to change.");
				result = await saveRules(db, site, values, actor, now);
			}
			if (what === "use_common") result = await dropRules(db, site, actor, now);
			const today = new Date(now * 1000).toISOString().slice(0, 10);
			const [rules, { counted, refused }] = await Promise.all([rulesOf(db), keptOut(db, addDays(today, -LOOKS_BACK))]);
			const { 0: common, ...own } = Object.fromEntries(rules);
			return { note: UNTRUSTED, result, every_website: common, own_rules: own, last_30_days: { counted, left_out: refused } };
		},
	}),
	connections: tool({
		description: `Other tools this server tells about its records, or that read files of them. look lists them, save adds or changes one, on and off switch it, test sends it a message, and delete ends it. Its key, the address it uses and contact details stay on the Connections screen, where a person gives them out. One that is told (send) covers ${Object.keys(ABOUT).join(", ")}; one that reads (read) covers ${Object.keys(FILES).join(", ")}. What it gets leaves this server, so ask the operator first.`,
		input: z.object({
			do: z.enum(["look", "save", "on", "off", "test", "delete"]),
			connection_id: id.optional().describe("Leave out with save to add one"),
			kind: z.enum(["send", "read"]).optional().describe("For a new one"),
			name: z.string().optional(),
			url: z.string().optional().describe("For one that is told: where messages go, from https:// on"),
			covers: z.array(z.string()).optional(),
		}),
		destructive: true,
		async run({ db, actor, now }, { do: what, connection_id: which, kind, name, url, covers }) {
			const old = (await connectionsOf(db)).find((one) => one.id === which);
			if (which !== undefined && !old) throw new Problem("That connection is gone.");
			if (!old && what !== "look" && what !== "save") throw new Problem("Give the connection.");
			let result: string | undefined;
			if (what === "save") {
				const values = { name: name ?? old?.name, url: url ?? old?.url, covers: covers ?? old?.covers.split(","), people: old?.people === 1 };
				result = await saveConnection(db, old?.kind ?? kind ?? "", old?.id ?? null, values, actor, now);
				if (!old) result = "Added. A person copies its key, or its addresses, on the Integrations screen.";
			}
			if (old && (what === "on" || what === "off")) result = await setConnected(db, old.id, what === "on", actor, now);
			if (old && what === "test") result = await sendTest(db, old.id, now);
			if (old && what === "delete") result = await dropConnection(db, old.id, actor, now);
			return {
				note: UNTRUSTED,
				result,
				connections: (await connectionsOf(db)).map((one) => ({
					...{ connection_id: one.id, kind: one.kind, name: one.name, covers: one.covers.split(","), on: one.enabled === 1 },
					...{ contact_details: one.people === 1, last_worked: at(one.used), problem: one.error || undefined },
				})),
			};
		},
	}),
	import_bookings: tool({
		description:
			"Bring bookings here from a spreadsheet (CSV), a report of Google Ad Manager, Paved's list of sponsorships, or a copy of Revive Adserver's database (SQL). read keeps the file's text and says what it would become and what it doesn't say, answer answers those questions, and import makes the records: always as drafts, with nobody emailed. pictures copies some more of them from the old server, put_away forgets a file, undo deletes what an import made, until something uses it, and example gives a spreadsheet to fill in. Never guess an answer: ask the operator.",
		input: z.object({
			do: z.enum(["look", "example", "read", "answer", "import", "pictures", "put_away", "undo"]),
			import_id: id.optional().describe("For all but look, example and read"),
			text: z.string().optional().describe("For read: all of the file, as text"),
			answers: z.record(z.string(), z.string()).default({}).describe("For answer: each question's name with its answer, one of its options where it has them"),
		}),
		destructive: true,
		async run(desk, { do: what, import_id: which, text, answers }) {
			const { db, library, bucket, server, actor, now } = desk;
			const shelf = { library, bucket };
			if (what === "example") return { name: "bookings.csv", text: await exampleFile(db, now) };
			if (what === "look") return theImport(desk);
			if (what === "read") {
				const file = new TextEncoder().encode(text ?? "");
				if (file.length === 0) throw new Problem("Give the file’s text.");
				if (file.length > MOST_IMPORT) throw new Problem("That file is too large.");
				await readImport(db, file, actor, now);
				return { result: "Read. Nothing is imported yet.", ...(await theImport(desk)) };
			}
			if (which === undefined) throw new Problem("Give the import.");
			let result = "";
			if (what === "answer") {
				const { waiting: one, questions } = await theImport(desk).then((all) => ({ ...all, questions: all.waiting?.questions ?? [] }));
				if (one?.import_id !== which) throw new Problem("That file was imported or put away already.");
				for (const [name, answer] of Object.entries(answers)) {
					const asked = questions.find((each) => each.name === name);
					if (!asked) throw new Problem(`Nothing asks “${name}”. The questions are ${questions.map((each) => each.name).join(", ")}.`);
					if (asked.options && !asked.options.some((each) => each.value === answer))
						throw new Problem(`“${name}” takes ${asked.options.map((each) => `“${each.value}”`).join(", ")}.`);
				}
				// The form sends all of its answers, and a column it leaves out is no longer one.
				await chooseFor(db, which, { ...Object.fromEntries(questions.map((each) => [each.name, each.answer])), ...answers });
				result = "This is what comes now.";
			}
			if (what === "import") result = `Imported: ${await importNow(db, which, actor, now)} records. Get their pictures with pictures, if there are any.`;
			if (what === "pictures") result = `Pictures left to copy: ${await fetchPictures(db, shelf, which, server, actor, now)}.`;
			if (what === "put_away") {
				await putAway(db, which);
				result = "Nothing was imported.";
			}
			if (what === "undo") result = `Undone. Deleted: ${await undoImport(db, shelf, which, actor, now)} records.`;
			return { result, ...(await theImport(desk)) };
		},
	}),
	leave_for_revive: tool({
		description:
			"The other way: the records as SQL for a new, empty Revive Adserver, and what of them it can't hold. Everything in it is paused or over. Without whole, only what it would have, because the file can be long.",
		input: z.object({ whole: z.boolean().default(false) }),
		destructive: false,
		async run({ db, server, now }, { whole }) {
			const { sql, made, left } = await leaving(db, server, now);
			return { note: UNTRUSTED, would_have: made, cant_hold: some(left), size: sql.length, ...(whole && { name: fileOf(now), text: sql }) };
		},
	}),
};
