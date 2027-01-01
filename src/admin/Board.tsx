/**
 * The deals as a board (flight/screens/board.ts says what is on it). A card is dragged
 * with a mouse. Its Move button does the same with a keyboard and on a phone, where a
 * finger scrolls the stages instead.
 */

import { Button, Dialog, DropdownMenu } from "@cloudflare/kumo";
import { ArrowRightIcon } from "@phosphor-icons/react";
import type { ActionElement } from "@emdash-cms/blocks";
import { type DragEvent, useEffect, useRef, useState } from "react";

import type { BoardBlock, Card, Way } from "../flight/board.ts";
import type { Send } from "./Table.tsx";
import { wordsOf } from "./table.ts";

/** Where a card can be dropped that leaves the board. */
const OUT = "Lost";

function Tile({ card, held, go, hold, send }: { card: Card; held: boolean; go: (way: Way) => void; hold: (card: Card | null) => void; send: Send }) {
	const finger = useRef(false);
	const { action_id, value } = card.open as ActionElement & { action_id: string; value: unknown };
	// Its number says nothing here, and takes the room of the name.
	const name = wordsOf(card.open).replace(/^#\d+ /, "");
	const facts = [card.worth, card.dates].filter(Boolean).join(" · ");
	return (
		<li
			className="flight-card"
			draggable={card.ways.length > 0}
			data-held={held || undefined}
			onPointerDown={(event) => {
				finger.current = event.pointerType === "touch";
			}}
			onDragStart={(event) => {
				if (finger.current) return event.preventDefault();
				event.dataTransfer?.setData("text/plain", name);
				hold(card);
			}}
			onDragEnd={() => hold(null)}
		>
			<button type="button" className="flight-name" onClick={() => send({ type: "block_action", action_id, value })}>
				{name}
			</button>
			{card.about && <p>{card.about}</p>}
			{facts && <p className="flight-facts">{facts}</p>}
			{card.waits && <p className="flight-waits">{card.waits}</p>}
			{card.ways.length > 0 && (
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
							<DropdownMenu.Item key={one.button.label} variant={one.to === OUT ? "danger" : "default"} onClick={() => go(one)}>
								{one.button.label}
							</DropdownMenu.Item>
						))}
					</DropdownMenu.Content>
				</DropdownMenu>
			)}
		</li>
	);
}

export function Board({ block: { columns }, send }: { block: BoardBlock; send: Send }) {
	const [held, hold] = useState<Card | null>(null);
	const [over, setOver] = useState("");
	const [asking, setAsking] = useState<Way | null>(null);
	const stages = useRef<HTMLDivElement>(null);
	const act = ({ button: { action_id, value } }: Way) => send({ type: "block_action", action_id, value });
	const go = (way: Way) => (way.button.confirm ? setAsking(way) : act(way));
	const wayTo = (stage: string) => held?.ways.find((one) => one.to === stage);
	/** What takes a card that is dropped on it, where that card can go there. */
	const takes = (stage: string) => ({
		"data-takes": held ? (wayTo(stage) ? "yes" : "no") : undefined,
		"data-over": (over === stage && wayTo(stage) !== undefined) || undefined,
		onDragOver: (event: DragEvent) => {
			if (!wayTo(stage)) return;
			event.preventDefault();
			setOver(stage);
		},
		onDragLeave: () => setOver(""),
		onDrop: (event: DragEvent) => {
			event.preventDefault();
			const way = wayTo(stage);
			hold(null);
			setOver("");
			if (way) go(way);
		},
	});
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
	const ask = asking?.button.confirm;
	return (
		<div className="flight-board">
			<nav className="flight-jumps" aria-label="Stages">
				{columns.map(({ stage, many }, at) => (
					<Button key={stage} size="sm" variant={many > 0 ? "secondary" : "ghost"} onClick={() => show(at)}>
						{stage} {many}
					</Button>
				))}
			</nav>
			<div ref={stages} className="flight-stages">
				{columns.map(({ stage, many, worth, cards }) => (
					<section key={stage} className="flight-stage" aria-label={`${stage}: ${many}`} {...takes(stage)}>
						<header>
							<h3>
								{stage} <span className="flight-many">{many}</span>
							</h3>
							{worth && <p>{worth}</p>}
						</header>
						{cards.length > 0 && (
							<ul>
								{cards.map((card) => (
									<Tile key={card.key} card={card} held={held?.key === card.key} go={go} hold={hold} send={send} />
								))}
							</ul>
						)}
						{many > cards.length && <p className="flight-hint">And {many - cards.length} more, under Open.</p>}
					</section>
				))}
			</div>
			{wayTo(OUT) && (
				<div className="flight-out" {...takes(OUT)}>
					{OUT}
				</div>
			)}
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
		</div>
	);
}
