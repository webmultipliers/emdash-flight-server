/** Flight in EmDash: its pages in the admin, and what happens when something on them is pressed or saved. */

import { env } from "cloudflare:workers";
import type { BlockInteraction, BlockResponse } from "@emdash-cms/blocks/server";
import { definePlugin } from "emdash";

import type { FlightEnv } from "./router.ts";
import { PAGES, type Place, screen, type View } from "./screens.ts";
import { type Actor, book, days, history, load, ONE, Problem, remove, save, setPaused, type Table } from "./store.ts";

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

interface Outcome {
	place: Place;
	done?: string;
}

/** Do what was asked, and say where that leads. */
async function act(db: D1Database, interaction: BlockInteraction, actor: Actor, now: number): Promise<Outcome> {
	const page: Place = toPlace({ view: interaction.page?.split("/").filter(Boolean).at(-1) });
	if (interaction.type === "page_load") return { place: page };
	const { action_id: action } = interaction;

	if (interaction.type === "form_submit") {
		if (action === "book") return { place: { view: "orders", id: await book(db, interaction.values, actor, now) }, done: "Booked." };
		const [verb, table, which] = action.split(":");
		if (verb !== "save" || !isTable(table)) return { place: page };
		const id = await save(db, table, which === "new" ? null : Number(which), interaction.values, actor, now);
		return { place: { view: table, id }, done: which === "new" ? "Added." : "Saved." };
	}

	const { value } = interaction;
	if (action.startsWith("go:")) return { place: toPlace(value) };
	switch (action) {
		case "pause":
		case "resume":
			await setPaused(db, Number(value), action === "pause", actor, now);
			return { place: { view: "orders", id: Number(value) }, done: action === "pause" ? "Paused everywhere it runs." : "Running again." };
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
		if (verb === "save") return toPlace({ view, id: id === "new" ? id : Number(id) });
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
					const db = (env as unknown as FlightEnv).FLIGHT_DB;
					const interaction = ctx.input as BlockInteraction;
					const now = Math.floor(Date.now() / 1000);
					let place: Place;
					let toast: BlockResponse["toast"];
					try {
						const outcome = await act(db, interaction, { name: ctx.user?.email ?? "unknown", via: "screen" }, now);
						place = outcome.place;
						if (outcome.done) toast = { type: "success", message: outcome.done };
					} catch (error) {
						if (!(error instanceof Problem)) throw error;
						place = same(interaction);
						toast = { type: "error", message: error.message };
					}

					const { view, id } = place;
					const one = view !== "overview" && typeof id === "number" ? { view, id } : null;
					const [all, changes, counted] = await Promise.all([load(db), one ? history(db, one.view, one.id) : [], one?.view === "flights" ? days(db, one.id) : []]);
					return { blocks: screen(place, all, { changes, days: counted }, new URL(ctx.request.url).origin, now), toast };
				},
			},
		},
	});
}
