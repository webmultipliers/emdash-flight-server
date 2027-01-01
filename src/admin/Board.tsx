/**
 * The deals as a board (flight/screens/board.ts says what is on it). A card is dragged
 * with a mouse, or with a finger that holds it for a moment first, because one that
 * doesn't scrolls. Its Move menu does the same with a tap or a keyboard.
 *
 * Dragging is dnd-kit's, which EmDash's own screens drag with, so the admin loads it once.
 */

import { Button, Dialog, DropdownMenu } from "@cloudflare/kumo";
import {
	type Announcements,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	MeasuringStrategy,
	MouseSensor,
	pointerWithin,
	TouchSensor,
	TraversalOrder,
	useDraggable,
	useDroppable,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { ArrowRightIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import type { ActionElement } from "@emdash-cms/blocks";
import { type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from "react";

import { type BoardBlock, type Card, type Column, moved, type Way } from "../flight/board.ts";
import type { Send } from "./Table.tsx";
import { wordsOf } from "./table.ts";

/** Where a card can be dropped that leaves the board. */
const OUT = "Lost";
/** How fast the stages go by under a card that is held at their edge: about one of a phone's in a second. */
const SPEED = 3;
/** Which stages someone closed or opened, kept in their browser. */
const SHUT = "flight-board-shut";

const readShut = (): Record<string, boolean> => {
	try {
		const kept: unknown = JSON.parse(localStorage.getItem(SHUT) ?? "{}");
		return kept && typeof kept === "object" ? (kept as Record<string, boolean>) : {};
	} catch {
		return {};
	}
};

/** Its number says nothing here, and takes the room of the name. */
const nameOf = (card: Card) => wordsOf(card.open).replace(/^#\d+ /, "");
const wayTo = (card: Card | undefined, stage: string) => card?.ways.find((one) => one.to === stage);

/** What a card says. */
function Facts({ card }: { card: Card }) {
	const facts = [card.worth, card.dates].filter(Boolean).join(" · ");
	return (
		<>
			{card.about && <p>{card.about}</p>}
			{facts && <p className="flight-facts">{facts}</p>}
			{card.waits && (
				<p className="flight-waits" data-due={card.due || undefined}>
					{card.waits}
				</p>
			)}
		</>
	);
}

/** Its button is for pressing: a hold on it is no drag. */
const still = {
	onMouseDown: (event: SyntheticEvent) => event.stopPropagation(),
	onTouchStart: (event: SyntheticEvent) => event.stopPropagation(),
};

function Tile({ card, landed, go, send }: { card: Card; landed: boolean; go: (card: Card, way: Way) => void; send: Send }) {
	const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.key, disabled: card.ways.length === 0 });
	const { action_id, value } = card.open as ActionElement & { action_id: string; value: unknown };
	const name = nameOf(card);
	return (
		<li
			ref={setNodeRef}
			className="flight-card"
			data-key={card.key}
			data-moves={card.ways.length > 0 || undefined}
			data-held={isDragging || undefined}
			data-landed={landed || undefined}
			{...listeners}
		>
			<button type="button" className="flight-name" onClick={() => send({ type: "block_action", action_id, value })}>
				{name}
			</button>
			<Facts card={card} />
			{card.ways.length > 0 && (
				<div {...still}>
					<DropdownMenu>
						<DropdownMenu.Trigger
							render={
								<Button size="sm" icon={ArrowRightIcon} aria-label={`Move ${name}`}>
									Move
								</Button>
							}
						/>
						<DropdownMenu.Content>
							{card.ways.map((one) => (
								<DropdownMenu.Item key={one.button.label} variant={one.to === OUT ? "danger" : "default"} onClick={() => go(card, one)}>
									{one.button.label}
								</DropdownMenu.Item>
							))}
						</DropdownMenu.Content>
					</DropdownMenu>
				</div>
			)}
		</li>
	);
}

/** What takes a card that is dropped on it, where that card can go there. */
function useTakes(stage: string, held: Card | undefined) {
	const can = wayTo(held, stage) !== undefined;
	const { setNodeRef, isOver } = useDroppable({ id: stage, disabled: !can });
	return { ref: setNodeRef, "data-takes": held ? (can ? "yes" : "no") : undefined, "data-over": (isOver && can) || undefined };
}

function Stage({ column, held, shut, toggle, children }: { column: Column; held?: Card; shut: boolean; toggle: () => void; children: ReactNode }) {
	const { stage, many, worth, cards } = column;
	return (
		<section className="flight-stage" aria-label={`${stage}: ${many}`} data-shut={shut || undefined} {...useTakes(stage, held)}>
			<header>
				<h3>
					{stage} <span className="flight-many">{many}</span>
				</h3>
				{worth && <p>{worth}</p>}
				<Button
					size="sm"
					variant="ghost"
					shape="square"
					icon={shut ? CaretRightIcon : CaretLeftIcon}
					aria-label={`${shut ? "Open" : "Close"} ${stage}`}
					aria-expanded={!shut}
					onClick={toggle}
				/>
			</header>
			{children}
			{many > cards.length && <p className="flight-hint">And {many - cards.length} more, under Open.</p>}
		</section>
	);
}

function Out({ held }: { held: Card }) {
	return (
		<div className="flight-out" {...useTakes(OUT, held)}>
			{OUT}
		</div>
	);
}

export function Board({ block, send }: { block: BoardBlock; send: Send }) {
	const [holding, hold] = useState("");
	const [asking, setAsking] = useState<Way | null>(null);
	const [shut, setShut] = useState(readShut);
	// A card is where it was moved to at once. The server's answer, or that it has none, says where it really is.
	const [move, setMove] = useState<{ on: BoardBlock; key: string; to: string } | null>(null);
	const [landed, setLanded] = useState("");
	const stages = useRef<HTMLDivElement>(null);
	const { columns } = move?.on === block ? moved(block, move.key, move.to) : block;
	const all = columns.flatMap((one) => one.cards);
	const held = all.find((one) => one.key === holding);

	const act = ({ button: { action_id, value } }: Way) => send({ type: "block_action", action_id, value });
	const go = async (card: Card, way: Way) => {
		if (way.button.confirm) return setAsking(way);
		// One that opens another screen moves nothing here.
		if (way.stays) {
			setMove({ on: block, key: card.key, to: way.to });
			setLanded(card.key);
		}
		await act(way);
		setMove(null);
	};

	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
		useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
	);
	const drop = ({ over }: DragEndEvent) => {
		hold("");
		const way = over && wayTo(held, String(over.id));
		if (held && way) void go(held, way);
	};
	const named = (id: string | number) => {
		const card = all.find((one) => one.key === id);
		return card ? nameOf(card) : "";
	};
	const announcements: Announcements = {
		onDragStart: ({ active }) => `Picked up ${named(active.id)}.`,
		onDragOver: ({ active, over }) => (over ? `${named(active.id)} is over ${over.id}.` : undefined),
		onDragEnd: ({ active, over }) => (over ? `${named(active.id)} was dropped on ${over.id}.` : `${named(active.id)} stays where it was.`),
		onDragCancel: ({ active }) => `${named(active.id)} stays where it was.`,
	};

	const show = (at: number) => {
		const box = stages.current;
		const its = box?.children[at] as HTMLElement | undefined;
		if (box && its) box.scrollTo({ left: its.offsetLeft - box.offsetLeft, behavior: "smooth" });
	};
	// Where one stage shows at a time, the first one is one with something in it.
	useEffect(() => {
		const box = stages.current;
		const at = columns.findIndex((one) => one.many > 0);
		const its = box?.children[at] as HTMLElement | undefined;
		if (box && its && at > 0 && box.clientWidth < 600) box.scrollLeft = its.offsetLeft - box.offsetLeft;
		// Only once: a card that moves doesn’t take the board along.
	}, []);
	// A card that moved is drawn anew in its column, so whoever pressed its button would lose their place. The board itself stays where it is.
	useEffect(() => {
		if (!landed) return;
		const at = document.activeElement;
		if (!at || at === document.body) stages.current?.querySelector<HTMLElement>(`[data-key="${landed}"] [aria-haspopup]`)?.focus({ preventScroll: true });
		const over = setTimeout(setLanded, 1500, "");
		return () => clearTimeout(over);
	}, [landed]);

	const ask = asking?.button.confirm;
	return (
		<DndContext
			sensors={sensors}
			collisionDetection={pointerWithin}
			// The place for lost ones comes only once a card is held.
			measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
			// At an edge the stages scroll first, and the page only where they can't.
			autoScroll={{ order: TraversalOrder.ReversedTreeOrder, acceleration: SPEED }}
			accessibility={{ announcements }}
			onDragStart={({ active }) => hold(String(active.id))}
			onDragEnd={drop}
			onDragCancel={() => hold("")}
		>
			<div className="flight-board">
				<nav className="flight-jumps" aria-label="Stages">
					{columns.map(({ stage, many }, at) => (
						<Button key={stage} size="sm" variant={many > 0 ? "secondary" : "ghost"} onClick={() => show(at)}>
							{stage} {many}
						</Button>
					))}
				</nav>
				<div ref={stages} className="flight-stages" data-holding={held !== undefined || undefined}>
					{columns.map((column) => {
						const { stage, many, cards } = column;
						// An empty one leaves its room to the others, until someone says otherwise.
						const its = shut[stage] ?? many === 0;
						return (
							<Stage
								key={stage}
								column={column}
								held={held}
								shut={its}
								toggle={() => {
									const next = { ...shut, [stage]: !its };
									setShut(next);
									localStorage.setItem(SHUT, JSON.stringify(next));
								}}
							>
								{cards.length > 0 && (
									<ul>
										{cards.map((card) => (
											<Tile key={card.key} card={card} landed={landed === card.key} go={go} send={send} />
										))}
									</ul>
								)}
							</Stage>
						);
					})}
				</div>
				{held && wayTo(held, OUT) && <Out held={held} />}
			</div>
			<DragOverlay dropAnimation={null}>
				{held && (
					<div className="flight-card flight-lifted">
						<span className="flight-name">{nameOf(held)}</span>
						<Facts card={held} />
					</div>
				)}
			</DragOverlay>
			<Dialog.Root open={asking !== null} onOpenChange={(open: boolean) => !open && setAsking(null)}>
				<Dialog className="flight-dialog">
					<Dialog.Title className="flight-dialog-title">{ask?.title}</Dialog.Title>
					<Dialog.Description className="flight-hint">{ask?.text}</Dialog.Description>
					<div className="flight-dialog-buttons">
						<Dialog.Close render={<Button variant="secondary">{ask?.deny}</Button>} />
						<Dialog.Close
							render={
								<Button variant={ask?.style === "danger" ? "destructive" : "primary"} onClick={() => asking && act(asking)}>
									{ask?.confirm}
								</Button>
							}
						/>
					</div>
				</Dialog>
			</Dialog.Root>
		</DndContext>
	);
}
