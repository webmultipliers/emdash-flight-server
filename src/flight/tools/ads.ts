/** What an AI app does with ads and where they run, besides changing a record: talk, links, spots, moving and changing several. */

import { z } from "zod";
import { redeem } from "../acts.ts";
import { advertise, bookTest, openPage } from "../advertise.ts";
import { answersOn } from "../approvals.ts";
import { tagsOf } from "../check.ts";
import { deadIn } from "../found.ts";
import { followed, forgetLink } from "../follow.ts";
import { MOST_ZIP, upload } from "../html.ts";
import { asides, fromWhere, say } from "../judged.ts";
import { linksIn } from "../inside.ts";
import { trustLinks } from "../look.ts";
import { changeMany, changesFor, closedTo, isChangeable, MOST as TOGETHER, plan, readChange, wantMany, warned } from "../many.ts";
import { moveBooking } from "../move.ts";
import { writePages } from "../pages.ts";
import { dropPick, openPick, PICK_FRAGMENT, PICK_MINUTES, pickOf } from "../pick.ts";
import { toLibrary } from "../pictures.ts";
import { picturesOf } from "../shelf.ts";
import { homeOf, isAnEmail, onSites } from "../sites.ts";
import { archiveOld, dropTags, Problem, save } from "../store.ts";
import { talkOn, weWrote } from "../talk.ts";
import { wantOf } from "../load.ts";
import { addDays } from "../time.ts";
import { type Entry, zip } from "../zip.ts";
import { day, type Desk, flightsOf, id, load, said, type Tool, tool, told, UNTRUSTED } from "./shared.ts";

const adOf = async (desk: Desk, which: number) => {
	const all = await load(desk, { now: desk.now, ids: { creatives: [which] } });
	const ad = all.creatives.find((one) => one.id === which);
	if (!ad) throw new Problem(`There is no creative ${which}.`);
	return { all, ad };
};

/** Files as text, packed as the admin takes them, so that they are read by the same rules. */
async function packed(files: { name: string; text?: string; base64?: string }[]): Promise<Uint8Array> {
	const entries = files.map(({ name, text, base64 }): Entry => {
		if ((text === undefined) === (base64 === undefined)) throw new Problem(`Give “${name}” as text or as base64, not both.`);
		try {
			return { name, data: text === undefined ? Uint8Array.from(atob(base64 ?? ""), (one) => one.charCodeAt(0)) : new TextEncoder().encode(text) };
		} catch {
			throw new Problem(`“${name}” isn’t base64.`);
		}
	});
	const file = new Uint8Array(
		await new Response(
			zip(
				(async function* () {
					yield* entries;
				})(),
			),
		).arrayBuffer(),
	);
	if (file.length > MOST_ZIP) throw new Problem(`The files are over ${MOST_ZIP / 1_000_000} MB together.`);
	return file;
}

export const ads: Record<string, Tool> = {
	set_aside: tool({
		description:
			"Views that the server flagged because they don't look like readers: they came from one network, or as a flood from everywhere, far out of proportion to a placement's own last two weeks, and went another way than its readers' do. They count until the operator says otherwise. look lists them for some days, with where they came from, how many came, how many are usual and what was said of them. take_out takes one lot out of the counts and out of sponsors' results, by its aside_id. are_readers says they were real: they count, again where they were out, and the server takes readers like them for the placement's own from then on, which can't be undone. Only the operator can say which it was, so ask before either.",
		input: z.object({
			do: z.enum(["look", "take_out", "are_readers"]),
			aside_id: id.optional().describe("For take_out and are_readers, from look"),
			from: day.optional().describe("The first day to look at. Without it, two weeks back"),
			to: day.optional(),
		}),
		destructive: true,
		async run({ db, actor, now }, { do: what, aside_id: which, from, to }) {
			if (what !== "look") {
				if (which === undefined) throw new Problem("Give the aside_id, from look.");
				await say(db, which, what === "take_out" ? "out" : "readers", actor, now, actor.sites);
				return { result: what === "take_out" ? "They are out of the counts." : "They count as readers." };
			}
			const today = new Date(now * 1000).toISOString().slice(0, 10);
			const its = await asides(db, from ?? addDays(today, -14), to ?? addDays(today, 1), actor.sites);
			return {
				note: UNTRUSTED,
				rows: its.map(({ id: aside, at, networks, out, back, time_zone: _, ...one }) => ({
					aside_id: aside,
					hour: new Date(at * 1000).toISOString(),
					from: fromWhere(networks),
					...one,
					now: back > 0 ? "readers" : out > 0 ? "taken out" : "flagged, and counted",
				})),
			};
		},
	}),
	write_to_sponsor: tool({
		description:
			"Write under an ad, for its sponsor to read on their private page, where they can answer. Nobody is emailed. It can't be taken back, so show the operator the words first. Get the creative to read the talk so far.",
		input: z.object({ creative_id: id, words: z.string().min(1) }),
		destructive: true,
		async run(desk, { creative_id: which, words }) {
			const { db, actor, now } = desk;
			await weWrote(db, which, words, actor, now);
			const { ad } = await adOf(desk, which);
			return { note: UNTRUSTED, result: "It is on their page.", sponsor_said: said(ad, await answersOn(db, which), await talkOn(db, [which])) };
		},
	}),
	coupon_redeemed: tool({
		description:
			"Note how often a coupon was redeemed so far, as the operator says it. It takes the place of the number that was there. The results say who typed it.",
		input: z.object({ creative_id: id, times: z.number().int().min(0) }),
		destructive: false,
		async run(desk, { creative_id: which, times }) {
			const { ad } = await adOf(desk, which);
			if (ad.format !== "coupon") throw new Problem("That ad isn’t a coupon.");
			await redeem(desk.db, which, "us", String(times), desk.now);
			return { result: `Kept: ${times}.` };
		},
	}),
	take_pictures: tool({
		description:
			"Copy pictures a sponsor keeps on their private page to the media library, so that ads can use them. Get the sponsor to see which ones there are. The answer has the keys to use in img, icon or dark.",
		input: z.object({ sponsor_id: id, pictures: z.array(id).min(1).max(30) }),
		destructive: false,
		async run(desk, { sponsor_id: sponsor, pictures }) {
			const { db, library, bucket, now } = desk;
			const { sponsors } = await load(desk, { now, ids: { sponsors: [sponsor] } });
			const its = sponsors.find((one) => one.id === sponsor);
			const some = its ? (await picturesOf(db, sponsor)).filter((one) => pictures.includes(one.id)) : [];
			if (!its || some.length === 0) throw new Problem("That sponsor has none of these pictures.");
			const copied: { picture: number; key: string }[] = [];
			for (const one of some) {
				const key = await toLibrary({ library, bucket }, one, { name: `sponsor-${sponsor}-${one.id}`, alt: one.name || its.name }, now);
				if (key) copied.push({ picture: one.id, key });
			}
			return { note: UNTRUSTED, result: `In the media library: ${copied.length}.`, copied };
		},
	}),
	html_ad: tool({
		description:
			"Give an HTML ad its files: its page, index.html, and the pictures, styles and scripts it loads by their names, as for a .zip in the admin. The creative has to be there, with the format html. For a page without files of its own, save its html field instead. It changes the ad where it runs, too.",
		input: z.object({
			creative_id: id,
			files: z
				.array(z.object({ name: z.string().min(1).max(200), text: z.string().optional(), base64: z.string().optional() }))
				.min(1)
				.max(200)
				.describe("Text for HTML, CSS, scripts and SVG, base64 for pictures and fonts"),
		}),
		destructive: true,
		async run(desk, { creative_id: which, files }) {
			const { db, bucket, actor, now } = desk;
			const { ad } = await adOf(desk, which);
			if (ad.format !== "html") throw new Problem("That creative isn’t an HTML ad. Save its format as html first.");
			if (ad.archived) throw new Problem("This creative is archived. Bring it back first.");
			const { values, left } = await upload(db, bucket, await packed(files), now, ad.companies);
			await save(db, "creatives", which, values, actor, now);
			return {
				note: UNTRUSTED,
				result: "Kept.",
				left_out: left.length > 0 ? left : undefined,
				record: told("creatives", which, (await adOf(desk, which)).all, now),
			};
		},
	}),
	check_links: tool({
		description:
			"Whether an ad's links open. look says what is known, and opens a link that is new or wasn't opened for a week. again opens them all now. they_work is for when the operator opened a link that this server finds dead, and says that it works: the ad can show again, and the server leaves that link alone for 30 days.",
		input: z.object({ creative_id: id, do: z.enum(["look", "again", "they_work"]).default("look") }),
		destructive: false,
		async run(desk, { creative_id: which, do: what }) {
			const { db, server, actor, now } = desk;
			const { all, ad } = await adOf(desk, which);
			const links = linksIn(ad).filter((one) => one.url !== "");
			if (what === "again") for (const one of links) await forgetLink(db, one.url);
			if (what === "they_work") {
				if (deadIn(ad).length === 0) throw new Problem("None of its links is known to be dead.");
				await trustLinks(db, which, actor, now);
				return { result: "The ad can show. The server opens that link again in 30 days." };
			}
			const found = await followed(
				db,
				links.map((one) => one.url),
				server,
				now,
				fetch,
				all.sites.map((one) => one.address),
			);
			return { note: UNTRUSTED, links: links.map(({ name, url }) => ({ link: name, url, says: found.get(url)?.says ?? "It wasn’t opened." })) };
		},
	}),
	own_ad: tool({
		description:
			"The site's own ads that take one step. advertise puts an “Advertise here” ad in a placement, wherever nobody bought it, which leads to the site's page for sponsors. open_page opens that page to everyone, once the site has a package. test puts a test ad on the first site until midnight, to see that it works; readers see it too.",
		input: z.object({
			do: z.enum(["advertise", "open_page", "test"]),
			placement_id: id.optional().describe("For advertise"),
			site_id: id.optional().describe("For open_page"),
		}),
		destructive: true,
		async run(desk, { do: what, placement_id: placement, site_id: which }) {
			const { db, server, actor, now } = desk;
			// A key does no more than someone with a job, and these two are an administrator's.
			if (what !== "advertise" && actor.via !== "mcp") throw new Problem("Only an administrator can do that.");
			if (what === "open_page") {
				if (!which) throw new Problem("Give the site.");
				await openPage(db, which, actor, now);
				const site = (await load(desk, { now })).sites.find((one) => one.id === which);
				return { result: "The page for sponsors is open.", address: `${homeOf(site, server)}/${site?.key}/sponsor` };
			}
			if (what === "advertise" && !placement) throw new Problem("Give the placement.");
			const { id: order, again } = what === "test" ? await bookTest(db, actor, now) : await advertise(db, placement as number, server, actor, now);
			const all = await load(desk, wantOf({ view: "orders", id: order }, now));
			return {
				note: UNTRUSTED,
				result: again
					? "It was there already."
					: what === "test"
						? "The test ad is there until midnight."
						: "It shows from now on, wherever nobody bought the place.",
				flights: flightsOf(all, now, (one) => one === order),
			};
		},
	}),
	drop_tags: tool({
		description:
			"Take every other company's tag (the step network) out of what placements show when nothing is sold, on every site, at once. For when such a tag misbehaves. Each placement's screen puts it back.",
		input: z.object({}),
		destructive: true,
		run: async ({ db, actor, now }) => ({ result: `Taken out of placements: ${await dropTags(db, actor, now)}.` }),
	}),
	pick_spot: tool({
		description: `Let the operator choose where a placement goes by clicking on the website itself. link makes a link to one of its pages that works for ${PICK_MINUTES} minutes, look says what was clicked, and drop ends it. What was clicked changes nothing before someone uses it on the placement's own screen.`,
		input: z.object({
			do: z.enum(["link", "look", "drop"]),
			placement_id: id,
			page: z.string().default("").describe("For link: the full address of a page on its site"),
		}),
		destructive: false,
		async run(desk, { do: what, placement_id: which, page }) {
			const { db, now } = desk;
			const all = await load(desk, { now });
			const spot = all.placements.find((one) => one.id === which);
			const site = all.sites.find((one) => one.id === spot?.site_id);
			if (!spot || !site) throw new Problem(`There is no placement ${which}.`);
			if (what === "drop") {
				await dropPick(db, which);
				return { result: "Nothing was changed." };
			}
			if (what === "link") {
				if (!onSites([site], page.trim())) throw new Problem(`Use the full address of a page on ${site.name}, such as https://${site.domains[0]}/.`);
				if (!spot.enabled || !site.enabled) throw new Problem("Turn the placement and its site on first.");
				const token = await openPick(db, which, now);
				return { result: "Open it, and click where the ad should go.", link: `${page.trim().split("#")[0]}#${PICK_FRAGMENT}=${token}` };
			}
			const pick = await pickOf(db, which, now);
			if (!pick) return { result: "There is no link that works, and nothing was clicked." };
			return {
				note: UNTRUSTED,
				result: pick.selector ? "Something was clicked. It is used on the placement’s own screen." : "Nothing was clicked yet.",
				clicked: pick.selector ? { selector: pick.selector, position: pick.position, page: pick.page } : undefined,
			};
		},
	}),
	add_topics: tool({
		description:
			"Add topics, addresses or words to the list of pages a site's flights can be aimed at, and leave what is there. check_page says which topics a page has.",
		input: z.object({
			site_id: id,
			pages: z
				.array(z.string().min(1))
				.min(1)
				.max(50)
				.describe("Each as a key and then a name, such as topic:cooking Cooking, or /blog/* The blog. With from_page, the topics of that page are added"),
			from_page: z.string().optional().describe("The full address of a page whose topics to add as well"),
		}),
		destructive: false,
		async run(desk, { site_id: which, pages, from_page: from }) {
			const { db, actor, now } = desk;
			const before = await load(desk, { now });
			const site = before.sites.find((one) => one.id === which);
			if (!site) throw new Problem(`There is no site ${which}.`);
			if (isAnEmail(site)) throw new Problem(`${which} is an email, which has no pages.`);
			const more = [...pages];
			if (from) {
				if (!onSites([site], from)) throw new Problem("Use the full address of a page on this site, such as https://example.com/page/.");
				const tagged = await tagsOf(from, site);
				if (tagged.problem) throw new Problem(tagged.problem);
				more.push(...writePages(tagged.topics).split("\n").filter(Boolean));
			}
			const listed = new Set(site.pages.map((one) => one.key));
			const added = more.map((one) => one.trim()).filter((one) => !listed.has(one.split(/\s+/)[0]));
			if (added.length > 0)
				await save(db, "sites", which, { pages: [writePages(site.pages), ...added].filter(Boolean).join("\n") }, actor, now, before.version);
			const after = (await load(desk, { now })).sites.find((one) => one.id === which);
			return { note: UNTRUSTED, result: `Added: ${added.length}.`, pages: after?.pages.map(({ key, name }) => ({ key, name })) };
		},
	}),
	move_booking: tool({
		description:
			"Give a flight other days, as dragging it on the calendar does. Its order's days go along where they have to. A booking whose order isn't a draft was promised to its sponsor: then it says what changes for them and moves nothing, until promised is true. The answer says whether it is in another booking's way now.",
		input: z.object({
			flight_id: id,
			starts: day,
			ends: day.optional().describe("The last day. Without it, there is no end"),
			promised: z.boolean().default(false).describe("True once the operator said yes to moving a booking its sponsor was promised"),
		}),
		destructive: true,
		async run(desk, { flight_id: which, starts, ends, promised }) {
			const { db, actor, now } = desk;
			const { version: seen } = await load(desk, { now });
			const result = await moveBooking(db, which, { starts, ends: ends ?? "", seen, sure: promised }, actor, now);
			return { note: UNTRUSTED, result, record: told("flights", which, await load(desk, wantOf({ view: "flights", id: which }, now)), now) };
		},
	}),
	change_many: tool({
		description: `One change to up to ${TOGETHER} records. Without go it only says what each would become, or why it can't, and changes nothing: show the operator that first. orders: ${changesFor(
			"orders",
		)
			.map((one) => one.value)
			.join(", ")}. flights: ${changesFor("flights")
			.map((one) => one.value)
			.join(", ")}. creatives and sponsors: tag, untag, fact. move takes days, until takes ends, tag and untag a label, and fact a name and a value.`,
		input: z.object({
			kind: z.enum(["orders", "flights", "creatives", "sponsors"]),
			ids: z.array(id).min(1).max(TOGETHER),
			do: z.string().describe("Such as move"),
			days: z.number().int().optional().describe("For move: how many days later, or earlier when it is below 0"),
			ends: day.optional().describe("For until: the last day"),
			label: z.string().optional().describe("For tag and untag"),
			name: z.string().optional().describe("For fact: the field's name"),
			value: z.string().optional().describe("For fact: empty takes the field away"),
			go: z.boolean().default(false).describe("Whether to do it"),
			seen: z.number().int().optional().describe("With go: the number seen of the answer without it. What was changed since is left alone"),
		}),
		destructive: true,
		async run(desk, { kind: table, ids, go, seen, ...given }) {
			const { db, actor, now } = desk;
			if (!isChangeable(table)) throw new Problem("These are changed one at a time.");
			const asked = readChange(table, given);
			if (typeof asked === "string") throw new Problem(asked);
			const all = await load(desk, await wantMany(db, table, ids, now));
			if (go) {
				if (seen === undefined) throw new Problem("Look at what changes first, without go, and send the number seen from that answer.");
				const { done, left } = await changeMany(db, table, ids, asked, actor, now, seen);
				return { note: UNTRUSTED, result: `Changed: ${done.length}.`, changed: done, left_alone: left.length > 0 ? left : undefined };
			}
			const planned = warned(plan(all, table, ids, asked, now, await closedTo(db, actor.sites, all)), all, now);
			return {
				note: UNTRUSTED,
				result: "Nothing is changed yet.",
				seen: all.version,
				would: planned.map((one) => ({ id: one.id, was: one.was, becomes: one.why ? undefined : one.will, cannot: one.why, note: one.note })),
			};
		},
	}),
	archive_old: tool({
		description:
			"Put away every order that has been over for a year with nothing left to pay. They leave the lists and stay in the reports, and archive brings one back.",
		input: z.object({}),
		destructive: false,
		run: async ({ db, actor, now }) => ({ result: `Archived: ${await archiveOld(db, actor, now)}.` }),
	}),
};
