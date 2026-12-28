/**
 * What doesn't depend on each other is asked at once. Each question to the
 * database is a trip, and a screen that waits for one before it asks the next
 * waits for all of them, one after the other.
 */

/** Every part, asked at the same time, by its name. A part that needs another one waits for its promise. */
export async function atOnce<Parts extends object>(parts: Parts): Promise<{ [Name in keyof Parts]: Awaited<Parts[Name]> }> {
	const names = Object.keys(parts);
	const all = await Promise.all(Object.values(parts));
	return Object.fromEntries(names.map((name, at) => [name, all[at]])) as { [Name in keyof Parts]: Awaited<Parts[Name]> };
}
