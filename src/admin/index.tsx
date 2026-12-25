/**
 * Flight's pages in the admin. plugin.ts says what is on each, as blocks, and this shows
 * them and sends back what is pressed: the way EmDash's own page for a plugin does, which
 * can't draw a table with columns to choose from, or with a name that stays in place.
 */

import { Banner, Loader, useKumoToastManager } from "@cloudflare/kumo";
import type { Block, BlockInteraction, BlockResponse } from "@emdash-cms/blocks";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import { useCallback, useEffect, useRef, useState } from "react";

import { PAGES } from "../flight/places.ts";
import { heard } from "./answers.ts";
import { Blocks } from "./Blocks.tsx";
import { Find } from "./Find.tsx";
import "./admin.css";

interface Place {
	view?: string;
	id?: number | "new";
	given?: Record<string, string>;
}
const placeIn = (interaction: BlockInteraction): Place | undefined =>
	interaction.type === "block_action" && interaction.action_id.startsWith("go:") ? (interaction.value as Place) : undefined;

/** What tells one screen from another: a list keeps its place while it is searched, and nothing stays from another screen. */
const titleOf = (blocks: Block[]): string =>
	// A record with tabs is the same one under another name, so its tab stays open.
	blocks.find((one) => one.type === "tab" && one.block_id?.startsWith("tabs-"))?.block_id ??
	blocks.map((one) => (one.type === "header" ? one.text : "")).find(Boolean) ??
	"";

function Screen({ page }: { page: string }) {
	const [blocks, setBlocks] = useState<Block[] | null>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const toasts = useKumoToastManager();
	const latest = useRef({ toasts, toast: "" });
	latest.current.toasts = toasts;
	const top = useRef<HTMLDivElement>(null);
	/** Which answer the screen waits for: of an older one that comes late, only what became of a save is said. */
	const asked = useRef(0);
	/** What was sent and isn't answered yet. The same thing again is a button that was pressed twice. */
	const under = useRef(new Set<string>());
	/** How each list was left, so that going back to it from a record finds it that way. */
	const lists = useRef(new Map<string, Record<string, string>>());

	const quiet = useCallback(() => {
		if (latest.current.toast) latest.current.toasts.close(latest.current.toast);
		latest.current.toast = "";
	}, []);

	const send = useCallback(
		async (interaction: BlockInteraction) => {
			const what = JSON.stringify(interaction);
			if (interaction.type === "form_submit" && under.current.has(what)) return;
			under.current.add(what);
			const mine = ++asked.current;
			const place = placeIn(interaction);
			let body: object = interaction.type === "page_load" ? interaction : { ...interaction, page };
			if (place?.view && place.id === undefined) {
				if (place.given) lists.current.set(place.view, place.given);
				else body = { ...body, value: { ...place, given: lists.current.get(place.view) } };
			}
			const tell = (answer: BlockResponse | Error) => {
				const toast = heard(interaction, answer, mine !== asked.current);
				if (!toast) return;
				const { message: title, type: variant } = toast;
				// What went well goes once there was time to read it: on a phone it lies over the buttons of a question. What didn't stays.
				latest.current.toast = latest.current.toasts.add({ title, variant, timeout: variant === "error" ? 0 : Math.max(5000, title.length * 80) });
			};
			quiet();
			setPending(true);
			try {
				const response = await apiFetch("/_emdash/api/plugins/flight/admin", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				});
				const answer = await parseApiResponse<BlockResponse>(response, "The server didn’t answer. Try again in a moment.");
				tell(answer);
				if (mine !== asked.current) return;
				setBlocks(answer.blocks);
				setError("");
				// Another screen starts at its top. A list that is only sorted or searched stays where it is.
				if (place && !place.given) top.current?.scrollIntoView({ block: "start" });
			} catch (problem) {
				const wrong = problem instanceof Error ? problem : new Error(String(problem));
				tell(wrong);
				if (mine === asked.current) setError(wrong.message);
			} finally {
				under.current.delete(what);
				if (mine === asked.current) setPending(false);
			}
		},
		[page, quiet],
	);

	useEffect(() => {
		// The guide links to one record as ?id=12 (flight/handbook.ts). It is taken once, so that the menu leads to the list again.
		const id = Number(new URLSearchParams(location.search).get("id"));
		const view = page.slice(1);
		if (Number.isInteger(id) && id > 0 && location.pathname.endsWith(`/flight${page}`)) {
			history.replaceState(history.state, "", location.pathname);
			send({ type: "block_action", action_id: `go:${view}`, value: { view, id } });
		} else send({ type: "page_load", page });
		return () => {
			asked.current++;
			quiet();
		};
	}, [send, page, quiet]);

	if (blocks === null && !error)
		return (
			<div className="flight-loading">
				<Loader aria-label="Loading" />
			</div>
		);
	return (
		<div ref={top} className="flight-page" aria-busy={pending || undefined}>
			{error && <Banner variant="error" title="That didn’t work" description={error} />}
			{blocks && (
				<Blocks key={titleOf(blocks)} blocks={blocks} send={send} beside={page.startsWith("widget:") ? undefined : <Find blocks={blocks} send={send} />} />
			)}
		</div>
	);
}

/** Each page, by its address in the menu. */
export const pages = Object.fromEntries(PAGES.map(({ view }) => [`/${view}`, () => <Screen page={`/${view}`} />]));
/** The Overview on EmDash's own dashboard. */
export const widgets = { overview: () => <Screen page="widget:overview" /> };
