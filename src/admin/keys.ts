/** What a key does on a screen of Flight. Pure. */

import type { Block, BlockInteraction } from "@emdash-cms/blocks";

export type Press = "find" | "add" | "back";
const KEYS: Record<string, Press> = { "/": "find", n: "add", u: "back" };

/** What a key asks for, or nothing: not while someone types, holds another key down, or has a menu or a question open. */
export function keyed(
	event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "repeat" | "defaultPrevented" | "isComposing"> & { target: EventTarget | null },
	busy: boolean,
): Press | null {
	const { key, ctrlKey, metaKey, altKey, repeat, defaultPrevented, isComposing, target } = event;
	if (busy || ctrlKey || metaKey || altKey || repeat || defaultPrevented || isComposing) return null;
	const at = target as Partial<HTMLElement> | null;
	if (at?.isContentEditable || at?.closest?.("input, textarea, select, [role=combobox], [role=textbox]")) return null;
	return KEYS[key.toLowerCase()] ?? null;
}

/** What the screen's own buttons beside its title do: adding a record of this list, and going back to it. */
export function fitting(blocks: Block[]): { add?: BlockInteraction; back?: BlockInteraction } {
	const acts = blocks.find((one) => one.type === "actions");
	const goes = (acts?.type === "actions" ? acts.elements : []).flatMap((one) =>
		one.type === "button" && one.action_id.startsWith("go:") ? [{ type: "block_action" as const, action_id: one.action_id, value: one.value }] : [],
	);
	const idOf = (one: { value?: unknown }) => (one.value as { id?: unknown } | undefined)?.id;
	return { add: goes.find((one) => idOf(one) === "new"), back: goes.find((one) => idOf(one) === undefined) };
}
