/** That no file of the code is left out of the tests. What Node says of coverage is only about files that were loaded, so one that no test loads would go unseen. */

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const ROOT = new URL("../", import.meta.url);
/** What runs only in what the build makes, with what tries it instead. */
const ELSEWHERE: Record<string, string> = {
	"src/live.config.ts": "EmDash's own line, which Astro reads as it builds",
	"src/docs.ts": "it reads the guide's pages as Astro builds them: tests/platform.ts has one in its place, and the build in checks.yml makes them",
};

/** The files that a file loads, also later and as text. What it only has the types of isn't loaded. */
function loads(file: URL): URL[] {
	const text = readFileSync(file, "utf8")
		.replace(/^\s*(?:\/?\*|\/\/).*$/gm, "")
		.replace(/^(?:import|export) type\b[^;]*;/gm, "");
	return [...text.matchAll(/(?:from|import|import\(|new URL\()\s*["'](\.{1,2}\/[^"'?]+)/g)].map(([, name]) => new URL(name, file));
}

test("every file of the code is loaded by a test", () => {
	const seen = new Set<string>();
	const follow = (file: URL) => {
		const name = file.href.slice(ROOT.href.length);
		if (seen.has(name) || Object.hasOwn(ELSEWHERE, name) || !/\.(?:ts|tsx|js|mjs)$/.test(name) || !existsSync(file) || statSync(file).isDirectory()) return;
		seen.add(name);
		for (const one of loads(file)) follow(one);
	};
	for (const name of readdirSync(new URL("tests", ROOT))) if (name.endsWith(".test.ts")) follow(new URL(`tests/${name}`, ROOT));
	const all = readdirSync(new URL("src", ROOT), { recursive: true, encoding: "utf8" })
		.map((name) => `src/${name.replaceAll("\\", "/")}`)
		.filter((name) => /\.(?:ts|tsx|js)$/.test(name) && !name.endsWith(".d.ts"));
	const decoded = new Set([...seen].map(decodeURIComponent));
	assert.deepEqual(
		all.filter((name) => !decoded.has(name) && !Object.hasOwn(ELSEWHERE, name)),
		[],
		"no test loads these files",
	);
	for (const name of Object.keys(ELSEWHERE)) assert.ok(all.includes(name), `${name} is gone, so it needs no reason here`);
});
