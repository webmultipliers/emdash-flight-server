/** What still counts of an answer that comes after something else was pressed. Pure. */

import type { BlockInteraction, BlockResponse } from "@emdash-cms/blocks";

type Toast = NonNullable<BlockResponse["toast"]>;

/** Whether it may have changed something, so that whoever pressed it has to hear what became of it. Opening a screen changes nothing. */
const isDone = (interaction: BlockInteraction): boolean =>
	interaction.type === "form_submit" || (interaction.type === "block_action" && !interaction.action_id.startsWith("go:"));

/**
 * What is said about an answer.
 *
 * @param answer What the server said, or what went wrong on the way.
 * @param late Whether something else was pressed since, so that the screen isn't this one's any more.
 */
export function heard(interaction: BlockInteraction, answer: BlockResponse | Error, late: boolean): Toast | undefined {
	if (late && !isDone(interaction)) return undefined;
	if (!(answer instanceof Error)) return answer.toast;
	// On its own screen a banner says it.
	return late ? { type: "error", message: `Something you pressed before may not have been done. ${answer.message}` } : undefined;
}
