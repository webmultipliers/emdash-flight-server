/**
 * Does what the admin's Version screen asks for, in a copy of the template:
 * put the server on a version, newer or older, or change what happens when
 * there is a new one. The screen's buttons open an issue that is filled in.
 * Creating it is the confirmation, and starts .github/workflows/version.yml.
 * So the server itself holds no key to its code.
 *
 * Only someone who can change the repository is listened to. What was asked is
 * read from the issue's title, and only the exact titles of the screen count.
 * The answer is a comment. A version is merged only when its checks passed.
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { askedIn, isNewer, marked, notesIn, UPSTREAM } from "../src/flight/updates.ts";
import { git, github, list, prepare, releasesOf, say, settings, Stop, withSettings } from "./update.mjs";

/** How often and how long the checks are waited for, in seconds. */
const LOOK = 15;
const PATIENCE = 25 * 60;

const MODES = {
	offer: "New versions come as pull requests again, and nothing changes until you merge one.",
	automatic: "New versions install by themselves from now on, a few days after they come out. One that needs something from you waits.",
	stay: "This server stays on the version it runs. Nothing newer is offered or installed until you ask for it.",
};
const DEPLOYS = "Cloudflare deploys it now, which takes a few minutes. The Version screen then says the new one.";

/** Whether someone can change the repository. An owner is told apart without asking, in case GitHub doesn't say. */
async function isTheirs({ call }, repository, login) {
	if (login.toLowerCase() === repository.split("/")[0].toLowerCase()) return true;
	const { ok, data } = await call("GET", `/collaborators/${encodeURIComponent(login)}/permission`);
	return ok && ["admin", "write"].includes(data?.permission);
}

/** Wait until the checks of a commit are over. Empty when they passed, and what went wrong when they didn't. */
async function checked({ call }, commit, { look = LOOK, patience = PATIENCE }) {
	for (let waited = 0; waited <= patience; waited += look) {
		const { data } = await call("GET", `/actions/workflows/checks.yml/runs?head_sha=${commit}&per_page=1`);
		const run = data?.workflow_runs?.[0];
		if (run?.conclusion) return run.conclusion === "success" ? "" : `Its [checks](${run.html_url}) didn't pass.`;
		await new Promise((done) => setTimeout(done, look * 1000));
	}
	return "Its checks took too long.";
}

/**
 * Do what an issue asks for, and answer in it.
 *
 * @param {{ number: number, title: string, user: { login: string } }} issue
 * @param {{ repository: string, token?: string, onto: string, source?: string, api?: string, site?: string, look?: number, patience?: number }} options
 */
export async function answer(issue, { repository, token, onto, source, api, site = "https://github.com", ...waiting }) {
	const hub = github({ repository, token, api });
	if (!(await isTheirs(hub, repository, issue.user.login))) return "Not from someone who can change this repository, so nothing was done.";
	const tell = (body) => hub.must("POST", `/issues/${issue.number}/comments`, { body });
	/** Say how it ended. What is done is closed, and what isn't stays open. */
	const end = async (body, isDone = false) => {
		await tell(body);
		if (isDone) await hub.call("PATCH", `/issues/${issue.number}`, { state: "closed" });
		return body;
	};

	const ask = askedIn(issue.title);
	if (!ask)
		return end("The title isn't one the Version screen writes, so nothing was done. Open the screen in your server's admin and press the button again.");
	try {
		if ("mode" in ask) {
			const tree = withSettings("HEAD", {
				automatic: ask.mode === "stay" ? settings().automatic === true : ask.mode === "automatic",
				stay: ask.mode === "stay",
			});
			if (tree !== git("rev-parse", "HEAD^{tree}")) {
				const commit = git("commit-tree", tree, "-p", "HEAD", "-m", issue.title.trim());
				git("push", "--quiet", "origin", `${commit}:refs/heads/${onto}`);
			}
			return end(`${MODES[ask.mode]} The Version screen says so in a few minutes.`, true);
		}
		return await run(ask.run);
	} catch (error) {
		// What went wrong is for the log. A stop is written for the owner.
		if (!(error instanceof Stop)) console.error(error);
		return end(
			error instanceof Stop ? error.message : "Something went wrong, so your server stays as it is. The Actions tab of this repository has the details.",
		);
	}

	async function run(to) {
		const current = JSON.parse(git("show", "HEAD:package.json")).version;
		if (to === current) return end(`This server's code is at ${to} already. If the server says another version, look at its last deploy in Cloudflare.`, true);
		const withdrawn = (await releasesOf({ token, api })).some((one) => one.tag_name === `v${to}` && one.prerelease);
		if (withdrawn) throw new Stop(`Version ${to} was withdrawn because something is wrong with it. Choose another one.`);
		const update = prepare({ source, keepWorkflows: true, to });
		const { isBack, stay, conflicts, workflows, notes } = update;

		// Of its own for each issue: an earlier branch may hold the owner's work.
		const branch = `flight-version-v${to}-${issue.number}`;
		git("push", "--quiet", "origin", `${update.commit}:refs/heads/${branch}`);
		const compare = `${site}/${repository}/compare/${encodeURIComponent(onto)}...${branch}?expand=1`;
		const byHand = `Your server stays on ${current}. To go on by hand, [open a pull request](${compare}) from the branch \`${branch}\`, and merge it when it is right.`;
		if (conflicts.length > 0)
			return end(
				`**This needs a decision from you first.** You changed the same lines as the versions between ${current} and ${to}, or one of you deleted a file the other changed. On that branch, open these files, keep what you want and remove the \`<<<<<<<\`, \`=======\` and \`>>>>>>>\` lines:\n\n${list(conflicts)}\n\n${byHand}`,
			);

		// GitHub starts no checks for what a workflow pushes, unless it is asked to.
		const started = await hub.call("POST", "/actions/workflows/checks.yml/dispatches", { ref: branch });
		if (!started.ok) return end(`The checks didn't start, so nothing was merged. ${byHand}`);
		await tell(`${isBack ? "Going back" : "Updating"} from ${current} to ${to}. The checks run first, which takes a few minutes. The answer comes here.`);
		const wrong = await checked(hub, update.commit, waiting);
		if (wrong) return end(`${wrong} ${byHand}`);
		if (git("ls-remote", "--heads", "origin", onto).split(/\s/)[0] !== git("rev-parse", "HEAD"))
			return end(`Something else was merged while the checks ran, so this wasn't. Your server stays on ${current}. Press the button again.`);

		const message = git("log", "-1", "--format=%s", update.commit);
		const merged = await hub.call("POST", "/merges", { base: onto, head: update.commit, commit_message: message });
		if (!merged.ok) return end(`GitHub answered ${merged.status} to the merge: ${merged.data?.message ?? "no reason"}. ${byHand}`);
		await hub.call("DELETE", `/git/refs/heads/${branch}`);

		const between = notesIn(notes);
		const steps = isBack ? marked(between, "Going back") : marked(between, "By hand");
		return end(
			[
				`**${isBack ? "Went back" : "Updated"} to ${to}.** ${DEPLOYS}`,
				isBack && "Your records and counts are as they were.",
				steps.length > 0 && `${isBack ? "What to know" : "To do by hand"}:\n\n${steps.map((one) => `- ${one}`).join("\n")}`,
				stay && `It stays on ${to} until you choose another version there, or turn new versions on again.`,
				"If Claude or another app works with this server, switch **Agent access** for Flight off and on again once it runs.",
				workflows.length > 0 &&
					`GitHub doesn't let this workflow change workflows, so these are as they were. ${isNewer(to, current) ? `To have the new ones, copy them from [version ${to}](https://github.com/${UPSTREAM}/tree/v${to}/.github/workflows):` : "That is fine:"}\n\n${list(workflows)}`,
			]
				.filter(Boolean)
				.join("\n\n"),
			true,
		);
	}
}

async function main() {
	const { GITHUB_EVENT_PATH: event, GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token, GITHUB_REF_NAME: onto } = process.env;
	const { issue } = JSON.parse(readFileSync(event, "utf8"));
	say(
		await answer(issue, { repository, token, onto, source: process.env.FLIGHT_SOURCE, api: process.env.GITHUB_API_URL, site: process.env.GITHUB_SERVER_URL }),
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	main().catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
}
