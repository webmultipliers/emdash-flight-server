/**
 * The calendar on the Availability screen (flight/calendar.ts says what is on it). Every
 * row says in words what is free. Its days are under that, to press: with the arrow keys
 * too, so that the Tab key goes from row to row and not through every day.
 */

import { Button, Collapsible, Input, LayerCard, Pagination, Select, Tabs } from "@cloudflare/kumo";
import { CaretLeftIcon, CaretRightIcon, XIcon } from "@phosphor-icons/react";
import type { ActionElement } from "@emdash-cms/blocks";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

import type { Bar, CalendarBlock, Cell, Lane, Move, Shown } from "../flight/calendar.ts";
import { asksOf } from "../flight/places.ts";
import type { Send } from "./Table.tsx";
import { dayPlace, runsOf, shift, shortDay, wordsOf } from "./table.ts";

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
	const days = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-day]")];
	const at = days.indexOf(document.activeElement as HTMLButtonElement);
	const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: days.length - 1 }[event.key];
	if (at < 0 || to === undefined || !days[to]) return;
	event.preventDefault();
	days[to].focus();
}

/** One row of days. The one that is chosen, or the first, is where the Tab key stops. */
function Days({ label, chosen, rows = 0, children }: { label: string; chosen: string; rows?: number; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const days = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button[data-day]") ?? [])];
		const stop = days.find((one) => one.dataset.day === chosen) ?? days[0];
		for (const one of days) one.tabIndex = one === stop ? 0 : -1;
	});
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset can't be a grid of days.
		<div
			ref={ref}
			role="group"
			aria-label={label}
			className="flight-days"
			data-rows={rows || undefined}
			style={{ "--rows": rows } as CSSProperties}
			onKeyDown={step}
		>
			{children}
		</div>
	);
}

/** A bar with its booking's days. The days kept for a renewal have none: nothing is booked, so nothing moves. */
type Movable = Bar & { move: Move };
const movable = (bar: Bar): bar is Movable => bar.move !== undefined;

/** A move that isn't saved yet: the flight, and its days as they would be. */
interface Moving {
	lane: string;
	bar: Movable;
	starts: string;
	ends: string;
}

/**
 * A booking's bar. Pressed, it asks where to move it, which also works with a keyboard and on a phone.
 * Dragged with a mouse, it moves by whole days: a finger scrolls the days instead.
 * One that can't move only says what it is, and opens its order.
 */
function Booking({ bar, days, onPress, onDrop }: { bar: Bar; days: number; onPress: () => void; onDrop: (by: number) => void }) {
	const drag = useRef<{ x: number; day: number } | null>(null);
	const dropped = useRef(false);
	const [at, setAt] = useState<{ by: number; day: number } | null>(null);
	const fixed = !bar.move;
	const { starts, ends } = bar.move ?? { starts: "", ends: "" };
	const down = (event: PointerEvent<HTMLButtonElement>) => {
		const grid = event.currentTarget.parentElement;
		if (fixed || event.pointerType === "touch" || event.button !== 0 || !grid) return;
		drag.current = { x: event.clientX, day: grid.getBoundingClientRect().width / days };
		event.currentTarget.setPointerCapture(event.pointerId);
	};
	const move = (event: PointerEvent<HTMLButtonElement>) => {
		if (!drag.current) return;
		const by = Math.round((event.clientX - drag.current.x) / drag.current.day);
		setAt(by === 0 ? null : { by, day: drag.current.day });
	};
	const up = () => {
		if (!drag.current) return;
		drag.current = null;
		if (at) {
			// The click that follows a drag isn't a press.
			dropped.current = true;
			onDrop(at.by);
		}
		setAt(null);
	};
	return (
		<button
			type="button"
			className="flight-booked"
			style={
				{
					gridColumn: `${bar.from} / ${bar.to + 1}`,
					gridRow: bar.line + 1,
					"--tone": bar.tone,
					...(at && { translate: `${at.by * at.day}px` }),
				} as CSSProperties
			}
			data-held={bar.held || bar.kept}
			data-fixed={fixed || undefined}
			data-paused={bar.paused}
			data-began={bar.began}
			data-goes={bar.goes}
			data-moving={at ? true : undefined}
			title={`${bar.says}. ${fixed ? "Press to open the order" : "Press or drag to move it"}`}
			aria-label={`${wordsOf(bar.open)}. ${bar.says}. ${fixed ? "Press to open the order" : "Press to move it"}`}
			onPointerDown={down}
			onPointerMove={move}
			onPointerUp={up}
			onPointerCancel={() => {
				drag.current = null;
				setAt(null);
			}}
			onClick={() => {
				if (dropped.current) dropped.current = false;
				else onPress();
			}}
		>
			<span>
				{at ? (
					<b>
						{shortDay(shift(starts, at.by))}
						{ends ? ` to ${shortDay(shift(ends, at.by))}` : " on"}
					</b>
				) : (
					<>
						{(bar.held || bar.kept || bar.paused) && <em>{bar.kept ? "Kept" : bar.held ? "Hold" : "Paused"}</em>}
						<b>{bar.name}</b> {bar.part}
						{bar.goes && bar.last && <small> to {bar.last}</small>}
					</>
				)}
			</span>
		</button>
	);
}

/** Where a booking goes: its days to type or to step through, and what to know before a promised one moves. */
function Mover({ moving, set, save, close, send }: { moving: Moving; set: (to: Moving) => void; save: () => void; close: () => void; send: Send }) {
	const { move, name, part } = moving.bar;
	const whose = `${name}, ${part.toLowerCase()}`;
	const same = moving.starts === move.starts && moving.ends === move.ends;
	const step = (by: number) => set({ ...moving, starts: shift(moving.starts, by), ends: moving.ends && shift(moving.ends, by) });
	return (
		<section className="flight-chosen flight-mover" aria-label={`Move ${whose}`}>
			<div className="flight-heading">
				<h4>Move {whose}</h4>
				<Button variant="ghost" size="sm" shape="square" icon={XIcon} aria-label="Don’t move it" onClick={close} />
			</div>
			<div className="flight-tools">
				<Input type="date" label="First day" value={moving.starts} onChange={({ target: { value } }) => value && set({ ...moving, starts: value })} />
				{move.ends && (
					<Input
						type="date"
						label="Last day"
						value={moving.ends}
						min={moving.starts}
						onChange={({ target: { value } }) => value && set({ ...moving, ends: value })}
					/>
				)}
				<Button icon={CaretLeftIcon} onClick={() => step(-1)}>
					A day earlier
				</Button>
				<Button icon={CaretRightIcon} onClick={() => step(1)}>
					A day later
				</Button>
			</div>
			{move.promised && <p className="flight-asks">{asksOf(move.promised, name)}</p>}
			<div className="flight-tools">
				<Button variant="primary" disabled={same} onClick={save}>
					{same ? "Choose other days" : `Move to ${shortDay(moving.starts)}${moving.ends ? ` to ${shortDay(moving.ends)}` : " on"}`}
				</Button>
				<Open to={moving.bar.open} send={send} />
			</div>
		</section>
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
	const { title, shown, before, after, sites, days, today, months, cells, lanes, total, size, chosen, seen } = block;
	const move = (change: Partial<Record<"by" | "from" | "day" | "lane", string> & Pick<Shown, "site" | "page">>) =>
		send({ type: "block_action", action_id: "go:availability", value: dayPlace(shown, change) });
	const close = () => move({ day: "" });
	// A move in the making is this screen's own, until it is saved: the server hears of it once.
	const [moving, setMoving] = useState<Moving | null>(null);
	const saveMove = ({ bar, starts, ends }: Moving, sure: boolean) => {
		setMoving(null);
		send({
			type: "block_action",
			action_id: "move",
			value: { id: bar.move.flight, starts, ends, seen, sure, given: dayPlace(shown, {}).given },
		});
	};
	/** A draft is moved where it is dropped. A booking that was promised asks first. */
	const drop = (lane: string, bar: Movable, by: number) => {
		const to = { lane, bar, starts: shift(bar.move.starts, by), ends: bar.move.ends && shift(bar.move.ends, by) };
		if (bar.move.promised) setMoving(to);
		else saveMove(to, false);
	};
	/** Where each cell starts among the days, from 1 on. */
	const starts: number[] = [];
	cells.forEach((_, index) => {
		starts.push(index === 0 ? 1 : starts[index - 1] + cells[index - 1].days);
	});
	const column = (index: number, last = index): CSSProperties => ({ gridColumn: `${starts[index]} / ${starts[last] + cells[last].days}` });
	/** The first day of the cell that is chosen. */
	const at = shown.day ? (cells.find((one) => one.starts <= shown.day && shown.day <= one.ends)?.starts ?? "") : "";
	const press = (cell: Cell, lane: string) => (at === cell.starts && shown.lane === lane ? close() : move({ day: cell.starts, lane }));
	/** What is behind every row: weekends, where a week starts, and today. */
	const behind = cells.flatMap((cell, index) => [
		cell.weekend && <span key={`rest-${cell.starts}`} className="flight-rest" style={column(index)} />,
		cell.first && <span key={`first-${cell.starts}`} className="flight-first" style={column(index)} />,
	]);
	for (const one of months.slice(1)) behind.push(<span key={`month-${one.from}`} className="flight-first" style={{ gridColumn: one.from }} />);
	if (today) behind.push(<span key="now" className="flight-now" style={{ gridColumn: today }} />);

	// Where the days don't fit, they start at today: what is over says nothing.
	const span = useRef<HTMLElement>(null);
	useEffect(() => {
		const box = span.current;
		const now = box?.querySelector<HTMLElement>(".flight-date[data-today]");
		if (box) box.scrollLeft = now && box.scrollWidth > box.clientWidth ? now.offsetLeft - 16 : 0;
	}, [shown.starts, shown.by]);

	const row = (lane: Lane) => {
		const runs = runsOf(lane.cells, lane.joined === true);
		return (
			<div key={lane.key} className="flight-lane">
				<div className="flight-aside">
					<h4>{lane.open ? <Open to={lane.open} send={send} /> : lane.name}</h4>
					{lane.head.says && (
						<span className="flight-head" data-is={lane.head.is}>
							{lane.head.says}
						</span>
					)}
					<p>
						{lane.free || "These days are over"}
						{lane.note && <span>. {lane.note}.</span>}
					</p>
				</div>
				<Days label={`Days of ${lane.name}`} chosen={shown.lane === lane.key ? at : ""} rows={Math.max(0, ...lane.bars.map((bar) => bar.line))}>
					{behind}
					{runs.map((run) => {
						const days = starts[run.to] + cells[run.to].days - starts[run.from];
						const wide = days * (shown.by === "month" ? 1.4 : 0.45);
						const says = !run.mark
							? ""
							: wide >= 4.5
								? `${run.mark.long}${run.mark.held > 0 && days > 6 ? ` · ${run.mark.held}% on hold` : ""}`
								: wide >= 2.5 || run.short.length < 3
									? run.short
									: "";
						return (
							<span
								key={`run-${run.from}`}
								className="flight-run"
								data-is={run.is}
								data-small={wide < 4.5 || undefined}
								style={{ ...column(run.from, run.to), "--free": run.mark?.free ?? 0 } as CSSProperties}
							>
								{run.mark && run.mark.held > 0 && <i />}
								{says && <b>{says}</b>}
							</span>
						);
					})}
					{cells.map((cell, index) => {
						const mark = lane.cells[index];
						if (!mark) return null;
						return (
							<button
								key={cell.starts}
								type="button"
								className="flight-day"
								style={column(index)}
								tabIndex={-1}
								data-day={cell.starts}
								aria-pressed={at === cell.starts && shown.lane === lane.key}
								aria-label={`${cell.name}: ${mark.says}`}
								title={`${cell.name}: ${mark.says}`}
								onClick={() => press(cell, lane.key)}
							/>
						);
					})}
					{lane.bars.map((bar) => (
						<Booking
							key={`${bar.line}-${bar.from}`}
							bar={bar}
							days={days}
							onPress={() => {
								if (movable(bar))
									setMoving(moving?.bar.move.flight === bar.move.flight ? null : { lane: lane.key, bar, starts: bar.move.starts, ends: bar.move.ends });
								else {
									const { action_id, value } = bar.open as { action_id: string; value: unknown };
									send({ type: "block_action", action_id, value });
								}
							}}
							onDrop={(by) => movable(bar) && drop(lane.key, bar, by)}
						/>
					))}
					{lane.bars.map(
						(bar) =>
							bar.until > 0 && (
								<span
									key={`until-${bar.line}-${bar.from}`}
									className="flight-until"
									style={{ gridColumn: bar.until, gridRow: bar.line + 1 }}
									title="The hold runs out on this day"
								/>
							),
					)}
				</Days>
				{lane.more > 0 && <p className="flight-aside flight-more">And {lane.more} more. Press a day to see all of its bookings.</p>}
				{moving?.lane === lane.key && <Mover moving={moving} set={setMoving} save={() => saveMove(moving, true)} close={() => setMoving(null)} send={send} />}
				{chosen && shown.lane === lane.key && <Chosen chosen={chosen} close={close} send={send} />}
			</div>
		);
	};

	return (
		<div className="flight-calendar" data-by={shown.by}>
			<div className="flight-tools">
				<Button shape="square" icon={CaretLeftIcon} aria-label="Earlier" disabled={!before} onClick={() => move({ from: before, day: "" })} />
				<Button shape="square" icon={CaretRightIcon} aria-label="Later" disabled={!after} onClick={() => move({ from: after, day: "" })} />
				{before && <Button onClick={() => move({ from: "", day: "" })}>Today</Button>}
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
					<section ref={span} className="flight-span" aria-label={title} style={{ "--days": days } as CSSProperties}>
						<div className="flight-dates">
							{months.length > 0 && (
								<div className="flight-days flight-months" aria-hidden="true">
									{months.map((one) => (
										<span key={one.name} style={{ gridColumn: `${one.from} / ${one.to + 1}` }}>
											{one.name}
										</span>
									))}
								</div>
							)}
							<Days label="All placements, by day" chosen={shown.lane === "" ? at : ""}>
								{cells.map((cell, index) => (
									<button
										key={cell.starts}
										type="button"
										className="flight-date"
										style={column(index)}
										tabIndex={-1}
										data-day={cell.starts}
										data-weekend={cell.weekend}
										data-today={cell.today}
										data-first={cell.first}
										aria-pressed={at === cell.starts && shown.lane === ""}
										aria-label={`${cell.name}: everything that is booked`}
										title={cell.name}
										onClick={() => press(cell, "")}
									>
										{cell.letter && <small aria-hidden="true">{cell.letter}</small>}
										<span>{cell.label}</span>
									</button>
								))}
								{today > 0 && (
									<span className="flight-now" style={{ gridColumn: today }}>
										<i>Today</i>
									</span>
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
					<span data-is="free">All free</span>
					<span data-is="part">Partly free</span>
					<span data-is="out">Sold out</span>
					<span data-is="held">On hold</span>
				</p>
			)}
			{lanes.length > 0 && (
				<Collapsible.Root>
					<Collapsible.DefaultTrigger>How to use this calendar</Collapsible.DefaultTrigger>
					<Collapsible.DefaultPanel>
						<p className="flight-hint">
							Press a day to see what is booked. Drag a booking to move it, or press it. A sponsor has the same color in every row. What is free is counted
							{shown.by === "quarter" && " on the fullest day of each week, and"} on the page where the most is sold, so other pages can have more. House ads
							aren’t here: they fill what is free.
						</p>
					</Collapsible.DefaultPanel>
				</Collapsible.Root>
			)}
			{total > size && <Pagination page={shown.page} setPage={(page: number) => move({ page, day: "" })} perPage={size} totalCount={total} />}
		</div>
	);
}
