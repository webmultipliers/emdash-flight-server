/**
 * Brings a later version of the template to a copy of it, as a branch.
 *
 *   pnpm run update             makes the branch here, for you to look at and push
 *   pnpm run update --propose   also pushes it and opens a pull request (.github/workflows/update.yml)
 *
 * A copy shares no history with the template, so git can't merge the two by
 * itself. The version in package.json says which release the copy started
 * from: what changed between that release and the newest is merged with what
 * the copy changed since. Nothing reaches the copy's own branch until its
 * owner merges.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { isNewer, UPSTREAM } from "../src/flight/updates.ts";

const WORKFLOWS = ".github/workflows";

class Stop extends Error {}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 }).trim();
const lines = (text) => text.split("\n").filter(Boolean);

/** What the changelog says about every version after one, up to another. */
export function notesBetween(changelog, from, to) {
	return changelog
		.split(/^(?=## )/m)
		.filter((section) => {
			const version = /^## (\S+)/.exec(section)?.[1] ?? "";
			return isNewer(version, from) && !isNewer(version, to);
		})
		.join("")
		.trim();
}

/** Merge the newest release into a commit on a branch of its own. Null when there is nothing newer. */
export function prepare({ source = `https://github.com/${UPSTREAM}.git`, keepWorkflows = false } = {}) {
	const [major, minor] = (/(\d+)\.(\d+)/.exec(git("--version")) ?? []).slice(1).map(Number);
	if (major < 2 || (major === 2 && minor < 40)) throw new Stop("This needs Git 2.40 or later.");

	const current = JSON.parse(git("show", "HEAD:package.json")).version;
	// Kept apart from the copy's own tags.
	git("fetch", "--quiet", "--no-tags", source, "+refs/tags/v*:refs/flight/v*");
	const versions = lines(git("for-each-ref", "--format=%(refname:lstrip=2)", "refs/flight/")).map((tag) => tag.slice(1));
	const latest = versions.reduce((best, one) => (isNewer(one, best) ? one : best), current);
	if (latest === current) return null;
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

	const branch = `flight-update-v${latest}`;
	const commit = git("commit-tree", tree, "-p", "HEAD", "-m", `Update EmDash Flight Server from ${current} to ${latest}`);
	return { current, latest, branch, commit, conflicts, workflows, notes: notesBetween(git("show", `${next}:CHANGELOG.md`), current, latest) };
}

/** A tree with one folder as another commit has it. A commit without the folder takes it away. */
function withFolderFrom(commit, tree, folder) {
	const index = { ...process.env, GIT_INDEX_FILE: `${git("rev-parse", "--absolute-git-dir")}/flight-update-index` };
	const run = (args, input) => execFileSync("git", args, { encoding: "utf8", env: index, input }).trim();
	run(["read-tree", tree]);
	const now = run(["ls-files", "--", folder]);
	if (now) run(["update-index", "--force-remove", "--stdin"], `${now}\n`);
	const theirs = git("ls-tree", "-r", commit, "--", folder);
	if (theirs) run(["update-index", "--index-info"], `${theirs}\n`);
	return run(["write-tree"]);
}

const list = (files) => files.map((file) => `- \`${file}\``).join("\n");

/** What the pull request says. */
export function describe({ current, latest, conflicts, workflows, notes }) {
	const release = `https://github.com/${UPSTREAM}/blob/v${latest}`;
	return [
		`This brings EmDash Flight Server from ${current} to ${latest}, merged with your own changes. Your server stays as it is until you merge.`,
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

/** Push the branch and open a pull request, once for each version. */
export async function propose(update, { repository, token, onto, api = "https://api.github.com", site = "https://github.com" }) {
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

	const { branch, latest, conflicts } = update;
	const title = `Update EmDash Flight Server to ${latest}`;
	// Closed counts too: an owner who said no isn't asked again about the same version.
	const [before] = await must("GET", `/pulls?state=all&head=${repository.split("/")[0]}:${branch}`);
	if (before) return { url: before.html_url, isNew: false };

	// A branch left by an earlier run may hold the owner's work, so it is never replaced.
	if (!git("ls-remote", "--heads", "origin", branch)) {
		git("push", "--quiet", "origin", `${update.commit}:refs/heads/${branch}`);
		// GitHub starts no checks for what a workflow pushes, unless it is asked to.
		const checks = await call("POST", "/actions/workflows/checks.yml/dispatches", { ref: branch });
		if (!checks.ok) console.log(`The checks didn't start (${checks.status}). Run Checks on the branch ${branch} yourself.`);
	}

	const body = describe(update);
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
	if (asked) return { url: asked.html_url, isNew: false };
	const link = `${site}/${repository}/compare/${encodeURIComponent(onto)}...${branch}?expand=1`;
	const settings = `${site}/${repository}/settings/actions`;
	const issue = await must("POST", "/issues", {
		title,
		body: `**[Open the pull request](${link})**, then merge it.\n\nTo get the next one ready-made, turn on "Allow GitHub Actions to create and approve pull requests" in [this repository's Actions settings](${settings}).\n\n${body}`,
	});
	return { url: issue.html_url, isNew: true };
}

async function main() {
	const proposing = process.argv.includes("--propose");
	const update = prepare({ source: process.env.FLIGHT_SOURCE, keepWorkflows: proposing });
	if (!update) return say("This copy has the newest version.");
	if (proposing) {
		const { url, isNew } = await propose(update, {
			repository: process.env.GITHUB_REPOSITORY,
			token: process.env.GITHUB_TOKEN,
			onto: process.env.GITHUB_REF_NAME,
			api: process.env.GITHUB_API_URL,
			site: process.env.GITHUB_SERVER_URL,
		});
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

function say(text) {
	console.log(text);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	main().catch((error) => {
		console.error(error instanceof Stop ? error.message : error);
		process.exitCode = 1;
	});
}
