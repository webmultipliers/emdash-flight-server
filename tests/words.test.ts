/** The words sponsors read in other languages: that each sentence has its translation, and that the pages and emails use it. */

import "./platform.ts";

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseAst } from "vite";

import { rememberServer } from "../src/flight/address.ts";
import { correspond } from "../src/flight/letters.ts";
import { linksOf } from "../src/flight/links.ts";
import { namedPage } from "../src/flight/named.ts";
import { bookRequest, declineRequest } from "../src/flight/requests.ts";
import { answering, speaking } from "../src/flight/speaking.ts";
import { orderPage, sponsorPage } from "../src/flight/sponsor.ts";
import { Problem } from "../src/flight/store.ts";
import { span, written } from "../src/flight/time.ts";
import { direction, language, LANGUAGES, SCRIPTS, t, told, type Words } from "../src/flight/words.ts";
import ar from "../src/flight/words/ar.ts";
import es from "../src/flight/words/es.ts";
import { ACTOR, add, everything, NOW, setUp, storage } from "./helpers.ts";

const { mediaKit } = await import("../src/flight/kit.ts");

const TRANSLATED: Record<string, Words> = { es, ar };
const SOURCE = new URL("../src/flight/", import.meta.url);
type Node = { type: string; start: number; [key: string]: unknown };

/** Every sentence of the source that a sponsor reads, and the file it is in. */
function sentences(): Map<string, string> {
	const found = new Map<string, string>();
	const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts") && !file.startsWith("words/"));
	for (const file of files) {
		const strings = (node: unknown): void => {
			if (Array.isArray(node)) for (const each of node) strings(each);
			if (typeof node !== "object" || node === null || Array.isArray(node)) return;
			const one = node as Node;
			if (one.type === "Literal" && typeof one.value === "string") found.set(one.value, file);
			else for (const [name, each] of Object.entries(one)) if (!(one.type === "Property" && name === "key")) strings(each);
		};
		const walk = (node: unknown): void => {
			if (Array.isArray(node)) for (const each of node) walk(each);
			if (typeof node !== "object" || node === null || Array.isArray(node)) return;
			const one = node as Node;
			if (one.type === "TaggedTemplateExpression" && (one.tag as Node).name === "t") {
				const parts = (one.quasi as { quasis: { value: { cooked: string } }[] }).quasis.map((each) => each.value.cooked);
				found.set(
					parts.reduce((so, each, at) => `${so}{${at - 1}}${each}`),
					file,
				);
			}
			if (one.type === "CallExpression" && (one.callee as Node).name === "asWords") strings(one.arguments);
			Object.values(one).forEach(walk);
		};
		walk(parseAst(readFileSync(new URL(file, SOURCE), "utf8"), { lang: "ts" }));
	}
	return found;
}

test("every sentence sponsors read has its translation, and none is left from an older one", () => {
	const all = sentences();
	assert.ok(all.size > 1000, `found only ${all.size}`);
	assert.deepEqual(
		Object.keys(TRANSLATED).sort(),
		Object.keys(LANGUAGES)
			.filter((one) => one !== "en")
			.sort(),
	);
	for (const [name, words] of Object.entries(TRANSLATED)) {
		const missing = [...all].filter(([one]) => !Object.hasOwn(words, one)).map(([one, file]) => `${file}: ${one}`);
		assert.deepEqual(missing, [], `write these in src/flight/words/${name}.ts`);
		const left = Object.keys(words).filter((one) => !all.has(one));
		assert.deepEqual(left, [], `nothing says these any more: take them out of src/flight/words/${name}.ts`);
	}
});

test("a page for sponsors has no words that aren't marked", () => {
	// What these files say is read by sponsors alone. Two are states of a flight and a payment, which are compared and not shown.
	const known = ["Goal reached", "Part refunded"];
	const found: string[] = [];
	for (const file of ["sponsor", "shell", "changing", "portal", "named", "acts", "needs"]) {
		const source = readFileSync(new URL(`${file}.ts`, SOURCE), "utf8");
		const look = (words: string, at: number) => {
			const plain = words.replace(/<[^>]*(>|$)/g, " ").replace(/^[^<]*>/, "");
			if (/(^|[>\s])[A-Z][a-z’]+ [a-z’]+/.test(plain) && !/\b(SELECT|UPDATE|INSERT|DELETE)\b/.test(words) && !known.includes(words))
				found.push(`${file}.ts:${source.slice(0, at).split("\n").length}: ${words.trim()}`);
		};
		const walk = (node: unknown): void => {
			if (Array.isArray(node)) for (const each of node) walk(each);
			if (typeof node !== "object" || node === null || Array.isArray(node)) return;
			const one = node as Node;
			if (one.type === "ImportDeclaration" || (one.type === "CallExpression" && (one.callee as Node).name === "asWords")) return;
			if (one.type === "TaggedTemplateExpression" && (one.tag as Node).name === "t") {
				walk((one.quasi as Node).expressions);
				return;
			}
			if (one.type === "Literal" && typeof one.value === "string") look(one.value, one.start);
			if (one.type === "TemplateElement") look((one.value as { cooked: string }).cooked, one.start);
			for (const each of Object.values(one)) walk(each);
		};
		walk(parseAst(source, { lang: "ts" }));
	}
	assert.deepEqual(found, [], "put t before each, or asWords() around a list of them");
});

test("a translation has the same blanks and tags, and nothing that would break the page around it", () => {
	const tags = (text: string) => (text.match(/<[^>]+>/g) ?? []).sort();
	const blanks = (text: string) => [...new Set(text.match(/\{\d+\}/g))].sort();
	for (const [name, words] of Object.entries(TRANSLATED)) {
		for (const [english, said] of Object.entries(words)) {
			const where = `${name}: ${english}`;
			// "One day" and "two days" say their number without it.
			if (typeof said === "string") assert.deepEqual(blanks(said), blanks(english), where);
			else assert.deepEqual(blanks(said.other), blanks(english), where);
			for (const each of typeof said === "string" ? [said] : Object.values(said)) {
				assert.notEqual(each.trim(), "", where);
				assert.deepEqual(tags(each), tags(english), where);
				assert.doesNotMatch(each.split(/<[^>]+>/).join(" "), /["<>]/, `${where}: use “ and ”, because it can be in an attribute`);
				assert.equal(/^\s/.test(each), /^\s/.test(english), `${where}: the space before it`);
			}
		}
	}
});

test("the scripts of the pages say only what a page brings translated", () => {
	const said = new Set<string>();
	for (const file of ["kit", "try", "cut", "account"])
		for (const [, one] of readFileSync(new URL(`client/${file}.js`, SOURCE), "utf8").matchAll(/\bt\(\s*"([^"]+)"/g)) said.add(one);
	assert.deepEqual([...said].sort(), [...SCRIPTS].sort());
});

test("a sentence follows its language: the number, the day and the direction", async () => {
	const says = (many: number) => t`${many} days`;
	assert.deepEqual([says(2), language(), direction()], ["2 days", "en", "ltr"]);
	await speaking({ language: "es" }, () => {
		assert.deepEqual([says(2), written("2027-01-05"), direction()], ["2 días", "5 de enero de 2027", "ltr"]);
		assert.equal(span("2027-01-05", "2027-01-08"), "del 5 de enero de 2027 al 8 de enero de 2027");
	});
	await speaking({ language: "ar" }, () => {
		assert.deepEqual([2, 5, 30, 100].map(says), ["يومان", "5 أيام", "30 يومًا", "100 يوم"]);
		assert.equal(direction(), "rtl");
		assert.equal(told("Nothing anyone translated"), "Nothing anyone translated");
	});
	await speaking({ language: "xx" }, () => assert.equal(says(3), "3 days"));
	assert.equal(language(), "en");
});

/** What of a page or an email a reader sees that isn't Arabic, but for what the operator and the sponsor typed. */
function strange(html: string): string[] {
	const typed =
		/\b(Shop|Top|week|for|a|Northwind|Contoso|Managed|hosting|Try|it|Fast|See|Up|Go|Read|by|cooks|PNG|JPEG|GIF|WebP|MB|HTML|IP|PDF|Stripe|USD|US|VPN|http|https|UTC|JSON)\b/g;
	const seen = html
		.replace(/<(script|style|code)[\s\S]*?<\/\1>/g, " ")
		.replace(/\s(?:aria-label|alt|placeholder|title)="([^"]*)"/g, "> $1 <")
		.replace(/<[^>]*>/g, " ")
		.replace(/\S*(?:[/@]|\.example)\S*/g, " ")
		.replace(/&#?\w+;/g, " ")
		.replace(typed, " ");
	return [...new Set(seen.match(/[A-Za-z]{2,}(?: [A-Za-z]+)*/g))];
}

async function abroad(name = "ar") {
	const records = await setUp();
	const { db, site, sponsor, order, placement } = records;
	const { bucket } = storage();
	const SERVER = "https://ads.example";
	await rememberServer(db, SERVER);
	await add(db, "sites", { selling: true, listing: true, language: name, letters: "check", reply_to: "desk@shop.example", label: "إعلان" }, site);
	await add(db, "sponsors", { listed: true, contact: "mai@northwind.example" }, sponsor);
	const pack = await add(db, "packages", {
		name: "Top for a week",
		placements: [String(placement)],
		days: 7,
		amount: "300",
		currency: "usd",
		changing: true,
		voice: "20",
		voice_least: 10,
		voice_most: 40,
		pause_most: 5,
		seasons: "February +10%",
		early_days: 10,
		early_percent: 5,
	});
	const ask = (path: string, init?: RequestInit) => {
		const [, key, , link] = path.split("?")[0].split("/");
		return answering(() =>
			sponsorPage(
				new Request(SERVER + path, init),
				db,
				key,
				link,
				async () => "one",
				async () => false,
				NOW,
				bucket,
			),
		);
	};
	const send = (more: Record<string, string> = {}) =>
		ask("/shop/sponsor", {
			method: "POST",
			headers: { Origin: SERVER, "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				form: "0123456789abcdef0123456789abcdef",
				package: String(pack),
				starts: "2027-02-12",
				sponsored: "Contoso",
				website: "https://contoso.example/",
				email: "ada@contoso.example",
				desc: "Fast hosting.",
				ctatext: "See it",
				url: "https://contoso.example/start",
				...more,
			}).toString(),
		});
	/** The price of those days, as the form brings it back once. */
	const priced = async (page: Response) => /name="quoted" value="([^"]*)"/.exec(await page.text())?.[1] ?? "";
	return { ...records, order, pack, ask, send, priced };
}

test("a sponsor reads one language from the form to the results, and the operator's own words stay", async () => {
	const { db, sqlite, order, ask, send, priced } = await abroad();
	const pages: [string, Response][] = [
		["the form", await ask("/shop/sponsor")],
		["the form with mistakes", await send({ desc: "", email: "x", starts: "2020-01-01" })],
	];
	// The price of those days isn't the one they read first, so the form comes back with it once.
	const asked = await send();
	assert.equal(asked.status, 409);
	const again = asked.clone();
	pages.push(["the form with another price", asked]);
	const sent = await send({ quoted: await priced(again) });
	assert.equal(sent.status, 303);
	const link = sent.headers.get("Location") as string;
	pages.push(["the request", await ask(link)], ["its summary", await ask(`${link}?summary`)]);
	const { id } = sqlite.prepare("SELECT id FROM sponsor_requests").get() as { id: number };
	await answering(() => bookRequest(db, id, null, "", ACTOR, NOW));
	pages.push(["the booking", await ask(link)]);
	sqlite
		.prepare("INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served, seen, clicks) VALUES ('2027-01-05', 1, 1, 1, 1, 1200, 900, 12)")
		.run();
	const links = await linksOf(db, order);
	for (const kind of ["results", "order"] as const) {
		const key = String(links[kind]);
		const open = () => orderPage(new Request(`https://ads.example/${kind}/${key}`), db, kind, key, async () => false, NOW);
		pages.push([`the ${kind} page`, await answering(open)]);
	}
	pages.push(["the names", await answering(() => namedPage(new Request("https://ads.example/shop/sponsors"), db, "shop", async () => false, NOW))]);
	pages.push(["the media kit", await mediaKit(db, null, NOW, "https://ads.example")]);
	for (const [name, page] of pages) {
		const html = await page.text();
		assert.match(html, /<html lang="ar" dir="rtl"/, name);
		assert.deepEqual(strange(html), [], name);
	}
});

test("emails are in the language of their site, and what the operator reads stays English", async () => {
	const { db, sqlite, order, send, priced } = await abroad("es");
	await add(db, "orders", { status: "draft" }, order);
	await correspond(db, NOW);
	await send({ quoted: await priced(await send()) });
	const { id } = sqlite.prepare("SELECT id FROM sponsor_requests").get() as { id: number };
	await declineRequest(db, id, "", ACTOR, NOW);
	await add(db, "orders", { status: "authorized" }, order);
	await correspond(db, NOW);
	const letters = sqlite.prepare("SELECT subject, text FROM letters WHERE status <> 'skipped'").all() as { subject: string; text: string }[];
	assert.ok(letters.length >= 2, String(letters.length));
	for (const { subject, text } of letters) {
		assert.match(text, /^Hola:/);
		assert.doesNotMatch(`${subject} ${text}`, /\b(the|your|you|is|and)\b/i);
	}
	const told = sqlite.prepare("SELECT subject, text FROM alerts").all() as { subject: string; text: string }[];
	const logged = sqlite.prepare("SELECT what FROM changes").all() as { what: string }[];
	assert.ok(told.length > 0 && logged.length > 0);
	assert.doesNotMatch(JSON.stringify([told, logged]).replace("Español", ""), /[¿¡áéíóúñ]/);
});

test("a site's language is one there is", async () => {
	const { db, site } = await setUp();
	assert.equal((await everything(db)).sites[0].language, "en");
	await assert.rejects(() => add(db, "sites", { language: "tlh" }, site), Problem);
	await add(db, "sites", { language: "ar" }, site);
	assert.equal((await everything(db)).sites[0].language, "ar");
});
