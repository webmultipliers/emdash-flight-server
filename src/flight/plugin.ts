/** Flight in EmDash: its pages in the admin, and what happens when something on them is pressed or saved. */

import { visitsOf } from "./visits.ts";
import { mainOf, moved, openedAt, settleAddress } from "./address.ts";
import { sizeOf } from "./backup.ts";
import { env } from "cloudflare:workers";
import type { Block, BlockInteraction, BlockResponse } from "@emdash-cms/blocks/server";
import { definePlugin } from "emdash";

import { atOnce } from "./at-once.ts";
import { accountsOf, addAccount, dropAccount, invite, inviteAddress, linkSponsor, renameAccount, setAccount, unlinkSponsor } from "./accounts.ts";
import { alertError } from "./alerts.ts";
import { answerAmendment, readPrice, waitingOn } from "./amend.ts";
import { answerChange, answersFor, answersOn } from "./approvals.ts";
import { moveBooking } from "./move.ts";
import { writePages } from "./pages.ts";
import { pagesFor } from "./past.ts";
import { typed } from "./screens/shared.ts";
import { check, tagsOf } from "./check.ts";
import { creditsOf, endCredit, giveCredit, returnCredit, useCredit } from "./credits.ts";
import { bookish, saveBooks } from "./books.ts";
import { say } from "./judged.ts";
import { closeMonths, earned, openMonth } from "./earned.ts";
import { forgetPayee, setShare, sharing } from "./shares.ts";
import { invoicesIn, invoicesOf, setInvoice, writeInvoice, writeNote } from "./invoices.ts";
import { clickDays, clicksSoFar } from "./clicks.ts";
import { chooseFor, fetchPictures, importing, importNow, putAway, undoImport } from "./import.ts";
import { dropKey, keysOf, renewKey, saveKey, setKey } from "./api.ts";
import { connectionsOf, dropConnection, renewSecret, saveConnection, sendTest, setConnected } from "./connections.ts";
import { adsOf, writeMore } from "./ads.ts";
import { advertise, bookTest, openPage, setSteps } from "./advertise.ts";
import { audit } from "./audit.ts";
import type { Ad } from "./creative.ts";
import { followed, forgetLink } from "./follow.ts";
import { trustLinks } from "./look.ts";
import { correspond, sendLetter, skipLetter } from "./letters.ts";
import { wornOf } from "./worn.ts";
import { arrived } from "./mail.ts";
import { isEmail } from "./positions.ts";
import { inspect, inspectMail } from "./inspect.ts";
import { replaceKey } from "./key.ts";
import { coded, codeOf } from "./html.ts";
import { linksIn } from "./inside.ts";
import { films, images, sized } from "./library.ts";
import type { Shelf } from "./pictures.ts";
import { isLinkKind, linksOf, setLink } from "./links.ts";
import { dropPayment, payments, recordPayment, renew, setPrices, splitOrder } from "./billing.ts";
import { approvePick, dropPick, openPick, pickOf } from "./pick.ts";
import { sayAnswers } from "./own.ts";
import { attemptsOf, closeStale, connectPay, disconnectPay, payAccount } from "./pay.ts";
import { PREVIEW_DAYS, previewToken } from "./preview.ts";
import { actsIn, redeem } from "./acts.ts";
import { dropFigure, figuresOf, keepFigure } from "./figures.ts";
import { gapsIn, type Marked, writeNotice } from "./political.ts";
import { askToShow, showcaseOf, shownFor, takeDown } from "./showcase.ts";
import { outcomes, setTeller, tellerOf } from "./outcomes.ts";
import { type AdDid, adsDid, eachDid, type MailDid, mailDid, readAsked, report } from "./report.ts";
import { reported, REPORTED_DAYS } from "./reports.ts";
import { askFor, lastParties, papersOf, stopAsking } from "./agreements.ts";
import { enlist, touch } from "./prospects.ts";
import { moveDeal } from "./stage.ts";
import { isSource, propose, proposalsFrom, proposalsOn, setProposal } from "./proposals.ts";
import { joiningOf } from "./network.ts";
import { bookRequest, declineRequest, declineSeveral, deleteRequest, sameName } from "./requests.ts";
import type { FlightEnv } from "./router.ts";
import { adminPages, PAGES, type Place, screen, type View } from "./screens.ts";
import { trial } from "./trial.ts";
import { type Guide, guided, guiding } from "./screens/guide.ts";
import { onSites } from "./sites.ts";
import { toLibrary } from "./pictures.ts";
import { type Own, picturesOf } from "./shelf.ts";
import { talkOn, weWrote } from "./talk.ts";
import { toolsOff } from "./agent.ts";
import { failed, failing } from "./failed.ts";
import { stuck } from "./jobs.ts";
import { canSee, fitting, jobLog, people, type Person, permit, may, reaches, setJob, whoIs, works } from "./staff.ts";
import { firstOf, idsIn, load, isListed, onlyOrder, search, type Want, wantOf } from "./load.ts";
import { changeMany, closedTo, isChangeable, MOST, plan, type Planned, readChange, wantMany, warned } from "./many.ts";
import { NOTES } from "./screens/activity.ts";
import type { Many } from "./screens/many.ts";
import { LOOKS_BACK } from "./screens/traffic.ts";
import { commands, finding, type Found } from "./screens/find.ts";
import {
	type Actor,
	book,
	days,
	forget,
	history,
	lately,
	isTable,
	type Order,
	Outdated,
	Problem,
	type Records,
	remove,
	requestsOf,
	save,
	dropTags,
	setPaused,
	setPreview,
	type Values,
	type Flight,
	archiveOld,
	isArchivable,
	setArchived,
	viewsOf,
	siteOf,
} from "./store.ts";
import { dropRules, keptOut, rulesOf, saveRules } from "./rules.ts";
import { listOf } from "./scope.ts";
import type { Site } from "./sites.ts";
import { addDays } from "./time.ts";
import { todayIn } from "./today.ts";
import { run, TOOLS } from "./tools.ts";
import { ANSWER } from "./tools/shared.ts";
import { offered, unlist } from "./waiting.ts";
import { newsOf, VERSION, versionsRun } from "./updates.ts";
import { isPlan, metered, setPlan, usage } from "./usage.ts";
import { activity, namedIn, readLooking } from "./activity.ts";
import { askedPage, readAskedFor } from "./asked.ts";
import { dropTemplate, fill, FROM, keepTemplate, saveTemplate, takeTemplate, templatesOf } from "./templates.ts";
import { addNote, closeNote, isNoted, notesOf, readersOf, waitingFor } from "./notes.ts";
import { dropView, type Looks, saveView, viewsFor } from "./views.ts";

const isView = (value: unknown): value is View => isTable(value) || PAGES.some((page) => page.view === value);

/** The pictures a sponsor keeps, with the private page of an order that shows them. */
async function ownOf(db: D1Database, sponsor: number, all: Records): Promise<{ pictures: Own[]; page: string } | undefined> {
	const pictures = await picturesOf(db, sponsor);
	const order = pictures.length > 0 ? all.orders.find((one) => one.sponsor_id === sponsor) : undefined;
	const key = order && (await linksOf(db, order.id)).order;
	return { pictures, page: key ? `/order/${key}` : "" };
}

/** A place named by a button, or by the page's address. The dashboard's widget is the overview. */
function toPlace(value: unknown): Place {
	const { view, id, given, tab } = (value ?? {}) as Record<string, unknown>;
	if (!isView(view)) return { view: "overview" };
	const known = id === "new" || id === "many" || Number.isInteger(id) ? (id as Place["id"]) : undefined;
	const text = Object.entries(typeof given === "object" && given !== null ? given : {}).filter((one): one is [string, string] => typeof one[1] === "string");
	return { view, id: known, given: Object.fromEntries(text), ...(typeof tab === "string" && { tab }) };
}

type Bindings = FlightEnv & { /** EmDash's own database, where the media library is. */ DB: D1Database };

/** The newest change there was when a form was drawn: its block's ID ends with it (screens.ts). */
const drawnAt = (block: string | undefined): number | undefined => {
	const found = /-(\d+)$/.exec(block ?? "");
	return found ? Number(found[1]) : undefined;
};

/** A form's words, without its numbers and switches. */
const typedText = (values: Values): Record<string, string> =>
	Object.fromEntries(Object.entries(values).filter((one): one is [string, string] => typeof one[1] === "string"));

/** What was typed, as a form is filled in again with it. */
const typedBack = (values: Values): Record<string, string> =>
	Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === "boolean" ? String(Number(value)) : String(value ?? "")]));

/** The same for one of the smaller forms on a record's screen, which reads it with `typed()`: the record's own form has fields of the same names. */
const typedIn = (action: string, values: Values): Record<string, string> =>
	Object.fromEntries(Object.entries(typedBack(values)).map(([name, value]) => [`${action}.${name}`, value]));

/** A flight's ads as its form says: the turns of each, and one more. */
function readTurns(flight: Flight, values: Values): Values {
	const added = Number(values.add) || 0;
	// An emptied field isn't a 0, which would take the ad out.
	if (Object.entries(values).some(([name, value]) => name.startsWith("ad_") && value === ""))
		throw new Problem("Write how many turns each ad has. 0 takes it out.");
	const ads = [
		...adsOf(flight).map((one) => ({ ...one, turns: Number(values[`ad_${one.creative}`] ?? one.turns) })),
		...(added > 0 ? [{ creative: added, turns: Number(values.add_turns ?? 1) }] : []),
	].filter((one) => one.turns !== 0);
	const [first, ...more] = ads;
	if (!first) throw new Problem("A flight needs an ad. To stop it, turn it off.");
	return { creative_id: first.creative, turns: first.turns, more: writeMore(more) };
}

interface Outcome {
	place: Place;
	done?: string;
	/** What a change to several records did. */
	many?: Many["done"];
	/** A link to make a passkey with. It is in no place, because a place can come from an address. */
	key?: string;
	/** A key for another program, which is shown this once. */
	secret?: string;
}

/** Copy pictures of an import, and say how far that got. The records are here already, so a failure here is only about the pictures. */
async function copied(db: D1Database, shelf: Shelf, id: number, server: string, actor: Actor, now: number): Promise<string> {
	try {
		const more = await fetchPictures(db, shelf, id, server, actor, now);
		return more > 0 ? `Pictures left to copy: ${more}.` : "";
	} catch (error) {
		console.error("[flight] An import's pictures weren't copied:", error);
		return "Its pictures weren’t copied. Try that again on this screen.";
	}
}

/** Do what was asked, and say where that leads. */
async function act(
	{ FLIGHT_DB: db, DB: library, MEDIA: bucket }: Bindings,
	interaction: BlockInteraction,
	actor: Actor,
	now: number,
	server: string,
	who: Looks,
): Promise<Outcome> {
	const page: Place = toPlace({ view: interaction.page?.split("/").filter(Boolean).at(-1) });
	if (interaction.type === "page_load") return { place: page };
	const { action_id: action } = interaction;

	if (interaction.type === "form_submit") {
		if (action === "book") return { place: { view: "orders", id: (await book(db, interaction.values, actor, now)).id }, done: "Booked." };
		if (action === "report") return { place: { view: "reports", given: typedText(interaction.values) } };
		if (action === "finances") return { place: { view: "finances", given: typedText(interaction.values) } };
		if (action === "asked") return { place: { view: "asked", given: typedBack(interaction.values) } };
		if (action === "activity") return { place: { view: "activity", given: typedBack(interaction.values) } };
		if (action === "test") return { place: { view: "test", given: typedBack(interaction.values) } };
		if (action === "trial") return { place: { view: "trial", given: typedBack(interaction.values) } };
		if (action.startsWith("staff:")) return { place: { view: "staff" }, done: await setJob(db, library, action.slice(6), interaction.values, actor, now) };
		if (action === "check") return { place: { view: "overview", given: typedText(interaction.values) } };
		const [verb, table, which, about] = action.split(":");
		if (verb === "note") {
			if (!isNoted(table)) throw new Problem("That is gone.");
			const { text, person } = interaction.values;
			const done = await addNote(db, library, { table, id: Number(which), text, person }, { ...actor, id: who.id }, now, server);
			return { place: { view: table, id: Number(which), tab: NOTES }, done };
		}
		if (verb === "template") {
			await saveTemplate(db, Number(table), interaction.values, actor, now);
			return { place: { view: "templates", id: Number(table) }, done: "Saved." };
		}
		if (verb === "many") {
			// Nothing is written yet: this only says what would be.
			const place = toPlace({ view: table, id: "many", given: { ...typedBack(interaction.values), ids: which } });
			const asked = isChangeable(table) ? readChange(table, place.given ?? {}) : "Choose the records again.";
			if (typeof asked === "string") throw new Problem(asked);
			return { place };
		}
		if (verb === "import") {
			await chooseFor(db, Number(table), interaction.values);
			return { place: { view: "backup" }, done: "This is what comes now." };
		}
		if (action === "stripe") return { place: { view: "connections" }, done: await connectPay(db, interaction.values, actor, now) };
		if (verb === "api") {
			const { done, key } = await saveKey(db, table === "new" ? null : Number(table), interaction.values, actor, now);
			return { place: { view: "connections" }, done, secret: key };
		}
		if (verb === "traffic")
			return {
				place: { view: "traffic", ...(Number(table) > 0 && { id: Number(table) }) },
				done: await saveRules(db, Number(table), interaction.values, actor, now),
			};
		if (verb === "connect") {
			const id = which === "new" ? null : Number(which);
			return { place: { view: "connections" }, done: await saveConnection(db, table, id, interaction.values, actor, now) };
		}
		if (verb === "preview") {
			const { page: address } = typedText(interaction.values);
			if (!onSites((await load(db, { now, sites: actor.sites })).sites, address ?? ""))
				throw new Problem("Use the full address of a page on one of your sites, such as https://example.com/page/.");
			await setPreview(db, Number(table), now + PREVIEW_DAYS * 86400, actor, now, address);
			return { place: { view: "creatives", id: Number(table), given: { page: address } }, done: "The link is ready to copy." };
		}
		if (verb === "tags") return { place: { view: "sites", id: Number(which), given: typedIn(action, interaction.values) } };
		if (verb === "topics") {
			const site = (await load(db, { now, sites: actor.sites })).sites.find((one) => one.id === Number(which));
			if (!site) throw new Problem("That site is gone.");
			const chosen = (Array.isArray(interaction.values.topics) ? interaction.values.topics : []).map(String);
			if (chosen.length === 0) throw new Problem("Tick the topics to add.");
			const pages = [writePages(site.pages), ...chosen].filter(Boolean).join("\n");
			await save(db, "sites", site.id, { pages }, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "sites", id: site.id }, done: chosen.length === 1 ? "Added to the list." : `${chosen.length} topics added to the list.` };
		}
		if (verb === "pick") {
			const { page: address = "" } = typedText(interaction.values);
			const all = await load(db, { now, sites: actor.sites });
			const spot = all.placements.find((one) => one.id === Number(table));
			const site = all.sites.filter((one) => one.id === spot?.site_id);
			if (!spot) throw new Problem("That placement is gone.");
			if (!onSites(site, address.trim())) throw new Problem(`Use the full address of a page on ${site[0]?.name}, such as https://${site[0]?.domains[0]}/.`);
			if (!spot.enabled || !site[0].enabled) throw new Problem("Turn the placement and its site on first.");
			await openPick(db, spot.id, now);
			return { place: { view: "placements", id: spot.id, given: { page: address.trim() } }, done: "The link is ready to open." };
		}
		if (verb === "renew") {
			const { starts = "", held_until: until = "" } = typedText(interaction.values);
			const { id, again } = await renew(db, Number(which), { starts, until, free: interaction.values.free === true }, actor, now);
			return { place: { view: "orders", id }, done: again ? "It was made before. This is it." : "A draft. Authorize the order to run it." };
		}
		if (verb === "ads") {
			const flight = (await load(db, { now, sites: actor.sites, ids: { flights: [Number(which)] } })).flights.find((one) => one.id === Number(which));
			if (!flight) throw new Problem("That flight is gone.");
			await save(db, "flights", flight.id, readTurns(flight, interaction.values), actor, now, drawnAt(interaction.block_id));
			return { place: { view: "flights", id: flight.id }, done: "Saved." };
		}
		if (verb === "payment") {
			const { amount = "", day = "", reference = "" } = typedText(interaction.values);
			await recordPayment(db, Number(which), { amount, day, reference, back: interaction.values.back === true }, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "orders", id: Number(which) }, done: "Recorded." };
		}
		if (verb === "notice") {
			const id = await save(db, "orders", Number(which), { notice: writeNotice(interaction.values) }, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "orders", id, tab: "Notice" }, done: "Saved. Anyone with its link reads it like this now." };
		}
		if (verb === "figure") {
			const [, , , one] = interaction.action_id.split(":");
			// A number comes as a number.
			const values = Object.fromEntries(Object.entries(interaction.values).map(([name, value]) => [name, String(value ?? "")]));
			await keepFigure(db, Number(which), one === "new" ? null : Number(one), values, actor, now);
			return { place: { view: "orders", id: Number(which), tab: "For the sponsor" }, done: "Kept. The sponsor’s results show it as yours." };
		}
		if (verb === "credit") {
			const about = table === "sponsors" ? { sponsor: Number(which) } : { order: Number(which) };
			const sponsor = await giveCredit(db, about, interaction.values, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "sponsors", id: sponsor }, done: "They have it now. Their private page says so." };
		}
		if (verb === "split") {
			// Numbers come as numbers.
			const [first, many, percent] = ["first", "many", "percent"].map((name) => String(interaction.values[name] ?? ""));
			await splitOrder(db, Number(which), { first, many, percent }, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "orders", id: Number(which) }, done: "Split. Look at the parts under Payments." };
		}
		if (verb === "prices") {
			await setPrices(db, Number(which), interaction.values, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "orders", id: Number(which) }, done: "Saved." };
		}
		if (verb === "invoice" || verb === "invoice-note") {
			const order = Number(which);
			const code =
				verb === "invoice"
					? await writeInvoice(db, order, interaction.values, actor, now)
					: await writeNote(db, order, Number(action.split(":")[3]), interaction.values, actor, now);
			return { place: { view: "orders", id: order }, done: `${code} is written. Send its link, or print it.` };
		}
		if (verb === "books") {
			await saveBooks(db, interaction.values);
			return { place: { view: "finances" }, done: "Saved. The files are under Accounting." };
		}
		if (verb === "share") {
			// What was due before is written down first, so that a new share never reaches it.
			await closeMonths(db, now);
			return { place: { view: "finances" }, done: await setShare(db, interaction.values, openMonth(now), actor, now) };
		}
		if (verb === "credit-use") {
			await useCredit(db, Number(which), typedText(interaction.values).amount ?? "", actor, now, drawnAt(interaction.block_id));
			return { place: { view: "orders", id: Number(which) }, done: "Used on this order." };
		}
		if (verb === "change") {
			const { reply = "" } = typedText(interaction.values);
			const creative = await answerChange(db, Number(which), false, reply, actor, now);
			return { place: { view: "creatives", id: creative }, done: "The ad stays as it is. Their page says so." };
		}
		if (verb === "amend") {
			const { reply = "", price } = typedText(interaction.values);
			const order = Number(which);
			const say = { use: table === "use", reply, price: table === "use" && price !== undefined ? readPrice(price, await currencyOf(db, order)) : undefined };
			const done = await answerAmendment(db, order, Number(about), say, actor, now, { library, bucket });
			return { place: { view: "orders", id: order }, done: `${done} Their page says so.` };
		}
		if (verb === "choose") {
			const ticked = (Array.isArray(interaction.values.use) ? interaction.values.use : []).map(String);
			const use = ticked.filter((one) => one !== "keep").map(Number);
			const creative = await answerChange(db, Number(which), { use, keep: ticked.includes("keep") }, typedText(interaction.values).reply ?? "", actor, now);
			const done =
				use.length === 0
					? "The ad stays as it is. Their page says so."
					: use.length > 1 || ticked.includes("keep")
						? "Done. They take turns wherever this ad shows. How often is on the flight’s screen."
						: "Done. The ad reads as in that version.";
			return { place: { view: "creatives", id: creative }, done };
		}
		if (verb === "talk") {
			await weWrote(db, Number(which), typedText(interaction.values).words ?? "", actor, now);
			return { place: { view: "creatives", id: Number(which) }, done: "It is on their page." };
		}
		if (verb === "redeemed") {
			await redeem(db, Number(which), "us", typedText(interaction.values).redeemed ?? "", now);
			return { place: { view: "creatives", id: Number(which) }, done: "Kept. Its results say that you typed it." };
		}
		if (verb === "take") {
			const ids = Array.isArray(interaction.values.pictures) ? interaction.values.pictures.map(Number) : [];
			const sponsor = Number(which);
			const some = (await picturesOf(db, sponsor)).filter((one) => ids.includes(one.id));
			if (some.length === 0) throw new Problem("Choose the pictures to copy.");
			const { name } = (await db.prepare("SELECT name FROM sponsors WHERE id = ?").bind(sponsor).first<{ name: string }>()) ?? { name: "" };
			let copied = 0;
			for (const one of some) if (await toLibrary({ library, bucket }, one, { name: `sponsor-${sponsor}-${one.id}`, alt: one.name || name }, now)) copied++;
			return { place: { view: "sponsors", id: sponsor }, done: `In your media library: ${copied}.` };
		}
		if (verb === "letter") {
			const { address = "", subject = "", text = "" } = typedText(interaction.values);
			await sendLetter(db, Number(which), { address, subject, text }, now);
			return { place: { view: "letters", id: Number(which) }, done: "It goes out within a minute." };
		}
		if (verb === "answer") {
			if (table === "several") {
				const ids = Array.isArray(interaction.values.requests) ? interaction.values.requests.map(Number) : [];
				if (ids.length === 0) throw new Problem("Choose the ones to decline.");
				return { place: { view: "requests" }, done: `Declined: ${await declineSeveral(db, ids, actor, now)}.` };
			}
			const { sponsor, reply = "", held_until: until = "" } = typedText(interaction.values);
			const request: Place = { view: "requests", id: Number(which) };
			if (table !== "book") {
				await declineRequest(db, Number(which), reply, actor, now);
				return { place: request, done: "Declined. Their page says so." };
			}
			const others = Array.isArray(interaction.values.others) ? interaction.values.others.map(Number) : [];
			const order = await bookRequest(db, Number(which), sponsor === "new" ? null : Number(sponsor), reply, actor, now, until, { library, bucket }, others);
			return {
				place: { view: "orders", id: order },
				done: "Booked as a draft. It runs once you authorize the order, or once it is paid if its package says so.",
			};
		}
		if (verb === "propose") {
			if (!isSource(table)) throw new Problem("A proposal is made from a package or an order.");
			return { place: { view: table, id: Number(which) }, done: await propose(db, table, Number(which), interaction.values, actor, now) };
		}
		if (verb === "agree") {
			const id = Number(which);
			const all = await load(db, { now, sites: actor.sites, whole: { orders: [id] } });
			await askFor(
				db,
				all.orders.find((one) => one.id === id),
				all,
				interaction.values,
				actor,
				now,
			);
			return { place: { view: "orders", id }, done: "Their page asks for it now. Send them the order link." };
		}
		if (verb === "touch") {
			await touch(db, Number(which), interaction.values, actor, now, drawnAt(interaction.block_id));
			return { place: { view: "prospects", id: Number(which) }, done: "Written down." };
		}
		if (verb === "account") {
			if (table !== "new") await renameAccount(db, Number(table), interaction.values, actor, now);
			const id = table === "new" ? await addAccount(db, interaction.values, actor, now) : Number(table);
			return { place: { view: "accounts", id }, done: table === "new" ? "Added. Make a link next, so that they can sign in." : "Saved." };
		}
		if (verb === "account-link") {
			await linkSponsor(db, Number(table), interaction.values, actor, now);
			return { place: { view: "accounts", id: Number(table) }, done: "Saved." };
		}
		if (verb === "unlist") {
			const ids = Array.isArray(interaction.values.waiting) ? interaction.values.waiting.map(Number) : [];
			return { place: { view: "requests" }, done: `Removed: ${await unlist(db, ids, actor, now)}.` };
		}
		if (verb !== "save" || !isTable(table)) return { place: page };
		const known = which === "new" ? null : Number(which);
		const values = table === "creatives" ? await sized(library, bucket, await coded(db, known, interaction.values, now)) : interaction.values;
		const was =
			(table === "sites" || table === "emails") && known !== null
				? await db.prepare("SELECT address FROM sites WHERE id = ?").bind(known).first<{ address: string }>()
				: null;
		const id = await save(db, table, known, values, actor, now, drawnAt(interaction.block_id));
		if (table === "sites" || table === "emails") {
			const its = await db.prepare("SELECT address FROM sites WHERE id = ?").bind(id).first<{ address: string }>();
			if (its?.address && its.address !== was?.address) return { place: { view: table, id }, done: `Saved. ${await sayAnswers(db, its.address)}` };
		}
		if (table === "placements" && [values.fill_1, values.fill_2, values.fill_3].includes("network"))
			return {
				place: { view: table, id },
				done: "Saved. The company behind the tag learns the IP address and browser of readers who get it. Words for your privacy policy are under “When nothing is sold”.",
			};
		if (table === "orders" && values.political === true) {
			const its = await db.prepare("SELECT political, notice, kind, amount, trade_value FROM orders WHERE id = ?").bind(id).first<Marked>();
			if (its && gapsIn(its).length > 0)
				return { place: { view: table, id, tab: "Notice" }, done: "Saved. Fill in its public notice next: its ads don’t run before that." };
		}
		// What the steps on the Overview asked for leads back to them.
		if (which === "new" && about === "overview") return { place: { view: "overview" }, done: "Added. Here is the next step." };
		return { place: { view: table, id }, done: which === "new" ? "Added." : "Saved." };
	}

	const { value } = interaction;
	if (action.startsWith("go:")) return { place: toPlace(value) };
	switch (action) {
		case "many-do": {
			const { view: table, given, seen } = (value ?? {}) as { view?: unknown; given?: Record<string, string>; seen?: unknown };
			if (!isChangeable(table) || !given) throw new Problem("Choose the records again.");
			const asked = readChange(table, given);
			if (typeof asked === "string") throw new Problem(asked);
			// Without what was seen, it could undo a change that nobody who presses this knows of.
			if (!Number.isInteger(seen)) throw new Problem("Nothing was changed. Look at what changes again.");
			const many = await changeMany(db, table, idsIn(given.ids), asked, actor, now, Number(seen));
			return { place: { view: table, id: "many", given }, many, ...(many.done.length > 0 && { done: `Changed: ${many.done.length}.` }) };
		}
		case "view-save": {
			const { list, given } = await saveView(db, who, (value ?? {}) as Record<string, unknown>, now);
			return { place: { view: list, given }, done: "Saved. It is under Views." };
		}
		case "address-check": {
			const its = await db.prepare("SELECT address FROM sites WHERE id = ?").bind(Number(value)).first<{ address: string }>();
			if (!its?.address) throw new Problem("That site has no address of its own.");
			return { place: { view: "sites", id: Number(value), tab: "For sponsors" }, done: await sayAnswers(db, its.address) };
		}
		case "template-keep": {
			const { view: from, id } = (value ?? {}) as { view?: unknown; id?: unknown };
			if (typeof from !== "string" || !isListed(from) || !Object.hasOwn(FROM, from)) throw new Problem("That is gone.");
			const all = await load(db, { now, ids: { [from]: [Number(id)] } });
			return {
				place: { view: "templates", id: await keepTemplate(db, from, Number(id), all, actor, now) },
				done: "Kept as a template. This is what it holds.",
			};
		}
		case "template-take":
			await takeTemplate(db, Number(value), actor, now);
			return { place: { view: "templates", id: Number(value) }, done: "Kept. You can start from it now." };
		case "template-drop":
			await dropTemplate(db, Number(value), actor, now);
			return { place: { view: "templates" }, done: "Deleted. What was made from it stays." };
		case "note-done":
		case "note-drop": {
			const { id, view: on, on: which } = (value ?? {}) as { id?: unknown; view?: unknown; on?: unknown };
			const drop = action === "note-drop";
			await closeNote(db, Number(id), who, now, drop);
			return { place: isNoted(on) ? { view: on, id: Number(which), tab: NOTES } : { view: "overview" }, done: drop ? "Deleted." : "Done." };
		}
		case "view-drop":
			return { place: { view: await dropView(db, who, Number((value as { id?: unknown } | null)?.id)) }, done: "The view is gone. The records in it stay." };
		case "tags-off": {
			const many = await dropTags(db, actor, now);
			return {
				place: page,
				done: many === 0 ? "No placement shows another company’s tag." : `Off in ${many === 1 ? "1 placement" : `${many} placements`}, at once.`,
			};
		}
		case "pause":
		case "resume":
			await setPaused(db, Number(value), action === "pause", actor, now);
			return { place: { view: "orders", id: Number(value) }, done: action === "pause" ? "Paused everywhere it runs." : "Running again." };
		case "enlist":
			return {
				place: { view: "orders", id: "new", given: await enlist(db, Number(value), actor, now) },
				done: "They are a sponsor now. This is their first order: add it as a draft, or leave it for later.",
			};
		case "account-invite":
			return { place: { view: "accounts", id: Number(value) }, done: "The link is ready to copy.", key: await invite(db, Number(value), actor, now) };
		case "account-on":
		case "account-off":
			await setAccount(db, Number(value), action === "account-on", actor, now);
			return {
				place: { view: "accounts", id: Number(value) },
				done:
					action === "account-on"
						? "It is on again. Make a link, so that they can sign in."
						: "It is off. Nobody can sign in to it, and its passkeys are gone.",
			};
		case "account-unlink": {
			const { id, sponsor } = value as { id: number; sponsor: number };
			await unlinkSponsor(db, Number(id), Number(sponsor), actor, now);
			return { place: { view: "accounts", id: Number(id) }, done: "Unlinked." };
		}
		case "account-delete":
			await dropAccount(db, Number(value), actor, now);
			return { place: { view: "accounts" }, done: "Deleted." };
		case "test-ad": {
			const { again } = await bookTest(db, actor, now);
			return { place: { view: "overview" }, done: again ? "Today’s test ad is already there, under Flights." : "The test ad is there until midnight." };
		}
		case "advertise": {
			const { id, from } = value as { id: number; from?: unknown };
			const { again } = await advertise(db, Number(id), server, actor, now);
			return {
				place: from === "overview" ? { view: "overview" } : { view: "placements", id: Number(id) },
				done: again ? "It is there already." : "It shows from now on, wherever nobody bought the place.",
			};
		}
		case "open-page":
			await openPage(db, Number(value), actor, now);
			return { place: { view: "overview" }, done: "Your page for sponsors is open. Its address is under step 3." };
		case "steps-hide":
		case "steps-show":
			await setSteps(db, action === "steps-show");
			return { place: { view: "overview" }, done: action === "steps-show" ? undefined : "Hidden. A button at the end of this screen brings them back." };
		case "on-plan":
			if (!isPlan(value)) return { place: page };
			await setPlan(db, value);
			return { place: { view: "overview" }, done: "Noted. You get an email before its limit." };
		case "pick-use": {
			const { id, seen } = value as { id: number; seen: string };
			await approvePick(db, Number(id), String(seen), actor, now);
			return { place: { view: "placements", id: Number(id) }, done: "The ad goes there now. Pages show it within five minutes." };
		}
		case "move": {
			const { id, given, ...rest } = value as { id: number; starts?: unknown; ends?: unknown; seen?: unknown; sure?: unknown; given?: unknown };
			return {
				place: { ...toPlace({ view: "availability", given }), view: "availability" },
				done: await moveBooking(db, Number(id), rest, actor, now),
			};
		}
		case "stage": {
			const place = toPlace(value);
			return { place: { view: "deals" }, done: await moveDeal(db, place.view, Number(place.id), (value ?? {}) as Record<string, unknown>, actor, now) };
		}
		case "pick-drop":
			await dropPick(db, Number(value));
			return { place: { view: "placements", id: Number(value) }, done: "Nothing was changed." };
		case "letter-skip":
			await skipLetter(db, Number(value));
			return { place: { view: "letters" }, done: "It isn’t sent." };
		case "change-use": {
			const { change } = value as { change: number };
			return { place: { view: "creatives", id: await answerChange(db, Number(change), true, "", actor, now) }, done: "Done. The ad reads as they asked." };
		}
		case "offered":
			await offered(db, Number(value), actor, now);
			return { place: { view: "requests" }, done: "Noted. If the days are still free in 3 days, the next one gets a turn." };
		case "agree-stop":
			await stopAsking(db, Number(value), actor, now);
			return { place: { view: "orders", id: Number(value) }, done: "Nobody is asked any longer. What was accepted stays." };
		case "proposal-new":
		case "proposal-off":
		case "proposal-drop": {
			const { view, id, proposal } = value as { view: unknown; id: number; proposal: number };
			if (!isSource(view)) throw new Problem("That proposal is gone.");
			const what = action === "proposal-new" ? "new" : action === "proposal-off" ? "off" : "drop";
			await setProposal(db, view, Number(id), Number(proposal), what, actor, now);
			const done = { new: "The new link is ready to copy.", off: "That link no longer works.", drop: "Deleted." }[what];
			return { place: { view, id: Number(id) }, done };
		}
		case "key-new":
			await replaceKey(db, now, (value as { keep?: unknown }).keep !== false);
			return { place: { view: "backup" }, done: "The new key signs from now on." };
		case "link-new":
		case "link-off": {
			const { id, kind } = value as { id: number; kind: unknown };
			if (!isLinkKind(kind)) return { place: page };
			await setLink(db, Number(id), kind, action === "link-new", actor, now);
			return { place: { view: "orders", id: Number(id) }, done: action === "link-new" ? "The new link is ready to copy." : "That link no longer works." };
		}
		case "figure-off": {
			const { id, figure } = value as { id: number; figure: number };
			await dropFigure(db, Number(id), Number(figure), actor, now);
			return { place: { view: "orders", id: Number(id), tab: "For the sponsor" }, done: "Removed." };
		}
		case "show-ask":
		case "show-off": {
			const id = Number((value as { id: unknown }).id);
			if (action === "show-ask") await askToShow(db, id, actor, now);
			else if (!(await takeDown(db, id, now, actor))) throw new Problem("There is no such page any more.");
			const done = action === "show-ask" ? "Their order page asks them now. Send them the order link." : "Done. Nobody can open that page.";
			return { place: { view: "orders", id, tab: "For the sponsor" }, done };
		}
		case "teller-new":
		case "teller-off": {
			const id = Number((value as { id: unknown }).id);
			await setTeller(db, id, action === "teller-new", actor, now);
			const done = action === "teller-new" ? "The address and its secret are ready to copy." : "That address no longer works. What it counted stays.";
			return { place: { view: "orders", id }, done };
		}
		case "import-now": {
			const many = await importNow(db, Number(value), actor, now);
			return {
				place: { view: "backup" },
				done: `Imported: ${many.toLocaleString("en-US")} records. ${await copied(db, { library, bucket }, Number(value), server, actor, now)}`.trim(),
			};
		}
		case "import-pictures":
			return { place: { view: "backup" }, done: await copied(db, { library, bucket }, Number(value), server, actor, now) };
		case "import-drop":
			await putAway(db, Number(value));
			return { place: { view: "backup" }, done: "Nothing was imported." };
		case "import-undo":
			return {
				place: { view: "backup" },
				done: `Undone. Deleted: ${(await undoImport(db, { library, bucket }, Number(value), actor, now)).toLocaleString("en-US")} records.`,
			};
		case "traffic-drop":
			return { place: { view: "traffic" }, done: await dropRules(db, Number(value), actor, now) };
		case "connect-test":
			return { place: { view: "connections" }, done: await sendTest(db, Number(value), now) };
		case "connect-on":
		case "connect-off":
			return { place: { view: "connections" }, done: await setConnected(db, Number(value), action === "connect-on", actor, now) };
		case "connect-key":
			return { place: { view: "connections" }, done: await renewSecret(db, Number(value), actor, now) };
		case "api-key": {
			const { done, key } = await renewKey(db, Number(value), actor, now);
			return { place: { view: "connections" }, done, secret: key };
		}
		case "api-on":
		case "api-off":
			return { place: { view: "connections" }, done: await setKey(db, Number(value), action === "api-on", actor, now) };
		case "api-delete":
			return { place: { view: "connections" }, done: await dropKey(db, Number(value), actor, now) };
		case "stripe-off":
			return { place: { view: "connections" }, done: await disconnectPay(db, actor, now) };
		case "connect-delete":
			return { place: { view: "connections" }, done: await dropConnection(db, Number(value), actor, now) };
		case "archive":
		case "bring-back": {
			const { view, id } = toPlace(value);
			if (!isArchivable(view) || typeof id !== "number") return { place: page };
			await setArchived(db, view, id, action === "archive", actor, now);
			return { place: { view, id }, done: action === "archive" ? "Archived. It stays in the reports." : "It is back." };
		}
		case "archive-old": {
			const many = await archiveOld(db, actor, now);
			return { place: { view: "orders" }, done: many === 0 ? "No order has been over for a year with nothing left to pay." : `Archived: ${many}.` };
		}
		case "forget":
			await forget(db, Number(value), actor, now);
			return { place: { view: "sponsors", id: Number(value) }, done: "Their personal details are gone." };
		case "payee-forget":
			await forgetPayee(db, Number(value));
			return { place: { view: "finances" }, done: "The name is gone." };
		case "invoice-new":
		case "invoice-off": {
			const { id, invoice } = value as { id: number; invoice: number };
			await setInvoice(db, Number(id), Number(invoice), action === "invoice-new", actor, now);
			return { place: { view: "orders", id: Number(id) }, done: action === "invoice-new" ? "The new link is ready to copy." : "That link no longer works." };
		}
		case "credit-back": {
			const { id } = value as { id: number };
			await returnCredit(db, Number(id), actor, now);
			return { place: { view: "orders", id: Number(id) }, done: "The credit is the sponsor’s again." };
		}
		case "credit-end": {
			const { id, credit } = value as { id: number; credit: number };
			await endCredit(db, Number(id), Number(credit), actor, now);
			return { place: { view: "sponsors", id: Number(id) }, done: "Nothing is left of it." };
		}
		case "take-out":
			await say(db, Number((value as { id: number }).id), "out", actor, now, actor.sites);
			return { place: { view: "reports" }, done: "They are out of the counts." };
		case "are-readers":
			await say(db, Number((value as { id: number }).id), "readers", actor, now, actor.sites);
			return { place: { view: "reports" }, done: "They count as your readers." };
		case "payment-off": {
			const { id, payment } = value as { id: number; payment: number };
			await dropPayment(db, Number(id), Number(payment), actor, now);
			return { place: { view: "orders", id: Number(id) }, done: "Removed." };
		}
		case "link-again": {
			const ad = (await load(db, { now, sites: actor.sites, ids: { creatives: [Number(value)] } })).creatives.find((one) => one.id === Number(value));
			for (const one of ad ? linksIn(ad) : []) await forgetLink(db, one.url);
			return { place: { view: "creatives", id: Number(value) } };
		}
		case "link-works":
			await trustLinks(db, Number(value), actor, now);
			return { place: { view: "creatives", id: Number(value) }, done: "The ad can show. The server opens that link again in 30 days." };
		case "preview-off":
			await setPreview(db, Number(value), 0, actor, now);
			return { place: { view: "creatives", id: Number(value) }, done: "The preview link no longer works." };
		case "delete": {
			const place = toPlace(value);
			if (place.view === "requests" && typeof place.id === "number") {
				await deleteRequest(db, place.id, actor, now);
				return { place: { view: "requests" }, done: "Deleted." };
			}
			if (!isTable(place.view) || typeof place.id !== "number") return { place: page };
			await remove(db, place.view, place.id, actor, now);
			return { place: { view: place.view }, done: "Deleted." };
		}
		default:
			return { place: page };
	}
}

/** What a screen reads. */
async function wanting(db: D1Database, { view, id, given = {} }: Place, now: number, sites?: number[]): Promise<Want> {
	if (view === "requests" && typeof id === "number") {
		const want = wantOf({ view, id, given }, now);
		const asked = await db.prepare("SELECT sponsored FROM sponsor_requests WHERE id = ?").bind(id).first<{ sponsored: string }>();
		const known = asked ? await sameName(db, asked.sponsored) : null;
		return known === null ? want : { ...want, ids: { ...want.ids, sponsors: [known] } };
	}
	if (view === "flights" && id === undefined) {
		const want = wantOf({ view, given }, now);
		const known = await load(db, { now, sites, current: true });
		return { ...want, known, list: { table: view, ...want.list, among: viewsOf(known, now) } };
	}
	if (id === "many") return isChangeable(view) ? wantMany(db, view, idsIn(given.ids), now) : { now };
	if (isListed(view)) return wantOf({ view, id, given }, now);
	const sponsor = (name: string) => [Number(given[name]) || 0];
	if (view === "overview" || view === "deals") return { now, current: true, refused: view === "overview" };
	if (view === "availability" || view === "trial") return { now, current: true };
	if (view === "accounts") return { now, choices: ["sponsors"], ids: { sponsors: sponsor("sponsor") } };
	if (view === "test") return { now, current: true, choices: ["sponsors"], ids: { sponsors: sponsor("beside") } };
	if (view === "reports" || view === "finances") {
		// Which day it is depends on nothing but the websites.
		const { results } = await db
			.prepare(`SELECT id, time_zone FROM sites ${sites ? `WHERE id IN ${listOf(sites)}` : ""} ORDER BY name`)
			.all<Pick<Site, "id" | "time_zone">>();
		const { from, to, sponsor: which } = readAsked(given, todayIn({ sites: results }, now).any);
		return { now, choices: ["sponsors"], ids: { sponsors: [which] }, during: { from, to, sponsor: which } };
	}
	return { now };
}

/** What was asked of the test for websites, which a placement in an email has no part in. */
const onPage = (given: Record<string, string>, all: Records): Record<string, string> =>
	all.placements.some((one) => one.id === Number(given.placement) && isEmail(one.position)) ? { ...given, placement: "" } : given;

/** What the guide on the Overview says about a website: what its pages asked for, and what one of them holds. */
async function look(db: D1Database, all: Records, page: string | undefined, server: string): Promise<Guide | undefined> {
	const site = guided(all);
	if (!site || !guiding(all)) return undefined;
	const [sums, checked] = await Promise.all([
		db
			.prepare(
				"SELECT COALESCE(SUM(requests), 0) AS asked, COALESCE(SUM(filled), 0) AS filled FROM requests WHERE placement_id IN (SELECT id FROM placements WHERE site_id = ?)",
			)
			.bind(site.id)
			.first<{ asked: number; filled: number }>(),
		page === undefined ? undefined : check(page.trim(), site, all.placements, server),
	]);
	return { asked: sums?.asked ?? 0, filled: sums?.filled ?? 0, checked };
}

const currencyOf = async (db: D1Database, order: number): Promise<string> =>
	(await db.prepare("SELECT currency FROM orders WHERE id = ?").bind(order).first<{ currency: string }>())?.currency ?? "";

/** What the search of the whole admin answers: records with these words, or without any what there is to do. */
async function find(db: D1Database, value: unknown, person: Person, now: number): Promise<Found[]> {
	const words = String((value as { words?: unknown } | null)?.words ?? "").trim();
	if (words === "") return commands().filter(({ place }) => canSee(person, place.view) && may(person, `go:${place.view}`, place));
	const { sites } = person;
	const ids = await search(db, words, sites);
	return finding(await load(db, { now, sites, ids }), ids);
}

/** The IDs on a screen that changes several, where someone ticked a whole list. */
async function ticked(db: D1Database, { view, given = {} }: Place, now: number, sites?: number[]): Promise<string> {
	const { all, ids = "", ...where } = given;
	const some = all === "1" ? await firstOf(db, { ...(await wanting(db, { view, given: where }, now, sites)), sites }, MOST) : idsIn(ids).slice(0, MOST);
	return some.join(",");
}

/** What a change to several would do to each, once it was said what to change. */
async function planning(db: D1Database, { view, given = {} }: Place, all: Records, now: number, sites?: number[]): Promise<Planned[] | undefined> {
	if (!isChangeable(view) || !given.do) return undefined;
	const asked = readChange(view, given);
	return typeof asked === "string" ? undefined : warned(plan(all, view, idsIn(given.ids), asked, now, await closedTo(db, sites, all)), all, now);
}

/** Whether "Advertise here" was pressed on a placement's own screen. */
const isOnPlacement = ({ action_id: action, value }: { action_id: string; value?: unknown }): boolean =>
	action === "advertise" && (value as { from?: unknown } | undefined)?.from === "placements";

/** Where to stay when something couldn't be done: the form or the record it was about. */
function same(interaction: BlockInteraction): Place {
	if (interaction.type === "form_submit") {
		const [verb, view, id, on] = interaction.action_id.split(":");
		if (verb === "credit") return toPlace({ view, id: Number(id), given: typedIn(interaction.action_id, interaction.values) });
		if (
			verb === "payment" ||
			verb === "credit-use" ||
			verb === "amend" ||
			verb === "split" ||
			verb === "prices" ||
			verb === "renew" ||
			verb.startsWith("invoice")
		)
			return { view: "orders", id: Number(id), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "notice") return { view: "orders", id: Number(id), tab: "Notice", given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "figure") return { view: "orders", id: Number(id), tab: "For the sponsor", given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "agree") return { view: "orders", id: Number(id), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "touch") return { view: "prospects", id: Number(id), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "propose") return toPlace({ view, id: Number(id), given: typedIn(interaction.action_id, interaction.values) });
		if (verb === "many") return toPlace({ view, id: "many", given: { ...typedBack(interaction.values), ids: id } });
		if (verb === "note") return toPlace({ view, id: Number(id), tab: NOTES, given: typedIn(interaction.action_id, interaction.values) });
		if (verb === "template") return { view: "templates", id: Number(view), given: typedText(interaction.values) };
		if (verb === "take") return { view: "sponsors", id: Number(id), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "talk" || verb === "redeemed") return { view: "creatives", id: Number(id), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "change" || verb === "choose") return { view: "creatives", id: Number(on), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "save")
			return toPlace({ view, id: id === "new" ? id : Number(id), given: { ...typedBack(interaction.values), ...(on === "overview" && { back: on }) } });
		if (verb === "preview") return { view: "creatives", id: Number(view) };
		if (verb === "pick") return { view: "placements", id: Number(view) };
		if (verb === "tags" || verb === "topics") return { view: "sites", id: Number(id) };
		if (verb === "staff") return { view: "staff" };
		if (verb.startsWith("account"))
			return { view: "accounts", id: view === "new" ? view : Number(view), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "share" || verb === "books") return { view: "finances", given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "api") return { view: "connections", given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "traffic")
			return { view: "traffic", ...(Number(view) > 0 && { id: Number(view) }), given: typedIn(interaction.action_id, interaction.values) };
		if (verb === "connect" || verb === "stripe") return { view: "connections" };
		if (verb === "import") return { view: "backup" };
		if (verb === "letter") return { view: "letters", id: Number(id), given: typedText(interaction.values) };
		if (verb === "ads") return { view: "flights", id: Number(id) };
		if (verb === "unlist") return { view: "requests" };
		if (verb === "answer") return { view: "requests", id: Number(id), given: typedBack(interaction.values) };
	}
	if (interaction.type === "block_action" && interaction.action_id === "many-do") return toPlace({ ...(interaction.value as object), id: "many" });
	if (interaction.type === "block_action" && interaction.action_id.startsWith("view-")) {
		const { list, given } = (interaction.value ?? {}) as { list?: unknown; given?: unknown };
		return toPlace({ view: list, given });
	}
	if (interaction.type === "block_action" && ["delete", "archive", "bring-back"].includes(interaction.action_id)) return toPlace(interaction.value);
	if (interaction.type === "block_action" && interaction.action_id.startsWith("proposal-")) return toPlace(interaction.value);
	if (interaction.type === "block_action" && interaction.action_id === "stage") return { view: "deals" };
	// A move that is refused leaves the calendar where it was.
	if (interaction.type === "block_action" && interaction.action_id === "move")
		return { ...toPlace({ view: "availability", given: (interaction.value as { given?: unknown }).given }), view: "availability" };
	if (interaction.type === "block_action" && (interaction.action_id === "pick-use" || isOnPlacement(interaction)))
		return { view: "placements", id: Number((interaction.value as { id: number }).id) };
	if (interaction.type === "block_action" && interaction.action_id === "change-use")
		return { view: "creatives", id: Number((interaction.value as { id: number }).id) };
	if (interaction.type === "block_action" && (interaction.action_id === "preview-off" || ["link-again", "link-works"].includes(interaction.action_id)))
		return { view: "creatives", id: Number(interaction.value) };
	if (interaction.type === "block_action" && interaction.action_id === "pick-drop") return { view: "placements", id: Number(interaction.value) };
	if (interaction.type === "block_action" && ["take-out", "are-readers"].includes(interaction.action_id)) return { view: "reports" };
	if (interaction.type === "block_action" && interaction.action_id === "offered") return { view: "requests" };
	if (interaction.type === "block_action" && interaction.action_id === "enlist") return { view: "prospects", id: Number(interaction.value) };
	if (interaction.type === "block_action" && interaction.action_id === "credit-end")
		return { view: "sponsors", id: Number((interaction.value as { id: number }).id) };
	if (interaction.type === "block_action" && interaction.action_id.startsWith("account-"))
		return { view: "accounts", id: Number((interaction.value as { id?: number } | null)?.id ?? interaction.value) };
	if (interaction.type === "block_action" && interaction.action_id === "payee-forget") return { view: "finances" };
	if (interaction.type === "block_action" && interaction.action_id === "forget") return { view: "sponsors", id: Number(interaction.value) };
	if (interaction.type === "block_action" && interaction.action_id === "letter-skip") return { view: "letters", id: Number(interaction.value) };
	if (
		interaction.type === "block_action" &&
		(interaction.action_id.startsWith("link-") || ["payment-off", "credit-back", "invoice-new", "invoice-off"].includes(interaction.action_id))
	)
		return { view: "orders", id: Number((interaction.value as { id: number }).id) };
	if (interaction.type === "block_action" && interaction.action_id === "template-keep") return toPlace(interaction.value);
	if (interaction.type === "block_action" && interaction.action_id.startsWith("template-")) return { view: "templates", id: Number(interaction.value) };
	if (interaction.type === "block_action" && interaction.action_id.startsWith("import-")) return { view: "backup" };
	if (interaction.type === "block_action" && interaction.action_id === "traffic-drop") return { view: "traffic" };
	if (interaction.type === "block_action" && (/^(connect|api)-/.test(interaction.action_id) || interaction.action_id === "stripe-off"))
		return { view: "connections" };
	if (interaction.type === "block_action" && ["pause", "resume"].includes(interaction.action_id)) return { view: "orders", id: Number(interaction.value) };
	return { view: "overview" };
}

/** Each tool is a private route, and the MCP server calls it with who asked. */
const toolRoutes = Object.fromEntries(
	Object.keys(TOOLS).map((name) => [
		`tools/${name}`,
		{
			permission: "plugins:manage" as const,
			methods: ["POST" as const],
			handler: async (ctx: { input: unknown; request: Request; user?: { email: string } }) => {
				const { FLIGHT_DB, DB: library, MEDIA: bucket } = env as unknown as Bindings;
				const db = metered(FLIGHT_DB, "admin");
				return run(
					name,
					{
						db,
						library,
						bucket,
						server: await mainOf(db, new URL(ctx.request.url).origin),
						actor: { name: ctx.user?.email ?? "unknown", via: "mcp" },
						now: Math.floor(Date.now() / 1000),
					},
					ctx.input,
				).catch((error) => {
					// EmDash tells the app with an answer that worked, so the Worker doesn't see it.
					failed(error, "admin", `The tool ${name}`);
					throw error;
				});
			},
		},
	]),
);

export function createPlugin() {
	return definePlugin({
		id: "flight",
		version: VERSION,
		capabilities: ["email:send"],
		admin: { pages: adminPages(), widgets: [{ id: "overview", title: "Flight", size: "full" }] },
		mcp: {
			tools: Object.fromEntries(
				Object.entries(TOOLS).map(([name, { description, input, destructive }]) => [
					name,
					{ description, input, output: ANSWER, destructive, route: `tools/${name}` },
				]),
			),
		},
		routes: {
			...toolRoutes,
			admin: {
				// Whoever can sign in gets here, and staff.ts says what they see and change.
				permission: "content:read",
				handler: async (ctx): Promise<BlockResponse> => {
					const real = env as unknown as Bindings;
					const bindings = { ...real, FLIGHT_DB: metered(real.FLIGHT_DB, "admin") };
					const db = bindings.FLIGHT_DB;
					const interaction = ctx.input as BlockInteraction;
					const now = Math.floor(Date.now() / 1000);
					const person = await whoIs(db, ctx.user);
					const opened = new URL(ctx.request.url).origin;
					if (!person)
						return {
							blocks: [
								{ type: "header", text: "Flight" },
								{ type: "empty", title: "You don’t have a job here yet.", description: "Ask an administrator to choose what you can do, under Team." },
							],
						};
					// What goes out has the main address, wherever the admin is open.
					const server = await settleAddress(db, bindings.DB, opened);
					const { sites } = person;
					const read = async (where: Place) => load(db, { ...(await wanting(db, where, now, sites)), sites });
					const who = { id: ctx.user?.id ?? "", name: ctx.user?.email ?? "unknown", administrator: person.job === undefined, shares: works(person) };
					let place: Place;
					let toast: BlockResponse["toast"];
					let key: string | undefined;
					let secret: string | undefined;
					let changed: Outcome["many"];
					try {
						await permit(db, person, interaction, now);
						if (interaction.type === "block_action" && interaction.action_id === "find")
							return { blocks: [], found: await find(db, interaction.value, person, now) } as BlockResponse;
						const outcome = await act(bindings, interaction, { name: who.name, via: "screen", sites }, now, server, who);
						place = outcome.place;
						key = outcome.key;
						secret = outcome.secret;
						changed = outcome.many;
						if (outcome.done) toast = { type: "success", message: outcome.done };
						// What was just answered or booked can be told to its sponsor right away.
						if (outcome.done) await closeStale(db, now);
						if (outcome.done) await correspond(db, now, true).catch((error) => console.error("[flight] Emails to sponsors failed:", error));
					} catch (error) {
						if (!(error instanceof Problem)) throw error;
						place = same(interaction);
						// What was typed goes: saved again, it would undo the change it missed.
						// A payment undoes nothing, so its form stays filled in.
						const undoes = place.view !== "availability" && !("action_id" in interaction && interaction.action_id.startsWith("payment:"));
						if (error instanceof Outdated && undoes) place = { view: place.view, id: place.id };
						toast = { type: "error", message: error.message };
					}

					if (!canSee(person, place.view)) place = { view: "overview" };
					if (place.id === "many") place = { ...place, given: { ...place.given, all: "", ids: await ticked(db, place, now, sites) } };
					// Nobody chose anything, or it is of a kind that is changed one at a time.
					if (place.id === "many" && (!isChangeable(place.view) || !place.given?.ids)) place = { view: place.view };
					const team = place.view === "activity" ? await activity(db, readLooking(place.given ?? {}), { sites, all: person.job === undefined }) : undefined;
					const requests =
						place.view === "asked"
							? await askedPage(db, bindings.DB, readAskedFor(place.given ?? {}), now, typeof place.id === "number" ? place.id : undefined)
							: undefined;
					let all = team ? await namedIn(db, team.lines, now, sites) : await read(place);
					const lost = isListed(place.view) && typeof place.id === "number" && !all[place.view].some((one) => one.id === place.id);
					// A record that is gone leaves the list it was in.
					if (lost) {
						place = { view: place.view };
						all = await read(place);
					}
					if (all.part && isChangeable(all.part.table)) all.part.ticks = may(person, `many:${all.part.table}`);
					// Getting the first ad to show, and the first one sold, is an administrator's work.
					if (person.job) Object.assign(all.has, { served: 1, sold: 1 });
					const { template = "", ...given } = place.given ?? {};
					const offers = !sites && (place.view === "templates" || (place.view in FROM && place.id !== undefined && place.id !== "many"));
					const templates = offers ? await templatesOf(db, Number(template) || Number(place.id) || 0) : undefined;
					const filled = templates && template ? fill(template, place.view, Number(place.id) || undefined, templates, all) : null;
					if (filled) place = { ...place, given: { ...filled.given, ...given } };
					const { view, id } = place;
					const one = (isTable(view) || view === "requests") && typeof id === "number" ? { view, id } : null;
					const today = todayIn(all, now).any;
					const asking = readAsked(place.given ?? {}, today);
					const order = one?.view === "orders" ? all.orders.find((each) => each.id === one.id) : undefined;
					const ad = one?.view === "creatives" ? all.creatives.find((each) => each.id === one.id) : undefined;
					const sponsor = one?.view === "sponsors" ? all.sponsors.find((each) => each.id === one.id) : undefined;
					const tells = person.job !== "read";
					const administers = !person.job;
					const reports = view === "reports";
					const finances = view === "finances";
					const overview = view === "overview" && administers;
					const versions = overview || view === "version";
					// What is also used elsewhere is only read here, and its results are for both. Its sponsor's own page can answer for them.
					const closing = typeof id === "number" ? reaches(db, person, view, id) : false;
					const unlessClosed = async <T>(read: () => Promise<T>): Promise<T | undefined> => ((await closing) ? undefined : read());
					// What is for whoever sells an order, as its links are.
					const selling = <T>(read: (its: Order) => Promise<T>): Promise<T | undefined> | undefined =>
						order && tells ? unlessClosed(() => read(order)) : undefined;
					const source = isSource(view) ? view : undefined;
					const auditing = reports
						? audit(db, asking, now, sites)
						: one?.view === "orders"
							? audit(db, { order: one.id }, now, sites)
							: one?.view === "flights"
								? audit(db, { flight: one.id }, now, sites)
								: undefined;
					const saying =
						one?.view === "creatives"
							? answersOn(db, one.id)
							: one?.view === "orders"
								? answersFor(
										db,
										all.creatives.map((each) => each.id),
									)
								: undefined;
					// Whoever only reads doesn't make the server open anything.
					const looked = !tells
						? undefined
						: one?.view === "creatives" || one?.view === "requests"
							? all[one.view].find((each) => each.id === one.id)
							: undefined;
					const opening = looked && !("archived" in looked && looked.archived) && !("status" in looked && looked.status !== "new") ? looked : undefined;
					const address = one?.view === "sites" ? typed(place.given ?? {}, `tags:sites:${one.id}`, "page")?.trim() : undefined;
					const tagged = address ? all.sites.find((each) => each.id === one?.id) : undefined;
					// A balance says what every site of theirs gave, so it is only for whoever works on all of them.
					const owner = sponsor?.id ?? order?.sponsor_id;
					const {
						closed,
						saved,
						lately: did,
						...parts
					} = await atOnce({
						closed: closing,
						saved: all.part && all.part.sorts.length > 0 ? viewsFor(db, all.part.table, who) : undefined,
						changes: one ? history(db, one.view, one.id) : [],
						days: one?.view === "flights" ? days(db, one.id) : [],
						images:
							(view === "creatives" || view === "sites" || view === "emails") && id !== undefined
								? Promise.all([images(bindings.DB), view === "creatives" ? films(bindings.DB) : []]).then((both) => both.flat())
								: [],
						ads:
							one?.view === "flights"
								? adsDid(db, "flight", one.id)
										.all<AdDid>()
										.then(({ results }) => results)
								: undefined,
						report: reports || finances ? report(db, asking, sites) : undefined,
						earned: finances ? earned(db, asking, now, sites) : undefined,
						// What others are paid is between them and the administrators.
						sharing: finances && administers ? sharing(db, openMonth(now), now) : undefined,
						books: finances && administers ? bookish(db, now) : undefined,
						audit: auditing,
						written: finances ? invoicesIn(db, asking, sites) : undefined,
						waits:
							view === "overview" && who.id
								? waitingFor(db, who.id, sites).then(async (notes) => ({ notes, names: notes.length > 0 ? await namedIn(db, notes, now, sites) : all }))
								: undefined,
						tested: view === "test" ? inspect(db, all, onPage(place.given ?? {}, all), now) : undefined,
						mailed: view === "test" ? inspectMail(db, all, place.given ?? {}, now) : undefined,
						visits: (one?.view === "sites" || one?.view === "emails") && typeof one.id === "number" ? visitsOf(db, one.id, now) : undefined,
						arrived:
							one?.view === "emails"
								? arrived(db, { email: one.id }, now)
								: one?.view === "placements" && all.placements.some((each) => each.id === one.id && isEmail(each.position))
									? arrived(db, { placement: one.id }, now)
									: undefined,
						trial: view === "trial" ? trial(db, all, place.given ?? {}, now) : undefined,
						emails:
							view === "requests" || view === "letters" || overview ? alertError(db).then((error) => ({ on: ctx.email !== undefined, error })) : undefined,
						said: saying,
						followed:
							opening &&
							Promise.resolve(saying).then((answers = []) =>
								followed(
									db,
									[
										...linksIn(opening as Ad).map((each) => each.url),
										...answers.flatMap((each) => (each.status === "new" ? [(JSON.parse(each.ad) as Ad).url] : [])),
									],
									server,
									now,
									fetch,
									all.sites.map((each) => each.address),
								),
							),
						code: one?.view === "creatives" ? codeOf(db, ad?.code ?? "").then((code) => code ?? undefined) : undefined,
						preview: ad && ad.preview_ends > now ? previewToken(db, ad.id, ad.preview_ends) : undefined,
						acts: one?.view === "creatives" ? actsIn(db, [one.id], { sites }) : undefined,
						worn: one?.view === "creatives" ? wornOf(db, one.id, now, sites) : undefined,
						talk: one?.view === "creatives" ? talkOn(db, [one.id]) : undefined,
						news: versions ? newsOf(db) : undefined,
						ran: versions ? versionsRun(db) : undefined,
						stopped: overview ? stuck(db, now) : undefined,
						failing: overview ? failing(db, now) : undefined,
						toolsOff: overview ? toolsOff(db, bindings.DB) : undefined,
						usage: overview ? usage(db, now) : undefined,
						guide: view === "overview" ? look(db, all, place.given?.page, server) : undefined,
						tags: address && tagged ? tagsOf(address, tagged) : undefined,
						pick: one?.view === "placements" ? pickOf(db, one.id, now) : undefined,
						notes: one ? atOnce({ its: notesOf(db, one.view, one.id), readers: readersOf(db, bindings.DB, one.view, one.id), me: who.id }) : undefined,
						many:
							place.id === "many"
								? changed
									? { done: changed }
									: planning(db, place, all, now, sites).then((planned) => ({ done: undefined, planned }))
								: undefined,
						links: selling((its) => linksOf(db, its.id)),
						teller: selling((its) => tellerOf(db, its.id)),
						figures: selling((its) => figuresOf(db, { order: its.id })),
						showcase: selling((its) =>
							atOnce({
								its: showcaseOf(db, its.id),
								words: Promise.resolve(auditing).then((done) => shownFor(db, its.id, now, done && { all: onlyOrder(all, its.id), audited: done.all })),
							}),
						),
						invoices: selling((its) => invoicesOf(db, its.id)),
						papers: selling(async (its) => {
							const [papers, last] = await Promise.all([papersOf(db, its.id), lastParties(db, siteOf(its, all)?.id ?? 0, its.sponsor_id)]);
							return { ...papers, last };
						}),
						amending: selling((its) => waitingOn(db, its.id, now, sites)),
						joining: order?.network && !sites ? joiningOf(db, order.id, now) : undefined,
						payments: one?.view === "orders" ? payments(db, one.id) : undefined,
						attempts: one?.view === "orders" ? attemptsOf(db, one.id) : undefined,
						stripe: one?.view === "orders" || view === "connections" ? payAccount(db) : undefined,
						credits: owner ? reaches(db, person, "sponsors", owner).then((elsewhere) => (elsewhere ? undefined : creditsOf(db, owner))) : undefined,
						// Their links are for whoever sells, as an order's are. The Deals screen gets them without.
						proposals: source && one && tells ? unlessClosed(() => proposalsFrom(db, source, one.id)) : view === "deals" ? proposalsOn(db, sites) : undefined,
						came:
							one?.view === "orders" || one?.view === "creatives"
								? outcomes(db, { [one.view === "orders" ? "order" : "creative"]: one.id, sites })
								: reports
									? outcomes(db, { ...asking, sites })
									: undefined,
						asked: sponsor ? requestsOf(db, sponsor).then((some) => some.filter((each) => !sites || sites.includes(each.site_id))) : undefined,
						own: sponsor && tells ? unlessClosed(() => ownOf(db, sponsor.id, all)) : undefined,
						accounts: administers && (view === "accounts" || sponsor) ? accountsOf(db, now, sponsor?.id) : undefined,
						mail:
							one?.view === "orders" || one?.view === "flights" || one?.view === "placements"
								? mailDid(db, one.view === "orders" ? "order" : one.view === "flights" ? "flight" : "placement", one.id)
										.first<MailDid>()
										.then((sent) => sent ?? undefined)
								: undefined,
						lately: ["placements", "packages", "sites", "emails", "overview"].includes(view)
							? lately(
									db,
									today,
									0,
									one?.view === "sites"
										? all.sites.filter((each) => each.id === one.id).flatMap((each) => each.pages.map((page) => page.key))
										: pagesFor(all.packages),
								)
							: undefined,
						each:
							(view === "creatives" && !one) || sponsor
								? eachDid(db, sponsor ? all.creatives.filter((each) => each.sponsor_id === sponsor.id).map((each) => each.id) : (all.part?.ids ?? []), sites)
								: undefined,
						reported:
							view === "overview" || one?.view === "flights"
								? reported(db, addDays(today, -REPORTED_DAYS), one?.view === "flights" ? { flight: one.id } : { sites })
								: undefined,
						clicked: ["orders", "creatives", "mentions"].includes(view)
							? clicksSoFar(
									db,
									all.mentions.map((each) => each.id),
								)
							: undefined,
						clicks: one?.view === "mentions" ? clickDays(db, one.id) : undefined,
						staff: view === "staff" ? atOnce({ people: people(db, bindings.DB), log: jobLog(db) }) : undefined,
						imports: view === "backup" ? importing(db, now) : undefined,
						size: view === "backup" ? sizeOf(db, bindings.DB, bindings.MEDIA) : undefined,
						traffic:
							view === "traffic"
								? atOnce({ rules: rulesOf(db), kept: keptOut(db, addDays(today, -LOOKS_BACK)) }).then(({ rules, kept }) => ({
										rules,
										...kept,
										address: ctx.request.headers.get("CF-Connecting-IP") ?? "",
									}))
								: undefined,
						connections: view === "connections" ? connectionsOf(db) : undefined,
						keys: view === "connections" ? atOnce({ all: keysOf(db), made: secret, given: place.given ?? {} }) : undefined,
					});
					if (all.part && saved) Object.assign(all.part, { saved, shares: who.shares });
					for (const id of did?.keys() ?? []) if (!all.placements.some((each) => each.id === id)) did?.delete(id);
					const drawn = screen(
						place,
						all,
						{
							...parts,
							lately: did,
							activity: team,
							requests,
							templates: templates && { list: templates, takes: administers, ...(filled && { filled }) },
							limited: !administers,
							invite: key && inviteAddress(server, key),
						},
						server,
						now,
					);
					const blocks = openedAt(drawn, server, opened);
					const note: Block[] = closed
						? [
								{
									type: "banner",
									title: "It is also used on a site you don’t work on",
									description: "You see your part of it. An administrator can change it.",
								},
							]
						: [];
					const [heading, ...rest] = person.job ? fitting(blocks, person, closed) : blocks;
					// Which screen it is, for its address. A change to several records has none, because it holds what was ticked.
					const at = place.id === "many" ? undefined : { view: place.view, id: place.id };
					return { blocks: [heading, ...(view === "overview" ? moved(server, opened) : []), ...note, ...rest], toast, at } as BlockResponse;
				},
			},
		},
	});
}
