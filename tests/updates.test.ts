import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";

import { notesBetween, prepare, propose } from "../scripts/update.mjs";
import { screen } from "../src/flight/screens.ts";
import { load } from "../src/flight/store.ts";
import { checkForUpdate, isNewer, newerVersion, UPSTREAM, VERSION } from "../src/flight/updates.ts";
import { d1, NOW } from "./helpers.ts";

test("versions compare as numbers, and only finished ones", () => {
	assert.ok(isNewer("0.10.0", "0.9.9"));
	assert.ok(isNewer("1.0.0", "0.9.9"));
	assert.ok(!isNewer("0.9.9", "0.10.0"));
	assert.ok(!isNewer("0.4.0", "0.4.0"));
	assert.ok(!isNewer("9.0.0-beta.1", "0.4.0"));
});

test("this version has its notes", () => {
	const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
	assert.equal(/^## (\S+)/m.exec(changelog)?.[1], VERSION, "the newest section of CHANGELOG.md is the version in package.json");
	assert.ok(notesBetween(changelog, "0.0.0", VERSION).length > 50);
});

test("the Overview says when there is a newer version", async () => {
	const db = d1(new DatabaseSync(":memory:"));
	const answer = (location?: string) => (async () => new Response(null, { status: 302, headers: location ? { location } : {} })) as unknown as typeof fetch;
	const at = (version: string) => `https://github.com/${UPSTREAM}/releases/tag/v${version}`;

	assert.equal(await newerVersion(db), undefined);
	await checkForUpdate(db, answer(at("99.1.0")));
	assert.equal(await newerVersion(db), "99.1.0");
	// No release, or an answer that isn't one, leaves what was known.
	await checkForUpdate(db, answer(`https://github.com/${UPSTREAM}/releases`));
	await checkForUpdate(db, answer(at("99.1.0%22onload")));
	await checkForUpdate(db, answer());
	assert.equal(await newerVersion(db), "99.1.0");

	const draw = (newer?: string) =>
		JSON.stringify(screen({ view: "overview" }, all, { changes: [], days: [], images: [], newer }, "https://flight.example", NOW));
	const all = await load(db);
	assert.match(draw("99.1.0"), /Version 99\.1\.0 is available/);
	assert.doesNotMatch(draw(), /is available/);

	await checkForUpdate(db, answer(at(VERSION)));
	assert.equal(await newerVersion(db), undefined);
});

/** The template with two releases, and a copy made from the first: one commit, no shared history, its own changes. */
function repositories(own: Record<string, string>) {
	const root = mkdtempSync(join(tmpdir(), "flight-update-"));
	const git = (where: string, ...args: string[]) =>
		execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: join(root, where), encoding: "utf8" }).trim();
	const commit = (where: string, files: Record<string, string | null>, message: string) => {
		for (const [name, text] of Object.entries(files)) {
			const path = join(root, where, name);
			mkdirSync(dirname(path), { recursive: true });
			if (text === null) rmSync(path);
			else writeFileSync(path, text);
		}
		git(where, "add", "-A");
		git(where, "commit", "-qm", message);
	};
	const first = {
		"package.json": '{\n\t"name": "flight",\n\t"private": true,\n\t"type": "module",\n\t"version": "1.0.0"\n}\n',
		"CHANGELOG.md": "# Changelog\n\n## 1.0.0\n\nThe first.\n",
		"config.ts": "one\ntwo\nthree\nfour\nfive\nsix\n",
		"old.ts": "goes away\n",
		".github/workflows/checks.yml": "first checks\n",
	};
	for (const name of ["template", "copy", "origin"]) mkdirSync(join(root, name));
	git("template", "init", "-qb", "main");
	commit("template", first, "First");
	git("template", "tag", "v1.0.0");
	commit(
		"template",
		{
			"package.json": first["package.json"].replace("1.0.0", "1.1.0"),
			"CHANGELOG.md": "# Changelog\n\n## 1.1.0\n\nThe second.\n\n## 1.0.0\n\nThe first.\n",
			"config.ts": first["config.ts"].replace("six", "SIX"),
			"old.ts": null,
			"new.ts": "new\n",
			".github/workflows/checks.yml": "second checks\n",
			".github/workflows/more.yml": "more\n",
		},
		"Second",
	);
	git("template", "tag", "v1.1.0");
	git("template", "tag", "v2.0.0-beta.1");

	git("origin", "init", "-q", "--bare", "-b", "main");
	git("copy", "init", "-qb", "main");
	git("copy", "remote", "add", "origin", join(root, "origin"));
	commit("copy", first, "Copy of the template");
	commit("copy", own, "Our own changes");
	git("copy", "push", "-q", "origin", "main");
	return { root, git, source: join(root, "template"), copy: join(root, "copy") };
}

/** Run in the copy, as its owner or its workflow would. */
async function inside<T>(folder: string, work: () => T | Promise<T>): Promise<T> {
	const [before, names] = [process.cwd(), ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"]];
	for (const name of names) process.env[name] = "test@example.com";
	process.chdir(folder);
	try {
		return await work();
	} finally {
		process.chdir(before);
		for (const name of names) delete process.env[name];
	}
}

test("an update keeps the copy's own changes", async () => {
	const { root, git, source, copy } = repositories({ "config.ts": "ONE\ntwo\nthree\nfour\nfive\nsix\n", "ours.ts": "ours\n" });
	await inside(copy, () => {
		const update = prepare({ source });
		assert.ok(update);
		assert.deepEqual([update.current, update.latest, update.conflicts], ["1.0.0", "1.1.0", []]);
		assert.equal(update.notes, "## 1.1.0\n\nThe second.");
		const file = (name: string) => git("copy", "show", `${update.commit}:${name}`);
		assert.equal(file("config.ts"), "ONE\ntwo\nthree\nfour\nfive\nSIX");
		assert.equal(file("ours.ts"), "ours");
		assert.equal(file(".github/workflows/checks.yml"), "second checks");
		assert.deepEqual(git("copy", "ls-tree", "-r", "--name-only", update.commit).split("\n").sort(), [
			".github/workflows/checks.yml",
			".github/workflows/more.yml",
			"CHANGELOG.md",
			"config.ts",
			"new.ts",
			"ours.ts",
			"package.json",
		]);
		// The copy itself is as it was, with none of the template's tags.
		assert.equal(git("copy", "status", "--porcelain"), "");
		assert.equal(git("copy", "tag"), "");

		// Once merged, there is nothing more to do.
		git("copy", "merge", "-q", "--ff-only", update.commit);
		assert.equal(prepare({ source }), null);
	});
	rmSync(root, { recursive: true });
});

test("a version that was never released is said so", async () => {
	const { root, source, copy } = repositories({ "package.json": '{ "version": "0.9.0" }\n' });
	await inside(copy, () => assert.throws(() => prepare({ source }), /0\.9\.0, which was never released/));
	rmSync(root, { recursive: true });
});

test("a workflow offers an update once, with what it can't do itself", async () => {
	const { root, git, source, copy } = repositories({ "config.ts": "one\ntwo\nthree\nfour\nfive\n6\n" });
	const asked: { method?: string; path?: string; body: Record<string, unknown> }[] = [];
	const answers: Record<string, [number, unknown]> = {};
	const github = createServer(async (request, response) => {
		let text = "";
		for await (const chunk of request) text += chunk;
		const path = request.url?.split("?")[0].replace("/repos/someone/ads", "");
		asked.push({ method: request.method, path, body: text ? JSON.parse(text) : {} });
		const [status, body] = answers[`${request.method} ${path}`] ?? [200, []];
		response.writeHead(status).end(status === 204 ? undefined : JSON.stringify(body));
	}).listen(0);
	await new Promise((done) => github.once("listening", done));
	const options = {
		repository: "someone/ads",
		token: "test",
		onto: "main",
		api: `http://127.0.0.1:${(github.address() as AddressInfo).port}`,
		site: "https://github.com",
	};
	const sent = (path: string) => asked.filter((one) => one.method === "POST" && one.path === path).map((one) => one.body);

	await inside(copy, async () => {
		const update = prepare({ source, keepWorkflows: true });
		assert.ok(update);
		assert.deepEqual(update.conflicts, ["config.ts"]);
		assert.deepEqual(update.workflows, [".github/workflows/checks.yml", ".github/workflows/more.yml"]);
		assert.equal(git("copy", "diff", "--name-only", "HEAD", update.commit, "--", ".github"), "");
		assert.match(git("copy", "show", `${update.commit}:config.ts`), /<<<<<<< /);

		// A new repository: workflows may not open pull requests, so an issue has the link.
		answers["POST /actions/workflows/checks.yml/dispatches"] = [204, null];
		answers["POST /pulls"] = [403, { message: "GitHub Actions is not permitted to create or approve pull requests." }];
		answers["POST /issues"] = [201, { html_url: "issue" }];
		assert.deepEqual(await propose(update, options), { url: "issue", isNew: true });
		assert.equal(git("origin", "rev-parse", "flight-update-v1.1.0"), update.commit);
		assert.deepEqual(sent("/actions/workflows/checks.yml/dispatches"), [{ ref: "flight-update-v1.1.0" }]);
		assert.match(String(sent("/issues")[0].body), /compare\/main\.\.\.flight-update-v1\.1\.0\?expand=1/);

		// The next day: the issue is there, so nothing new.
		answers["GET /issues"] = [200, [{ title: "Update FreeWP Flight to 1.1.0", html_url: "issue" }]];
		assert.deepEqual(await propose(update, options), { url: "issue", isNew: false });
		assert.equal(sent("/issues").length, 1);
		assert.equal(sent("/actions/workflows/checks.yml/dispatches").length, 1);

		// Once workflows may, the pull request comes, as a draft while it needs a decision.
		answers["POST /pulls"] = [201, { html_url: "pull" }];
		assert.deepEqual(await propose(update, options), { url: "pull", isNew: true });
		const made = sent("/pulls").at(-1);
		assert.equal(made?.draft, true);
		assert.match(String(made?.body), /- `config\.ts`[\s\S]*- `\.github\/workflows\/more\.yml`[\s\S]*The second\./);

		// Open or closed, it isn't offered again.
		answers["GET /pulls"] = [200, [{ html_url: "pull" }]];
		const before = sent("/pulls").length;
		assert.deepEqual(await propose(update, options), { url: "pull", isNew: false });
		assert.equal(sent("/pulls").length, before);
	});
	github.close();
	rmSync(root, { recursive: true });
});
