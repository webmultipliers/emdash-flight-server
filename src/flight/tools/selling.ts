/** What an AI app does to sell: proposals, insertion orders, the waiting list, prospects, public results and templates. */

import { z } from "zod";
import { askFor, lastParties, stopAsking } from "../agreements.ts";
import { HOLDS_FOR, propose, proposalsFrom, setProposal, type Source } from "../proposals.ts";
import { enlist, touch } from "../prospects.ts";
import { askToShow, showcaseAddress, showcaseOf, takeDown } from "../showcase.ts";
import { homeFor, Problem, type Records, siteOf, type Table } from "../store.ts";
import {
	dropTemplate,
	fill,
	FROM,
	KINDS,
	keepTemplate,
	readTemplates,
	saveTemplate,
	STARTS,
	takeTemplate,
	type Template,
	templateFile,
	templatesOf,
} from "../templates.ts";
import { addDays } from "../time.ts";
import { todayIn } from "../today.ts";
import { gather } from "../inside.ts";
import { offered, placeInLine, unlist } from "../waiting.ts";
import { agreement, proposed } from "./reading.ts";
import { day, type Desk, FIELDS, id, load, SWITCHED, type Tool, tool, told, UNTRUSTED } from "./shared.ts";

const one = <T extends { id: number }>(some: T[], which: number, what: string): T => {
	const found = some.find((each) => each.id === which);
	if (!found) throw new Problem(`There is no ${what} ${which}.`);
	return found;
};

/** Which proposals are meant: a package's or an order's. */
function sourceOf(package_id?: number, order_id?: number): [Source, number] {
	if ((package_id === undefined) === (order_id === undefined)) throw new Problem("Give a package or an order, not both.");
	return package_id === undefined ? ["orders", order_id as number] : ["packages", package_id];
}

/** What a template holds, with the names its record's fields have for a tool: cards are one list there, and many fields in a form. */
function sendable(kind: string, given: Record<string, string>): Record<string, string | boolean> {
	const fields = FIELDS[kind as Table];
	if (!fields) return given;
	const cards = kind === "creatives" ? gather("cards", given) : "";
	return Object.fromEntries(
		Object.entries({ ...given, ...(cards && { cards }) })
			.filter(([name]) => Object.hasOwn(fields, name))
			.map(([name, value]) => [name, fields[name].startsWith("true or false") ? (SWITCHED[value] ?? false) : value]),
	);
}

const saysTemplate = (each: Template) => ({
	...{ id: each.id, kind: each.kind, name: each.name, made: new Date(each.at * 1000).toISOString() },
	waits_for_a_yes: each.waits === 1 || undefined,
});

const screenOf = (each: Template): string => Object.keys(FROM).find((view) => FROM[view] === each.kind) as string;

/** Templates have no site, so they are for whoever works on all of them. */
const allSites = ({ actor }: Desk): void => {
	if (actor.sites) throw new Problem("Templates are for whoever works on every site.");
};

const lately = async (desk: Desk, view: Source, which: number) => {
	const all = await load(desk, { now: desk.now });
	const today = todayIn(all, desk.now);
	const made = await proposalsFrom(desk.db, view, which);
	return made.slice(0, 20).map((each) => proposed(each, desk.server, today.site(each.site_id)));
};

const paper = async ({ db }: Desk, which: number, all: Records) => agreement(db, one(all.orders, which, "order"), all);

export const selling: Record<string, Tool> = {
	proposal: tool({
		description:
			"Write a proposal: what is offered to one sponsor, from a package or a draft order, as a page with a private link that the operator sends. Its words are kept as they are now and never change. The sponsor can say yes on it: to a package, which makes a request, or to a draft order, which then waits to be authorized. accepted says when. new_link and turn_off change its link, and delete removes it. The answer lists the proposals of that package or order. Nobody is emailed.",
		input: z.object({
			do: z.enum(["make", "new_link", "turn_off", "delete"]),
			package_id: id.optional().describe("What it offers, or the draft order in order_id"),
			order_id: id.optional(),
			proposal_id: id.optional().describe("For all but make"),
			sponsor: z.string().default("").describe("For make: who it is for, as they read it"),
			note: z.string().default("").describe("For make: a few words to them, which they read first"),
			starts: day.optional().describe("For make from a package: the first day"),
			page: z.string().default("").describe("For make, where the package lets a sponsor pick one page: its key"),
			price: z.string().default("").describe("For make from a package: another price than its own, such as 700.00"),
			ends: day.optional().describe(`For make: the last day the price holds. Without it, ${HOLDS_FOR} days`),
			past: z.boolean().default(false).describe("For make: say what its placements did in the last 30 days"),
		}),
		destructive: true,
		async run(desk, { do: what, package_id, order_id, proposal_id, starts, ends, ...values }) {
			const { db, actor, now } = desk;
			const [view, which] = sourceOf(package_id, order_id);
			let result: string;
			if (what === "make") {
				const { sites } = await load(desk, { now });
				const until = ends ?? addDays(todayIn({ sites }, now).any, HOLDS_FOR);
				result = await propose(db, view, which, { ...values, starts: starts ?? "", ends: until }, actor, now);
			} else {
				if (!proposal_id) throw new Problem("Give the proposal.");
				await setProposal(db, view, which, proposal_id, ({ new_link: "new", turn_off: "off", delete: "drop" } as const)[what], actor, now);
				result = { new_link: "It has a new link. The old one no longer works.", turn_off: "Its link no longer works.", delete: "Deleted." }[what];
			}
			return { note: UNTRUSTED, result, proposals: await lately(desk, view, which) };
		},
	}),
	agreement: tool({
		description:
			"An order's insertion order: the document its sponsor accepts on their private page. ask puts it there, naming both businesses as the document should say them, and stop takes the question away. What was accepted never changes. Get the order to read how it stands. Nobody is emailed, and a missing yes never stops an ad.",
		input: z.object({
			do: z.enum(["ask", "stop"]),
			order_id: id,
			publisher: z.string().default("").describe("For ask: the operator's business, with its address. Without it, as the last one named it"),
			sponsor: z.string().default("").describe("For ask: the sponsor's business. Without it, as the last one named it"),
		}),
		destructive: true,
		async run(desk, { do: what, order_id: which, publisher, sponsor }) {
			const { db, actor, now } = desk;
			const all = await load(desk, { now, whole: { orders: [which] } });
			const order = one(all.orders, which, "order");
			if (what === "stop") await stopAsking(db, which, actor, now);
			else {
				const last = await lastParties(db, siteOf(order, all)?.id ?? 0, order.sponsor_id);
				await askFor(db, order, all, { publisher: publisher || last.publisher, sponsor: sponsor || last.sponsor }, actor, now);
			}
			return {
				note: UNTRUSTED,
				result: what === "ask" ? "Their page asks for it now. Send them the order link." : "Nobody is asked any longer. What was accepted stays.",
				agreement: await paper(desk, which, all),
			};
		},
	}),
	public_results: tool({
		description:
			"A public page with the results of an order that is over. ask lets its sponsor read it on their private page and say yes: only then can anyone open it. take_down ends it for good, whoever agreed. Get the order to read whether it can have one.",
		input: z.object({ do: z.enum(["ask", "take_down"]), order_id: id }),
		destructive: true,
		async run(desk, { do: what, order_id: which }) {
			const { db, actor, now, server } = desk;
			const all = await load(desk, { now, whole: { orders: [which] } });
			one(all.orders, which, "order");
			if (what === "ask") await askToShow(db, which, actor, now);
			else if (!(await takeDown(db, which, now, actor))) throw new Problem("There is no such page.");
			const page = await showcaseOf(db, which);
			return {
				result: what === "ask" ? "Their order page asks them now. Send them the order link." : "Done. Nobody can open that page.",
				public_page: page && page.at > 0 ? showcaseAddress(homeFor({ id: which }, all, server), page) : undefined,
			};
		},
	}),
	prospect: tool({
		description:
			"Work on someone to pitch. touch notes that the operator was in touch today, what was said, and when to follow up. make_sponsor makes them a sponsor with what is known about them, takes them off the list of prospects, and answers with the fields their first order starts with, for the save tool. Nothing is ever sent to them.",
		input: z.object({
			do: z.enum(["touch", "make_sponsor"]),
			prospect_id: id,
			said: z.string().default("").describe("For touch: what was said, which goes on top of their notes"),
			next: day.optional().describe("For touch: the day to follow up. Without it, there is none"),
		}),
		destructive: true,
		async run(desk, { do: what, prospect_id: which, said, next }) {
			const { db, actor, now } = desk;
			if (what === "touch") {
				await touch(db, which, { said, next: next ?? "" }, actor, now);
				return { note: UNTRUSTED, result: "Written down.", record: told("prospects", which, await load(desk, { now, ids: { prospects: [which] } }), now) };
			}
			const { sponsor_id: sponsor, ...rest } = await enlist(db, which, actor, now);
			return {
				note: UNTRUSTED,
				result: "They are a sponsor now. Their first order isn’t made yet.",
				first_order: { sponsor_id: Number(sponsor), ...rest },
				record: told("sponsors", Number(sponsor), await load(desk, { now, ids: { sponsors: [Number(sponsor)] } }), now),
			};
		},
	}),
	waiting_list: tool({
		description: "Who waits for days that are taken, with their address, and whose days are free now: offer those to them first.",
		input: z.object({ site_id: id.optional() }),
		destructive: false,
		async run(desk, { site_id: site }) {
			const all = await load(desk, { now: desk.now });
			const today = todayIn(all, desk.now);
			const its = all.waiting.filter((each) => site === undefined || each.site_id === site);
			return {
				note: UNTRUSTED,
				total: its.length,
				waiting: its.slice(0, 200).map((each) => ({
					...{ id: each.id, site_id: each.site_id, package_id: each.package_id, page: each.page || undefined },
					...{ starts: each.starts, ends: each.ends, email: each.email, asked: new Date(each.at * 1000).toISOString() },
					stands: placeInLine(each, all, today.site(each.site_id)),
				})),
			};
		},
	}),
	answer_waiting: tool({
		description:
			"offered notes that the operator offered someone on the waiting list their days: when those are still free three days later, the next one gets a turn. remove takes some off the list, with what they typed. Nobody is emailed.",
		input: z.object({ do: z.enum(["offered", "remove"]), ids: z.array(id).min(1).max(100).describe("From waiting_list. offered takes one") }),
		destructive: true,
		async run({ db, actor, now }, { do: what, ids }) {
			if (what === "remove") return { result: `Removed: ${await unlist(db, ids, actor, now)}.` };
			if (ids.length > 1) throw new Problem("Offer the days to one at a time.");
			await offered(db, ids[0], actor, now);
			return { result: "Noted. If the days are still free in 3 days, the next one gets a turn." };
		},
	}),
	templates: tool({
		description:
			"Templates of packages, ads, a site's terms and emails. look lists them. start answers with the fields one fills in, to send with the save tool (or, for an email, answer_email); it makes nothing. file answers with one, or all of them, as a file for another Flight server.",
		input: z.object({
			do: z.enum(["look", "start", "file"]).default("look"),
			template_id: z
				.union([id, z.enum(Object.keys(STARTS) as [string, ...string[]])])
				.optional()
				.describe("For start, one from look. For file, without it all of them"),
			email_id: id.optional().describe("For start with an email's template: the email that waits, whose sponsor, days and links go in it"),
		}),
		destructive: false,
		async run(desk, { do: what, template_id: which, email_id: letter }) {
			allSites(desk);
			const { db, now } = desk;
			if (what === "file") {
				if (typeof which === "string") throw new Problem("That one is on every server already.");
				return { note: UNTRUSTED, ...(await templateFile(db, which ?? 0)) };
			}
			const templates = await templatesOf(db, typeof which === "number" ? which : 0);
			if (what === "look")
				return {
					note: UNTRUSTED,
					templates: templates.map(saysTemplate),
					always_there: Object.entries(STARTS).map(([key, { name }]) => ({ id: key, kind: "packages", name })),
				};
			if (which === undefined) throw new Problem("Give the template.");
			const its = templates.find((each) => each.id === which);
			const view = its ? screenOf(its) : "packages";
			const all = await load(desk, { now, ids: { letters: letter ? [letter] : [] } });
			const filled = fill(String(which), view, letter, templates, all);
			if (!filled)
				throw new Problem(
					its?.waits
						? "Someone has to say yes to that template first."
						: its?.kind === "email"
							? "Give an email of the same kind that waits."
							: "There is no such template.",
				);
			return { note: UNTRUSTED, name: filled.name, kind: view, fields: sendable(view, filled.given) };
		},
	}),
	change_templates: tool({
		description:
			"Change the templates. keep makes one from a package, an ad, a site's terms or an email. change renames one, and changes the words of terms or an email. delete removes one: what was made from it stays. read_file takes the text of a file from another Flight server, and what is in it waits until accept says yes to each. Show the operator what one from a file holds before that.",
		input: z.object({
			do: z.enum(["keep", "change", "delete", "read_file", "accept"]),
			from: z.enum(["packages", "creatives", "sites", "letters"]).optional().describe("For keep: what kind of record"),
			id: id.optional().describe("For keep, the record. For the others, the template"),
			name: z.string().optional().describe("For change"),
			terms: z.string().optional().describe("For change, of terms"),
			subject: z.string().optional().describe("For change, of an email"),
			text: z.string().optional().describe("For change, of an email. {link}, {days}, {last day}, {website} and {sponsor} stand for what differs"),
			file: z.string().max(1_800_000).optional().describe("For read_file: all of the file's text"),
		}),
		destructive: true,
		async run(desk, { do: what, from, id: which, file, name, ...words }) {
			allSites(desk);
			const { db, actor, now } = desk;
			if (what === "read_file") {
				if (actor.via !== "mcp") throw new Problem("Only an administrator reads a file of templates.");
				const many = await readTemplates(db, new TextEncoder().encode(file ?? ""), actor, now);
				const waiting = (await templatesOf(db)).filter((each) => each.waits === 1);
				const whole = await Promise.all(waiting.map(async (each) => (await templatesOf(db, each.id)).find((other) => other.id === each.id)));
				return {
					note: UNTRUSTED,
					result: `${many} ${many === 1 ? "template waits" : "templates wait"} for a yes, for a week.`,
					waiting: whole.map((each) => each && { ...saysTemplate(each), holds: each.values }),
				};
			}
			if (which === undefined) throw new Problem("Give its ID.");
			let made = which;
			if (what === "keep") {
				if (!from) throw new Problem("Say what kind of record it is.");
				made = await keepTemplate(db, from, which, await load(desk, { now, ids: { [from]: [which] } }), actor, now);
			}
			const before = (await templatesOf(db, made)).find((each) => each.id === made);
			if (!before) throw new Problem("That template is gone.");
			if (what === "change") {
				const its = Object.fromEntries(Object.entries(words).filter(([, value]) => value !== undefined));
				await saveTemplate(db, made, { name: name ?? before.name, ...its }, actor, now);
			}
			if (what === "accept") {
				if (actor.via !== "mcp") throw new Problem("Only an administrator says yes to a template from a file.");
				await takeTemplate(db, made, actor, now);
			}
			if (what === "delete") {
				await dropTemplate(db, made, actor, now);
				return { note: UNTRUSTED, result: "Deleted.", template: saysTemplate(before) };
			}
			const after = (await templatesOf(db, made)).find((each) => each.id === made) ?? before;
			return { note: UNTRUSTED, result: "Kept.", template: { ...saysTemplate(after), what: KINDS[after.kind], holds: after.values } };
		},
	}),
};
