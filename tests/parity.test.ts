import assert from "node:assert/strict";
import { test } from "node:test";

import { fields } from "../src/flight/screens/forms.ts";
import { TABLES, FIELDS } from "../src/flight/tools/shared.ts";
import { everything, setUp } from "./helpers.ts";

/** Fields of a form that a tool has under another name, because a form can't hold a list of things. */
const ELSEWHERE: Record<string, [RegExp, string][]> = {
	placements: [[/^other_sizes$/, "sizes"]],
	creatives: [
		[/^other_size$/, "size"],
		[/^card_\d_/, "cards"],
		[/^then_\d_/, "stretches"],
	],
};

test("whatever a form of the admin asks, a tool can send", async () => {
	const { db } = await setUp();
	const all = await everything(db);
	// A second site, because some fields are asked only then.
	all.sites = [...all.sites, { ...all.sites[0], id: 99, name: "Second" }];
	for (const table of TABLES) {
		const some = ["new" as const, ...(all[table] as { id: number }[]).slice(0, 1).map((one) => one.id)];
		const asked = new Set(some.flatMap((id) => fields(table, all, id, {}, "2027-01-10", []).map((one) => one.action_id)));
		assert.ok(asked.size > 3, table);
		for (const name of asked) {
			const its = ELSEWHERE[table]?.find(([which]) => which.test(name))?.[1] ?? name;
			assert.ok(Object.hasOwn(FIELDS[table], its), `The form of ${table} asks “${name}”. Add it to FIELDS (tools/shared.ts).`);
		}
	}
});
