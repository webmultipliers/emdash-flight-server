# Updating

Your server doesn't change behind your back. The copy is yours, and it runs the version you chose until you choose another. Updating takes a few presses, and you can go back.

In the admin, **Server**, **Version** shows what your server runs, what is newer and what that changes. If you would rather not think about it, let updates [install by themselves](#by-itself), and read there whom you trust when you do. [What changed](../CHANGELOG.md) has every version.

## Choosing a version

1. Open **Server**, **Version** and press **Update to**, **Go back to** or **Stay on this version**.
2. GitHub opens an issue that is filled in. Press **Create** to confirm. Leave its title as it is: it says what to do.
3. Your repository merges that version with any changes you made yourself, and runs the checks. This takes a few minutes, and the issue says how it went. If the checks fail, your server stays as it is.
4. Cloudflare deploys it. The Version screen then says the new version.

The server holds no key to your code, so whoever gets into the admin can't change what runs. Only people who can change your repository are listened to. In a public repository anyone can open such an issue, and theirs does nothing.

After you choose a version that isn't the newest, your server stays on it. New versions aren't offered or installed until you update to the newest, or press **Ask me first** or **Install by itself**.

### If there are no buttons

The screen says why:

- **One file is missing.** Your copy was made before version 0.32.0, and GitHub doesn't let an update add a workflow. Copy [`version.yml`](https://github.com/webmultipliers/emdash-flight-server/blob/main/.github/workflows/version.yml) into `.github/workflows` in your repository, with the links on the screen.
- **It doesn't know its repository**, because it was deployed from a computer or from another place than GitHub. Use [your own computer](#on-your-own-computer).
- **It deploys from this project's own repository**, not from a copy. It runs whatever is merged here.

### If the issue gets no answer

Look under **Actions** in your repository. Workflows and issues both have to be on.

## Getting an update as a pull request

If you work in GitHub anyway, you can update from there. Once a day, the **Update** workflow in your repository looks for a newer version and offers it as a pull request, a change that waits for your yes, merged with any changes you made yourself.

1. Open the pull request in your repository and read what changed. Anything to do by hand is written there.
2. Wait for its checks to pass.
3. Merge it. Cloudflare deploys it, and the databases bring themselves up to date.
4. If an AI app works with your server, and the notes say that its tools changed, switch **Agent access** for Flight off and on again under **Server**, **AI**, **Turn the tools on**. Do it once the new version runs.

To look right away, open **Actions**, **Update**, and press **Run workflow**.

### When it doesn't come as it should

**If you get an issue instead of a pull request**, your repository doesn't let workflows open them, which is how GitHub sets up new ones. The issue has a link that opens it. To get the next one ready-made, open your repository's Settings, Actions, General, and turn on "Allow GitHub Actions to create and approve pull requests".

**If the pull request says it needs a decision**, you and the new version changed the same lines. It lists the files. Edit them on its branch, then merge.

**If nothing comes**, check that the workflow is on under Actions. GitHub turns off daily workflows in a public repository after 60 days without activity. If your copy has no Update workflow, copy the files in [`.github/workflows`](https://github.com/webmultipliers/emdash-flight-server/tree/main/.github/workflows) into it.

If you closed an update without merging, you aren't asked about that version again. The next version includes it, and the Version screen still has it.

A version that was withdrawn is never offered. If it was offered before that, the pull request is closed and says so.

## By itself

An update can install without you opening GitHub again. Turn it on once: in the admin, open **Server**, **Version**, press **Install by itself**, and create the issue that opens. The choice is kept in `updates.json` in your repository. `{ "automatic": true }` installs by itself, and `"stay": true` stays on the version you have. You can change the file yourself too.

A release then goes like this:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="graphics/update-dark.png">
  <img src="graphics/update.png" alt="A line of days. Day 0: a version is released. Day 3: your copy proposes it as a pull request and runs its checks. Day 4: it is merged and deployed if they passed. Any day: you can go back." width="720">
</picture>

1. It has to be out for three days, so that a bad one can be withdrawn before it reaches you. It also has to be one that this project's own workflow released, after its checks passed, and that GitHub has locked. One that a person made by hand never installs by itself.
2. The **Update** workflow offers it as a pull request and starts its checks. Close it to stay on the version you have.
3. The next day it is merged, if the checks passed, and Cloudflare deploys it. You get an email if your server can send them, and the Overview says it for a week.

When releases come faster than that, your server doesn't get each of them. What was proposed is installed first, and then the newest one that has been out for three days is proposed. So every second day there is one to install, and your server is about four days behind. If one doesn't pass its checks, the next one gets its turn.

It waits for you, and the pull request says why, when:

- you and the new version changed the same lines,
- it has something to do by hand, or the first number changed, such as from 1.4 to 2.0,
- you changed something in your repository after the pull request was made,
- its checks didn't pass.

### What you trust when you turn it on

You trust this project with your server: whoever gets a change into this project's repository can change what runs on it, three days later. The lock and the wait make that harder to do unseen, and don't rule it out. Without it, you read each version first.

## Hear about it when your server stops

If a deploy fails or the server stops, nobody is told by the server itself. GitHub can look from outside. In `updates.json` in your repository, add its address:

```json
{ "automatic": false, "address": "https://sponsors.example.com" }
```

The **Update** workflow then asks it once a day which version it runs, also when you stay on a version. If it doesn't answer three times, or still runs another version than your repository a day after a merge, you get an issue there that says what to look at. It closes by itself once the server is well. GitHub emails you about it if you watch your repository.

Without an address nothing is asked. Know this before you add one:

- **In a public repository the address is public too.** Anyone who has your script knows it already.
- **GitHub stops daily workflows in a public repository** after 60 days without activity, and this look with them.
- `/v1/version` at that address says which version runs, and nothing else, to anyone who asks.
- It is a look once a day, so it finds a server that stays broken, not a short outage.

## On your own computer

```bash
pnpm run update
```

This makes a branch with the newest version and your changes, and leaves the rest to you. It needs Git 2.40 or later. It also brings changes to the workflows, which GitHub doesn't let a workflow do. So a copy keeps the workflows it was made with. Those from before December 25, 2026 name the actions they use by a version, which its owner can move, and newer ones by an exact commit. Both work.

`pnpm run update 0.95.0` does the same with one version, newer or older than yours. Your server then stays on it, unless it is the newest.

## Going back

An update never removes stored data, so an earlier version still runs with it. Going back changes the software only: sponsors, orders and counts stay as they are, and what an older version doesn't know waits until you update again. An ad of a kind it doesn't know doesn't show there. Some things don't wait: a limit it doesn't know is no limit there, and it sends and shows sponsors what it did then. The changelog says so under **Going back**, for each version you would leave.

On the **Version** screen, press **Go back to** beside a version. It says first when that version has a security problem, or lacks something you may use. If an AI app works with your server, switch **Agent access** off and on again afterwards.

The oldest version the buttons go back to is 0.92.0, or a later one if a release says so. Older ones do harm with today's records: they show a political ad without its label, show an ad for readers of one language to everyone, and can count an ad twice. A version that was withdrawn can't be chosen.

### By hand

When the admin doesn't open, or for an older version: in Cloudflare, open the Worker, then Deployments, and roll back to the deployment before the update. That takes a minute. Then revert the merge in GitHub, or the next deploy brings it back. A version you reverted isn't offered or installed again, whether a pull request or the Version screen brought it, and neither is one before it. The next one is.

If only the admin doesn't open, you can also open an issue in your repository yourself, with the title `Flight: run version 0.95.0` and the version you want.

### The data

If the data itself is wrong, going back to another version doesn't mend it.

A [backup](backup.md) you downloaded makes a new server. For the one you have, Cloudflare keeps every change to your databases for 30 days on the Workers Paid plan and 7 days on the free plan, with nothing to turn on. To put one back as it was at a moment:

```bash
pnpm exec cf d1 time-travel restore <database-id> --timestamp "2027-01-31T09:00:00Z"
```

The moment before each of the last updates is in the admin under **Server**, **Version**. This replaces everything recorded since, impressions and clicks included, so use it only when the data itself is wrong. It answers with a bookmark that undoes it. The IDs are in Cloudflare under D1: the one ending in `flight-db` has your sponsors, orders and counts, and the other has users and the media library's list.

## Changing your copy

Change anything. Two things keep updates easy:

- Leave `version` in `package.json` alone. It says which release your copy is at.
- Put your own work in new files where you can. Fewer changed lines means fewer decisions later.

[CONTRIBUTING.md](../CONTRIBUTING.md) says how to run it on your computer, and [AGENTS.md](../AGENTS.md) explains the code.

### How a change reaches your server

Connected to GitHub, Cloudflare builds and deploys each merge to your default branch, with `npm run build` and `npm run deploy`. A server set up before version 0.10.0 has `npx cf build` and `npx cf deploy --prebuilt --force` instead, which works as well.

- **Check that the deploy command has `--force`**, if yours has one of its own under Settings, Build. Without it, Cloudflare refuses the next deploy after any change in its dashboard, such as adding `SETUP_CODE`. Your databases, storage and secrets stay as they are.
- **Other settings you change in the dashboard** go back to what `cloudflare.config.ts` says.
- **Other branches** get a build without a database. It shows that a branch builds, and can't be opened.

## What the check sends

Once a day the server asks GitHub for the address of the newest release, and reads its list of changes when it is newer. The requests say nothing about your server, your sites or your sponsors.

## What next

- [What changed](../CHANGELOG.md) in each version, and anything to do by hand.
- [Backing up](backup.md), before a big step.
