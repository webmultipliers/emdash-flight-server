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

const keys = new Map<string, Promise<CryptoKey>>();
const encoder = new TextEncoder();

function key(secret: string): Promise<CryptoKey> {
	let made = keys.get(secret);
	if (!made) {
		made = crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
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

export async function issue(showing: Showing, secret: string): Promise<string> {
	const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
	const body = [showing.site, showing.placement, showing.flight, showing.creative, showing.issued, nonce].join(".");
	return `${body}.${await sign(body, secret)}`;
}

/** Read a token, or null for anything this server didn't make. Says nothing about its age. */
export async function open(token: unknown, secret: string): Promise<Showing | null> {
	if (typeof token !== "string" || token.length > 256) return null;
	const found = /^((\d{1,15})\.(\d{1,15})\.(\d{1,15})\.(\d{1,15})\.(\d{1,12})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
	if (!found) return null;
	if (!(await signed(found[1], found[7], secret))) return null;
	const [site, placement, flight, creative, issued] = found.slice(2, 7).map(Number);
	return { site, placement, flight, creative, issued };
}

/** The form a token is remembered in. */
export async function hash(token: string): Promise<string> {
	return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}
