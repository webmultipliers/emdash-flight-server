This is Flight, an ad server built with EmDash and Cloudflare, for any website. It runs on Cloudflare Workers and uses EmDash, a CMS built on Astro, for its admin. It has no content of its own: its own address explains it, from its records: a media kit for visitors, and a guide for whoever is signed in.

The product is "Flight". Where a stranger or a search engine first meets the name, "an ad server built with EmDash and Cloudflare" stands beside it, because the word is a common one. One scheduled run of an ad is "a flight", in lower case. `emdash-flight-server` is only an address, of the repository, the website and the Worker, and it stays: changing it breaks links and running servers. Never change the Worker's name in `cloudflare.config.ts` on a server that is running: a deploy would go to a new, empty Worker.

## Commands

```bash
pnpm install
pnpm dev              # Start the Astro dev server
pnpm format           # Lay out the code and point out mistakes
pnpm test
pnpm cover            # The tests, and what of the code they reach
pnpm typecheck
pnpm playground       # Build the playground into dist-playground
pnpm usable           # Check each kind of ad there for accessibility, light and dark
pnpm website          # Build the project's website, the playground included, into dist-website
npx emdash types      # Regenerate TypeScript types from a running site
```

The admin UI is at `http://localhost:4321/_emdash/admin`.

## Where things are

[What each file is for](.agents/files.md) lists them all. The ones to know first:

| File | Purpose |
| --- | --- |
| `src/worker.ts` | The Worker. Flight's public addresses are answered before EmDash sees the request |
| `src/flight/router.ts` | Those addresses |
| `src/flight/engine.ts` | How a request is split between flights, pure, and the only copy |
| `src/flight/decide.ts`, `count.ts` | Choosing an ad, and counting it |
| `src/flight/client/flight.js` | The script a website loads |
| `src/flight/schema.ts`, `store.ts` | The tables, and reading, checking and saving every record |
| `src/flight/plugin.ts`, `screens/`, `src/admin/` | What happens on the admin's screens, what is on them, and drawing them |
| `src/flight/sponsor.ts` | The pages a sponsor opens |
| `src/flight/tools.ts`, `tools/` | The MCP tools an AI app calls |

## Flight

Flight decides what shows in the sponsored placements of other websites, and counts it. It is in `src/flight/`. EmDash gives it sign-in, users and the frame its screens sit in; its records are its own, in a database of its own, and none of them are EmDash content types.

The records: a **site** has **placements**. A **sponsor** has **creatives** (what readers see) and **orders** (what was agreed). A **flight** puts a creative of an order, or a few that take turns, in one placement, for some days, in a tier. A **mention** is an order's sponsored post or podcast episode, with a tracked link. A **prospect** is someone to pitch. A **package** is what a site offers sponsors, a **code** takes something off its price, and a **request** is what one asked for; booking a request makes the records it needs, as a draft.

A new format is an entry in `KINDS_OF_AD` (`formats.ts`) and a function that draws it in `client/kinds.js`, which only the pages that get one load; each placement says which ones it takes. Everything else about a kind is asked of its entry with `formatOf()`, never by its name. `tests/formats.test.ts` fails when a part of the entry is missing, `tests/workerd.test.ts` when a showing writes more rows than it says, and the table in `docs/costs.md`, the playground's examples and its gallery are made from it. A new place for an ad goes in `PLACES` (`playground/kinds.ts`) too, which a test asks for.

A new field needs a migration in `schema.ts`, its check in `CLEAN` (`store.ts`) and its input in `fields()` (`screens/forms.ts`).

## Rules that break things

By subject, each in a file of its own. Read the ones for what you change before you change it.

| What you change | Read |
| --- | --- |
| The version, the changelog, a workflow, `cloudflare.config.ts`, updating or going back, or how a new server is set up | [Releases, setup and deploys](.agents/rules/releases.md) |
| A table, a column, a save, a backup or an import | [Stored data](.agents/rules/data.md) |
| Which ad shows, whom one is for, what days are free, a kind of ad, or consent | [Choosing an ad](.agents/rules/choosing.md) |
| What is counted, a report, the audit or a tracked link | [Counting and reports](.agents/rules/counting.md) |
| Anything a public address reads or writes, or what a started Worker keeps | [Costs and speed](.agents/rules/speed.md) |
| A script a website loads, what a page can say to it, a picture, a film or an HTML ad | [On the website](.agents/rules/website.md) |
| A screen, a list, a form, the menu, or what someone with a job may do | [The admin](.agents/rules/admin.md) |
| A page or an account for sponsors, a request, a price, an offer, a proposal, an ad in an email, or a translation | [Sponsors, requests and orders](.agents/rules/sponsors.md) |
| An email, an alert or a job of the trigger | [Emails](.agents/rules/emails.md) |
| Money: what is owed, credit, invoices, shares, accounting files or Stripe | [Payments](.agents/rules/payments.md) |
| A tool, the API, a key that signs, or a connection | [AI apps and other tools](.agents/rules/tools.md) |
| The guide, a document, the playground, the website or the tour | [Documents](.agents/rules/documents.md) |
| The version of EmDash or Astro, or anything of EmDash's that isn't a documented part of it | [Where Flight relies on EmDash's insides](.agents/rules/emdash.md) |

These hold everywhere:

- It is an ad server for any website. Nothing here may assume a CMS, a theme or one customer's site.
- This repository is public, and at least one live server deploys from it. No account's ID, address or secret goes in it, and how to misuse a fault goes in no issue, pull request or changelog.
- Stored data only grows, and an update never stops a sold ad.
- A pull request that changes what a server does raises `version` in `package.json` and adds a `## x.y.z` section to `CHANGELOG.md`.
- A new table, tool, public address, kind of ad, email or job has a list it goes in, and a test that fails until it is there.

## Checks

`pnpm lint` (`pnpm format` lays out the code), `pnpm test` (the rules, tokens, limits, records, screens and the script), `pnpm typecheck`, and `pnpm proof` against a running dev server, which counts 1,000 showings, pauses an order during traffic and times decisions. `.github/workflows/checks.yml` runs them and the build on every pull request, with `pnpm cover` for the tests: it fails when they reach less of the code than the floor in `package.json`. The proof is a job of its own with an empty database. A wrong count or a late pause fails it, and a slow decision doesn't.

Four tests are lists that a new thing has to join, and fail until it does: `tests/reached.test.ts` when no test loads a file of `src/`, `tests/middleware.test.ts` when an address of the admin isn't in `DOORS` with who may open it, `tests/pressed.test.ts` when a button of the admin does nothing, and `tests/screens.test.ts` when a screen can't be drawn. A test draws and presses a part of the admin with `tests/screen.ts`; what comes after a press is awaited there with `shown()` or `until()`, because it comes later on a busy computer.

## Skills

Agent skills are in `.agents/skills/`. Load them when working on specific tasks:

- **flight-screens** -- How a screen of the admin, a page for sponsors or anything a reader sees should look and read, which part to build it from, and how to check it with pictures. Load it before changing any of them.
- **running-flight** -- Running a server through its MCP tools: why an ad doesn't show, what waits, selling days, the end of a month. For whoever is connected to one, not for changing the code.
- **creating-plugins** -- EmDash plugins: hooks, routes, MCP tools and the admin's Block Kit. Flight's screens and tools are one. Start here.
- **emdash-cli** -- CLI commands for content management, seeding, type generation, and visual editing flow.

## Documentation

The EmDash docs are available as an MCP server at `https://docs.emdashcms.com/mcp`. When you need to verify an API, hook, config option, field type, or pattern, call `search_docs` against the live documentation rather than relying on training-data recall. The docs reflect current behaviour; assumptions may not.

This template ships with `.mcp.json`, `.cursor/mcp.json`, and `.vscode/mcp.json` so Claude Code, Cursor, and VS Code auto-discover the docs server. Other tools (OpenCode, Windsurf, etc.) need a manual one-time setup -- see [docs.emdashcms.com/docs-mcp](https://docs.emdashcms.com/docs-mcp).
