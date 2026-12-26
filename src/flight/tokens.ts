/**
 * Tokens: the proof that Flight itself decided to show something. Each names
 * its site, placement, flight, creative, issue time and a random number, and
 * is signed. Changing any part breaks the signature.
 */

/** How long after its issue a token may count as served, and as anything at all, in seconds. */
export const SERVED_WITHIN = 300;
export const LIFE = 86400;

export interface Showing {
	site: number;
	placement: number;
	flight: number;
	creative: number;
	issued: number;
}

const keys = new Map<string, CryptoKey>();
const encoder = new TextEncoder();

async function key(secret: string): Promise<CryptoKey> {
	let made = keys.get(secret);
	if (!made) {
		made = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
		keys.set(secret, made);
	}
	return made;
}

export function hex(bytes: ArrayBuffer | Uint8Array): string {
	return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function sign(text: string, secret: string): Promise<string> {
	return hex(await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(text)));
}

export async function signed(text: string, signature: string, secret: string): Promise<boolean> {
	const bytes = Uint8Array.from(signature.match(/../g) ?? [], (pair) => parseInt(pair, 16));
	return crypto.subtle.verify("HMAC", await key(secret), bytes, encoder.encode(text));
}

/** How many tokens are remembered in one row, and the longest a row takes new ones, in seconds. Forgetting a row is billed as one, however many are in it. */
const TOGETHER = 25;
export const OPEN = 3600;

/** The row this Worker's next tokens go in: when it began and a random number, which every token names in the first half of its own. */
let row = { name: "", began: 0, left: 0 };

function rowFor(now: number): string {
	if (row.left === 0 || now < row.began || now - row.began > OPEN)
		row = { name: now.toString(16).padStart(8, "0") + hex(crypto.getRandomValues(new Uint8Array(4))), began: now, left: TOGETHER };
	row.left--;
	return row.name;
}

/**
 * Where a token is remembered: its row, and its own mark there. Null for one
 * from before 0.83.0, whose number names no row: it has a row of its own.
 */
export function rowOf(token: string, issued: number): { row: string; mark: string } | null {
	const number = token.split(".")[5] ?? "";
	const age = issued - parseInt(number.slice(0, 8), 16);
	return age >= 0 && age <= OPEN ? { row: number.slice(0, 16), mark: number.slice(16) } : null;
}

export async function issue(showing: Showing, secret: string): Promise<string> {
	const nonce = rowFor(showing.issued) + hex(crypto.getRandomValues(new Uint8Array(8)));
	const body = [showing.site, showing.placement, showing.flight, showing.creative, showing.issued, nonce].join(".");
	return `${body}.${await sign(body, secret)}`;
}

const TOKEN = /^((\d{1,15})\.(\d{1,15})\.(\d{1,15})\.(\d{1,15})\.(\d{1,12})\.[a-f0-9]{32})\.([a-f0-9]{64})$/;
/** Whether something has the form of a token. Whether this server made it is another question. */
export const isToken = (one: unknown): one is string => typeof one === "string" && one.length <= 256 && TOKEN.test(one);

/** Read a token, or null for anything this server didn't make. Says nothing about its age. */
export async function open(token: unknown, secret: string): Promise<Showing | null> {
	const found = isToken(token) && TOKEN.exec(token);
	if (!found) return null;
	if (!(await signed(found[1], found[7], secret))) return null;
	const [site, placement, flight, creative, issued] = found.slice(2, 7).map(Number);
	return { site, placement, flight, creative, issued };
}

/** The form a token is remembered in. */
export async function hash(token: string): Promise<string> {
	return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}
