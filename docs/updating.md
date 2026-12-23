# Updating

Your copy of FreeWP Flight is yours: nothing changes on it until you merge. When there is a newer version, the Overview says so, with a link to what changed.

## Getting an update

Once a day, the **Update** workflow in your repository looks for a newer version and offers it as a pull request, merged with any changes you made yourself.

1. Open the pull request in your repository and read what changed. Anything to do by hand is written there.
2. Wait for its checks to pass.
3. Merge it. Cloudflare deploys it, and the databases bring themselves up to date.

To look right away, open **Actions**, **Update**, and press **Run workflow**.

**If you get an issue instead of a pull request**, your repository doesn't let workflows open them, which is how GitHub sets up new ones. The issue has a link that opens it. To get the next one ready-made, open your repository's Settings, Actions, General, and turn on "Allow GitHub Actions to create and approve pull requests".

**If the pull request says it needs a decision**, you and the new version changed the same lines. It lists the files. Edit them on its branch, then merge.

**If nothing comes**, check that the workflow is on under Actions. GitHub turns off daily workflows in a public repository after 60 days without activity. If your copy has no Update workflow, copy the files in [`.github/workflows`](https://github.com/webmultipliers/freewp-flight-emdash/tree/main/.github/workflows) into it.

If you closed an update without merging, you aren't asked about that version again. The next version includes it.

## On your own computer

```bash
pnpm run update
```

This makes a branch with the newest version and your changes, and leaves the rest to you. It needs Git 2.40 or later. It also brings changes to the workflows, which GitHub doesn't let a workflow do.

### Updating to 0.8.1 with changes of your own

Version 0.8.1 laid out nearly every code file again. If you changed any of them, lay out your copy the same way before you update, so that only your own changes are left to compare. In your copy:

```bash
curl -O https://raw.githubusercontent.com/webmultipliers/freewp-flight-emdash/v0.8.1/biome.json
pnpm dlx @biomejs/biome@2.6.11 format --write .
git add -A && git commit -m "Lay out the code as 0.8.1 does"
pnpm run update
```

`src/flight/screens.ts` was also split into the files in `src/flight/screens/`, so move changes you made in it by hand.

## Going back

An update never removes stored data, so the version before it still runs.

- **The server:** in Cloudflare, open the Worker, then Deployments, and roll back to the deployment before the update. Then revert the merge in GitHub, or the next deploy brings it back.
- **The data:** Cloudflare keeps every change to your databases for 30 days on the Workers Paid plan and 7 days on the free plan, with nothing to turn on. To put one back as it was at a moment:

  ```bash
  pnpm exec cf d1 time-travel restore <database-id> --timestamp "2027-01-31T09:00:00Z"
  ```

  This replaces everything recorded since, impressions and clicks included, so use it only when the data itself is wrong. It answers with a bookmark that undoes it. The IDs are in Cloudflare under D1: the one ending in `flight-db` has your sponsors, orders and counts, and the other has users and the media library's list.

## Changing your copy

Change anything. Two things keep updates easy:

- Leave `version` in `package.json` alone. It says which release your copy is at.
- Put your own work in new files where you can. Fewer changed lines means fewer decisions later.

## What the check sends

Once a day the server asks GitHub for the address of the newest release. The request says nothing about your server, your sites or your sponsors.
