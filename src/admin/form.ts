/** What the admin's forms work out: a field's short name and its small print, and which fields stand together. Pure. */

/** A field's name, and what explains it. */
export type Said = { label: string; hint: string };

/** A sentence ends with its period. */
const closed = (words: string): string => (words === "" || /[.!?]$/.test(words) ? words : `${words}.`);
const upper = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Where a label's name ends: a sentence, a colon, a comma or a bracket, whichever comes first. A comma in a number is none. */
const ENDS = /\. |: |, | \(/;

/**
 * A label says what a field is and then explains it: “Last day (leave empty for no end)”.
 * The name stays over the field, and the rest goes under it in small print, so that fields side by side stay in line.
 */
export function said(label: string, more = ""): Said {
	const found = ENDS.exec(label);
	if (!found) return { label, hint: closed(more) };
	const name = label.slice(0, found.index);
	let rest = label.slice(found.index + found[0].length);
	// What was in brackets loses the closing one, wherever the sentence goes on.
	if (found[0] === " (") rest = rest.replace(")", "");
	const hint = closed(upper(rest.trim()));
	return { label: name, hint: more ? `${hint} ${closed(more)}` : hint };
}

/** Fields in the order they came, with those of one group together. A field without a group stands alone. */
export function grouped<T extends { group?: string }>(fields: T[]): { title: string; fields: T[] }[] {
	const groups: { title: string; fields: T[] }[] = [];
	for (const field of fields) {
		const title = field.group ?? "";
		const last = groups.at(-1);
		if (last && last.title === title) last.fields.push(field);
		else groups.push({ title, fields: [field] });
	}
	return groups;
}
