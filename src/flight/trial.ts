/**
 * The records Release 0's proof runs on, so nobody has to type them in: FreeWP
 * and this server as websites, one placement on each, and one House booking in
 * both. A migration in schema.ts, so it runs once for each database.
 *
 * It only adds what is missing: a record made by hand is left as it is. Every
 * statement is safe to run twice.
 */

const SITES = [
	{ key: "freewp", name: "FreeWP", domains: ["freewp.com", "www.freewp.com"], placement: { key: "sponsors-page", name: "Sponsors page", selector: "", position: "" } },
	{
		key: "flight-server",
		name: "Flight server",
		domains: ["freewp-flight-emdash.vinnysgreen.workers.dev"],
		placement: { key: "home-page", name: "Home page", selector: ".intro", position: "afterend" },
	},
];

const AD = {
	sponsored: "FreeWP",
	desc: "This spot is a test of FreeWP's new sponsorship server.",
	ctatext: "How sponsorship works",
	url: "https://freewp.com/disclosures/",
};
const STARTS = "2026-12-22";

/** A value as SQL text. Everything here is written above, and nothing comes from outside. */
const sql = (value: string): string => `'${value.replaceAll("'", "''")}'`;

const SPONSOR = `(SELECT id FROM sponsors WHERE name = ${sql(AD.sponsored)})`;
const CREATIVE = `(SELECT MIN(id) FROM creatives WHERE sponsor_id = ${SPONSOR} AND desc = ${sql(AD.desc)})`;
const PLACEMENTS = SITES.map(
	({ key, placement }) => `(SELECT p.id FROM placements p JOIN sites s ON s.id = p.site_id WHERE s.key = ${sql(key)} AND p.key = ${sql(placement.key)})`,
);

export const TRIAL: string[] = [
	...SITES.flatMap(({ key, name, domains, placement }) => [
		`INSERT INTO sites (key, name, domains, time_zone) VALUES (${sql(key)}, ${sql(name)}, ${sql(JSON.stringify(domains))}, 'America/New_York') ON CONFLICT DO NOTHING`,
		`INSERT INTO placements (site_id, key, name, selector, position)
			SELECT id, ${[placement.key, placement.name, placement.selector, placement.position].map(sql).join(", ")} FROM sites WHERE key = ${sql(key)}
			ON CONFLICT DO NOTHING`,
	]),
	`INSERT INTO sponsors (name) VALUES (${sql(AD.sponsored)}) ON CONFLICT DO NOTHING`,
	`INSERT INTO creatives (sponsor_id, format, sponsored, desc, ctatext, url)
		SELECT ${SPONSOR}, 'text', ${[AD.sponsored, AD.desc, AD.ctatext, AD.url].map(sql).join(", ")} WHERE ${CREATIVE} IS NULL`,
	`INSERT INTO orders (sponsor_id, kind, status, starts, ends)
		SELECT ${SPONSOR}, 'house', 'authorized', ${sql(STARTS)}, '' WHERE NOT EXISTS (SELECT 1 FROM flights WHERE creative_id = ${CREATIVE})`,
	`INSERT INTO flights (order_id, creative_id, placement_id, tier, share, starts, ends)
		SELECT COALESCE((SELECT MIN(order_id) FROM flights WHERE creative_id = ${CREATIVE}), (SELECT MAX(id) FROM orders WHERE sponsor_id = ${SPONSOR})), ${CREATIVE}, id, 'house', 1, ${sql(STARTS)}, ''
		FROM placements WHERE id IN (${PLACEMENTS.join(", ")}) AND NOT EXISTS (SELECT 1 FROM flights f WHERE f.creative_id = ${CREATIVE} AND f.placement_id = placements.id)`,
	`INSERT INTO changes (at, actor, via, record, record_id, what)
		SELECT unixepoch(), 'Flight', 'deploy', 'order', (SELECT MAX(id) FROM orders WHERE sponsor_id = ${SPONSOR}), 'Booked the Release 0 test' WHERE changes() > 0`,
];
