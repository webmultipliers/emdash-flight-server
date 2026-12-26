# Releases, setup and deploys

Rules that break things when they aren't kept. Where one names a test, that test fails first. The others are held only by whoever reads this.

## The product and its releases

- It is an ad server for any website. Nothing here may assume a CMS, a theme or one customer's site, and no migration adds a record: every site is set up in the admin.
- This repository is a template, and at least one live server deploys from it. No account's ID, address or secret goes in it. The databases, bucket and session store have no names in `cloudflare.config.ts`, so that two installations in one account never share data; a deploy keeps what the Worker is already bound to. Never rename those bindings: a deploy would start empty.
- Copies of this template update from its releases. A pull request that changes what a server does raises `version` in `package.json` and adds a `## x.y.z` section to `CHANGELOG.md`, in words for someone who runs one, with anything to do by hand. Merged, it is released as a tag (`release.yml`). A tag is never moved or deleted: every copy at that version merges from it. In a copy, leave `version` alone.
- Some servers install releases by themselves, three days after they come out (`daily()` in `scripts/update.mjs`): what was proposed on an earlier day first, or releases that come every day would never be installed. Each version in the changelog is released on its own, or the Version screen offers one that doesn't exist. A step that every operator has to do by hand starts its line in `CHANGELOG.md` with `- **By hand:**`, and such a release waits for them. To withdraw a bad release, mark it as a pre-release on GitHub, and release a fix.
- Servers go back too, to any version from `BACK_TO` (`updates.ts`) on. Stored data only grows, so an older version runs with it, but it must also make sense of it: raise `BACK_TO` to the version being released when an older one would show or count something wrong. `pnpm back` starts the oldest one on a database of this version and says what differs: run it when what is stored changes, and put anything new that is stored in its `fill()`. A test fails when EmDash brings changes to its own database, because an older EmDash has to start with those as well.
- Two more lines in `CHANGELOG.md` are read by the Version screen. `- **Security:**` starts a fix that someone on an older version should know they lack. `- **Going back:**` starts what someone loses who goes back to before this version. Say them as they read there: "HTML ads don't show in an older version."
- The Version screen's buttons only open an issue with a title (`titleFor()`), and `scripts/version.mjs` takes exact titles, from people who can change the repository. Copies keep the script of the version they run, so a title never changes. The server never gets a key to GitHub.
- The Update and Version workflows run their scripts without installing anything, so what they import from `src/` can't import a package.
- An action in a workflow is named by its commit, with its version behind it, because a tag can be moved. To take a newer one, change both: `tests/deploy.test.ts` refuses a tag. The review of new packages (`checks.yml`) runs only in this repository, because a private copy on a free plan can't have it.
- An update can't change a copy's workflows, so `update.yml` and `version.yml` only start their scripts, and `lint`, `test` and `typecheck` in `package.json`, which a copy's `checks.yml` runs, keep their names. A copy's own changes merge line by line: don't move or reformat files without a reason.
- `tests/fixtures/explain.json` holds cases for the deciding rules.

## Setup and deploys

- Until there is an administrator, `src/setup.ts` answers every address but Flight's own, whatever the address is, and limits how often a code can be tried. Don't make it match addresses. It is off in development.
- A deploy needs `--force`. The databases have no IDs in the config, so after any change in Cloudflare's dashboard `cf deploy` takes them for a conflict and stops. With it, the bindings are still inherited and secrets kept.
- `SETUP_CODE` isn't declared in `cloudflare.config.ts`: a declared secret has to exist before a deploy, and a server that is set up doesn't need one.
- `wrangler.jsonc` is there only so that Cloudflare's Deploy button asks for the setup code, and for branch previews of copies made with it. It names no database or storage, or the button would make a second set. Servers deploy from `cloudflare.config.ts` with `cf`. `tests/deploy.test.ts` holds the two together.
- A branch preview has no database, bucket, trigger or rate limit (`cloudflare.config.ts`): it proves that the branch builds and uploads, and can't open the site. `cf previews deploy` creates no resources, so real previews would need theirs made first and named by ID.
