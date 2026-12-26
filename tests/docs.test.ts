/** The documents: their links lead somewhere, and each one can be found from the README and in the guide. */

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";

const ROOT = new URL("..", import.meta.url).pathname;
const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const guides = readdirSync(join(ROOT, "docs"))
	.filter((name) => name.endsWith(".md"))
	.map((name) => `docs/${name}`);
const rules = readdirSync(join(ROOT, ".agents/rules")).map((name) => `.agents/rules/${name}`);
const documents = ["README.md", "CHANGELOG.md", "CONTRIBUTING.md", "SECURITY.md", "AGENTS.md", ".agents/files.md", ...rules, ...guides];
const withoutCode = (text: string): string => text.replace(/^\s*```.*?^\s*```/gms, "");

/** The addresses of a document's titles, as GitHub makes them. */
const anchors = (path: string): string[] =>
	[...withoutCode(read(path)).matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
		title
			.toLowerCase()
			.replace(/[^\p{L}\p{N}\s_-]/gu, "")
			.replaceAll(" ", "-"),
	);

test("every link between the documents leads somewhere", () => {
	const ours = /^https:\/\/github\.com\/webmultipliers\/emdash-flight-server\/(?:blob|tree)\/main\//;
	for (const from of documents)
		for (const [, link] of withoutCode(read(from)).matchAll(/\]\(([^)\s]+)\)/g)) {
			if (/^(?:https?|mailto):/.test(link) && !ours.test(link)) continue;
			const [path, at] = link.replace(ours, "/").split("#");
			const to = path === "" ? from : path.startsWith("/") ? path.slice(1) : normalize(join(dirname(from), path));
			assert.ok(existsSync(join(ROOT, to)), `${from} links to ${link}, which isn’t there`);
			if (at) assert.ok(anchors(to).includes(at), `${from} links to ${link}, and ${to} has no such title`);
		}
});

test("each guide is in the README’s table, and has a name in the guide a server shows", () => {
	const names = /const NAMES[^{]*\{([^}]*)\}/.exec(read("src/docs.ts"))?.[1] ?? "";
	for (const path of guides) {
		assert.ok(read("README.md").includes(`(${path})`), path);
		assert.match(names, new RegExp(`^\\t"?${path.slice("docs/".length, -".md".length)}"?: `, "m"), path);
	}
});

test("the pages the admin and the guide open are there", () => {
	const linked = ["src/flight/handbook.ts", ...readdirSync(join(ROOT, "src/flight/screens")).map((name) => `src/flight/screens/${name}`)];
	for (const from of linked)
		for (const [, name, at] of read(from).matchAll(/(?:\/guide\/docs|blob\/main\/docs)\/([a-z]+)(?:\.md)?(?:#([a-z-]+))?/g)) {
			const path = name === "readme" ? "README.md" : `docs/${name}.md`;
			assert.ok(guides.includes(path) || name === "readme", `${from}: ${name}`);
			if (at) assert.ok(anchors(path).includes(at), `${from}: ${name}#${at}`);
		}
});
