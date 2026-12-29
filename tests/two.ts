/** A server with two sites, for tests of who sees and changes what. */

import { save, type Values } from "../src/flight/store.ts";
import { setUp } from "./helpers.ts";
import { env } from "./platform.ts";

const { createPlugin } = await import("../src/flight/plugin.ts");

export const REAL = Math.floor(Date.now() / 1000);
export const day = (from: number) => new Date((REAL + from * 86400) * 1000).toISOString().slice(0, 10);
export const BY = { name: "ada@example.com", via: "screen" } as const;
export type Answer = { blocks: { type: string; text?: string }[]; toast?: { type: string; message: string } };

/** Two sites. Everything on the second one has SECRET in it. */
export async function two() {
	const records = await setUp();
	const { db, sqlite } = records;
	sqlite.exec(`
		CREATE TABLE media (id TEXT, storage_key TEXT, filename TEXT, mime_type TEXT, width INTEGER, height INTEGER, size INTEGER, status TEXT, created_at TEXT);
		CREATE TABLE users (id TEXT, name TEXT, email TEXT, role INTEGER, disabled INTEGER DEFAULT 0, created_at TEXT);
		INSERT INTO users (id, name, email, role) VALUES ('ada', 'Ada', 'ada@example.com', 50), ('sam', 'Sam', 'sam@example.com', 20), ('kim', '', 'kim@example.com', 10);
	`);
	const put = (table: Parameters<typeof save>[1], values: Values, id: number | null = null) => save(db, table, id, values, BY, REAL);
	// Its days are always around today, also when it is saved again.
	const orderValues = { ...records.orderValues, starts: day(-5), ends: day(20) };
	await put("orders", orderValues, records.order);
	const site = await put("sites", { name: "SECRET site", key: "other", domains: "secret.example", time_zone: "UTC" });
	const placement = await put("placements", { site_id: site, name: "SECRET spot", key: "spot" });
	const sponsor = await put("sponsors", { name: "SECRET sponsor", contact: "SECRET <boss@secret.example>", notes: "SECRET notes" });
	const creative = await put("creatives", {
		sponsor_id: sponsor,
		sponsored: "SECRET",
		desc: "SECRET words",
		ctatext: "SECRET",
		url: "https://secret.example/",
	});
	const order = await put("orders", { ...orderValues, sponsor_id: sponsor, name: "SECRET deal" });
	const flight = await put("flights", { ...records.flightValues, order_id: order, creative_id: creative, placement_id: placement });
	const mention = await put("mentions", { order_id: order, kind: "post", site_id: site, name: "SECRET post", day: day(4), creative_id: creative });
	const packaged = await put("packages", { site_id: site, name: "SECRET package", placements: [String(placement)], days: 7, amount: "10", currency: "USD" });
	const prospect = await put("prospects", { site_id: site, name: "SECRET lead", contact: "SECRET <lead@secret.example>", pitch: "SECRET pitch", next: day(0) });
	sqlite.exec(`
		INSERT INTO sponsor_requests (key, site_id, at, package, placements, pages, voice, starts, ends, currency, sponsored, website, email, "desc", ctatext, url, note, status)
			VALUES ('k', ${site}, 1, 'SECRET', '${placement}', '', 0, '${day(1)}', '${day(7)}', 'USD', 'SECRET asker', '', 'a@secret.example', 'SECRET', 'x', 'https://secret.example/', '', 'new');
		INSERT INTO waitlist (site_id, package_id, starts, ends, email, at, freed) VALUES (${site}, ${packaged}, '${day(3)}', '${day(9)}', 'wait@secret.example', 1, 1);
		INSERT INTO proposals (site_id, package_id, key, sponsor, price, ends, words, at) VALUES (${site}, ${packaged}, 'SECRET key', 'SECRET prospect', '$1', '${day(9)}', '{}', 1);
		INSERT INTO agreement_asks (order_id, site_id, publisher, sponsor, at) VALUES (${order}, ${site}, 'SECRET publisher', 'SECRET business', 1);
		INSERT INTO agreements (order_id, words, hash, deal, name, at) VALUES (${order}, '{"number":"1","site":"","publisher":"","sponsor":"","lines":[],"price":"","terms":"","says":[]}', 'SECRET hash', '', 'SECRET signer', 1);
		INSERT INTO letters (key, kind, order_id, site_id, at, address, subject, text, status, next) VALUES ('l', 'live', ${order}, ${site}, 1, 'boss@secret.example', 'SECRET subject', 'SECRET', 'draft', 0);
		INSERT INTO totals (day, placement_id, flight_id, site_id, creative_id, served) VALUES ('${day(-1)}', ${placement}, ${flight}, ${site}, ${creative}, 777777), ('${day(-1)}', ${records.placement}, ${records.flight}, ${records.site}, ${records.creative}, 5);
		INSERT INTO refused (day, site_id, flight_id, reason, refused) VALUES ('${day(-1)}', ${site}, ${flight}, 'bot', 777777);
		INSERT INTO order_changes (order_id, at, kind, voice, was, status, reply) VALUES (${order}, 1, 'share', 77, 40, 'new', 'SECRET');
		INSERT INTO ad_answers (creative_id, order_id, at, status, ad, note, reply) VALUES (${creative}, ${order}, 1, 'new', '{}', 'SECRET', '');
	`);
	Object.assign(env, { FLIGHT_DB: db, DB: db });
	const route = createPlugin().routes?.admin as unknown as { handler: (ctx: object) => Promise<Answer> };
	const as = (id: string, role: number) => {
		const send = (input: object) =>
			route.handler({ input, user: { id, role, email: `${id}@example.com` }, request: new Request("https://ads.example/_emdash/api") });
		return {
			visit: (view: string, id?: number | "new", given?: object) => send({ type: "block_action", action_id: `go:${view}`, value: { view, id, given } }),
			press: (action_id: string, value?: unknown) => send({ type: "block_action", action_id, value }),
			submit: (action_id: string, values: object = {}) => send({ type: "form_submit", action_id, values }),
		};
	};
	const job = (name: string, sites: number[] | "all" = [records.site]) =>
		as("ada", 50).submit("staff:sam", { job: name, ...(sites === "all" ? { all: true } : { sites: sites.map(String) }) });
	const theirs = {
		sites: site,
		placements: placement,
		sponsors: sponsor,
		creatives: creative,
		orders: order,
		flights: flight,
		mentions: mention,
		packages: packaged,
		prospects: prospect,
	};
	return { ...records, orderValues, theirs, ada: as("ada", 50), sam: as("sam", 20), job, put };
}
