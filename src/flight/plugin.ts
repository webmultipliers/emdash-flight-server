/**
 * Flight's screen in EmDash: today's bookings and their numbers, pause and
 * resume, and the forms for sites, placements and bookings.
 */

import { env } from "cloudflare:workers";
import type { Block, BlockInteraction, BlockResponse } from "@emdash-cms/blocks/server";
import { definePlugin } from "emdash";

import type { FlightEnv } from "./router.ts";
import { type Actor, addPlacement, addSite, book, overview, type Overview, Problem, setPaused, standing } from "./store.ts";

const VERSION = "0.1.0";

type Values = Record<string, unknown>;

const text = (values: Values, name: string): string => (typeof values[name] === "string" ? (values[name] as string).trim() : "");

async function change(interaction: BlockInteraction, actor: Actor, now: number): Promise<string | null> {
	const db = (env as unknown as FlightEnv).FLIGHT_DB;
	if (interaction.type === "block_action") {
		const paused = interaction.action_id === "pause";
		if (!paused && interaction.action_id !== "resume") return null;
		await setPaused(db, Number(interaction.value), paused, actor, now);
		return paused ? "Paused everywhere it runs." : "Running again.";
	}
	if (interaction.type !== "form_submit") return null;

	const { values } = interaction;
	switch (interaction.action_id) {
		case "add_site":
			await addSite(db, { key: text(values, "key"), name: text(values, "name"), domains: text(values, "domains"), timeZone: text(values, "time_zone") }, actor, now);
			return "Site added. Paste its script tag into the site.";
		case "add_placement":
			await addPlacement(
				db,
				{ site: Number(values.site), key: text(values, "key"), name: text(values, "name"), selector: text(values, "selector"), position: text(values, "position") },
				actor,
				now,
			);
			return "Placement added.";
		case "book":
			await book(
				db,
				{
					sponsored: text(values, "sponsored"),
					desc: text(values, "desc"),
					ctatext: text(values, "ctatext"),
					url: text(values, "url"),
					kind: text(values, "kind"),
					starts: text(values, "starts"),
					ends: text(values, "ends"),
					share: Number(values.share),
					placements: Array.isArray(values.placements) ? values.placements.map(Number) : [],
				},
				actor,
				now,
			);
			return "Booked.";
		default:
			return null;
	}
}

function bookings({ sites, placements, flights }: Overview, now: number): Block[] {
	const rows = flights.flatMap((flight) => {
		const placement = placements.find((one) => one.id === flight.placement_id);
		const site = sites.find((one) => one.id === placement?.site_id);
		if (!placement || !site) return [];
		const { state, problems } = standing(flight, site, now);
		const paused = flight.status === "paused";
		return [
			{
				booking: `${flight.order_id}. ${flight.sponsored}`,
				where: `${site.name}: ${placement.name}`,
				dates: flight.ends === "" ? `From ${flight.starts}` : `${flight.starts} to ${flight.ends}`,
				state,
				served: flight.served,
				seen: flight.seen,
				clicks: flight.clicks,
				problems: problems.join(" "),
				action: { type: "button", action_id: paused ? "resume" : "pause", label: paused ? "Resume" : "Pause", value: flight.order_id },
			},
		];
	});
	return [
		{ type: "header", text: "Bookings" },
		{
			type: "table",
			page_action_id: "bookings",
			empty_text: "Nothing is booked yet.",
			columns: [
				{ key: "booking", label: "Booking" },
				{ key: "where", label: "Where" },
				{ key: "dates", label: "Dates" },
				{ key: "state", label: "State", format: "badge" },
				{ key: "served", label: "Served", format: "number" },
				{ key: "seen", label: "Seen", format: "number" },
				{ key: "clicks", label: "Clicks", format: "number" },
				{ key: "problems", label: "Problems" },
				{ key: "action", label: "", format: "element" },
			],
			rows,
		},
		{ type: "context", text: "Pausing a booking stops it in every placement and on every site it runs on." },
	];
}

function bookingForm({ sites, placements }: Overview, today: string): Block {
	return {
		type: "form",
		block_id: "booking",
		fields: [
			{ type: "text_input", action_id: "sponsored", label: "Sponsor (25 characters)" },
			{ type: "text_input", action_id: "desc", label: "Message (140 characters)", multiline: true },
			{ type: "text_input", action_id: "ctatext", label: "Link text (25 characters)" },
			{ type: "text_input", action_id: "url", label: "Link", placeholder: "https://" },
			{
				type: "checkbox",
				action_id: "placements",
				label: "Placements",
				options: placements.map((one) => ({ label: `${sites.find((site) => site.id === one.site_id)?.name}: ${one.name}`, value: String(one.id) })),
			},
			{
				type: "select",
				action_id: "kind",
				label: "Kind",
				options: [
					{ label: "Paid", value: "paid" },
					{ label: "House: runs only where nothing paid does", value: "house" },
				],
				initial_value: "paid",
			},
			{ type: "date_input", action_id: "starts", label: "First day", initial_value: today },
			{ type: "date_input", action_id: "ends", label: "Last day (leave empty for no end)" },
			{ type: "number_input", action_id: "share", label: "Share, against others of its kind", min: 1, max: 100, initial_value: 1 },
		],
		submit: { label: "Book", action_id: "book" },
	};
}

function placementForm({ sites }: Overview): Block {
	return {
		type: "form",
		block_id: "placement",
		fields: [
			{ type: "select", action_id: "site", label: "Site", options: sites.map((site) => ({ label: site.name, value: String(site.id) })), initial_value: String(sites[0]?.id) },
			{ type: "text_input", action_id: "name", label: "Name", placeholder: "Category page header" },
			{ type: "text_input", action_id: "key", label: "Key (can’t be changed)", placeholder: "category-header" },
			{ type: "text_input", action_id: "selector", label: "Element, as a CSS selector (leave empty to mark the spot by hand)", placeholder: ".site-header" },
			{
				type: "select",
				action_id: "position",
				label: "Where, next to that element",
				options: [
					{ label: "After it", value: "afterend" },
					{ label: "Before it", value: "beforebegin" },
					{ label: "Inside it, first", value: "afterbegin" },
					{ label: "Inside it, last", value: "beforeend" },
				],
				initial_value: "afterend",
			},
		],
		submit: { label: "Add placement", action_id: "add_placement" },
	};
}

function siteForm(): Block {
	return {
		type: "form",
		block_id: "site",
		fields: [
			{ type: "text_input", action_id: "name", label: "Name", placeholder: "FreeWP" },
			{ type: "text_input", action_id: "key", label: "Key (can’t be changed)", placeholder: "freewp" },
			{ type: "text_input", action_id: "domains", label: "Domains, separated by commas", placeholder: "freewp.com, www.freewp.com" },
			{ type: "text_input", action_id: "time_zone", label: "Time zone", placeholder: "America/New_York", initial_value: "America/New_York" },
		],
		submit: { label: "Add site", action_id: "add_site" },
	};
}

/**
 * A form that opens on request. The admin keeps what was typed while the
 * block's ID stays the same, so a form that couldn't be saved stays filled in.
 * The number of records is in the ID, so saving one closes and empties it.
 */
function drawer(label: string, form: Block, records: number): Block {
	return { type: "accordion", label, block_id: `${form.block_id}-${records}`, default_open: records === 0, blocks: [form] };
}

function screen(view: Overview, server: string, now: number): Block[] {
	const blocks: Block[] = [];
	if (view.placements.length > 0) {
		blocks.push(...bookings(view, now), drawer("New booking", bookingForm(view, new Date(now * 1000).toISOString().slice(0, 10)), view.flights.length));
	}
	if (view.sites.length > 0) {
		blocks.push({ type: "header", text: "Sites" });
		for (const site of view.sites) {
			const places = view.placements.filter((one) => one.site_id === site.id);
			blocks.push(
				{ type: "section", text: `${site.name}: ${site.domains.join(", ")}` },
				{ type: "code", language: "jsonc", code: `<script async src="${server}/${site.key}/flight.js"></script>` },
				{
					type: "context",
					text:
						places.length === 0
							? "It has no placements yet."
							: places.map((one) => (one.selector ? `${one.name}: next to ${one.selector}` : `${one.name}: <div data-flight="${one.key}"></div>`)).join(" · "),
				},
			);
		}
		blocks.push(drawer("Add a placement", placementForm(view), view.placements.length));
	}
	blocks.push(drawer("Add a site", siteForm(), view.sites.length));
	if (view.refused.length > 0) {
		blocks.push({ type: "context", text: `Not counted: ${view.refused.map((one) => `${one.reason} ${one.refused}`).join(", ")}.` });
	}
	return blocks;
}

export function createPlugin() {
	return definePlugin({
		id: "flight",
		version: VERSION,
		admin: { pages: [{ path: "/bookings", label: "Bookings" }] },
		routes: {
			admin: {
				permission: "plugins:manage",
				handler: async (ctx): Promise<BlockResponse> => {
					const interaction = ctx.input as BlockInteraction;
					const now = Math.floor(Date.now() / 1000);
					let toast: BlockResponse["toast"];
					try {
						const done = await change(interaction, { name: ctx.user?.email ?? "unknown", via: "screen" }, now);
						if (done) toast = { type: "success", message: done };
					} catch (error) {
						if (!(error instanceof Problem)) throw error;
						toast = { type: "error", message: error.message };
					}
					const view = await overview((env as unknown as FlightEnv).FLIGHT_DB);
					return { blocks: screen(view, new URL(ctx.request.url).origin, now), toast };
				},
			},
		},
	});
}
