/**
 * The calendar on the Availability screen (flight/calendar.ts says what is on it). Every
 * row says in words what is free. Its days are under that, to press: with the arrow keys
 * too, so that the Tab key goes from row to row and not through every day.
 */

import { Button, LayerCard, Pagination, Select, Tabs } from "@cloudflare/kumo";
import { CaretLeftIcon, CaretRightIcon, XIcon } from "@phosphor-icons/react";
import type { ActionElement } from "@emdash-cms/blocks";
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

import type { CalendarBlock, Cell, Lane, Shown } from "../flight/calendar.ts";
import type { Send } from "./Table.tsx";
import { dayPlace, wordsOf } from "./table.ts";

/** A record's name, which opens it. */
function Open({ to, send, className = "flight-open" }: { to: ActionElement; send: Send; className?: string }) {
	const { action_id, value } = to as { action_id: string; value: unknown };
	return (
		<button type="button" className={className} onClick={() => send({ type: "block_action", action_id, value })}>
			{wordsOf(to)}
		</button>
	);
}

/** To the day beside it, or to the first or last one. */
function step(event: KeyboardEvent<HTMLElement>) {
	const days = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
	const at = days.indexOf(document.activeElement as HTMLButtonElement);
	const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: days.length - 1 }[event.key];
	if (to === undefined || !days[to]) return;
	event.preventDefault();
	days[to].focus();
}

/** One row of days. The one that is chosen, or the first, is where the Tab key stops. */
function Days({ label, cells, chosen, children }: { label: string; cells: Cell[]; chosen: string; children: (cell: Cell, at: number) => ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const days = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
		const stop = days.find((one) => one.dataset.day === chosen) ?? days[0];
		for (const one of days) one.tabIndex = one === stop ? 0 : -1;
	});
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset can't be a grid of days.
		<div ref={ref} role="group" aria-label={label} className="flight-days" onKeyDown={step}>
			{cells.map((cell, at) => children(cell, at))}
		</div>
	);
}

function Chosen({ chosen, close, send }: { chosen: NonNullable<CalendarBlock["chosen"]>; close: () => void; send: Send }) {
	return (
		<section className="flight-chosen" aria-label={chosen.title}>
			<div className="flight-heading">
				<h4>{chosen.title}</h4>
				<Button variant="ghost" size="sm" shape="square" icon={XIcon} aria-label="Close this day" onClick={close} />
			</div>
			{chosen.rows.length === 0 ? (
				<p>Nothing is booked.</p>
			) : (
				<ul>
					{chosen.rows.map((one, at) => (
						<li key={at}>
							<Open to={one.open} send={send} />
							<span>{one.says}</span>
						</li>
					))}
				</ul>
			)}
			{chosen.more > 0 && <p>And {chosen.more} more.</p>}
		</section>
	);
}

export function Calendar({ block, send }: { block: CalendarBlock; send: Send }) {
	const { title, shown, before, after, sites, days, cells, lanes, total, size, chosen } = block;
	const move = (change: Partial<Record<"by" | "from" | "day" | "lane", string> & Pick<Shown, "site" | "page">>) =>
		send({ type: "block_action", action_id: "go:availability", value: dayPlace(shown, change) });
	const close = () => move({ day: "" });
	const column = (cell: Cell): CSSProperties => ({ gridColumn: `span ${cell.days}` });
	/** The first day of the cell that is chosen. */
	const at = shown.day ? (cells.find((one) => one.starts <= shown.day && shown.day <= one.ends)?.starts ?? "") : "";
	const press = (cell: Cell, lane: string) => (at === cell.starts && shown.lane === lane ? close() : move({ day: cell.starts, lane }));

	const row = (lane: Lane) => (
		<div key={lane.key} className="flight-lane">
			<div className="flight-aside">
				<h4>{lane.open ? <Open to={lane.open} send={send} /> : lane.name}</h4>
				<p>
					{lane.free || "These days are over"}
					{lane.note && <span>. {lane.note}.</span>}
				</p>
			</div>
			<Days label={`Days of ${lane.name}`} cells={cells} chosen={shown.lane === lane.key ? at : ""}>
				{(cell, index) => {
					const mark = lane.cells[index];
					if (!mark) return <span key={cell.starts} className="flight-day" data-none style={column(cell)} />;
					return (
						<button
							key={cell.starts}
							type="button"
							className="flight-day"
							style={column(cell)}
							tabIndex={-1}
							data-day={cell.starts}
							data-weekend={cell.weekend}
							aria-pressed={at === cell.starts && shown.lane === lane.key}
							aria-label={`${cell.name}: ${mark.says}`}
							title={`${cell.name}: ${mark.says}`}
							onClick={() => press(cell, lane.key)}
						>
							<span className="flight-sold" style={{ height: `${mark.sold}%` }} />
							<span className="flight-held" style={{ height: `${mark.held}%`, bottom: `${mark.sold}%` }} />
							<span className="flight-mark">{mark.mark}</span>
						</button>
					);
				}}
			</Days>
			{lane.bars.length > 0 && (
				<div className="flight-days flight-bars">
					{lane.bars.map((bar) => (
						<button
							key={`${bar.line}-${bar.from}`}
							type="button"
							className="flight-booked"
							style={{ gridColumn: `${bar.from} / ${bar.to + 1}`, gridRow: bar.line }}
							data-held={bar.held}
							data-paused={bar.paused}
							title={bar.says}
							aria-label={`${wordsOf(bar.open)}. ${bar.says}`}
							onClick={() => {
								const { action_id, value } = bar.open as { action_id: string; value: unknown };
								send({ type: "block_action", action_id, value });
							}}
						>
							<span>{bar.says}</span>
						</button>
					))}
				</div>
			)}
			{lane.more > 0 && <p className="flight-aside">And {lane.more} more. Press a day to see all of its bookings.</p>}
			{chosen && shown.lane === lane.key && <Chosen chosen={chosen} close={close} send={send} />}
		</div>
	);

	return (
		<div className="flight-calendar" data-by={shown.by}>
			<div className="flight-tools">
				<Button shape="square" icon={CaretLeftIcon} aria-label="Earlier" disabled={!before} onClick={() => move({ from: before, day: "" })} />
				<Button shape="square" icon={CaretRightIcon} aria-label="Later" disabled={!after} onClick={() => move({ from: after, day: "" })} />
				<h3 aria-live="polite">{title}</h3>
				{sites.length > 0 && (
					<Select
						aria-label="Site"
						value={String(shown.site)}
						onValueChange={(site) => move({ site: Number(site), page: 1, day: "" })}
						items={{ 0: "Every site", ...Object.fromEntries(sites.map((one) => [one.id, one.name])) }}
					/>
				)}
				<Tabs
					variant="segmented"
					value={shown.by}
					onValueChange={(by: string) => move({ by, day: "" })}
					tabs={[
						{ value: "month", label: "Month" },
						{ value: "quarter", label: "Quarter" },
					]}
				/>
			</div>
			{lanes.length === 0 ? (
				<p className="flight-none">No placement is on.</p>
			) : (
				<LayerCard className="flight-table">
					<section className="flight-span" aria-label={title} style={{ "--days": days } as CSSProperties}>
						<div className="flight-dates">
							<Days label="All placements, by day" cells={cells} chosen={shown.lane === "" ? at : ""}>
								{(cell) => (
									<button
										key={cell.starts}
										type="button"
										className="flight-date"
										style={column(cell)}
										tabIndex={-1}
										data-day={cell.starts}
										data-weekend={cell.weekend}
										data-today={cell.today}
										aria-pressed={at === cell.starts && shown.lane === ""}
										aria-label={`${cell.name}: everything that is booked`}
										title={cell.name}
										onClick={() => press(cell, "")}
									>
										{cell.label}
									</button>
								)}
							</Days>
						</div>
						{chosen && shown.lane === "" && <Chosen chosen={chosen} close={close} send={send} />}
						{lanes.map(row)}
					</section>
				</LayerCard>
			)}
			{lanes.length > 0 && (
				<p className="flight-key">
					<span data-is="sold">Sold</span>
					<span data-is="held">On hold</span>
					<span data-is="free">Free</span>
					Press a day to see what is booked. Numbers in a placement are the part that is free
					{shown.by === "quarter" && ", on the fullest day of each week"}, and on the page where the most is sold, so other pages can have more. House ads
					aren’t here: they fill what is free.
				</p>
			)}
			{total > size && <Pagination page={shown.page} setPage={(page: number) => move({ page, day: "" })} perPage={size} totalCount={total} />}
		</div>
	);
}
