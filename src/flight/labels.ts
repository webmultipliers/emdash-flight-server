/** Tags, and fields of the operator's own, on sponsors, orders and creatives. For the operator only. Pure. */

/** Its tags, with commas between, and its own fields, one on a line. */
export interface Labeled {
	labels: string;
	facts: string;
}

/** The records that have them. A flight has its order's. */
export const LABELED = ["sponsors", "orders", "creatives"] as const;
export const isLabeled = (table: string): boolean => (LABELED as readonly string[]).includes(table);

const MOST_LABELS = 20;
const LONGEST_LABEL = 40;
const MOST_FACTS = 20;
const LONGEST_NAME = 40;
const LONGEST_FACT = 200;

export const labelsOf = (labels: string): string[] => labels.split(",").filter(Boolean);
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Tags as they were typed, or what is wrong with them. Written twice, one is kept as it was written first. */
export function readLabels(typed: string): { labels: string } | string {
	const all = typed
		.split(/[,\n]/)
		.map((one) => one.trim().replace(/\s+/g, " "))
		.filter(Boolean);
	const labels = all.filter((one, at) => all.findIndex((other) => same(one, other)) === at);
	const long = labels.find((one) => [...one].length > LONGEST_LABEL);
	if (long) return `The tag “${long}” is over ${LONGEST_LABEL} characters.`;
	if (labels.length > MOST_LABELS) return `A record can have ${MOST_LABELS} tags.`;
	return { labels: labels.join(",") };
}

/** The name and the value of each field of one's own. */
export const factsOf = (facts: string): [name: string, value: string][] =>
	facts
		.split("\n")
		.filter(Boolean)
		.map((line) => {
			const at = line.indexOf(":");
			return [line.slice(0, at), line.slice(at + 1).trim()];
		});

const write = (facts: [string, string][]): string => facts.map(([name, value]) => `${name}: ${value}`).join("\n");

/** Fields as they were typed, one on a line, or what is wrong with them. One without a value is left out. */
export function readFacts(typed: string): { facts: string } | string {
	const facts: [string, string][] = [];
	for (const line of typed.split(/\r?\n/).map((one) => one.trim())) {
		if (line === "") continue;
		const at = line.indexOf(":");
		const [name, value] = [line.slice(0, Math.max(0, at)).trim(), line.slice(at + 1).trim()];
		if (name === "") return `“${line.slice(0, 60)}” can’t be read. Write each field as a name, a colon and a value, such as Account manager: Ada.`;
		if ([...name].length > LONGEST_NAME) return `The name “${name}” is over ${LONGEST_NAME} characters.`;
		if ([...value].length > LONGEST_FACT) return `“${name}” can have ${LONGEST_FACT} characters.`;
		if (facts.some((one) => same(one[0], name))) return `“${name}” is there twice.`;
		if (value !== "") facts.push([name, value]);
	}
	if (facts.length > MOST_FACTS) return `A record can have ${MOST_FACTS} fields of your own.`;
	return { facts: write(facts) };
}

/** The tags with one more, or without one. */
export const addLabel = (labels: string, one: string): string => [...labelsOf(labels), one].join(",");
export const dropLabel = (labels: string, one: string): string =>
	labelsOf(labels)
		.filter((each) => !same(each, one.trim()))
		.join(",");

/** The fields with one set to a value, or without it where that is empty. */
export function setFact(facts: string, name: string, value: string): string {
	const all = factsOf(facts);
	const there = all.find((one) => same(one[0], name));
	return write(there ? all.map((one): [string, string] => (one === there ? [one[0], value] : one)) : [...all, [name, value]]);
}

/** Each of some records' tags once, by name, as they are offered. */
export const everyLabel = (some: string[]): string[] => {
	const all = some.flatMap(labelsOf);
	return all.filter((one, at) => all.findIndex((other) => same(one, other)) === at).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
};
