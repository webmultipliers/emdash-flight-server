import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";

import { describe, install, isAutomatic, notesBetween, prepare, propose, ripe, waitsFor } from "../scripts/update.mjs";
import { screen } from "../src/flight/screens.ts";
import { load } from "../src/flight/store.ts";
import { checkForUpdate, isNewer, momentBefore, newerVersion, noteVersion, UPSTREAM, VERSION, versionsRun } from "../src/flight/updates.ts";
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
	/** Where GitHub's redirects ended. */
	const answer = (url = "") => (async () => ({ url })) as unknown as typeof fetch;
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

test("the server remembers when a version first ran, and says how to go back", async () => {
	const sqlite = new DatabaseSync(":memory:");
	// Each start of a Worker has its own handle on the database.
	const note = (at: number, version: string, automatic = false) => noteVersion(d1(sqlite), at, version, automatic);
	const db = d1(sqlite);
	const mails = () => sqlite.prepare("SELECT subject FROM alerts").all() as { subject: string }[];
	await note(NOW - 900, "0.1.0", true);
	await note(NOW - 800, "0.1.0", true);
	assert.deepEqual(await versionsRun(db), [{ version: "0.1.0", at: NOW - 900 }]);
	assert.equal(mails().length, 0, "a new server wasn't updated");
	await note(NOW - 600, "0.2.0", true);
	assert.deepEqual(
		mails().map((one) => one.subject),
		["Your ad server was updated to 0.2.0"],
	);
	await note(NOW - 60, "0.3.0");
	assert.equal(mails().length, 1, "who merged it knows");
	const ran = await versionsRun(db);
	assert.deepEqual(
		ran.map((one) => one.version),
		["0.3.0", "0.2.0", "0.1.0"],
	);
	assert.equal(Date.parse(momentBefore(ran[0])) / 1000, NOW - 360);

	const all = await load(db);
	const draw = (view: "overview" | "backup", now = NOW, list = ran) =>
		JSON.stringify(screen({ view }, all, { changes: [], days: [], images: [], ran: list }, "https://flight.example", now));
	assert.match(draw("overview"), /updated to 0\.3\.0[\s\S]*ran 0\.2\.0 before/);
	assert.doesNotMatch(draw("overview", NOW + 8 * 86400), /was updated/);
	assert.doesNotMatch(draw("overview", NOW, [ran[1], ran[0]]), /was updated/, "going back is no update");
	assert.ok(draw("backup").includes(momentBefore(ran[0])));
	assert.ok(!draw("backup").includes(momentBefore(ran[2])));
	assert.doesNotMatch(draw("backup", NOW, [ran[2]]), /To undo it/);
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

/** GitHub's API for one repository, with the answers a test gives it. */
async function pretend() {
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
	return { asked, answers, github };
}

test("a workflow offers an update once, with what it can't do itself", async () => {
	const { root, git, source, copy } = repositories({ "config.ts": "one\ntwo\nthree\nfour\nfive\n6\n" });
	const { asked, answers, github } = await pretend();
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
		answers["GET /issues"] = [200, [{ title: "Update EmDash Flight Server to 1.1.0", html_url: "issue", state: "open", number: 7 }]];
		assert.deepEqual(await propose(update, options), { url: "issue", isNew: false, isOpen: true, issue: 7 });
		assert.equal(sent("/issues").length, 1);
		assert.equal(sent("/actions/workflows/checks.yml/dispatches").length, 1);

		// Once workflows may, the pull request comes, as a draft while it needs a decision.
		answers["POST /pulls"] = [201, { html_url: "pull" }];
		assert.deepEqual(await propose(update, options), { url: "pull", isNew: true });
		const made = sent("/pulls").at(-1);
		assert.equal(made?.draft, true);
		assert.match(String(made?.body), /- `config\.ts`[\s\S]*- `\.github\/workflows\/more\.yml`[\s\S]*The second\./);

		// Open or closed, it isn't offered again.
		answers["GET /pulls"] = [200, [{ html_url: "pull", state: "closed" }]];
		const before = sent("/pulls").length;
		assert.deepEqual(await propose(update, options), { url: "pull", isNew: false, isOpen: false });
		assert.equal(sent("/pulls").length, before);
	});
	github.close();
	rmSync(root, { recursive: true });
});

test("only a release that is a few days old and wasn't withdrawn installs by itself", () => {
	const now = Date.parse("2027-01-10T10:37:00Z");
	const release = (tag_name: string, published_at: string, more = {}) => ({ tag_name, published_at, draft: false, prerelease: false, ...more });
	const releases = [
		release("v1.3.0", "2027-01-08T00:00:00Z"),
		release("v1.2.0", "2027-01-05T00:00:00Z", { prerelease: true }),
		release("v1.1.0", "2027-01-04T00:00:00Z"),
	];
	assert.deepEqual(ripe(releases, now), ["1.1.0"]);
	const update = { current: "1.0.0", latest: "1.1.0", conflicts: [], notes: "- After updating: if you use Claude, switch it off and on." };
	assert.equal(waitsFor(update), "");
	assert.match(waitsFor({ ...update, notes: "## 1.1.0\n\n- **By hand:** add a domain." }), /by hand/);
	assert.match(waitsFor({ ...update, latest: "2.0.0" }), /big step/);
	assert.match(waitsFor({ ...update, conflicts: ["config.ts"] }), /same lines/);
});

test("a copy that wants it has an update merged, once its checks passed", async () => {
	const { root, git, source, copy } = repositories({ "ours.ts": "ours\n", "updates.json": '{ "automatic": true }\n' });
	const { asked, answers, github } = await pretend();
	const options = {
		repository: "someone/ads",
		token: "test",
		onto: "main",
		automatic: true,
		api: `http://127.0.0.1:${(github.address() as AddressInfo).port}`,
	};
	const merges = () => asked.filter((one) => one.path === "/merges").map((one) => one.body);
	try {
		await inside(copy, async () => {
			assert.equal(isAutomatic(), true);
			assert.equal(prepare({ source, only: () => false }), null);
			const update = prepare({ source, keepWorkflows: true, only: (one: string) => one === "1.1.0" });
			assert.ok(update);
			assert.match(describe(update, true), /installs by itself tomorrow/);
			answers["POST /actions/workflows/checks.yml/dispatches"] = [204, null];
			answers["POST /pulls"] = [201, { html_url: "pull" }];
			await propose(update, options);

			const open = { isOpen: true };
			const runs = "GET /actions/workflows/checks.yml/runs";
			assert.match(await install(update, { isOpen: false }, options), /closed/);
			answers[runs] = [200, { workflow_runs: [] }];
			assert.match(await install(update, open, options), /never ran/);
			answers[runs] = [200, { workflow_runs: [{ conclusion: "failure", html_url: "run" }] }];
			assert.match(await install(update, open, options), /didn't pass/);
			answers[runs] = [200, { workflow_runs: [{ conclusion: null, html_url: "run" }] }];
			assert.match(await install(update, open, options), /aren't done/);
			assert.deepEqual(merges(), []);

			// The next day the same update is made again, as another commit. The one that was checked is merged.
			answers[runs] = [200, { workflow_runs: [{ conclusion: "success", html_url: "run" }] }];
			answers["POST /merges"] = [201, {}];
			assert.equal(await install({ ...update, commit: "another" }, { ...open, issue: 7 }, options), "");
			assert.deepEqual(merges(), [{ base: "main", head: update.commit, commit_message: "Update EmDash Flight Server to 1.1.0" }]);
			assert.deepEqual(asked.at(-1), { method: "PATCH", path: "/issues/7", body: { state: "closed" } });

			// What wasn't checked isn't merged: the copy moved on, or someone changed the branch.
			git("copy", "commit", "-q", "--allow-empty", "-m", "More of ours");
			assert.match(await install(update, open, options), /changed after it was proposed/);
			git("copy", "reset", "-q", "--hard", "HEAD~1");
			git("copy", "push", "-qf", "origin", `${git("copy", "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Other")}:refs/heads/${update.branch}`);
			assert.match(await install(update, open, options), /changed after it was proposed/);
			assert.equal(merges().length, 1);
		});
	} finally {
		github.close();
		rmSync(root, { recursive: true });
	}
});
