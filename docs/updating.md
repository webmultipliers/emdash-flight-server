# Updating

Your copy of EmDash Flight Server is yours: nothing changes on it until you merge, unless you let updates [install by themselves](#by-itself). When there is a newer version, the Overview says so, with a link to what changed.

## Getting an update

Once a day, the **Update** workflow in your repository looks for a newer version and offers it as a pull request, merged with any changes you made yourself.

1. Open the pull request in your repository and read what changed. Anything to do by hand is written there.
2. Wait for its checks to pass.
3. Merge it. Cloudflare deploys it, and the databases bring themselves up to date.
4. If Claude or another app works with your server, and the notes say that its tools changed, switch **Agent access** for Flight off and on again under **Server**, **Claude**, **Turn the tools on**. Do it once the new version runs.

To look right away, open **Actions**, **Update**, and press **Run workflow**.

**If you get an issue instead of a pull request**, your repository doesn't let workflows open them, which is how GitHub sets up new ones. The issue has a link that opens it. To get the next one ready-made, open your repository's Settings, Actions, General, and turn on "Allow GitHub Actions to create and approve pull requests".

**If the pull request says it needs a decision**, you and the new version changed the same lines. It lists the files. Edit them on its branch, then merge.

**If nothing comes**, check that the workflow is on under Actions. GitHub turns off daily workflows in a public repository after 60 days without activity. If your copy has no Update workflow, copy the files in [`.github/workflows`](https://github.com/webmultipliers/emdash-flight-server/tree/main/.github/workflows) into it.

If you closed an update without merging, you aren't asked about that version again. The next version includes it.

## By itself

An update can install without you opening GitHub again. Turn it on once: in the admin, open **Server**, **Backup**, press **Install by itself**, change `false` to `true` in the file that opens, and press **Commit changes**. The file is `updates.json`, and `{ "automatic": true }` is all it says.

A release then goes like this:

1. It has to be out for three days, so that a bad one can be withdrawn before it reaches you.
2. The **Update** workflow offers it as a pull request and starts its checks. Close it to stay on the version you have.
3. The next day it is merged, if the checks passed, and Cloudflare deploys it. You get an email if your server can send them, and the Overview says it for a week.

It waits for you, and the pull request says why, when:

- you and the new version changed the same lines,
- it has something to do by hand, or the first number changed, such as from 1.4 to 2.0,
- you changed something in your repository after the pull request was made,
- its checks didn't pass.

You trust this project with your server when you turn it on: whoever can release a version can change what runs on it, three days later. Without it, you read each version first.

## On your own computer

```bash
pnpm run update
```

This makes a branch with the newest version and your changes, and leaves the rest to you. It needs Git 2.40 or later. It also brings changes to the workflows, which GitHub doesn't let a workflow do.

## Going back

An update never removes stored data, so the version before it still runs.

- **The server:** in Cloudflare, open the Worker, then Deployments, and roll back to the deployment before the update. Then revert the merge in GitHub, or the next deploy brings it back. A version you reverted isn't offered or installed again. The next one is.
- **The data:** a [backup](backup.md) you downloaded makes a new server. For the one you have, Cloudflare keeps every change to your databases for 30 days on the Workers Paid plan and 7 days on the free plan, with nothing to turn on. To put one back as it was at a moment:

  ```bash
  pnpm exec cf d1 time-travel restore <database-id> --timestamp "2027-01-31T09:00:00Z"
  ```

  The moment before each of the last updates is in the admin under **Server**, **Backup**. This replaces everything recorded since, impressions and clicks included, so use it only when the data itself is wrong. It answers with a bookmark that undoes it. The IDs are in Cloudflare under D1: the one ending in `flight-db` has your sponsors, orders and counts, and the other has users and the media library's list.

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

Once a day the server asks GitHub for the address of the newest release. The request says nothing about your server, your sites or your sponsors.
