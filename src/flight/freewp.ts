/**
 * What the FreeWP Flight plugin held on freewp.com on December 22, 2026, so
 * nobody has to type it again: its three zones, the pages its flights can aim
 * at, and its one booking, a test. A migration in schema.ts, so it runs once
 * for each database, and only where FreeWP is a site.
 *
 * The placements start turned off. The plugin still fills those spots on
 * FreeWP; each is turned on here when it moves. The plugin's counts stay in
 * the plugin.
 */

import type { Page } from "./pages.ts";
import { sql } from "./sql.ts";

const CATEGORIES = [
	"Accessibility", "Admin", "Advertising", "AI", "Analytics", "Building", "Commerce", "Compliance", "Design", "Development", "Email",
	"Events", "Forms", "Hosting", "Local", "Media", "Performance", "Resources", "Security", "SEO", "Users", "Writing",
];

const PAGES: Page[] = [
	{ key: "page:home", name: "Home page" },
	{ key: "page:offers", name: "All offers" },
	{ key: "type:category", name: "Every category page" },
	...CATEGORIES.map((name) => ({ key: `category:${name.toLowerCase()}`, name })),
];

const PLACEMENTS = [
	{ key: "category-header", name: "Category page header" },
	{ key: "home-list", name: "Home list" },
	{ key: "category-list", name: "Category page list" },
];

const SITE = "(SELECT id FROM sites WHERE key = 'freewp')";
const SPONSOR = "(SELECT id FROM sponsors WHERE name = 'FreeWP')";
const ORDER = "(SELECT id FROM orders WHERE reference = 'TEST-0001')";
const AD = ["Sponsor FreeWP", "FreeWP", "Reach people choosing WordPress tools in this category. A short, labeled message here, with no cookies or tracking.", "Sponsor FreeWP", "https://freewp.com/sponsors/"];
const CREATIVE = `(SELECT MAX(id) FROM creatives WHERE sponsor_id = ${SPONSOR} AND name = ${sql(AD[0])})`;

export const FREEWP: string[] = [
	`UPDATE sites SET pages = ${sql(JSON.stringify(PAGES))} WHERE key = 'freewp' AND pages = '[]'`,
	...PLACEMENTS.map(({ key, name }) => `INSERT INTO placements (site_id, key, name, selector, position, enabled) SELECT id, ${sql(key)}, ${sql(name)}, '', '', 0 FROM sites WHERE key = 'freewp' ON CONFLICT DO NOTHING`),
	`INSERT INTO sponsors (name) SELECT 'FreeWP' WHERE ${SITE} IS NOT NULL ON CONFLICT DO NOTHING`,
	`INSERT INTO creatives (sponsor_id, format, name, sponsored, desc, ctatext, url) SELECT ${SPONSOR}, 'text', ${AD.map(sql).join(", ")} WHERE ${SITE} IS NOT NULL`,
	`INSERT INTO orders (sponsor_id, name, kind, status, starts, ends, amount, currency, reference)
		SELECT ${SPONSOR}, 'Test order from the plugin', 'house', 'authorized', '2026-12-19', '2027-01-18', 10000, 'USD', 'TEST-0001' WHERE ${SITE} IS NOT NULL`,
	`INSERT INTO flights (order_id, creative_id, placement_id, tier, share, starts, ends)
		SELECT ${ORDER}, ${CREATIVE}, id, 'house', 1, '2026-12-19', '' FROM placements WHERE site_id = ${SITE} AND key = 'category-header'`,
	`INSERT INTO changes (at, actor, via, record, record_id, what)
		SELECT unixepoch(), 'Flight', 'deploy', 'order', ${ORDER}, 'Brought over from the FreeWP Flight plugin' WHERE ${ORDER} IS NOT NULL`,
];
