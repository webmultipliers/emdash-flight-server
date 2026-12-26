import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";

import { getCoreMigrationIdentity } from "emdash/migrations";

import { daily, describe, install, lookIn, mode, notesBetween, prepare, propose, ripe, waitsFor } from "../scripts/update.mjs";
import { answer } from "../scripts/version.mjs";
import { repair } from "../src/flight/repairs.ts";
import { screen } from "../src/flight/screens.ts";
import { update } from "../src/flight/screens/overview.ts";
import { version as versions } from "../src/flight/screens/version.ts";
import {
	type Ask,
	askedIn,
	BACK_TO,
	checkForUpdate,
	isNewer,
	momentBefore,
	newerVersion,
	newsOf,
	noteVersion,
	titleFor,
	UPSTREAM,
	VERSION,
	versionsRun,
} from "../src/flight/updates.ts";
import { everything, d1, NOW, setUp } from "./helpers.ts";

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
	const answer = (url = "") =>
		(async (asked: string) =>
			asked.endsWith("/v99.1.0/CHANGELOG.md")
				? new Response(`# Changelog\n\n## 99.1.0\n\n- **Security:** A hole is closed.\n\n## 99.0.0\n\n- Older.\n\n## ${VERSION}\n\n- This one.\n`)
				: { url }) as unknown as typeof fetch;
	const at = (version: string) => `https://github.com/${UPSTREAM}/releases/tag/v${version}`;

	assert.equal(await newerVersion(db), undefined);
	await checkForUpdate(db, answer(at("99.1.0")));
	assert.equal(await newerVersion(db), "99.1.0");
	// No release, or an answer that isn't one, leaves what was known.
	await checkForUpdate(db, answer(`https://github.com/${UPSTREAM}/releases`));
	await checkForUpdate(db, answer(at("99.1.0%22onload")));
	await checkForUpdate(db, answer());
	assert.equal(await newerVersion(db), "99.1.0");

	const news = await newsOf(db);
	assert.deepEqual(news, [
		{ version: "99.1.0", text: "- **Security:** A hole is closed." },
		{ version: "99.0.0", text: "- Older." },
	]);

	const all = await everything(db);
	const draw = (news: { version: string; text: string }[]) =>
		JSON.stringify(screen({ view: "overview" }, all, { changes: [], days: [], images: [], news }, "https://flight.example", NOW));
	assert.match(draw(news), /Version 99\.1\.0 is available, with a security fix/);
	assert.match(draw(news.slice(1)), /Version 99\.0\.0 is available"/);
	assert.doesNotMatch(draw([]), /is available/);
	assert.equal(update(news.slice(1), "stay").length, 0, "someone who stays isn't told of each version");
	assert.ok(update(news, "stay").length > 0, "but of a security fix");

	await checkForUpdate(db, answer(at(VERSION)));
	assert.equal(await newerVersion(db), undefined);
	assert.deepEqual(await newsOf(db), []);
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

	const all = await everything(db);
	const draw = (view: "overview" | "version", now = NOW, list = ran, toolsOff = false) =>
		JSON.stringify(screen({ view }, all, { changes: [], days: [], images: [], ran: list, toolsOff }, "https://flight.example", now));
	assert.match(draw("overview", NOW, ran, true), /can’t use this server until you allow it[\s\S]*flight\.example\/_emdash\/admin\/plugins-manager/);
	assert.doesNotMatch(draw("overview"), /until you allow it/);
	assert.match(draw("overview"), /updated to 0\.3\.0[\s\S]*ran 0\.2\.0 before/);
	assert.doesNotMatch(draw("overview", NOW + 8 * 86400), /was updated/);
	assert.doesNotMatch(draw("overview", NOW, [ran[1], ran[0]]), /was updated/, "going back is no update");
	assert.ok(draw("version").includes(momentBefore(ran[0])));
	assert.ok(!draw("version").includes(momentBefore(ran[2])));
	assert.doesNotMatch(draw("version", NOW, [ran[2]]), /The moment before it/);
});

test("what old records need is tried again until it is done, and one that fails stops no other", async () => {
	const { db, sqlite } = await setUp();
	const due = () => JSON.parse(String(sqlite.prepare("SELECT value FROM meta WHERE key = 'repairs'").get()?.value)) as string[];
	sqlite.exec(
		"INSERT INTO letters (key, kind, site_id, at, address, subject, text, status, next, error) VALUES ('x', 'live', 1, 1, '', '', '', 'failed', 1, 'No ada@a.example')",
	);
	sqlite.exec("ALTER TABLE emails RENAME TO emails_away");
	await assert.rejects(noteVersion(db, NOW, "99.0.0"), /emails/);
	assert.deepEqual(due(), ["codes"]);
	assert.equal(sqlite.prepare("SELECT error FROM letters").get()?.error, "");
	await assert.rejects(repair(db), /emails/);
	sqlite.exec("ALTER TABLE emails_away RENAME TO emails");
	await repair(db);
	assert.deepEqual(due(), []);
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

test("a copy with another name gets each release without a conflict, and nothing that only an AI app needs holds one back", async () => {
	const theirs = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as Record<string, unknown>;
	const keys = Object.keys(theirs);
	assert.ok(Math.abs(keys.indexOf("version") - keys.indexOf("name")) > 1, "a line between them, or Git takes both for one change");
	const { root, git, source, copy } = repositories({
		"package.json": '{\n\t"name": "our-ads",\n\t"private": true,\n\t"type": "module",\n\t"version": "1.0.0"\n}\n',
	});
	await inside(copy, () => {
		const update = prepare({ source });
		assert.deepEqual(update?.conflicts, []);
		assert.match(git("copy", "show", `${update?.commit}:package.json`), /"our-ads"[\s\S]*"1\.1\.0"/);
	});
	rmSync(root, { recursive: true });

	const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
	const notes = changelog.slice(changelog.indexOf(`## ${VERSION}`), changelog.indexOf("## 0.88.0"));
	assert.equal(waitsFor({ current: "0.88.0", latest: VERSION, conflicts: [], notes }), "");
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
		const [status, all] = answers[`${request.method} ${path}`] ?? [200, []];
		const page = Number(new URL(request.url ?? "", "http://github").searchParams.get("page") ?? 1);
		const body = Array.isArray(all) ? all.slice((page - 1) * 100, page * 100) : all;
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
		const again = await propose(update, options);
		assert.deepEqual([again.url, again.isNew, again.isOpen], ["pull", false, false]);
		assert.equal(sent("/pulls").length, before);
	});
	github.close();
	rmSync(root, { recursive: true });
});

/** What GitHub says of a release that this project's workflow made and that nobody can change any more. */
const BY_US = { immutable: true, author: { login: "github-actions[bot]" } };

test("only a release that is a few days old and wasn't withdrawn installs by itself", () => {
	const now = Date.parse("2027-01-10T10:37:00Z");
	const release = (tag_name: string, published_at: string, more = {}) => ({ tag_name, published_at, draft: false, prerelease: false, ...BY_US, ...more });
	const releases = [
		release("v1.3.0", "2027-01-08T00:00:00Z"),
		release("v1.2.0", "2027-01-05T00:00:00Z", { prerelease: true }),
		release("v1.1.4", "2027-01-05T00:00:00Z", { author: { login: "someone" } }),
		release("v1.1.3", "2027-01-05T00:00:00Z", { author: null }),
		release("v1.1.2", "2027-01-05T00:00:00Z", { immutable: false }),
		release("v1.1.0", "2027-01-04T00:00:00Z"),
	];
	assert.deepEqual(ripe(releases, now), ["1.1.0"]);
	const update = { current: "1.0.0", latest: "1.1.0", conflicts: [], notes: "- After updating: if an AI app works with it, switch it off and on." };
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
			assert.equal(mode(), "automatic");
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

/** GitHub as a copy's daily run sees it: pull requests that stay, checks that pass, merges that happen, and the template's releases. */
async function living(own: Record<string, string>) {
	const { root, git, source, copy } = repositories(own);
	const DAY = 86400000;
	const start = Date.parse("2027-01-10T10:37:00Z");
	const pulls: { number: number; html_url: string; state: string; title: string; ref: string }[] = [];
	const releases: ({ tag_name: string; published_at: string; prerelease: boolean; draft: boolean } & typeof BY_US)[] = [];
	const checks = { conclusion: "success" };
	const release = (version: string, day: number, text = "New.") => {
		const file = (name: string, content: string) => writeFileSync(join(source, name), content);
		file("package.json", `{\n\t"name": "flight",\n\t"private": true,\n\t"type": "module",\n\t"version": "${version}"\n}\n`);
		const before = readFileSync(join(source, "CHANGELOG.md"), "utf8").replace("# Changelog\n\n", "");
		file("CHANGELOG.md", `# Changelog\n\n## ${version}\n\n${text}\n\n${before}`);
		git("template", "commit", "-qam", version);
		git("template", "tag", `v${version}`);
		releases.unshift({ tag_name: `v${version}`, published_at: new Date(start + day * DAY).toISOString(), prerelease: false, draft: false, ...BY_US });
	};
	for (const version of ["1.1.0", "1.0.0"])
		releases.push({ tag_name: `v${version}`, published_at: new Date(start - 30 * DAY).toISOString(), prerelease: false, draft: false, ...BY_US });
	const hub = createServer(async (request, response) => {
		let text = "";
		for await (const chunk of request) text += chunk;
		const body = text ? JSON.parse(text) : {};
		const url = new URL(request.url ?? "", "http://github");
		const path = url.pathname.replace("/repos/someone/ads", "");
		const say = (status: number, answer: unknown) => response.writeHead(status).end(status === 204 ? undefined : JSON.stringify(answer));
		if (path.endsWith("/releases")) {
			const page = Number(url.searchParams.get("page"));
			return say(200, releases.slice((page - 1) * 100, page * 100));
		}
		if (path === "/pulls" && request.method === "GET") {
			return say(
				200,
				pulls.filter((one) => `someone:${one.ref}` === url.searchParams.get("head")),
			);
		}
		if (path === "/pulls") {
			const made = { number: pulls.length + 1, html_url: `pull/${pulls.length + 1}`, state: "open", title: body.title, ref: body.head };
			pulls.push(made);
			return say(201, made);
		}
		if (path === "/actions/workflows/checks.yml/dispatches") return say(204, null);
		if (path === "/actions/workflows/checks.yml/runs") return say(200, { workflow_runs: [{ conclusion: checks.conclusion, html_url: "run" }] });
		if (path === "/merges") {
			git("copy", "push", "-q", "origin", `${body.head}:refs/heads/main`);
			git("copy", "reset", "-q", "--hard", body.head);
			for (const one of pulls) if (git("origin", "rev-parse", one.ref) === body.head) one.state = "closed";
			return say(201, {});
		}
		const number = Number(/^\/issues\/(\d+)$/.exec(path)?.[1]);
		if (number && request.method === "PATCH") pulls[number - 1].state = body.state;
		return say(200, []);
	}).listen(0);
	await new Promise((done) => hub.once("listening", done));
	const options = { source, repository: "someone/ads", token: "test", onto: "main", api: `http://127.0.0.1:${(hub.address() as AddressInfo).port}` };
	return {
		root,
		git,
		pulls,
		releases,
		checks,
		release,
		/** The run of one day, a few hours after that day's release. */
		run: (day: number) => inside(copy, () => daily({ ...options, now: start + (day + 0.2) * DAY })),
		current: () => JSON.parse(git("copy", "show", "HEAD:package.json")).version as string,
		end: () => {
			hub.close();
			rmSync(root, { recursive: true });
		},
	};
}

test("a server that is gone, or that a merge never reached, is one issue until it is well", async () => {
	const { root, git, source, copy } = repositories({ "updates.json": '{ "stay": true, "address": "https://ads.example/" }\n' });
	const { github, answers, asked } = await pretend();
	const issues: { number: number; title: string; body: string; html_url: string }[] = [];
	const merged = Date.parse("2027-01-10T12:00:00Z");
	const look = async (get: () => Promise<Response>, hours = 0) => {
		answers["GET /issues"] = [200, issues];
		answers["POST /issues"] = [201, { html_url: "issue/7" }];
		asked.length = 0;
		const options = { repository: "someone/ads", token: "test", api: `http://127.0.0.1:${(github.address() as AddressInfo).port}` };
		let tries = 0;
		const said = await lookIn({
			...options,
			now: merged + hours * 3600000,
			pause: 1,
			get: ((address: string) => {
				assert.equal(address, "https://ads.example/v1/version");
				tries++;
				return get();
			}) as typeof fetch,
		});
		const made = asked.find((one) => one.method === "POST" && one.path === "/issues")?.body;
		if (made) issues.push({ number: 7, html_url: "issue/7", ...(made as { title: string; body: string }) });
		return { said, tries, made: made?.body as string | undefined };
	};
	const runs = (version: string) => async () => Response.json({ version });
	const dead = () => Promise.reject(new TypeError("fetch failed"));

	await inside(copy, async () => {
		git("copy", "fetch", "-q", source, "v1.1.0");
		assert.deepEqual(await look(runs("1.0.0")), { said: "The server answers, and runs what it should.", tries: 1, made: undefined });

		// An open one is found behind a full page of others.
		issues.push(...Array.from({ length: 100 }, (_, index) => ({ number: 100 + index, title: `Other ${index}`, body: "", html_url: "" })));
		issues.push({ number: 7, title: "Your ad server needs a look", body: "", html_url: "issue/7" });
		assert.equal((await look(runs("1.0.0"))).said, "The server is well again.");
		issues.length = 0;

		// It fails twice, and answers in the end.
		const slow = [dead, async () => new Response("", { status: 500 }), runs("1.0.0")];
		assert.equal((await look(() => (slow.shift() ?? dead)())).tries, 3);
		assert.equal(issues.length, 0);

		const gone = await look(dead);
		assert.equal(gone.tries, 3);
		assert.match(gone.made ?? "", /at https:\/\/ads\.example didn't answer.*Nothing answered there/);
		assert.deepEqual(await look(dead), { said: "The server still needs a look: issue/7", tries: 3, made: undefined });
		assert.equal((await look(runs("1.0.0"))).said, "The server is well again.");
		assert.deepEqual(asked.at(-1), { method: "PATCH", path: "/issues/7", body: { state: "closed" } });
		issues.length = 0;

		assert.match((await look(async () => new Response("<p>Parked</p>"))).made ?? "", /Something else than this ad server/);
		issues.length = 0;

		// A merge, and a server that never got it.
		const when = { ...process.env, GIT_COMMITTER_DATE: new Date(merged).toISOString() };
		const update = prepare({ source, to: "1.1.0" });
		assert.ok(update);
		execFileSync("git", ["merge", "-q", "--no-ff", "-m", "Merge the update", update.commit], { cwd: copy, env: when });
		assert.equal((await look(runs("1.0.0"), 2)).made, undefined, "it takes a while");
		assert.match((await look(runs("1.0.0"), 23.5)).made ?? "", /runs version 1\.0\.0, and this repository has 1\.1\.0 since 2027-01-10/);
		assert.match((await look(runs("1.0.0"), 48)).said, /still needs a look/);
		assert.equal((await look(runs("1.1.0"), 72)).said, "The server is well again.");
		issues.length = 0;

		// An address kept through an update, and none at all.
		assert.match(git("copy", "show", "HEAD:updates.json"), /ads\.example/);
		writeFileSync(join(copy, "updates.json"), '{ "address": "ads.example" }');
		git("copy", "commit", "-qam", "Not a whole address");
		assert.match((await look(dead)).made ?? "", /isn't a whole one/);
		writeFileSync(join(copy, "updates.json"), '{ "automatic": false }');
		git("copy", "commit", "-qam", "No address");
		assert.deepEqual(await look(dead), { said: "", tries: 0, made: undefined });
		assert.equal(asked.length, 0);
	});
	github.close();
	rmSync(root, { recursive: true });
});

test("a copy that updates by itself keeps up with a release every day", async () => {
	const it = await living({ "updates.json": '{ "automatic": true }\n' });
	try {
		const installed: number[] = [];
		for (let day = 0; day < 13; day++) {
			it.release(`1.${day + 2}.0`, day);
			if (/^Installed/.test(await it.run(day))) installed.push(day);
		}
		assert.ok(installed[0] <= 4, `the first on day ${installed[0]}`);
		for (const [index, day] of installed.entries()) if (index > 0) assert.ok(day - installed[index - 1] <= 4, `days ${installed}`);
		assert.ok(installed.at(-1)! >= 9);
		// What it has was out for three days before.
		assert.ok(Number(it.current().split(".")[1]) - 2 <= 9);
	} finally {
		it.end();
	}
});

test("an update whose checks fail doesn't keep the next one from being installed", async () => {
	const it = await living({ "updates.json": '{ "automatic": true }\n' });
	try {
		assert.match(await it.run(0), /^Proposed 1\.1\.0/);
		it.checks.conclusion = "failure";
		assert.match(await it.run(1), /1\.1\.0 waits for you\. Its checks didn't pass/);
		it.release("1.2.0", 1);
		assert.match(await it.run(5), /^Proposed 1\.2\.0/);
		it.checks.conclusion = "success";
		assert.match(await it.run(6), /^Installed 1\.2\.0/);
		assert.match(await it.run(7), /^Nothing to install/);

		// Closed means no, for that one.
		it.release("1.3.0", 8);
		assert.match(await it.run(12), /^Proposed 1\.3\.0/);
		it.pulls.at(-1)!.state = "closed";
		assert.match(await it.run(13), /1\.3\.0 waits for you\. It was closed/);
		assert.equal(it.current(), "1.2.0");
	} finally {
		it.end();
	}
});

test("a withdrawn release is offered to nobody, and what offered it before is closed", async () => {
	for (const automatic of [false, true]) {
		const it = await living({ "updates.json": `{ "automatic": ${automatic} }\n` });
		try {
			it.release("1.2.0", 0);
			assert.match(await it.run(4), /^Proposed 1\.2\.0/);
			it.releases[0].prerelease = true;
			assert.match(await it.run(5), /^Proposed 1\.1\.0/, "the one before it is still good");
			assert.deepEqual(
				it.pulls.map((one) => one.state),
				["closed", "open"],
			);
			assert.equal(it.current(), "1.0.0");
		} finally {
			it.end();
		}
	}
});

test("the list of releases is read to its end", async () => {
	const it = await living({ "updates.json": '{ "automatic": true }\n' });
	try {
		// More than one page of them in less than three days.
		for (let index = 0; index < 120; index++)
			it.releases.unshift({ tag_name: `v1.1.${index + 1}`, published_at: "2027-01-10T00:00:00Z", prerelease: false, draft: false, ...BY_US });
		assert.match(await it.run(0), /^Proposed 1\.1\.0/);
	} finally {
		it.end();
	}
});

test("a version taken back by hand stays away, whatever brought it", async () => {
	for (const automatic of [false, true]) {
		const it = await living({ "updates.json": `{ "automatic": ${automatic} }\n` });
		try {
			it.release("1.2.0", 0);
			// As the Version screen's button brings it, on a branch of its own that is deleted, and then reverted on GitHub.
			const merge = await inside(join(it.root, "copy"), () => {
				const update = prepare({ source: join(it.root, "template"), keepWorkflows: true, to: "1.2.0" });
				assert.ok(update);
				return it.git("copy", "commit-tree", update.tree, "-p", "HEAD", "-p", update.commit, "-m", "Merge");
			});
			it.git("copy", "reset", "-q", "--hard", merge);
			it.git("copy", "revert", "--no-edit", "-m", "1", "HEAD");
			it.git("copy", "push", "-q", "origin", "main");
			assert.equal(it.current(), "1.0.0");
			assert.match(await it.run(4), /^Nothing to/, "neither it nor the one before it");
			assert.deepEqual(it.pulls, []);
			it.release("1.3.0", 5);
			assert.match(await it.run(9), /^Proposed 1\.3\.0/);
		} finally {
			it.end();
		}
	}
});

test("what the Version screen asks for is read back from the title, and nothing else is", () => {
	for (const ask of [{ run: "0.40.1" }, { mode: "stay" }, { mode: "offer" }, { mode: "automatic" }] as Ask[]) assert.deepEqual(askedIn(titleFor(ask)), ask);
	for (const title of ["Flight: run version 1.0.0; rm -rf", "Flight: run version v1", "Flight: run version 1.0.0\nmore", "run version 1.0.0", "Flight:", ""])
		assert.equal(askedIn(title), null, title);
});

test("the Version screen has a button for each version, and says what one lacks", () => {
	const past = [
		{ version: "1.2.0", text: "- **Going back:** Songs don't play in an older version.\n- New." },
		{ version: "1.1.0", text: "- **Security:** A [hole](x) is closed." },
		{ version: "1.0.0", text: "- First." },
		{ version: "0.31.0", text: "- Too old." },
	];
	const news = [
		{ version: "1.4.0", text: "- Newest." },
		{ version: "1.3.0", text: "- **By hand:** Turn it on." },
	];
	const it = { version: "1.2.0", repository: "someone/ads", asks: true, isTemplate: false, past, news, ran: [{ version: "1.2.0", at: NOW }] };
	const draw = (more = {}) => JSON.stringify(versions({ ...it, ...more }));
	/** The titles its buttons give to an issue. */
	const asks = (more = {}) =>
		[...draw(more).matchAll(/https:\/\/github\.com\/someone\/ads\/issues\/new\?[^"]*/g)].map(([url]) => new URL(url).searchParams.get("title"));
	assert.deepEqual(asks(), [
		"Flight: run version 1.4.0",
		"Flight: run version 1.3.0",
		"Flight: run version 1.1.0",
		"Flight: run version 1.0.0",
		"Flight: install new versions by itself",
		"Flight: stay on this version",
	]);
	assert.ok(asks({ mode: "stay" }).includes("Flight: offer me new versions"));
	assert.match(draw(), /To do by hand: Turn it on\./);
	assert.equal(draw().match(/It has a security problem/g)?.length, 1, "only 1.0.0 lacks the fix");
	assert.match(draw(), /A hole is closed\./);
	assert.equal(draw().match(/Songs don't play/g)?.length, 2);

	// Without the workflow, a repository or a copy of its own, nothing is offered that wouldn't work.
	for (const [more, says] of [
		[{ asks: false }, /new\/main\?filename=\.github\/workflows\/version\.yml/],
		[{ repository: "" }, /doesn’t know its GitHub repository/],
		[{ repository: "", isTemplate: true }, /whatever the project merges/],
	] as const) {
		assert.deepEqual(asks(more), []);
		assert.match(draw(more), says);
	}
});

test("a server can go back as far as EmDash's own database lets it", async () => {
	assert.ok(!isNewer(BACK_TO, VERSION));
	// Each came with a kind of record that the version before it shows or counts wrong.
	for (const [version, wrong] of [
		["0.92.0", "a political ad has no label"],
		["0.86.0", "an ad for one language shows to everyone"],
		["0.83.0", "an ad is counted twice"],
		["0.72.0", "money for a change counts for its order"],
	])
		assert.ok(!isNewer(version, BACK_TO), `${BACK_TO} is offered, where ${wrong}`);
	assert.equal(
		(await getCoreMigrationIdentity()).names.at(-1),
		"102_comments_content_order_index",
		"EmDash changes its database in this version. Try the version before it on a database this one has opened. If that works, write the new name here. If not, set BACK_TO (updates.ts) to this version too.",
	);
});

test("an issue puts a copy on a version, forward and back, with its own changes", async () => {
	const own = { "config.ts": "ONE\ntwo\nthree\nfour\nfive\nsix\n", "updates.json": '{\n\t"automatic": true\n}\n' };
	const { root, git, source, copy } = repositories(own);
	const { asked, answers, github } = await pretend();
	const options = {
		repository: "someone/ads",
		token: "test",
		onto: "main",
		source,
		api: `http://127.0.0.1:${(github.address() as AddressInfo).port}`,
		look: 0.01,
		patience: 0.02,
	};
	let number = 0;
	const ask = (title: string, login = "someone") => answer({ number: ++number, title, user: { login } }, options);
	const count = (method: string, path: string) => asked.filter((one) => one.method === method && one.path === path).length;
	const file = (name: string) => git("copy", "show", `HEAD:${name}`);
	/** As GitHub would: main becomes the merge, and the next run has it. */
	const merge = () => {
		const { head } = asked.filter((one) => one.path === "/merges").at(-1)?.body as { head: string };
		git("copy", "push", "-q", "origin", `${head}:refs/heads/main`);
		git("copy", "reset", "-q", "--hard", head);
	};
	const runs = "GET /actions/workflows/checks.yml/runs";
	answers["POST /actions/workflows/checks.yml/dispatches"] = [204, null];
	answers["POST /merges"] = [201, {}];
	try {
		await inside(copy, async () => {
			// A stranger can open an issue in a public repository.
			answers["GET /collaborators/stranger/permission"] = [200, { permission: "read" }];
			assert.match(await ask("Flight: run version 1.1.0", "stranger"), /nothing was done/);
			assert.ok(asked.every((one) => one.method === "GET"));
			assert.match(await ask("Flight: run version 1.1"), /isn't one the Version screen writes/);

			// Nothing is merged unless its checks passed.
			answers[runs] = [200, { workflow_runs: [{ conclusion: "failure", html_url: "run" }] }];
			assert.match(await ask("Flight: run version 1.1.0"), /didn't pass[\s\S]*stays on 1\.0\.0/);
			answers[runs] = [200, { workflow_runs: [{ conclusion: null, html_url: "run" }] }];
			assert.match(await ask("Flight: run version 1.1.0"), /took too long/);
			assert.equal(count("POST", "/merges"), 0);

			answers[runs] = [200, { workflow_runs: [{ conclusion: "success", html_url: "run" }] }];
			assert.match(await ask("Flight: run version 1.1.0"), /Updated to 1\.1\.0/);
			merge();
			assert.equal(JSON.parse(file("package.json")).version, "1.1.0");
			assert.equal(mode(), "automatic", "the newest one goes on as before");
			assert.deepEqual(asked.at(-1), { method: "PATCH", path: `/issues/${number}`, body: { state: "closed" } });

			answers["GET /collaborators/friend/permission"] = [200, { permission: "write" }];
			assert.match(await ask("Flight: run version 1.0.0", "friend"), /Went back to 1\.0\.0[\s\S]*It stays on 1\.0\.0/);
			merge();
			assert.equal(JSON.parse(file("package.json")).version, "1.0.0");
			assert.equal(file("config.ts"), "ONE\ntwo\nthree\nfour\nfive\nsix");
			assert.equal(file("old.ts"), "goes away");
			assert.throws(() => file("new.ts"));
			assert.equal(mode(), "stay", "or it would install the newer one again");
			assert.deepEqual(JSON.parse(file("updates.json")), { automatic: true, stay: true });

			// And forward again.
			assert.match(await ask("Flight: run version 1.1.0"), /Updated/);
			merge();
			assert.equal(file("config.ts"), "ONE\ntwo\nthree\nfour\nfive\nSIX");
			assert.equal(file("updates.json"), own["updates.json"].trim());

			// Only what was released, wasn't withdrawn and isn't too old.
			assert.match(await ask("Flight: run version 1.0.5"), /never released/);
			assert.match(await ask("Flight: run version 0.31.2"), /oldest version/);
			assert.match(await ask("Flight: run version 1.1.0"), /already/);
			const releases = createServer((_, response) => response.end(JSON.stringify([{ tag_name: "v1.0.0", prerelease: true }]))).listen(0);
			await new Promise((done) => releases.once("listening", done));
			const merged = count("POST", "/merges");
			const withdrawn = { ...options, repository: "someone/ads", api: `http://127.0.0.1:${(releases.address() as AddressInfo).port}` };
			assert.match(await answer({ number: 99, title: "Flight: run version 1.0.0", user: { login: "someone" } }, withdrawn), /withdrawn/);
			releases.close();
			assert.equal(count("POST", "/merges"), merged);

			// What was merged meanwhile wasn't checked with it.
			git("copy", "push", "-q", "origin", `${git("copy", "commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Theirs")}:refs/heads/main`);
			assert.match(await ask("Flight: run version 1.0.0"), /Something else was merged/);
			assert.equal(count("POST", "/merges"), merged);
			git("copy", "push", "-qf", "origin", "HEAD:refs/heads/main");

			for (const [title, is] of [
				["Flight: stay on this version", "stay"],
				["Flight: offer me new versions", "offer"],
				["Flight: install new versions by itself", "automatic"],
			]) {
				await ask(title);
				git("copy", "fetch", "-q", "origin", "main");
				git("copy", "reset", "-q", "--hard", "FETCH_HEAD");
				assert.equal(mode(), is);
			}
			assert.equal(git("copy", "diff", "--name-only", "HEAD~3", "HEAD"), "", "back to where it was, and nothing else changed");
		});
	} finally {
		github.close();
		rmSync(root, { recursive: true });
	}
});

test("an issue says which files need a decision, and merges nothing", async () => {
	const { root, git, source, copy } = repositories({ "config.ts": "one\ntwo\nthree\nfour\nfive\n6\n" });
	const { asked, github } = await pretend();
	const api = `http://127.0.0.1:${(github.address() as AddressInfo).port}`;
	try {
		await inside(copy, async () => {
			const said = await answer(
				{ number: 4, title: "Flight: run version 1.1.0", user: { login: "someone" } },
				{ repository: "someone/ads", token: "test", onto: "main", source, api },
			);
			assert.match(said, /needs a decision[\s\S]*- `config\.ts`[\s\S]*compare\/main\.\.\.flight-version-v1\.1\.0-4/);
			assert.match(git("origin", "show", "flight-version-v1.1.0-4:config.ts"), /<<<<<<< /);
			assert.ok(!asked.some((one) => one.path === "/merges" || one.method === "PATCH"));
		});
	} finally {
		github.close();
		rmSync(root, { recursive: true });
	}
});
