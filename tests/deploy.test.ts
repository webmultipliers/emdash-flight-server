/** The Deploy button reads wrangler.jsonc, and the server is deployed from cloudflare.config.ts. The two have to agree. */

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const wrangler = JSON.parse(read("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, ""));
const config = read("cloudflare.config.ts");
const pack = JSON.parse(read("package.json"));

test("the Deploy button asks for a setup code, and never suggests one", () => {
	assert.match(read(".dev.vars.example"), /^SETUP_CODE=$/m);
	assert.ok(pack.cloudflare.bindings.SETUP_CODE.description);
});

test("the Deploy button's file makes no databases or storage of its own", () => {
	const known = [
		"$schema",
		"name",
		"compatibility_date",
		"compatibility_flags",
		"previews",
		"main",
		"base_dir",
		"assets",
		"no_bundle",
		"find_additional_modules",
		"rules",
	];
	assert.deepEqual(
		Object.keys(wrangler).filter((key) => !known.includes(key)),
		[],
	);
	assert.deepEqual(wrangler.previews, {});
});

test("both name the same Worker and the same runtime", () => {
	assert.ok(config.includes(`|| "${wrangler.name}"`));
	assert.ok(config.includes(`compatibilityDate: "${wrangler.compatibility_date}"`));
	assert.ok(config.includes(`compatibilityFlags: ${JSON.stringify(wrangler.compatibility_flags)}`));
});

test("the Worker and what it is bound to keep their names, because a deploy to another one starts empty", () => {
	assert.equal(wrangler.name, "emdash-flight-server");
	assert.match(config, /\bDB: !isPreview && bindings\.d1\(\),/);
	assert.match(config, /\bFLIGHT_DB: !isPreview && bindings\.d1\(\),/);
	assert.match(config, /\bMEDIA: !isPreview && bindings\.r2\(\),/);
	assert.match(config, /\bSESSION: !isPreview && bindings\.kv\(\),/);
	assert.match(config, /\bEmDashRoom: exports\.durableObject\(/);
});

test("a deploy goes through cf, with --force", () => {
	assert.match(pack.scripts.deploy, /cf deploy --prebuilt --force$/);
	assert.doesNotMatch(pack.scripts.deploy, /wrangler/);
});

test("a workflow names each action by its commit, because its owner can move a tag", () => {
	const folder = ".github/workflows/";
	for (const name of readdirSync(new URL(`../${folder}`, import.meta.url)))
		for (const [, action] of read(folder + name).matchAll(/uses:\s*(.+)/g)) assert.match(action, /^[\w/-]+@[a-f0-9]{40} # v\d+\.\d+\.\d+$/, name);
});

test("the commands that the workflows of copies run keep their names, because an update can't change a workflow", () => {
	for (const name of ["lint", "test", "typecheck"]) assert.ok(pack.scripts[name], name);
	const workflow = read(".github/workflows/checks.yml");
	for (const [, name] of workflow.matchAll(/run: pnpm (?!install|exec)(\S+)/g)) assert.ok(pack.scripts[name], name);
});

test("a new server has no queue, and one that names its queue listens to it", async () => {
	const { default: made } = (await import("../cloudflare.config.ts")) as { default: unknown };
	const listens = (isPreview: boolean) => {
		const { worker } = (made as (context: object) => { worker: { triggers?: { type: string; name?: string }[] } })({ isPreview });
		return (worker.triggers ?? []).filter((one) => one.type === "queue").map((one) => one.name);
	};
	const before = process.env.EMAIL_QUEUE;
	try {
		delete process.env.EMAIL_QUEUE;
		assert.deepEqual(listens(false), []);
		process.env.EMAIL_QUEUE = "ad-server-emails";
		assert.deepEqual(listens(false), ["ad-server-emails"]);
		assert.deepEqual(listens(true), []);
	} finally {
		if (before === undefined) delete process.env.EMAIL_QUEUE;
		else process.env.EMAIL_QUEUE = before;
	}
});
