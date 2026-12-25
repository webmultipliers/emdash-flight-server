/** Where a placement's ad goes on a page: which words say so, whether it needs an element, and which ads it takes there. Pure. */

/** Next to its element, as insertAdjacentElement() names them. */
const BESIDE: Record<string, string> = { afterend: "After it", beforebegin: "Before it", afterbegin: "Inside it, first", beforeend: "Inside it, last" };
const PARAGRAPHS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20];
const ITEMS = [3, 4, 5, 6, 8, 10, 15, 20];
/** Those that are for the window and not beside anything, so they need no element. */
const ALONE: Record<string, string> = {
	"edge:bottom": "At the bottom of the window, with a button that closes it",
	"edge:corner": "In the bottom corner of the window, with a button that closes it",
	leaving: "Over the page, once, as a reader leaves it. For house ads only",
};

/** Whether a placement goes there by itself, without an element. */
export const isAlone = (position: string): boolean => Object.hasOwn(ALONE, position);
/** Whether a placement can go there with an element: next to it, after one of the paragraphs in it, or after every few of its items. */
export const isBeside = (position: string): boolean => Object.hasOwn(BESIDE, position) || /^(?:paragraph:[1-9]|every:(?:[2-9]|[1-9](?=\d)))\d?$/.test(position);
/** Whether a page has to mark a placement's slot itself. */
export const isMarked = ({ selector, position }: { selector: string; position: string }): boolean => selector === "" && !isAlone(position);

/** What shows as a reader leaves is the site's own: nobody buys a place that is in their way. */
export const takesHouseOnly = (position: string): boolean => position === "leaving";
export const HOUSE_ONLY = "What shows as a reader leaves is for house ads only.";

/** Where one goes, next to its element. */
export function whereTo(position: string): string {
	const [kind, number] = position.split(":");
	return BESIDE[position] ?? ALONE[position] ?? (kind === "every" ? `Between its items, after every ${number}` : `Inside it, after paragraph ${number}`);
}
/** The same with the element's selector, for a list. */
export function placeOf({ selector, position }: { selector: string; position: string }): string {
	const [kind, number] = position.split(":");
	if (isAlone(position)) return { "edge:bottom": "Bottom of the window", "edge:corner": "Corner of the window" }[position] ?? "As a reader leaves";
	if (selector === "") return "Marked by hand";
	return kind === "paragraph"
		? `After paragraph ${number} of ${selector}`
		: kind === "every"
			? `After every ${number} items of ${selector}`
			: `Next to ${selector}`;
}

/** The places to choose from, with the one it has. */
export const places = (now: string): Record<string, string> =>
	Object.fromEntries(
		[
			...new Set([
				...Object.keys(BESIDE),
				...PARAGRAPHS.map((one) => `paragraph:${one}`),
				...ITEMS.map((one) => `every:${one}`),
				...Object.keys(ALONE),
				...(now ? [now] : []),
			]),
		].map((one) => [one, whereTo(one)]),
	);
