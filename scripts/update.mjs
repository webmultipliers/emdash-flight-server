/**
 * Brings a later version of the template to a copy of it, as a branch.
 *
 *   pnpm run update             makes the branch here, for you to look at and push
 *   pnpm run update 0.32.0      the same with one version, also an older one
 *   pnpm run update --propose   also pushes it and opens a pull request (.github/workflows/update.yml)
 *
 * A copy shares no history with the template, so git can't merge the two by
 * itself. The version in package.json says which release the copy started
 * from: what changed between that release and the newest is merged with what
 * the copy changed since. Nothing reaches the copy's own branch until its
 * owner merges, unless updates.json says "automatic": true. Then the workflow
 * proposes a release once it is a few days old, and merges it on its next run
 * when the checks passed, nothing conflicts and there is nothing to do by hand.
 * With "stay": true nothing is proposed. scripts/version.mjs does what the
 * admin's Version screen asks for.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { between, isNewer, marked, modeOf, notesIn, tooOld, UPSTREAM } from "../src/flight/updates.ts";

const WORKFLOWS = ".github/workflows";
/** How long a release is out before it installs by itself, in days, so that a bad one can be withdrawn. */
const AGE = 3;
const SETTINGS = "updates.json";

export class Stop extends Error {}

export const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 }).trim();
const lines = (text) => text.split("\n").filter(Boolean);

/** What the changelog says about every version after one, up to another. */
export const notesBetween = (changelog, from, to) =>
	between(notesIn(changelog), from, to)
		.map((one) => `## ${one.version}\n\n${one.text}`)
		.join("\n\n");

/** What updates.json says. A copy without the file has none. */
export function settings() {
	const found = spawnSync("git", ["show", `HEAD:${SETTINGS}`], { encoding: "utf8" });
	if (found.status !== 0) return {};
	try {
		return JSON.parse(found.stdout) ?? {};
	} catch {
		throw new Stop('updates.json can\'t be read. It should say { "automatic": true } or { "automatic": false }.');
	}
}

/** What this copy does when there is a new version: "offer", "automatic" or "stay". */
export const mode = () => modeOf(settings());

/** A tree with what updates.json should say. "stay" is only in it when it is on, as copies made before it have it. */
export const withSettings = (tree, { automatic, stay }) =>
	withFile(tree, SETTINGS, `${JSON.stringify({ ...settings(), automatic, stay: stay || undefined }, null, "\t")}\n`);

/** The releases that are old enough to install by themselves. One marked as a pre-release was withdrawn. */
export function ripe(releases, now) {
	return releases
		.filter((one) => !one.draft && !one.prerelease && Date.parse(one.published_at) <= now - AGE * 86400000)
		.map((one) => one.tag_name.replace(/^v/, ""));
}

/**
 * Merge the newest release into a commit on a branch of its own. Null when there is nothing newer.
 * With `to`, that version instead, also an older one: what came after it is taken out, and the copy's own changes stay.
 * The server then stays on it, unless it is the newest, or the next look would bring the others back.
 *
 * @param {{ source?: string, keepWorkflows?: boolean, only?: (version: string, current: string) => boolean, to?: string }} options
 */
export function prepare({ source = `https://github.com/${UPSTREAM}.git`, keepWorkflows = false, only = () => true, to = "" } = {}) {
	const [major, minor] = (/(\d+)\.(\d+)/.exec(git("--version")) ?? []).slice(1).map(Number);
	if (major < 2 || (major === 2 && minor < 40)) throw new Stop("This needs Git 2.40 or later.");

	const current = JSON.parse(git("show", "HEAD:package.json")).version;
	// Kept apart from the copy's own tags.
	git("fetch", "--quiet", "--no-tags", source, "+refs/tags/v*:refs/flight/v*");
	const versions = lines(git("for-each-ref", "--format=%(refname:lstrip=2)", "refs/flight/")).map((tag) => tag.slice(1));
	const newestOf = (list) => list.reduce((best, one) => (isNewer(one, best) ? one : best), current);
	const latest = to || newestOf(versions.filter((one) => only(one, current)));
	if (latest === current) return null;
	const isBack = isNewer(current, latest);
	if (isBack && tooOld(latest)) throw new Stop(tooOld(latest));
	if (to && !versions.includes(to)) throw new Stop(`Version ${to} was never released on its own. Choose the one before or after it.`);
	if (!versions.includes(current)) {
		throw new Stop(
			`package.json says this copy is version ${current}, which was never released. Set "version" to the release it was made from, commit that, and run this again.`,
		);
	}

	const [base, next] = [`refs/flight/v${current}`, `refs/flight/v${latest}`];
	const merge = spawnSync("git", ["merge-tree", "--write-tree", "--name-only", "--no-messages", `--merge-base=${base}`, "HEAD", next], {
		encoding: "utf8",
		maxBuffer: 1 << 28,
	});
	if (merge.status !== 0 && merge.status !== 1) throw new Error(merge.stderr || "git merge-tree failed.");
	let [tree, ...conflicts] = lines(merge.stdout);

	// GitHub doesn't let a workflow change workflows, so those stay as the copy has them and the notes name them.
	let workflows = [];
	if (keepWorkflows) {
		workflows = lines(git("diff", "--name-only", "HEAD", tree, "--", WORKFLOWS));
		conflicts = conflicts.filter((file) => !file.startsWith(`${WORKFLOWS}/`));
		if (workflows.length > 0) tree = withFolderFrom("HEAD", tree, WORKFLOWS);
	}

	const stay = to !== "" && isNewer(newestOf(versions), to);
	if (to) {
		tree = withSettings(tree, { automatic: settings().automatic === true, stay });
		conflicts = conflicts.filter((file) => file !== SETTINGS);
	}

	const branch = `flight-update-v${latest}`;
	const commit = git("commit-tree", tree, "-p", "HEAD", "-m", titleOf(latest, isBack));
	const notes = isBack
		? notesBetween(git("show", `${base}:CHANGELOG.md`), latest, current)
		: notesBetween(git("show", `${next}:CHANGELOG.md`), current, latest);
	return { current, latest, isBack, stay, branch, commit, tree, conflicts, workflows, notes };
}

const titleOf = (version, isBack = false) => `${isBack ? "Go back to" : "Update"} EmDash Flight Server ${isBack ? "" : "to "}${version}`;

/** Change a tree with an index of its own, so that the copy's files and index stay as they are. */
function changed(tree, change) {
	const index = { ...process.env, GIT_INDEX_FILE: `${git("rev-parse", "--absolute-git-dir")}/flight-update-index` };
	const run = (args, input) => execFileSync("git", args, { encoding: "utf8", env: index, input }).trim();
	run(["read-tree", tree]);
	change(run);
	return run(["write-tree"]);
}

/** A tree with one folder as another commit has it. A commit without the folder takes it away. */
const withFolderFrom = (commit, tree, folder) =>
	changed(tree, (run) => {
		const now = run(["ls-files", "--", folder]);
		if (now) run(["update-index", "--force-remove", "--stdin"], `${now}\n`);
		const theirs = git("ls-tree", "-r", commit, "--", folder);
		if (theirs) run(["update-index", "--index-info"], `${theirs}\n`);
	});

/** A tree with one file saying something else. */
const withFile = (tree, path, text) =>
	changed(tree, (run) => {
		const blob = run(["hash-object", "-w", "--stdin"], text);
		run(["update-index", "--add", "--cacheinfo", `100644,${blob},${path}`]);
	});

export const list = (files) => files.map((file) => `- \`${file}\``).join("\n");

/** Why a version waits for the operator, also where updates install by themselves. Empty when it doesn't. */
export function waitsFor({ current, latest, conflicts, notes }) {
	if (conflicts.length > 0) return "You and the new version changed the same lines.";
	if (current.split(".")[0] !== latest.split(".")[0]) return "It is a big step, so read what changed first.";
	return marked(notesIn(notes), "By hand").length > 0 ? "It has something to do by hand." : "";
}

/** What the pull request says. */
export function describe(update, automatic = false) {
	const { current, latest, conflicts, workflows, notes } = update;
	const waits = waitsFor(update);
	const release = `https://github.com/${UPSTREAM}/blob/v${latest}`;
	return [
		`This brings EmDash Flight Server from ${current} to ${latest}, merged with your own changes. ${
			automatic && !waits
				? "It installs by itself tomorrow, if its checks pass. To stay on the version you have, close this. To have it now, merge it."
				: "Your server stays as it is until you merge."
		}`,
		automatic && waits && `Your updates install by themselves, but this one waits for you. ${waits}`,
		conflicts.length > 0 &&
			`**Needs a decision from you first.** You and the new version changed the same lines, or one of you deleted a file the other changed. Open these files on this branch, keep what you want and remove the \`<<<<<<<\`, \`=======\` and \`>>>>>>>\` lines:\n\n${list(conflicts)}`,
		workflows.length > 0 &&
			`**Not included:** GitHub doesn't let this workflow change workflows. To have the new ones, copy these from [version ${latest}](${release}/${WORKFLOWS}):\n\n${list(workflows)}`,
		notes,
		`Merging deploys it. If something is wrong afterwards, [how to go back](${release}/docs/updating.md#going-back) takes a minute.`,
	]
		.filter(Boolean)
		.join("\n\n");
}

/** GitHub's API for one repository. */
export function github({ repository, token, api = "https://api.github.com" }) {
	const call = async (method, path, body) => {
		const response = await fetch(`${api}/repos/${repository}${path}`, {
			method,
			headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "emdash-flight-server-update" },
			body: body && JSON.stringify(body),
		});
		const text = await response.text();
		return { ok: response.ok, status: response.status, data: text ? JSON.parse(text) : null };
	};
	const must = async (...args) => {
		const answer = await call(...args);
		if (!answer.ok) throw new Error(`GitHub answered ${answer.status} to ${args[0]} ${args[1]}: ${answer.data?.message ?? ""}`);
		return answer.data;
	};
	return { call, must };
}

/** Push the branch and open a pull request, once for each version. */
export async function propose(update, { repository, token, onto, automatic = false, api = "https://api.github.com", site = "https://github.com" }) {
	const { call, must } = github({ repository, token, api });
	const { branch, latest, conflicts } = update;
	const title = titleOf(latest);
	// Closed counts too: an owner who said no isn't asked again about the same version.
	const [before] = await must("GET", `/pulls?state=all&head=${repository.split("/")[0]}:${branch}`);
	if (before) return { url: before.html_url, isNew: false, isOpen: before.state === "open" };

	// A branch left by an earlier run may hold the owner's work, so it is never replaced.
	if (!git("ls-remote", "--heads", "origin", branch)) {
		git("push", "--quiet", "origin", `${update.commit}:refs/heads/${branch}`);
		// GitHub starts no checks for what a workflow pushes, unless it is asked to.
		const checks = await call("POST", "/actions/workflows/checks.yml/dispatches", { ref: branch });
		if (!checks.ok) console.log(`The checks didn't start (${checks.status}). Run Checks on the branch ${branch} yourself.`);
	}

	const body = describe(update, automatic);
	const made = await call("POST", "/pulls", { title, body, head: branch, base: onto, draft: conflicts.length > 0 });
	if (made.ok) return { url: made.data.html_url, isNew: true };
	// Private repositories on GitHub's free plan have no drafts.
	if (made.status === 422 && conflicts.length > 0) {
		const plain = await call("POST", "/pulls", { title: `${title} (needs a decision)`, body, head: branch, base: onto });
		if (plain.ok) return { url: plain.data.html_url, isNew: true };
	}
	if (made.status !== 403) throw new Error(`GitHub answered ${made.status} to the pull request: ${made.data?.message ?? ""}`);

	// New repositories don't let workflows open pull requests. An issue can carry the link instead.
	const asked = (await must("GET", "/issues?state=all&creator=github-actions%5Bbot%5D&per_page=100")).find((issue) => issue.title === title);
	if (asked) return { url: asked.html_url, isNew: false, isOpen: asked.state === "open", issue: asked.number };
	const link = `${site}/${repository}/compare/${encodeURIComponent(onto)}...${branch}?expand=1`;
	const settings = `${site}/${repository}/settings/actions`;
	const issue = await must("POST", "/issues", {
		title,
		body: `**[Open the pull request](${link})**${automatic && !waitsFor(update) ? " if you want it now" : ", then merge it"}.\n\nTo get the next one ready-made, turn on "Allow GitHub Actions to create and approve pull requests" in [this repository's Actions settings](${settings}).\n\n${body}`,
	});
	return { url: issue.html_url, isNew: true };
}

/**
 * Merge an update that was proposed before. Says why, when it doesn't.
 *
 * The merge is of the exact commit that was checked, on the exact state of the
 * copy it was made for, so nothing runs that wasn't tested.
 *
 * @param {{ branch: string, latest: string, current: string, commit: string, tree: string, conflicts: string[], notes: string }} update
 * @param {{ isOpen?: boolean, issue?: number }} proposed What propose() answered.
 * @param {{ repository?: string, token?: string, onto?: string, api?: string }} options
 */
export async function install(update, { isOpen, issue }, { repository, token, onto, api }) {
	const { call } = github({ repository, token, api });
	const { branch, latest, tree } = update;
	const waits = waitsFor(update);
	if (waits) return waits;
	if (!isOpen) return "It was closed, so it isn't installed.";

	const [commit] = (git("ls-remote", "--heads", "origin", branch) || " ").split(/\s/);
	if (!commit) return `The branch ${branch} is gone.`;
	if (spawnSync("git", ["cat-file", "-e", commit]).status !== 0) git("fetch", "--quiet", "--no-tags", "origin", `refs/heads/${branch}`);
	if (git("rev-parse", `${commit}^{tree}`) !== tree || git("rev-parse", `${commit}^@`) !== git("rev-parse", "HEAD"))
		return "Your repository or the update's branch changed after it was proposed.";

	const checks = await call("GET", `/actions/workflows/checks.yml/runs?head_sha=${commit}&per_page=1`);
	const run = checks.data?.workflow_runs?.[0];
	if (run?.conclusion !== "success") return run ? `Its checks didn't pass, or aren't done: ${run.html_url}` : "Its checks never ran.";

	const merged = await call("POST", "/merges", { base: onto, head: commit, commit_message: titleOf(latest) });
	if (!merged.ok) return `GitHub answered ${merged.status} to the merge: ${merged.data?.message ?? ""}`;
	if (issue) await call("PATCH", `/issues/${issue}`, { state: "closed" });
	return "";
}

/** Every release of the template, as GitHub lists them. */
export async function releasesOf({ token, api = "https://api.github.com" }) {
	const response = await fetch(`${api}/repos/${UPSTREAM}/releases?per_page=100`, {
		headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "emdash-flight-server-update" },
	});
	if (!response.ok) throw new Error(`GitHub answered ${response.status} to the list of releases.`);
	return response.json();
}

async function main() {
	const proposing = process.argv.includes("--propose");
	const [source, token, api] = [process.env.FLIGHT_SOURCE, process.env.GITHUB_TOKEN, process.env.GITHUB_API_URL];
	const to = process.argv
		.slice(2)
		.find((one) => /^v?\d/.test(one))
		?.replace(/^v/, "");
	if (!to && mode() === "stay") return say("This copy stays on its version: updates.json says so. Name a version to have it anyway.");
	const automatic = proposing && mode() === "automatic";
	let update;
	if (automatic) {
		const old = ripe(await releasesOf({ token, api }), Date.now());
		const sameMajor = (one, current) => one.split(".")[0] === current.split(".")[0];
		update =
			prepare({ source, keepWorkflows: true, only: (one, current) => old.includes(one) && sameMajor(one, current) }) ??
			prepare({ source, keepWorkflows: true, only: (one) => old.includes(one) });
		if (!update) return say(`Nothing to install: this copy has the newest version, or the newest isn't ${AGE} days old yet.`);
	} else update = prepare({ source, keepWorkflows: proposing, to });
	if (!update) return say(to ? `This copy is at ${to}.` : "This copy has the newest version.");
	if (proposing) {
		const options = {
			automatic,
			repository: process.env.GITHUB_REPOSITORY,
			token,
			onto: process.env.GITHUB_REF_NAME,
			api,
			site: process.env.GITHUB_SERVER_URL,
		};
		const proposed = await propose(update, options);
		const { url, isNew } = proposed;
		if (automatic && !isNew) {
			const why = await install(update, proposed, options);
			return say(why ? `${update.latest} waits for you. ${why} ${url}` : `Installed ${update.latest}. Cloudflare deploys it now.`);
		}
		return say(`${isNew ? "Proposed" : "Already proposed"} ${update.latest}: ${url}`);
	}
	if (spawnSync("git", ["rev-parse", "--verify", "--quiet", `refs/heads/${update.branch}`]).status === 0)
		throw new Stop(`The branch ${update.branch} is already here. Delete or rename it to start again.`);
	git("branch", update.branch, update.commit);
	console.log(`${update.notes}\n`);
	if (update.conflicts.length > 0) console.log(`You and the new version both changed these files. Settle them on the branch:\n${list(update.conflicts)}\n`);
	console.log(
		`Version ${update.latest} is on the branch ${update.branch}, with your own changes. To look at it:\n\n  git switch ${update.branch}\n  pnpm install && pnpm test && pnpm typecheck\n\nThen push the branch and merge it.`,
	);
}

export function say(text) {
	console.log(text);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	main().catch((error) => {
		console.error(error instanceof Stop ? error.message : error);
		process.exitCode = 1;
	});
}
