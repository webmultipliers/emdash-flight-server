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
import { type At, leadsAway, placeAt, searchOf } from "./address.ts";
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
	/** What stands behind the page's address for the screen that shows. */
	const shown = useRef("");
	/** The Overview on EmDash's own dashboard has no address of its own. */
	const isHere = useCallback(() => location.pathname.endsWith(`/flight${page}`), [page]);
	const isChanged = useCallback(() => new URLSearchParams(shown.current).has("id") && !!top.current?.querySelector("[data-changed]"), []);
	/** Whether someone who changed a record's form may be taken away from it. */
	const mayLeave = useCallback(() => !isChanged() || window.confirm("Leave without saving? What you changed on this screen is lost."), [isChanged]);
	/** Keep the screen in the address: a new entry for one that was opened, and the same one for what a save led to. */
	const note = useCallback(
		(at: At, given: Place["given"], opened: boolean) => {
			const search = searchOf(at, page);
			if (!isHere() || search === shown.current) return;
			shown.current = search;
			history[opened ? "pushState" : "replaceState"]({ ...history.state, flight: at.id === "new" ? given : undefined }, "", location.pathname + search);
		},
		[page, isHere],
	);

	const quiet = useCallback(() => {
		if (latest.current.toast) latest.current.toasts.close(latest.current.toast);
		latest.current.toast = "";
	}, []);

	const send = useCallback(
		async (interaction: BlockInteraction, returning = false) => {
			const what = JSON.stringify(interaction);
			if (interaction.type === "form_submit" && under.current.has(what)) return;
			const place = placeIn(interaction);
			if (place?.view && !returning && searchOf(place as At, page) !== shown.current && !mayLeave()) return;
			under.current.add(what);
			const mine = ++asked.current;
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
				const answer = await parseApiResponse<BlockResponse & { at?: At }>(response, "The server didn’t answer. Try again in a moment.");
				tell(answer);
				if (mine !== asked.current) return;
				setBlocks(answer.blocks);
				if (answer.at) note(answer.at, place?.given, place !== undefined && !returning);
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
		[page, quiet, note, mayLeave],
	);

	useEffect(() => {
		/** Show what the address says. The guide links to one record as ?id=12 (flight/handbook.ts). */
		const show = () => {
			const at = placeAt(location.search, page);
			shown.current = searchOf(at, page);
			send({ type: "block_action", action_id: `go:${at.view}`, value: { ...at, given: history.state?.flight } }, true);
		};
		/** Back, Forward, or this page's own name in the menu. */
		const onMove = () => {
			if (!isHere() || searchOf(placeAt(location.search, page), page) === shown.current) return;
			if (mayLeave()) show();
			else history.pushState(history.state, "", location.pathname + shown.current);
		};
		if (isHere() && searchOf(placeAt(location.search, page), page) !== "") show();
		else send({ type: "page_load", page });
		// Only the newer of the two tells when the menu is pressed. A browser without it still goes back and forward.
		const moves = (window as { navigation?: EventTarget }).navigation;
		moves?.addEventListener("currententrychange", onMove);
		window.addEventListener("popstate", onMove);
		return () => {
			moves?.removeEventListener("currententrychange", onMove);
			window.removeEventListener("popstate", onMove);
			asked.current++;
			quiet();
		};
	}, [send, page, quiet, isHere, mayLeave]);

	useEffect(() => {
		/** Whether they said yes a moment ago, so that a link that loads a whole page doesn't ask twice. */
		let asked = false;
		/** Another page of the menu. EmDash's own links leave a press alone that was stopped before it got to them. */
		const onPress = (event: MouseEvent) => {
			const link = event.target instanceof Element && event.target.closest("a");
			if (!link || !leadsAway(link, event, location)) return;
			if (mayLeave()) {
				asked = true;
				setTimeout(() => (asked = false), 1000);
			} else event.preventDefault();
		};
		/** Closing the tab, Reload, or a page outside the admin. The browser asks in its own words. */
		const onUnload = (event: BeforeUnloadEvent) => {
			if (!asked && isChanged()) event.preventDefault();
		};
		document.addEventListener("click", onPress, true);
		window.addEventListener("beforeunload", onUnload);
		return () => {
			document.removeEventListener("click", onPress, true);
			window.removeEventListener("beforeunload", onUnload);
		};
	}, [isChanged, mayLeave]);

	const press = useCallback((interaction: BlockInteraction) => send(interaction), [send]);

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
				<Blocks key={titleOf(blocks)} blocks={blocks} send={press} beside={page.startsWith("widget:") ? undefined : <Find blocks={blocks} send={press} />} />
			)}
		</div>
	);
}

/** Each page, by its address in the menu. */
export const pages = Object.fromEntries(PAGES.map(({ view }) => [`/${view}`, () => <Screen page={`/${view}`} />]));
/** The Overview on EmDash's own dashboard. */
export const widgets = { overview: () => <Screen page="widget:overview" /> };
