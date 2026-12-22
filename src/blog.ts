/**
 * EmDash's blog template, which this server was first installed with: its two
 * content types with their sample entries, and its categories and tags. This
 * server is an ad server and has no content of its own.
 *
 * A type that holds anything besides the samples is left alone, with
 * everything in it.
 */

import { invalidateTermCache, SchemaRegistry } from "emdash";

const SAMPLES: Record<string, string[]> = {
	pages: ["about"],
	posts: [
		"building-for-the-long-term",
		"the-case-for-static",
		"learning-in-public",
		"small-tools-big-impact",
		"designing-with-constraints",
		"a-weekend-with-a-side-project",
		"notes-on-simplicity",
		"work-in-progress",
	],
};
const TAXONOMIES = ["category", "tag"];

type Tables = ConstructorParameters<typeof SchemaRegistry>[0];

/** Both name EmDash's one database: its own way of reading it, and the binding. */
export async function removeBlog(tables: Tables, db: D1Database): Promise<void> {
	const registry = new SchemaRegistry(tables);
	for (const [type, samples] of Object.entries(SAMPLES)) {
		if (!(await registry.getCollection(type))) continue;
		const own = await db.prepare(`SELECT 1 FROM ec_${type} WHERE slug IS NULL OR slug NOT IN (${samples.map(() => "?").join(", ")}) LIMIT 1`).bind(...samples).first();
		if (own) return;
		await registry.deleteCollection(type, { force: true });
	}

	const names = TAXONOMIES.map((name) => `'${name}'`).join(", ");
	if (!(await db.prepare(`SELECT 1 FROM _emdash_taxonomy_defs WHERE name IN (${names}) LIMIT 1`).first())) return;
	await db.batch([
		db.prepare(`DELETE FROM content_taxonomies WHERE taxonomy_id IN (SELECT COALESCE(translation_group, id) FROM taxonomies WHERE name IN (${names}))`),
		db.prepare(`DELETE FROM taxonomies WHERE name IN (${names})`),
		db.prepare(`DELETE FROM _emdash_taxonomy_def_groups WHERE name IN (${names})`),
		db.prepare(`DELETE FROM _emdash_taxonomy_defs WHERE name IN (${names})`),
	]);
	invalidateTermCache();
}
