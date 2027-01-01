/**
 * The board on the Deals screen, as the browser gets it: a column for each
 * stage, and in it a card for each deal. The server decides where a card can
 * go, and what that does. The browser reads this too (src/admin/Board.tsx),
 * so it takes nothing else along. Pure.
 */

import type { ActionElement } from "@emdash-cms/blocks/server";

/** One way a card can go: to a stage, with the button that does it. */
export interface Way {
	to: string;
	button: ActionElement & { action_id: string; label: string; value?: unknown; confirm?: Ask };
	/** Whether the board stays, with the card in that stage. Other ways ask first or lead to another screen. */
	stays?: boolean;
}
export interface Ask {
	title: string;
	text: string;
	confirm: string;
	deny: string;
	style?: "danger";
}
export interface Card {
	key: string;
	open: ActionElement;
	/** Who it is with, where its name doesn't say so, and what it is about. */
	about: string;
	/** Its price and its days. */
	worth: string;
	dates: string;
	/** What waits for the operator, and whether it does now or is only planned. */
	waits: string;
	due: boolean;
	ways: Way[];
}
export interface Column {
	stage: string;
	/** How many deals are in it, also the ones that aren't drawn. */
	many: number;
	/** What their prices come to, each currency by itself. */
	worth: string;
	cards: Card[];
}
export interface BoardBlock {
	type: "board";
	block_id: string;
	columns: Column[];
}

export const isBoard = (block: unknown): block is BoardBlock => (block as { type?: unknown } | null)?.type === "board";

/** The same board with a card in another stage, before the server says so. What a stage comes to waits for it. */
export const moved = (block: BoardBlock, key: string, to: string): BoardBlock => {
	const card = block.columns.flatMap((one) => one.cards).find((one) => one.key === key);
	if (!card) return block;
	return {
		...block,
		columns: block.columns.map((column) => {
			const cards = column.cards.filter((one) => one !== card);
			const left = { ...column, cards, many: column.many - (column.cards.length - cards.length) };
			return column.stage === to ? { ...left, cards: [card, ...cards], many: left.many + 1 } : left;
		}),
	};
};

/** The same board with only the ways that someone may take. */
export const allowed = (block: BoardBlock, may: (button: Way["button"]) => boolean): BoardBlock => ({
	...block,
	columns: block.columns.map((column) => ({
		...column,
		cards: column.cards.map((card) => ({ ...card, ways: card.ways.filter((one) => may(one.button)) })),
	})),
});
