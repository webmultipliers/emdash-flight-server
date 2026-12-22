/** Flight in EmDash: its pages in the admin, and what happens when something on them is pressed or saved. */

import { env } from "cloudflare:workers";
import type { BlockInteraction, BlockResponse } from "@emdash-cms/blocks/server";
import { definePlugin } from "emdash";

import { IMAGE_KEY } from "./creative.ts";
import { inspect } from "./inspect.ts";
import { PREVIEW_DAYS, previewToken } from "./preview.ts";
import { readAsked, report } from "./report.ts";
import type { FlightEnv } from "./router.ts";
import { type Image, PAGES, type Place, screen, type View } from "./screens.ts";
import { allows } from "./sites.ts";
import { type Actor, book, days, history, load, ONE, Problem, remove, save, setPaused, setPreview, type Table, type Values } from "./store.ts";
import { dayIn } from "./time.ts";

const VERSION = "0.2.0";

const isView = (value: unknown): value is View => PAGES.some((page) => page.view === value);
const isTable = (value: unknown): value is Table => typeof value === "string" && value in ONE;

/** A place named by a button, or by the page's address. The dashboard's widget is the overview. */
function toPlace(value: unknown): Place {
	const { view, id, given } = (value ?? {}) as Record<string, unknown>;
	if (!isView(view)) return { view: "overview" };
	const known = id === "new" || Number.isInteger(id) ? (id as Place["id"]) : undefined;
	const text = Object.entries(typeof given === "object" && given !== null ? given : {}).filter((one): one is [string, string] => typeof one[1] === "string");
	return { view, id: known, given: Object.fromEntries(text) };
}

type Bindings = FlightEnv & { /** EmDash's own database, where the media library is. */ DB: D1Database };

const MOST_IMAGES = 300;

/** The media library's pictures that a website can be sent, newest first. */
async function images(library: D1Database): Promise<Image[]> {
	const { results } = await library.prepare("SELECT storage_key AS key, filename AS name FROM media WHERE status = 'ready' AND mime_type LIKE 'image/%' ORDER BY created_at DESC LIMIT ?").bind(MOST_IMAGES).all<Image>();
	return results.filter((one) => IMAGE_KEY.test(one.key));
}

/** A creative's fields, with its image's size from the media library. */
async function sized(library: D1Database, values: Values): Promise<Values> {
	if (typeof values.img !== "string") return values;
	const size = await library.prepare("SELECT width AS img_width, height AS img_height FROM media WHERE storage_key = ?").bind(values.img).first<Values>();
	return { ...values, ...(size ?? { img_width: 0, img_height: 0 }) };
}

/** A form's words, without its numbers and switches. */
const typedText = (values: Values): Record<string, string> => Object.fromEntries(Object.entries(values).filter((one): one is [string, string] => typeof one[1] === "string"));

/** What was typed, as a form is filled in again with it. */
const typedBack = (values: Values): Record<string, string> => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === "boolean" ? String(Number(value)) : String(value ?? "")]));

/** A preview is shown on a page of one of the sites, where the script is. */
async function previewPage(db: D1Database, address: string | undefined): Promise<void> {
	const { sites } = await load(db);
	const url = address && URL.canParse(address) ? new URL(address) : null;
	if (!url || !["https:", "http:"].includes(url.protocol) || !sites.some((site) => allows(site, url.origin))) throw new Problem("Use the full address of a page on one of your sites, such as https://example.com/page/.");
}

interface Outcome {
	place: Place;
	done?: string;
}

/** Do what was asked, and say where that leads. */
async function act({ FLIGHT_DB: db, DB: library }: Bindings, interaction: BlockInteraction, actor: Actor, now: number): Promise<Outcome> {
	const page: Place = toPlace({ view: interaction.page?.split("/").filter(Boolean).at(-1) });
	if (interaction.type === "page_load") return { place: page };
	const { action_id: action } = interaction;

	if (interaction.type === "form_submit") {
		if (action === "book") return { place: { view: "orders", id: await book(db, interaction.values, actor, now) }, done: "Booked." };
		if (action === "report") return { place: { view: "reports", given: typedText(interaction.values) } };
		if (action === "test") return { place: { view: "test", given: typedBack(interaction.values) } };
		const [verb, table, which] = action.split(":");
		if (verb === "preview") {
			const { page: address } = typedText(interaction.values);
			await previewPage(db, address);
			await setPreview(db, Number(table), now + PREVIEW_DAYS * 86400, actor, now);
			return { place: { view: "creatives", id: Number(table), given: { page: address } }, done: "The link is ready to copy." };
		}
		if (verb !== "save" || !isTable(table)) return { place: page };
		const values = table === "creatives" ? await sized(library, interaction.values) : interaction.values;
		const id = await save(db, table, which === "new" ? null : Number(which), values, actor, now);
		return { place: { view: table, id }, done: which === "new" ? "Added." : "Saved." };
	}

	const { value } = interaction;
	if (action.startsWith("go:")) return { place: toPlace(value) };
	switch (action) {
		case "pause":
		case "resume":
			await setPaused(db, Number(value), action === "pause", actor, now);
			return { place: { view: "orders", id: Number(value) }, done: action === "pause" ? "Paused everywhere it runs." : "Running again." };
		case "preview-off":
			await setPreview(db, Number(value), 0, actor, now);
			return { place: { view: "creatives", id: Number(value) }, done: "The preview link no longer works." };
		case "delete": {
			const place = toPlace(value);
			if (!isTable(place.view) || typeof place.id !== "number") return { place: page };
			await remove(db, place.view, place.id, actor, now);
			return { place: { view: place.view }, done: "Deleted." };
		}
		default:
			return { place: page };
	}
}

/** Where to stay when something couldn't be done: the form or the record it was about. */
function same(interaction: BlockInteraction): Place {
	if (interaction.type === "form_submit") {
		const [verb, view, id] = interaction.action_id.split(":");
		if (verb === "save") return toPlace({ view, id: id === "new" ? id : Number(id), given: typedBack(interaction.values) });
		if (verb === "preview") return { view: "creatives", id: Number(view) };
	}
	if (interaction.type === "block_action" && interaction.action_id === "delete") return toPlace(interaction.value);
	if (interaction.type === "block_action" && ["pause", "resume"].includes(interaction.action_id)) return { view: "orders", id: Number(interaction.value) };
	return { view: "overview" };
}

export function createPlugin() {
	return definePlugin({
		id: "flight",
		version: VERSION,
		admin: { pages: PAGES.map(({ view, label, icon }) => ({ path: `/${view}`, label, icon })), widgets: [{ id: "overview", title: "Flight", size: "full" }] },
		routes: {
			admin: {
				permission: "plugins:manage",
				handler: async (ctx): Promise<BlockResponse> => {
					const bindings = env as unknown as Bindings;
					const db = bindings.FLIGHT_DB;
					const interaction = ctx.input as BlockInteraction;
					const now = Math.floor(Date.now() / 1000);
					let place: Place;
					let toast: BlockResponse["toast"];
					try {
						const outcome = await act(bindings, interaction, { name: ctx.user?.email ?? "unknown", via: "screen" }, now);
						place = outcome.place;
						if (outcome.done) toast = { type: "success", message: outcome.done };
					} catch (error) {
						if (!(error instanceof Problem)) throw error;
						place = same(interaction);
						toast = { type: "error", message: error.message };
					}

					const { view, id } = place;
					const one = isTable(view) && typeof id === "number" ? { view, id } : null;
					const [all, changes, counted, pictures] = await Promise.all([load(db), one ? history(db, one.view, one.id) : [], one?.view === "flights" ? days(db, one.id) : [], view === "creatives" && id !== undefined ? images(bindings.DB) : []]);
					const today = dayIn(now, all.sites[0]?.time_zone ?? "UTC");
					const shown = view === "reports" ? await report(db, readAsked(place.given ?? {}, today)) : undefined;
					const tested = view === "test" ? await inspect(db, all, place.given ?? {}, now) : undefined;
					const ends = one?.view === "creatives" ? (all.creatives.find((each) => each.id === one.id)?.preview_ends ?? 0) : 0;
					const token = one && ends > now ? await previewToken(db, one.id, ends) : undefined;
					return { blocks: screen(place, all, { changes, days: counted, images: pictures, report: shown, tested, preview: token }, new URL(ctx.request.url).origin, now), toast };
				},
			},
		},
	});
}
