/**
 * One read for many who ask at the same moment, such as the readers of an email
 * that just went out. A request ends when its reader leaves, and what it was
 * reading never comes. So the others wait for it only for a moment, by their
 * own clocks, and then one of them reads instead.
 */

/** How long to wait for someone else's read, in milliseconds. */
export const PATIENCE = 1000;
/** How many of others' reads to wait for, one after the other, before reading in any case. */
const TURNS = 2;

export type Running<Value> = Map<string, Promise<Value>>;

/** What a read gives: someone else's that runs already, or else one's own. */
export async function together<Value>(running: Running<Value>, which: string, read: () => Promise<Value>): Promise<Value> {
	let before: Promise<Value> | undefined;
	for (let turn = 0; turn < TURNS; turn++) {
		const other = running.get(which);
		if (!other || other === before) break;
		const said = await soon(other);
		if (said) return said.value;
		before = other;
	}
	const mine = read();
	running.set(which, mine);
	try {
		return await mine;
	} finally {
		if (running.get(which) === mine) running.delete(which);
	}
}

/** What a read gives if it does so soon. Null when it takes too long, failed or ended with its request. */
async function soon<Value>(read: Promise<Value>): Promise<{ value: Value } | null> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const enough = new Promise<null>((done) => {
		timer = setTimeout(done, PATIENCE, null);
	});
	try {
		return await Promise.race([read.then((value) => ({ value })), enough]);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}
