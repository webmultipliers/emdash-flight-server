/**
 * HTML ads: an ad with its own HTML, CSS and scripts, pasted in or uploaded as
 * the zip file an ad tool or an agency makes.
 *
 * It is someone else's program, so it only ever runs in a sandboxed frame. It
 * can't reach the page it is on, or the admin although its address is this
 * server's. Like on other ad servers, it can load what it needs from anywhere,
 * so a tag of another ad server or a tracker works. The sandbox is in the
 * answer itself (`POLICY`), so it also holds where someone opens the address.
 *
 * An ad's code never changes: other code has another name. So browsers can
 * keep it, and a reader sees an ad's old code or its new code, never a mix.
 */

import { needed, readCompanies } from "./consent.ts";
import { type Ad, CODE, SIZE } from "./creative.ts";
import { ready } from "./schema.ts";
import { Problem, type Values } from "./store.ts";
import { unzip } from "./zip.ts";

/** Where its files are in MEDIA: ads/<bundle>/<name>. */
const SHELF = "ads/";
/** The most lost files that are named one by one. */
const MOST_LOST = 3;
export const FILE_KEY = /^ads\/[a-f0-9]{32}\/[^/\\]+(?:\/[^/\\]+)*$/;
/** The bundle of an ad without files. */
const NONE = "0";

/** The most an ad's own page holds, in characters. A row in D1 holds 2 MB. */
export const MOST_HTML = 500_000;
/** The largest file that can be uploaded, and what is in it, in bytes. */
export const MOST_ZIP = 10_000_000;
const MOST_INSIDE = 20_000_000;
export const MOST_FILES = 200;
/** How long code nothing uses any more is kept, in seconds: a page that is open may still ask for it. */
const KEPT = 2 * 86400;

/** The files an ad can bring, by what their names end in. */
export const FILE_TYPES: Record<string, string> = {
	js: "text/javascript; charset=utf-8",
	mjs: "text/javascript; charset=utf-8",
	css: "text/css; charset=utf-8",
	json: "application/json",
	xml: "application/xml",
	txt: "text/plain; charset=utf-8",
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	webp: "image/webp",
	avif: "image/avif",
	svg: "image/svg+xml",
	woff: "font/woff",
	woff2: "font/woff2",
	ttf: "font/ttf",
	otf: "font/otf",
	mp4: "video/mp4",
	webm: "video/webm",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	wasm: "application/wasm",
};
const ending = (name: string): string => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

export interface Code {
	key: string;
	bundle: string;
	html: string;
	/** Its files, as JSON: the name and size of each. */
	files: string;
	/** Whether its scripts have a way to open the link. */
	opens: number;
	at: number;
}

const hash = async (data: string | Uint8Array): Promise<string> => {
	const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
	const all = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
	return Array.from(all.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** The size an ad says it is, as ad tools write it in its page, or empty. */
export function sizeIn(html: string): string {
	const tag = /<meta\b[^>]*\bname\s*=\s*["']?ad\.size\b[^>]*>/i.exec(html)?.[0] ?? "";
	const [width, height] = ["width", "height"].map((name) => new RegExp(`\\b${name}\\s*=\\s*(\\d+)`, "i").exec(tag)?.[1] ?? "");
	return SIZE.test(`${width}x${height}`) ? `${width}x${height}` : "";
}

/** Where other ad servers write the sponsor's link: Ad Manager, Revive and Kevel, and here. */
const MACRO = "(?:%%(?:CLICK_URL_(?:UNESC|ESC(?:_ESC)?)|DEST_URL(?:_ESC(?:_ESC)?)?)%%|\\{clickurl(?:_enc|_html)?\\}|\\{\\{\\s*(?:click|url)\\s*\\}\\})";
const PLACE = "https://flight-click.invalid/";
const TAG = "clickTag|clickTAG|ClickTag|clicktag";

/** Where they write a number that is new each time, so that a tracker counts each showing. */
const FRESH = /%%CACHEBUSTER%%|(?<==)(?:\{(?:random|cachebuster)\}|\[(?:timestamp|cachebuster|random)\])/gi;
/** Where a tag wants the reader's choice, as the IAB writes it. */
const CHOICE = /\$\{(?:GDPR|GDPR_CONSENT_\d+|GPP_STRING(?:_\d+)?|GPP_SID)\}/;
/** What draws an ad of another company, which has links of its own. */
const TAKES_OVER = /<(?:iframe|ins|object|embed)\b|<script\b[^>]*\bsrc\s*=\s*["']?\s*(?:https?:)?\/\/|document\.write/i;

/** Whether code has a way to open a link. Without one, the whole ad is the link. */
const canOpen = (code: string): boolean => new RegExp(`<a\\b[^>]*\\bhref|xlink:href|\\b(?:${TAG})\\b|window\\.open|${MACRO}`).test(code);

/** An ad's page as its frame gets it: Flight's script first, and other ad servers' macros filled in. */
export function framed({ html, opens }: Pick<Code, "html" | "opens">, script: string): string {
	const everywhere = !opens && !canOpen(html) && !TAKES_OVER.test(html);
	const own = html
		// In front of a whole address, a macro stands for a detour through the server that counts. There is none here.
		.replace(new RegExp(`(?:${MACRO})+(?=https?(?::|%3A))`, "gi"), "")
		// As a whole address, it is the link.
		.replace(new RegExp(`(?<!\\bdata-[\\w-]+\\s*=\\s*["'])(?<=["'\`]|\\bhref\\s*=\\s*)(?:${MACRO})+`, "gi"), PLACE)
		// Anywhere else it hands another ad server that detour, to put in front of its own link. Empty, its link is direct.
		.replace(new RegExp(MACRO, "gi"), "")
		.replace(FRESH, () => String(crypto.getRandomValues(new Uint32Array(1))[0]))
		// A stand-in declared like this would hide the link. One made with var doesn't.
		.replace(new RegExp(`\\b(let|const)\\s+(${TAG})\\s*=\\s*(["'\`])[^"'\`]*\\3`, "g"), "$1 $2 = window.clickTag");
	// A comment ends at its first -->, and only there: with another way to read a run of them, each would double the time this takes.
	const [start] = /^\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<!doctype[^>]*>/i.exec(own) ?? [""];
	const page = own.slice(start.length);
	// Only the frame knows the reader's choice, so it writes the page itself where that goes into it.
	const written = CHOICE.test(page) ? JSON.stringify(page).replaceAll("<", "\\u003c") : "null";
	const run = script.replace("__FLIGHT_EVERYWHERE__", String(everywhere)).replace("__FLIGHT_PAGE__", () => written);
	// What comes before <html> and <head> goes into them.
	return `${start || "<!doctype html>"}<meta charset="utf-8"><style>html,body{margin:0}</style><script>${run}</script>${written === "null" ? page : ""}`;
}

/** The other websites an ad's page loads something from, as far as its HTML says. */
export function outside(html: string): string[] {
	const code = html.replace(/<!--[\s\S]*?-->/g, "");
	const found = [
		...code.matchAll(/<(?!a\b)[a-z][^>]*?\s(?:src|srcset|poster|data|href)\s*=\s*["']?\s*(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]+)/gi),
		...code.matchAll(/(?:url\(|@import)\s*["']?\s*(?:https?:)?\/\/([a-z0-9.-]+\.[a-z]+)/gi),
	];
	return [...new Set(found.map((one) => one[1].toLowerCase()))].filter((host) => host !== "www.w3.org");
}

interface Bundle {
	html: string;
	files: Map<string, Uint8Array>;
	/** What was in the zip and isn't kept. */
	left: string[];
}

const words = (data: Uint8Array): string => {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(data);
	} catch {
		return new TextDecoder("windows-1252").decode(data);
	}
};

/** Read an uploaded ad: a zip with one page and its files, or only the page. */
export function readBundle(file: Uint8Array): Bundle {
	if (file.length > MOST_ZIP) throw new Problem(`That file is over ${MOST_ZIP / 1_000_000} MB.`);
	if (file[0] !== 0x50 || file[1] !== 0x4b) {
		const html = words(file);
		if (!/<[a-z!]/i.test(html) || html.includes("\0")) throw new Problem("That isn’t a zip file or an HTML page.");
		return { html, files: new Map(), left: [] };
	}
	const found = unzip(file, MOST_INSIDE);
	if (!found) throw new Problem(`That zip file can’t be read. It may be damaged, have a password, or hold more than ${MOST_INSIDE / 1_000_000} MB.`);
	const all = [...found]
		.map(([name, data]) => [name.replaceAll("\\", "/").replace(/^(?:\.?\/)+/, ""), data] as const)
		// Folders, and what computers add by themselves.
		.filter(([name]) => name !== "" && !name.endsWith("/") && !/(?:^|\/)(?:__MACOSX\/|\.|Thumbs\.db$)/i.test(name));
	const pages = all.filter(([name]) => /^html?$/.test(ending(name))).sort(([one], [other]) => one.split("/").length - other.split("/").length);
	const main = pages.length === 1 ? pages[0] : pages.find(([name]) => /(?:^|\/)index\.html?$/i.test(name));
	if (!main)
		throw new Problem(pages.length === 0 ? "That zip file has no HTML page in it." : "That zip file has several HTML pages. Name the ad’s own index.html.");
	const folder = main[0].slice(0, main[0].lastIndexOf("/") + 1);
	const files = new Map<string, Uint8Array>();
	const left: string[] = [];
	for (const [name, data] of all) {
		if (name === main[0]) continue;
		const own = name.slice(folder.length);
		if (
			!name.startsWith(folder) ||
			!Object.hasOwn(FILE_TYPES, ending(name)) ||
			!FILE_KEY.test(`${SHELF}${"0".repeat(32)}/${own}`) ||
			own.split("/").includes("..")
		)
			left.push(name);
		else files.set(own, data);
	}
	if (files.size > MOST_FILES) throw new Problem(`That zip file holds ${files.size} files, and ${MOST_FILES} is the most.`);
	return { html: words(main[1]), files, left };
}

/** Keep an ad's code, and return what a creative names it by. The same code has the same name. */
async function keep(db: D1Database, { html, bundle, files, opens }: Omit<Code, "key" | "at">, now: number): Promise<string> {
	if (html.length > MOST_HTML)
		throw new Problem(`The ad’s HTML is over ${MOST_HTML.toLocaleString("en-US")} characters. Put its pictures and scripts in files, in a zip.`);
	const key = await hash(`${bundle}\n${html}`);
	await ready(db);
	await db
		.prepare("INSERT INTO ad_code (key, bundle, html, files, opens, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET at = excluded.at")
		.bind(key, bundle, html, files, opens, now)
		.run();
	return `${bundle}/${key}`;
}

/** The code a creative names, or null. */
export async function codeOf(db: D1Database, code: string): Promise<Code | null> {
	const [, bundle, key] = CODE.exec(code) ?? [];
	if (!key) return null;
	await ready(db);
	return db.prepare("SELECT * FROM ad_code WHERE key = ? AND bundle = ?").bind(key, bundle).first<Code>();
}

/** What an ad's code lost since it was kept, in words: the code itself, or some of its files. */
export async function goneFiles(db: D1Database, bucket: R2Bucket, code: string): Promise<string[]> {
	const its = await codeOf(db, code);
	if (!its) return ["HTML"];
	const names = (JSON.parse(its.files) as [string, number][]).map(([name]) => name);
	if (names.length === 0) return [];
	const there = new Set<string>();
	const prefix = `${SHELF}${its.bundle}/`;
	let cursor: string | undefined;
	do {
		const found = await bucket.list({ prefix, cursor });
		for (const { key } of found.objects) there.add(key.slice(prefix.length));
		cursor = found.truncated ? found.cursor : undefined;
	} while (cursor);
	const lost = names.filter((name) => !there.has(name));
	return lost.length > MOST_LOST ? [`${lost.length} files`] : lost.map((name) => `file ${name}`);
}

/** Keep the files of an uploaded ad and its page, and return what its creative has then. */
export async function upload(db: D1Database, bucket: R2Bucket, file: Uint8Array, now: number, companies = ""): Promise<{ values: Values; left: string[] }> {
	const { html, files, left } = readBundle(file);
	const size = sizeIn(html);
	const its = { needs: needed(outside(html), companies), ...(size && { size }) };
	if (files.size === 0) return { values: { code: await keep(db, { html, bundle: NONE, files: "[]", opens: 0 }, now), ...its }, left };
	const bundle = await hash(file);
	const list = [...files].map(([name, data]) => [name, data.length]);
	for (const [name, data] of files) {
		// EmDash answers with any file in the bucket whose name someone knows, so it is told that these are nothing to open.
		await bucket.put(`${SHELF}${bundle}/${name}`, data, { httpMetadata: { contentType: "application/octet-stream" } });
	}
	const opens = [...files].some(([name, data]) => /^m?js$/.test(ending(name)) && canOpen(words(data)));
	return { values: { code: await keep(db, { html, bundle, files: JSON.stringify(list), opens: Number(opens) }, now), ...its }, left };
}

/**
 * A creative's fields with its HTML kept, and named instead. A page that says
 * its size sets it, when it is new. What names the code is never taken from outside.
 */
export async function coded(db: D1Database, id: number | null, { code: _, needs: __, html, ...values }: Values, now: number): Promise<Values> {
	if (typeof html !== "string" && values.companies === undefined) return values;
	await ready(db);
	const old = id === null ? null : await db.prepare("SELECT code, companies FROM creatives WHERE id = ?").bind(id).first<{ code: string; companies: string }>();
	const before = await codeOf(db, old?.code ?? "");
	// What a reader has to allow follows from the code and from what was said of its companies.
	const { companies } = readCompanies(typeof values.companies === "string" ? values.companies : (old?.companies ?? ""));
	const needs = needed(outside(typeof html === "string" ? html : (before?.html ?? "")), companies);
	return { ...(await kept(db, before, html, values, now)), needs };
}

/** Those fields, with the code they came with kept where it is new. */
async function kept(db: D1Database, before: Code | null, html: unknown, values: Values, now: number): Promise<Values> {
	if (typeof html !== "string") return values;
	// A form sends its lines with other ends than it was given.
	const typed = html.replace(/\r\n?/g, "\n");
	if (before && before.html.replace(/\r\n?/g, "\n").trim() === typed.trim()) return values;
	if (typed.trim() === "") return { ...values, code: "" };
	const { bundle, files, opens } = before ?? { bundle: NONE, files: "[]", opens: 0 };
	const size = sizeIn(typed);
	return { ...values, ...(size && !values.size && !values.other_size && { size }), code: await keep(db, { html: typed, bundle, files, opens }, now) };
}

/** The address of an ad's page, for a frame. The sponsor's link is after the #, which no server is sent. */
export const frameAddress = (server: string, code: string, url: string): string => `${server}/v1/html/${code}#?clickTag=${encodeURIComponent(url)}`;

/** What a frame may do: run scripts and open new tabs. */
export const SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation";

/** What an ad's page may load: anything over HTTPS, and its own files. */
function policy(server: string, bundle: string): string {
	const own = `${server}/v1/html/${bundle}/`;
	return [
		"default-src 'none'",
		`script-src 'unsafe-inline' 'unsafe-eval' https: blob: ${own}`,
		`style-src 'unsafe-inline' https: ${own}`,
		`img-src https: data: blob: ${own} ${server}/v1/image/`,
		`font-src https: data: ${own}`,
		`media-src https: data: blob: ${own}`,
		`connect-src https: wss: data: blob: ${own}`,
		"frame-src https: data: blob:",
		"worker-src blob:",
		"form-action https:",
		"base-uri 'none'",
		`sandbox ${SANDBOX}`,
	].join("; ");
}

/** An ad's page or one of its files, by what follows /v1/html/ in the address. */
export async function serveHtml(db: D1Database, bucket: R2Bucket, path: string, server: string, script: string): Promise<Response> {
	const headers = {
		"X-Content-Type-Options": "nosniff",
		"Cross-Origin-Resource-Policy": "cross-origin",
		// The frame has no address of its own, so even its own files are another site's to it.
		"Access-Control-Allow-Origin": "*",
		"Referrer-Policy": "no-referrer",
		"X-Robots-Tag": "noindex",
	};
	const none = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
	if (CODE.test(path)) {
		const found = await codeOf(db, path);
		if (!found) return none();
		return new Response(framed(found, script), {
			headers: {
				...headers,
				"Content-Type": "text/html; charset=utf-8",
				"Content-Security-Policy": policy(server, found.bundle),
				// Not for good, because a new version can change the script in it.
				"Cache-Control": found.html.search(FRESH) >= 0 ? "no-store" : "public, max-age=86400",
			},
		});
	}
	let key: string;
	try {
		key = `${SHELF}${decodeURIComponent(path)}`;
	} catch {
		return none();
	}
	const type = FILE_KEY.test(key) ? FILE_TYPES[ending(key)] : undefined;
	const file = type ? await bucket.get(key) : null;
	if (!type || !file) return none();
	return new Response(file.body, {
		headers: {
			...headers,
			"Content-Type": type,
			"Content-Length": String(file.size),
			"Cache-Control": "public, max-age=31536000, immutable",
			// An SVG or XML file that is opened by itself is a page too.
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
		},
	});
}

/** What to know about an ad's code that still runs. */
export function codeNotes(html: string): string[] {
	const hosts = outside(html);
	const insecure = /<(?!a\b)[a-z][^>]*?\s(?:src|data)\s*=\s*["']?\s*http:\/\//i.test(html);
	return [
		...(hosts.length === 0
			? []
			: [
					`It loads from ${hosts.slice(0, 5).join(", ")}${hosts.length > 5 ? " and others" : ""}, so those companies learn the IP address and browser of readers who get it. Your privacy policy may have to say so.`,
				]),
		...(insecure ? ["Addresses that start with http:// don’t load. Use https:// in their place."] : []),
	];
}

/** Whether an ad has a place in a frame of its own. */
export const hasCode = ({ format, code }: Pick<Ad, "format" | "code">): boolean => format === "html" && CODE.test(code ?? "");

/** Delete the code no ad has any more, and then the files no code has. */
export async function tidyCode(db: D1Database, bucket: R2Bucket, now: number): Promise<void> {
	await ready(db);
	await db
		.prepare("DELETE FROM ad_code WHERE at < ? AND bundle || '/' || key NOT IN (SELECT code FROM creatives WHERE code <> '')")
		.bind(now - KEPT)
		.run();
	let cursor: string | undefined;
	do {
		const found = await bucket.list({ prefix: SHELF, cursor });
		const old = found.objects.filter((one) => one.uploaded.getTime() / 1000 < now - KEPT).map((one) => one.key);
		if (old.length > 0) {
			const { results } = await db
				.prepare("SELECT value AS key FROM json_each(?) WHERE substr(value, 5, 32) NOT IN (SELECT bundle FROM ad_code)")
				.bind(JSON.stringify(old))
				.all<{ key: string }>();
			if (results.length > 0) await bucket.delete(results.map((one) => one.key));
		}
		cursor = found.truncated ? found.cursor : undefined;
	} while (cursor);
}

/** Work out again what each HTML ad needs, for ads from before that was kept. */
export async function weighAll(db: D1Database): Promise<void> {
	const { results } = await db.prepare("SELECT id, code, companies, needs FROM creatives WHERE format = 'html' AND code <> ''").all<{
		id: number;
		code: string;
		companies: string;
		needs: string;
	}>();
	// One at a time: each can be half a megabyte.
	for (const one of results) {
		const needs = needed(outside((await codeOf(db, one.code))?.html ?? ""), one.companies);
		if (needs !== one.needs) await db.prepare("UPDATE creatives SET needs = ? WHERE id = ? AND code = ?").bind(needs, one.id, one.code).run();
	}
}
